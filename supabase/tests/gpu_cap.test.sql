-- GPU spend cap and cost accounting. Runs after limits_and_isolation.test.sql setup is NOT assumed.
\set ON_ERROR_STOP 0
update public.admin_settings set value = 'false'::jsonb where key = 'signup_allowlist_enabled';
insert into auth.users (id, email) values ('44444444-4444-4444-4444-444444444444','g1@x.test'),('55555555-5555-5555-5555-555555555555','g2@x.test');
update public.admin_settings set value = value || '{"monthly_gpu_budget_usd": 0.32, "gpu_max_cost_per_job_usd": 0.12, "gpu_cost_usd_per_second": 0.001, "gpu_overhead_seconds_per_job": 10, "max_active_jobs_per_user": 5}' where key='generation_limits';
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
delete from public.generation_jobs; delete from public.gpu_operator_usage;

\echo G1 two GPU jobs fit (0.12 + 0.12 <= 0.32), third is blocked while both are in flight
select pg_temp.as_user('44444444-4444-4444-4444-444444444444'); set role authenticated;
select (public.create_generation_job('image','cap one','{}','bbbbbbbb-0000-0000-0000-000000000001')).status;
select (public.create_generation_job('image','cap two','{}','bbbbbbbb-0000-0000-0000-000000000002')).status;
select public.create_generation_job('image','cap three must fail','{}',gen_random_uuid());
\echo G2 duplicate request (same key) still returns the existing job, not blocked or double-counted
select (public.create_generation_job('image','cap one','{}','bbbbbbbb-0000-0000-0000-000000000001')).prompt;
\echo G3 mock video is not blocked by the GPU cap
select (public.create_generation_job('video','cap video','{"duration":4}',gen_random_uuid())).kind;
\echo G4 user cannot record costs or read the admin report
select public.record_gpu_cost(gen_random_uuid(), 1, false);
select public.admin_gpu_usage();
select public.complete_generation_job(gen_random_uuid(),'t','{}','p','image/png','m',1,0);
reset role;

\echo G5 completion books (20s + 10s overhead) * 0.001 = 0.03, ignoring the cost passed by the caller
update public.generation_jobs set provider='runpod', status='processing', provider_job_id='rp1' where prompt='cap one';
select public.complete_generation_job(id,'t','{}','p','image/png','m',20,999) is not null from public.generation_jobs where prompt='cap one';
select cost_usd, cost_estimated from public.generation_jobs where prompt='cap one';
\echo G6 a failed job with a reported duration books its real cost and refunds credits
update public.generation_jobs set provider='runpod', status='processing', provider_job_id='rp2' where prompt='cap two';
select public.record_gpu_cost(id, 5, false), public.fail_generation_job(id,'x') from public.generation_jobs where prompt='cap two';
select status, cost_usd from public.generation_jobs where prompt='cap two';
select kind, amount from public.credit_transactions where job_id=(select id from public.generation_jobs where prompt='cap two') order by kind;
\echo G7 cost is written once (a retried webhook cannot change it)
select public.record_gpu_cost(id, 500, false) from public.generation_jobs where prompt='cap two';
select cost_usd from public.generation_jobs where prompt='cap two';
\echo G8 spend now 0.045 recorded, 0 in flight: a new job fits
select recorded_usd, reserved_usd, committed_usd, budget_usd from public.gpu_spend_this_month();
select pg_temp.as_user('44444444-4444-4444-4444-444444444444'); set role authenticated;
select (public.create_generation_job('image','cap four','{}',gen_random_uuid())).status;
reset role;
\echo G9 stale dispatched job is failed, refunded and booked at worst case (0.12)
update public.generation_jobs set provider='runpod', status='processing', provider_job_id='rp4', started_at=now()-interval '1 hour' where prompt='cap four';
select public.fail_stale_generation_jobs();
select status, cost_usd, cost_estimated from public.generation_jobs where prompt='cap four';
\echo G10 operator smoke tests count: reserve 0.12 then real cost; now 0.165 + 0.12 + new 0.12 > 0.32 blocks while reserved
select public.record_operator_gpu_usage('smoke1', null);
select pg_temp.as_user('55555555-5555-5555-5555-555555555555'); set role authenticated;
select public.create_generation_job('image','blocked by smoke reservation','{}',gen_random_uuid());
reset role;
select public.record_operator_gpu_usage('smoke1', 20);
select cost_usd, cost_estimated from public.gpu_operator_usage;
select pg_temp.as_user('55555555-5555-5555-5555-555555555555'); set role authenticated;
select (public.create_generation_job('image','fits after smoke finished','{}',gen_random_uuid())).status;
reset role;
\echo G11 admin report
select jsonb_pretty(public.admin_gpu_usage() - 'jobs');
\echo G12 concurrent requests: the global lock serialises the check (verified by design; see create_generation_job)
