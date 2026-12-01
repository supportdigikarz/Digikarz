/**
 * DSA business layer: partners (connectors / sub-DSAs), lenders, payout grid, commissions,
 * audit log and the partner portal.
 *
 *  • LIVE — Supabase (tables + rules in supabase/phase1_partners_commissions.sql).
 *            Commissions are created by the database when a lead becomes Disbursed.
 *  • DEMO — this browser only, with clearly fake sample data.
 */
import { LIVE, internals, demoHooks, PRODUCTS, type Lead, type Member, type Product, type Status } from './store';

const { sb, ls, must, uid, now } = internals;

/* ───────── types ───────── */
export type PartnerKind = 'connector' | 'sub_dsa' | 'referral';
export const PARTNER_KINDS: Record<PartnerKind, string> = { connector: 'Connector', sub_dsa: 'Sub-DSA', referral: 'Referral partner' };
export type PartnerStatus = 'pending' | 'active' | 'suspended';
export const PARTNER_STATUS: Record<PartnerStatus, { label: string; cls: string }> = {
  pending: { label: 'KYC pending', cls: 'bg-[#FFF1DC] text-[#8A4E12]' },
  active: { label: 'Active', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  suspended: { label: 'Suspended', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
};
export interface Partner {
  id: string; created_at: string; name: string; firm_name?: string | null; kind: PartnerKind;
  mobile?: string | null; email?: string | null; city?: string | null;
  pan?: string | null; gstin?: string | null; bank_name?: string | null; bank_account?: string | null; ifsc?: string | null;
  payout_pct: number; status: PartnerStatus; notes?: string | null;
}

export type LenderKind = 'bank' | 'nbfc' | 'fintech';
export const LENDER_KINDS: Record<LenderKind, string> = { bank: 'Bank', nbfc: 'NBFC', fintech: 'Fintech' };
export interface Lender { id: string; created_at: string; name: string; kind: LenderKind; active: boolean }
export interface PayoutRule { id: string; lender_id: string; product: Product; rate_pct: number; flat_amount: number; updated_at?: string }

export type LenderStatus = 'expected' | 'invoiced' | 'received' | 'disputed';
export const LENDER_STATUS: Record<LenderStatus, { label: string; cls: string }> = {
  expected: { label: 'Expected', cls: 'bg-ice text-navy' },
  invoiced: { label: 'Invoiced', cls: 'bg-[#EEE8FA] text-[#5B3FA8]' },
  received: { label: 'Received', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  disputed: { label: 'Disputed', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
};
export type PayStatus = 'none' | 'pending' | 'approved' | 'paid' | 'on_hold';
export const PAY_STATUS: Record<PayStatus, { label: string; cls: string }> = {
  none: { label: 'No partner', cls: 'bg-charcoal/5 text-charcoal/55' },
  pending: { label: 'Pending', cls: 'bg-[#FFF1DC] text-[#8A4E12]' },
  approved: { label: 'Approved', cls: 'bg-ice text-navy' },
  paid: { label: 'Paid', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  on_hold: { label: 'On hold', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
};
export interface Commission {
  id: string; created_at: string; updated_at: string; lead_id: string;
  lender?: string | null; product?: Product | null; disbursed_amount?: number | null; disbursed_on: string;
  rate_pct: number; flat_amount: number; commission_amount: number;
  lender_status: LenderStatus; invoice_no?: string | null; received_amount?: number | null; received_on?: string | null;
  partner_id?: string | null; partner_pct: number; partner_amount: number; partner_status: PayStatus;
  paid_on?: string | null; payout_ref?: string | null; manual: boolean; notes?: string | null;
}
export interface AuditEntry { id: number; at: string; actor: string; table_name: string; row_id?: string | null; action: 'insert' | 'update' | 'delete'; changes: Record<string, any> | null }

/* partner portal views (only what a partner is allowed to see) */
export interface PartnerMe { id: string; name: string; firm_name?: string | null; kind: PartnerKind; mobile?: string | null; email?: string | null; city?: string | null; payout_pct: number; status: PartnerStatus; pan_last4?: string | null; bank_last4?: string | null; ifsc?: string | null; created_at: string }
export interface PartnerLead { id: string; ref: string; created_at: string; updated_at: string; product: Product; name: string; mobile_last4: string; city?: string | null; amount?: number | null; card_name?: string | null; status: Status; lender?: string | null; sanctioned_amount?: number | null; disbursed_amount?: number | null }
export interface PartnerEarning { ref: string; name: string; product: Product; lender?: string | null; disbursed_amount?: number | null; disbursed_on: string; partner_pct: number; partner_amount: number; partner_status: PayStatus; paid_on?: string | null; payout_ref?: string | null }

/* ───────── checks used by the forms ───────── */
export const isPAN = (v: string) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v);
export const isGSTIN = (v: string) => /^[0-9]{2}[A-Z0-9]{13}$/.test(v);
export const isIFSC = (v: string) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v);
export const isAccount = (v: string) => /^[0-9]{6,20}$/.test(v);
export const mask = (v?: string | null, keep = 4) => (v ? '•'.repeat(Math.max(0, v.length - keep)) + v.slice(-keep) : '—');

/* ───────── demo storage ───────── */
const D = { partners: 'dk_partners', lenders: 'dk_lenders', rules: 'dk_rules', comm: 'dk_comm', audit: 'dk_audit', seeded: 'dk_dsa_seeded_v1' };
const LEADS = 'dk_leads', TEAM = 'dk_team', ME = 'dk_me';

export function seedDsa() {
  if (LIVE || ls.get(D.seeded, false)) return;
  const partners: Partner[] = [
    { id: 'p-1', created_at: now(), name: 'Sample Connector One', firm_name: 'Sample Finserv', kind: 'connector', mobile: '9000011111', email: 'connector1@example.com', city: 'Surat', pan: 'ABCDE1234F', gstin: null, bank_name: 'Sample Bank', bank_account: '000111222333', ifsc: 'SBIN0000001', payout_pct: 0.5, status: 'active', notes: null },
    { id: 'p-2', created_at: now(), name: 'Sample Sub-DSA Two', firm_name: 'Demo Loans Hub', kind: 'sub_dsa', mobile: '9000022222', email: 'subdsa2@example.com', city: 'Ahmedabad', pan: 'PQRSX6789K', gstin: '24PQRSX6789K1Z5', bank_name: 'Sample Bank', bank_account: '444555666777', ifsc: 'HDFC0000002', payout_pct: 0.75, status: 'active', notes: null },
    { id: 'p-3', created_at: now(), name: 'Sample Referral Three', firm_name: null, kind: 'referral', mobile: '9000033333', email: null, city: 'Mumbai', pan: null, gstin: null, bank_name: null, bank_account: null, ifsc: null, payout_pct: 0.25, status: 'pending', notes: 'PAN and bank details awaited' },
  ];
  const lenders: Lender[] = [
    { id: 'l-hdfc', created_at: now(), name: 'HDFC Bank', kind: 'bank', active: true },
    { id: 'l-nbfc', created_at: now(), name: 'Sample NBFC', kind: 'nbfc', active: true },
  ];
  const rules: PayoutRule[] = [
    { id: uid(), lender_id: 'l-hdfc', product: 'personal', rate_pct: 1.5, flat_amount: 0 },
    { id: uid(), lender_id: 'l-hdfc', product: 'business', rate_pct: 1.25, flat_amount: 0 },
    { id: uid(), lender_id: 'l-hdfc', product: 'card', rate_pct: 0, flat_amount: 1500 },
    { id: uid(), lender_id: 'l-nbfc', product: 'personal', rate_pct: 2, flat_amount: 0 },
  ];
  ls.set(D.partners, partners); ls.set(D.lenders, lenders); ls.set(D.rules, rules); ls.set(D.comm, []); ls.set(D.audit, []);
  // give a few demo leads a partner, and add a partner login
  const leads = ls.get<Lead[]>(LEADS, []);
  ls.set(LEADS, leads.map((l, i) => (i % 4 === 1 ? { ...l, partner_id: i % 8 === 1 ? 'p-1' : 'p-2', source: 'partner' } : l)));
  const team = ls.get<Member[]>(TEAM, []);
  if (!team.some((t) => t.role === 'partner')) ls.set(TEAM, [...team, { id: 't-p1', name: 'Sample Connector One', email: 'connector1@example.com', phone: null, role: 'partner', active: true, created_at: now(), partner_id: 'p-1' }]);
  ls.set(D.seeded, true);
  ls.get<Lead[]>(LEADS, []).forEach(demoSync);
}

/** Demo version of the database trigger sync_commission(). */
function demoSync(l: Lead) {
  if (l.status !== 'disbursed') return;
  const lender = ls.get<Lender[]>(D.lenders, []).find((x) => x.active && x.name.toLowerCase() === (l.lender || '').trim().toLowerCase());
  const rule = lender && ls.get<PayoutRule[]>(D.rules, []).find((r) => r.lender_id === lender.id && r.product === l.product);
  const rate = rule?.rate_pct || 0, flat = rule?.flat_amount || 0;
  const ppct = (l.partner_id && ls.get<Partner[]>(D.partners, []).find((p) => p.id === l.partner_id)?.payout_pct) || 0;
  const amt = Math.round(((l.disbursed_amount || 0) * rate / 100 + flat) * 100) / 100;
  const pamt = Math.round((l.disbursed_amount || 0) * ppct) / 100;
  const all = ls.get<Commission[]>(D.comm, []);
  const c = all.find((x) => x.lead_id === l.id);
  const calc = { lender: l.lender, product: l.product, disbursed_amount: l.disbursed_amount, rate_pct: rate, flat_amount: flat, commission_amount: amt, partner_id: l.partner_id || null, partner_pct: ppct, partner_amount: pamt, partner_status: (l.partner_id ? 'pending' : 'none') as PayStatus };
  if (!c) ls.set(D.comm, [{ id: uid(), created_at: now(), updated_at: now(), lead_id: l.id, disbursed_on: (l.updated_at || now()).slice(0, 10), lender_status: 'expected', manual: false, ...calc }, ...all]);
  else if (!c.manual && c.lender_status === 'expected' && ['none', 'pending'].includes(c.partner_status)) ls.set(D.comm, all.map((x) => (x.id === c.id ? { ...x, ...calc, updated_at: now() } : x)));
}
demoHooks.afterLeadWrite = (l) => { seedDsa(); demoSync(l); };

function demoAudit(table: string, row_id: string, action: AuditEntry['action'], changes: Record<string, any> | null) {
  const me = ls.get<Member[]>(TEAM, []).find((t) => t.id === ls.get<string | null>(ME, null));
  const list = ls.get<AuditEntry[]>(D.audit, []);
  ls.set(D.audit, [{ id: (list[0]?.id || 0) + 1, at: now(), actor: me?.email || 'demo', table_name: table, row_id, action, changes }, ...list].slice(0, 500));
}
const diff = (a: Record<string, any>, b: Record<string, any>) => {
  const out: Record<string, any> = {};
  Object.keys(b).forEach((k) => { if (k !== 'updated_at' && JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) out[k] = { old: a[k] ?? null, new: b[k] ?? null }; });
  return Object.keys(out).length ? out : null;
};
function demoSave<T extends { id: string }>(key: string, table: string, row: Partial<T>, base: () => T): T {
  seedDsa();
  const all = ls.get<T[]>(key, []);
  if (row.id) {
    const old = all.find((x) => x.id === row.id)!;
    const next = { ...old, ...row } as T;
    ls.set(key, all.map((x) => (x.id === row.id ? next : x)));
    const d = diff(old as any, next as any); if (d) demoAudit(table, row.id, 'update', d);
    return next;
  }
  const next = { ...base(), ...row, id: uid() } as T;
  ls.set(key, [...all, next]); demoAudit(table, next.id, 'insert', next as any);
  return next;
}

/* ───────── partners ───────── */
const clean = (v?: string | null) => (v && v.trim() ? v.trim() : null);
export async function listPartners(): Promise<Partner[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('partners').select('*').order('created_at', { ascending: false })) as Partner[]; }
  seedDsa(); return ls.get<Partner[]>(D.partners, []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
}
export async function savePartner(p: Partial<Partner> & { name: string }): Promise<Partner> {
  const row = {
    name: p.name.trim(), firm_name: clean(p.firm_name), kind: p.kind || 'connector', mobile: clean(p.mobile), email: clean(p.email)?.toLowerCase() ?? null,
    city: clean(p.city), pan: clean(p.pan)?.toUpperCase() ?? null, gstin: clean(p.gstin)?.toUpperCase() ?? null, bank_name: clean(p.bank_name),
    bank_account: clean(p.bank_account), ifsc: clean(p.ifsc)?.toUpperCase() ?? null, payout_pct: Number(p.payout_pct) || 0, status: p.status || 'pending', notes: clean(p.notes),
  };
  if (LIVE) {
    const c = await sb();
    return must(p.id ? await c.from('partners').update(row).eq('id', p.id).select('*').single() : await c.from('partners').insert(row).select('*').single()) as Partner;
  }
  return demoSave<Partner>(D.partners, 'partners', { ...row, id: p.id } as Partial<Partner>, () => ({ created_at: now() } as Partner));
}

/* ───────── lenders and payout grid ───────── */
export async function listLenders(): Promise<Lender[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('lenders').select('*').order('name')) as Lender[]; }
  seedDsa(); return ls.get<Lender[]>(D.lenders, []).slice().sort((a, b) => a.name.localeCompare(b.name));
}
export async function saveLender(l: Partial<Lender> & { name: string }): Promise<Lender> {
  const row = { name: l.name.trim(), kind: l.kind || 'bank', active: l.active ?? true };
  if (LIVE) {
    const c = await sb();
    try { return must(l.id ? await c.from('lenders').update(row).eq('id', l.id).select('*').single() : await c.from('lenders').insert(row).select('*').single()) as Lender; }
    catch (e: any) { throw new Error(/duplicate|unique/i.test(e.message) ? 'A lender with this name already exists.' : e.message); }
  }
  if (ls.get<Lender[]>(D.lenders, []).some((x) => x.name.toLowerCase() === row.name.toLowerCase() && x.id !== l.id)) throw new Error('A lender with this name already exists.');
  return demoSave<Lender>(D.lenders, 'lenders', { ...row, id: l.id } as Partial<Lender>, () => ({ created_at: now() } as Lender));
}
export async function listRules(): Promise<PayoutRule[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('payout_rules').select('*')) as PayoutRule[]; }
  seedDsa(); return ls.get<PayoutRule[]>(D.rules, []);
}
export async function saveRule(r: { lender_id: string; product: Product; rate_pct: number; flat_amount: number }) {
  const row = { ...r, rate_pct: Number(r.rate_pct) || 0, flat_amount: Number(r.flat_amount) || 0 };
  if (LIVE) { const c = await sb(); must(await c.from('payout_rules').upsert({ ...row, updated_at: now() }, { onConflict: 'lender_id,product' })); return; }
  const ex = ls.get<PayoutRule[]>(D.rules, []).find((x) => x.lender_id === r.lender_id && x.product === r.product);
  demoSave<PayoutRule>(D.rules, 'payout_rules', { ...row, id: ex?.id }, () => ({} as PayoutRule));
}

