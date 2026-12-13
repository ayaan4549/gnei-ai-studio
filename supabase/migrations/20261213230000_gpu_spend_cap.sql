-- GPU spend accounting, a hard monthly cap enforced in the database, and an
-- admin-only usage report.
--
-- Security note: new functions check the caller themselves (service role or
-- admin), so they are safe even though Postgres grants EXECUTE to PUBLIC by
-- default. Users cannot insert jobs directly (see 20261213190000), so the only
-- way to start a GPU job is create_generation_job, which enforces the cap.

-- 1. Settings --------------------------------------------------------------
-- gpu_overhead_seconds_per_job: billed seconds RunPod adds outside executionTime
--   (cold start, idle before scale-down). An estimate; RunPod billing is the truth.
-- gpu_max_cost_per_job_usd: worst-case cost reserved for a job that is still
--   running or failed without a reported duration (300 s timeout + overhead).
update public.admin_settings
set value = value
  || jsonb_build_object('gpu_overhead_seconds_per_job', 10)
  || jsonb_build_object('gpu_max_cost_per_job_usd', 0.12),
    updated_at = now()
where key = 'generation_limits'
  and not (value ? 'gpu_max_cost_per_job_usd');

-- 2. Columns ---------------------------------------------------------------
alter table public.generation_jobs
  add column if not exists cost_estimated boolean not null default false;

-- GPU work that is not a customer job (operator smoke tests).
create table if not exists public.gpu_operator_usage (
  provider_job_id text primary key,
  purpose text not null default 'smoke-test',
  gpu_seconds numeric(10,2),
  cost_usd numeric(10,5),
  cost_estimated boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.gpu_operator_usage enable row level security;
create policy "Admins read operator GPU usage" on public.gpu_operator_usage
  for select to authenticated using (public.has_role((select auth.uid()), 'admin'));

-- 3. Helpers ---------------------------------------------------------------
create or replace function public.studio_is_backend()
returns boolean
language sql
stable
as $$
  -- True for the service role (edge functions) and for direct database sessions such as
  -- pg_cron or the SQL editor. False for signed-in users and anonymous API callers.
  select case
    when nullif(current_setting('request.jwt.claims', true), '') is not null
      then (current_setting('request.jwt.claims', true)::jsonb ->> 'role') = 'service_role'
    else current_setting('role') not in ('anon', 'authenticated')
  end;
$$;

create or replace function public.gpu_limits()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select value from public.admin_settings where key = 'generation_limits'), '{}'::jsonb);
$$;

