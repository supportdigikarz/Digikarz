-- ════════════════════════════════════════════════════════════════
--  DigiKarz — Phase 2: document collection
--  Private storage bucket, per-lead documents, customer upload links,
--  and automatic deletion 90 days after a lead is closed.
--  Run AFTER phase1_partners_commissions.sql. Safe to run again.
--  The two Edge Functions (customer-upload, docs-retention) and the daily
--  schedule are set up separately — see SETUP.md.
-- ════════════════════════════════════════════════════════════════

-- ───────── When was a lead closed? (drives the 90-day deletion) ─────────
alter table public.leads add column if not exists closed_at timestamptz;
create or replace function public.set_closed_at() returns trigger language plpgsql as $$
begin
  if new.status in ('disbursed','rejected','not_interested') then
    if tg_op = 'INSERT' or old.status not in ('disbursed','rejected','not_interested') or new.closed_at is null then new.closed_at := now(); end if;
  else
    new.closed_at := null;
  end if;
  return new;
end $$;
drop trigger if exists leads_closed_at on public.leads;
create trigger leads_closed_at before insert or update of status on public.leads for each row execute function public.set_closed_at();
update public.leads set closed_at = updated_at where status in ('disbursed','rejected','not_interested') and closed_at is null;

-- ───────── Documents ─────────
create table if not exists public.lead_documents (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  lead_id       uuid not null references public.leads(id) on delete cascade,
  doc_type      text not null check (doc_type ~ '^[a-z_]{2,40}$'),
  file_name     text not null check (char_length(file_name) between 1 and 200),
  storage_path  text not null unique,
  mime          text not null check (mime in ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes    integer not null check (size_bytes between 1 and 10485760),
  uploaded_via  text not null check (uploaded_via in ('team','partner','customer')),
  uploaded_by   text not null,
  status        text not null default 'uploaded' check (status in ('uploaded','verified','rejected')),
  reject_reason text check (reject_reason is null or char_length(reject_reason) <= 300),
  reviewed_by   text,
  reviewed_at   timestamptz
);
create index if not exists docs_lead_idx on public.lead_documents (lead_id, created_at desc);

-- ───────── Customer upload links (only a hash of the token is stored) ─────────
create table if not exists public.upload_links (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  lead_id     uuid not null references public.leads(id) on delete cascade,
  token_hash  text not null unique,
  created_by  text not null,
  expires_at  timestamptz not null,
  revoked     boolean not null default false,
  uses        integer not null default 0
);
create index if not exists links_lead_idx on public.upload_links (lead_id);

-- ───────── Private storage bucket: PDF / JPG / PNG / WEBP, max 10 MB ─────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lead-docs', 'lead-docs', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ───────── Who may touch a lead's documents? ─────────
create or replace function public.can_see_lead(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.leads l where l.id = p
    and (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and l.assigned_to = public.my_team_id())));
