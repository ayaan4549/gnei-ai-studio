# GNEI AI Studio

The GNEI AI Studio web application, owned by GNEI AI Labs. This repository is
separate from the GNEI AI Labs website (`gnei-ai-labs`) and has its own
Supabase project.

**Current status:** generation is **mock only**. No AI model, GPU or payment
service is connected yet. Nothing is deployed to production.

## What is here

| Path | What it is |
|---|---|
| `src/` | React + Vite + TypeScript + Tailwind front end |
| `supabase/migrations/` | Database schema, security rules and storage bucket, in order |
| `supabase/functions/submit-generation` | Creates a job (with limits) and runs it in the background |
| `supabase/functions/delete-account` | Deletes a user's files and account |
| `supabase/tests/` | Local SQL checks for limits, isolation and storage rules |
| `docs/` | Setup, schema, migration, deployment notes |

## Quick start

```bash
cp .env.example .env      # fill in your Supabase URL and publishable key
bun install
bun run dev               # http://localhost:5173
```

Checks: `bun run typecheck`, `bun run test`, `bun run build`, and
`supabase/tests/run_local.sh` for the database rules.

See [docs/SETUP.md](docs/SETUP.md) for the full setup and
[docs/MIGRATION.md](docs/MIGRATION.md) for moving off Lovable Cloud.
