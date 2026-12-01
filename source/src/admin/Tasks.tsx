import { useMemo, useState } from 'react';
import { Plus, Check, Trash2, Pencil, Loader2, Bell, ChevronLeft, ChevronRight, CalendarDays, ListChecks, Users, RotateCcw } from 'lucide-react';
import { Link } from '../lib/router';
import { can, statusOf, type Lead } from '../lib/store';
import { saveTask, setTaskStatus, deleteTask, whenOf, defaultDue, toLocalInput, fromLocalInput, askNotify, notifyOn, canNotify, WHEN_LABEL, PRIORITY, QUICK_TASKS, type Task, type Priority, type When } from '../lib/tasks';
import { useAdmin, Panel, Modal, btnPrimary, btnGhost, sel, dateTime } from './ui';

const fmtDue = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function TasksPage({ view }: { view?: string }) {
  const { me, team, tasks, leads } = useAdmin();
  const v = view === 'calendar' ? 'calendar' : view === 'team' && can(me, 'all_leads') ? 'team' : 'mine';
  const [edit, setEdit] = useState<Partial<Task> | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [notify, setNotify] = useState(notifyOn());
  const mine = tasks.filter((t) => t.assigned_to === me.id);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-bold md:text-[28px]">Tasks</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-charcoal/10">
            {([['mine', 'My tasks', ListChecks], ['calendar', 'Calendar', CalendarDays], ...(can(me, 'all_leads') ? [['team', 'Team', Users]] : [])] as [string, string, any][]).map(([id, label, I]) => (
              <Link key={id} to={id === 'mine' ? 'admin/tasks' : `admin/tasks/${id}`} className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13.5px] font-semibold ${v === id ? 'bg-navy text-ivory' : 'text-charcoal/65'}`}><I className="size-4" />{label}</Link>
            ))}
          </div>
          <button className={btnPrimary} onClick={() => setEdit({ assigned_to: me.id, due_at: fromLocalInput(defaultDue()), priority: 'normal' })}><Plus className="size-4" />New task</button>
        </div>
      </div>
      {canNotify() && !notify && <p className="flex flex-wrap items-center gap-2 rounded-2xl bg-ice px-4 py-2.5 text-[13.5px] text-navy"><Bell className="size-4" />Get a pop-up on this computer when one of your tasks is due (while the admin panel is open).
        <button className="font-semibold underline" onClick={async () => setNotify(await askNotify())}>Turn on reminders</button></p>}
      {v === 'mine' && <TaskList tasks={mine} leads={leads} showDone={showDone} onDone={setShowDone} onEdit={setEdit} empty="No tasks yet. Add one, or add tasks from a lead’s page." />}
      {v === 'team' && <TeamTasks tasks={tasks} onEdit={setEdit} />}
      {v === 'calendar' && <Calendar tasks={can(me, 'all_leads') ? tasks : mine} leads={leads} onEdit={setEdit} />}
      <TaskModal t={edit} onClose={() => setEdit(null)} />
      {team.length === 0 && null}
    </div>
  );
}

/** Grouped list: Overdue / Today / Tomorrow / This week / Later (+ Done). */
export function TaskList({ tasks, leads, showDone, onDone, onEdit, empty, compact }: { tasks: Task[]; leads: Lead[]; showDone: boolean; onDone: (v: boolean) => void; onEdit: (t: Task) => void; empty: string; compact?: boolean }) {
  const groups = useMemo(() => {
    const order: When[] = ['overdue', 'today', 'tomorrow', 'week', 'later', ...(showDone ? ['done' as When] : [])];
    return order.map((w) => ({ w, items: tasks.filter((t) => whenOf(t) === w).sort((a, b) => (w === 'done' ? (b.done_at || '').localeCompare(a.done_at || '') : a.due_at.localeCompare(b.due_at))).slice(0, w === 'done' ? 30 : 500) })).filter((g) => g.items.length);
  }, [tasks, showDone]);
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  return (
    <div className="grid gap-3">
      {groups.length === 0 && <Panel><p className="text-[14px] text-charcoal/60">{empty}</p></Panel>}
      {groups.map((g) => (
        <section key={g.w}>
          <h2 className={`mb-1.5 text-[13px] font-bold uppercase tracking-wide ${g.w === 'overdue' ? 'text-[#A2381F]' : 'text-charcoal/55'}`}>{WHEN_LABEL[g.w]} · {g.items.length}</h2>
          <ul className="grid gap-1.5">{g.items.map((t) => <TaskRow key={t.id} t={t} lead={leads.find((l) => l.id === t.lead_id)} onEdit={onEdit} compact={compact} />)}</ul>
        </section>
      ))}
      {doneCount > 0 && <button className="justify-self-start text-[13px] font-semibold text-sapphire" onClick={() => onDone(!showDone)}>{showDone ? 'Hide done tasks' : `Show done tasks (${doneCount})`}</button>}
    </div>
  );
}

function TaskRow({ t, lead, onEdit, compact }: { t: Task; lead?: Lead; onEdit: (t: Task) => void; compact?: boolean }) {
  const { me, team, reloadTasks, toast } = useAdmin();
  const [busy, setBusy] = useState(false);
  const done = t.status === 'done', w = whenOf(t);
  const who = team.find((m) => m.id === t.assigned_to)?.name;
  const toggle = async () => { setBusy(true); await setTaskStatus(t, done ? 'open' : 'done', me); await reloadTasks(); setBusy(false); toast(done ? 'Task reopened' : 'Task done'); };
  return (
    <li className={`flex items-start gap-3 rounded-2xl bg-white px-3.5 py-3 shadow-soft ring-1 ring-charcoal/5 ${done ? 'opacity-60' : ''}`}>
      <button onClick={toggle} disabled={busy} aria-label={done ? 'Mark not done' : 'Mark done'} className={`mt-0.5 grid size-6 flex-none place-items-center rounded-full ring-2 ${done ? 'bg-[#2F7D6B] text-white ring-[#2F7D6B]' : 'ring-charcoal/25 hover:ring-navy'}`}>
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : done ? <Check className="size-3.5" /> : null}</button>
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${done ? 'line-through' : ''}`}>{t.title} {t.priority !== 'normal' && <span className={`ml-1 rounded-full px-2 py-0.5 align-middle text-[11px] font-bold ${PRIORITY[t.priority].cls}`}>{PRIORITY[t.priority].label}</span>}</p>
        <p className="text-[12.5px] text-charcoal/60">
          <span className={w === 'overdue' ? 'font-semibold text-[#A2381F]' : ''}>{done ? `Done ${t.done_at ? dateTime(t.done_at) : ''}` : `Due ${fmtDue(t.due_at)}`}</span>
          {!compact && lead && <> · <Link to={`admin/lead/${lead.id}`} className="font-semibold text-sapphire hover:underline">{lead.name}</Link> <span className="text-charcoal/45">({statusOf(lead.status).label})</span></>}
          {who && t.assigned_to !== me.id && <> · {who}</>}
        </p>
        {t.notes && <p className="mt-0.5 text-[12.5px] text-charcoal/70 [overflow-wrap:anywhere]">{t.notes}</p>}
      </div>
      {!done && <button className="grid size-8 place-items-center rounded-full text-charcoal/50 hover:bg-ice hover:text-navy" aria-label="Edit task" onClick={() => onEdit(t)}><Pencil className="size-4" /></button>}
      {done && <button className="grid size-8 place-items-center rounded-full text-charcoal/50 hover:bg-ice" aria-label="Reopen" onClick={toggle}><RotateCcw className="size-4" /></button>}
    </li>
  );
}

