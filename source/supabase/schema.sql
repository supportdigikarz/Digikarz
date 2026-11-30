-- ════════════════════════════════════════════════════════════════
--  DigiKarz — database setup for Supabase
--  How to use: Supabase dashboard → SQL Editor → New query →
--  paste this whole file → Run. Safe to run again.
--  At the bottom, put YOUR name and email to create the first admin.
-- ════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ───────── Team (who can use the admin panel) ─────────
create table if not exists public.team (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  email       text not null unique,
  phone       text,
  role        text not null default 'agent' check (role in ('admin','manager','agent')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ───────── Leads ─────────
create or replace function public.gen_ref() returns text language sql volatile as $$
  select 'DK' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random()*32)::int, 1), '')
  from generate_series(1,7);
$$;

create table if not exists public.leads (
  id                uuid primary key default gen_random_uuid(),
  ref               text not null unique default public.gen_ref(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  product           text not null check (product in ('personal','business','securities','card','other')),
  source            text not null default 'manual' check (source in ('apply','quick_form','card_form','contact','manual')),
  name              text not null check (char_length(name) between 2 and 120),
  mobile            text not null check (mobile ~ '^[6-9][0-9]{9}$'),
  email             text,
  pincode           text,
  city              text,
  emp_type          text,
  employer          text,
  business_name     text,
  income            numeric,
  amount            numeric,
  purpose           text,
  card_id           text,
  card_name         text,
  message           text check (message is null or char_length(message) <= 2000),
  status            text not null default 'new' check (status in ('new','contacted','docs_pending','sent_to_bank','approved','disbursed','rejected','not_interested')),
  assigned_to       uuid references public.team(id) on delete set null,
  follow_up         date,
  lender            text,
  sanctioned_amount numeric,
  disbursed_amount  numeric,
  consent_comms     boolean default false
);
create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_mobile_idx  on public.leads (mobile);
create index if not exists leads_assigned_idx on public.leads (assigned_to);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads for each row execute function public.touch_updated_at();

-- ───────── Lead history (notes, status changes, calls) ─────────
create table if not exists public.lead_activity (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads(id) on delete cascade,
  created_at  timestamptz not null default now(),
  actor       text not null,
  kind        text not null check (kind in ('created','status','assign','note','update','call')),
  text        text not null check (char_length(text) <= 2000)
);
create index if not exists activity_lead_idx on public.lead_activity (lead_id, created_at desc);

-- ───────── Product settings (show/hide, popular, apply link) ─────────
create table if not exists public.product_settings (
  id          text primary key,
  visible     boolean not null default true,
  popular     boolean,
  apply_url   text check (apply_url is null or apply_url ~ '^https://'),
  updated_at  timestamptz not null default now()
);

-- ───────── Who is signed in? ─────────
create or replace function public.my_role() returns text language sql stable security definer set search_path = public as $$
  select role from public.team where lower(email) = lower(coalesce(auth.jwt() ->> 'email','')) and active limit 1;
$$;
create or replace function public.my_team_id() returns uuid language sql stable security definer set search_path = public as $$
  select id from public.team where lower(email) = lower(coalesce(auth.jwt() ->> 'email','')) and active limit 1;
$$;

-- ───────── Row Level Security: nobody sees anything unless allowed ─────────
alter table public.team             enable row level security;
alter table public.leads            enable row level security;
alter table public.lead_activity    enable row level security;
alter table public.product_settings enable row level security;

drop policy if exists team_read  on public.team;
drop policy if exists team_write on public.team;
create policy team_read  on public.team for select to authenticated using (public.my_role() is not null);
create policy team_write on public.team for all    to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

drop policy if exists leads_read   on public.leads;
drop policy if exists leads_insert on public.leads;
drop policy if exists leads_update on public.leads;
drop policy if exists leads_delete on public.leads;
create policy leads_read   on public.leads for select to authenticated
  using (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and assigned_to = public.my_team_id()));
create policy leads_insert on public.leads for insert to authenticated
  with check (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and assigned_to = public.my_team_id()));
create policy leads_update on public.leads for update to authenticated
  using (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and assigned_to = public.my_team_id()))
  with check (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and assigned_to = public.my_team_id()));
create policy leads_delete on public.leads for delete to authenticated using (public.my_role() = 'admin');

drop policy if exists act_read   on public.lead_activity;
drop policy if exists act_insert on public.lead_activity;
create policy act_read   on public.lead_activity for select to authenticated
  using (public.my_role() is not null and exists (select 1 from public.leads l where l.id = lead_id));
