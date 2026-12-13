# Setup

## 1. Environment variables

### Browser (`.env`, safe to expose)
| Name | Where to find it |
|---|---|
| `VITE_SUPABASE_URL` | Supabase > Project Settings > API > Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase > Project Settings > API Keys > publishable key (`sb_publishable_…`) |
| `VITE_SUPABASE_PROJECT_ID` | The project ref (the part before `.supabase.co`) |

### Backend function secrets (Supabase > Edge Functions > Secrets)
| Name | Needed | Notes |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Yes | Provided automatically by Supabase. Never put the service role key in `.env` or the browser. |
| `STUDIO_ALLOWED_ORIGINS` | Recommended | Comma-separated, e.g. `https://studio.gneiai.co.uk,http://localhost:5173`. If empty, any origin may call the functions (they still require a signed-in user). |
| `RUNPOD_API_KEY`, `RUNPOD_ENDPOINT_ID` | Yes, for images | RunPod serverless endpoint running `runpod/worker-comfyui:5.10.0-flux1-schnell` (Active workers 0, Max workers 1). |

## 2. Database

With the [Supabase CLI](https://supabase.com/docs/guides/cli):

```bash
supabase login
supabase link --project-ref <project-ref>
supabase db push                 # applies supabase/migrations in order
supabase functions deploy submit-generation
supabase functions deploy delete-account
```

Migrations:
1. `20261213150000_studio_foundation.sql`: profiles, roles, jobs, creations, Row Level Security.
2. `20261213190000_jobs_limits_storage.sql`: server-side job creation with limits, admin settings, account suspension, cost columns, stale-job sweeper (pg_cron, every 5 minutes), private `creations` storage bucket.

## 3. Auth settings (Supabase > Authentication)
- Site URL: `http://localhost:5173` for development; `https://studio.gneiai.co.uk` only once deployment is approved.
- Redirect URLs: add `<origin>/reset-password`.
- Email confirmation: on. The built-in email sender is rate-limited and meant for testing; a real SMTP provider is needed before public launch.

## 4. First administrator
After signing up, run once in the SQL editor:

```sql
insert into public.user_roles (user_id, role)
values ('<user uuid from Authentication > Users>', 'admin')
on conflict do nothing;
```

## 5. Changing limits
```sql
update public.admin_settings
set value = value || '{"image_per_user_per_day": 5}'
where key = 'generation_limits';
-- Emergency stop for all generation:
update public.admin_settings
set value = value || '{"generation_enabled": false}'
where key = 'generation_limits';
```

## 6. Suspending a user
```sql
update public.profiles set suspended_at = now(), suspension_reason = '...' where id = '<uuid>';
```

## 7. Real image generation (RunPod)
Flow: `submit-generation` reserves 1 credit and sends the job to RunPod with a webhook to
`generation-webhook`. The webhook stores the PNG at `creations/<user_id>/<job_id>.png` and
completes the job. If the webhook is lost, pg_cron calls `reconcile-generations` every 30 s
while GPU jobs are running. Failures refund the credit; jobs stuck 15 min are failed and refunded.

One-time SQL after deploying (values are project-specific, not in migrations):
```sql
insert into public.admin_settings (key, value) values
 ('functions_base_url', to_jsonb('https://<project-ref>.supabase.co/functions/v1'::text)),
 ('worker_token', to_jsonb(encode(extensions.gen_random_bytes(32),'hex')))
on conflict (key) do nothing;
```
Pricing and budget live in `admin_settings.generation_limits`: `signup_credits` (10),
`image_credit_cost` (1), `monthly_gpu_budget_usd` (20, a hard stop), `gpu_cost_usd_per_second`
(0.00037, a conservative estimate used for the recorded cost).

`gpu-smoke-test` is an operator-only tool (token in `admin_settings.smoke_test_token`) for
sending a test prompt or checking endpoint health without the app.
