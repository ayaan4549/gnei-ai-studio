-- GNEI AI Studio: server-side job creation, per-user limits, private storage.
-- Builds on 20261213150000_studio_foundation.sql. Non-destructive: no data is deleted.

-- ---------------------------------------------------------------------------
-- 1. Profiles: account status, and stop users editing protected columns
-- ---------------------------------------------------------------------------
alter table public.profiles add column suspended_at timestamptz;
alter table public.profiles add column suspension_reason text;

-- Profiles are created by the signup trigger, so the browser never inserts them.
drop policy "Creators can create their own profile" on public.profiles;
revoke insert, update on public.profiles from authenticated;
grant update (display_name, avatar_url, preferred_aspect_ratio, email_updates) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Admin settings (limits and the global spending guard)
-- ---------------------------------------------------------------------------
create table public.admin_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
grant select on public.admin_settings to authenticated;
grant all on public.admin_settings to service_role;
alter table public.admin_settings enable row level security;

create policy "Admins can view settings"
on public.admin_settings for select to authenticated
using ((select public.has_role((select auth.uid()), 'admin')));

create trigger admin_settings_set_updated_at before update on public.admin_settings
for each row execute function public.set_updated_at();

-- Conservative defaults for the experimental budget. Change with SQL as an operator.
insert into public.admin_settings (key, value) values (
  'generation_limits',
  jsonb_build_object(
    'generation_enabled', true,
    'image_per_user_per_day', 10,
    'video_per_user_per_day', 3,
    'max_active_jobs_per_user', 2,
    'image_global_per_day', 200,
    'video_global_per_day', 20
  )
);

-- ---------------------------------------------------------------------------
-- 3. Generation jobs: idempotency, provider tracking, cost recording
-- ---------------------------------------------------------------------------
alter table public.generation_jobs
  add column idempotency_key uuid,
  add column provider text not null default 'mock',
  add column provider_job_id text,
  add column attempts integer not null default 0,
  add column started_at timestamptz,
  add column gpu_seconds numeric(10, 2),
  add column cost_usd numeric(10, 5);

create unique index generation_jobs_user_idempotency_idx
  on public.generation_jobs (user_id, idempotency_key) where idempotency_key is not null;
create index generation_jobs_active_idx
  on public.generation_jobs (status, created_at) where status in ('queued', 'processing');
create index generation_jobs_kind_created_idx on public.generation_jobs (kind, created_at desc);

-- Jobs may now only be created through create_generation_job(), never by direct insert.
drop policy "Creators can queue their own generation jobs" on public.generation_jobs;
revoke insert on public.generation_jobs from authenticated;

create or replace function public.create_generation_job(
  _kind public.studio_creation_kind,
  _prompt text,
  _settings jsonb,
  _idempotency_key uuid
)
returns public.generation_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _limits jsonb;
  _job public.generation_jobs;
  _aspect text;
  _style text;
  _duration integer;
  _clean jsonb;
  _count integer;
