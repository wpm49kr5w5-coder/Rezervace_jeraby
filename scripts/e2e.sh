#!/usr/bin/env bash
# Spustí E2E testy proti lokální testovací DB a testovací náhradě Supabase API.
# Předpoklad: lokální PostgreSQL, Google Chrome a sestavená aplikace (npm run build)
# spuštěná s .env.e2e (viz docs/TESTOVANI.md).
set -euo pipefail
DB="${TEST_DATABASE_URL:-postgres://postgres:postgres@localhost:5432/crane_test}"
run() {
  ./scripts/test-db-reset.sh >/dev/null
  psql "$DB" -q -o /dev/null -v ON_ERROR_STOP=1 -f tests/e2e/seed.sql
  node tests/e2e/fake-supabase.mjs > /tmp/fake-supabase.log 2>&1 &
  FAKE=$!
  sleep 1
  node "tests/e2e/$1" || STATUS=$?
  kill $FAKE 2>/dev/null || true
  wait $FAKE 2>/dev/null || true
  return ${STATUS:-0}
}
run public-flow.mjs
run admin-flow.mjs
