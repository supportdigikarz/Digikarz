-- ════════════════════════════════════════════════════════════════
--  DigiKarz — Phase 4: tasks, reminders and response-time (SLA) settings
--  Run AFTER phase2_documents.sql. Safe to run again. Only adds things.
-- ════════════════════════════════════════════════════════════════

-- ───────── App settings (key → value), e.g. how fast new leads must be called ─────────
create table if not exists public.app_settings (
  key         text primary key check (key ~ '^[a-z_]{2,40}$'),
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
insert into public.app_settings (key, value) values ('sla_minutes', '60'::jsonb) on conflict (key) do nothing;

-- ───────── Tasks ─────────
create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  created_by   uuid references public.team(id) on delete set null,
  assigned_to  uuid not null references public.team(id) on delete cascade,
  lead_id      uuid references public.leads(id) on delete cascade,
  title        text not null check (char_length(title) between 2 and 160),
  notes        text check (notes is null or char_length(notes) <= 2000),
  due_at       timestamptz not null,
  priority     text not null default 'normal' check (priority in ('low','normal','high')),
  status       text not null default 'open' check (status in ('open','done','cancelled')),
  done_at      timestamptz,
  done_by      text
);
create index if not exists tasks_assignee_idx on public.tasks (assigned_to, status, due_at);
create index if not exists tasks_lead_idx on public.tasks (lead_id);

alter table public.app_settings enable row level security;
alter table public.tasks        enable row level security;

drop policy if exists settings_read on public.app_settings;
drop policy if exists settings_write on public.app_settings;
create policy settings_read  on public.app_settings for select to authenticated using (public.my_role() in ('admin','manager','agent'));
create policy settings_write on public.app_settings for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- admins/managers see and manage every task; agents see tasks assigned to them or created by them
drop policy if exists tasks_read on public.tasks;
drop policy if exists tasks_insert on public.tasks;
drop policy if exists tasks_update on public.tasks;
drop policy if exists tasks_delete on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and (assigned_to = public.my_team_id() or created_by = public.my_team_id())));
create policy tasks_insert on public.tasks for insert to authenticated with check (
  created_by = public.my_team_id()
  and (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and assigned_to = public.my_team_id()))
  and (lead_id is null or public.can_see_lead(lead_id)));
create policy tasks_update on public.tasks for update to authenticated
  using (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and (assigned_to = public.my_team_id() or created_by = public.my_team_id())))
  with check (public.my_role() in ('admin','manager') or (public.my_role() = 'agent' and assigned_to = public.my_team_id()));
create policy tasks_delete on public.tasks for delete to authenticated
  using (public.my_role() in ('admin','manager') or created_by = public.my_team_id());

drop trigger if exists tasks_audit on public.tasks;
create trigger tasks_audit after insert or update or delete on public.tasks for each row execute function public.audit_row();
drop trigger if exists app_settings_audit on public.app_settings;
create trigger app_settings_audit after insert or update or delete on public.app_settings for each row execute function public.audit_row();

-- ───────── First response time: when did someone first act on each lead? ─────────
-- (first activity by a team member after the lead arrived — status change, call, note, assignment)
create or replace function public.first_response(p_from timestamptz default now() - interval '180 days')
returns table (lead_id uuid, first_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.lead_id, min(a.created_at)
    from public.lead_activity a join public.leads l on l.id = a.lead_id
   where a.kind in ('status','call','note','assign') and a.actor not in ('Website','Customer','System')
     and l.created_at >= p_from and public.can_see_lead(l.id)
   group by a.lead_id;
$$;
revoke all on function public.first_response(timestamptz) from public, anon;
grant execute on function public.first_response(timestamptz) to authenticated;
