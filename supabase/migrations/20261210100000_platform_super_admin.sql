-- =========================================================================
-- Platform layer: the tables behind the Super Admin panel (apps/platform).
--
-- Purely additive. No existing table, function or policy is changed.
--
-- "tenant" in code and database means "client" on screen.
--
-- Access model
--   * anon / authenticated get NO privilege on any of these tables. The
--     tenant-scoped ones also carry a current_tenant() policy, so that a later
--     grant cannot expose one client's rows to another.
--   * Every write goes through a platform_* function. Each checks that the
--     acting user is an active platform user and records the action in
--     platform_audit_log inside the same transaction.
--   * Only service_role (the platform API) may execute those functions.
-- =========================================================================

-- -------------------------------------------------------------------------
-- current_tenant(): the client named in the verified login token, or null.
-- No token claim sets it yet, so it returns null and policies match nothing.
-- -------------------------------------------------------------------------
create or replace function public.current_tenant()
returns uuid
language sql
stable
set search_path = ''
as $$
    select nullif(
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'tenant_id',
        ''
    )::uuid
$$;

-- -------------------------------------------------------------------------
-- Tables
-- -------------------------------------------------------------------------
create table public.tenants (
    id                    uuid primary key default gen_random_uuid(),
    name                  text not null check (length(btrim(name)) > 0),
    slug                  text not null unique
                          check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'
                                 and slug not in ('admin','api','app','www','platform','console','auth','static','support')),
    legal_name            text,
    gstin                 text,
    contact_name          text,
    contact_email         text not null check (length(btrim(contact_email)) > 0),
    contact_phone         text,
    address_line          text,
    city                  text,
    state                 text,
    pincode               text,
    logo_path             text,
    icon_path             text,
    primary_color         text not null default '#111111' check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
    timezone              text not null default 'Asia/Kolkata',
    currency              text not null default 'INR',
    status                text not null default 'trial' check (status in ('trial','active','suspended')),
    trial_ends_on         date,
    suspended_at          timestamptz,
    suspended_reason      text,
    -- Null means "use the plan's limit".
    max_vehicles_override integer check (max_vehicles_override > 0),
    max_riders_override   integer check (max_riders_override > 0),
    max_staff_override    integer check (max_staff_override > 0),
    created_at            timestamptz not null default now(),
    updated_at            timestamptz not null default now()
);

create table public.saas_plans (
    id                uuid primary key default gen_random_uuid(),
    key               text not null unique check (key ~ '^[a-z0-9_]+$'),
    name              text not null check (length(btrim(name)) > 0),
    description       text,
    -- Rupees per vehicle per month. Null until a price has been set.
    price_per_vehicle numeric(10,2) check (price_per_vehicle >= 0),
    -- Null means unlimited.
    max_vehicles      integer check (max_vehicles > 0),
    max_riders        integer check (max_riders > 0),
    max_staff         integer check (max_staff > 0),
    sort_order        integer not null default 0,
    updated_at        timestamptz not null default now()
);

create table public.features (
    key          text primary key check (key ~ '^[a-z0-9_]+$'),
    name         text not null check (length(btrim(name)) > 0),
    description  text,
    app          text not null check (app in ('admin','rider','both')),
    -- Core features are always on for every client.
    is_core      boolean not null default false,
    -- Switches an optional feature off for every client at once.
    is_available boolean not null default true,
    sort_order   integer not null default 0
);

create table public.plan_features (
    plan_id     uuid not null references public.saas_plans (id) on delete cascade,
    feature_key text not null references public.features (key) on delete cascade,
    primary key (plan_id, feature_key)
);

-- Per-client overrides only. A feature with no row follows the client's plan,
-- so editing a plan reaches every client on it.
create table public.tenant_features (
    tenant_id   uuid not null references public.tenants (id) on delete cascade,
    feature_key text not null references public.features (key) on delete cascade,
    enabled     boolean not null,
    updated_at  timestamptz not null default now(),
    primary key (tenant_id, feature_key)
);

create table public.saas_subscriptions (
    tenant_id                uuid primary key references public.tenants (id) on delete cascade,
    plan_id                  uuid not null references public.saas_plans (id),
    -- Null means "use the plan's price".
    custom_price_per_vehicle numeric(10,2) check (custom_price_per_vehicle >= 0),
    -- Entered by hand until vehicles carry a tenant_id and can be counted.
    billable_vehicles        integer not null default 0 check (billable_vehicles >= 0),
    started_on               date not null default public.business_today(),
    updated_at               timestamptz not null default now()
);

create sequence public.saas_invoice_number_seq;

