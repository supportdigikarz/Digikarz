import { PATH_MODE } from './router';
/**
 * Document collection: per-product checklists, uploads (team, partner, customer link),
 * review (verify / reject) and secure viewing.
 *
 *  • LIVE — private Supabase Storage bucket "lead-docs" + table lead_documents (supabase/phase2_documents.sql).
 *            Customers upload through the "customer-upload" Edge Function with a private link.
 *            Files are deleted automatically 90 days after a lead is closed ("docs-retention").
 *  • DEMO — files stay in this browser tab only; nothing is sent anywhere.
 */
import { LIVE, internals, type Product } from './store';

const { sb, ls, must, uid, now } = internals;

/* ───────── checklists ───────── */
export const DOC_LABELS: Record<string, string> = {
  pan: 'PAN card',
  aadhaar_masked: 'Aadhaar (masked)',
  photo: 'Photograph',
  address_proof: 'Address proof',
  salary_slips: 'Salary slips (last 3 months)',
  bank_statement: 'Bank statement (last 6 months)',
  itr: 'ITR (last 2 years)',
  business_pan: 'Business PAN',
  gst_udyam: 'GST / Udyam certificate',
  business_bank: 'Business bank statement (12 months)',
  demat_statement: 'Demat / mutual fund statement',
  cancelled_cheque: 'Cancelled cheque',
  income_proof: 'Income proof (salary slip or ITR)',
  other: 'Other document',
};
export const DOC_HINTS: Partial<Record<string, string>> = {
  aadhaar_masked: 'Use a masked Aadhaar (only the last 4 digits visible). Download it from the UIDAI website. Do not upload a full Aadhaar number.',
  bank_statement: 'Bank-issued PDF preferred, covering the latest 6 months.',
  demat_statement: 'Latest holding statement (CAS) showing the shares / funds to pledge.',
};
export const CHECKLISTS: Record<Product, { id: string; required: boolean }[]> = {
  personal: [{ id: 'pan', required: true }, { id: 'aadhaar_masked', required: true }, { id: 'salary_slips', required: true }, { id: 'bank_statement', required: true }, { id: 'photo', required: false }, { id: 'address_proof', required: false }],
  business: [{ id: 'pan', required: true }, { id: 'aadhaar_masked', required: true }, { id: 'business_pan', required: false }, { id: 'gst_udyam', required: true }, { id: 'itr', required: true }, { id: 'business_bank', required: true }, { id: 'address_proof', required: false }],
  securities: [{ id: 'pan', required: true }, { id: 'aadhaar_masked', required: true }, { id: 'demat_statement', required: true }, { id: 'cancelled_cheque', required: true }, { id: 'bank_statement', required: false }],
  card: [{ id: 'pan', required: true }, { id: 'aadhaar_masked', required: true }, { id: 'income_proof', required: true }],
  other: [{ id: 'pan', required: false }, { id: 'other', required: false }],
};
export const checklistFor = (p: Product) => [...CHECKLISTS[p], ...(CHECKLISTS[p].some((c) => c.id === 'other') ? [] : [{ id: 'other', required: false }])];

export const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
export const MAX_MB = 10;
export function checkFile(f: File): string | null {
  if (!ACCEPT.split(',').includes(f.type)) return `${f.name}: only PDF, JPG, PNG or WEBP files.`;
  if (f.size > MAX_MB * 1024 * 1024) return `${f.name}: larger than ${MAX_MB} MB.`;
  if (f.size < 1) return `${f.name}: the file is empty.`;
  return null;
}

