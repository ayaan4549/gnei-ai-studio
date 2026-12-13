\set ON_ERROR_STOP 0
update public.admin_settings set value = 'false'::jsonb where key = 'signup_allowlist_enabled';
insert into auth.users (id, raw_user_meta_data) values ('11111111-1111-1111-1111-111111111111','{"display_name":"A"}'),('22222222-2222-2222-2222-222222222222','{}');
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, false); end $$;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
set role authenticated;
\echo T1 direct insert must fail
insert into public.generation_jobs (user_id, kind, prompt) values ('11111111-1111-1111-1111-111111111111','image','hello');
\echo T2 create job ok
select status, settings from public.create_generation_job('image','  a red fox  ','{"aspectRatio":"1:1","style":"Editorial","evil":1}','aaaaaaaa-0000-0000-0000-000000000001');
\echo T3 idempotent retry returns same job, count stays 1
select (public.create_generation_job('image','other','{}','aaaaaaaa-0000-0000-0000-000000000001')).prompt; select count(*) from public.generation_jobs;
\echo T4 bad aspect fails
select public.create_generation_job('image','a red fox','{"aspectRatio":"3:1"}',gen_random_uuid());
\echo T5 bad duration fails
select public.create_generation_job('video','a red fox','{"duration":"99999999999"}',gen_random_uuid());
\echo T6 second active ok, third active fails
select (public.create_generation_job('image','fox two','{}',gen_random_uuid())).status;
select public.create_generation_job('image','fox three','{}',gen_random_uuid());
\echo T7 suspended column update must fail; display_name ok
update public.profiles set suspended_at = null where id = auth.uid();
update public.profiles set display_name='Alice' where id = auth.uid();
\echo T8 settings hidden from user
select count(*) from public.admin_settings;
\echo T9 user B sees no A jobs
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select count(*) from public.generation_jobs;
reset role;
\echo T10 daily limit: 10 image jobs allowed, the 11th must fail
update public.generation_jobs set status='completed';
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
set role authenticated;
do $$ declare i int; begin for i in 1..8 loop perform public.create_generation_job('image','fox','{}',gen_random_uuid()); reset role; update public.generation_jobs set status='completed'; set role authenticated; end loop; end $$;
select count(*) as a_jobs from public.generation_jobs;
select public.create_generation_job('image','fox 11 must fail','{}',gen_random_uuid());
\echo T11 video still allowed
select (public.create_generation_job('video','fox video','{"duration":8}',gen_random_uuid())).settings;
reset role;
\echo T12 suspended user blocked
update public.profiles set suspended_at=now() where id='22222222-2222-2222-2222-222222222222';
select pg_temp.as_user('22222222-2222-2222-2222-222222222222'); set role authenticated;
select public.create_generation_job('image','fox','{}',gen_random_uuid());
reset role;
\echo T13 storage: B cannot read A file, A can
insert into storage.objects (bucket_id,name) values ('creations','11111111-1111-1111-1111-111111111111/x.png');
set role authenticated; select count(*) as b_sees from storage.objects;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111'); select count(*) as a_sees from storage.objects;
\echo T14 anon cannot call function
reset role; set role anon; select public.create_generation_job('image','fox','{}',gen_random_uuid());
reset role;
\echo T15 stale sweeper
update public.generation_jobs set status='processing', started_at=now()-interval '1 hour' where prompt='fox video';
select public.fail_stale_generation_jobs();
\echo C1 credits: new user C gets 10 starter credits; image job reserves 1
reset role;
insert into auth.users (id) values ('33333333-3333-3333-3333-333333333333');
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); set role authenticated;
select balance as c_balance_before from public.credit_wallets;
select (public.create_generation_job('image','credit fox','{}','cccccccc-0000-0000-0000-000000000001')).credits_reserved;
select balance as c_balance_after_reserve from public.credit_wallets;
\echo C2 user cannot change own balance
update public.credit_wallets set balance = 999;
reset role;
\echo C3 failure refunds once (second call is a no-op)
select public.fail_generation_job((select id from public.generation_jobs where idempotency_key='cccccccc-0000-0000-0000-000000000001'), 'boom');
select public.fail_generation_job((select id from public.generation_jobs where idempotency_key='cccccccc-0000-0000-0000-000000000001'), 'boom');
select balance as c_balance_after_refund from public.credit_wallets where user_id='33333333-3333-3333-3333-333333333333';
\echo C4 completion creates exactly one creation, charge recorded, credits stay spent
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); set role authenticated;
select public.create_generation_job('image','credit fox 2','{}','cccccccc-0000-0000-0000-000000000002') is not null as created;
reset role;
select public.complete_generation_job((select id from public.generation_jobs where idempotency_key='cccccccc-0000-0000-0000-000000000002'),'t','{}','33333333-3333-3333-3333-333333333333/x.png','image/png','flux1-schnell',20,0.0074) is not null as completed;
select public.complete_generation_job((select id from public.generation_jobs where idempotency_key='cccccccc-0000-0000-0000-000000000002'),'t','{}','33333333-3333-3333-3333-333333333333/x.png','image/png','flux1-schnell',20,0.0074) is not null as completed_again;
select count(*) as c_creations from public.creations where user_id='33333333-3333-3333-3333-333333333333';
select string_agg(kind::text || ':' || amount, ',' order by created_at) as c_ledger from public.credit_transactions where user_id='33333333-3333-3333-3333-333333333333';
select balance as c_final_balance from public.credit_wallets where user_id='33333333-3333-3333-3333-333333333333';
\echo C5 out of credits
update public.credit_wallets set balance = 0 where user_id='33333333-3333-3333-3333-333333333333';
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); set role authenticated;
select public.create_generation_job('image','broke fox','{}',gen_random_uuid());
\echo C6 user cannot call completion/fail functions
select public.fail_generation_job(gen_random_uuid(), 'x');
reset role;
\echo C7 monthly budget cap blocks new jobs
update public.admin_settings set value = value || '{"monthly_gpu_budget_usd": 0.001}' where key='generation_limits';
update public.credit_wallets set balance = 5 where user_id='33333333-3333-3333-3333-333333333333';
select pg_temp.as_user('33333333-3333-3333-3333-333333333333'); set role authenticated;
select public.create_generation_job('image','budget fox','{}',gen_random_uuid());
reset role;
