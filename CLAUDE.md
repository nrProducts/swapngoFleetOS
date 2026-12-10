# Rules for AI-assisted work in this repo

This is a multi-tenant SaaS: one codebase, many rental operators ("clients").
Architecture: https://claude.ai/artifact/Pfbv9Hp6Mp16MP7xb96ifV
(decision list in docs/architecture/README.md).

## Client isolation (applies from the tenancy PR onward)

- Every new business table has a `tenant_id` column, an index that starts
  with `tenant_id`, and an RLS policy that uses `current_tenant()`.
- Request code reads the client only from the login token, never from the
  URL, a query parameter or the request body.
- The service-role key is allowed only in background jobs and the platform
  console, and always for one named client. Never in request-handling code.
- No query reads across clients.
- Every new module gets an isolation test in `tests/isolation/`.

## Live services

- Never connect to, link to or deploy to Swapngo's live projects or accounts
  (Supabase, EAS, Render, payment and messaging providers). They belong to
  Fleet Hub, the old repo: nrProducts/NR-EvScooters.
- Never write secrets into the repo. `.env.example` files hold placeholders only.

## Migrations

- Never edit a merged migration. A schema change is always a new timestamped
  file in `supabase/migrations/`.

## Apps

- `apps/rider/CLAUDE.md` still applies to the rider app (read the versioned
  Expo docs before writing Expo code).
- Team rules for branches, PRs, migrations and the lockfile: CONTRIBUTING.md.
