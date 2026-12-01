/**
 * Tasks, reminders and the "call new leads within X minutes" target (SLA).
 *  • LIVE — tables tasks and app_settings (supabase/phase4_tasks.sql).
 *  • DEMO — this browser only.
 */
import { LIVE, internals, type Lead, type Member } from './store';

const { sb, ls, must, uid, now } = internals;

export type Priority = 'low' | 'normal' | 'high';
export const PRIORITY: Record<Priority, { label: string; cls: string }> = {
  low: { label: 'Low', cls: 'bg-charcoal/5 text-charcoal/60' },
  normal: { label: 'Normal', cls: 'bg-ice text-navy' },
  high: { label: 'High', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
};
export interface Task {
  id: string; created_at: string; created_by?: string | null; assigned_to: string; lead_id?: string | null;
  title: string; notes?: string | null; due_at: string; priority: Priority; status: 'open' | 'done' | 'cancelled';
  done_at?: string | null; done_by?: string | null;
}
export const QUICK_TASKS = ['Call the customer', 'Follow up on documents', 'Log file with the bank', 'Check sanction status', 'Collect missing details', 'Share offer with customer'];

const K = { tasks: 'dk_tasks', settings: 'dk_settings' };

/* ───────── tasks ───────── */
export async function listTasks(): Promise<Task[]> {
  if (LIVE) { const c = await internals.sb(); return must(await c.from('tasks').select('*').neq('status', 'cancelled').order('due_at').limit(3000)) as Task[]; }
  return ls.get<Task[]>(K.tasks, []).filter((t) => t.status !== 'cancelled').sort((a, b) => a.due_at.localeCompare(b.due_at));
}
export async function saveTask(t: Partial<Task> & { title: string; assigned_to: string; due_at: string }, me: Member) {
  const row = { title: t.title.trim(), notes: t.notes?.trim() || null, assigned_to: t.assigned_to, lead_id: t.lead_id || null, due_at: t.due_at, priority: t.priority || 'normal' };
  if (LIVE) {
    const c = await sb();
    if (t.id) must(await c.from('tasks').update(row).eq('id', t.id));
    else must(await c.from('tasks').insert({ ...row, created_by: me.id }));
    if (!t.id && row.lead_id) await c.from('lead_activity').insert({ lead_id: row.lead_id, actor: me.name, kind: 'update', text: `Task added: ${row.title}` });
    return;
  }
  const all = ls.get<Task[]>(K.tasks, []);
  ls.set(K.tasks, t.id ? all.map((x) => (x.id === t.id ? { ...x, ...row } : x)) : [...all, { ...row, id: uid(), created_at: now(), created_by: me.id, status: 'open' } as Task]);
}
export async function setTaskStatus(t: Task, status: Task['status'], me: Member) {
  const patch = { status, done_at: status === 'done' ? now() : null, done_by: status === 'done' ? me.name : null };
  if (LIVE) {
    const c = await sb(); must(await c.from('tasks').update(patch).eq('id', t.id));
    if (status === 'done' && t.lead_id) await c.from('lead_activity').insert({ lead_id: t.lead_id, actor: me.name, kind: 'update', text: `Task done: ${t.title}` });
    return;
  }
  ls.set(K.tasks, ls.get<Task[]>(K.tasks, []).map((x) => (x.id === t.id ? { ...x, ...patch } : x)));
}
export async function deleteTask(t: Task) {
  if (LIVE) { const c = await sb(); must(await c.from('tasks').delete().eq('id', t.id)); return; }
  ls.set(K.tasks, ls.get<Task[]>(K.tasks, []).filter((x) => x.id !== t.id));
}

/* ───────── when is a task due? ───────── */
const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export type When = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'done';
export function whenOf(t: Task): When {
  if (t.status === 'done') return 'done';
  const due = new Date(t.due_at), s = startOfDay();
  if (due < new Date()) return 'overdue';
  if (due < new Date(+s + 864e5)) return 'today';
  if (due < new Date(+s + 2 * 864e5)) return 'tomorrow';
  if (due < new Date(+s + 7 * 864e5)) return 'week';
  return 'later';
}
export const WHEN_LABEL: Record<When, string> = { overdue: 'Overdue', today: 'Today', tomorrow: 'Tomorrow', week: 'This week', later: 'Later', done: 'Done' };
/** Default due time for a new task: next round hour, or 10:00 tomorrow after 6 pm. */
export function defaultDue(): string {
  const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1);
  if (d.getHours() >= 19 || d.getHours() < 9) { d.setDate(d.getDate() + (d.getHours() >= 19 ? 1 : 0)); d.setHours(10); }
  return toLocalInput(d.toISOString());
}
/** ISO → value for <input type="datetime-local"> in the viewer's time zone, and back. */
export const toLocalInput = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
export const fromLocalInput = (v: string) => new Date(v).toISOString();