create policy act_insert on public.lead_activity for insert to authenticated
  with check (public.my_role() is not null and exists (select 1 from public.leads l where l.id = lead_id));

drop policy if exists ps_read  on public.product_settings;
drop policy if exists ps_write on public.product_settings;
create policy ps_read  on public.product_settings for select to anon, authenticated using (true);
create policy ps_write on public.product_settings for all to authenticated
  using (public.my_role() in ('admin','manager')) with check (public.my_role() in ('admin','manager'));

-- ───────── Website: save a lead (the only thing visitors can do) ─────────
create or replace function public.submit_lead(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_mobile text := p ->> 'mobile';
  v_product text := p ->> 'product';
  v_source text := coalesce(p ->> 'source', 'quick_form');
  v_existing public.leads;
  v_ref text;
  v_id uuid;
begin
  if v_mobile is null or v_mobile !~ '^[6-9][0-9]{9}$' then raise exception 'Invalid mobile number'; end if;
  if char_length(coalesce(p ->> 'name','')) < 2 then raise exception 'Name is required'; end if;
  if v_source = 'manual' then raise exception 'Invalid source'; end if;
  -- simple spam guard: max 5 submissions per mobile per hour
  if (select count(*) from public.leads where mobile = v_mobile and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many requests. Please try again later.';
  end if;

  -- a full application right after a quick form updates that lead instead of duplicating it
  if v_source = 'apply' then
    select * into v_existing from public.leads
     where mobile = v_mobile and product = v_product and source = 'quick_form' and status = 'new'
       and created_at > now() - interval '2 days'
     order by created_at desc limit 1;
    if found then
      update public.leads set
        source = 'apply', name = coalesce(p ->> 'name', name), email = p ->> 'email', pincode = p ->> 'pincode',
        emp_type = p ->> 'emp_type', employer = p ->> 'employer', business_name = p ->> 'business_name',
        income = nullif(p ->> 'income','')::numeric, amount = nullif(p ->> 'amount','')::numeric,
        purpose = p ->> 'purpose', message = left(p ->> 'message', 2000), consent_comms = coalesce((p ->> 'consent_comms')::boolean, false)
      where id = v_existing.id;
      insert into public.lead_activity (lead_id, actor, kind, text) values (v_existing.id, 'Website', 'update', 'Customer completed the full application');
      return v_existing.ref;
    end if;
  end if;

  insert into public.leads (product, source, name, mobile, email, pincode, city, emp_type, employer, business_name, income, amount, purpose, card_id, card_name, message, consent_comms)
  values (v_product, v_source, left(p ->> 'name', 120), v_mobile, p ->> 'email', p ->> 'pincode', p ->> 'city', p ->> 'emp_type', p ->> 'employer', p ->> 'business_name',
          nullif(p ->> 'income','')::numeric, nullif(p ->> 'amount','')::numeric, p ->> 'purpose', p ->> 'card_id', p ->> 'card_name', left(p ->> 'message', 2000),
          coalesce((p ->> 'consent_comms')::boolean, false))
  returning id, ref into v_id, v_ref;
  insert into public.lead_activity (lead_id, actor, kind, text)
  values (v_id, 'Website', 'created', 'Lead created from ' || case v_source when 'apply' then 'full application' when 'quick_form' then 'quick form' when 'card_form' then 'card enquiry' else 'contact page' end);
  return v_ref;
end $$;

-- ───────── Website: customer tracks their application ─────────
create or replace function public.track_lead(p_ref text, p_mobile text)
returns table (ref text, product text, status text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select l.ref, l.product, l.status, l.created_at, l.updated_at from public.leads l
  where l.ref = upper(trim(p_ref)) and l.mobile = p_mobile limit 1;
$$;

revoke all on function public.my_role() from public, anon;
revoke all on function public.my_team_id() from public, anon;
grant execute on function public.my_role() to authenticated;
grant execute on function public.my_team_id() to authenticated;
revoke all on function public.submit_lead(jsonb) from public;
revoke all on function public.track_lead(text, text) from public;
grant execute on function public.submit_lead(jsonb) to anon, authenticated;
grant execute on function public.track_lead(text, text) to anon, authenticated;

-- ───────── FIRST ADMIN — change to your own name and email, then Run ─────────
insert into public.team (name, email, role)
values ('Your Name', 'you@yourdomain.com', 'admin')
on conflict (email) do nothing;
