-- =========================================================================
-- Trials that end, and paying to continue.
--
--   * A client's trial runs up to and including tenants.trial_ends_on. After
--     that its admin and staff can only open the upgrade page. Riders are not
--     affected.
--   * The Super Admin sets the UPI ID and QR code that clients pay to.
--   * A client's administrator sends proof of payment. Access returns only
--     when the Super Admin approves it: a receipt can be faked.
--
-- The client is always worked out from the signed-in user, never passed in.
-- =========================================================================

-- -------------------------------------------------------------------------
-- Tables
-- -------------------------------------------------------------------------

-- Swapngo's own payment details: one row for the whole platform, so it has no
-- tenant_id.
create table public.platform_payment_settings (
    id         boolean primary key default true check (id),
    upi_id     text,
    payee_name text,
    note       text,
    qr_path    text,
    updated_at timestamptz not null default now()
);
insert into public.platform_payment_settings default values;

create table public.saas_upgrade_requests (
    id              uuid primary key default gen_random_uuid(),
    tenant_id       uuid not null references public.tenants (id) on delete cascade,
    plan_id         uuid not null references public.saas_plans (id),
    vehicle_count   integer not null check (vehicle_count > 0),
    -- What a month cost when this was sent. Null when the plan had no price.
    expected_amount numeric(14,2),
    amount          numeric(14,2) not null check (amount > 0),
    reference       text,
    receipt_path    text,
    status          text not null default 'pending' check (status in ('pending','approved','rejected')),
    submitted_by    uuid references auth.users (id) on delete set null,
    decided_by      uuid,
    decided_at      timestamptz,
    reject_reason   text,
    created_at      timestamptz not null default now(),
    check (coalesce(btrim(reference), '') <> '' or receipt_path is not null)
);
create index idx_saas_upgrade_requests_tenant on public.saas_upgrade_requests (tenant_id, created_at desc);
-- One payment waiting per client.
create unique index uq_saas_upgrade_requests_pending
    on public.saas_upgrade_requests (tenant_id) where status = 'pending';

create trigger trg_platform_payment_settings_updated_at before update on public.platform_payment_settings
    for each row execute function public.set_updated_at();

do $$
declare t text;
begin
    foreach t in array array['platform_payment_settings','saas_upgrade_requests']
    loop
        execute format('alter table public.%I enable row level security', t);
        execute format('revoke all on public.%I from public, anon, authenticated', t);
        execute format('grant all on public.%I to service_role', t);
    end loop;
end $$;

create policy p_saas_upgrade_requests_own on public.saas_upgrade_requests for select to authenticated
    using (tenant_id = public.current_tenant());

