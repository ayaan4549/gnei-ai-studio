-- Defence in depth: the GPU accounting functions already refuse callers who are not
-- the backend (or an admin, for the report). This also removes EXECUTE from the API
-- roles so they do not appear as callable RPCs at all.
revoke execute on function public.record_gpu_cost(uuid, numeric, boolean) from public, anon, authenticated;
revoke execute on function public.record_operator_gpu_usage(text, numeric) from public, anon, authenticated;
revoke execute on function public.gpu_limits() from public, anon, authenticated;
revoke execute on function public.gpu_spend_this_month() from public, anon, authenticated;
revoke execute on function public.gpu_budget_allows_new_job() from public, anon, authenticated;
revoke execute on function public.enforce_signup_allowlist() from public, anon, authenticated;
revoke execute on function public.admin_gpu_usage(date) from public, anon;
grant execute on function public.record_gpu_cost(uuid, numeric, boolean) to service_role;
grant execute on function public.record_operator_gpu_usage(text, numeric) to service_role;
grant execute on function public.gpu_limits() to service_role;
grant execute on function public.gpu_spend_this_month() to service_role;
grant execute on function public.gpu_budget_allows_new_job() to service_role;
grant execute on function public.admin_gpu_usage(date) to authenticated, service_role;
