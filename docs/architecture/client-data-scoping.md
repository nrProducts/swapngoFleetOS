# How client data is kept apart

Every rental operator ("client", `tenant` in code and the database) sees only its
own rows. Three layers do this; none relies on the others.

## 1. Every client table has `tenant_id`

About 90 tables carry the column (`apps/backend/src/config/tenantTables.ts` lists
them, and `tests/isolation/tenant-data.test.mjs` fails if the list and the
database disagree). Each has an index that starts with `tenant_id`, a
restrictive row-level policy using `current_tenant()`, and a trigger that fills
the column from the row's owner (a rider's or staff member's client, or the
parent row's client). Code never passes it, and a row that names a client other
than its owner's is refused.

Shared on purpose: the permission and feature catalogues, notification types,
the platform and SaaS tables, `payment_webhook_events` (a gateway ledger written
before the client is known), `referral_identity_marks`, `retention_*`,
`telematics_manual_runs`, `swap_stations` and `swap_station_qis_ids`.

Rules that used to be "one per database" are now "one per client": the
singleton settings, plan names, pricing codes, vendors, holidays, legal
documents and the like.

## 2. The login token names the client

The access-token hook adds a `tenant_id` claim (from `users.tenant_id`). With
it, a direct call to the database with a rider's or administrator's token
reaches only their client's rows. People with no client (the Super Admin team)
get no claim.

## 3. The backend filters every query

`requireAuth` works out the client from the verified login (never the URL, a
query parameter or the body) and runs the request inside it
(`common/tenantContext.ts`). `supabaseAdmin` is a wrapped client
(`config/tenantScope.ts`): selects, updates and deletes on a client table get
`.eq("tenant_id", client)`, inserts and upserts are stamped, and with no client
set it throws `NoTenantError` instead of returning everyone's rows.

Code that must cross clients says so by importing `supabaseUnscoped`
(sign-in lookups, the platform console, the payment webhook before it finds
the order's client). Uploads (multer) go through `keepTenant()` so the client
survives the upload middleware.

Paths with no login each resolve a client themselves:

| Path | Client comes from |
|---|---|
| Payment webhook | the order, payment or refund the event names |
| Signed GST PDF link | the rider the link was issued to |
| Public site (plans, stats, pre-booking) | `PUBLIC_SITE_CLIENT_SLUG`, else the first active client |
| Refund background sync | each active client in turn |
| Scheduled functions (`supabase/functions`) | each row's own client; staff reminders reach only that client's staff |

## Invoice numbers and GST filing

`invoice_series` and `finance_periods` are per client. Series codes stay
globally unique because invoices point at them: the first client keeps
`SNG-FY2627`, every other client's code and prefix carry a six-character tag
from its id (`SNG-FY2627-1A2B3C`, `SNG/2627/1A2B3C/000001`). A series is created
when a client is created. Numbers are gap-free inside a client, and a bill
cannot be numbered from another client's series. A GST month is locked only for
the client that filed it.

## Adding a table or module

1. Give the table `tenant_id`, an index starting with it, a trigger that stamps
   it, and a restrictive policy (copy the loop in
   `supabase/migrations/20261216110000_...`).
2. Add it to `TENANT_TABLES`.
3. Add an isolation test in `tests/isolation/`.

## Known gaps

- `razorpay-settlement-sync` uses one set of gateway credentials, so its
  statements are filed under the first client until each client has its own.
- `payment_webhook_events` is shared, so one client's support staff cannot see
  it; the platform console does.
