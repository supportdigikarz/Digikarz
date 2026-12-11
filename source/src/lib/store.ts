/**
 * DigiKarz data layer — one place for leads, team, activity and product settings.
 *
 * Two modes:
 *  • LIVE  — when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set (see SETUP.md).
 *            Leads are saved in Supabase, protected by Row Level Security (supabase/schema.sql).
 *  • DEMO  — when they are not set. Everything is kept in this browser only (localStorage),
 *            seeded with clearly fake sample data so the admin panel can be tried out.
 *
 * Never save PAN, Aadhaar, bank account numbers or documents here.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { PATH_MODE } from './router';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const LIVE = !!(URL && KEY);
/** True when the page was opened from a password-reset / invite email link (Supabase puts the token in the URL hash). */
export const RECOVERY = typeof window !== 'undefined' && /(^#|&)type=(recovery|invite)(&|$)/.test(window.location.hash);

/* ───────── types ───────── */
export type Product = 'personal' | 'business' | 'securities' | 'card' | 'other';
export const PRODUCTS: Record<Product, string> = { personal: 'Personal Loan', business: 'Business Loan', securities: 'Loan Against Investments', card: 'Credit Card', other: 'General enquiry' };
export const PRODUCT_TONE: Record<Product, string> = { personal: '#004C8F', business: '#0083C9', securities: '#5B6F8F', card: '#ED232A', other: '#8A97AB' };

export type Status = 'new' | 'contacted' | 'docs_pending' | 'sent_to_bank' | 'approved' | 'disbursed' | 'rejected' | 'not_interested';
export const STATUSES: { id: Status; label: string; card: string; cls: string; open: boolean }[] = [
  { id: 'new', label: 'New', card: 'New', cls: 'bg-[#E6F0F9] text-[#0062B1]', open: true },
  { id: 'contacted', label: 'Contacted', card: 'Contacted', cls: 'bg-[#F2F6FB] text-[#C8102E]', open: true },
  { id: 'docs_pending', label: 'Docs pending', card: 'Docs pending', cls: 'bg-[#FFF1DC] text-[#A0601A]', open: true },
  { id: 'sent_to_bank', label: 'Sent to bank', card: 'Applied with bank', cls: 'bg-[#EDE7FB] text-[#6247B5]', open: true },
  { id: 'approved', label: 'Sanctioned', card: 'Approved by bank', cls: 'bg-[#E2F3EE] text-[#2F7D6B]', open: true },
  { id: 'disbursed', label: 'Disbursed', card: 'Card issued', cls: 'bg-[#004C8F] text-white', open: false },
  { id: 'rejected', label: 'Rejected', card: 'Rejected', cls: 'bg-[#FBE6E3] text-[#A2381F]', open: false },
  { id: 'not_interested', label: 'Not interested', card: 'Not interested', cls: 'bg-[#EEEEEE] text-[#555]', open: false },
];
export const statusOf = (s: Status) => STATUSES.find((x) => x.id === s)!;
export const statusLabel = (s: Status, p?: Product) => (p === 'card' ? statusOf(s).card : statusOf(s).label);
export const PIPELINE: Status[] = ['new', 'contacted', 'docs_pending', 'sent_to_bank', 'approved', 'disbursed'];

export type Source = 'apply' | 'quick_form' | 'card_form' | 'contact' | 'manual' | 'partner';
export const SOURCES: Record<Source, string> = { apply: 'Full application', quick_form: 'Quick form', card_form: 'Card enquiry', contact: 'Contact page', manual: 'Added by team', partner: 'Partner' };

export interface Lead {
  id: string; ref: string; created_at: string; updated_at: string;
  product: Product; source: Source; name: string; mobile: string;
  email?: string | null; pincode?: string | null; city?: string | null;
  emp_type?: string | null; employer?: string | null; business_name?: string | null;
  income?: number | null; amount?: number | null; purpose?: string | null;
  card_id?: string | null; card_name?: string | null; message?: string | null;
  status: Status; assigned_to?: string | null; follow_up?: string | null;
  lender?: string | null; sanctioned_amount?: number | null; disbursed_amount?: number | null;
  consent_comms?: boolean | null;
  partner_id?: string | null;
}
export type NewLead = Omit<Lead, 'id' | 'ref' | 'created_at' | 'updated_at' | 'status'> & { status?: Status };

export type ActivityKind = 'created' | 'status' | 'assign' | 'note' | 'update' | 'call';
export interface Activity { id: string; lead_id: string; created_at: string; actor: string; kind: ActivityKind; text: string }

export type Role = 'admin' | 'manager' | 'agent' | 'partner';
export const ROLES: Record<Role, string> = { admin: 'Admin', manager: 'Manager', agent: 'Agent', partner: 'Partner' };
/** Roles for DigiKarz staff (partners are managed on the Partners page). */
export const STAFF_ROLES: Role[] = ['admin', 'manager', 'agent'];
export interface Member { id: string; name: string; email: string; phone?: string | null; role: Role; active: boolean; created_at: string; partner_id?: string | null }

export interface ProductSetting { id: string; visible: boolean; popular?: boolean | null; apply_url?: string | null }

export const can = (m: Member | null, what: 'all_leads' | 'assign' | 'delete' | 'products' | 'team' | 'export' | 'partners' | 'payouts' | 'rates' | 'audit') => {
  if (!m) return false;
  if (m.role === 'admin') return true;
  if (m.role === 'manager') return !['team', 'delete', 'rates', 'audit'].includes(what);
  return false;
};

/* ───────── helpers ───────── */
const uid = () => (crypto as any).randomUUID?.() ?? 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
const now = () => new Date().toISOString();
const genRef = () => 'DK' + Array.from({ length: 7 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const mem: Record<string, string> = {};
const ls = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k) ?? mem[k]; return v ? JSON.parse(v) : d; } catch { return mem[k] ? JSON.parse(mem[k]) : d; } },
  set(k: string, v: unknown) { const s = JSON.stringify(v); mem[k] = s; try { localStorage.setItem(k, s); } catch { /* storage blocked — memory only */ } },
  del(k: string) { delete mem[k]; try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const K = { leads: 'dk_leads', act: 'dk_activity', team: 'dk_team', prod: 'dk_products', me: 'dk_me', seeded: 'dk_seeded_v1' };

let _sb: SupabaseClient | null = null;
let _sbReady: Promise<SupabaseClient> | null = null;
async function sb() {
  if (_sb) return _sb;
  if (!_sbReady) _sbReady = (async () => {
    const { createClient } = await import('@supabase/supabase-js');
    // detectSessionInUrl is off: Supabase would clear the #hash itself, which the hash router reads as "go to home".
    // We read a reset / invite link's tokens here instead; AdminApp tidies the URL afterwards.
    const c = createClient(URL!, KEY!, { auth: { detectSessionInUrl: false } });
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const access_token = h.get('access_token'), refresh_token = h.get('refresh_token');
    if (access_token && refresh_token) await c.auth.setSession({ access_token, refresh_token });
    _sb = c; return c;
  })();
  return _sbReady;
}
const must = <T,>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };
/** Shared with lib/dsa.ts (partners, payouts, audit). */
export const internals = { sb: () => sb(), ls, must, uid, now };
/** Demo mode only: lets lib/dsa.ts create commissions when a lead is marked disbursed (LIVE mode does this in the database). */
export const demoHooks: { afterLeadWrite?: (l: Lead) => void } = {};
const afterWrite = (ids: string[]) => { if (LIVE || !demoHooks.afterLeadWrite) return; ls.get<Lead[]>(K.leads, []).filter((l) => ids.includes(l.id)).forEach(demoHooks.afterLeadWrite); };