create table public.saas_invoices (
    id                uuid primary key default gen_random_uuid(),
    tenant_id         uuid not null references public.tenants (id),
    number            text not null unique
                      default ('SN-' || lpad(nextval('public.saas_invoice_number_seq')::text, 6, '0')),
    period_start      date not null,
    period_end        date not null,
    vehicle_count     integer not null check (vehicle_count > 0),
    price_per_vehicle numeric(10,2) not null check (price_per_vehicle >= 0),
    -- Before tax.
    amount            numeric(14,2) generated always as (vehicle_count * price_per_vehicle) stored,
    status            text not null default 'issued' check (status in ('issued','paid','void')),
    issued_on         date not null default public.business_today(),
    paid_on           date,
    payment_reference text,
    created_at        timestamptz not null default now(),
    check (period_end >= period_start)
);
create index idx_saas_invoices_tenant on public.saas_invoices (tenant_id, period_start desc);
-- One live invoice per client per period.
create unique index uq_saas_invoices_period
    on public.saas_invoices (tenant_id, period_start) where status <> 'void';

-- Swapngo's own team. Membership is a row here and nothing else: it is never
-- read from sign-up metadata or a token claim.
create table public.platform_users (
    user_id    uuid primary key references auth.users (id) on delete cascade,
    full_name  text not null default '',
    email      text not null,
    is_active  boolean not null default true,
    created_at timestamptz not null default now()
);

create table public.platform_audit_log (
    id          bigint generated always as identity primary key,
    at          timestamptz not null default now(),
    actor_id    uuid not null,
    actor_email text not null,
    action      text not null,
    tenant_id   uuid references public.tenants (id),
    detail      jsonb not null default '{}'::jsonb
);
create index idx_platform_audit_log_tenant on public.platform_audit_log (tenant_id, at desc);
create index idx_platform_audit_log_at on public.platform_audit_log (at desc);

create trigger trg_platform_audit_log_append_only
    before update or delete on public.platform_audit_log
    for each row execute function public.trg_append_only();

create table public.tenant_memberships (
    tenant_id     uuid not null references public.tenants (id) on delete cascade,
    user_id       uuid not null references auth.users (id) on delete cascade,
    role          text not null check (role in ('client_admin','client_staff','rider')),
    status        text not null default 'invited' check (status in ('invited','active','suspended')),
    invited_email text,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    primary key (tenant_id, user_id)
);
create index idx_tenant_memberships_user on public.tenant_memberships (user_id);

create trigger trg_tenants_updated_at before update on public.tenants
    for each row execute function public.set_updated_at();
create trigger trg_saas_plans_updated_at before update on public.saas_plans
    for each row execute function public.set_updated_at();
create trigger trg_tenant_features_updated_at before update on public.tenant_features
    for each row execute function public.set_updated_at();
create trigger trg_saas_subscriptions_updated_at before update on public.saas_subscriptions
    for each row execute function public.set_updated_at();
create trigger trg_tenant_memberships_updated_at before update on public.tenant_memberships
    for each row execute function public.set_updated_at();

-- -------------------------------------------------------------------------
-- Row-level security and privileges
-- -------------------------------------------------------------------------
do $$
declare t text;
begin
    foreach t in array array[
        'tenants','saas_plans','features','plan_features','tenant_features',
        'saas_subscriptions','saas_invoices','platform_users',
        'platform_audit_log','tenant_memberships'
    ]
    loop
        execute format('alter table public.%I enable row level security', t);
        execute format('revoke all on public.%I from public, anon, authenticated', t);
        execute format('grant all on public.%I to service_role', t);
    end loop;
end $$;

revoke all on sequence public.saas_invoice_number_seq from public, anon, authenticated;
grant usage, select on sequence public.saas_invoice_number_seq to service_role;

create policy p_tenants_own on public.tenants for select to authenticated
    using (id = public.current_tenant());
create policy p_tenant_features_own on public.tenant_features for select to authenticated
    using (tenant_id = public.current_tenant());
create policy p_saas_subscriptions_own on public.saas_subscriptions for select to authenticated
    using (tenant_id = public.current_tenant());
create policy p_saas_invoices_own on public.saas_invoices for select to authenticated
    using (tenant_id = public.current_tenant());
create policy p_tenant_memberships_own on public.tenant_memberships for select to authenticated
    using (tenant_id = public.current_tenant());

-- -------------------------------------------------------------------------
-- Reference data. Prices, limits and plan contents are deliberately left
-- unset: they are configured in the Super Admin panel.
-- -------------------------------------------------------------------------
insert into public.saas_plans (key, name, sort_order) values
    ('basic', 'Basic', 1), ('premium', 'Premium', 2), ('enterprise', 'Enterprise', 3);

