#!/usr/bin/env bash
# Vytvoří čistou testovací databázi a aplikuje migrace (lokální PostgreSQL).
set -euo pipefail
DB_URL_ADMIN="${TEST_DB_ADMIN_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
DB_NAME="${TEST_DB_NAME:-crane_test}"
psql "$DB_URL_ADMIN" -q -v ON_ERROR_STOP=1 -c "drop database if exists $DB_NAME with (force)" -c "create database $DB_NAME"
DB_URL="${DB_URL_ADMIN%/*}/$DB_NAME"
psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do
  psql "$DB_URL" -q -v ON_ERROR_STOP=1 -f "$f"
done
echo "OK: $DB_URL"