begin
  if _uid is null then
    raise exception 'Sign in to create.' using errcode = '28000';
  end if;
  if _idempotency_key is null then
    raise exception 'A request id is required.' using errcode = '22023';
  end if;

  -- Serialise job creation per user so limit checks cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended('studio-job:' || _uid::text, 0));

  -- Idempotency: a retried request returns the job it already created.
  select * into _job from public.generation_jobs
  where user_id = _uid and idempotency_key = _idempotency_key;
  if found then
    return _job;
  end if;

  if not exists (select 1 from public.profiles where id = _uid) then
    raise exception 'Studio profile not found.' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = _uid and suspended_at is not null) then
    raise exception 'This account is suspended.' using errcode = '42501';
  end if;

  -- Input validation (mirrors src/lib/validation.ts).
  _prompt := btrim(coalesce(_prompt, ''));
  if char_length(_prompt) < 3 or char_length(_prompt) > 2000 then
    raise exception 'Prompts must be between 3 and 2,000 characters.' using errcode = '22023';
  end if;
  _settings := coalesce(_settings, '{}'::jsonb);
  if jsonb_typeof(_settings) <> 'object' then
    raise exception 'Invalid settings.' using errcode = '22023';
  end if;
  _aspect := coalesce(_settings ->> 'aspectRatio', '16:9');
  if _aspect not in ('1:1', '16:9', '9:16', '4:5') then
    raise exception 'Choose a supported aspect ratio.' using errcode = '22023';
  end if;
  _style := left(btrim(coalesce(_settings ->> 'style', 'Cinematic')), 40);
  _clean := jsonb_build_object('aspectRatio', _aspect, 'style', _style);
  if _kind = 'video' then
    if coalesce(_settings ->> 'duration', '6') !~ '^[0-9]{1,2}$' then
      raise exception 'Choose a 4, 6 or 8 second duration.' using errcode = '22023';
    end if;
    _duration := coalesce((_settings ->> 'duration')::integer, 6);
    if _duration not in (4, 6, 8) then
      raise exception 'Choose a 4, 6 or 8 second duration.' using errcode = '22023';
    end if;
    _clean := _clean || jsonb_build_object('duration', _duration);
  end if;

  -- Limits.
  select value into _limits from public.admin_settings where key = 'generation_limits';
  _limits := coalesce(_limits, '{}'::jsonb);
  if coalesce((_limits ->> 'generation_enabled')::boolean, false) is not true then
    raise exception 'Generation is paused. Please try again later.' using errcode = 'P0001';
  end if;

  select count(*) into _count from public.generation_jobs
  where user_id = _uid and status in ('queued', 'processing');
  if _count >= coalesce((_limits ->> 'max_active_jobs_per_user')::integer, 1) then
    raise exception 'Please wait for your current creations to finish.' using errcode = 'P0001';
  end if;

  select count(*) into _count from public.generation_jobs
  where user_id = _uid and kind = _kind and status <> 'failed'
    and created_at > now() - interval '24 hours';
  if _count >= coalesce((_limits ->> (_kind::text || '_per_user_per_day'))::integer, 0) then
    raise exception 'You have reached your daily % limit.', _kind using errcode = 'P0001';
  end if;

  select count(*) into _count from public.generation_jobs
  where kind = _kind and status <> 'failed' and created_at > now() - interval '24 hours';
  if _count >= coalesce((_limits ->> (_kind::text || '_global_per_day'))::integer, 0) then
    raise exception 'Studio has reached today''s % capacity. Please try again tomorrow.', _kind using errcode = 'P0001';
  end if;

  insert into public.generation_jobs (user_id, kind, prompt, settings, idempotency_key)
  values (_uid, _kind, _prompt, _clean, _idempotency_key)
  returning * into _job;
  return _job;
end;
$$;

revoke execute on function public.create_generation_job(public.studio_creation_kind, text, jsonb, uuid) from public, anon;
grant execute on function public.create_generation_job(public.studio_creation_kind, text, jsonb, uuid) to authenticated, service_role;

-- Fail jobs stuck in progress (worker crash, lost callback). Called by the scheduler below.
create or replace function public.fail_stale_generation_jobs(_older_than interval default interval '15 minutes')
returns integer
language sql
security definer
set search_path = public
as $$
  with stale as (
    update public.generation_jobs
    set status = 'failed', error_message = 'Timed out', completed_at = now()
    where status in ('queued', 'processing')
      and coalesce(started_at, created_at) < now() - _older_than
    returning 1
  )
  select count(*)::integer from stale
$$;
revoke execute on function public.fail_stale_generation_jobs(interval) from public, anon, authenticated;
grant execute on function public.fail_stale_generation_jobs(interval) to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('studio-fail-stale-jobs', '*/5 * * * *', 'select public.fail_stale_generation_jobs()');
  else
    raise notice 'pg_cron not available: schedule fail_stale_generation_jobs() another way';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Creations: link to stored files and model
-- ---------------------------------------------------------------------------
alter table public.creations
  add column storage_path text,
  add column mime_type text,
  add column model text;

-- ---------------------------------------------------------------------------
-- 5. Private storage for generated media
--    Files live at creations/<user_id>/<creation-or-job-id>.<ext>.
--    Only the backend (service role) writes. Owners can read (signed URLs) and delete.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('creations', 'creations', false, 52428800, array['image/png', 'image/jpeg', 'image/webp', 'video/mp4'])
on conflict (id) do nothing;

create policy "Creators can read their own creation files"
on storage.objects for select to authenticated
using (bucket_id = 'creations' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Creators can delete their own creation files"
on storage.objects for delete to authenticated
using (bucket_id = 'creations' and (storage.foldername(name))[1] = (select auth.uid())::text);
