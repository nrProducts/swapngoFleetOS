# super-admin

The Super Admin panel: Swapngo's own team adds and manages clients, plans,
features and platform billing. React + Vite, served on http://localhost:5174.
It talks to `/api/v1/platform` in `apps/backend`.

## Run it locally

```bash
pnpm install
supabase start                                       # needs Docker
cp apps/super-admin/.env.example apps/super-admin/.env     # local Supabase URL and anon key
pnpm --filter backend dev
pnpm --filter super-admin dev
```

**Open admin app** in the sidebar opens the admin app (`apps/admin`, started
with `pnpm --filter admin dev`) in a new tab. It has its own sign-in. Set
`VITE_ADMIN_APP_URL` to where it is deployed; locally it defaults to
http://localhost:5175.

## Give someone access

1. Create their login in Supabase Auth (Dashboard → Authentication → Add user).
2. In the SQL editor:

   ```sql
   select public.platform_grant_access('person@swapngo.in', 'Their Name');
   ```

At first sign-in they set up two-step verification with an authenticator app.
To remove access:
`update public.platform_users set is_active = false where email = 'person@swapngo.in';`

## Who can add whom

| Account | Added by | Signs in with |
|---|---|---|
| Administrator | Super Admin only: the **Add client** wizard, or **Add admin** on a client | Email |
| Staff | A client's administrator, in the console | Email |
| Rider | Signs up in the rider app | Phone number (or Google) |

The database enforces this: every public sign-up is a rider whatever it asks
for, the API cannot give anyone the `admin` role, and a staff or admin login
cannot gain a phone number.

An administrator gets the `admin` role when they accept their invitation.
**For now this happens only for the first client.** The business tables have no
`tenant_id` yet, so a second client's administrator would see the first
client's data.

## What the admin console takes from Super Admin

After sign-in, the console shows the client's name, logo, icon and colour (the
**Branding** tab). It reads them through `my_client_branding()`, which works
out the client from the login token. The sign-in page keeps Swapngo's look, and
the rider app does not follow client branding yet.

## Settings on the server

| Variable | Use |
|---|---|
| `PLATFORM_APP_URL` | Where invitation links land (`<url>/accept-invite`). Add that address to Supabase's allowed redirect URLs. |
| `PLATFORM_REQUIRE_MFA` | `off` skips two-step verification outside production. |

On a hosted project also switch on TOTP under Authentication → Multi-Factor.

## Before using it on a hosted project

- Turn on **Confirm email** in Supabase Auth.
- Grant access to a person just before their first sign-in: whoever signs in
  first with that password sets up the authenticator.
- Every new login also gets a rider record in the existing `users` table,
  including invited client administrators.

## Tests

`pnpm --filter isolation-tests test` builds a database from every migration (no
Docker or Supabase project needed) and checks that no browser role or client can
reach the platform tables.

## Not connected yet

These wait for the client tables to gain `tenant_id`:

- Suspending a client does not block anyone, and feature switches and limits are
  not enforced in the client apps.
- Vehicle, rider and rental counts. Billable vehicles are typed in by hand.
- "View as client".
- A new client administrator can set a password but cannot use the console yet,
  so cannot add staff: console access would show every client's data. Do not
  invite real clients until then.
