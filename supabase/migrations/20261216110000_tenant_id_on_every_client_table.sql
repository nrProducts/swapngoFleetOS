-- Every table that holds one client's data now carries tenant_id.
--
-- Bookings, rentals, invoices, payments, KYC, deposits, damages, subscriptions,
-- support, attendance, vehicle records, notifications and the client-level
-- settings are all stamped with the client they belong to.
--
-- How a row learns its client
--   * Existing rows belong to the FIRST client (the whole pool did, until now).
--   * New rows are stamped by a trigger from their owner, never from the
--     request: a rider's or staff member's client, or the client of the parent
--     row (an invoice item takes its invoice's client). Code does not pass it.
--   * A row that names a client different from its owner's is refused.
--   * A few client-level settings have no owner (holidays, vendors, the
--     singleton settings). They fall back to the first client until the code that
--     writes them names the client.
--
-- Not changed here, on purpose (shared by every client):
--   features, modules, permissions, permission_profiles, permission_profile_permissions,
--   role_permissions, notification_types, notification_events, plan_features,
--   saas_* and platform_* and tenant_* tables, payment_webhook_events (a gateway
--   ledger written before the client is known), referral_identity_marks (fraud marks by phone), request_error_logs,
--   retention_*, telematics_manual_runs, swap_stations and swap_station_qis_ids
--   (the shared station directory).
--   invoice_series and finance_periods get their own change
--   (20261216120000_invoice_series_and_gst_periods_per_client.sql).
--
-- Not full separation yet: the backend still has to filter its reads by the
-- signed-in person's client. This migration gives it something to filter on.

-- -------------------------------------------------------------------------
-- Which client a person belongs to, by user id
-- -------------------------------------------------------------------------
create or replace function public.client_of_user(p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
    select case when u.role = 'rider' then public.client_of_rider(u.id)
                else public.client_of_staff(u.id) end
      from public.users u
     where u.id = p_user
$$;

revoke all on function public.client_of_user(uuid) from public, anon, authenticated;
grant execute on function public.client_of_user(uuid) to service_role;

-- -------------------------------------------------------------------------
-- The stamp. Arguments: a space-separated list of owners to try in order,
--   user:<column>              the client of that user
--   row:<column>:<table>       the client of the row that column points at
-- -------------------------------------------------------------------------
create or replace function public.stamp_tenant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_src   text;
    v_part  text[];
    v_key   text;
    v_owner uuid;
begin
    foreach v_src in array string_to_array(coalesce(tg_argv[0], ''), ' ')
    loop
        continue when v_src = '';
        v_part := string_to_array(v_src, ':');
        v_key := to_jsonb(new) ->> v_part[2];
        continue when v_key is null;

        if v_part[1] = 'user' then
            v_owner := public.client_of_user(v_key::uuid);
        else
            execute format('select tenant_id from public.%I where id::text = $1', v_part[3])
               into v_owner using v_key;
        end if;
        exit when v_owner is not null;
    end loop;

    if new.tenant_id is null then
        new.tenant_id := coalesce(v_owner, public.first_client_id());
    elsif v_owner is not null and new.tenant_id <> v_owner then
        raise exception 'This record belongs to another client.' using errcode = 'check_violation';
    end if;

    -- A project with no clients yet (the first Super Admin login) has nothing to
    -- stamp. Once there is a client, every row has one.
    if new.tenant_id is null and exists (select 1 from public.tenants) then
        raise exception 'No client could be worked out for this record.' using errcode = 'check_violation';
    end if;
    return new;
end $$;

revoke all on function public.stamp_tenant() from public, anon, authenticated;

-- -------------------------------------------------------------------------
-- The column, the index, the policy and the trigger, table by table
-- -------------------------------------------------------------------------
do $$
declare
    r        record;
    v_first  uuid := public.first_client_id();
    v_nulls  bigint;
begin
    for r in
        select * from (values
            ('attendance_records',          'user:user_id'),
            ('audit_logs',                  'user:actor_user_id user:target_user_id'),
            ('billing_cycle_settings',      ''),
            ('booking_cancellations',       'row:booking_id:bookings'),
            ('bookings',                    'user:user_id'),
            ('cancellation_tiers',          ''),
            ('consent_notices',             'user:created_by_user_id'),
            ('consent_records',             'user:user_id'),
            ('damage_disputes',             'row:damage_id:damages'),
            ('damages',                     'row:incident_id:incidents'),
            ('data_principal_requests',     'user:user_id'),
            ('deposits',                    'row:subscription_id:subscriptions'),
            ('external_statement_lines',    'row:statement_id:external_statements'),
            ('external_statements',         'user:imported_by_user_id'),
            ('fleet_km_baseline',           'row:vehicle_id:vehicles'),
            ('fleet_km_settings',           'user:updated_by'),
            ('gst_settings',                'user:created_by_user_id'),
            ('holidays',                    ''),
            ('incidents',                   'row:vehicle_id:vehicles user:reported_by_user_id'),
            ('invoice_items',               'row:invoice_id:invoices'),
            ('invoices',                    'user:user_id'),
            ('kyc_documents',               'user:user_id'),
            ('leave_requests',              'user:user_id'),
            ('leave_types',                 ''),
            ('legal_acceptances',           'user:user_id'),
            ('legal_documents',             'user:created_by'),
            ('maintenance_tickets',         'row:vehicle_id:vehicles'),
            ('notification_deliveries',     'row:notification_message_id:notification_messages'),
            ('notification_messages',       'user:user_id'),
            ('notification_subscribers',    'user:user_id'),
            ('payment_allocations',         'row:invoice_id:invoices'),
            ('payment_orders',              'user:user_id'),
            ('payment_transactions',        'row:payment_order_id:payment_orders'),
            ('pii_access_log',              'user:actor_user_id user:target_user_id'),
            ('plans',                       'row:vehicle_model_id:vehicle_models'),
            ('pre_bookings',                ''),
            ('pricing_rules',               'user:created_by_user_id'),
            ('purchase_bill_lines',         'row:bill_id:purchase_bills'),
            ('purchase_bills',              'row:vendor_id:vendors user:created_by_user_id'),
            ('referral_card_redemptions',   'row:reward_card_id:referral_reward_cards'),
            ('referral_programs',           'user:created_by_user_id'),
            ('referral_reward_cards',       'user:user_id'),
            ('referrals',                   'user:referee_user_id'),
            ('refunds',                     'user:user_id'),
            ('rental_distance',             'row:rental_id:rentals'),
            ('rental_feedback',             'row:rental_id:rentals'),
            ('rental_original_documents',   'row:rental_id:rentals'),
            ('rental_originals',            'row:rental_id:rentals'),
            ('rental_returns',              'row:rental_id:rentals'),
            ('rental_settlements',          'row:rental_id:rentals'),
            ('rental_vehicle_assignments',  'row:rental_id:rentals'),
            ('rentals',                     'user:user_id'),
            ('return_recovery_settings',    ''),
            ('rider_profiles',              'user:user_id'),
            ('staff_profiles',              'user:user_id'),
            ('subscription_adjustments',    'row:subscription_id:subscriptions'),
            ('subscription_pauses',         'row:subscription_id:subscriptions'),
            ('subscription_periods',        'row:subscription_id:subscriptions'),
            ('subscriptions',               'user:user_id'),
            ('support_ticket_messages',     'row:support_ticket_id:support_tickets'),
            ('support_tickets',             'user:user_id'),
            ('tax_documents',               'user:user_id row:invoice_id:invoices row:rental_id:rentals'),
            ('user_addresses',              'user:user_id'),
            ('user_comments',               'user:user_id'),
            ('user_devices',                'user:user_id'),
            ('user_permission_overrides',   'user:user_id'),
            ('user_related_persons',        'user:user_id'),
            ('vehicle_control_commands',    'row:vehicle_id:vehicles'),
            ('vehicle_daily_activity',      'row:vehicle_id:vehicles'),
            ('vehicle_damage_notes',        'row:vehicle_id:vehicles'),
            ('vehicle_disposals',           'row:vehicle_id:vehicles'),
            ('vehicle_distance_daily',      'row:vehicle_id:vehicles'),
            ('vehicle_documents',           'row:vehicle_id:vehicles'),
            ('vehicle_model_media',         'row:vehicle_model_id:vehicle_models'),
            ('vehicle_odometer_daily',      'row:vehicle_id:vehicles'),
            ('vehicle_telemetry',           'row:vehicle_id:vehicles'),
            ('vendors',                     ''),
            ('web_push_subscriptions',      'user:user_id')
        ) as t(tbl, src)
    loop
        -- A constant default, so existing rows are filled without being
        -- rewritten (several of these tables refuse updates). It is dropped again
        -- below: from here on the trigger decides.
        execute format(
            'alter table public.%I add column tenant_id uuid references public.tenants (id) on delete restrict default %L',
            r.tbl, v_first);
        execute format('alter table public.%I alter column tenant_id drop default', r.tbl);

        execute format('create index %I on public.%I (tenant_id)', 'idx_' || r.tbl || '_tenant', r.tbl);

        -- Where there is a client and every row has one, the column can be
        -- required outright. A project with no client yet relies on the trigger.
        if v_first is not null then
            execute format('select count(*) from public.%I where tenant_id is null', r.tbl) into v_nulls;
            if v_nulls = 0 then
                execute format('alter table public.%I alter column tenant_id set not null', r.tbl);
            end if;
        end if;

        execute format('create trigger %I before insert on public.%I for each row execute function public.stamp_tenant(%L)',
            'trg_' || r.tbl || '_stamp_tenant', r.tbl, r.src);

        -- Restrictive: it can only narrow what the existing policies allow. A
        -- token that names a client sees that client's rows and nothing else; a
        -- token that names none (every token today) is judged by the existing
        -- policies alone, so nothing that works now stops working.
        execute format('alter table public.%I enable row level security', r.tbl);
        execute format(
            'create policy %I on public.%I as restrictive for all to authenticated
                 using (public.current_tenant() is null or tenant_id = public.current_tenant())',
            'p_' || r.tbl || '_tenant', r.tbl);
    end loop;
end $$;

-- -------------------------------------------------------------------------
-- Rules that were "one per database" and are now "one per client"
-- -------------------------------------------------------------------------
do $$
declare
    r record;
begin
    for r in
        select * from (values
            ('billing_cycle_settings',   'uq_billing_cycle_settings_singleton',
             'create unique index uq_billing_cycle_settings_client on public.billing_cycle_settings (tenant_id)'),
            ('fleet_km_settings',        'uq_fleet_km_settings_singleton',
             'create unique index uq_fleet_km_settings_client on public.fleet_km_settings (tenant_id)'),
            ('return_recovery_settings', 'uq_return_recovery_settings_singleton',
             'create unique index uq_return_recovery_settings_client on public.return_recovery_settings (tenant_id)'),
            ('cancellation_tiers',       'cancellation_tiers_upto_minutes_key',
             'create unique index uq_cancellation_tiers_client_minutes on public.cancellation_tiers (tenant_id, upto_minutes)'),
            ('consent_notices',          'consent_notices_version_key',
             'create unique index uq_consent_notices_client_version on public.consent_notices (tenant_id, version)'),
            ('consent_notices',          'uq_consent_notices_one_active',
             'create unique index uq_consent_notices_client_active on public.consent_notices (tenant_id) where retired_at is null'),
            ('gst_settings',             'gst_settings_effective_from_key',
             'create unique index uq_gst_settings_client_from on public.gst_settings (tenant_id, effective_from)'),
            ('holidays',                 'uq_holidays_date',
             'create unique index uq_holidays_client_date on public.holidays (tenant_id, holiday_date)'),
            ('leave_types',              'leave_types_code_key',
             'create unique index uq_leave_types_client_code on public.leave_types (tenant_id, code)'),
            ('legal_documents',          'uq_legal_documents_one_active_per_type',
             'create unique index uq_legal_documents_client_active on public.legal_documents (tenant_id, doc_type) where retired_at is null'),
            ('legal_documents',          'uq_legal_documents_type_version',
             'create unique index uq_legal_documents_client_version on public.legal_documents (tenant_id, doc_type, version)'),
            ('plans',                    'plans_name_key',
             'create unique index uq_plans_client_name on public.plans (tenant_id, name)'),
            ('pricing_rules',            'pricing_rules_code_key',
             'create unique index uq_pricing_rules_client_code on public.pricing_rules (tenant_id, code)'),
            ('referral_programs',        'uq_referral_programs_enabled',
             'create unique index uq_referral_programs_client_enabled on public.referral_programs (tenant_id) where enabled'),
            ('vendors',                  'vendors_name_key',
             'create unique index uq_vendors_client_name on public.vendors (tenant_id, name)')
        ) as t(tbl, old_name, create_sql)
    loop
        if exists (select 1 from pg_constraint where conname = r.old_name and conrelid = ('public.' || r.tbl)::regclass) then
            execute format('alter table public.%I drop constraint %I', r.tbl, r.old_name);
        else
            execute format('drop index public.%I', r.old_name);
        end if;
        execute r.create_sql;
    end loop;
end $$;

-- -------------------------------------------------------------------------
-- People: a user belongs to the client they are a member of
--
-- `users` is the login identity, shared by the platform, but every rider,
-- administrator and staff member belongs to one client. tenant_id is set when
-- they become a member (see restamp_person_tenant below); a login with no
-- membership yet, and the Super Admin team, have none and are visible to no client.
-- -------------------------------------------------------------------------
alter table public.users
    add column tenant_id uuid references public.tenants (id) on delete restrict;

update public.users u
   set tenant_id = coalesce(
        (select m.tenant_id
           from public.tenant_memberships m join public.tenants t on t.id = m.tenant_id
          where m.user_id = u.id and m.status = 'active'
            and m.role in ('rider', 'client_admin', 'client_staff')
          order by t.created_at, t.id
          limit 1),
        -- Staff added in the admin app before memberships existed belong to the
        -- first client, as everything did.
        case when exists (select 1 from public.platform_users p where p.user_id = u.id)
             then null else public.first_client_id() end);

create index idx_users_tenant on public.users (tenant_id);

create policy p_users_tenant on public.users as restrictive for all to authenticated
    using (public.current_tenant() is null or tenant_id = public.current_tenant());

-- -------------------------------------------------------------------------
-- The error log: each failed call records the client it was made for, when
-- there was one (a bad token or a public route has none).
-- -------------------------------------------------------------------------
alter table public.request_error_logs
    add column tenant_id uuid references public.tenants (id) on delete set null;
update public.request_error_logs set tenant_id = public.first_client_id() where user_id is not null;
create index idx_request_error_logs_tenant on public.request_error_logs (tenant_id);
create policy p_request_error_logs_tenant on public.request_error_logs as restrictive for all to authenticated
    using (public.current_tenant() is null or tenant_id = public.current_tenant());

-- -------------------------------------------------------------------------
-- Views: they expose tenant_id so a query can be limited to one client
-- -------------------------------------------------------------------------
create or replace view public.v_current_consents with (security_invoker = true) as
 SELECT DISTINCT ON (user_id, purpose) user_id,
    purpose,
    action,
    consent_notice_id,
    notice_version_snapshot,
    language,
    created_at AS decided_at,
    tenant_id
   FROM consent_records
  ORDER BY user_id, purpose, created_at DESC;

create or replace view public.v_invoice_balances with (security_invoker = true) as
 SELECT i.id AS invoice_id,
    i.user_id,
    i.subscription_id,
    i.status,
    i.total_amount,
    COALESCE(sum(a.amount), 0::numeric) AS allocated_amount,
    i.total_amount - COALESCE(sum(a.amount), 0::numeric) AS balance_amount,
    COALESCE(sum(a.amount), 0::numeric) >= i.total_amount AS is_paid,
    i.status = 'issued'::invoice_status AND i.due_on IS NOT NULL AND i.due_on < business_today() AND COALESCE(sum(a.amount), 0::numeric) < i.total_amount AS is_overdue,
    i.tenant_id
   FROM invoices i
     LEFT JOIN payment_allocations a ON a.invoice_id = i.id
  GROUP BY i.id;

create or replace view public.v_rental_current_vehicle with (security_invoker = true) as
 SELECT a.rental_id,
    r.user_id,
    r.subscription_id,
    a.vehicle_id,
    a.assigned_at,
    a.reason,
    a.assigned_hub_id,
    r.tenant_id
   FROM rental_vehicle_assignments a
     JOIN rentals r ON r.id = a.rental_id
  WHERE a.released_at IS NULL AND r.status = 'active'::rental_status;

create or replace view public.v_subscription_current_period with (security_invoker = true) as
 SELECT s.id AS subscription_id,
    s.user_id,
    p.id AS subscription_period_id,
    p.sequence_number,
    p.starts_on,
    p.ends_on,
    p.due_on,
    s.started_on + s.duration_days_snapshot + COALESCE(( SELECT sum(sp.days_paused)::integer AS sum
           FROM subscription_pauses sp
          WHERE sp.subscription_id = s.id), 0) AS scheduled_ends_on,
    s.tenant_id
   FROM subscriptions s
     LEFT JOIN subscription_periods p ON p.subscription_id = s.id AND p.status = 'current'::period_status;

create or replace view public.v_vehicle_availability with (security_invoker = true) as
 SELECT vehicle_model_id,
    hub_id,
    status,
    count(*) AS vehicle_count,
    tenant_id
   FROM vehicles v
  GROUP BY vehicle_model_id, hub_id, status, tenant_id;

create or replace view public.v_razorpay_unsettled with (security_invoker = true) as
 SELECT 'E2'::text AS exception_code,
    t.id AS payment_transaction_id,
    NULL::uuid AS refund_id,
    t.gateway_payment_id AS external_id,
    t.amount,
    t.captured_at AS occurred_at,
    o.user_id,
    o.tenant_id
   FROM payment_transactions t
     JOIN payment_orders o ON o.id = t.payment_order_id
  WHERE t.status = 'succeeded'::payment_status AND t.gateway_payment_id ~~ 'pay\_%'::text AND t.captured_at < (now() - '3 days'::interval) AND t.captured_at >= (( SELECT COALESCE(min(es.statement_date), CURRENT_DATE)::timestamp with time zone AS "coalesce"
           FROM external_statements es
          WHERE es.source = 'razorpay'::text AND es.tenant_id = o.tenant_id)) AND NOT (EXISTS ( SELECT 1
           FROM external_statement_lines l
          WHERE l.source = 'razorpay'::text AND l.kind = 'payment'::text AND l.external_id = t.gateway_payment_id))
UNION ALL
 SELECT 'E3'::text AS exception_code,
    NULL::uuid AS payment_transaction_id,
    r.id AS refund_id,
    r.gateway_refund_id AS external_id,
    - r.amount AS amount,
    r.completed_at AS occurred_at,
    r.user_id,
    r.tenant_id
   FROM refunds r
  WHERE r.status = 'succeeded'::refund_status AND r.paid_by = 'gateway'::text AND r.gateway_refund_id ~~ 'rfnd\_%'::text AND r.completed_at < (now() - '3 days'::interval) AND r.completed_at >= (( SELECT COALESCE(min(es.statement_date), CURRENT_DATE)::timestamp with time zone AS "coalesce"
           FROM external_statements es
          WHERE es.source = 'razorpay'::text AND es.tenant_id = r.tenant_id)) AND NOT (EXISTS ( SELECT 1
           FROM external_statement_lines l
          WHERE l.source = 'razorpay'::text AND l.kind = 'refund'::text AND l.external_id = r.gateway_refund_id));

-- Each client's books start at its own GST registration.
create or replace view public.v_ledger_postings with (security_invoker = true) as
 WITH reg AS (
         SELECT gst_settings.tenant_id,
            min(gst_settings.effective_from) AS since
           FROM gst_settings
          GROUP BY gst_settings.tenant_id
        ), alloc AS (
         SELECT a.id AS alloc_id,
            a.invoice_id,
            a.amount,
            (a.allocated_at AT TIME ZONE 'Asia/Kolkata'::text)::date AS at_date,
            receipt_ledger(t.gateway_payment_id, t.method::text) AS ledger
           FROM payment_allocations a
             JOIN payment_transactions t ON t.id = a.payment_transaction_id
        ), ti AS (
         SELECT d.id,
            d.doc_type,
            d.source,
            d.series_code,
            d.doc_number,
            d.supply_date,
            d.issued_on,
            d.user_id,
            d.invoice_id,
            d.rental_id,
            d.refund_id,
            d.original_document_id,
            d.gst_settings_id,
            d.recipient_name,
            d.place_of_supply,
            d.sac_code,
            d.gst_rate,
            d.taxable_amount,
            d.cgst_amount,
            d.sgst_amount,
            d.igst_amount,
            d.total_amount,
            d.lines,
            d.status,
            d.cancelled_at,
            d.cancel_reason,
            d.created_at,
            d.return_period,
            d.tenant_id
           FROM tax_documents d
          WHERE d.doc_type = 'tax_invoice'::tax_document_type AND d.status = 'issued'::tax_document_status
        ), deposit_lines AS (
         SELECT invoice_items.invoice_id,
            sum(invoice_items.amount) AS amount
           FROM invoice_items
          WHERE invoice_items.item_type = 'deposit'::invoice_item_type
          GROUP BY invoice_items.invoice_id
        )
 SELECT d.supply_date AS posting_date,
    'TI:'::text || d.id AS voucher_key,
    'Sales'::text AS voucher_type,
    'tax_document'::text AS source_type,
    d.id AS source_id,
    x.ledger,
    x.amount AS debit,
    0::numeric AS credit,
    'Tax invoice '::text || d.doc_number AS narration,
    d.recipient_name AS party,
    d.tenant_id
   FROM ti d
     JOIN alloc x ON x.invoice_id = d.invoice_id
  WHERE d.source = 'invoice_paid'::tax_document_source
UNION ALL
 SELECT d.supply_date AS posting_date,
    'TI:'::text || d.id AS voucher_key,
    'Sales'::text AS voucher_type,
    'tax_document'::text AS source_type,
    d.id AS source_id,
    l.ledger,
    0 AS debit,
    l.amount AS credit,
    'Tax invoice '::text || d.doc_number AS narration,
    d.recipient_name AS party,
    d.tenant_id
   FROM ti d
     CROSS JOIN LATERAL ( VALUES ('Rental Income'::text,d.taxable_amount), ('Output CGST'::text,d.cgst_amount), ('Output SGST'::text,d.sgst_amount), ('Rider Security Deposits'::text,COALESCE(( SELECT dl.amount
                   FROM deposit_lines dl
                  WHERE dl.invoice_id = d.invoice_id), 0::numeric))) l(ledger, amount)
  WHERE d.source = 'invoice_paid'::tax_document_source AND l.amount <> 0::numeric
UNION ALL
 SELECT d.supply_date AS posting_date,
    'TI:'::text || d.id AS voucher_key,
    'Sales'::text AS voucher_type,
    'tax_document'::text AS source_type,
    d.id AS source_id,
    l.ledger,
    l.dr AS debit,
    l.cr AS credit,
    ('Tax invoice '::text || d.doc_number) || ' (unpaid 30 days)'::text AS narration,
    d.recipient_name AS party,
    d.tenant_id
   FROM ti d
     LEFT JOIN deposit_lines dl ON dl.invoice_id = d.invoice_id
     CROSS JOIN LATERAL ( VALUES ('Rider Receivables'::text,d.total_amount + COALESCE(dl.amount, 0::numeric),0::numeric), ('Rental Income'::text,0::numeric,d.taxable_amount), ('Output CGST'::text,0::numeric,d.cgst_amount), ('Output SGST'::text,0::numeric,d.sgst_amount), ('Rider Security Deposits'::text,0::numeric,COALESCE(dl.amount, 0::numeric))) l(ledger, dr, cr)
  WHERE d.source = 'invoice_unpaid_30d'::tax_document_source AND (l.dr <> 0::numeric OR l.cr <> 0::numeric)
UNION ALL
 SELECT x.at_date AS posting_date,
    'RC:'::text || x.alloc_id AS voucher_key,
    'Receipt'::text AS voucher_type,
    'payment_allocation'::text AS source_type,
    x.alloc_id AS source_id,
    l.ledger,
    l.dr AS debit,
    l.cr AS credit,
    'Payment against '::text || d.doc_number AS narration,
    d.recipient_name AS party,
    d.tenant_id
   FROM ti d
     JOIN alloc x ON x.invoice_id = d.invoice_id
     CROSS JOIN LATERAL ( VALUES (x.ledger,x.amount,0::numeric), ('Rider Receivables'::text,0::numeric,x.amount)) l(ledger, dr, cr)
  WHERE d.source = 'invoice_unpaid_30d'::tax_document_source
UNION ALL
 SELECT d.supply_date AS posting_date,
    'TI:'::text || d.id AS voucher_key,
    'Journal'::text AS voucher_type,
    'tax_document'::text AS source_type,
    d.id AS source_id,
    l.ledger,
    l.dr AS debit,
    l.cr AS credit,
    'Deposit kept, tax invoice '::text || d.doc_number AS narration,
    d.recipient_name AS party,
    d.tenant_id
   FROM tax_documents d
     CROSS JOIN LATERAL ( VALUES ('Rider Security Deposits'::text,d.total_amount,0::numeric), ('Deposit Retained Income'::text,0::numeric,d.taxable_amount), ('Output CGST'::text,0::numeric,d.cgst_amount), ('Output SGST'::text,0::numeric,d.sgst_amount)) l(ledger, dr, cr)
  WHERE d.source = 'deposit_retained'::tax_document_source AND d.status = 'issued'::tax_document_status AND (l.dr <> 0::numeric OR l.cr <> 0::numeric)
UNION ALL
 SELECT (r.completed_at AT TIME ZONE 'Asia/Kolkata'::text)::date AS posting_date,
    'RF:'::text || r.id AS voucher_key,
    'Payment'::text AS voucher_type,
    'refund'::text AS source_type,
    r.id AS source_id,
    l.ledger,
    l.dr AS debit,
    l.cr AS credit,
    (('Refund ('::text || r.reason) || ')'::text) || COALESCE(', credit note '::text || cn.doc_number, ''::text) AS narration,
    u.full_name AS party,
    r.tenant_id
   FROM refunds r
     JOIN payment_transactions t ON t.id = r.payment_transaction_id
     JOIN users u ON u.id = r.user_id
     LEFT JOIN tax_documents cn ON cn.refund_id = r.id AND cn.doc_type = 'credit_note'::tax_document_type AND cn.status = 'issued'::tax_document_status
     CROSS JOIN LATERAL ( VALUES (
                CASE r.paid_by
                    WHEN 'bank_transfer'::text THEN 'HDFC Bank'::text
                    WHEN 'cash'::text THEN 'Cash in Hand'::text
                    ELSE 'Razorpay Clearing'::text
                END,0::numeric,r.amount), ('Rental Income'::text,COALESCE(cn.taxable_amount, 0::numeric),0::numeric), ('Output CGST'::text,COALESCE(cn.cgst_amount, 0::numeric),0::numeric), ('Output SGST'::text,COALESCE(cn.sgst_amount, 0::numeric),0::numeric), ('Rider Security Deposits'::text,r.amount - COALESCE(cn.total_amount, 0::numeric),0::numeric)) l(ledger, dr, cr)
  WHERE r.status = 'succeeded'::refund_status AND (t.captured_at AT TIME ZONE 'Asia/Kolkata'::text)::date >= (( SELECT reg.since
           FROM reg
          WHERE reg.tenant_id = r.tenant_id)) AND (l.dr <> 0::numeric OR l.cr <> 0::numeric)
UNION ALL
 SELECT s.statement_date AS posting_date,
    'ST:'::text || s.id AS voucher_key,
    'Receipt'::text AS voucher_type,
    'external_statement'::text AS source_type,
    s.id AS source_id,
    l.ledger,
    l.dr AS debit,
    l.cr AS credit,
    ('Razorpay settlement '::text || s.external_ref) || COALESCE(' UTR '::text || s.utr, ''::text) AS narration,
    'Razorpay'::text AS party,
    s.tenant_id
   FROM external_statements s
     CROSS JOIN LATERAL ( VALUES ('HDFC Bank'::text,s.net_amount,0::numeric), ('Payment Gateway Fees'::text,s.fee_amount - s.tax_amount,0::numeric), ('Input GST on Gateway Fees'::text,s.tax_amount,0::numeric), ('Razorpay Clearing'::text,0::numeric,s.net_amount + s.fee_amount)) l(ledger, dr, cr)
  WHERE s.source = 'razorpay'::text AND s.statement_date >= (( SELECT reg.since
           FROM reg
          WHERE reg.tenant_id = s.tenant_id)) AND (l.dr <> 0::numeric OR l.cr <> 0::numeric)
UNION ALL
 SELECT COALESCE(l.value_date, (l.occurred_at AT TIME ZONE 'Asia/Kolkata'::text)::date) AS posting_date,
    'BK:'::text || l.id AS voucher_key,
        CASE
            WHEN l.amount > 0::numeric THEN 'Receipt'::text
            ELSE 'Payment'::text
        END AS voucher_type,
    'external_statement_line'::text AS source_type,
    l.id AS source_id,
    p.ledger,
    p.dr AS debit,
    p.cr AS credit,
    l.description AS narration,
    l.counterparty_key AS party,
    l.tenant_id
   FROM external_statement_lines l
     LEFT JOIN purchase_bills pb ON pb.id = l.purchase_bill_id
     LEFT JOIN vendors v ON v.id = pb.vendor_id
     CROSS JOIN LATERAL ( VALUES ('HDFC Bank'::text,GREATEST(l.amount, 0::numeric),GREATEST(- l.amount, 0::numeric)), (
                CASE
                    WHEN pb.source = 'manual'::text THEN 'Creditor: '::text || v.name
                    WHEN l.category IS NULL THEN 'Suspense'::text
                    WHEN l.category = 'rider_payment_direct'::text OR l.category = 'rider_refund'::text THEN 'Suspense'::text
                    ELSE ledger_for_category(l.category)
                END,GREATEST(- l.amount, 0::numeric),GREATEST(l.amount, 0::numeric))) p(ledger, dr, cr)
  WHERE l.source = 'hdfc'::text AND COALESCE(l.value_date, (l.occurred_at AT TIME ZONE 'Asia/Kolkata'::text)::date) IS NOT NULL AND COALESCE(l.category, ''::text) <> 'razorpay_settlement'::text AND NOT (l.category = 'rider_payment_direct'::text AND l.payment_transaction_id IS NOT NULL) AND NOT (l.category = 'rider_refund'::text AND l.refund_id IS NOT NULL) AND (p.dr <> 0::numeric OR p.cr <> 0::numeric)
UNION ALL
 SELECT b.bill_date AS posting_date,
    'PB:'::text || b.id AS voucher_key,
    'Purchase'::text AS voucher_type,
    'purchase_bill'::text AS source_type,
    b.id AS source_id,
    p.ledger,
    p.dr AS debit,
    p.cr AS credit,
    'Bill '::text || b.bill_number AS narration,
    v.name AS party,
    b.tenant_id
   FROM purchase_bills b
     JOIN vendors v ON v.id = b.vendor_id
     CROSS JOIN LATERAL ( SELECT ledger_for_category(pl.category) AS ledger,
            pl.taxable_amount +
                CASE
                    WHEN pl.itc_status = 'eligible'::text THEN 0::numeric
                    ELSE pl.cgst_amount + pl.sgst_amount + pl.igst_amount
                END AS dr,
            0::numeric AS cr
           FROM purchase_bill_lines pl
          WHERE pl.bill_id = b.id
        UNION ALL
         SELECT 'Input CGST'::text,
            sum(pl.cgst_amount) AS sum,
            0
           FROM purchase_bill_lines pl
          WHERE pl.bill_id = b.id AND pl.itc_status = 'eligible'::text
        UNION ALL
         SELECT 'Input SGST'::text,
            sum(pl.sgst_amount) AS sum,
            0
           FROM purchase_bill_lines pl
          WHERE pl.bill_id = b.id AND pl.itc_status = 'eligible'::text
        UNION ALL
         SELECT 'Input IGST'::text,
            sum(pl.igst_amount) AS sum,
            0
           FROM purchase_bill_lines pl
          WHERE pl.bill_id = b.id AND pl.itc_status = 'eligible'::text
        UNION ALL
         SELECT 'Creditor: '::text || v.name,
            0,
            b.total_amount
        UNION ALL
         SELECT 'Input IGST'::text,
            sum(round(pl.taxable_amount * pl.gst_rate / 100::numeric, 2)) AS sum,
            0
           FROM purchase_bill_lines pl
          WHERE pl.bill_id = b.id AND b.is_reverse_charge AND pl.itc_status = 'eligible'::text
        UNION ALL
         SELECT 'Reverse Charge IGST Payable'::text,
            0,
            sum(round(pl.taxable_amount * pl.gst_rate / 100::numeric, 2)) AS sum
           FROM purchase_bill_lines pl
          WHERE pl.bill_id = b.id AND b.is_reverse_charge AND pl.itc_status = 'eligible'::text) p(ledger, dr, cr)
  WHERE b.status = 'confirmed'::text AND b.source = 'manual'::text AND (COALESCE(p.dr, 0::numeric) <> 0::numeric OR COALESCE(p.cr, 0::numeric) <> 0::numeric)
UNION ALL
 SELECT COALESCE(b.paid_on, b.bill_date) AS posting_date,
    'PP:'::text || b.id AS voucher_key,
    'Payment'::text AS voucher_type,
    'purchase_bill'::text AS source_type,
    b.id AS source_id,
    p.ledger,
    p.dr AS debit,
    p.cr AS credit,
    ('Bill '::text || b.bill_number) ||
        CASE
            WHEN b.paid_via = 'cash'::text THEN ' paid in cash'::text
            ELSE ' paid by '::text || b.paid_by
        END AS narration,
    v.name AS party,
    b.tenant_id
   FROM purchase_bills b
     JOIN vendors v ON v.id = b.vendor_id
     CROSS JOIN LATERAL ( VALUES ('Creditor: '::text || v.name,b.total_amount,0::numeric), (
                CASE
                    WHEN b.paid_via = 'cash'::text THEN 'Cash in Hand'::text
                    ELSE 'Partner: '::text || b.paid_by
                END,0::numeric,b.total_amount)) p(ledger, dr, cr)
  WHERE b.status = 'confirmed'::text AND b.source = 'manual'::text AND (b.paid_via = ANY (ARRAY['cash'::text, 'partner'::text])) AND b.total_amount <> 0::numeric;

create or replace view public.v_ledger_unbalanced with (security_invoker = true) as
 SELECT voucher_key,
    min(posting_date) AS posting_date,
    sum(COALESCE(debit, 0::numeric)) AS debits,
    sum(COALESCE(credit, 0::numeric)) AS credits,
    tenant_id
   FROM v_ledger_postings
  GROUP BY voucher_key, tenant_id
 HAVING abs(sum(COALESCE(debit, 0::numeric)) - sum(COALESCE(credit, 0::numeric))) > 0.009;

-- -------------------------------------------------------------------------
-- Functions that read one client's settings now read the right client's
-- -------------------------------------------------------------------------

-- Swaps a piece of a function's text for another, and fails if the piece is not
-- there, so a function that changed since this was written is noticed.
create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text)
returns void
language plpgsql
as $$
declare
    v_def text := pg_get_functiondef(p_sig::regprocedure);
    v_new text := replace(v_def, p_old, p_new);
begin
    if v_new = v_def then
        raise exception 'patch_function: "%" is not in %', p_old, p_sig;
    end if;
    execute v_new;
end $$;

-- Pricing rules: only the plan's own client's rules apply to it.
select pg_temp.patch_function(
    'public.quote_period_adjustments(uuid, uuid, date, date, integer, numeric)',
    'where r.is_active',
    'where r.tenant_id = (select p.tenant_id from public.plans p where p.id = p_plan_id)
       and r.is_active');

select pg_temp.patch_function(
    'public.apply_period_adjustments(uuid)',
    'from public.pricing_rules r where r.code = q.code',
    'from public.pricing_rules r where r.code = q.code and r.tenant_id = v_sub.tenant_id');

-- The billing-cycle rules of the subscription's own client.
select pg_temp.patch_function(
    'public.change_billing_cycle(uuid, date, time without time zone, text, uuid, boolean, boolean, text)',
    'from public.billing_cycle_settings;',
    'from public.billing_cycle_settings
     where tenant_id = (select s.tenant_id from public.subscriptions s where s.id = p_subscription_id);');

-- GST: the profile in force for a client, not the first one anywhere.
create or replace function public.gst_settings_on(p_date date, p_tenant uuid)
returns public.gst_settings language sql stable set search_path = ''
as $$
    select * from public.gst_settings
     where tenant_id = p_tenant and effective_from <= p_date
     order by effective_from desc
     limit 1
$$;

select pg_temp.patch_function(
    'public.issue_tax_document(public.tax_document_type, public.tax_document_source, date, date, uuid, jsonb, uuid, uuid, uuid, uuid)',
    'public.gst_settings_on(p_supply_date)',
    'public.gst_settings_on(p_supply_date, public.client_of_user(p_user_id))');

drop function public.gst_settings_on(date);

-- What is owed but missing, per client, each from its own registration date.
drop function public.pending_tax_documents();
create or replace function public.pending_tax_documents(p_tenant uuid default null)
returns table (kind text, ref uuid, supply date, sort_at timestamptz)
language sql stable set search_path = ''
as $$
    with reg as (select tenant_id, min(effective_from) as v_from from public.gst_settings group by tenant_id),
    taxable_bills as (
        select it.invoice_id
          from public.invoice_items it
         where it.item_type <> 'deposit'
         group by it.invoice_id
        having sum(it.amount) > 0
    ),
    paid as (
        select b.invoice_id, b.tenant_id,
               max(coalesce(t.captured_at, t.created_at)) as at
          from public.v_invoice_balances b
          join taxable_bills tb on tb.invoice_id = b.invoice_id
          join public.payment_allocations a on a.invoice_id = b.invoice_id
          join public.payment_transactions t on t.id = a.payment_transaction_id
         where b.balance_amount <= 0 and b.total_amount > 0 and b.status <> 'void'
           and not exists (select 1 from public.tax_documents d
                            where d.invoice_id = b.invoice_id and d.doc_type = 'tax_invoice')
         group by b.invoice_id, b.tenant_id
    ),
    unpaid as (
        select b.invoice_id, b.tenant_id, p.ends_on
          from public.v_invoice_balances b
          join taxable_bills tb on tb.invoice_id = b.invoice_id
          join public.invoices i on i.id = b.invoice_id
          join public.subscription_periods p on p.id = i.subscription_period_id
         where i.purpose = 'subscription_period' and i.status = 'issued'
           and b.balance_amount > 0
           and p.ends_on + 30 <= public.business_today()
           and not exists (select 1 from public.tax_documents d
                            where d.invoice_id = b.invoice_id and d.doc_type = 'tax_invoice')
    ),
    kept as (
        select s.rental_id, s.tenant_id, s.settled_at as at
          from public.rental_settlements s
          join public.rentals r on r.id = s.rental_id
          join public.deposits dep on dep.subscription_id = r.subscription_id
         where dep.amount - greatest(s.net_amount, 0) > 0
           and not exists (select 1 from public.tax_documents d
                            where d.rental_id = s.rental_id and d.source = 'deposit_retained')
    ),
    refunded as (
        select r.id as refund_id, r.tenant_id, coalesce(r.completed_at, r.updated_at, r.created_at) as at
          from public.refunds r
          join lateral (
                select d.id, d.invoice_id, d.total_amount
                  from public.payment_allocations a
                  join public.tax_documents d on d.invoice_id = a.invoice_id
                                             and d.doc_type = 'tax_invoice' and d.status = 'issued'
                 where a.payment_transaction_id = r.payment_transaction_id
                 order by a.amount desc, d.issued_on desc
                 limit 1
          ) o on true
         where r.status = 'succeeded' and r.reason in ('booking_cancellation', 'goodwill')
           and not exists (select 1 from public.tax_documents d
                            where d.refund_id = r.id and d.doc_type = 'credit_note')
           and r.amount - least(r.amount, (select coalesce(sum(amount), 0) from public.invoice_items
                                            where invoice_id = o.invoice_id and item_type = 'deposit')) > 0
           and o.total_amount - (select coalesce(sum(total_amount), 0) from public.tax_documents c
                                  where c.original_document_id = o.id and c.doc_type = 'credit_note'
                                    and c.status = 'issued') > 0
    )
    select x.kind, x.ref, x.supply, x.sort_at
      from (
        select 'paid' as kind, invoice_id as ref, tenant_id, (at at time zone 'Asia/Kolkata')::date as supply, at as sort_at from paid
        union all
        select 'unpaid', invoice_id, tenant_id, ends_on, ends_on::timestamptz from unpaid
        union all
        select 'kept', rental_id, tenant_id, (at at time zone 'Asia/Kolkata')::date, at from kept
        union all
        select 'refund', refund_id, tenant_id, (at at time zone 'Asia/Kolkata')::date, at from refunded
      ) x
      join reg on reg.tenant_id = x.tenant_id
     where reg.v_from is not null and x.supply >= reg.v_from
       and (p_tenant is null or x.tenant_id = p_tenant)
     order by x.sort_at
$$;

select pg_temp.patch_function(
    'public.issue_pending_tax_documents(boolean)',
    'issue_pending_tax_documents(p_backfill boolean DEFAULT false)',
    'issue_pending_tax_documents(p_backfill boolean DEFAULT false, p_tenant uuid DEFAULT NULL::uuid)');
drop function public.issue_pending_tax_documents(boolean);
select pg_temp.patch_function(
    'public.issue_pending_tax_documents(boolean, uuid)',
    'public.pending_tax_documents()',
    'public.pending_tax_documents(p_tenant)');

do $$
declare fn text;
begin
    foreach fn in array array[
        'gst_settings_on(date, uuid)', 'pending_tax_documents(uuid)', 'issue_pending_tax_documents(boolean, uuid)'
    ] loop
        execute format('revoke all on function public.%s from public, anon, authenticated', fn);
        execute format('grant execute on function public.%s to service_role', fn);
    end loop;
end $$;

-- -------------------------------------------------------------------------
-- A person's own rows follow them into their client
--
-- A rider's login (and its profile) exists before a client adds their number,
-- and a staff member's profile is made before their membership. Those first
-- rows were stamped with the fallback; once the person is a member of a client
-- they move to it. Only the tables that can hold a row before then.
-- -------------------------------------------------------------------------
create or replace function public.restamp_person_tenant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare t text;
begin
    if new.status = 'active' and new.role in ('rider', 'client_admin', 'client_staff') then
        update public.users set tenant_id = new.tenant_id
         where id = new.user_id and tenant_id is distinct from new.tenant_id;
        foreach t in array array[
            'rider_profiles', 'staff_profiles', 'user_addresses', 'user_comments', 'user_devices',
            'user_related_persons', 'user_permission_overrides', 'web_push_subscriptions',
            'notification_subscribers', 'kyc_documents'
        ]
        loop
            execute format('update public.%I set tenant_id = $1 where user_id = $2 and tenant_id is distinct from $1', t)
               using new.tenant_id, new.user_id;
        end loop;
    end if;
    return null;
end $$;

revoke all on function public.restamp_person_tenant() from public, anon, authenticated;

create trigger trg_tenant_memberships_restamp_person
    after insert or update of role, status on public.tenant_memberships
    for each row execute function public.restamp_person_tenant();

-- The role is set first, so the staff record that follows is stamped with the
-- administrator's own client.
create or replace function public.grant_client_admin_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    if new.role = 'client_admin' and new.status = 'active' then
        update public.users set role = 'admin'
         where id = new.user_id and role <> 'admin';

        -- Someone who is already staff keeps their record as it is.
        insert into public.staff_profiles (user_id, staff_code, must_change_password)
        values (new.user_id, 'ADM-' || upper(substr(replace(new.user_id::text, '-', ''), 1, 8)), true)
        on conflict (user_id) do nothing;
    end if;
    return null;
end $$;

revoke all on function public.grant_client_admin_access() from public, anon, authenticated;

-- Staff added by a client's administrator belong to that client. Until now they
-- had no membership and so fell back to the first client.
create or replace function public.add_client_staff(p_actor uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_client uuid := public.client_of_staff(p_actor);
begin
    if v_client is null then
        return;
    end if;
    insert into public.tenant_memberships (tenant_id, user_id, role, status, invited_email)
    values (v_client, p_user, 'client_staff', 'active',
            (select email from auth.users where id = p_user))
    on conflict (tenant_id, user_id) do nothing;
end $$;

revoke all on function public.add_client_staff(uuid, uuid) from public, anon, authenticated;
grant execute on function public.add_client_staff(uuid, uuid) to service_role;

-- People who are already members of a client take their rows with them.
update public.tenant_memberships set status = status where status = 'active';
