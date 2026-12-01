-- ════════════════════════════════════════════════════════════════
--  DigiKarz — Phase 5: alerts
--  • In-app notifications for the team (new lead, lead assigned, document received)
--  • Customer update messages, created when a lead's status changes (only with consent),
--    kept in an outbox: sent from the team's WhatsApp with one tap, or automatically
--    by the "send-messages" Edge Function once an SMS / email provider is connected.
--  Run AFTER phase4_tasks.sql. Safe to run again. Only adds things.
-- ════════════════════════════════════════════════════════════════

-- ───────── Team notifications ─────────
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  member_id   uuid not null references public.team(id) on delete cascade,
  kind        text not null check (kind in ('new_lead','assigned','document','task','system')),
  lead_id     uuid references public.leads(id) on delete cascade,
  title       text not null,
  body        text,
  read_at     timestamptz
);
create index if not exists notif_member_idx on public.notifications (member_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists notif_read on public.notifications;
drop policy if exists notif_update on public.notifications;
drop policy if exists notif_delete on public.notifications;
create policy notif_read   on public.notifications for select to authenticated using (member_id = public.my_team_id());
create policy notif_update on public.notifications for update to authenticated using (member_id = public.my_team_id()) with check (member_id = public.my_team_id());
create policy notif_delete on public.notifications for delete to authenticated using (member_id = public.my_team_id());

-- who should hear about a lead: its assignee, or (if nobody is assigned) every active admin and manager
create or replace function public.lead_watchers(p_assigned uuid) returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.team where active and ((p_assigned is not null and id = p_assigned) or (p_assigned is null and role in ('admin','manager')));
$$;

create or replace function public.notify_lead_events() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_product text := case new.product when 'personal' then 'Personal Loan' when 'business' then 'Business Loan' when 'securities' then 'Loan Against Investments' when 'card' then 'Credit Card' else 'Enquiry' end;
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (member_id, kind, lead_id, title, body)
    select w, 'new_lead', new.id, 'New lead: ' || new.name, v_product || coalesce(' · ' || new.city, '') || ' · ' || new.ref
      from public.lead_watchers(new.assigned_to) w;
  elsif new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null
        and new.assigned_to is distinct from public.my_team_id() then
    insert into public.notifications (member_id, kind, lead_id, title, body)
    values (new.assigned_to, 'assigned', new.id, 'Lead assigned to you: ' || new.name, v_product || ' · ' || new.ref);
  end if;
  return new;
end $$;
drop trigger if exists leads_notify on public.leads;
create trigger leads_notify after insert or update of assigned_to on public.leads for each row execute function public.notify_lead_events();

create or replace function public.notify_document() returns trigger
language plpgsql security definer set search_path = public as $$
declare l public.leads;
begin
  if new.uploaded_via in ('customer','partner') then
    select * into l from public.leads where id = new.lead_id;
    insert into public.notifications (member_id, kind, lead_id, title, body)
    select w, 'document', l.id, 'Document received: ' || l.name,
           initcap(replace(new.doc_type, '_', ' ')) || ' from the ' || new.uploaded_via
      from public.lead_watchers(l.assigned_to) w;
  end if;
  return new;
end $$;
drop trigger if exists lead_documents_notify on public.lead_documents;
create trigger lead_documents_notify after insert on public.lead_documents for each row execute function public.notify_document();

-- ───────── Customer update messages ─────────
insert into public.app_settings (key, value) values
  ('customer_alerts', '{"statuses": ["new", "docs_pending", "sent_to_bank", "approved", "disbursed"]}'::jsonb),
  ('site_url', '"https://digikarz.vercel.app"'::jsonb)
on conflict (key) do nothing;

create table if not exists public.outbound_messages (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  lead_id     uuid not null references public.leads(id) on delete cascade,
  event       text not null,
  to_mobile   text,
  to_email    text,
  body        text not null,
  status      text not null default 'pending' check (status in ('pending','sent','manual_sent','failed','skipped')),
  channel     text check (channel is null or channel in ('whatsapp','sms','email')),
  error       text,
  sent_at     timestamptz,
  sent_by     text
);
create index if not exists outbox_status_idx on public.outbound_messages (status, created_at);
create index if not exists outbox_lead_idx on public.outbound_messages (lead_id);
alter table public.outbound_messages enable row level security;
drop policy if exists outbox_read on public.outbound_messages;
drop policy if exists outbox_update on public.outbound_messages;
create policy outbox_read   on public.outbound_messages for select to authenticated using (public.can_see_lead(lead_id));
create policy outbox_update on public.outbound_messages for update to authenticated using (public.can_see_lead(lead_id)) with check (public.can_see_lead(lead_id));

create or replace function public.customer_message(l public.leads) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_first text := split_part(l.name, ' ', 1);
  v_card boolean := l.product = 'card';
  v_prod text := case l.product when 'personal' then 'personal loan' when 'business' then 'business loan' when 'securities' then 'loan against investments' when 'card' then 'credit card' else 'enquiry' end;
  v_site text := coalesce((select value #>> '{}' from public.app_settings where key = 'site_url'), '');
  v_track text := case when v_site <> '' then ' Track it any time: ' || v_site || '/#track' else '' end;
begin
  return case l.status
    when 'new' then 'Hi ' || v_first || ', thank you for choosing DigiKarz for your ' || v_prod || '. Your reference is ' || l.ref || '. Our team will call you soon.' || v_track
    when 'docs_pending' then 'Hi ' || v_first || ', to move your ' || v_prod || ' application (' || l.ref || ') forward we need a few documents. Your DigiKarz advisor will share a secure upload link.'
    when 'sent_to_bank' then 'Hi ' || v_first || ', your ' || v_prod || ' application ' || l.ref || ' has been sent to ' || coalesce(nullif(l.lender, ''), 'the lender') || ' for review.' || v_track
    when 'approved' then 'Good news ' || v_first || '! Your ' || v_prod || ' application ' || l.ref || ' has been ' || case when v_card then 'approved' else 'sanctioned' end || coalesce(' by ' || nullif(l.lender, ''), '') || '. Your DigiKarz advisor will guide you on the next steps.'
    when 'disbursed' then case when v_card then 'Hi ' || v_first || ', your credit card (' || l.ref || ') has been issued. Thank you for choosing DigiKarz.'
                          else 'Hi ' || v_first || ', your ' || v_prod || ' (' || l.ref || ') has been disbursed' || coalesce(' (Rs ' || to_char(l.disbursed_amount, 'FM99,99,99,999') || ')', '') || '. Thank you for choosing DigiKarz.' end
    when 'rejected' then 'Hi ' || v_first || ', ' || coalesce(nullif(l.lender, ''), 'the lender') || ' could not approve your application ' || l.ref || ' this time. Your DigiKarz advisor will call you to explain your options.'
    else null end;
end $$;

create or replace function public.queue_customer_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_statuses jsonb; v_body text;
begin
  if not coalesce(new.consent_comms, false) then return new; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  select value -> 'statuses' into v_statuses from public.app_settings where key = 'customer_alerts';
  if v_statuses is null or not (v_statuses ? new.status) then return new; end if;
  -- one message per lead and status per day
  if exists (select 1 from public.outbound_messages where lead_id = new.id and event = new.status and created_at > now() - interval '1 day') then return new; end if;
  v_body := public.customer_message(new);
  if v_body is null then return new; end if;
  insert into public.outbound_messages (lead_id, event, to_mobile, to_email, body) values (new.id, new.status, new.mobile, nullif(new.email, ''), v_body);
  return new;
end $$;
drop trigger if exists leads_queue_message on public.leads;
create trigger leads_queue_message after insert or update of status on public.leads for each row execute function public.queue_customer_message();

-- ───────── Permissions ─────────
revoke all on function public.lead_watchers(uuid)              from public, anon, authenticated;
revoke all on function public.notify_lead_events()             from public, anon, authenticated;
revoke all on function public.notify_document()                from public, anon, authenticated;
revoke all on function public.queue_customer_message()         from public, anon, authenticated;
revoke all on function public.customer_message(public.leads)   from public, anon, authenticated;