insert into public.features (key, name, app, is_core, sort_order) values
    ('vehicles',        'Vehicles',              'both',  true,   1),
    ('riders',          'Riders',                'admin', true,   2),
    ('bookings',        'Bookings and rentals',  'both',  true,   3),
    ('payments',        'Payments and deposits', 'both',  true,   4),
    ('kyc',             'KYC',                   'both',  true,   5),
    ('settings',        'Settings',              'admin', true,   6),
    ('privacy',         'Privacy requests',      'both',  true,   7),
    ('audit_log',       'Audit log',             'admin', true,   8),
    ('maintenance',     'Maintenance',           'both',  false, 20),
    ('damages',         'Damages',               'both',  false, 21),
    ('support',         'Support tickets',       'both',  false, 22),
    ('gst',             'GST documents',         'both',  false, 23),
    ('purchases',       'Purchases',             'admin', false, 24),
    ('books',           'Books',                 'admin', false, 25),
    ('reconciliation',  'Reconciliation',        'admin', false, 26),
    ('gps_tracking',    'GPS tracking',          'admin', false, 27),
    ('remote_lock',     'Remote lock',           'admin', false, 28),
    ('swap_stations',   'Swap stations',         'both',  false, 29),
    ('referrals',       'Referrals',             'both',  false, 30),
    ('attendance',      'Attendance',            'admin', false, 31),
    ('leave',           'Leave',                 'admin', false, 32),
    ('holidays',        'Holidays',              'admin', false, 33);

-- Client logos and icons. Public because they show before sign-in. Writes go
-- through the platform API only (no storage policy grants them to anyone).
-- SVG is left out on purpose: it can carry script.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-branding', 'client-branding', true, 1048576,
        array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- -------------------------------------------------------------------------
