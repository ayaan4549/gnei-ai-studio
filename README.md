# GNEI AI Studio

The GNEI AI Studio web application, owned by GNEI AI Labs. This repository is
separate from the GNEI AI Labs website (`gnei-ai-labs`) and has its own
Supabase project.

**Current status:** image generation is **real** (FLUX.1 Schnell on a RunPod
serverless GPU, called only from Supabase Edge Functions). Video generation is
still a labelled mock. No payments. Nothing is deployed to production; a private
preview for invited testers runs on GitHub Pages (see `docs/PREVIEW.md`).

## What is here

| Path | What it is |
|---|---|
| `src/` | React + Vite + TypeScript + Tailwind front end |
| `supabase/migrations/` | Database schema, security rules and storage bucket, in order |
| `supabase/functions/submit-generation` | Creates a job (limits, credits) and sends images to RunPod; video stays mock |
| `supabase/functions/generation-webhook`, `reconcile-generations` | Finish RunPod jobs and save images to private storage |
| `supabase/functions/gpu-smoke-test` | Operator-only one-image GPU check |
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