/* ───────── types ───────── */
export type DocStatus = 'uploaded' | 'verified' | 'rejected';
export const DOC_STATUS: Record<DocStatus, { label: string; cls: string }> = {
  uploaded: { label: 'To review', cls: 'bg-ice text-navy' },
  verified: { label: 'Verified', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  rejected: { label: 'Rejected', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
};
export const VIA: Record<string, string> = { team: 'Team', partner: 'Partner', customer: 'Customer' };
export interface LeadDoc {
  id: string; created_at: string; lead_id: string; doc_type: string; file_name: string; storage_path: string; mime: string; size_bytes: number;
  uploaded_via: 'team' | 'partner' | 'customer'; uploaded_by: string; status: DocStatus; reject_reason?: string | null; reviewed_by?: string | null; reviewed_at?: string | null;
}
export interface DocState { doc_type: string; status: DocStatus; reject_reason?: string | null; created_at?: string }
export interface UploadLink { id: string; created_at: string; lead_id: string; created_by: string; expires_at: string; revoked: boolean; uses: number }
export const kb = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
/** Summary per checklist item: the best state among the files of that type. */
export function summarise(p: Product, docs: DocState[]) {
  return checklistFor(p).map((c) => {
    const mine = docs.filter((d) => d.doc_type === c.id);
    const state: DocStatus | 'missing' = mine.some((d) => d.status === 'verified') ? 'verified' : mine.some((d) => d.status === 'uploaded') ? 'uploaded' : mine.length ? 'rejected' : 'missing';
    return { ...c, label: DOC_LABELS[c.id] || c.id, state, count: mine.length, reason: mine.filter((d) => d.status === 'rejected').slice(-1)[0]?.reject_reason || null };
  });
}

/* ───────── demo storage (files live only in this tab) ───────── */
const DK = { docs: 'dk_docs', links: 'dk_links' };
const demoFiles = new Map<string, Blob>();
const safeName = (n: string) => n.replace(/[^A-Za-z0-9._ -]/g, '').trim().replace(/\s+/g, '_').slice(-80) || 'document';

/* ───────── team ───────── */
export async function listDocs(leadId: string): Promise<LeadDoc[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('lead_documents').select('*').eq('lead_id', leadId).order('created_at', { ascending: false })) as LeadDoc[]; }
  return ls.get<LeadDoc[]>(DK.docs, []).filter((d) => d.lead_id === leadId).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
export async function uploadDoc(leadId: string, docType: string, file: File, via: 'team' | 'partner', actor: string) {
  const bad = checkFile(file); if (bad) throw new Error(bad);
  const path = `${leadId}/${uid()}-${safeName(file.name)}`;
  const row = { lead_id: leadId, doc_type: docType, file_name: file.name.slice(-200), storage_path: path, mime: file.type, size_bytes: file.size, uploaded_via: via, uploaded_by: actor };
  if (LIVE) {
    const c = await sb();
    const up = await c.storage.from('lead-docs').upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) throw new Error(up.error.message.includes('row-level') ? 'You are not allowed to upload documents for this lead.' : up.error.message);
    const ins = await c.from('lead_documents').insert(row);
    if (ins.error) { await c.storage.from('lead-docs').remove([path]).catch(() => {}); throw new Error(ins.error.message); }
    if (via === 'team') await c.from('lead_activity').insert({ lead_id: leadId, actor, kind: 'update', text: `Document uploaded: ${DOC_LABELS[docType] || docType}` });
    return;
  }
  demoFiles.set(path, file);
  ls.set(DK.docs, [{ ...row, id: uid(), created_at: now(), status: 'uploaded' }, ...ls.get<LeadDoc[]>(DK.docs, [])]);
}
/** A short-lived link (2 minutes) to open one file. */
export async function docUrl(d: LeadDoc): Promise<string> {
  if (LIVE) { const c = await sb(); const r = await c.storage.from('lead-docs').createSignedUrl(d.storage_path, 120); if (r.error) throw new Error(r.error.message); return r.data.signedUrl; }
  const b = demoFiles.get(d.storage_path); if (!b) throw new Error('In demo mode, files are only kept until the page is reloaded.');
  return URL.createObjectURL(b);
}
export async function reviewDoc(d: LeadDoc, status: DocStatus, reason: string | null, actor: string) {
  const patch = { status, reject_reason: status === 'rejected' ? (reason || '').slice(0, 300) || null : null, reviewed_by: actor, reviewed_at: now() };
  const text = `${DOC_LABELS[d.doc_type] || d.doc_type}: ${status === 'verified' ? 'verified' : status === 'rejected' ? 'rejected' + (patch.reject_reason ? ` (${patch.reject_reason})` : '') : 'back to review'}`;
  if (LIVE) { const c = await sb(); must(await c.from('lead_documents').update(patch).eq('id', d.id)); await c.from('lead_activity').insert({ lead_id: d.lead_id, actor, kind: 'update', text }); return; }
  ls.set(DK.docs, ls.get<LeadDoc[]>(DK.docs, []).map((x) => (x.id === d.id ? { ...x, ...patch } : x)));
}
export async function deleteDoc(d: LeadDoc, actor: string) {
  if (LIVE) {
    const c = await sb();
    const rm = await c.storage.from('lead-docs').remove([d.storage_path]); if (rm.error) throw new Error(rm.error.message);
    must(await c.from('lead_documents').delete().eq('id', d.id));
    await c.from('lead_activity').insert({ lead_id: d.lead_id, actor, kind: 'update', text: `Document deleted: ${DOC_LABELS[d.doc_type] || d.doc_type} (${d.file_name})` });
    return;
  }
  demoFiles.delete(d.storage_path); ls.set(DK.docs, ls.get<LeadDoc[]>(DK.docs, []).filter((x) => x.id !== d.id));
}

