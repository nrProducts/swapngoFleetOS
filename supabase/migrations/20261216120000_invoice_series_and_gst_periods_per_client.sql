-- Invoice numbering and GST filing belong to one client each.
--
-- Until now there was one numbering series and one filing calendar for the whole
-- database, so a second client's invoices would have been numbered in the first
-- client's run, and one client filing GSTR-3B would have locked every client's
-- month. Now:
--
--   invoice_series   each client has its own series (bills, tax invoices, credit
--                    notes). The series code stays globally unique, because
--                    invoices and tax documents point at it; every client but
--                    the first gets a short suffix from its id
--                    (SNG-FY2627, SNG-FY2627-1A2B3C), and its numbers carry
--                    the same suffix (SNG/2627/1A2B3C/000001). Numbers stay
--                    gap-free inside a client.
--   finance_periods  one row per client per GST month: filing status, ARN,
--                    snapshot. A month is locked for the client that filed it.
--
-- A series is made for a client when the client is created (a trigger on
-- tenants), and tax-document series are made the first time they are needed.

-- -------------------------------------------------------------------------
-- invoice_series
-- -------------------------------------------------------------------------
do $$
declare v_first uuid := public.first_client_id();
begin
    execute format(
        'alter table public.invoice_series add column tenant_id uuid references public.tenants (id) on delete restrict default %L',
        v_first);
    alter table public.invoice_series alter column tenant_id drop default;
    if v_first is not null then
        alter table public.invoice_series alter column tenant_id set not null;
    end if;
end $$;

create index idx_invoice_series_tenant on public.invoice_series (tenant_id, document_type, is_active);

alter table public.invoice_series enable row level security;
create policy p_invoice_series_tenant on public.invoice_series as restrictive for all to authenticated
    using (public.current_tenant() is null or tenant_id = public.current_tenant());

-- A series row names its client explicitly (there is no owner to work it out
-- from); the trigger only falls back to the first client, like the settings
-- tables, and refuses to leave it empty once there are clients.
create trigger trg_invoice_series_stamp_tenant
    before insert on public.invoice_series
    for each row execute function public.stamp_tenant('');

-- The suffix that keeps one client's series apart from another's. The first
-- client keeps the codes it already has.
create or replace function public.client_series_tag(p_tenant uuid)
returns text language sql stable security definer set search_path = ''
as $$
    select case when p_tenant is not distinct from public.first_client_id() then ''
                else upper(left(replace(p_tenant::text, '-', ''), 6)) end
$$;

-- The first financial year's start year for a date (April to March).
create or replace function public.financial_year_start(p_on date)
returns int language sql immutable set search_path = ''
as $$
    select case when extract(month from p_on) >= 4 then extract(year from p_on)::int
                else extract(year from p_on)::int - 1 end
$$;

