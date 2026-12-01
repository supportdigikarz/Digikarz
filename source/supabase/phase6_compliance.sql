-- ════════════════════════════════════════════════════════════════
--  DigiKarz — Phase 6: compliance
--  • Consent records (what each customer agreed to, when, how; withdrawals)
--  • Grievance tickets (public form, 30-day resolution clock, customer tracking)
--  • Data requests under the DPDP Act (access / correction / deletion), with
--    an admin "erase customer data" action
--  Run AFTER phase5_alerts.sql. Safe to run again. Only adds things.
-- ════════════════════════════════════════════════════════════════

-- ───────── Consent records ─────────
create table if not exists public.consents (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  lead_id     uuid references public.leads(id) on delete set null,
  mobile      text not null,
  purpose     text not null check (purpose in ('contact','updates','data_sharing')),
  granted     boolean not null,
  source      text not null check (source in ('website','partner','team','customer')),
  notice      text not null default 'v1',     -- version of the privacy notice / form text shown
  recorded_by text
);
create index if not exists consents_mobile_idx on public.consents (mobile, created_at desc);
create index if not exists consents_lead_idx on public.consents (lead_id);

-- every new lead records what the person agreed to on the form
create or replace function public.record_lead_consent() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_src text := case when new.source = 'partner' then 'partner' when new.source = 'manual' then 'team' else 'website' end;
begin
  insert into public.consents (lead_id, mobile, purpose, granted, source, recorded_by)
  values (new.id, new.mobile, 'contact', true, v_src, coalesce(nullif(auth.jwt() ->> 'email', ''), v_src)),
         (new.id, new.mobile, 'data_sharing', true, v_src, coalesce(nullif(auth.jwt() ->> 'email', ''), v_src)),
         (new.id, new.mobile, 'updates', coalesce(new.consent_comms, false), v_src, coalesce(nullif(auth.jwt() ->> 'email', ''), v_src));
  return new;
end $$;
drop trigger if exists leads_consent on public.leads;
create trigger leads_consent after insert on public.leads for each row execute function public.record_lead_consent();

-- a later change to "OK to send updates" (e.g. customer says stop) is recorded too
create or replace function public.record_consent_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.consent_comms is distinct from old.consent_comms then
    insert into public.consents (lead_id, mobile, purpose, granted, source, recorded_by)
    values (new.id, new.mobile, 'updates', coalesce(new.consent_comms, false), 'team', coalesce(nullif(auth.jwt() ->> 'email', ''), 'system'));
    if not coalesce(new.consent_comms, false) then
      update public.outbound_messages set status = 'skipped', error = 'Customer withdrew consent' where lead_id = new.id and status = 'pending';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists leads_consent_change on public.leads;
create trigger leads_consent_change after update of consent_comms on public.leads for each row execute function public.record_consent_change();

-- leads that existed before this phase: record their consent as it stands today
insert into public.consents (lead_id, mobile, purpose, granted, source, notice, recorded_by)
select l.id, l.mobile, p.purpose, case when p.purpose = 'updates' then coalesce(l.consent_comms, false) else true end,
       case when l.source = 'partner' then 'partner' when l.source = 'manual' then 'team' else 'website' end, 'v1 (backfilled)', 'system'
  from public.leads l cross join (values ('contact'), ('data_sharing'), ('updates')) as p(purpose)
 where not exists (select 1 from public.consents c where c.lead_id = l.id);

-- ───────── Grievance tickets ─────────
create or replace function public.gen_ticket(p text) returns text language sql volatile as $$
  select p || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random()*32)::int, 1), '') from generate_series(1,6);
