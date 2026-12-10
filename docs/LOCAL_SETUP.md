# Local Development Setup

How to get this monorepo (Express backend + Expo mobile app + Supabase) running
on your machine. This is the entry point for any new dev — for deep-dives see
[`supabase/SETUP.md`](../supabase/SETUP.md) (migration workflow) and
[`docs/auth/`](./auth/README.md) (auth architecture + setup).

This guide defaults to pointing at the **shared hosted Supabase project**
instead of running the local Supabase stack (`supabase start`), because that
stack spins up Docker containers for Postgres + Studio + Auth + Storage, which
is heavy on RAM/CPU. If your machine can spare it, `supabase/SETUP.md`
describes the fully-local workflow — everything below still works either way,
since both point the app/backend at a Postgres URL + keys.

---

## 1. Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | ≥ 20 | |
| pnpm | 9.15.0 | repo is pinned via `packageManager` in root `package.json`; install with `corepack enable` or `npm i -g pnpm@9.15.0` |
| Git | any recent | |
| Expo Go app | latest | on your phone, iOS/Android — easiest way to run the mobile app without an emulator |
| Supabase CLI | latest | **only needed if you'll write migrations**; `brew install supabase/tap/supabase` (macOS/Linux) or `npm i -g supabase` |

Docker Desktop is **not required** for the remote-DB workflow in this guide.

## 2. Clone & install

```bash
git clone <repo-url>
cd swapngoFleetOS
pnpm install     # installs all workspace packages (apps/*, packages/*)
```

This is a pnpm workspace (`pnpm-workspace.yaml`: `apps/*`, `packages/*`) driven
by Turborepo (`turbo.json`), so a single install at the repo root covers both
apps.

## 3. Get Supabase credentials

**No hosted SaaS project exists yet** (it is created in the environments step;
its ref is written `<UAT_PROJECT_REF>` below). Until then, run the local stack
(`supabase start`, see step 6) and take these values from `supabase status`.
Once the hosted project exists, ask whoever administers it to invite you or to
share the values directly (Slack/1-1, **not** committed anywhere). Never use
Swapngo's Fleet Hub project keys here.

- `SUPABASE_URL` — Project Settings → API → Project URL
- `SUPABASE_ANON_KEY` — Project Settings → API → anon/public key
- `SUPABASE_SERVICE_ROLE_KEY` — Project Settings → API → service_role key
  (**backend only** — this bypasses RLS, never put it in the mobile app or
  commit it anywhere)

## 4. Configure the backend

```bash
cd apps/backend
cp .env.example .env
```

Fill in `.env`:

```
SUPABASE_URL=https://<UAT_PROJECT_REF>.supabase.co
SUPABASE_ANON_KEY=<anon key from step 3>
SUPABASE_SERVICE_ROLE_KEY=<service role key from step 3>
```

Everything else in `apps/backend/.env.example` has a working default
(`KYC_BUCKET`, `PROFILE_PHOTO_BUCKET`, size limits, TTLs). The `MSG91_*` vars
are only needed for the `/auth/otp/test` diagnostic — leave them blank for
normal dev.

Run it:

```bash
pnpm dev        # from apps/backend, or `pnpm dev:backend` from repo root
```

Starts at `http://localhost:4000`. `env.ts` (`apps/backend/src/config/env.ts`)
throws immediately with a clear message if a required var is missing, so a
crash on startup almost always means step 4 was skipped.

## 5. Configure the mobile app

```bash
cd apps/rider
cp .env.example .env
```

Two ways to run it, pick based on what you're working on:

**A. Mock mode — no Supabase, no backend (default, best for UI work)**

```
EXPO_PUBLIC_USE_MOCK=true
```

Everything runs against in-memory mock data. Phone OTP is faked (any number,
code `123456`), Google maps to a demo rider. Nothing else to configure.

**B. Real mode — talks to Supabase + the local backend**

```
EXPO_PUBLIC_USE_MOCK=false
EXPO_PUBLIC_SUPABASE_URL=https://<UAT_PROJECT_REF>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key from step 3>
EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:4000/api/v1
```