-- Money committed this calendar month (UTC): recorded job costs, operator usage,
-- and a worst-case reservation for each GPU job still queued or running.
create or replace function public.gpu_spend_this_month()
returns table (recorded_usd numeric, reserved_usd numeric, committed_usd numeric, budget_usd numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _l jsonb := public.gpu_limits();
  _max numeric := coalesce((_l ->> 'gpu_max_cost_per_job_usd')::numeric, 0.12);
  _rec numeric;
  _res numeric;
begin
  if not (public.studio_is_backend() or auth.uid() is not null) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  select coalesce(sum(cost_usd), 0) into _rec from public.generation_jobs
  where provider = 'runpod' and created_at >= date_trunc('month', now());
  _rec := _rec + coalesce((select sum(cost_usd) from public.gpu_operator_usage
                           where created_at >= date_trunc('month', now())), 0);
  select count(*) * _max into _res from public.generation_jobs
  where kind = 'image' and status in ('queued', 'processing') and cost_usd is null
    and created_at >= date_trunc('month', now());
  return query select _rec, _res, _rec + _res, coalesce((_l ->> 'monthly_gpu_budget_usd')::numeric, 0);
end;
$$;

create or replace function public.gpu_budget_allows_new_job()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _s record;
  _max numeric := coalesce((public.gpu_limits() ->> 'gpu_max_cost_per_job_usd')::numeric, 0.12);
begin
  select * into _s from public.gpu_spend_this_month();
  return _s.committed_usd + _max <= _s.budget_usd;
end;
$$;

-- 4. Record what a finished or failed GPU job cost (backend only, first write wins).
create or replace function public.record_gpu_cost(_job_id uuid, _gpu_seconds numeric, _estimated boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _l jsonb := public.gpu_limits();
  _rate numeric := coalesce((_l ->> 'gpu_cost_usd_per_second')::numeric, 0);
  _overhead numeric := coalesce((_l ->> 'gpu_overhead_seconds_per_job')::numeric, 0);
  _max numeric := coalesce((_l ->> 'gpu_max_cost_per_job_usd')::numeric, 0.12);
begin
  if not public.studio_is_backend() then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  update public.generation_jobs
  set gpu_seconds = _gpu_seconds,
      cost_usd = case when _estimated then _max else round((coalesce(_gpu_seconds, 0) + _overhead) * _rate, 5) end,
      cost_estimated = _estimated
  where id = _job_id and provider = 'runpod' and cost_usd is null;
end;
$$;

-- Operator smoke tests: reserve the worst case at start, replace it with the real cost when done.
create or replace function public.record_operator_gpu_usage(_provider_job_id text, _gpu_seconds numeric)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  _l jsonb := public.gpu_limits();
  _estimated boolean := _gpu_seconds is null;
  _cost numeric;
begin
  if not public.studio_is_backend() then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  _cost := case when _estimated then coalesce((_l ->> 'gpu_max_cost_per_job_usd')::numeric, 0.12)
                else round((_gpu_seconds + coalesce((_l ->> 'gpu_overhead_seconds_per_job')::numeric, 0))
                           * coalesce((_l ->> 'gpu_cost_usd_per_second')::numeric, 0), 5) end;
  insert into public.gpu_operator_usage (provider_job_id, gpu_seconds, cost_usd, cost_estimated)
  values (_provider_job_id, _gpu_seconds, _cost, _estimated)
  on conflict (provider_job_id) do update
    set gpu_seconds = excluded.gpu_seconds, cost_usd = excluded.cost_usd, cost_estimated = false
    where public.gpu_operator_usage.cost_estimated and not excluded.cost_estimated;
end;
$$;

-- 5. Completion now includes overhead in the cost, and never overwrites a recorded cost.
create or replace function public.complete_generation_job(
  _job_id uuid, _title text, _result jsonb, _storage_path text, _mime_type text,
  _model text, _gpu_seconds numeric, _cost_usd numeric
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
  if not public.studio_is_backend() then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  update public.generation_jobs
  set status = 'completed', completed_at = now(), error_message = null
  where id = _job_id and status in ('queued', 'processing')
  returning * into _job;
  if not found then
    select id into _creation_id from public.creations where job_id = _job_id;
    return _creation_id;
  end if;
  -- _cost_usd from older callers is ignored; cost is derived from settings in one place.
  perform public.record_gpu_cost(_job_id, _gpu_seconds, false);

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

-- 6. Stale sweeper: a GPU job that was dispatched but never reported back may
--    still have been billed, so it is booked at the worst-case cost.
create or replace function public.fail_stale_generation_jobs(_older_than interval default interval '15 minutes')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  _job record;
  _count integer := 0;
begin
  if not public.studio_is_backend() then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  for _job in
    select id, provider, provider_job_id from public.generation_jobs
    where status in ('queued', 'processing') and coalesce(started_at, created_at) < now() - _older_than
  loop
    if public.fail_generation_job(_job.id, 'Timed out. Your credits were refunded.') then
      _count := _count + 1;
      if _job.provider = 'runpod' and _job.provider_job_id is not null then
        perform public.record_gpu_cost(_job.id, null, true);
      end if;
    end if;
  end loop;
  return _count;
end;
$$;

-- 7. Admin report --------------------------------------------------------
create or replace function public.admin_gpu_usage(_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _from timestamptz := date_trunc('month', coalesce(_month::timestamptz, now()));
  _to timestamptz := _from + interval '1 month';
  _s record;
  _out jsonb;
begin
  if not (public.studio_is_backend() or public.has_role(auth.uid(), 'admin')) then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select * into _s from public.gpu_spend_this_month();
  select jsonb_build_object(
    'month', to_char(_from, 'YYYY-MM'),
    'budget_usd', _s.budget_usd,
    'recorded_usd', coalesce(sum(j.cost_usd), 0)
       + coalesce((select sum(cost_usd) from public.gpu_operator_usage where created_at >= _from and created_at < _to), 0),
    'operator_usd', coalesce((select sum(cost_usd) from public.gpu_operator_usage where created_at >= _from and created_at < _to), 0),
    'reserved_in_flight_usd', case when _from = date_trunc('month', now()) then _s.reserved_usd else 0 end,
    'remaining_usd', case when _from = date_trunc('month', now()) then greatest(_s.budget_usd - _s.committed_usd, 0) else null end,
    'cap_reached', case when _from = date_trunc('month', now()) then not public.gpu_budget_allows_new_job() else null end,
    'jobs_completed', count(*) filter (where j.status = 'completed'),
    'jobs_failed', count(*) filter (where j.status = 'failed'),
    'jobs_in_progress', count(*) filter (where j.status in ('queued', 'processing')),
    'jobs_estimated_cost', count(*) filter (where j.cost_estimated),
    'avg_cost_usd', round(avg(j.cost_usd) filter (where j.status = 'completed'), 5),
    'avg_gpu_seconds', round(avg(j.gpu_seconds) filter (where j.status = 'completed'), 2),
    'avg_total_seconds', round(avg(extract(epoch from (j.completed_at - j.created_at))) filter (where j.status = 'completed'), 1),
    'rate_usd_per_second', (public.gpu_limits() ->> 'gpu_cost_usd_per_second')::numeric,
    'overhead_seconds_per_job', (public.gpu_limits() ->> 'gpu_overhead_seconds_per_job')::numeric
  ) into _out
  from public.generation_jobs j
  where j.provider = 'runpod' and j.created_at >= _from and j.created_at < _to;

  return _out || jsonb_build_object('jobs', coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select j.id, j.created_at, j.status, j.gpu_seconds, j.cost_usd, j.cost_estimated,
             round(extract(epoch from (j.completed_at - j.created_at))::numeric, 1) as total_seconds,
             left(j.prompt, 80) as prompt
      from public.generation_jobs j
      where j.provider = 'runpod' and j.created_at >= _from and j.created_at < _to
      order by j.created_at desc limit 50
    ) x), '[]'::jsonb));
end;
$$;

-- 8. Job creation with the new cap (rest unchanged from 20261213210000).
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

  -- Hard monthly GPU spending cap. Only GPU (image) jobs are checked; mock video costs nothing.
  -- Recorded spend + a worst-case reservation for every GPU job still running + this job
  -- must fit inside the budget. A global lock makes concurrent requests check one at a time.
  if _kind = 'image' then
    perform pg_advisory_xact_lock(hashtextextended('studio-gpu-budget', 0));
    if not public.gpu_budget_allows_new_job() then
      raise exception 'Studio has reached its monthly GPU budget. New images are paused until next month.' using errcode = 'P0001';
    end if;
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

alter function public.studio_is_backend() set search_path = '';
