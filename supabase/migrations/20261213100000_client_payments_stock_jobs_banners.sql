-- Per-client payment methods, rider payment claims, spare parts, job cards,
-- rider home banners, a model photo and licence flag, and the reports.
--
-- Every table carries tenant_id. They are reached only through the backend
-- (service_role); the current_tenant() policies are the second lock.

-- -------------------------------------------------------------------------
-- How a client takes money
-- -------------------------------------------------------------------------
create table public.client_payment_settings (
    tenant_id        uuid primary key references public.tenants (id) on delete cascade,
    razorpay_enabled boolean not null default true,
    upi_enabled      boolean not null default false,
    cash_enabled     boolean not null default false,
    card_enabled     boolean not null default false,
    upi_id           text check (upi_id ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$'),
    upi_payee_name   text,
    updated_by       uuid references public.users (id),
    updated_at       timestamptz not null default now(),
    constraint upi_needs_an_id check (not upi_enabled or upi_id is not null)
);

-- "I paid by UPI" or "I will pay at the hub": an admin confirms it.
create table public.payment_claims (
    id            uuid primary key default gen_random_uuid(),
    tenant_id     uuid not null references public.tenants (id) on delete restrict,
    user_id       uuid not null references public.users (id) on delete restrict,
    invoice_id    uuid not null references public.invoices (id) on delete restrict,
    method        text not null check (method in ('upi', 'cash', 'card')),
    amount        numeric(12, 2) not null check (amount > 0),
    reference     text,
    status        text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
    reject_reason text,
    decided_by    uuid references public.users (id),
    decided_at    timestamptz,
    created_at    timestamptz not null default now()
);
create index idx_payment_claims_tenant on public.payment_claims (tenant_id, status, created_at);
create unique index uq_payment_claims_open on public.payment_claims (invoice_id) where status = 'pending';

-- -------------------------------------------------------------------------
-- Vehicle models and rider home banners
-- -------------------------------------------------------------------------
alter table public.vehicle_models
    add column photo_path text,
    add column license_required boolean not null default true;

create table public.client_home_banners (
    tenant_id  uuid not null references public.tenants (id) on delete cascade,
    slot       smallint not null check (slot between 1 and 3),
    image_path text not null,
    updated_at timestamptz not null default now(),
    primary key (tenant_id, slot)
);

-- -------------------------------------------------------------------------
-- Job cards and spare parts
-- -------------------------------------------------------------------------
create table public.job_cards (
    id            uuid primary key default gen_random_uuid(),
    tenant_id     uuid not null references public.tenants (id) on delete restrict,
    number        bigint generated always as identity,
    vehicle_id    uuid not null references public.vehicles (id) on delete restrict,
    rider_id      uuid references public.users (id) on delete set null,
    assigned_to   uuid references public.users (id) on delete set null,
    notes         text,
    labour_amount numeric(12, 2) not null default 0 check (labour_amount >= 0),
    status        text not null default 'open'
                  check (status in ('open', 'approved', 'completed', 'cancelled')),
    invoice_id    uuid references public.invoices (id) on delete set null,
    created_by    uuid references public.users (id),
    approved_by   uuid references public.users (id),
    approved_at   timestamptz,
    closed_at     timestamptz,
    created_at    timestamptz not null default now()
);
create index idx_job_cards_tenant on public.job_cards (tenant_id, status, created_at);

create table public.parts (
    id               uuid primary key default gen_random_uuid(),
    tenant_id        uuid not null references public.tenants (id) on delete restrict,
    name             text not null,
    code             text,
    vehicle_model_id uuid references public.vehicle_models (id) on delete set null,
    unit_price       numeric(12, 2) not null default 0 check (unit_price >= 0),
    is_active        boolean not null default true,
    created_at       timestamptz not null default now()
);
create index idx_parts_tenant on public.parts (tenant_id, name);
create unique index uq_parts_client_code on public.parts (tenant_id, lower(code)) where code is not null;

-- Stock is the sum of these rows: positive adds, negative uses.
create table public.part_movements (
    id          uuid primary key default gen_random_uuid(),
    tenant_id   uuid not null references public.tenants (id) on delete restrict,
    part_id     uuid not null references public.parts (id) on delete restrict,
    quantity    integer not null check (quantity <> 0),
    unit_price  numeric(12, 2) not null default 0,
    vehicle_id  uuid references public.vehicles (id) on delete set null,
    job_card_id uuid references public.job_cards (id) on delete set null,
    note        text,
    created_by  uuid references public.users (id),
    created_at  timestamptz not null default now()
);
create index idx_part_movements_tenant on public.part_movements (tenant_id, part_id, created_at);

-- -------------------------------------------------------------------------
-- Access
-- -------------------------------------------------------------------------
do $$
declare t text;
begin
    foreach t in array array[
        'client_payment_settings', 'payment_claims', 'client_home_banners',
        'job_cards', 'parts', 'part_movements'
    ]
    loop
        execute format('alter table public.%I enable row level security', t);
        execute format('revoke all on public.%I from public, anon, authenticated', t);
        execute format('grant all on public.%I to service_role', t);
        execute format(
            'create policy %I on public.%I for select to authenticated using (tenant_id = public.current_tenant())',
            'p_' || t || '_own', t);
    end loop;
end $$;

-- -------------------------------------------------------------------------
-- Stock
-- -------------------------------------------------------------------------
create or replace function public.client_parts(p_tenant uuid)
returns table (id uuid, name text, code text, vehicle_model_id uuid, model_name text,
               unit_price numeric, is_active boolean, stock bigint)
language sql
stable
security definer
set search_path = ''
as $$
    select p.id, p.name, p.code, p.vehicle_model_id, m.name, p.unit_price, p.is_active,
           coalesce((select sum(x.quantity) from public.part_movements x
                      where x.tenant_id = p.tenant_id and x.part_id = p.id), 0)
      from public.parts p
      left join public.vehicle_models m on m.id = p.vehicle_model_id
     where p.tenant_id = p_tenant
     order by p.name
$$;

create or replace function public.record_part_movement(
    p_tenant uuid, p_part uuid, p_quantity integer, p_vehicle uuid,
    p_job_card uuid, p_note text, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_part public.parts;
begin
    -- The lock stops two people using the last item at once.
    select * into v_part from public.parts where id = p_part and tenant_id = p_tenant for update;
    if not found then
        raise exception 'Part not found.' using errcode = 'check_violation';
    end if;
    if p_quantity < 0 and p_quantity + coalesce((select sum(quantity) from public.part_movements
                                                  where tenant_id = p_tenant and part_id = p_part), 0) < 0 then
        raise exception 'Not enough stock.' using errcode = 'check_violation';
    end if;
    if p_vehicle is not null and not exists
        (select 1 from public.vehicles where id = p_vehicle and tenant_id = p_tenant) then
        raise exception 'Vehicle not found.' using errcode = 'check_violation';
    end if;
    if p_job_card is not null and not exists
        (select 1 from public.job_cards where id = p_job_card and tenant_id = p_tenant
            and status in ('open', 'approved')) then
        raise exception 'This job card is not open.' using errcode = 'check_violation';
    end if;
    insert into public.part_movements
        (tenant_id, part_id, quantity, unit_price, vehicle_id, job_card_id, note, created_by)
    values (p_tenant, p_part, p_quantity, v_part.unit_price, p_vehicle, p_job_card, p_note, p_actor);
end $$;

-- -------------------------------------------------------------------------
-- A rider saying they paid, or will pay at the hub
-- -------------------------------------------------------------------------
create or replace function public.submit_payment_claim(
    p_user uuid, p_invoice uuid, p_method text, p_amount numeric,
    p_reference text, p_hold_hours integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_client uuid := public.client_of_rider(p_user);
    v_settings public.client_payment_settings;
    v_id uuid;
begin
    select * into v_settings from public.client_payment_settings where tenant_id = v_client;
    -- (the CASE is in brackets so its THEN does not end the IF)
    if not found or not (case p_method
            when 'upi' then v_settings.upi_enabled
            when 'cash' then v_settings.cash_enabled
            when 'card' then v_settings.card_enabled
            else false end) then
        raise exception 'This way of paying is not available.' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.invoices where id = p_invoice and user_id = p_user) then
        raise exception 'Bill not found.' using errcode = 'check_violation';
    end if;

    insert into public.payment_claims (tenant_id, user_id, invoice_id, method, amount, reference)
    values (v_client, p_user, p_invoice, p_method, p_amount, p_reference)
    on conflict (invoice_id) where status = 'pending'
    do update set method = excluded.method, amount = excluded.amount,
                  reference = excluded.reference, created_at = now()
    returning id into v_id;

    -- A booking waiting for this money must not expire while an admin checks.
    update public.bookings b
       set hold_expires_at = now() + make_interval(hours => p_hold_hours)
      from public.invoices i
      join public.subscriptions s on s.id = i.subscription_id
     where i.id = p_invoice and b.id = s.booking_id and b.status = 'pending_payment';

    return v_id;
end $$;

-- -------------------------------------------------------------------------
-- Reports. Each one reads only the named client's riders. Days are Indian days.
-- -------------------------------------------------------------------------
create or replace function public.client_rider_ids(p_tenant uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
    select user_id from public.tenant_memberships where tenant_id = p_tenant and role = 'rider'
$$;

create or replace function public.report_summary(p_tenant uuid, p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    with riders as (select public.client_rider_ids(p_tenant) as id),
    paid as (
        select t.amount, coalesce(t.method::text, 'online') as method
          from public.payment_transactions t
          join public.payment_orders o on o.id = t.payment_order_id
         where o.user_id in (select id from riders) and t.status = 'succeeded'
           and (coalesce(t.captured_at, t.created_at) at time zone 'Asia/Kolkata')::date between p_from and p_to
    )
    select jsonb_build_object(
        'new_riders', (select count(*) from public.users u where u.id in (select id from riders)
                        and (u.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
        'bookings', (select count(*) from public.bookings b where b.user_id in (select id from riders)
                        and (b.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
        'pickups', (select count(*) from public.rentals r where r.user_id in (select id from riders)
                        and (r.picked_up_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
        'returns', (select count(*) from public.rentals r where r.user_id in (select id from riders)
                        and (r.returned_at at time zone 'Asia/Kolkata')::date between p_from and p_to),
        'collected', coalesce((select sum(amount) from paid), 0),
        'collected_by_method', coalesce((select jsonb_object_agg(method, total)
                        from (select method, sum(amount) as total from paid group by method) x), '{}'::jsonb),
        -- The journey of every rider the client has, not only this period's.
        'funnel', jsonb_build_object(
            'signups', (select count(*) from riders),
            'kyc_verified', (select count(*) from public.rider_profiles p
                              where p.user_id in (select id from riders) and p.kyc_status = 'verified'),
            'booked', (select count(distinct b.user_id) from public.bookings b
                        where b.user_id in (select id from riders)),
            'renewed', (select count(distinct i.user_id) from public.invoices i
                          join public.payment_orders o on o.invoice_id = i.id and o.status = 'paid'
                         where i.user_id in (select id from riders) and i.purpose = 'subscription_period'))
    )
$$;

create or replace function public.report_riders(p_tenant uuid, p_from date, p_to date)
returns table (name text, phone text, email text, kyc_status text, account_status text, joined_on date)
language sql
stable
security definer
set search_path = ''
as $$
    select u.full_name, u.phone, u.email::text, coalesce(p.kyc_status::text, 'not_submitted'),
           u.status::text, (u.created_at at time zone 'Asia/Kolkata')::date
      from public.users u
      left join public.rider_profiles p on p.user_id = u.id
     where u.id in (select public.client_rider_ids(p_tenant))
       and (u.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
     order by u.created_at
$$;

create or replace function public.report_bookings(p_tenant uuid, p_from date, p_to date)
returns table (booked_on date, rider text, phone text, hub text, status text,
               start_day date, plan_price numeric, deposit numeric)
language sql
stable
security definer
set search_path = ''
as $$
    select (b.created_at at time zone 'Asia/Kolkata')::date, u.full_name, u.phone, h.name,
           b.status::text, b.requested_start_on, b.plan_price_snapshot, b.deposit_amount_snapshot
      from public.bookings b
      join public.users u on u.id = b.user_id
      left join public.hubs h on h.id = b.hub_id
     where b.user_id in (select public.client_rider_ids(p_tenant))
       and (b.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
     order by b.created_at
$$;

create or replace function public.report_payments(p_tenant uuid, p_from date, p_to date)
returns table (paid_on date, rider text, phone text, amount numeric, method text, reference text)
language sql
stable
security definer
set search_path = ''
as $$
    select (coalesce(t.captured_at, t.created_at) at time zone 'Asia/Kolkata')::date,
           u.full_name, u.phone, t.amount, coalesce(t.method::text, 'online'), t.gateway_payment_id
      from public.payment_transactions t
      join public.payment_orders o on o.id = t.payment_order_id
      join public.users u on u.id = o.user_id
     where o.user_id in (select public.client_rider_ids(p_tenant)) and t.status = 'succeeded'
       and (coalesce(t.captured_at, t.created_at) at time zone 'Asia/Kolkata')::date between p_from and p_to
     order by coalesce(t.captured_at, t.created_at)
$$;

-- Only the backend calls these.
do $$
declare f text;
begin
    foreach f in array array[
        'client_parts(uuid)',
        'record_part_movement(uuid, uuid, integer, uuid, uuid, text, uuid)',
        'submit_payment_claim(uuid, uuid, text, numeric, text, integer)',
        'client_rider_ids(uuid)',
        'report_summary(uuid, date, date)', 'report_riders(uuid, date, date)',
        'report_bookings(uuid, date, date)', 'report_payments(uuid, date, date)'
    ]
    loop
        execute format('revoke all on function public.%s from public, anon, authenticated', f);
        execute format('grant execute on function public.%s to service_role', f);
    end loop;
end $$;