`EXPO_PUBLIC_API_URL` must use your machine's **LAN IP**, not `localhost` —
when running on a phone, `localhost` means the phone itself. Metro prints your
LAN IP on start; for an Android emulator use `10.0.2.2` instead.

Run it:

```bash
pnpm dev        # from apps/rider, or `pnpm dev:rider` from repo root
```

Scan the QR code with Expo Go, or press `a` (Android emulator), `i` (iOS
simulator), `w` (web) in the Expo CLI.

Run both apps together from the repo root with `pnpm dev` (Turborepo runs
both `dev` tasks in parallel).

## 6. Database schema / migrations

There is no hosted SaaS project yet, so the schema runs on the local stack
(needs Docker Desktop and the Supabase CLI):

```bash
supabase start                       # local Postgres, Auth, Storage, Studio
supabase db reset                    # applies every migration from zero, then seed.sql
supabase migration new my_change     # creates a new migration file
# edit the generated SQL, then:
supabase db reset                    # check it applies cleanly
```

Hosted projects are only ever changed by CI (`.github/workflows/deploy-migrations.yml`),
never by `supabase link` / `supabase db push` from a laptop.

Full workflow, rules, and gotchas: [`supabase/SETUP.md`](../supabase/SETUP.md).

`seed.sql` is destructive by design: it only ever runs on the local stack.
Coordinate schema changes with whoever else is working on
`supabase/migrations/` (see CONTRIBUTING.md for the migration rules).

## 7. Running tests

```bash
cd apps/backend && pnpm test      # MSG91 client, validation, session-flag derivation
cd apps/rider && pnpm test       # phone/OTP validation helpers, mock auth flows
```

Tests don't require Supabase credentials — they run against mocks/fixtures.

## 8. Note on low-memory machines

The local Supabase stack runs several Docker containers. If it bogs down your
laptop, stop it between sessions (`supabase stop`), and run only the app you
are working on (`pnpm dev:backend`, `pnpm dev:rider`). Once the hosted UAT
project exists, the apps can point at it instead (step 3); schema changes
still go through migrations and CI, never `supabase db push` from a laptop.

## Troubleshooting

- **Backend crashes on start with "Missing required environment variable"** —
  `apps/backend/.env` is missing `SUPABASE_URL` / `SUPABASE_ANON_KEY` /
  `SUPABASE_SERVICE_ROLE_KEY`. See step 4.
- **Mobile app can't reach the backend** — you used `localhost` in
  `EXPO_PUBLIC_API_URL` instead of your LAN IP, or your phone isn't on the
  same Wi-Fi as your PC.
- **Env changes not picked up** — restart Metro with a cleared cache:
  `pnpm dev:rider -- -c`.
- **Port 4000 already in use** — another `pnpm dev` instance is still running;
  stop it or set `PORT` in `apps/backend/.env`.
- **`lightningcss` native module errors on Metro bundle** — don't touch the
  `pnpm.overrides.lightningcss` pin in the root `package.json`; it's there on
  purpose (see the comment next to it) to avoid a `react-native-css` /
  `lightningcss` version mismatch.
- **Auth-specific issues** (OTP, Google sign-in, roles) — see
  [`docs/auth/DEVELOPMENT.md`](./auth/DEVELOPMENT.md#troubleshooting-dev).

## Related docs

- [`supabase/SETUP.md`](../supabase/SETUP.md) — migration workflow, environments, known operational behaviors
- [`docs/auth/README.md`](./auth/README.md) — auth architecture
- [`docs/auth/DEVELOPMENT.md`](./auth/DEVELOPMENT.md) — auth-specific local setup (OTP test numbers, MSG91, Google Sign-In)
- [`users-and-kyc.md`](../users-and-kyc.md) — users & KYC schema/backend implementation
- [`docs/battery-stations.md`](./battery-stations.md) — battery swap stations: schema, APIs, rider map, admin console, and the `*_MAP_STYLE_URL` variables