/* ───────── demo seed (clearly fake people and numbers) ───────── */
function seed() {
  if (LIVE || ls.get(K.seeded, false)) return;
  const team: Member[] = [
    { id: 't-admin', name: 'Demo Admin', email: 'admin@demo.digikarz', phone: null, role: 'admin', active: true, created_at: now() },
    { id: 't-mgr', name: 'Rohan (Manager)', email: 'manager@demo.digikarz', phone: null, role: 'manager', active: true, created_at: now() },
    { id: 't-a1', name: 'Neha (Agent)', email: 'neha@demo.digikarz', phone: null, role: 'agent', active: true, created_at: now() },
    { id: 't-a2', name: 'Karan (Agent)', email: 'karan@demo.digikarz', phone: null, role: 'agent', active: true, created_at: now() },
  ];
  const names = ['Aarav Shah', 'Diya Patel', 'Vivaan Mehta', 'Ananya Desai', 'Ishaan Joshi', 'Saanvi Iyer', 'Kabir Nair', 'Meera Kulkarni', 'Arjun Rao', 'Riya Bhatt', 'Yash Agarwal', 'Pooja Trivedi', 'Rahul Verma', 'Sneha Pillai', 'Harsh Modi', 'Kavya Reddy', 'Nikhil Jain', 'Tanvi Gupta', 'Manish Chauhan', 'Isha Sinha', 'Dev Malhotra', 'Nisha Parmar', 'Aditya Singh', 'Ritu Saxena', 'Om Prajapati', 'Zara Khan', 'Siddharth Bose', 'Hetal Vyas'];
  const cities = ['Surat', 'Ahmedabad', 'Mumbai', 'Vadodara', 'Pune', 'Rajkot', 'Bengaluru', 'Delhi'];
  const prods: Product[] = ['personal', 'personal', 'business', 'card', 'card', 'securities', 'personal', 'business'];
  const cardsList = [['card-hdfc-millennia', 'Millennia Credit Card'], ['card-hdfc-regalia-gold', 'Regalia Gold Credit Card'], ['card-hdfc-swiggy', 'Swiggy HDFC Bank Credit Card'], ['card-hdfc-tata-neu-infinity', 'Tata Neu Infinity HDFC Bank Credit Card']];
  const sts: Status[] = ['new', 'new', 'new', 'contacted', 'contacted', 'docs_pending', 'sent_to_bank', 'approved', 'disbursed', 'disbursed', 'rejected', 'not_interested'];
  let r = 7; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const leads: Lead[] = []; const act: Activity[] = [];
  names.forEach((name, i) => {
    const product = prods[i % prods.length];
    const status = sts[Math.floor(rnd() * sts.length)];
    const created = new Date(Date.now() - Math.floor(rnd() * 20 * 864e5) - Math.floor(rnd() * 8) * 36e5);
    const amount = product === 'card' ? null : Math.round((product === 'business' ? 5e5 + rnd() * 25e5 : 1e5 + rnd() * 9e5) / 1e4) * 1e4;
    const card = cardsList[i % cardsList.length];
    const assigned = status === 'new' && rnd() < .5 ? null : ['t-a1', 't-a2', 't-mgr'][i % 3];
    const l: Lead = {
      id: uid(), ref: genRef(), created_at: created.toISOString(), updated_at: created.toISOString(), product,
      source: product === 'card' ? 'card_form' : (['apply', 'quick_form'] as Source[])[i % 2],
      name, mobile: '90000' + String(10000 + i * 371).slice(-5), email: name.split(' ')[0].toLowerCase() + '@example.com',
      pincode: null, city: cities[i % cities.length],
      emp_type: product === 'business' ? 'business' : 'salaried', employer: product === 'personal' ? 'Sample Pvt Ltd' : null,
      business_name: product === 'business' ? name.split(' ')[1] + ' Traders' : null,
      income: product === 'card' || product === 'securities' ? null : Math.round((product === 'business' ? 30e5 + rnd() * 1e7 : 3e4 + rnd() * 1.2e5) / 1e3) * 1e3,
      amount, purpose: product === 'business' ? 'Growing the business' : product === 'personal' ? ['Travel', 'Wedding', 'Home makeover', 'Medical bills'][i % 4] : null,
      card_id: product === 'card' ? card[0] : null, card_name: product === 'card' ? card[1] : null, message: null,
      status, assigned_to: assigned,
      follow_up: status !== 'disbursed' && status !== 'rejected' && rnd() < .45 ? new Date(Date.now() + Math.floor(rnd() * 4 - 1) * 864e5).toISOString().slice(0, 10) : null,
      lender: ['sent_to_bank', 'approved', 'disbursed'].includes(status) ? 'HDFC Bank' : null,
      sanctioned_amount: ['approved', 'disbursed'].includes(status) && amount ? Math.round(amount * .9 / 1e4) * 1e4 : null,
      disbursed_amount: status === 'disbursed' && amount ? Math.round(amount * .9 / 1e4) * 1e4 : null,
      consent_comms: true,
    };
    leads.push(l);
    act.push({ id: uid(), lead_id: l.id, created_at: l.created_at, actor: 'Website', kind: 'created', text: `Lead created from ${SOURCES[l.source].toLowerCase()}` });
    if (status !== 'new') act.push({ id: uid(), lead_id: l.id, created_at: new Date(created.getTime() + 36e5 * 3).toISOString(), actor: team.find((t) => t.id === assigned)?.name || 'Demo Admin', kind: 'status', text: `Status changed to ${statusLabel(status, product)}` });
  });
  ls.set(K.team, team); ls.set(K.leads, leads); ls.set(K.act, act); ls.set(K.prod, {}); ls.set(K.seeded, true);
}

