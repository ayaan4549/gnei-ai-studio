# GNEI AI Studio setup

## Architecture
- Parent website: https://gneiai.co.uk (unchanged by this application)
- Proposed Studio origin: https://studio.gneiai.co.uk
- Frontend: this standalone `studio/` React + Vite + TypeScript app
- Backend: the dedicated Lovable Cloud project provisioned for Studio
- Generation: authenticated mock worker only; no AI APIs or GPU services

## Local development
1. Install Bun.
2. Keep the supplied public project-level `.env` beside the `studio/` directory. It contains only the Cloud browser URL, project identifier and publishable key; it contains no service-role or database password.
3. Run `cd studio && bun install && bun run dev`.
4. Open `http://localhost:5173`.
5. Register with a real inbox. Email confirmation is required before the first sign-in.

For a separate standalone checkout, copy `.env.example` to a project-level `.env` and supply the public values for Studio's own Cloud backend. Never use credentials from another GNEI product.

## Registration and recovery
- Registration collects display name, email and password. A database trigger creates the profile and ordinary `user` role.
- The confirmation link returns to the application's origin.
- Password recovery links to `/reset-password`; that route is intentionally public.
- Signed-in password changes require the current password. Leaked-password protection is enabled.

## First administrator
Ordinary users cannot grant themselves roles. After creating the intended administrator account, obtain that user's UUID from the Cloud Users area, then run this one-time backend SQL as a privileged operator:

```sql
insert into public.user_roles (user_id, role)
values ('PASTE_STUDIO_USER_UUID', 'admin')
on conflict do nothing;
```

Do not put an administrator UUID, role grant or credential in browser code. Remove the role with a protected backend operation when access is no longer needed.

## Mock generation
The browser inserts a `queued` job. The `mock-generation` function validates the bearer token, reads the job through the caller's RLS-scoped connection, verifies ownership and queued state, then uses the backend worker role to create a labelled mock result. It has no provider credentials and makes no external AI calls.

## Verification commands
```bash
cd studio
bun run test
bun run typecheck
bun run build
```

The production output is `studio/dist/`. Do not deploy until separately approved.
