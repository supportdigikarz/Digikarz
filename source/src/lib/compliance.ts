/**
 * Compliance: consent records, grievance tickets and DPDP data requests.
 *  • LIVE — tables consents, grievances, data_requests (supabase/phase6_compliance.sql).
 *  • DEMO — this browser only.
 */
import { LIVE, internals, type Lead } from './store';
import { listDocs, deleteDoc } from './docs';

const { sb, ls, must, uid, now } = internals;

/* ───────── types ───────── */
export type ConsentPurpose = 'contact' | 'updates' | 'data_sharing';
export const PURPOSES: Record<ConsentPurpose, string> = { contact: 'Contact about the application', updates: 'Receive status updates', data_sharing: 'Share details with lending partners' };
export interface Consent { id: string; created_at: string; lead_id?: string | null; mobile: string; purpose: ConsentPurpose; granted: boolean; source: string; notice: string; recorded_by?: string | null }

export type GCat = 'service' | 'charges' | 'privacy' | 'harassment' | 'partner' | 'other';
export const G_CATS: Record<GCat, string> = { service: 'Service or delay', charges: 'Fees or charges', privacy: 'Privacy or misuse of data', harassment: 'Rude or harassing calls', partner: 'A DigiKarz partner / agent', other: 'Something else' };
export type GStatus = 'open' | 'in_progress' | 'resolved' | 'escalated' | 'closed';
export const G_STATUS: Record<GStatus, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'bg-[#FFF1DC] text-[#8A4E12]' },
  in_progress: { label: 'In progress', cls: 'bg-ice text-navy' },
  escalated: { label: 'Escalated', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
  resolved: { label: 'Resolved', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  closed: { label: 'Closed', cls: 'bg-charcoal/5 text-charcoal/60' },
};
export interface Grievance { id: string; ticket: string; created_at: string; updated_at: string; due_at: string; name: string; mobile: string; email?: string | null; lead_ref?: string | null; lead_id?: string | null; category: GCat; details: string; status: GStatus; assigned_to?: string | null; resolution?: string | null; resolved_at?: string | null }

export type DRKind = 'access' | 'correction' | 'deletion' | 'withdraw_consent';
export const DR_KINDS: Record<DRKind, string> = { access: 'A copy of my data', correction: 'Correct my data', deletion: 'Delete my data', withdraw_consent: 'Stop using my data / withdraw consent' };
export type DRStatus = 'open' | 'verifying' | 'done' | 'rejected';
export const DR_STATUS: Record<DRStatus, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'bg-[#FFF1DC] text-[#8A4E12]' },
  verifying: { label: 'Verifying identity', cls: 'bg-ice text-navy' },
  done: { label: 'Done', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  rejected: { label: 'Rejected', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
};
export interface DataRequest { id: string; ticket: string; created_at: string; updated_at: string; due_at: string; kind: DRKind; name: string; mobile: string; email?: string | null; details?: string | null; status: DRStatus; outcome?: string | null; handled_by?: string | null; done_at?: string | null }

const K = { consents: 'dk_consents', griev: 'dk_grievances', dr: 'dk_data_requests' };
const ticket = (p: string) => p + Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const in30 = () => new Date(Date.now() + 30 * 864e5).toISOString();
const rpcErr = (e: any) => new Error(String(e?.message || 'Something went wrong.').replace(/^.*?:\s*/, ''));

/* ───────── website (no login) ───────── */
export async function submitGrievance(p: { name: string; mobile: string; email?: string; lead_ref?: string; category: GCat; details: string }): Promise<string> {
  if (LIVE) { const c = await sb(); const r = await c.rpc('submit_grievance', { p }); if (r.error) throw rpcErr(r.error); return String(r.data); }
  const g: Grievance = { id: uid(), ticket: ticket('GR'), created_at: now(), updated_at: now(), due_at: in30(), status: 'open', ...p, email: p.email || null, lead_ref: p.lead_ref || null };
  ls.set(K.griev, [g, ...ls.get<Grievance[]>(K.griev, [])]); return g.ticket;
}
export async function trackGrievance(t: string, mobile: string) {
  if (LIVE) { const c = await sb(); const r = await c.rpc('track_grievance', { p_ticket: t, p_mobile: mobile }); if (r.error) throw rpcErr(r.error); return (r.data as any[])?.[0] ?? null; }
  const g = ls.get<Grievance[]>(K.griev, []).find((x) => x.ticket === t.trim().toUpperCase() && x.mobile === mobile);
  return g ? { ticket: g.ticket, status: g.status, created_at: g.created_at, due_at: g.due_at, resolution: ['resolved', 'closed'].includes(g.status) ? g.resolution : null } : null;
}
export async function submitDataRequest(p: { name: string; mobile: string; email?: string; kind: DRKind; details?: string }): Promise<string> {
  if (LIVE) { const c = await sb(); const r = await c.rpc('submit_data_request', { p }); if (r.error) throw rpcErr(r.error); return String(r.data); }
  const d: DataRequest = { id: uid(), ticket: ticket('DR'), created_at: now(), updated_at: now(), due_at: in30(), status: 'open', ...p, email: p.email || null, details: p.details || null };
  ls.set(K.dr, [d, ...ls.get<DataRequest[]>(K.dr, [])]); return d.ticket;
}

/* ───────── admin ───────── */
export async function listGrievances(): Promise<Grievance[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('grievances').select('*').order('created_at', { ascending: false }).limit(1000)) as Grievance[]; }
  return ls.get<Grievance[]>(K.griev, []);
}
export async function updateGrievance(id: string, patch: Partial<Grievance>) {
  const p = { ...patch, resolved_at: patch.status && ['resolved', 'closed'].includes(patch.status) ? patch.resolved_at || now() : patch.status ? null : undefined };
  if (p.resolved_at === undefined) delete p.resolved_at;
  if (LIVE) { const c = await sb(); must(await c.from('grievances').update(p).eq('id', id)); return; }
  ls.set(K.griev, ls.get<Grievance[]>(K.griev, []).map((g) => (g.id === id ? { ...g, ...p, updated_at: now() } as Grievance : g)));
}
export async function listDataRequests(): Promise<DataRequest[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('data_requests').select('*').order('created_at', { ascending: false }).limit(1000)) as DataRequest[]; }
  return ls.get<DataRequest[]>(K.dr, []);
}
export async function updateDataRequest(id: string, patch: Partial<DataRequest>, by: string) {
  const p = { ...patch, handled_by: by, done_at: patch.status === 'done' || patch.status === 'rejected' ? now() : null };
  if (LIVE) { const c = await sb(); must(await c.from('data_requests').update(p).eq('id', id)); return; }
  ls.set(K.dr, ls.get<DataRequest[]>(K.dr, []).map((d) => (d.id === id ? { ...d, ...p, updated_at: now() } : d)));
}
/** Consent history for a lead, or for everyone with a mobile number. */
export async function listConsents(q: { leadId?: string; mobile?: string }): Promise<Consent[]> {
  if (LIVE) {
    const c = await sb(); let x = c.from('consents').select('*').order('created_at', { ascending: false }).limit(200);
    if (q.leadId) x = x.eq('lead_id', q.leadId); if (q.mobile) x = x.eq('mobile', q.mobile);
    return must(await x) as Consent[];
  }
  const leads = ls.get<Lead[]>('dk_leads', []);
  const saved = ls.get<Consent[]>(K.consents, []);
  const base: Consent[] = leads.flatMap((l) => (['contact', 'data_sharing', 'updates'] as ConsentPurpose[]).map((p) => ({ id: l.id + p, created_at: l.created_at, lead_id: l.id, mobile: l.mobile, purpose: p, granted: p === 'updates' ? !!l.consent_comms || saved.some((s) => s.lead_id === l.id && s.purpose === 'updates') : true, source: l.source === 'partner' ? 'partner' : l.source === 'manual' ? 'team' : 'website', notice: 'v1', recorded_by: 'website' })));
  return [...saved, ...base].filter((c) => (!q.leadId || c.lead_id === q.leadId) && (!q.mobile || c.mobile === q.mobile)).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
/** Demo only: in LIVE mode the database records consent changes itself when "OK to send updates" changes. */
export function demoRecordConsent(l: Lead, granted: boolean, by: string) {
  if (LIVE) return;
  ls.set(K.consents, [{ id: uid(), created_at: now(), lead_id: l.id, mobile: l.mobile, purpose: 'updates' as ConsentPurpose, granted, source: 'team', notice: 'v1', recorded_by: by }, ...ls.get<Consent[]>(K.consents, [])]);
}
/** Erase a customer's personal data (DPDP deletion): documents first, then the lead's personal fields. */
export async function eraseLead(l: Lead, reason: string, actor: string) {
  const docs = await listDocs(l.id);
  for (const d of docs) await deleteDoc(d, actor);
  if (LIVE) { const c = await sb(); const r = await c.rpc('erase_lead_personal_data', { p_lead: l.id, p_reason: reason }); if (r.error) throw rpcErr(r.error); return; }
  ls.set('dk_leads', ls.get<Lead[]>('dk_leads', []).map((x) => (x.id === l.id ? { ...x, name: 'Erased customer', mobile: '6000000000', email: null, pincode: null, city: null, employer: null, business_name: null, income: null, purpose: null, message: null, consent_comms: false, follow_up: null } : x)));
}
export const overdue = (due: string, done: boolean) => !done && new Date(due) < new Date();
export const daysLeft = (due: string) => Math.ceil((+new Date(due) - Date.now()) / 864e5);