/* ───────── public website functions ───────── */
export async function submitLead(input: NewLead): Promise<{ ref: string }> {
  if (LIVE) {
    const c = await sb();
    const ref = must(await c.rpc('submit_lead', { p: input }));
    return { ref: String(ref) };
  }
  seed();
  const leads = ls.get<Lead[]>(K.leads, []);
  // A full application from someone who just used a quick form updates that lead instead of making a duplicate.
  const dup = input.source === 'apply' && leads.find((x) => x.mobile === input.mobile && x.product === input.product && x.source === 'quick_form' && x.status === 'new' && Date.now() - +new Date(x.created_at) < 2 * 864e5);
  if (dup) {
    ls.set(K.leads, leads.map((x) => (x.id === dup.id ? { ...x, ...input, updated_at: now() } : x)));
    ls.set(K.act, [{ id: uid(), lead_id: dup.id, created_at: now(), actor: 'Website', kind: 'update', text: 'Customer completed the full application' }, ...ls.get<Activity[]>(K.act, [])]);
    await new Promise((r) => setTimeout(r, 400));
    return { ref: dup.ref };
  }
  const l: Lead = { ...input, id: uid(), ref: genRef(), created_at: now(), updated_at: now(), status: 'new' } as Lead;
  ls.set(K.leads, [l, ...leads]);
  ls.set(K.act, [{ id: uid(), lead_id: l.id, created_at: now(), actor: 'Website', kind: 'created', text: `Lead created from ${SOURCES[l.source].toLowerCase()}` }, ...ls.get<Activity[]>(K.act, [])]);
  await new Promise((r) => setTimeout(r, 400));
  return { ref: l.ref };
}