-- Makes the payment-request ("bill") series for the current financial year, if
-- the client has no active one.
create or replace function public.ensure_client_bill_series(p_tenant uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
    v_start int := public.financial_year_start(public.business_today());
    v_yy    text := lpad((v_start % 100)::text, 2, '0') || lpad(((v_start + 1) % 100)::text, 2, '0');
    v_tag   text := public.client_series_tag(p_tenant);
    v_code  text;
begin
    -- A project that had series before it had any client: the first client takes
    -- them over, so their numbering carries on without a break.
    if p_tenant is not distinct from public.first_client_id() then
        update public.invoice_series set tenant_id = p_tenant where tenant_id is null;
    end if;

    select code into v_code from public.invoice_series
     where tenant_id = p_tenant and is_active and document_type = 'bill'
     order by created_at limit 1;
    if v_code is not null then return v_code; end if;

    v_code := 'SNG-FY' || v_yy || case when v_tag = '' then '' else '-' || v_tag end;
    insert into public.invoice_series (code, financial_year, prefix, document_type, tenant_id)
    values (v_code, v_start || '-' || lpad(((v_start + 1) % 100)::text, 2, '0'),
            'SNG/' || v_yy || '/' || case when v_tag = '' then '' else v_tag || '/' end, 'bill', p_tenant)
    on conflict (code) do nothing;
    return v_code;
end $$;

revoke all on function public.client_series_tag(uuid) from public, anon, authenticated;
revoke all on function public.financial_year_start(date) from public, anon, authenticated;
revoke all on function public.ensure_client_bill_series(uuid) from public, anon, authenticated;
grant execute on function public.client_series_tag(uuid), public.financial_year_start(date),
    public.ensure_client_bill_series(uuid) to service_role;

create or replace function public.trg_tenants_bill_series()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
    perform public.ensure_client_bill_series(new.id);
    return new;
end $$;
revoke all on function public.trg_tenants_bill_series() from public, anon, authenticated;

create trigger trg_tenants_bill_series
    after insert on public.tenants
    for each row execute function public.trg_tenants_bill_series();

-- Clients that exist already get a series (the first keeps its own).
do $$
declare t record;
begin
    for t in select id from public.tenants loop
        perform public.ensure_client_bill_series(t.id);
    end loop;
end $$;

-- ---- numbering: bills ----------------------------------------------------
-- trg_allocate_invoice_number matches the series by its (unique) code, so it
-- needs no change. What it must not allow is a bill numbered from another
-- client's series.
create or replace function public.assert_series_tenant()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
    v_series_tenant uuid;
begin
    select s.tenant_id into v_series_tenant
      from public.invoice_series s where s.code = to_jsonb(new) ->> tg_argv[0];
    if v_series_tenant is distinct from new.tenant_id then
        raise exception 'That numbering series belongs to another client.' using errcode = 'check_violation';
    end if;
    return new;
end $$;
revoke all on function public.assert_series_tenant() from public, anon, authenticated;

create trigger trg_invoices_series_tenant
    after insert on public.invoices
    for each row execute function public.assert_series_tenant('invoice_series_code');
create trigger trg_tax_documents_series_tenant
    after insert on public.tax_documents
    for each row execute function public.assert_series_tenant('series_code');

-- ---- numbering: tax documents --------------------------------------------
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

-- generate_period_invoice: the subscription's own client's series.
select pg_temp.patch_function(
    'public.generate_period_invoice(uuid)',
    'where is_active and document_type = ''bill''',
    'where is_active and document_type = ''bill'' and tenant_id = v_sub.tenant_id');

-- change_billing_cycle: the same.
select pg_temp.patch_function(
    'public.change_billing_cycle(uuid, date, time without time zone, text, uuid, boolean, boolean, text)',
    'where is_active and document_type = ''bill''',
    'where is_active and document_type = ''bill''
           and tenant_id = (select s.tenant_id from public.subscriptions s where s.id = p_subscription_id)');

-- Tax invoices and credit notes: one gap-free run per client per financial year.
drop function public.next_tax_document_number(public.tax_document_type, date);
create or replace function public.next_tax_document_number(
    p_doc_type public.tax_document_type, p_on date, p_tenant uuid,
    out o_series_code text, out o_doc_number text
)
language plpgsql set search_path = ''
as $$
declare
    v_start int := public.financial_year_start(p_on);
    v_yy    text := lpad((v_start % 100)::text, 2, '0') || lpad(((v_start + 1) % 100)::text, 2, '0');
    v_tag   text := case p_doc_type when 'tax_invoice' then 'SNGT' else 'SNGC' end;
    v_cli   text := public.client_series_tag(p_tenant);
    v_next  int;
    v_prefix text;
begin
    if p_tenant is null then
        raise exception 'A tax document needs a client.' using errcode = 'check_violation';
    end if;
    o_series_code := v_tag || '-FY' || v_yy || case when v_cli = '' then '' else '-' || v_cli end;
    insert into public.invoice_series (code, financial_year, prefix, document_type, tenant_id)
    values (o_series_code, v_start || '-' || lpad(((v_start + 1) % 100)::text, 2, '0'),
            v_tag || '/' || v_yy || '/' || case when v_cli = '' then '' else v_cli || '/' end,
            p_doc_type::text, p_tenant)
    on conflict (code) do nothing;

    update public.invoice_series
       set last_number = last_number + 1, updated_at = now()
     where code = o_series_code and tenant_id = p_tenant
    returning last_number, prefix into v_next, v_prefix;

    o_doc_number := v_prefix || lpad(v_next::text, 6, '0');
end $$;

revoke all on function public.next_tax_document_number(public.tax_document_type, date, uuid) from public, anon, authenticated;
grant execute on function public.next_tax_document_number(public.tax_document_type, date, uuid) to service_role;

select pg_temp.patch_function(
    'public.issue_tax_document(public.tax_document_type, public.tax_document_source, date, date, uuid, jsonb, uuid, uuid, uuid, uuid)',
    'public.next_tax_document_number(p_doc_type, p_issued_on)',
    'public.next_tax_document_number(p_doc_type, p_issued_on, public.client_of_user(p_user_id))');

-- -------------------------------------------------------------------------
-- finance_periods: one row per client per month
-- -------------------------------------------------------------------------
do $$
declare v_first uuid := public.first_client_id();
begin
    execute format(
        'alter table public.finance_periods add column tenant_id uuid references public.tenants (id) on delete restrict default %L',
        v_first);
    alter table public.finance_periods alter column tenant_id drop default;
    alter table public.finance_periods alter column tenant_id set not null;
end $$;

alter table public.finance_periods drop constraint finance_periods_pkey;
alter table public.finance_periods add primary key (tenant_id, period);

create trigger trg_finance_periods_stamp_tenant
    before insert on public.finance_periods
    for each row execute function public.stamp_tenant('');

create policy p_finance_periods_tenant on public.finance_periods as restrictive for all to authenticated
    using (public.current_tenant() is null or tenant_id = public.current_tenant());

-- The first month at or after p_month whose GSTR-1 this client has not filed.
create or replace function public.open_return_period(p_month date, p_tenant uuid)
returns date language plpgsql stable set search_path = ''
as $$
declare v date := date_trunc('month', p_month)::date;
begin
    while exists (select 1 from public.finance_periods
                   where tenant_id = p_tenant and period = v and gstr1_status = 'filed') loop
        v := (v + interval '1 month')::date;
    end loop;
    return v;
end $$;

-- This trigger can run before the stamp trigger (they are ordered by name), so
-- it works the client out itself when the row does not name one yet.
select pg_temp.patch_function(
    'public.trg_tax_documents_return_period()',
    'public.open_return_period(new.supply_date)',
    'public.open_return_period(new.supply_date, coalesce(new.tenant_id, public.client_of_user(new.user_id)))');
drop function public.open_return_period(date);

-- A purchase bill is locked by the month its OWN client filed.
select pg_temp.patch_function(
    'public.trg_purchase_bills_period_lock()',
    'where gstr3b_status = ''filed''',
    'where tenant_id = new.tenant_id and gstr3b_status = ''filed''');

revoke all on function public.open_return_period(date, uuid) from public, anon, authenticated;
grant execute on function public.open_return_period(date, uuid) to service_role;

-- -------------------------------------------------------------------------
-- Statement matching stays inside one client: a settlement line is matched
-- only to that client's own payments and refunds.
-- -------------------------------------------------------------------------
select pg_temp.patch_function(
    'public.match_razorpay_statement_lines()',
    'on l.kind = ''payment'' and t.gateway_payment_id = l.external_id',
    'on l.kind = ''payment'' and t.gateway_payment_id = l.external_id and t.tenant_id = l.tenant_id');
select pg_temp.patch_function(
    'public.match_razorpay_statement_lines()',
    'on l.kind = ''refund'' and r.gateway_refund_id = l.external_id',
    'on l.kind = ''refund'' and r.gateway_refund_id = l.external_id and r.tenant_id = l.tenant_id');