-- Internal helpers
-- -------------------------------------------------------------------------
create or replace function public.platform_audit(
    p_actor uuid, p_action text, p_tenant uuid, p_detail jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare v_email text;
begin
    select email into v_email from public.platform_users
     where user_id = p_actor and is_active;
    if v_email is null then
        raise exception 'Not a platform user.' using errcode = 'insufficient_privilege';
    end if;
    insert into public.platform_audit_log (actor_id, actor_email, action, tenant_id, detail)
    values (p_actor, v_email, p_action, p_tenant, coalesce(p_detail, '{}'::jsonb));
end $$;

-- Records per-client feature choices. A choice equal to the plan default is
-- removed, so the client goes back to following the plan.
create or replace function public.platform_apply_features(p_tenant uuid, p_features jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
    v_plan uuid;
    r record;
begin
    select plan_id into v_plan from public.saas_subscriptions where tenant_id = p_tenant;
    for r in select key, value from jsonb_each(coalesce(p_features, '{}'::jsonb))
    loop
        if not exists (select 1 from public.features where key = r.key and not is_core) then
            raise exception 'Unknown or core feature: %', r.key using errcode = 'check_violation';
        end if;
        if (r.value)::boolean = exists (
            select 1 from public.plan_features where plan_id = v_plan and feature_key = r.key)
        then
            delete from public.tenant_features where tenant_id = p_tenant and feature_key = r.key;
        else
            insert into public.tenant_features (tenant_id, feature_key, enabled)
            values (p_tenant, r.key, (r.value)::boolean)
            on conflict (tenant_id, feature_key) do update set enabled = excluded.enabled;
        end if;
    end loop;
end $$;

-- -------------------------------------------------------------------------
-- Writes
-- -------------------------------------------------------------------------

-- Creates a client with its subscription, feature choices and first
-- administrator in one transaction. p_admin_user is the login the API created
-- or found beforehand.
create or replace function public.platform_create_client(
    p_actor uuid, p jsonb, p_admin_user uuid, p_admin_email text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
    v_id uuid;
    v_plan uuid;
    v_status text := coalesce(p ->> 'status', 'trial');
begin
    if v_status not in ('trial','active') then
        raise exception 'A new client starts as trial or active.' using errcode = 'check_violation';
    end if;
    select id into v_plan from public.saas_plans where key = p ->> 'plan_key';
    if v_plan is null then
        raise exception 'Unknown plan.' using errcode = 'check_violation';
    end if;

    insert into public.tenants (
        name, slug, legal_name, gstin, contact_name, contact_email, contact_phone,
        address_line, city, state, pincode, primary_color, status, trial_ends_on,
        max_vehicles_override, max_riders_override, max_staff_override)
    values (
        btrim(p ->> 'name'), p ->> 'slug', p ->> 'legal_name', p ->> 'gstin',
        p ->> 'contact_name', p ->> 'contact_email', p ->> 'contact_phone',
        p ->> 'address_line', p ->> 'city', p ->> 'state', p ->> 'pincode',
        coalesce(p ->> 'primary_color', '#111111'), v_status,
        case when v_status = 'trial' then (p ->> 'trial_ends_on')::date end,
        (p ->> 'max_vehicles_override')::int,
        (p ->> 'max_riders_override')::int,
        (p ->> 'max_staff_override')::int)
    returning id into v_id;

    insert into public.saas_subscriptions (tenant_id, plan_id, custom_price_per_vehicle, billable_vehicles)
    values (v_id, v_plan, (p ->> 'custom_price_per_vehicle')::numeric,
            coalesce((p ->> 'billable_vehicles')::int, 0));

    perform public.platform_apply_features(v_id, p -> 'features');

    insert into public.tenant_memberships (tenant_id, user_id, role, status, invited_email)
    values (v_id, p_admin_user, 'client_admin', 'invited', p_admin_email);

    perform public.platform_audit(p_actor, 'client.created', v_id,
        jsonb_build_object('name', p ->> 'name', 'plan', p ->> 'plan_key', 'admin_email', p_admin_email));
    return v_id;
end $$;

-- Changes only the keys present in p. A key sent as null clears the value.
-- Adds an administrator to a client that already exists. Returns the
-- membership status: 'invited' waits for the email link to be confirmed.
create or replace function public.platform_add_client_admin(
    p_actor uuid, p_tenant uuid, p_admin_user uuid, p_admin_email text)
returns text
language plpgsql
set search_path = ''
as $$
declare v_status text;
begin
    if not exists (select 1 from public.tenants where id = p_tenant) then
        raise exception 'Client not found.' using errcode = 'no_data_found';
    end if;

    -- An existing member who is not yet an administrator is promoted.
    insert into public.tenant_memberships as m (tenant_id, user_id, role, status, invited_email)
    values (p_tenant, p_admin_user, 'client_admin', 'invited', p_admin_email)
    on conflict (tenant_id, user_id) do update
        set role = 'client_admin',
            status = case when m.status = 'active' then 'active' else 'invited' end,
            invited_email = excluded.invited_email
        where m.role <> 'client_admin'
    returning m.status into v_status;
    if v_status is null then
        raise exception 'That person is already an administrator of this client.'
            using errcode = 'check_violation';
    end if;

    perform public.platform_audit(p_actor, 'client.admin_added', p_tenant,
        jsonb_build_object('admin_email', p_admin_email));
    return v_status;
end $$;

create or replace function public.platform_update_client(p_actor uuid, p_tenant uuid, p jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare v_plan uuid;
begin
    update public.tenants t set
        name          = case when p ? 'name' then btrim(p ->> 'name') else t.name end,
        legal_name    = case when p ? 'legal_name' then p ->> 'legal_name' else t.legal_name end,
        gstin         = case when p ? 'gstin' then p ->> 'gstin' else t.gstin end,
        contact_name  = case when p ? 'contact_name' then p ->> 'contact_name' else t.contact_name end,
        contact_email = case when p ? 'contact_email' then p ->> 'contact_email' else t.contact_email end,
        contact_phone = case when p ? 'contact_phone' then p ->> 'contact_phone' else t.contact_phone end,
        address_line  = case when p ? 'address_line' then p ->> 'address_line' else t.address_line end,
        city          = case when p ? 'city' then p ->> 'city' else t.city end,
        state         = case when p ? 'state' then p ->> 'state' else t.state end,
        pincode       = case when p ? 'pincode' then p ->> 'pincode' else t.pincode end,
        primary_color = case when p ? 'primary_color' then p ->> 'primary_color' else t.primary_color end,
        timezone      = case when p ? 'timezone' then p ->> 'timezone' else t.timezone end,
        trial_ends_on = case when p ? 'trial_ends_on' then (p ->> 'trial_ends_on')::date else t.trial_ends_on end,
        max_vehicles_override = case when p ? 'max_vehicles_override'
            then (p ->> 'max_vehicles_override')::int else t.max_vehicles_override end,
        max_riders_override = case when p ? 'max_riders_override'
            then (p ->> 'max_riders_override')::int else t.max_riders_override end,
        max_staff_override = case when p ? 'max_staff_override'
            then (p ->> 'max_staff_override')::int else t.max_staff_override end
    where t.id = p_tenant;
    if not found then
        raise exception 'Client not found.' using errcode = 'no_data_found';
    end if;

    -- A trial that is converted to a paying client.
    if p ->> 'status' = 'active' then
        update public.tenants set status = 'active', trial_ends_on = null
         where id = p_tenant and status = 'trial';
    end if;

    if p ? 'plan_key' then
        select id into v_plan from public.saas_plans where key = p ->> 'plan_key';
        if v_plan is null then
            raise exception 'Unknown plan.' using errcode = 'check_violation';
        end if;
        update public.saas_subscriptions set plan_id = v_plan where tenant_id = p_tenant;
    end if;
    update public.saas_subscriptions s set
        custom_price_per_vehicle = case when p ? 'custom_price_per_vehicle'
            then (p ->> 'custom_price_per_vehicle')::numeric else s.custom_price_per_vehicle end,
        billable_vehicles = case when p ? 'billable_vehicles'
            then coalesce((p ->> 'billable_vehicles')::int, 0) else s.billable_vehicles end
    where s.tenant_id = p_tenant;

    if p ? 'features' then
        perform public.platform_apply_features(p_tenant, p -> 'features');
    end if;

    perform public.platform_audit(p_actor, 'client.updated', p_tenant, p);
end $$;

create or replace function public.platform_set_client_status(
    p_actor uuid, p_tenant uuid, p_suspend boolean, p_reason text)
returns void
language plpgsql
set search_path = ''
as $$
declare v_status text;
begin
    select status into v_status from public.tenants where id = p_tenant for update;
    if v_status is null then
        raise exception 'Client not found.' using errcode = 'no_data_found';
    end if;

    if p_suspend then
        if v_status = 'suspended' then
            raise exception 'This client is already suspended.' using errcode = 'check_violation';
        end if;
        if coalesce(btrim(p_reason), '') = '' then
            raise exception 'Give a reason for suspending.' using errcode = 'check_violation';
        end if;
        update public.tenants
           set status = 'suspended', suspended_at = now(), suspended_reason = btrim(p_reason)
         where id = p_tenant;
    else
        if v_status <> 'suspended' then
            raise exception 'This client is not suspended.' using errcode = 'check_violation';
        end if;
        update public.tenants
           set status = case when trial_ends_on >= public.business_today() then 'trial' else 'active' end,
               suspended_at = null, suspended_reason = null
         where id = p_tenant;
    end if;

    perform public.platform_audit(p_actor,
        case when p_suspend then 'client.suspended' else 'client.reactivated' end,
        p_tenant, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.platform_set_client_branding(
    p_actor uuid, p_tenant uuid, p_kind text, p_path text)
returns void
language plpgsql
set search_path = ''
as $$
begin
    if p_kind not in ('logo','icon') then
        raise exception 'Unknown image type.' using errcode = 'check_violation';
    end if;
    -- A client's files live under its own folder, never anyone else's.
    if p_path is not null and p_path not like 'clients/' || p_tenant || '/%' then
        raise exception 'Path is outside this client''s folder.' using errcode = 'check_violation';
    end if;
    update public.tenants set
        logo_path = case when p_kind = 'logo' then p_path else logo_path end,
        icon_path = case when p_kind = 'icon' then p_path else icon_path end
    where id = p_tenant;
    if not found then
        raise exception 'Client not found.' using errcode = 'no_data_found';
    end if;
    perform public.platform_audit(p_actor, 'client.branding_updated', p_tenant,
        jsonb_build_object('kind', p_kind));
end $$;

-- Price, limits and included features of one plan.
create or replace function public.platform_save_plan(p_actor uuid, p_plan_key text, p jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare v_plan public.saas_plans;
begin
    select * into v_plan from public.saas_plans where key = p_plan_key for update;
    if v_plan.id is null then
        raise exception 'Plan not found.' using errcode = 'no_data_found';
    end if;

    update public.saas_plans s set
        name              = case when p ? 'name' then btrim(p ->> 'name') else s.name end,
        description       = case when p ? 'description' then p ->> 'description' else s.description end,
        price_per_vehicle = case when p ? 'price_per_vehicle'
            then (p ->> 'price_per_vehicle')::numeric else s.price_per_vehicle end,
        max_vehicles      = case when p ? 'max_vehicles' then (p ->> 'max_vehicles')::int else s.max_vehicles end,
        max_riders        = case when p ? 'max_riders' then (p ->> 'max_riders')::int else s.max_riders end,
        max_staff         = case when p ? 'max_staff' then (p ->> 'max_staff')::int else s.max_staff end
    where s.id = v_plan.id;

    if p ? 'features' then
        if exists (
            select 1 from jsonb_array_elements_text(p -> 'features') k
             where not exists (select 1 from public.features f where f.key = k and not f.is_core))
        then
            raise exception 'Unknown or core feature in the list.' using errcode = 'check_violation';
        end if;
        delete from public.plan_features where plan_id = v_plan.id;
        insert into public.plan_features (plan_id, feature_key)
        select v_plan.id, k from jsonb_array_elements_text(p -> 'features') k
        on conflict do nothing;
    end if;

    perform public.platform_audit(p_actor, 'plan.updated', null,
        jsonb_build_object('plan', p_plan_key, 'before', to_jsonb(v_plan), 'change', p));
end $$;

create or replace function public.platform_save_feature(p_actor uuid, p_key text, p jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
    update public.features f set
        name         = case when p ? 'name' then btrim(p ->> 'name') else f.name end,
        description  = case when p ? 'description' then p ->> 'description' else f.description end,
        is_available = case when p ? 'is_available' and not f.is_core
            then (p ->> 'is_available')::boolean else f.is_available end
    where f.key = p_key;
    if not found then
        raise exception 'Feature not found.' using errcode = 'no_data_found';
    end if;
    perform public.platform_audit(p_actor, 'feature.updated', null,
        jsonb_build_object('feature', p_key, 'change', p));
end $$;

create or replace function public.platform_create_invoice(
    p_actor uuid, p_tenant uuid, p_period_start date, p_period_end date, p_vehicle_count integer)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
    v_price numeric;
    v_id uuid;
begin
    select coalesce(s.custom_price_per_vehicle, p.price_per_vehicle) into v_price
      from public.saas_subscriptions s
      join public.saas_plans p on p.id = s.plan_id
     where s.tenant_id = p_tenant;
    if not found then
        raise exception 'Client not found.' using errcode = 'no_data_found';
    end if;
    if v_price is null then
        raise exception 'Set a price per vehicle on the plan or the client first.'
            using errcode = 'check_violation';
    end if;

    insert into public.saas_invoices (tenant_id, period_start, period_end, vehicle_count, price_per_vehicle)
    values (p_tenant, p_period_start, p_period_end, p_vehicle_count, v_price)
    returning id into v_id;

    perform public.platform_audit(p_actor, 'invoice.created', p_tenant,
        jsonb_build_object('invoice_id', v_id));
    return v_id;
end $$;

-- An issued invoice becomes paid or void. Neither is reversed.
create or replace function public.platform_set_invoice_status(
    p_actor uuid, p_invoice uuid, p_status text, p_paid_on date, p_reference text)
returns void
language plpgsql
set search_path = ''
as $$
declare v_inv public.saas_invoices;
begin
    select * into v_inv from public.saas_invoices where id = p_invoice for update;
    if v_inv.id is null then
        raise exception 'Invoice not found.' using errcode = 'no_data_found';
    end if;
    if v_inv.status <> 'issued' or p_status not in ('paid','void') then
        raise exception 'Only an unpaid invoice can be marked paid or void.'
            using errcode = 'check_violation';
    end if;
    update public.saas_invoices set
        status = p_status,
        paid_on = case when p_status = 'paid' then coalesce(p_paid_on, public.business_today()) end,
        payment_reference = p_reference
    where id = p_invoice;
    perform public.platform_audit(p_actor, 'invoice.' || p_status, v_inv.tenant_id,
        jsonb_build_object('number', v_inv.number, 'reference', p_reference));
end $$;

-- -------------------------------------------------------------------------
-- Logins and invitations
-- -------------------------------------------------------------------------

-- The login behind an email address, if there is one. Security definer
-- because auth.users is not readable otherwise; service_role only.
create or replace function public.platform_find_login(p_email text)
returns table (id uuid, confirmed boolean)
language sql
stable
security definer
set search_path = ''
as $$
    select u.id, u.email_confirmed_at is not null
      from auth.users u
     where lower(u.email) = lower(btrim(p_email))
     limit 1
$$;

-- Called with the invitee's own verified user id after they follow the link.
create or replace function public.platform_accept_invitations(p_user uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare v_count integer;
begin
    update public.tenant_memberships set status = 'active'
     where user_id = p_user and status = 'invited';
    get diagnostics v_count = row_count;
    return v_count;
end $$;

-- Gives a person Super Admin access. Run by hand in the SQL editor by someone
-- with database access; no API role can execute it.
create or replace function public.platform_grant_access(p_email text, p_full_name text)
returns void
language plpgsql
set search_path = ''
as $$
begin
    insert into public.platform_users (user_id, email, full_name)
    select u.id, u.email, p_full_name from auth.users u
     where lower(u.email) = lower(btrim(p_email))
    on conflict (user_id) do update set is_active = true, full_name = excluded.full_name;
    if not found then
        raise exception 'No login with that email. Create the user in Supabase Auth first.';
    end if;
end $$;

-- -------------------------------------------------------------------------
-- Reads
-- -------------------------------------------------------------------------
create or replace function public.platform_effective_features(p_tenant uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'key', f.key, 'name', f.name, 'app', f.app, 'is_core', f.is_core,
        'is_available', f.is_available,
        'in_plan', pf.feature_key is not null,
        'override', tf.enabled,
        'enabled', f.is_core or (f.is_available and coalesce(tf.enabled, pf.feature_key is not null))
    ) order by f.sort_order), '[]'::jsonb)
    from public.features f
    join public.saas_subscriptions s on s.tenant_id = p_tenant
    left join public.plan_features pf on pf.plan_id = s.plan_id and pf.feature_key = f.key
    left join public.tenant_features tf on tf.tenant_id = p_tenant and tf.feature_key = f.key
$$;

create or replace function public.platform_list_clients(
    p_search text, p_status text, p_plan text, p_limit integer, p_offset integer,
    p_sort text default 'newest')
returns jsonb
language sql
stable
set search_path = ''
as $$
    with matched as (
        select t.id, t.name, t.slug, t.status, t.city, t.contact_email, t.logo_path,
               t.primary_color, t.trial_ends_on, t.created_at,
               p.key as plan_key, p.name as plan_name, s.billable_vehicles,
               coalesce(s.custom_price_per_vehicle, p.price_per_vehicle) as price_per_vehicle
          from public.tenants t
          join public.saas_subscriptions s on s.tenant_id = t.id
          join public.saas_plans p on p.id = s.plan_id
         where (coalesce(p_status, '') = '' or t.status = p_status)
           and (coalesce(p_plan, '') = '' or p.key = p_plan)
           and (coalesce(p_search, '') = ''
                or strpos(lower(t.name || ' ' || t.slug || ' ' || t.contact_email), lower(p_search)) > 0)
    ),
    numbered as (
        select m.*, row_number() over (order by
            case when p_sort = 'name' then lower(m.name) end,
            case when p_sort = 'oldest' then m.created_at end,
            case when p_sort = 'monthly' then m.billable_vehicles * coalesce(m.price_per_vehicle, 0) end desc,
            m.created_at desc, m.id) as position
          from matched m
    )
    select jsonb_build_object(
        'total', (select count(*) from matched),
        'rows', coalesce((
            select jsonb_agg(to_jsonb(r) - 'position' order by r.position)
              from (select * from numbered order by position limit p_limit offset p_offset) r
        ), '[]'::jsonb))
$$;

create or replace function public.platform_get_client(p_tenant uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select jsonb_build_object(
        'client', to_jsonb(t),
        'subscription', to_jsonb(s),
        'plan', to_jsonb(p),
        'features', public.platform_effective_features(t.id),
        'members', coalesce((
            select jsonb_agg(jsonb_build_object(
                'user_id', m.user_id, 'email', m.invited_email, 'role', m.role,
                'status', m.status, 'created_at', m.created_at) order by m.created_at)
              from public.tenant_memberships m where m.tenant_id = t.id), '[]'::jsonb),
        'invoices', coalesce((
            select jsonb_agg(to_jsonb(i) order by i.period_start desc)
              from public.saas_invoices i where i.tenant_id = t.id), '[]'::jsonb))
      from public.tenants t
      join public.saas_subscriptions s on s.tenant_id = t.id
      join public.saas_plans p on p.id = s.plan_id
     where t.id = p_tenant
$$;

create or replace function public.platform_list_plans()
returns jsonb
language sql
stable
set search_path = ''
as $$
    select coalesce(jsonb_agg(
        to_jsonb(p) || jsonb_build_object(
            'features', coalesce((select jsonb_agg(pf.feature_key)
                                    from public.plan_features pf where pf.plan_id = p.id), '[]'::jsonb),
            'client_count', (select count(*) from public.saas_subscriptions s where s.plan_id = p.id))
        order by p.sort_order), '[]'::jsonb)
      from public.saas_plans p
$$;

create or replace function public.platform_list_features()
returns jsonb
language sql
stable
set search_path = ''
as $$
    select coalesce(jsonb_agg(
        to_jsonb(f) || jsonb_build_object(
            'plans', coalesce((select jsonb_agg(p.key order by p.sort_order)
                                 from public.plan_features pf
                                 join public.saas_plans p on p.id = pf.plan_id
                                where pf.feature_key = f.key), '[]'::jsonb),
            'override_count', (select count(*) from public.tenant_features tf where tf.feature_key = f.key))
        order by f.sort_order), '[]'::jsonb)
      from public.features f
$$;

create or replace function public.platform_list_invoices(p_status text, p_limit integer, p_offset integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
    with matched as (
        select i.*, t.name as client_name
          from public.saas_invoices i
          join public.tenants t on t.id = i.tenant_id
         where coalesce(p_status, '') = '' or i.status = p_status
    )
    select jsonb_build_object(
        'total', (select count(*) from matched),
        'rows', coalesce((
            select jsonb_agg(to_jsonb(r) order by r.created_at desc)
              from (select * from matched order by created_at desc limit p_limit offset p_offset) r
        ), '[]'::jsonb))
$$;

create or replace function public.platform_list_audit(p_tenant uuid, p_limit integer, p_offset integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
    with matched as (
        select a.id, a.at, a.actor_email, a.action, a.tenant_id, a.detail, t.name as client_name
          from public.platform_audit_log a
          left join public.tenants t on t.id = a.tenant_id
         where p_tenant is null or a.tenant_id = p_tenant
    )
    select jsonb_build_object(
        'total', (select count(*) from matched),
        'rows', coalesce((
            select jsonb_agg(to_jsonb(r) order by r.id desc)
              from (select * from matched order by id desc limit p_limit offset p_offset) r
        ), '[]'::jsonb))
$$;

-- Totals for the dashboard and analytics screens. Platform tables only.
create or replace function public.platform_dashboard()
returns jsonb
language sql
stable
set search_path = ''
as $$
    with c as (
        select t.status, t.created_at, p.key as plan_key,
               s.billable_vehicles,
               s.billable_vehicles * coalesce(s.custom_price_per_vehicle, p.price_per_vehicle, 0) as monthly
          from public.tenants t
          join public.saas_subscriptions s on s.tenant_id = t.id
          join public.saas_plans p on p.id = s.plan_id
    ),
    months as (
        select generate_series(
            date_trunc('month', public.business_today()::timestamp) - interval '11 months',
            date_trunc('month', public.business_today()::timestamp),
            interval '1 month') as m
    )
    select jsonb_build_object(
        'total_clients',      (select count(*) from c),
        'active_clients',     (select count(*) from c where status = 'active'),
        'trial_clients',      (select count(*) from c where status = 'trial'),
        'suspended_clients',  (select count(*) from c where status = 'suspended'),
        'billable_vehicles',  (select coalesce(sum(billable_vehicles), 0) from c where status <> 'suspended'),
        'monthly_revenue',    (select coalesce(sum(monthly), 0) from c where status = 'active'),
        'unpaid_amount',      (select coalesce(sum(amount), 0) from public.saas_invoices where status = 'issued'),
        'paid_amount',        (select coalesce(sum(amount), 0) from public.saas_invoices where status = 'paid'),
        'by_plan', (
            select jsonb_agg(jsonb_build_object(
                'key', p.key, 'name', p.name,
                'clients', (select count(*) from c where c.plan_key = p.key)) order by p.sort_order)
              from public.saas_plans p),
        'monthly', (
            select jsonb_agg(jsonb_build_object(
                'month', to_char(months.m, 'YYYY-MM'),
                'new_clients', (select count(*) from c
                                 where date_trunc('month', c.created_at at time zone 'Asia/Kolkata') = months.m),
                'collected', (select coalesce(sum(amount), 0) from public.saas_invoices i
                               where i.status = 'paid' and date_trunc('month', i.paid_on::timestamp) = months.m)
            ) order by months.m)
              from months))
$$;

-- Is this login an active platform user? Null when it is not.
create or replace function public.platform_whoami(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select jsonb_build_object('id', user_id, 'email', email, 'full_name', full_name)
      from public.platform_users where user_id = p_user and is_active
$$;

create or replace function public.platform_slug_taken(p_slug text)
returns boolean
language sql
stable
set search_path = ''
as $$ select exists (select 1 from public.tenants where slug = p_slug) $$;

-- -------------------------------------------------------------------------
-- Function privileges: nothing is callable from a browser.
-- -------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
    for f in
        select p.oid::regprocedure from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname like 'platform\_%'
    loop
        execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
        if f::text not like 'platform_grant_access(%' and f::text not like 'public.platform_grant_access(%' then
            execute format('grant execute on function %s to service_role', f);
        end if;
    end loop;
end $$;