-- Payment screenshots are private. Only the API reads or writes them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('saas-receipts', 'saas-receipts', false, 5242880,
        array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- -------------------------------------------------------------------------
-- The client's side
-- -------------------------------------------------------------------------

-- True once a client's trial has run out. A paying client is 'active' and has
-- no trial date. A suspended trial client stays blocked.
create or replace function public.client_trial_over(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1 from public.tenants
         where id = p_tenant and status <> 'active' and trial_ends_on < public.business_today())
$$;

create or replace function public.staff_trial_over(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select public.client_trial_over(public.client_of_staff(p_user)) $$;

-- What the upgrade page shows to the signed-in person's client. Null when the
-- project has no clients.
create or replace function public.client_subscription(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select jsonb_build_object(
        'client_name', t.name,
        'status', t.status,
        'trial_ends_on', t.trial_ends_on,
        'days_left', case when t.status <> 'active' then t.trial_ends_on - public.business_today() end,
        'blocked', public.client_trial_over(t.id),
        'plan_key', p.key,
        'plan_name', p.name,
        'vehicle_count', s.billable_vehicles,
        'plans', (
            select jsonb_agg(jsonb_build_object(
                'key', x.key, 'name', x.name, 'description', x.description,
                'price_per_vehicle', coalesce(s.custom_price_per_vehicle, x.price_per_vehicle),
                'max_vehicles', x.max_vehicles, 'max_riders', x.max_riders, 'max_staff', x.max_staff)
                order by x.sort_order)
              from public.saas_plans x),
        'payment', (
            select jsonb_build_object('upi_id', upi_id, 'payee_name', payee_name,
                                      'note', note, 'qr_path', qr_path)
              from public.platform_payment_settings),
        'request', (
            select jsonb_build_object(
                'id', r.id, 'status', r.status, 'plan_name', x.name, 'vehicle_count', r.vehicle_count,
                'amount', r.amount, 'reference', r.reference, 'reject_reason', r.reject_reason,
                'created_at', r.created_at)
              from public.saas_upgrade_requests r
              join public.saas_plans x on x.id = r.plan_id
             where r.tenant_id = t.id
             order by r.created_at desc
             limit 1))
      from public.tenants t
      join public.saas_subscriptions s on s.tenant_id = t.id
      join public.saas_plans p on p.id = s.plan_id
     where t.id = public.client_of_staff(p_user)
$$;

create or replace function public.submit_upgrade_payment(
    p_user uuid, p_plan_key text, p_vehicle_count integer, p_amount numeric,
    p_reference text, p_receipt_path text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_tenant uuid := public.client_of_staff(p_user);
    v_plan public.saas_plans;
    v_price numeric;
    v_id uuid;
begin
    if v_tenant is null then
        raise exception 'No rental company is set up yet.' using errcode = 'check_violation';
    end if;
    if not exists (select 1 from public.users where id = p_user and role = 'admin') then
        raise exception 'Only an administrator can send a payment.' using errcode = 'insufficient_privilege';
    end if;
    select * into v_plan from public.saas_plans where key = p_plan_key;
    if v_plan.id is null then
        raise exception 'Unknown plan.' using errcode = 'check_violation';
    end if;
    if coalesce(btrim(p_reference), '') = '' and p_receipt_path is null then
        raise exception 'Enter the payment reference or attach the receipt.' using errcode = 'check_violation';
    end if;
    if p_receipt_path is not null and p_receipt_path not like 'clients/' || v_tenant || '/%' then
        raise exception 'Path is outside this client''s folder.' using errcode = 'check_violation';
    end if;
    -- Also what makes two requests sent at once wait for each other.
    perform 1 from public.tenants where id = v_tenant for update;
    if exists (select 1 from public.saas_upgrade_requests where tenant_id = v_tenant and status = 'pending') then
        raise exception 'A payment is already waiting for approval.' using errcode = 'check_violation';
    end if;

    select coalesce(s.custom_price_per_vehicle, v_plan.price_per_vehicle) into v_price
      from public.saas_subscriptions s where s.tenant_id = v_tenant;

    insert into public.saas_upgrade_requests (
        tenant_id, plan_id, vehicle_count, expected_amount, amount, reference, receipt_path, submitted_by)
    values (v_tenant, v_plan.id, p_vehicle_count, v_price * p_vehicle_count, p_amount,
            nullif(btrim(p_reference), ''), p_receipt_path, p_user)
    returning id into v_id;
    return v_id;
end $$;

-- -------------------------------------------------------------------------
-- The Super Admin's side
-- -------------------------------------------------------------------------
create or replace function public.platform_get_payment_settings()
returns jsonb
language sql
stable
set search_path = ''
as $$
    select jsonb_build_object('upi_id', upi_id, 'payee_name', payee_name, 'note', note, 'qr_path', qr_path)
      from public.platform_payment_settings
$$;

create or replace function public.platform_save_payment_settings(p_actor uuid, p jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
    update public.platform_payment_settings s set
        upi_id     = case when p ? 'upi_id' then p ->> 'upi_id' else s.upi_id end,
        payee_name = case when p ? 'payee_name' then p ->> 'payee_name' else s.payee_name end,
        note       = case when p ? 'note' then p ->> 'note' else s.note end
    where s.id;
    perform public.platform_audit(p_actor, 'payment_settings.updated', null, p);
end $$;

create or replace function public.platform_set_payment_qr(p_actor uuid, p_path text)
returns void
language plpgsql
set search_path = ''
as $$
begin
    if p_path is not null and p_path not like 'platform/%' then
        raise exception 'Path is outside the platform folder.' using errcode = 'check_violation';
    end if;
    update public.platform_payment_settings set qr_path = p_path where id;
    perform public.platform_audit(p_actor, 'payment_settings.qr_updated', null,
        jsonb_build_object('removed', p_path is null));
end $$;

create or replace function public.platform_list_upgrade_requests(
    p_status text, p_limit integer, p_offset integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
    with matched as (
        select r.id, r.tenant_id, t.name as client_name, p.name as plan_name, r.vehicle_count,
               r.expected_amount, r.amount, r.reference, r.receipt_path, r.status,
               r.reject_reason, r.decided_at, r.created_at, u.email as submitted_by_email
          from public.saas_upgrade_requests r
          join public.tenants t on t.id = r.tenant_id
          join public.saas_plans p on p.id = r.plan_id
          left join public.users u on u.id = r.submitted_by
         where coalesce(p_status, '') = '' or r.status = p_status
    )
    select jsonb_build_object(
        'total', (select count(*) from matched),
        'rows', coalesce((
            select jsonb_agg(to_jsonb(r) order by (r.status = 'pending') desc, r.created_at desc)
              from (select * from matched
                     order by (status = 'pending') desc, created_at desc
                     limit p_limit offset p_offset) r
        ), '[]'::jsonb))
$$;

-- Approving turns the client into a paying one on the chosen plan, and records
-- the month as a paid invoice when the plan has a price.
create or replace function public.platform_decide_upgrade(
    p_actor uuid, p_request uuid, p_approve boolean, p_reason text)
returns void
language plpgsql
set search_path = ''
as $$
declare
    v_req public.saas_upgrade_requests;
    v_price numeric;
    v_today date := public.business_today();
begin
    select * into v_req from public.saas_upgrade_requests where id = p_request for update;
    if v_req.id is null then
        raise exception 'Payment not found.' using errcode = 'no_data_found';
    end if;
    if v_req.status <> 'pending' then
        raise exception 'This payment has already been decided.' using errcode = 'check_violation';
    end if;
    if not p_approve and coalesce(btrim(p_reason), '') = '' then
        raise exception 'Give a reason for rejecting.' using errcode = 'check_violation';
    end if;

    update public.saas_upgrade_requests set
        status = case when p_approve then 'approved' else 'rejected' end,
        reject_reason = case when not p_approve then btrim(p_reason) end,
        decided_by = p_actor,
        decided_at = now()
    where id = p_request;

    if p_approve then
        -- A suspension is lifted only by Reactivate, not by a payment.
        update public.tenants set
            status = case when status = 'suspended' then 'suspended' else 'active' end,
            trial_ends_on = null
        where id = v_req.tenant_id;

        update public.saas_subscriptions
           set plan_id = v_req.plan_id, billable_vehicles = v_req.vehicle_count
         where tenant_id = v_req.tenant_id;

        select coalesce(s.custom_price_per_vehicle, p.price_per_vehicle) into v_price
          from public.saas_subscriptions s
          join public.saas_plans p on p.id = s.plan_id
         where s.tenant_id = v_req.tenant_id;

        if v_price is not null then
            insert into public.saas_invoices (
                tenant_id, period_start, period_end, vehicle_count, price_per_vehicle,
                status, paid_on, payment_reference)
            values (v_req.tenant_id, v_today, (v_today + interval '1 month')::date - 1,
                    v_req.vehicle_count, v_price, 'paid', v_today, v_req.reference)
            on conflict (tenant_id, period_start) where status <> 'void' do nothing;
        end if;
    end if;

    perform public.platform_audit(p_actor,
        case when p_approve then 'upgrade.approved' else 'upgrade.rejected' end,
        v_req.tenant_id,
        jsonb_build_object('amount', v_req.amount, 'reference', v_req.reference, 'reason', p_reason));
end $$;

-- Reactivating used to turn a lapsed trial into a paying client.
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
           set status = case when trial_ends_on is not null then 'trial' else 'active' end,
               suspended_at = null, suspended_reason = null
         where id = p_tenant;
    end if;

    perform public.platform_audit(p_actor,
        case when p_suspend then 'client.suspended' else 'client.reactivated' end,
        p_tenant, jsonb_build_object('reason', p_reason));
end $$;

-- -------------------------------------------------------------------------
-- Function privileges: nothing here is callable from a browser.
-- -------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
    for f in
        select p.oid::regprocedure from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and p.proname in (
               'client_trial_over', 'staff_trial_over', 'client_subscription', 'submit_upgrade_payment',
               'platform_get_payment_settings', 'platform_save_payment_settings', 'platform_set_payment_qr',
               'platform_list_upgrade_requests', 'platform_decide_upgrade', 'platform_set_client_status')
    loop
        execute format('revoke all on function %s from public, anon, authenticated', f);
        execute format('grant execute on function %s to service_role', f);
    end loop;
end $$;