export type Tracked = { ref: string; product: Product; status: Status; created_at: string; updated_at: string };
export async function trackLead(ref: string, mobile: string): Promise<Tracked | null> {
  if (LIVE) {
    const c = await sb();
    const rows = must(await c.rpc('track_lead', { p_ref: ref.trim().toUpperCase(), p_mobile: mobile })) as Tracked[];
    return rows?.[0] ?? null;
  }
  seed();
  const l = ls.get<Lead[]>(K.leads, []).find((x) => x.ref === ref.trim().toUpperCase() && x.mobile === mobile);
  await new Promise((r) => setTimeout(r, 400));
  return l ? { ref: l.ref, product: l.product, status: l.status, created_at: l.created_at, updated_at: l.updated_at } : null;
}

export async function loadProductSettings(): Promise<Record<string, ProductSetting>> {
  try {
    if (LIVE) {
      const c = await sb();
      const rows = must(await c.from('product_settings').select('*')) as ProductSetting[];
      return Object.fromEntries(rows.map((r) => [r.id, r]));
    }
    return ls.get(K.prod, {});
  } catch { return {}; }
}

/* ───────── admin: session ───────── */
export async function getSession(): Promise<Member | null> {
  if (LIVE) {
    const c = await sb();
    const { data } = await c.auth.getSession();
    if (!data.session) return null;
    return memberFor(data.session.user.email || '');
  }
  seed();
  const id = ls.get<string | null>(K.me, null);
  return ls.get<Member[]>(K.team, []).find((m) => m.id === id && m.active) ?? null;
}
async function memberFor(email: string) {
  const c = await sb();
  const { data } = await c.from('team').select('*').ilike('email', email).eq('active', true).maybeSingle();
  return (data as Member) ?? null;
}
export async function signIn(email: string, password: string): Promise<Member> {
  const c = await sb();
  const { data, error } = await c.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message);
  const m = await memberFor(data.user.email || '');
  if (!m) { await c.auth.signOut(); throw new Error('This login is not part of the DigiKarz team, or it has been switched off. Ask your admin.'); }
  return m;
}
export async function resetPassword(email: string) {
  const c = await sb();
  // No #admin here: Supabase appends its own #access_token=…&type=recovery, which the router sends to the admin panel.
  const { error } = await c.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + (PATH_MODE ? '/admin' : window.location.pathname) });
  if (error) throw new Error(error.message);
}
export const PW_MIN = 8;
export async function updatePassword(password: string) {
  if (password.length < PW_MIN) throw new Error(`Use at least ${PW_MIN} characters.`);
  if (!LIVE) throw new Error('Passwords can be changed once Supabase is connected. Demo mode has no passwords.');
  const c = await sb();
  const { error } = await c.auth.updateUser({ password });
  if (error) throw new Error(/different from the old/i.test(error.message) ? 'Choose a password different from your current one.' : error.message);
}
export function signInDemo(role: Role): Member {
  seed();
  const m = ls.get<Member[]>(K.team, []).find((x) => x.role === role && x.active)!;
  ls.set(K.me, m.id); return m;
}
export async function signOut() { if (LIVE) { const c = await sb(); await c.auth.signOut(); } else ls.del(K.me); }

