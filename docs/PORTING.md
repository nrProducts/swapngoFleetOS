# Porting a Fleet Hub fix

Fleet Hub (nrProducts/NR-EvScooters) keeps getting fixes. To bring one across,
cherry-pick it onto its own `port/` branch. The `fleethub` remote is set up
fetch-only (its push URL is disabled).

```bash
git fetch fleethub
git switch -c port/<short-name> develop
git cherry-pick -x <sha>          # -x records the original sha in the message
```

If the cherry-pick conflicts because of the folder renames, move the change to
the new path:

| Fleet Hub path | Here |
|---|---|
| `apps/mobile/` | `apps/rider/` |
| `apps/web/` | `apps/console/` |
| `apps/website/` | `apps/site/` |

A Fleet Hub migration is **not** copied as-is: make a new timestamped
migration here (CONTRIBUTING.md, Migrations), and check that it fits the
multi-client schema.

Open a PR into `develop` titled `port: <original commit message>`, then add a
row to the table below in the same PR.

## Ported commits

| Date | Fleet Hub sha | Original message | Port PR |
|---|---|---|---|
