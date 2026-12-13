-- GNEI AI Studio: credits, real (RunPod) image jobs, completion/failure with refunds.
-- Builds on 20261213190000_jobs_limits_storage.sql. No data is deleted.

-- ---------------------------------------------------------------------------
-- 1. Credits
-- ---------------------------------------------------------------------------
create type public.credit_transaction_kind as enum ('grant', 'reserve', 'refund', 'charge', 'adjust');

create table public.credit_wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
grant select on public.credit_wallets to authenticated;
grant all on public.credit_wallets to service_role;
alter table public.credit_wallets enable row level security;
create policy "Creators and admins can view wallets"
on public.credit_wallets for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create trigger credit_wallets_set_updated_at before update on public.credit_wallets
for each row execute function public.set_updated_at();

create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  job_id uuid references public.generation_jobs(id) on delete set null,
  kind public.credit_transaction_kind not null,
  amount integer not null,
  note text,
  created_at timestamptz not null default now()
);
-- One reserve, one refund and one charge per job at most: makes retries safe.
create unique index credit_transactions_job_kind_idx on public.credit_transactions (job_id, kind)
  where job_id is not null and kind in ('reserve', 'refund', 'charge');
create index credit_transactions_user_created_idx on public.credit_transactions (user_id, created_at desc);
grant select on public.credit_transactions to authenticated;
grant all on public.credit_transactions to service_role;
alter table public.credit_transactions enable row level security;
create policy "Creators and admins can view credit transactions"
on public.credit_transactions for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));

alter table public.generation_jobs add column credits_reserved integer not null default 0;

-- Pricing and budget settings (merged into the existing limits row).
update public.admin_settings
set value = value || jsonb_build_object(
  'signup_credits', 10,
  'image_credit_cost', 1,
  'video_credit_cost', 0,
  'monthly_gpu_budget_usd', 20,
  'gpu_cost_usd_per_second', 0.00037
)
where key = 'generation_limits';

-- New accounts get a wallet with the starter allowance.
create or replace function public.handle_new_studio_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _credits integer;
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 'Creator'), 80)
  );
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  select coalesce((value ->> 'signup_credits')::integer, 0) into _credits
  from public.admin_settings where key = 'generation_limits';
  insert into public.credit_wallets (user_id, balance) values (new.id, coalesce(_credits, 0));
  if coalesce(_credits, 0) > 0 then
    insert into public.credit_transactions (user_id, kind, amount, note) values (new.id, 'grant', _credits, 'Starter allowance');
  end if;
  return new;
end;
$$;

-- Wallets for any accounts created before this migration.
insert into public.credit_wallets (user_id, balance)
select p.id, coalesce((select (value ->> 'signup_credits')::integer from public.admin_settings where key = 'generation_limits'), 0)
from public.profiles p
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Job creation: adds monthly GPU budget check and credit reservation
-- ---------------------------------------------------------------------------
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
  _cost integer;
  _spent numeric;
begin
  if _uid is null then
    raise exception 'Sign in to create.' using errcode = '28000';
  end if;
  if _idempotency_key is null then
    raise exception 'A request id is required.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('studio-job:' || _uid::text, 0));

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

  select value into _limits from public.admin_settings where key = 'generation_limits';
  _limits := coalesce(_limits, '{}'::jsonb);
  if coalesce((_limits ->> 'generation_enabled')::boolean, false) is not true then
    raise exception 'Generation is paused. Please try again later.' using errcode = 'P0001';
  end if;

  -- Hard monthly GPU spending cap (recorded job costs this calendar month, UTC).
  select coalesce(sum(cost_usd), 0) into _spent from public.generation_jobs
  where created_at >= date_trunc('month', now());
  if _spent >= coalesce((_limits ->> 'monthly_gpu_budget_usd')::numeric, 0) then
    raise exception 'Studio has reached its monthly generation budget. Please try again later.' using errcode = 'P0001';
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

  -- Reserve credits atomically; refunded if the job fails.
  _cost := greatest(coalesce((_limits ->> (_kind::text || '_credit_cost'))::integer, 0), 0);
  if _cost > 0 then
    update public.credit_wallets set balance = balance - _cost
    where user_id = _uid and balance >= _cost;
    if not found then
      raise exception 'You do not have enough credits.' using errcode = 'P0001';
    end if;
  end if;

  insert into public.generation_jobs (user_id, kind, prompt, settings, idempotency_key, credits_reserved)
  values (_uid, _kind, _prompt, _clean, _idempotency_key, _cost)
  returning * into _job;

  if _cost > 0 then
    insert into public.credit_transactions (user_id, job_id, kind, amount, note)
    values (_uid, _job.id, 'reserve', -_cost, 'Reserved for ' || _kind::text);
  end if;
  return _job;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Finishing jobs (backend only). Both are idempotent.