$$;
create table if not exists public.grievances (
  id           uuid primary key default gen_random_uuid(),
  ticket       text not null unique default public.gen_ticket('GR'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  due_at       timestamptz not null default now() + interval '30 days',
  name         text not null check (char_length(name) between 2 and 120),
  mobile       text not null check (mobile ~ '^[6-9][0-9]{9}$'),
  email        text,
  lead_ref     text,
  lead_id      uuid references public.leads(id) on delete set null,
  category     text not null check (category in ('service','charges','privacy','harassment','partner','other')),
  details      text not null check (char_length(details) between 10 and 3000),
  status       text not null default 'open' check (status in ('open','in_progress','resolved','escalated','closed')),
  assigned_to  uuid references public.team(id) on delete set null,
  resolution   text check (resolution is null or char_length(resolution) <= 3000),
  resolved_at  timestamptz
);
create index if not exists grievances_status_idx on public.grievances (status, due_at);
drop trigger if exists grievances_touch on public.grievances;
create trigger grievances_touch before update on public.grievances for each row execute function public.touch_updated_at();

-- ───────── Data requests (DPDP Act) ─────────
create table if not exists public.data_requests (
  id           uuid primary key default gen_random_uuid(),
  ticket       text not null unique default public.gen_ticket('DR'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  due_at       timestamptz not null default now() + interval '30 days',
  kind         text not null check (kind in ('access','correction','deletion','withdraw_consent')),
  name         text not null check (char_length(name) between 2 and 120),
  mobile       text not null check (mobile ~ '^[6-9][0-9]{9}$'),
  email        text,
  details      text check (details is null or char_length(details) <= 3000),
  status       text not null default 'open' check (status in ('open','verifying','done','rejected')),
  outcome      text check (outcome is null or char_length(outcome) <= 3000),
  handled_by   text,
  done_at      timestamptz
);
create index if not exists data_requests_status_idx on public.data_requests (status, due_at);
drop trigger if exists data_requests_touch on public.data_requests;
create trigger data_requests_touch before update on public.data_requests for each row execute function public.touch_updated_at();

-- audit trail for both
drop trigger if exists grievances_audit on public.grievances;
create trigger grievances_audit after insert or update or delete on public.grievances for each row execute function public.audit_row();
drop trigger if exists data_requests_audit on public.data_requests;
create trigger data_requests_audit after insert or update or delete on public.data_requests for each row execute function public.audit_row();

-- ───────── Row Level Security ─────────
alter table public.consents      enable row level security;
alter table public.grievances    enable row level security;
alter table public.data_requests enable row level security;

drop policy if exists consents_read on public.consents;
drop policy if exists consents_insert on public.consents;
create policy consents_read   on public.consents for select to authenticated using (public.my_role() in ('admin','manager') or (lead_id is not null and public.can_see_lead(lead_id)));
create policy consents_insert on public.consents for insert to authenticated with check (source = 'team' and lead_id is not null and public.can_see_lead(lead_id));

drop policy if exists griev_read on public.grievances;
drop policy if exists griev_update on public.grievances;
create policy griev_read   on public.grievances for select to authenticated using (public.my_role() in ('admin','manager'));
create policy griev_update on public.grievances for update to authenticated using (public.my_role() in ('admin','manager')) with check (public.my_role() in ('admin','manager'));

drop policy if exists dr_read on public.data_requests;
drop policy if exists dr_update on public.data_requests;
create policy dr_read   on public.data_requests for select to authenticated using (public.my_role() = 'admin');
create policy dr_update on public.data_requests for update to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- ───────── Public website functions ─────────
create or replace function public.submit_grievance(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_mobile text := p ->> 'mobile'; v_ticket text; v_ref text := upper(trim(coalesce(p ->> 'lead_ref', ''))); v_lead uuid;
begin
  if v_mobile is null or v_mobile !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number.'; end if;
  if char_length(coalesce(p ->> 'name', '')) < 2 then raise exception 'Enter your name.'; end if;
  if char_length(coalesce(p ->> 'details', '')) < 10 then raise exception 'Please describe the problem (at least 10 characters).'; end if;
  if (select count(*) from public.grievances where mobile = v_mobile and created_at > now() - interval '1 day') >= 3 then raise exception 'Too many complaints today from this number. We will contact you about the ones already received.'; end if;
  if v_ref <> '' then select id into v_lead from public.leads where ref = v_ref and mobile = v_mobile; end if;
  insert into public.grievances (name, mobile, email, lead_ref, lead_id, category, details)
  values (left(p ->> 'name', 120), v_mobile, nullif(p ->> 'email', ''), nullif(v_ref, ''), v_lead, coalesce(nullif(p ->> 'category', ''), 'other'), left(p ->> 'details', 3000))
  returning ticket into v_ticket;
  insert into public.notifications (member_id, kind, lead_id, title, body)
  select id, 'system', v_lead, 'New complaint ' || v_ticket, left(p ->> 'details', 120) from public.team where active and role in ('admin','manager');
  return v_ticket;
end $$;

create or replace function public.track_grievance(p_ticket text, p_mobile text)
returns table (ticket text, status text, created_at timestamptz, due_at timestamptz, resolution text)
language sql stable security definer set search_path = public as $$
  select g.ticket, g.status, g.created_at, g.due_at, case when g.status in ('resolved','closed') then g.resolution end
    from public.grievances g where g.ticket = upper(trim(p_ticket)) and g.mobile = p_mobile limit 1;
$$;

create or replace function public.submit_data_request(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare v_mobile text := p ->> 'mobile'; v_ticket text;
begin
  if v_mobile is null or v_mobile !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number.'; end if;
  if char_length(coalesce(p ->> 'name', '')) < 2 then raise exception 'Enter your name.'; end if;
  if coalesce(p ->> 'kind', '') not in ('access','correction','deletion','withdraw_consent') then raise exception 'Choose what you would like us to do.'; end if;
  if (select count(*) from public.data_requests where mobile = v_mobile and created_at > now() - interval '1 day') >= 3 then raise exception 'Too many requests today from this number.'; end if;
  insert into public.data_requests (kind, name, mobile, email, details)
  values (p ->> 'kind', left(p ->> 'name', 120), v_mobile, nullif(p ->> 'email', ''), left(p ->> 'details', 3000))
  returning ticket into v_ticket;
  insert into public.notifications (member_id, kind, title, body)
  select id, 'system', 'New data request ' || v_ticket, replace(p ->> 'kind', '_', ' ') from public.team where active and role = 'admin';
  return v_ticket;
end $$;

-- ───────── Admin: erase a customer's personal data (DPDP deletion) ─────────
-- Keeps the lead's reference, product, status, lender and amounts (needed for accounts and
-- lender reconciliation), removes everything that identifies the person. Documents must be
-- deleted first (the admin panel does that before calling this).
create or replace function public.erase_lead_personal_data(p_lead uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_who text := coalesce(nullif(auth.jwt() ->> 'email', ''), 'admin');
begin
  if public.my_role() <> 'admin' then raise exception 'Only admins can erase customer data.'; end if;
  if exists (select 1 from public.lead_documents where lead_id = p_lead) then raise exception 'Delete this lead''s documents first.'; end if;
  update public.leads set name = 'Erased customer', mobile = '6000000000', email = null, pincode = null, city = null, employer = null,
         business_name = null, income = null, purpose = null, message = null, consent_comms = false, follow_up = null
   where id = p_lead;
  if not found then raise exception 'Lead not found.'; end if;
  delete from public.lead_activity where lead_id = p_lead and kind in ('note','call');
  delete from public.outbound_messages where lead_id = p_lead;
  delete from public.notifications where lead_id = p_lead;
  delete from public.upload_links where lead_id = p_lead;
  update public.consents set mobile = '6000000000' where lead_id = p_lead;
  -- mask personal fields kept in older audit entries for this lead
  update public.audit_log set changes = (
      select coalesce(jsonb_object_agg(k, case when k in ('name','mobile','email','pincode','city','employer','business_name','income','purpose','message') then '"[erased]"'::jsonb else v end), '{}'::jsonb)
        from jsonb_each(changes) as e(k, v))
   where table_name = 'leads' and row_id = p_lead::text;
  insert into public.lead_activity (lead_id, actor, kind, text) values (p_lead, v_who, 'update', 'Personal data erased on request' || coalesce(' (' || nullif(p_reason, '') || ')', ''));
end $$;

-- ───────── Permissions ─────────
revoke all on function public.record_lead_consent()            from public, anon, authenticated;
revoke all on function public.record_consent_change()          from public, anon, authenticated;
revoke all on function public.submit_grievance(jsonb)          from public;
revoke all on function public.track_grievance(text, text)      from public;
revoke all on function public.submit_data_request(jsonb)       from public;
revoke all on function public.erase_lead_personal_data(uuid, text) from public, anon;
grant execute on function public.submit_grievance(jsonb)         to anon, authenticated;
grant execute on function public.track_grievance(text, text)     to anon, authenticated;
grant execute on function public.submit_data_request(jsonb)      to anon, authenticated;
grant execute on function public.erase_lead_personal_data(uuid, text) to authenticated;

-- pin search_path on small helper functions (security advisor)
alter function public.lead_from_path(text) set search_path = public;
alter function public.set_closed_at() set search_path = public;
alter function public.gen_ticket(text) set search_path = public;