$$;
create or replace function public.partner_owns_lead(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.my_partner_id() is not null and exists (select 1 from public.leads l where l.id = p and l.partner_id = public.my_partner_id());
$$;
-- files are stored as  <lead id>/<random id>-<file name>
create or replace function public.lead_from_path(p text) returns uuid language plpgsql immutable as $$
begin return split_part(p, '/', 1)::uuid; exception when others then return null; end $$;

alter table public.lead_documents enable row level security;
alter table public.upload_links   enable row level security;

drop policy if exists docs_read on public.lead_documents;
drop policy if exists docs_insert on public.lead_documents;
drop policy if exists docs_update on public.lead_documents;
drop policy if exists docs_delete on public.lead_documents;
create policy docs_read   on public.lead_documents for select to authenticated using (public.can_see_lead(lead_id));
create policy docs_insert on public.lead_documents for insert to authenticated with check (
  (uploaded_via = 'team' and status = 'uploaded' and public.can_see_lead(lead_id))
  or (uploaded_via = 'partner' and status = 'uploaded' and public.partner_owns_lead(lead_id)));
create policy docs_update on public.lead_documents for update to authenticated using (public.can_see_lead(lead_id)) with check (public.can_see_lead(lead_id));
create policy docs_delete on public.lead_documents for delete to authenticated using (public.my_role() = 'admin');

drop policy if exists links_read on public.upload_links;
create policy links_read on public.upload_links for select to authenticated using (public.can_see_lead(lead_id));
-- links are created / revoked only through the functions below

drop policy if exists "lead-docs read" on storage.objects;
drop policy if exists "lead-docs insert" on storage.objects;
drop policy if exists "lead-docs delete" on storage.objects;
create policy "lead-docs read" on storage.objects for select to authenticated
  using (bucket_id = 'lead-docs' and public.can_see_lead(public.lead_from_path(name)));
create policy "lead-docs insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'lead-docs' and (public.can_see_lead(public.lead_from_path(name)) or public.partner_owns_lead(public.lead_from_path(name))));
create policy "lead-docs delete" on storage.objects for delete to authenticated
  using (bucket_id = 'lead-docs' and public.my_role() = 'admin');

-- audit every change to documents
drop trigger if exists lead_documents_audit on public.lead_documents;
create trigger lead_documents_audit after insert or update or delete on public.lead_documents for each row execute function public.audit_row();

-- ───────── Customer upload links ─────────
create or replace function public.create_upload_link(p_lead uuid, p_days int default 7) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_token text; v_who text;
begin
  if not public.can_see_lead(p_lead) then raise exception 'You cannot share an upload link for this lead.'; end if;
  if p_days not between 1 and 14 then raise exception 'Link validity must be 1 to 14 days.'; end if;
  v_token := translate(encode(gen_random_bytes(24), 'base64'), '+/=', '-_');
  select name into v_who from public.team where id = public.my_team_id();
  insert into public.upload_links (lead_id, token_hash, created_by, expires_at)
  values (p_lead, encode(digest(v_token, 'sha256'), 'hex'), coalesce(v_who, 'Team'), now() + make_interval(days => p_days));
  insert into public.lead_activity (lead_id, actor, kind, text) values (p_lead, coalesce(v_who, 'Team'), 'update', 'Customer document upload link created (valid ' || p_days || ' days)');
  return v_token;
end $$;

create or replace function public.revoke_upload_links(p_lead uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n int; v_who text;
begin
  if not public.can_see_lead(p_lead) then raise exception 'Not allowed.'; end if;
  update public.upload_links set revoked = true where lead_id = p_lead and not revoked and expires_at > now();
  get diagnostics n = row_count;
  select name into v_who from public.team where id = public.my_team_id();
  if n > 0 then insert into public.lead_activity (lead_id, actor, kind, text) values (p_lead, coalesce(v_who, 'Team'), 'update', 'Customer upload link switched off'); end if;
  return n;
end $$;

-- what the customer's upload page may show: first name, product, reference, and which documents arrived (never the files)
create or replace function public.upload_link_info(p_token text)
returns table (first_name text, product text, ref text, expires_at timestamptz, uploaded jsonb)
language sql stable security definer set search_path = public, extensions as $$
  select split_part(l.name, ' ', 1), l.product, l.ref, u.expires_at,
         coalesce((select jsonb_agg(jsonb_build_object('doc_type', d.doc_type, 'status', d.status, 'reason', d.reject_reason) order by d.created_at)
                     from public.lead_documents d where d.lead_id = l.id), '[]'::jsonb)
    from public.upload_links u join public.leads l on l.id = u.lead_id
   where u.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
     and not u.revoked and u.expires_at > now() and l.status not in ('disbursed','rejected','not_interested');
$$;

-- partners see only which documents arrived for their own lead, never the files
create or replace function public.partner_lead_docs(p_lead uuid)
returns table (doc_type text, status text, reject_reason text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.doc_type, d.status, d.reject_reason, d.created_at from public.lead_documents d
   where public.partner_owns_lead(p_lead) and d.lead_id = p_lead order by d.created_at;
$$;

-- partners need their lead's id to upload; recreate partner_leads() with it
drop function if exists public.partner_leads();
create function public.partner_leads()
returns table (id uuid, ref text, created_at timestamptz, updated_at timestamptz, product text, name text, mobile_last4 text, city text,
               amount numeric, card_name text, status text, lender text, sanctioned_amount numeric, disbursed_amount numeric)
language sql stable security definer set search_path = public as $$
  select l.id, l.ref, l.created_at, l.updated_at, l.product, l.name, right(l.mobile, 4), l.city, l.amount, l.card_name,
         l.status, l.lender, l.sanctioned_amount, l.disbursed_amount
    from public.leads l
   where public.my_partner_id() is not null and l.partner_id = public.my_partner_id()
   order by l.created_at desc limit 2000;
$$;

-- ───────── Function permissions ─────────
revoke all on function public.can_see_lead(uuid)          from public, anon;
revoke all on function public.partner_owns_lead(uuid)     from public, anon;
revoke all on function public.create_upload_link(uuid, int) from public, anon;
revoke all on function public.revoke_upload_links(uuid)   from public, anon;
revoke all on function public.partner_lead_docs(uuid)     from public, anon;
revoke all on function public.partner_leads()             from public, anon;
revoke all on function public.upload_link_info(text)      from public;
revoke all on function public.set_closed_at()             from public, anon, authenticated;
grant execute on function public.can_see_lead(uuid)          to authenticated;
grant execute on function public.partner_owns_lead(uuid)     to authenticated;
grant execute on function public.create_upload_link(uuid, int) to authenticated;
grant execute on function public.revoke_upload_links(uuid)   to authenticated;
grant execute on function public.partner_lead_docs(uuid)     to authenticated;
grant execute on function public.partner_leads()             to authenticated;
grant execute on function public.upload_link_info(text)      to anon, authenticated;