/* ───────── customer upload links ───────── */
export const uploadPageUrl = (token: string) => (PATH_MODE ? `${window.location.origin}/upload/${token}` : `${window.location.origin}${window.location.pathname}#upload/${token}`);
export async function listLinks(leadId: string): Promise<UploadLink[]> {
  if (LIVE) { const c = await sb(); return must(await c.from('upload_links').select('*').eq('lead_id', leadId).order('created_at', { ascending: false })) as UploadLink[]; }
  return ls.get<(UploadLink & { token: string })[]>(DK.links, []).filter((l) => l.lead_id === leadId);
}
export async function createLink(leadId: string, days = 7, actor = 'Team'): Promise<string> {
  if (LIVE) { const c = await sb(); const r = await c.rpc('create_upload_link', { p_lead: leadId, p_days: days }); if (r.error) throw new Error(r.error.message); return String(r.data); }
  const token = 'demo-' + uid().replace(/-/g, '').slice(0, 20);
  ls.set(DK.links, [{ id: uid(), created_at: now(), lead_id: leadId, created_by: actor, expires_at: new Date(Date.now() + days * 864e5).toISOString(), revoked: false, uses: 0, token }, ...ls.get<any[]>(DK.links, [])]);
  return token;
}
export async function revokeLinks(leadId: string) {
  if (LIVE) { const c = await sb(); must(await c.rpc('revoke_upload_links', { p_lead: leadId })); return; }
  ls.set(DK.links, ls.get<UploadLink[]>(DK.links, []).map((l) => (l.lead_id === leadId ? { ...l, revoked: true } : l)));
}

/* ───────── partner ───────── */
export async function partnerLeadDocs(leadId: string): Promise<DocState[]> {
  if (LIVE) { const c = await sb(); return must(await c.rpc('partner_lead_docs', { p_lead: leadId })) as DocState[]; }
  return ls.get<LeadDoc[]>(DK.docs, []).filter((d) => d.lead_id === leadId).map(({ doc_type, status, reject_reason, created_at }) => ({ doc_type, status, reject_reason, created_at }));
}

/* ───────── customer (no login) ───────── */
export interface LinkInfo { first_name: string; product: Product; ref: string; expires_at: string; uploaded: { doc_type: string; status: DocStatus; reason?: string | null }[] }
export async function linkInfo(token: string): Promise<LinkInfo | null> {
  if (LIVE) { const c = await sb(); const r = await c.rpc('upload_link_info', { p_token: token }); if (r.error) throw new Error('Could not open this link.'); return (r.data as LinkInfo[])?.[0] ?? null; }
  const l = ls.get<(UploadLink & { token: string })[]>(DK.links, []).find((x) => x.token === token && !x.revoked && x.expires_at > now());
  if (!l) return null;
  const lead = ls.get<any[]>('dk_leads', []).find((x) => x.id === l.lead_id);
  if (!lead || ['disbursed', 'rejected', 'not_interested'].includes(lead.status)) return null;
  return { first_name: lead.name.split(' ')[0], product: lead.product, ref: lead.ref, expires_at: l.expires_at, uploaded: ls.get<LeadDoc[]>(DK.docs, []).filter((d) => d.lead_id === l.lead_id).map((d) => ({ doc_type: d.doc_type, status: d.status, reason: d.reject_reason })) };
}
export async function customerUpload(token: string, docType: string, file: File) {
  const bad = checkFile(file); if (bad) throw new Error(bad);
  if (LIVE) {
    const c = await sb();
    const fd = new FormData(); fd.append('token', token); fd.append('doc_type', docType); fd.append('file', file, file.name);
    const r = await c.functions.invoke('customer-upload', { body: fd });
    if (r.error) {
      let msg = 'Upload failed. Please try again.';
      try { const body = await (r.error as any).context?.json?.(); if (body?.error) msg = body.error; } catch { /* keep default */ }
      throw new Error(msg);
    }
    return;
  }
  const l = ls.get<(UploadLink & { token: string })[]>(DK.links, []).find((x) => x.token === token && !x.revoked);
  if (!l) throw new Error('This upload link has expired or was switched off.');
  const path = `${l.lead_id}/${uid()}-${safeName(file.name)}`; demoFiles.set(path, file);
  ls.set(DK.docs, [{ id: uid(), created_at: now(), lead_id: l.lead_id, doc_type: docType, file_name: file.name, storage_path: path, mime: file.type, size_bytes: file.size, uploaded_via: 'customer', uploaded_by: 'Customer', status: 'uploaded' }, ...ls.get<LeadDoc[]>(DK.docs, [])]);
}