/* ───────── admin: leads ───────── */
export async function listLeads(me: Member): Promise<Lead[]> {
  if (LIVE) {
    const c = await sb();
    return must(await c.from('leads').select('*').order('created_at', { ascending: false }).limit(5000)) as Lead[];
  }
  seed();
  const all = ls.get<Lead[]>(K.leads, []).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return can(me, 'all_leads') ? all : all.filter((l) => l.assigned_to === me.id); // LIVE mode: enforced by RLS
}
export async function listActivity(leadId: string): Promise<Activity[]> {
  if (LIVE) {
    const c = await sb();
    return must(await c.from('lead_activity').select('*').eq('lead_id', leadId).order('created_at', { ascending: false })) as Activity[];
  }
  return ls.get<Activity[]>(K.act, []).filter((a) => a.lead_id === leadId).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
export async function addActivity(leadId: string, kind: ActivityKind, text: string, actor: string) {
  const a = { lead_id: leadId, kind, text, actor };
  if (LIVE) { const c = await sb(); must(await c.from('lead_activity').insert(a)); return; }
  ls.set(K.act, [{ ...a, id: uid(), created_at: now() }, ...ls.get<Activity[]>(K.act, [])]);
}
export async function updateLead(id: string, patch: Partial<Lead>, actor: string, logs: { kind: ActivityKind; text: string }[] = []) {
  const p = { ...patch }; delete (p as any).id; delete (p as any).ref; delete (p as any).created_at;
  if (LIVE) {
    const c = await sb();
    must(await c.from('leads').update(p).eq('id', id));
  } else {
    ls.set(K.leads, ls.get<Lead[]>(K.leads, []).map((l) => (l.id === id ? { ...l, ...p, updated_at: now() } : l)));
    afterWrite([id]);
  }
  for (const g of logs) await addActivity(id, g.kind, g.text, actor);
}
export async function bulkUpdate(ids: string[], patch: Partial<Lead>, actor: string, text: string, kind: ActivityKind) {
  if (LIVE) { const c = await sb(); must(await c.from('leads').update(patch).in('id', ids)); }
  else { ls.set(K.leads, ls.get<Lead[]>(K.leads, []).map((l) => (ids.includes(l.id) ? { ...l, ...patch, updated_at: now() } : l))); afterWrite(ids); }
  for (const id of ids) await addActivity(id, kind, text, actor);
}
export async function createLead(input: NewLead, actor: string): Promise<Lead> {
  if (LIVE) {
    const c = await sb();
    const l = must(await c.from('leads').insert({ ...input, status: input.status || 'new' }).select('*').single()) as Lead;
    await addActivity(l.id, 'created', 'Lead added by ' + actor, actor);
    return l;
  }
  const l: Lead = { status: 'new', ...input, id: uid(), ref: genRef(), created_at: now(), updated_at: now() } as Lead;
  ls.set(K.leads, [l, ...ls.get<Lead[]>(K.leads, [])]);
  afterWrite([l.id]);
  await addActivity(l.id, 'created', 'Lead added by ' + actor, actor);
  return l;
}
export async function deleteLead(id: string) {
  if (LIVE) { const c = await sb(); must(await c.from('leads').delete().eq('id', id)); return; }
  ls.set(K.leads, ls.get<Lead[]>(K.leads, []).filter((l) => l.id !== id));
  ls.set(K.act, ls.get<Activity[]>(K.act, []).filter((a) => a.lead_id !== id));
}

/* ───────── admin: team ───────── */
export async function listMembers(): Promise<Member[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('team').select('*').order('created_at')) as Member[]; }
  seed(); return ls.get<Member[]>(K.team, []);
}
export async function saveMember(m: Partial<Member> & { name: string; email: string; role: Role }): Promise<void> {
  const row = { name: m.name.trim(), email: m.email.trim().toLowerCase(), phone: m.phone || null, role: m.role, active: m.active ?? true, partner_id: m.role === 'partner' ? m.partner_id ?? null : null };
  if (LIVE) {
    const c = await sb();
    if (m.id) must(await c.from('team').update(row).eq('id', m.id)); else must(await c.from('team').insert(row));
    return;
  }
  const team = ls.get<Member[]>(K.team, []);
  if (team.some((t) => t.email === row.email && t.id !== m.id)) throw new Error('Someone with this email is already in the team.');
  ls.set(K.team, m.id ? team.map((t) => (t.id === m.id ? { ...t, ...row } : t)) : [...team, { ...row, id: uid(), created_at: now() }]);
}