function TeamTasks({ tasks, onEdit }: { tasks: Task[]; onEdit: (t: Task) => void }) {
  const { team, leads } = useAdmin();
  const [who, setWho] = useState('');
  const open = tasks.filter((t) => t.status === 'open');
  const rows = team.filter((m) => m.active).map((m) => { const mine = open.filter((t) => t.assigned_to === m.id); return { m, total: mine.length, overdue: mine.filter((t) => whenOf(t) === 'overdue').length, today: mine.filter((t) => whenOf(t) === 'today').length }; });
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{rows.map(({ m, total, overdue, today }) => (
        <button key={m.id} onClick={() => setWho(who === m.id ? '' : m.id)} className={`rounded-[20px] bg-white p-4 text-left shadow-soft ring-1 ${who === m.id ? 'ring-navy' : 'ring-charcoal/5'}`}>
          <p className="truncate font-semibold">{m.name}</p>
          <p className="mt-1 text-[13px] text-charcoal/60"><b className="text-charcoal">{total}</b> open · <span className={overdue ? 'font-semibold text-[#A2381F]' : ''}>{overdue} overdue</span> · {today} today</p>
        </button>
      ))}</div>
      <TaskList tasks={open.filter((t) => !who || t.assigned_to === who)} leads={leads} showDone={false} onDone={() => {}} onEdit={onEdit} empty="No open tasks." />
    </>
  );
}

