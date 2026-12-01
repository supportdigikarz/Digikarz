/**
 * Team notifications (bell) and customer update messages (outbox).
 *  • LIVE — tables notifications, outbound_messages, app_settings (supabase/phase5_alerts.sql).
 *            Messages are created by the database when a lead's status changes (only with consent).
 *  • DEMO — built from this browser's sample leads.
 */
import { LIVE, internals, statusOf, type Lead, type Status } from './store';

const { sb, ls, must, now } = internals;

export interface Notice { id: string; created_at: string; kind: 'new_lead' | 'assigned' | 'document' | 'task' | 'system'; lead_id?: string | null; title: string; body?: string | null; read_at?: string | null }
export type MsgStatus = 'pending' | 'sent' | 'manual_sent' | 'failed' | 'skipped';
export interface OutMsg { id: string; created_at: string; lead_id: string; event: Status; to_mobile?: string | null; to_email?: string | null; body: string; status: MsgStatus; channel?: string | null; error?: string | null; sent_at?: string | null; sent_by?: string | null; email_sent_at?: string | null }
export const MSG_STATUS: Record<MsgStatus, { label: string; cls: string }> = {
  pending: { label: 'To send', cls: 'bg-[#FFF1DC] text-[#8A4E12]' },
  manual_sent: { label: 'Sent on WhatsApp', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  sent: { label: 'Sent', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  failed: { label: 'Failed', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
  skipped: { label: 'Skipped', cls: 'bg-charcoal/5 text-charcoal/55' },
};
/** Statuses that can send the customer an update. */
export const ALERT_STATUSES: Status[] = ['new', 'docs_pending', 'sent_to_bank', 'approved', 'disbursed', 'rejected'];
const DEFAULT_ON: Status[] = ['new', 'docs_pending', 'sent_to_bank', 'approved', 'disbursed'];

const K = { notices: 'dk_notices', sentMsgs: 'dk_msgs_done', settings: 'dk_settings' };

/* ───────── bell ───────── */
export async function listNotices(): Promise<Notice[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('notifications').select('*').order('created_at', { ascending: false }).limit(60)) as Notice[]; }
  return ls.get<Notice[]>(K.notices, []);
}
export async function markRead(ids: string[]) {
  if (!ids.length) return;
  if (LIVE) { const c = await sb(); must(await c.from('notifications').update({ read_at: now() }).in('id', ids)); return; }
  ls.set(K.notices, ls.get<Notice[]>(K.notices, []).map((n) => (ids.includes(n.id) ? { ...n, read_at: now() } : n)));
}

/* ───────── customer messages ───────── */
const demoBody = (l: Lead) => {
  const first = l.name.split(' ')[0], card = l.product === 'card';
  const prod = ({ personal: 'personal loan', business: 'business loan', securities: 'loan against investments', card: 'credit card', other: 'enquiry' } as Record<string, string>)[l.product];
  return ({
    new: `Hi ${first}, thank you for choosing DigiKarz for your ${prod}. Your reference is ${l.ref}. Our team will call you soon.`,
    docs_pending: `Hi ${first}, to move your ${prod} application (${l.ref}) forward we need a few documents. Your DigiKarz advisor will share a secure upload link.`,
    sent_to_bank: `Hi ${first}, your ${prod} application ${l.ref} has been sent to ${l.lender || 'the lender'} for review.`,
    approved: `Good news ${first}! Your ${prod} application ${l.ref} has been ${card ? 'approved' : 'sanctioned'}${l.lender ? ' by ' + l.lender : ''}. Your DigiKarz advisor will guide you on the next steps.`,
    disbursed: card ? `Hi ${first}, your credit card (${l.ref}) has been issued. Thank you for choosing DigiKarz.` : `Hi ${first}, your ${prod} (${l.ref}) has been disbursed${l.disbursed_amount ? ` (Rs ${l.disbursed_amount.toLocaleString('en-IN')})` : ''}. Thank you for choosing DigiKarz.`,
    rejected: `Hi ${first}, ${l.lender || 'the lender'} could not approve your application ${l.ref} this time. Your DigiKarz advisor will call you to explain your options.`,
  } as Record<string, string>)[l.status];
};
export async function listOutbox(leads: Lead[]): Promise<OutMsg[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('outbound_messages').select('*').order('created_at', { ascending: false }).limit(500)) as OutMsg[]; }
  const done = ls.get<Record<string, { status: MsgStatus; sent_by?: string; sent_at?: string }>>(K.sentMsgs, {});
  const on = await getAlertStatuses();
  return leads.filter((l) => l.consent_comms && on.includes(l.status) && demoBody(l)).slice(0, 40)
    .map((l) => ({ id: 'm-' + l.id + '-' + l.status, created_at: l.updated_at, lead_id: l.id, event: l.status, to_mobile: l.mobile, to_email: l.email, body: demoBody(l)!, status: (done['m-' + l.id + '-' + l.status]?.status || 'pending') as MsgStatus, sent_by: done['m-' + l.id + '-' + l.status]?.sent_by, sent_at: done['m-' + l.id + '-' + l.status]?.sent_at }));
}
export async function setMsgStatus(m: OutMsg, status: 'manual_sent' | 'skipped' | 'pending', by: string) {
  const patch = { status, channel: status === 'manual_sent' ? 'whatsapp' : null, sent_at: status === 'pending' ? null : now(), sent_by: status === 'pending' ? null : by };
  if (LIVE) {
    const c = await sb(); must(await c.from('outbound_messages').update(patch).eq('id', m.id));
    if (status === 'manual_sent') await c.from('lead_activity').insert({ lead_id: m.lead_id, actor: by, kind: 'update', text: `WhatsApp update sent to customer (${statusOf(m.event).label})` });
    return;
  }
  const done = ls.get<Record<string, any>>(K.sentMsgs, {});
  if (status === 'pending') delete done[m.id]; else done[m.id] = { status, sent_by: by, sent_at: now() };
  ls.set(K.sentMsgs, done);
}
export const waLink = (m: OutMsg) => `https://wa.me/91${m.to_mobile}?text=${encodeURIComponent(m.body)}`;

