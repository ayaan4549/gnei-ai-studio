# Studio database and access rules

## Tables

### `public.profiles`
One row per Studio account: `id`, `display_name`, optional `avatar_url`, `preferred_aspect_ratio`, `email_updates`, `created_at`, `updated_at`.
- Creator: read their own profile; update only `display_name`, `avatar_url`, `preferred_aspect_ratio`, `email_updates`. Suspension columns are admin/backend only. Profiles are created by the signup trigger.
- Admin: read all profiles; no admin edit policy.
- Anonymous: no grants or policies.

### `public.user_roles`
Separate role assignments using `admin` or `user`, unique per user/role.
- Creator: read only their own assignments.
- Admin: read assignments.
- No browser insert, update or delete grants. The signup trigger assigns `user`; privileged backend SQL grants the first admin.

### `public.generation_jobs`
Private prompt jobs with `user_id`, `kind` (`image`/`video`), `prompt`, `status` (`queued`/`processing`/`completed`/`failed`), JSON `settings`, error and timestamp fields.
- Creator: read their own jobs. Jobs are created only through `create_generation_job()`, which checks sign-in, suspension, input, per-user and global daily limits, and the active-job cap, and is idempotent per request id.
- Creator cannot insert or change jobs directly.
- Admin: read all jobs.
- Backend worker: full access to move jobs through their states (RunPod images, mock video).

### `public.creations`
Private library records with `user_id`, optional unique `job_id`, `kind`, `title`, `prompt`, JSON `result`, `is_favorite` and timestamps.
- Creator: read and delete their own records; column grants limit updates to `title` and `is_favorite`.
- Creator cannot directly insert results or edit `user_id`, `job_id`, `kind` or `result`.
- Admin: read all creations.
- Backend worker: creates result rows when a job completes.

## Enforcement
Every table has RLS enabled. Policies use `(select auth.uid())`; the `has_role` helper is `SECURITY DEFINER`, revoked from public/anonymous and granted only to authenticated/service roles. Indexes cover user-and-date library/job lookups and admin newest-first lists.

### `public.admin_settings`
Key/value settings. `generation_limits` holds the daily limits and the `generation_enabled` switch. Admins can read; only the backend can change.

### Storage bucket `creations` (private)
Files at `<user_id>/<file>`. Owners can read (through short-lived signed links) and delete their own files. Only the backend uploads.

The authoritative migrations are in `supabase/migrations/`. Apply later schema changes through new migrations rather than editing applied history.

## Privacy and lifecycle
Profiles and roles cascade on auth-account deletion. Jobs and creations reference `profiles` and cascade with that profile. No anonymous table grants exist. Email addresses remain in the managed auth system rather than being copied into public profiles.
