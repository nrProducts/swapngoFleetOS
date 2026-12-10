# Contributing

## Branches

| Prefix | For |
|---|---|
| `feat/` | new features |
| `fix/` | bug fixes |
| `chore/` | tooling, config, docs, clean-up |
| `port/` | a Fleet Hub commit brought across ([docs/PORTING.md](docs/PORTING.md)) |

Branch from `develop`, open the PR into `develop`. `develop` → `main` is the
release PR.

## Pull requests

- Small PRs, one change each. A rename, a refactor and a feature are three PRs.
- 1 approving review required before merge.
- Squash merge by default.
- Fill in the PR template: what changed, why, how it was tested, whether it
  has migrations, whether it touches client isolation.

## Migrations

- A schema change is a **new timestamped file** in `supabase/migrations/`,
  made with `supabase migration new <name>`. Never hand-name a file.
- **Never edit a migration that has been merged.** Write a new one that
  corrects it.
- If another migration merges into `develop` before yours, rebase and
  **re-timestamp** yours (`supabase migration new` again, move the SQL over) so
  apply order matches merge order.
- Run `supabase db reset` locally before opening the PR.

## Lockfile

- One dependency PR at a time: adding, removing or upgrading a dependency is
  its own PR.
- On a `pnpm-lock.yaml` conflict: take `develop`'s lockfile
  (`git checkout origin/develop -- pnpm-lock.yaml`), rerun `pnpm install`, and
  commit the result. Never hand-merge the lockfile.

## Live services

Never use Swapngo's live keys, project IDs or accounts (Supabase, EAS, Render,
Razorpay, MSG91, Google) in this repo, in `.env` files or in CI. They belong
to Fleet Hub (nrProducts/NR-EvScooters). `.env.example` files hold
placeholders only, and secrets are never committed.
