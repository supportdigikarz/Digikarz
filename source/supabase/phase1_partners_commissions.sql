-- ════════════════════════════════════════════════════════════════
--  DigiKarz — Phase 1: partners (connectors / sub-DSAs), lenders,
--  payout grid, commissions and audit log.
--  Run AFTER schema.sql. Safe to run again. Only adds things.
-- ════════════════════════════════════════════════════════════════

-- ───────── Partners: connectors, sub-DSAs, referral partners ─────────
create table if not exists public.partners (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  name         text not null check (char_length(name) between 2 and 120),
  firm_name    text,
  kind         text not null default 'connector' check (kind in ('connector','sub_dsa','referral')),
  mobile       text check (mobile is null or mobile ~ '^[6-9][0-9]{9}$'),
  email        text,
  city         text,
  pan          text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  gstin        text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  bank_name    text,
  bank_account text check (bank_account is null or bank_account ~ '^[0-9]{6,20}$'),
  ifsc         text check (ifsc is null or ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  payout_pct   numeric not null default 0 check (payout_pct between 0 and 10),   -- % of the disbursed amount
  status       text not null default 'active' check (status in ('pending','active','suspended')),
  notes        text check (notes is null or char_length(notes) <= 2000)
);

-- partners can have a login: a team row with role 'partner' linked to the partner
alter table public.team add column if not exists partner_id uuid references public.partners(id) on delete set null;
alter table public.team drop constraint if exists team_role_check;
alter table public.team add constraint team_role_check check (role in ('admin','manager','agent','partner'));

-- leads remember which partner brought them
alter table public.leads add column if not exists partner_id uuid references public.partners(id) on delete set null;
create index if not exists leads_partner_idx on public.leads (partner_id);
alter table public.leads drop constraint if exists leads_source_check;
alter table public.leads add constraint leads_source_check check (source in ('apply','quick_form','card_form','contact','manual','partner'));

-- ───────── Lenders and the payout grid (what each lender pays DigiKarz) ─────────
create table if not exists public.lenders (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null unique check (char_length(name) between 2 and 80),
  kind        text not null default 'bank' check (kind in ('bank','nbfc','fintech')),
  active      boolean not null default true
);
create table if not exists public.payout_rules (
  id          uuid primary key default gen_random_uuid(),
  lender_id   uuid not null references public.lenders(id) on delete cascade,
  product     text not null check (product in ('personal','business','securities','card','other')),
  rate_pct    numeric not null default 0 check (rate_pct between 0 and 10),        -- % of disbursed amount
  flat_amount numeric not null default 0 check (flat_amount >= 0),                 -- ₹ per case (e.g. per card issued)
  updated_at  timestamptz not null default now(),
  unique (lender_id, product)
);

-- ───────── Commissions: one row per disbursed lead ─────────
create table if not exists public.commissions (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  lead_id           uuid not null unique references public.leads(id) on delete cascade,
  lender            text,
  product           text,
  disbursed_amount  numeric,
  disbursed_on      date not null default current_date,
  rate_pct          numeric not null default 0,
  flat_amount       numeric not null default 0,
  commission_amount numeric not null default 0,
  lender_status     text not null default 'expected' check (lender_status in ('expected','invoiced','received','disputed')),
  invoice_no        text,
  received_amount   numeric,
  received_on       date,
  partner_id        uuid references public.partners(id) on delete set null,
  partner_pct       numeric not null default 0,
  partner_amount    numeric not null default 0,
  partner_status    text not null default 'none' check (partner_status in ('none','pending','approved','paid','on_hold')),
  paid_on           date,
  payout_ref        text,
  manual            boolean not null default false,   -- true once someone edits the amounts by hand: no more auto-recalculation
  notes             text check (notes is null or char_length(notes) <= 2000)
);
create index if not exists commissions_partner_idx on public.commissions (partner_id);
drop trigger if exists commissions_touch on public.commissions;
create trigger commissions_touch before update on public.commissions for each row execute function public.touch_updated_at();

-- When a lead is (or stays) Disbursed, create / refresh its commission from the payout grid.
create or replace function public.sync_commission() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_rate numeric := 0; v_flat numeric := 0; v_ppct numeric := 0; v_amt numeric; v_pamt numeric;
  c public.commissions;
begin
  if new.status <> 'disbursed' then return new; end if;
  select pr.rate_pct, pr.flat_amount into v_rate, v_flat
    from public.payout_rules pr join public.lenders l on l.id = pr.lender_id
   where lower(l.name) = lower(trim(coalesce(new.lender, ''))) and pr.product = new.product and l.active
   limit 1;
  v_rate := coalesce(v_rate, 0); v_flat := coalesce(v_flat, 0);
  if new.partner_id is not null then select payout_pct into v_ppct from public.partners where id = new.partner_id; end if;
  v_ppct := coalesce(v_ppct, 0);
  v_amt  := round(coalesce(new.disbursed_amount, 0) * v_rate / 100 + v_flat, 2);
  v_pamt := round(coalesce(new.disbursed_amount, 0) * v_ppct / 100, 2);

  select * into c from public.commissions where lead_id = new.id;
  if not found then
    insert into public.commissions (lead_id, lender, product, disbursed_amount, rate_pct, flat_amount, commission_amount,
                                    partner_id, partner_pct, partner_amount, partner_status)
    values (new.id, new.lender, new.product, new.disbursed_amount, v_rate, v_flat, v_amt,
            new.partner_id, v_ppct, v_pamt, case when new.partner_id is null then 'none' else 'pending' end);
  elsif not c.manual and c.lender_status = 'expected' and c.partner_status in ('none','pending') then
    update public.commissions set lender = new.lender, product = new.product, disbursed_amount = new.disbursed_amount,
      rate_pct = v_rate, flat_amount = v_flat, commission_amount = v_amt,
      partner_id = new.partner_id, partner_pct = v_ppct, partner_amount = v_pamt,
      partner_status = case when new.partner_id is null then 'none' else 'pending' end
    where id = c.id;
  end if;
  return new;
end $$;
drop trigger if exists leads_commission on public.leads;
create trigger leads_commission after insert or update of status, lender, disbursed_amount, partner_id, product on public.leads
  for each row execute function public.sync_commission();

-- ───────── Audit log: who changed what, when ─────────
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       text not null,
  table_name  text not null,
  row_id      text,
  action      text not null check (action in ('insert','update','delete')),
  changes     jsonb
);
create index if not exists audit_at_idx on public.audit_log (at desc);
create index if not exists audit_row_idx on public.audit_log (table_name, row_id);

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_changes jsonb; v_row jsonb := to_jsonb(coalesce(new, old));
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value)) into v_changes
      from jsonb_each(to_jsonb(old)) o join jsonb_each(to_jsonb(new)) n using (key)
     where o.value is distinct from n.value and n.key not in ('updated_at');
    if v_changes is null then return new; end if;
  elsif tg_op = 'INSERT' then v_changes := to_jsonb(new);
  else v_changes := to_jsonb(old);
  end if;
  insert into public.audit_log (actor, table_name, row_id, action, changes)
  values (coalesce(nullif(auth.jwt() ->> 'email', ''), case when auth.role() = 'anon' then 'website' else 'system' end),
          tg_table_name, v_row ->> 'id', lower(tg_op), v_changes);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['leads','team','partners','lenders','payout_rules','commissions','product_settings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
  end loop;
end $$;

-- ───────── Who is signed in? (partner) ─────────
create or replace function public.my_partner_id() returns uuid language sql stable security definer set search_path = public as $$
  select partner_id from public.team
   where lower(email) = lower(coalesce(auth.jwt() ->> 'email','')) and active and role = 'partner' limit 1;
$$;

-- ───────── Row Level Security ─────────
alter table public.partners     enable row level security;
alter table public.lenders      enable row level security;
alter table public.payout_rules enable row level security;
alter table public.commissions  enable row level security;
alter table public.audit_log    enable row level security;

-- team: staff see the team; a partner only sees their own row (needed to sign in)
drop policy if exists team_read on public.team;
create policy team_read on public.team for select to authenticated
  using (public.my_role() in ('admin','manager','agent') or lower(email) = lower(coalesce(auth.jwt() ->> 'email','')));

drop policy if exists partners_read on public.partners;
drop policy if exists partners_write on public.partners;
drop policy if exists partners_update on public.partners;
drop policy if exists partners_delete on public.partners;
create policy partners_read   on public.partners for select to authenticated using (public.my_role() in ('admin','manager'));
create policy partners_write  on public.partners for insert to authenticated with check (public.my_role() in ('admin','manager'));
create policy partners_update on public.partners for update to authenticated using (public.my_role() in ('admin','manager')) with check (public.my_role() in ('admin','manager'));
create policy partners_delete on public.partners for delete to authenticated using (public.my_role() = 'admin');

drop policy if exists lenders_read on public.lenders;
drop policy if exists lenders_write on public.lenders;
create policy lenders_read  on public.lenders for select to authenticated using (public.my_role() in ('admin','manager','agent'));
create policy lenders_write on public.lenders for all to authenticated using (public.my_role() in ('admin','manager')) with check (public.my_role() in ('admin','manager'));

drop policy if exists rules_read on public.payout_rules;
drop policy if exists rules_write on public.payout_rules;
create policy rules_read  on public.payout_rules for select to authenticated using (public.my_role() in ('admin','manager'));
create policy rules_write on public.payout_rules for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

drop policy if exists comm_read on public.commissions;
drop policy if exists comm_insert on public.commissions;
drop policy if exists comm_update on public.commissions;
drop policy if exists comm_delete on public.commissions;
create policy comm_read   on public.commissions for select to authenticated using (public.my_role() in ('admin','manager'));
create policy comm_insert on public.commissions for insert to authenticated with check (public.my_role() in ('admin','manager'));
create policy comm_update on public.commissions for update to authenticated using (public.my_role() in ('admin','manager')) with check (public.my_role() in ('admin','manager'));
create policy comm_delete on public.commissions for delete to authenticated using (public.my_role() = 'admin');

drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.my_role() = 'admin');