/* ───────── commissions ───────── */
export async function listCommissions(): Promise<Commission[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('commissions').select('*').order('disbursed_on', { ascending: false }).limit(5000)) as Commission[]; }
  seedDsa(); return ls.get<Commission[]>(D.comm, []).slice().sort((a, b) => b.disbursed_on.localeCompare(a.disbursed_on));
}
export async function updateCommission(id: string, patch: Partial<Commission>) {
  const p: Partial<Commission> = { ...patch }; delete p.id; delete p.lead_id; delete p.created_at; delete p.updated_at;
  if (LIVE) { const c = await sb(); must(await c.from('commissions').update(p).eq('id', id)); return; }
  demoSave<Commission>(D.comm, 'commissions', { ...p, id }, () => ({} as Commission));
}

/* ───────── audit log ───────── */
export async function listAudit(opts: { table?: string; rowId?: string; limit?: number } = {}): Promise<AuditEntry[]> {
  if (LIVE) {
    const c = await sb();
    let q = c.from('audit_log').select('*').order('at', { ascending: false }).limit(opts.limit || 300);
    if (opts.table) q = q.eq('table_name', opts.table);
    if (opts.rowId) q = q.eq('row_id', opts.rowId);
    return must(await q) as AuditEntry[];
  }
  seedDsa();
  return ls.get<AuditEntry[]>(D.audit, []).filter((a) => (!opts.table || a.table_name === opts.table) && (!opts.rowId || a.row_id === opts.rowId)).slice(0, opts.limit || 300);
}

