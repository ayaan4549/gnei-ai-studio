# GNEI AI Studio

Independent Phase 2 creator application from **GNEI AI Labs**.

## Included
- React, Vite and TypeScript frontend with responsive navigation
- Email/password registration, confirmation, login, logout and password recovery
- Private creator profiles and account preferences
- Image Studio and Video Studio with validated mock jobs
- Private My Creations library with filters, favourites, details and deletion
- Server-enforced user isolation and a read-only, role-gated admin dashboard
- Lovable Cloud schema, RLS policies and authenticated mock-generation function

No AI provider, payment service or GPU worker is connected.

## Run locally

The app reads its public Cloud browser configuration from the project-level `.env` through `envDir` in `vite.config.ts`.

```bash
cd studio
bun install
bun run dev
```

The independent development server uses port **5173**, leaving the marketing website's port 8080 unchanged.

```bash
bun run test
bun run typecheck
bun run build
```

See `docs/SETUP.md`, `docs/SCHEMA.md` and `docs/HOSTINGER.md` for full setup, access rules and deployment instructions.