-- ───────── Partner portal: partners only ever go through these functions ─────────
create or replace function public.partner_me()
returns table (id uuid, name text, firm_name text, kind text, mobile text, email text, city text, payout_pct numeric, status text,
               pan_last4 text, bank_last4 text, ifsc text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.firm_name, p.kind, p.mobile, p.email, p.city, p.payout_pct, p.status,
         right(p.pan, 4), right(p.bank_account, 4), p.ifsc, p.created_at
    from public.partners p where p.id = public.my_partner_id();
$$;

create or replace function public.partner_leads()
returns table (ref text, created_at timestamptz, updated_at timestamptz, product text, name text, mobile_last4 text, city text,
               amount numeric, card_name text, status text, lender text, sanctioned_amount numeric, disbursed_amount numeric)
language sql stable security definer set search_path = public as $$
  select l.ref, l.created_at, l.updated_at, l.product, l.name, right(l.mobile, 4), l.city, l.amount, l.card_name,
         l.status, l.lender, l.sanctioned_amount, l.disbursed_amount
    from public.leads l
   where public.my_partner_id() is not null and l.partner_id = public.my_partner_id()
   order by l.created_at desc limit 2000;
$$;

create or replace function public.partner_earnings()
returns table (ref text, name text, product text, lender text, disbursed_amount numeric, disbursed_on date,
               partner_pct numeric, partner_amount numeric, partner_status text, paid_on date, payout_ref text)
language sql stable security definer set search_path = public as $$
  select l.ref, l.name, c.product, c.lender, c.disbursed_amount, c.disbursed_on,
         c.partner_pct, c.partner_amount, c.partner_status, c.paid_on, c.payout_ref
    from public.commissions c join public.leads l on l.id = c.lead_id
   where public.my_partner_id() is not null and c.partner_id = public.my_partner_id()
   order by c.disbursed_on desc;
$$;

create or replace function public.partner_submit_lead(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_pid uuid := public.my_partner_id();
  v_mobile text := p ->> 'mobile';
  v_name text;
  v_id uuid; v_ref text;
begin
  if v_pid is null then raise exception 'Only active partners can submit leads.'; end if;
  if (select status from public.partners where id = v_pid) <> 'active' then raise exception 'Your partner account is not active yet. Please contact DigiKarz.'; end if;
  if v_mobile is null or v_mobile !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number.'; end if;
  if char_length(coalesce(p ->> 'name','')) < 2 then raise exception 'Enter the customer''s name.'; end if;
  if coalesce((p ->> 'consent')::boolean, false) is not true then raise exception 'Confirm that the customer agreed to be contacted.'; end if;
  if exists (select 1 from public.leads where mobile = v_mobile and product = p ->> 'product' and status not in ('rejected','not_interested','disbursed')
             and created_at > now() - interval '30 days') then
    raise exception 'This customer already has an open application for this product.';
  end if;
  if (select count(*) from public.leads where partner_id = v_pid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many leads in the last hour. Please try again later.';
  end if;
  insert into public.leads (product, source, partner_id, name, mobile, email, pincode, city, emp_type, employer, business_name,
                            income, amount, purpose, card_name, message, consent_comms)
  values (p ->> 'product', 'partner', v_pid, left(p ->> 'name', 120), v_mobile, p ->> 'email', p ->> 'pincode', p ->> 'city',
          p ->> 'emp_type', p ->> 'employer', p ->> 'business_name', nullif(p ->> 'income','')::numeric, nullif(p ->> 'amount','')::numeric,
          p ->> 'purpose', p ->> 'card_name', left(p ->> 'message', 2000), true)
  returning id, ref into v_id, v_ref;
  select name into v_name from public.partners where id = v_pid;
  insert into public.lead_activity (lead_id, actor, kind, text) values (v_id, coalesce(v_name, 'Partner'), 'created', 'Lead submitted by partner ' || coalesce(v_name, ''));
  return v_ref;
end $$;

-- ───────── Function permissions ─────────
revoke all on function public.my_partner_id()            from public, anon;
revoke all on function public.partner_me()               from public, anon;
revoke all on function public.partner_leads()            from public, anon;
revoke all on function public.partner_earnings()         from public, anon;
revoke all on function public.partner_submit_lead(jsonb) from public, anon;
revoke all on function public.sync_commission()          from public, anon, authenticated;
revoke all on function public.audit_row()                from public, anon, authenticated;
grant execute on function public.my_partner_id()            to authenticated;
grant execute on function public.partner_me()               to authenticated;
grant execute on function public.partner_leads()            to authenticated;
grant execute on function public.partner_earnings()         to authenticated;
grant execute on function public.partner_submit_lead(jsonb) to authenticated;