/* ───────── response-time target (SLA) ───────── */
export async function getSla(): Promise<number> {
  if (LIVE) {
    const c = await sb(); const r = await c.from('app_settings').select('value').eq('key', 'sla_minutes').maybeSingle();
    return Number(r.data?.value) || 60;
  }
  return ls.get<Record<string, any>>(K.settings, {}).sla_minutes || 60;
}
export async function setSla(minutes: number) {
  const v = Math.max(5, Math.min(1440, Math.round(minutes)));
  if (LIVE) { const c = await sb(); must(await c.from('app_settings').upsert({ key: 'sla_minutes', value: v, updated_at: now() })); return; }
  ls.set(K.settings, { ...ls.get(K.settings, {}), sla_minutes: v });
}
/** A new lead nobody has acted on yet, waiting longer than the target. */
export const slaLate = (l: Lead, sla: number) => l.status === 'new' && Date.now() - +new Date(l.created_at) > sla * 6e4;
export const waited = (iso: string) => {
  const m = Math.floor((Date.now() - +new Date(iso)) / 6e4);
  return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`;
};
/** Average minutes from lead to first action by the team, for leads in a list (LIVE: from the database). */
export async function firstResponse(): Promise<Record<string, string>> {
  if (LIVE) { const c = await sb(); const rows = must(await c.rpc('first_response')) as { lead_id: string; first_at: string }[]; return Object.fromEntries(rows.map((r) => [r.lead_id, r.first_at])); }
  const acts = ls.get<any[]>('dk_activity', []).filter((a) => ['status', 'call', 'note', 'assign'].includes(a.kind) && !['Website', 'Customer', 'System'].includes(a.actor));
  const out: Record<string, string> = {}; acts.forEach((a) => { if (!out[a.lead_id] || a.created_at < out[a.lead_id]) out[a.lead_id] = a.created_at; }); return out;
}

/* ───────── desktop reminders (browser notifications) ───────── */
const NOTIFIED = 'dk_notified';
export const canNotify = () => typeof Notification !== 'undefined';
export const notifyOn = () => canNotify() && Notification.permission === 'granted';
export async function askNotify() { if (!canNotify()) return false; return (await Notification.requestPermission()) === 'granted'; }
/** Shows a desktop notification once per task when it falls due (only while the admin panel is open). */
export function remind(tasks: Task[], meId: string) {
  if (!notifyOn()) return;
  const seen = new Set(ls.get<string[]>(NOTIFIED, []));
  const due = tasks.filter((t) => t.status === 'open' && t.assigned_to === meId && new Date(t.due_at) <= new Date() && !seen.has(t.id));
  due.slice(0, 3).forEach((t) => { try { new Notification('DigiKarz task due', { body: t.title, tag: t.id }); } catch { /* ignore */ } seen.add(t.id); });
  if (due.length) ls.set(NOTIFIED, [...seen].slice(-500));
}