function Calendar({ tasks, leads, onEdit }: { tasks: Task[]; leads: Lead[]; onEdit: (t: Task) => void }) {
  const [m, setM] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [pick, setPick] = useState<string | null>(null);
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const start = new Date(m); start.setDate(1 - ((m.getDay() + 6) % 7)); // weeks start Monday
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  const tday = key(new Date());
  const byDay = (k: string) => ({
    tasks: tasks.filter((t) => t.status === 'open' && key(new Date(t.due_at)) === k),
    follow: leads.filter((l) => l.follow_up === k && statusOf(l.status).open),
  });
  const sel_ = pick ? byDay(pick) : null;
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
      <Panel title={m.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })} action={<div className="flex gap-1">
        <button className="grid size-9 place-items-center rounded-full ring-1 ring-charcoal/15" aria-label="Previous month" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() - 1, 1))}><ChevronLeft className="size-4" /></button>
        <button className="rounded-full px-3 text-[13px] font-semibold ring-1 ring-charcoal/15" onClick={() => { const d = new Date(); setM(new Date(d.getFullYear(), d.getMonth(), 1)); setPick(tday); }}>Today</button>
        <button className="grid size-9 place-items-center rounded-full ring-1 ring-charcoal/15" aria-label="Next month" onClick={() => setM(new Date(m.getFullYear(), m.getMonth() + 1, 1))}><ChevronRight className="size-4" /></button></div>}>
        <div className="grid grid-cols-7 gap-1 text-center text-[11.5px] font-semibold uppercase text-charcoal/45">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">{days.map((d) => {
          const k = key(d), x = byDay(k), out = d.getMonth() !== m.getMonth(), past = k < tday;
          return (
            <button key={k} onClick={() => setPick(k)} className={`flex min-h-[74px] flex-col items-start rounded-xl p-1.5 text-left ring-1 transition ${pick === k ? 'ring-navy' : 'ring-charcoal/5'} ${out ? 'bg-transparent opacity-45' : 'bg-white'} hover:ring-navy/40`}>
              <span className={`grid size-6 place-items-center rounded-full text-[12.5px] font-semibold ${k === tday ? 'bg-navy text-white' : ''}`}>{d.getDate()}</span>
              {x.tasks.length > 0 && <span className={`mt-auto w-full truncate rounded px-1 text-[11px] font-semibold ${past ? 'bg-[#FBE6E3] text-[#A2381F]' : 'bg-ice text-navy'}`}>{x.tasks.length} task{x.tasks.length > 1 ? 's' : ''}</span>}
              {x.follow.length > 0 && <span className={`mt-0.5 w-full truncate rounded px-1 text-[11px] font-semibold ${past ? 'bg-[#FBE6E3] text-[#A2381F]' : 'bg-charcoal/[.07] text-charcoal/70'}`}>{x.follow.length} follow-up{x.follow.length > 1 ? 's' : ''}</span>}
            </button>
          );
        })}</div>
        <p className="mt-2 text-[12px] text-charcoal/55">Blue: tasks. Grey: lead follow-up dates. Red: missed.</p>
      </Panel>
      <Panel title={pick ? new Date(pick).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Pick a day'}>
        {!sel_ ? <p className="text-[14px] text-charcoal/60">Tap a day to see its tasks and follow-ups.</p> : <div className="grid gap-3">
          {sel_.tasks.length === 0 && sel_.follow.length === 0 && <p className="text-[14px] text-charcoal/60">Nothing planned.</p>}
          {sel_.tasks.length > 0 && <ul className="grid gap-1.5">{sel_.tasks.map((t) => <TaskRow key={t.id} t={t} lead={leads.find((l) => l.id === t.lead_id)} onEdit={onEdit} />)}</ul>}
          {sel_.follow.length > 0 && <div><p className="mb-1 text-[12px] font-bold uppercase tracking-wide text-charcoal/50">Lead follow-ups</p>
            <ul className="grid gap-1">{sel_.follow.map((l) => <li key={l.id}><Link to={`admin/lead/${l.id}`} className="flex items-center justify-between rounded-xl bg-ivory px-3 py-2 text-[13.5px] font-semibold hover:bg-ice">{l.name}<span className="text-[12px] font-normal text-charcoal/55">{statusOf(l.status).label}</span></Link></li>)}</ul></div>}
        </div>}
      </Panel>
    </div>
  );
}