/* ───────── partner portal ───────── */
const myPartnerId = () => ls.get<Member[]>(TEAM, []).find((t) => t.id === ls.get<string | null>(ME, null))?.partner_id;
export function signInDemoPartner(): Member {
  seedDsa();
  const m = ls.get<Member[]>(TEAM, []).find((t) => t.role === 'partner' && t.active)!;
  ls.set(ME, m.id); return m;
}
export async function partnerMe(): Promise<PartnerMe | null> {
  if (LIVE) { const c = await sb(); const rows = must(await c.rpc('partner_me')) as PartnerMe[]; return rows?.[0] ?? null; }
  seedDsa();
  const p = ls.get<Partner[]>(D.partners, []).find((x) => x.id === myPartnerId());
  return p ? { ...p, pan_last4: p.pan?.slice(-4) ?? null, bank_last4: p.bank_account?.slice(-4) ?? null } : null;
}
export async function partnerLeads(): Promise<PartnerLead[]> {
  if (LIVE) { const c = await sb(); return must(await c.rpc('partner_leads')) as PartnerLead[]; }
  seedDsa(); const pid = myPartnerId();
  return ls.get<Lead[]>(LEADS, []).filter((l) => pid && l.partner_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((l) => ({ id: l.id, ref: l.ref, created_at: l.created_at, updated_at: l.updated_at, product: l.product, name: l.name, mobile_last4: l.mobile.slice(-4), city: l.city, amount: l.amount, card_name: l.card_name, status: l.status, lender: l.lender, sanctioned_amount: l.sanctioned_amount, disbursed_amount: l.disbursed_amount }));
}
export async function partnerEarnings(): Promise<PartnerEarning[]> {
  if (LIVE) { const c = await sb(); return must(await c.rpc('partner_earnings')) as PartnerEarning[]; }
  seedDsa(); const pid = myPartnerId(); const leads = ls.get<Lead[]>(LEADS, []);
  return ls.get<Commission[]>(D.comm, []).filter((c) => pid && c.partner_id === pid).map((c) => {
    const l = leads.find((x) => x.id === c.lead_id);
    return { ref: l?.ref || '—', name: l?.name || '—', product: (c.product || 'other') as Product, lender: c.lender, disbursed_amount: c.disbursed_amount, disbursed_on: c.disbursed_on, partner_pct: c.partner_pct, partner_amount: c.partner_amount, partner_status: c.partner_status, paid_on: c.paid_on, payout_ref: c.payout_ref };
  });
}
export type PartnerLeadInput = { product: Product; name: string; mobile: string; email?: string; city?: string; pincode?: string; emp_type?: string; employer?: string; business_name?: string; income?: string; amount?: string; purpose?: string; card_name?: string; message?: string; consent: boolean };
export async function partnerSubmitLead(input: PartnerLeadInput): Promise<string> {
  if (LIVE) {
    const c = await sb();
    const r = await c.rpc('partner_submit_lead', { p: input });
    if (r.error) throw new Error(r.error.message.replace(/^.*?:\s*/, ''));
    return String(r.data);
  }
  seedDsa(); const pid = myPartnerId();
  const p = ls.get<Partner[]>(D.partners, []).find((x) => x.id === pid);
  if (!p) throw new Error('Only active partners can submit leads.');
  if (p.status !== 'active') throw new Error('Your partner account is not active yet. Please contact DigiKarz.');
  if (!input.consent) throw new Error('Confirm that the customer agreed to be contacted.');
  const leads = ls.get<Lead[]>(LEADS, []);
  if (leads.some((l) => l.mobile === input.mobile && l.product === input.product && !['rejected', 'not_interested', 'disbursed'].includes(l.status) && Date.now() - +new Date(l.created_at) < 30 * 864e5)) throw new Error('This customer already has an open application for this product.');
  const ref = 'DK' + Array.from({ length: 7 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  const num = (v?: string) => Number((v || '').replace(/\D/g, '')) || null;
  const l: Lead = { id: uid(), ref, created_at: now(), updated_at: now(), status: 'new', product: input.product, source: 'partner', partner_id: pid, name: input.name.trim(), mobile: input.mobile, email: input.email || null, city: input.city || null, pincode: input.pincode || null, emp_type: input.emp_type || null, employer: input.employer || null, business_name: input.business_name || null, income: num(input.income), amount: num(input.amount), purpose: input.purpose || null, card_name: input.card_name || null, message: input.message || null, consent_comms: true };
  ls.set(LEADS, [l, ...leads]);
  ls.set('dk_activity', [{ id: uid(), lead_id: l.id, created_at: now(), actor: p.name, kind: 'created', text: 'Lead submitted by partner ' + p.name }, ...ls.get<any[]>('dk_activity', [])]);
  return ref;
}

/* ───────── CSV ───────── */
export function commissionsCSV(rows: Commission[], leads: Lead[], partners: Partner[]) {
  const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cols: [string, (c: Commission) => unknown][] = [
    ['Reference', (c) => leads.find((l) => l.id === c.lead_id)?.ref], ['Customer', (c) => leads.find((l) => l.id === c.lead_id)?.name],
    ['Product', (c) => (c.product ? PRODUCTS[c.product] : '')], ['Lender', (c) => c.lender], ['Disbursed on', (c) => c.disbursed_on], ['Disbursed amount', (c) => c.disbursed_amount],
    ['Rate %', (c) => c.rate_pct], ['Flat ₹', (c) => c.flat_amount], ['Commission', (c) => c.commission_amount], ['Lender status', (c) => LENDER_STATUS[c.lender_status].label],
    ['Invoice no', (c) => c.invoice_no], ['Received', (c) => c.received_amount], ['Received on', (c) => c.received_on],
    ['Partner', (c) => partners.find((p) => p.id === c.partner_id)?.name], ['Partner %', (c) => c.partner_pct], ['Partner payout', (c) => c.partner_amount],
    ['Payout status', (c) => PAY_STATUS[c.partner_status].label], ['Paid on', (c) => c.paid_on], ['UTR / ref', (c) => c.payout_ref], ['Net (commission − payout)', (c) => c.commission_amount - c.partner_amount],
  ];
  return '﻿' + [cols.map((c) => c[0]).join(','), ...rows.map((r) => cols.map(([, f]) => esc(f(r))).join(','))].join('\n');
}