-- ---------------------------------------------------------------------------
create or replace function public.fail_generation_job(_job_id uuid, _message text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  _job public.generation_jobs;
begin
  update public.generation_jobs
  set status = 'failed', error_message = left(coalesce(_message, 'Generation failed.'), 500), completed_at = now()
  where id = _job_id and status in ('queued', 'processing')
  returning * into _job;
  if not found then
    return false;
  end if;
  if _job.credits_reserved > 0 then
    insert into public.credit_transactions (user_id, job_id, kind, amount, note)
    values (_job.user_id, _job.id, 'refund', _job.credits_reserved, 'Refund: generation failed')
    on conflict do nothing;
    if found then
      update public.credit_wallets set balance = balance + _job.credits_reserved where user_id = _job.user_id;
    end if;
  end if;
  return true;
end;
$$;

create or replace function public.complete_generation_job(
  _job_id uuid,
  _title text,
  _result jsonb,
  _storage_path text,
  _mime_type text,
  _model text,
  _gpu_seconds numeric,
  _cost_usd numeric
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _job public.generation_jobs;
  _creation_id uuid;
begin
  update public.generation_jobs
  set status = 'completed', completed_at = now(), error_message = null,
      gpu_seconds = _gpu_seconds, cost_usd = _cost_usd
  where id = _job_id and status in ('queued', 'processing')
  returning * into _job;
  if not found then
    select id into _creation_id from public.creations where job_id = _job_id;
    return _creation_id;
  end if;

  insert into public.creations (user_id, job_id, kind, title, prompt, result, storage_path, mime_type, model)
  values (_job.user_id, _job.id, _job.kind, left(coalesce(nullif(_title, ''), 'Untitled'), 120), _job.prompt,
          coalesce(_result, '{}'::jsonb), _storage_path, _mime_type, _model)
  on conflict (job_id) do update set storage_path = excluded.storage_path
  returning id into _creation_id;

  if _job.credits_reserved > 0 then
    insert into public.credit_transactions (user_id, job_id, kind, amount, note)
    values (_job.user_id, _job.id, 'charge', 0, 'Reserved credits used')
    on conflict do nothing;
  end if;
  return _creation_id;
end;
$$;

revoke execute on function public.fail_generation_job(uuid, text) from public, anon, authenticated;
grant execute on function public.fail_generation_job(uuid, text) to service_role;
revoke execute on function public.complete_generation_job(uuid, text, jsonb, text, text, text, numeric, numeric) from public, anon, authenticated;
grant execute on function public.complete_generation_job(uuid, text, jsonb, text, text, text, numeric, numeric) to service_role;

-- The stale-job sweeper now refunds as well.
create or replace function public.fail_stale_generation_jobs(_older_than interval default interval '15 minutes')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  _id uuid;
  _count integer := 0;
begin
  for _id in
    select id from public.generation_jobs
    where status in ('queued', 'processing') and coalesce(started_at, created_at) < now() - _older_than
  loop
    if public.fail_generation_job(_id, 'Timed out. Your credits were refunded.') then
      _count := _count + 1;
    end if;
  end loop;
  return _count;
end;
$$;
revoke execute on function public.fail_stale_generation_jobs(interval) from public, anon, authenticated;
grant execute on function public.fail_stale_generation_jobs(interval) to service_role;

create index generation_jobs_provider_job_idx on public.generation_jobs (provider_job_id) where provider_job_id is not null;

-- ---------------------------------------------------------------------------
-- 4. Safety net: every 30 seconds, if GPU jobs are in progress, ask the
--    reconcile-generations function to check them (in case a webhook was lost).
--    Needs admin_settings rows 'functions_base_url' and 'worker_token'.
-- ---------------------------------------------------------------------------
create or replace function public.kick_generation_reconciler()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _base text;
  _token text;
begin
  if not exists (
    select 1 from public.generation_jobs
    where status = 'processing' and provider = 'runpod' and started_at < now() - interval '20 seconds'
  ) then
    return;
  end if;
  select value #>> '{}' into _base from public.admin_settings where key = 'functions_base_url';
  select value #>> '{}' into _token from public.admin_settings where key = 'worker_token';
  if _base is null or _token is null then
    return;
  end if;
  perform net.http_post(
    url := _base || '/reconcile-generations',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-token', _token),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke execute on function public.kick_generation_reconciler() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('studio-reconcile-generations', '30 seconds', 'select public.kick_generation_reconciler()');
  else
    raise notice 'pg_net/pg_cron not available: reconcile-generations must be scheduled another way';
  end if;
end $$;