/* ───────── admin: product settings ───────── */
export async function saveProductSetting(s: ProductSetting) {
  if (LIVE) { const c = await sb(); must(await c.from('product_settings').upsert(s)); }
  else ls.set(K.prod, { ...ls.get<Record<string, ProductSetting>>(K.prod, {}), [s.id]: s });
  window.dispatchEvent(new Event('dk-products'));
}

/* ───────── demo tools ───────── */
export function resetDemo() { Object.values(K).forEach(ls.del); ['dk_partners', 'dk_lenders', 'dk_rules', 'dk_comm', 'dk_audit', 'dk_dsa_seeded_v1'].forEach(ls.del); seed(); }

/* ───────── CSV export ───────── */
export function toCSV(rows: Lead[], team: Member[]) {
  const cols: [string, (l: Lead) => unknown][] = [
    ['Reference', (l) => l.ref], ['Created', (l) => new Date(l.created_at).toLocaleString('en-IN')], ['Product', (l) => PRODUCTS[l.product]],
    ['Card', (l) => l.card_name], ['Name', (l) => l.name], ['Mobile', (l) => l.mobile], ['Email', (l) => l.email], ['City', (l) => l.city], ['PIN', (l) => l.pincode],
    ['Work type', (l) => l.emp_type], ['Employer', (l) => l.employer], ['Business', (l) => l.business_name], ['Income', (l) => l.income], ['Amount needed', (l) => l.amount],
    ['Purpose', (l) => l.purpose], ['Status', (l) => statusLabel(l.status, l.product)], ['Assigned to', (l) => team.find((t) => t.id === l.assigned_to)?.name],
    ['Follow-up', (l) => l.follow_up], ['Lender', (l) => l.lender], ['Sanctioned', (l) => l.sanctioned_amount], ['Disbursed', (l) => l.disbursed_amount],
    ['Source', (l) => SOURCES[l.source]], ['Updates OK', (l) => (l.consent_comms ? 'Yes' : 'No')], ['Message', (l) => l.message],
  ];
  const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '﻿' + [cols.map((c) => c[0]).join(','), ...rows.map((l) => cols.map(([, f]) => esc(f(l))).join(','))].join('\n');
}
export function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL_.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
const URL_ = window.URL;
