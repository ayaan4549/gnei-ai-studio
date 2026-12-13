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
| `RUNPOD_API_KEY`, `RUNPOD_ENDPOINT_ID` | Phase 2 only | Not used yet. |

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
