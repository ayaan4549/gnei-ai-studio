#!/usr/bin/env bash
# Applies all migrations to a throwaway local Postgres (with minimal stand-ins for
# Supabase's auth and storage schemas) and runs the SQL behaviour checks.
# Usage: PGHOST=/tmp PGPORT=5432 PGUSER=postgres supabase/tests/run_local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
db="studio_test_$$"
createdb "$db"
trap 'dropdb "$db"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db" -f supabase/tests/local_supabase_stub.sql
for f in supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$db" -f "$f"; done
psql -q -d "$db" -f supabase/tests/limits_and_isolation.test.sql
psql -q -d "$db" -f supabase/tests/gpu_cap.test.sql