/** Add / edit a task. Agents can only assign to themselves. */
export function TaskModal({ t, onClose }: { t: Partial<Task> | null; onClose: () => void }) {
  const { me, team, leads, reloadTasks, toast } = useAdmin();
  const [f, setF] = useState<Partial<Task>>({}); const [due, setDue] = useState('');
  const [last, setLast] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  if (t && last !== (t.id ?? 'new' + (t.lead_id || ''))) { setLast(t.id ?? 'new' + (t.lead_id || '')); setF({ ...t }); setDue(t.due_at ? toLocalInput(t.due_at) : defaultDue()); setErr(''); }
  const close = () => { setLast(null); onClose(); };
  const lead = leads.find((l) => l.id === f.lead_id);
  return (
    <Modal open={!!t} onClose={close} title={t?.id ? 'Edit task' : 'New task'}>
      <form noValidate className="grid gap-3" onSubmit={async (e) => {
        e.preventDefault();
        if (!f.title || f.title.trim().length < 2) { setErr('Write what needs to be done.'); return; }
        if (!due) { setErr('Pick when it is due.'); return; }
        setBusy(true); setErr('');
        try { await saveTask({ ...f, title: f.title!, assigned_to: f.assigned_to || me.id, due_at: fromLocalInput(due) }, me); await reloadTasks(); close(); toast(t?.id ? 'Task updated' : 'Task added'); }
        catch (x: any) { setErr(x.message); }
        setBusy(false);
      }}>
        <div><label className="label" htmlFor="tk-t">What needs to be done</label><input id="tk-t" className={sel} maxLength={160} value={f.title || ''} onChange={(e) => setF({ ...f, title: e.target.value })} />
          {!t?.id && <div className="mt-2 flex flex-wrap gap-1.5">{QUICK_TASKS.map((q) => <button type="button" key={q} onClick={() => setF({ ...f, title: q })} className="rounded-full bg-white px-2.5 py-1 text-[12px] ring-1 ring-charcoal/15 hover:ring-navy/40">{q}</button>)}</div>}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="tk-d">Due</label><input id="tk-d" type="datetime-local" className={sel} value={due} onChange={(e) => setDue(e.target.value)} />
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[12px]">{[['In 1 hour', 1], ['Tomorrow 10am', 0], ['In 3 days', 72]].map(([l, h]) => <button type="button" key={l as string} className="font-semibold text-sapphire" onClick={() => { const d = new Date(); if (h === 0) { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); } else { d.setMinutes(0, 0, 0); d.setHours(d.getHours() + (h as number)); } setDue(toLocalInput(d.toISOString())); }}>{l}</button>)}</div></div>
          <div><label className="label" htmlFor="tk-p">Priority</label><select id="tk-p" className={sel} value={f.priority || 'normal'} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        </div>
        {can(me, 'assign') && <div><label className="label" htmlFor="tk-a">Assigned to</label><select id="tk-a" className={sel} value={f.assigned_to || me.id} onChange={(e) => setF({ ...f, assigned_to: e.target.value })}>{team.filter((m) => m.active || m.id === f.assigned_to).map((m) => <option key={m.id} value={m.id}>{m.id === me.id ? `${m.name} (me)` : m.name}</option>)}</select></div>}
        <div><label className="label" htmlFor="tk-l">Lead (optional)</label>
          <select id="tk-l" className={sel} value={f.lead_id || ''} onChange={(e) => setF({ ...f, lead_id: e.target.value || null })}><option value="">No lead</option>{(lead ? [lead, ...leads.filter((l) => l.id !== lead.id)] : leads).filter((l) => statusOf(l.status).open || l.id === f.lead_id).slice(0, 300).map((l) => <option key={l.id} value={l.id}>{l.name} · {l.ref}</option>)}</select></div>
        <div><label className="label" htmlFor="tk-n">Notes (optional)</label><textarea id="tk-n" className="field !rounded-xl" rows={2} maxLength={2000} value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        {err && <p className="err">{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimary} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : t?.id ? 'Save' : 'Add task'}</button>
          {t?.id && <button type="button" className={btnGhost} onClick={async () => { if (!window.confirm('Delete this task?')) return; await deleteTask(t as Task); await reloadTasks(); close(); toast('Task deleted'); }}><Trash2 className="size-4" />Delete</button>}
        </div>
      </form>
    </Modal>
  );
}

/** Small task box on a lead's page. */
export function LeadTasks({ lead }: { lead: Lead }) {
  const { me, tasks, leads } = useAdmin();
  const [edit, setEdit] = useState<Partial<Task> | null>(null);
  const [showDone, setShowDone] = useState(false);
  const mine = tasks.filter((t) => t.lead_id === lead.id);
  return (
    <Panel title={`Tasks${mine.filter((t) => t.status === 'open').length ? ` · ${mine.filter((t) => t.status === 'open').length} open` : ''}`} action={<button className="inline-flex items-center gap-1 text-[13px] font-semibold text-sapphire" onClick={() => setEdit({ lead_id: lead.id, assigned_to: lead.assigned_to && can(me, 'assign') ? lead.assigned_to : me.id, due_at: fromLocalInput(defaultDue()), priority: 'normal' })}><Plus className="size-4" />Add task</button>}>
      <TaskList tasks={mine} leads={leads} showDone={showDone} onDone={setShowDone} onEdit={setEdit} empty="No tasks for this lead." compact />
      <TaskModal t={edit} onClose={() => setEdit(null)} />
    </Panel>
  );
}