/* ───────── settings ───────── */
export async function getAlertStatuses(): Promise<Status[]> {
  if (LIVE) { const c = await sb(); const r = await c.from('app_settings').select('value').eq('key', 'customer_alerts').maybeSingle(); return (r.data?.value?.statuses as Status[]) || DEFAULT_ON; }
  return ls.get<Record<string, any>>(K.settings, {}).customer_alerts || DEFAULT_ON;
}
export async function setAlertStatuses(s: Status[]) {
  if (LIVE) { const c = await sb(); must(await c.from('app_settings').upsert({ key: 'customer_alerts', value: { statuses: s }, updated_at: now() })); return; }
  ls.set(K.settings, { ...ls.get(K.settings, {}), customer_alerts: s });
}
export async function getEmailFrom(): Promise<string> {
  if (!LIVE) return ls.get<Record<string, any>>(K.settings, {}).email_from || '';
  const c = await sb(); const r = await c.from('app_settings').select('value').eq('key', 'email_from').maybeSingle(); return typeof r.data?.value === 'string' ? r.data.value : '';
}
export async function setEmailFrom(v: string) {
  const val = v.trim();
  if (val && !/^[^<>]*<?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?$/.test(val)) throw new Error('Use an address like: DigiKarz <updates@yourdomain.in>');
  if (LIVE) { const c = await sb(); if (val) must(await c.from('app_settings').upsert({ key: 'email_from', value: val, updated_at: now() })); else must(await c.from('app_settings').delete().eq('key', 'email_from')); return; }
  ls.set(K.settings, { ...ls.get(K.settings, {}), email_from: val });
}
