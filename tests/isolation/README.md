# Isolation tests

Cross-client access tests: each one signs in as one client and tries to read or
change another client's data through every route, query and storage path. Any
failure blocks the release.

Run with `pnpm --filter isolation-tests test`. They build a database from every
migration in memory, so no Docker or Supabase project is needed. Every new
module adds its own test here.

- `tenant-data.test.mjs`: every client table has `tenant_id`, an index and a
  policy; rows take their owner's client; per-client numbering and GST filing;
  the token claim.
- The backend side (the filter on every query) is covered by
  `apps/backend/tests/tenantScope.test.ts`.
