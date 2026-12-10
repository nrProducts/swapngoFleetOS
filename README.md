# Swapngo FleetOS

One codebase that runs the rental business for many EV rental operators
("clients"). Each client gets its own branded rider app, its own operator
console and its own data, all served from shared infrastructure.

It started as a full copy of Swapngo Fleet Hub (nrProducts/NR-EvScooters), which
keeps running Swapngo's live business from its own repo. Nothing here connects
to Fleet Hub's live services. Multi-tenancy (tenant_id, row-level security per
client, new tables) arrives in later PRs.

Architecture and decisions:
[Fleet Hub SaaS architecture](https://claude.ai/artifact/Pfbv9Hp6Mp16MP7xb96ifV)
(summary in [docs/architecture/](docs/architecture/README.md)).

## Folder layout

```
apps/
  backend/       Express API (Node)
  console/       operator console: admin + staff (React + Vite)
  rider/         rider app: Expo / React Native, also exported to web
  site/          public marketing site (React + Vite, prerendered)
  platform/      Swapngo SaaS team console (not built yet)
packages/
  tenancy/       client context, client-scoped DB client, storage paths, resolver
  entitlements/  plans, limits, trial rules
  integrations/  payments, GPS, battery swap, SMS, WhatsApp, email, push, KYC
  onboarding/    seeded client space, test-rental checklist, demo reset
  types/         database types generated from Supabase
  config/        shared lint and TypeScript settings
supabase/        migrations, edge functions, local stack config
tests/
  isolation/     cross-client access tests (block every release)
  e2e/           test-rental run from sign-up to rental end
docs/            setup, deploy and feature docs
```

## Local setup

See [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md). In short: Node 22, pnpm 9.15.0,
`pnpm install` at the repo root, then `pnpm dev:backend` / `pnpm dev:rider`.

## Branch flow

1. Feature branch (`feat/…`, `fix/…`, `chore/…`, `port/…`) → PR into `develop`.
2. `develop` deploys to UAT.
3. `develop` → PR into `main` → production.

Rules for PRs, migrations and the lockfile: [CONTRIBUTING.md](CONTRIBUTING.md).
Bringing a Fleet Hub fix across: [docs/PORTING.md](docs/PORTING.md).
