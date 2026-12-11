# Deploying to Render

[`render.yaml`](../render.yaml) describes four services built from this one
repository, all from the `develop` branch:

| Service | Type | App |
|---|---|---|
| `swapngo-fleetos-backend` | Node web service | `apps/backend` |
| `swapngo-fleetos-superadmin` | Static site | `apps/super-admin` |
| `swapngo-fleetos-admin` | Static site | `apps/admin` |
| `swapngo-fleetos-rider` | Static site | `apps/rider` (web export) |

Never point this repository at Swapngo's Fleet Hub services.

## Load the Blueprint

1. Sign in to Render and choose **New → Blueprint**.
2. Connect the `swapngoFleetOS` GitHub repository. Pick branch `develop`.
3. Render lists the four services and asks for the values below. Fill in the
   secrets. Addresses that do not exist yet can be filled in with the expected
   one, `https://<service name>.onrender.com`, and checked afterwards.
4. Apply.
5. Move the four services into your project: select them in the service list,
   choose **Move**, then the project and environment.
6. Open each service and note its real address. If Render added a suffix to a
   name, correct the values that point at it, then redeploy that service.

Changing a `VITE_*` or `EXPO_PUBLIC_*` value needs a redeploy: they are built
into the files.

## Values

### Backend

| Key | Value |
|---|---|
| `SUPABASE_URL` | Supabase → Project Settings → API |
| `SUPABASE_ANON_KEY` | same page |
| `SUPABASE_SERVICE_ROLE_KEY` | same page. Backend only, never in a browser app |
| `KYC_ENCRYPTION_KEY` | the one in your `apps/backend/.env` if it uses the same database, else `openssl rand -base64 32` |
| `KYC_HMAC_PEPPER` | likewise. Different from the key above |
| `RAZORPAY_KEY_ID` | Razorpay → API keys. Test keys work |
| `RAZORPAY_KEY_SECRET` | same |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay → Webhooks, pointed at `<backend>/api/v1/payments/webhook` |
| `ADMIN_APP_URL` | admin app address |

Use this product's own accounts and keys, never Fleet Hub's. Without the three
Razorpay values the backend does not start.

Optional, added by hand under the service's **Environment** tab: `RESEND_API_KEY`
and `EMAIL_FROM` (email), `INTELLICAR_USERNAME` and `INTELLICAR_PASSWORD`
(vehicle tracking), `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (browser
notifications), `TRUST_PROXY_HOPS` (measure it: see
`apps/backend/.env.example`).

### Super Admin, admin and rider

| Key | Services | Value |
|---|---|---|
| `VITE_API_BASE_URL` | Super Admin, admin | `<backend>/api/v1` |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Super Admin, admin | the same two Supabase values. Anon key only |
| `VITE_ADMIN_APP_URL` | Super Admin | admin app address |
| `VITE_RIDER_APP_URL` | admin | rider app address |
| `EXPO_PUBLIC_API_URL` | rider | `<backend>/api/v1` |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | rider | the same two Supabase values |

## In Supabase

**Authentication → URL Configuration:** set the Site URL to the admin app, and
add these redirect URLs:

- `<admin>/reset-password` (for "Forgot password"; needs your own email sender under Authentication → SMTP Settings, because the built-in one allows only a few emails an hour)
- `<rider>/**`

Riders sign in with a phone code. That needs the `send-sms` function and its
provider keys in Supabase; Render has no part in it.

## After the first deploy

1. `<backend>/api/v1/health` answers `{"status":"ok"}`.
2. Open Super Admin and sign in. On a deployed server two-step verification is
   required, so the first sign-in asks you to set up an authenticator app.
3. Add a client. Super Admin shows a one-time password once: give it to the
   client's administrator. They sign in to the admin app with it and must choose
   their own password straight away. If they lose it, use **Reset password** on the
   client's Users and memberships tab. No email is involved.

## When something fails

- **A build fails while installing:** service → **Manual Deploy** → **Clear
  build cache & deploy**.
- **A push does not deploy:** services wait for the GitHub checks. Look at the
  repository's **Actions** tab.
- **The first request is slow:** the free backend sleeps after 15 minutes
  without requests. Move it to a paid plan to keep it awake.
