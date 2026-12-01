// Customer document upload through a private link (no login).
// The link's token is checked here; files go to the private "lead-docs" bucket.
// Called from the website with the public anon key: POST multipart/form-data { token, doc_type, file }.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES_PER_LINK = 40;
const MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const CLOSED = new Set(['disbursed', 'rejected', 'not_interested']);

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const sha256 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((b) => b.toString(16).padStart(2, '0')).join('');

/** Check the file really is what its type says (first bytes), so renamed files are refused. */
function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });
  try {
    // Accepts multipart/form-data { token, doc_type, file } (the website), or JSON { token, doc_type, file_name, data_base64 }.
    const ctype = req.headers.get('content-type') || '';
    let token = '', docType = '', origName = '', bytes: Uint8Array | null = null;
    if (ctype.includes('multipart/form-data')) {
      const form = await req.formData();
      token = String(form.get('token') || ''); docType = String(form.get('doc_type') || '');
      const file = form.get('file');
      if (file instanceof File) { if (file.size > MAX_BYTES) return json(400, { error: 'Each file must be under 10 MB.' }); origName = file.name; bytes = new Uint8Array(await file.arrayBuffer()); }
    } else if (ctype.includes('application/json')) {
      const b = await req.json().catch(() => ({}));
      token = String(b.token || ''); docType = String(b.doc_type || ''); origName = String(b.file_name || '');
      if (typeof b.data_base64 === 'string' && b.data_base64.length <= Math.ceil(MAX_BYTES / 3) * 4) bytes = Uint8Array.from(atob(b.data_base64), (c) => c.charCodeAt(0));
    } else return json(400, { error: 'Send the file as a form upload.' });
    if (!token || token.length > 100) return json(400, { error: 'This link is not valid.' });
    if (!/^[a-z_]{2,40}$/.test(docType)) return json(400, { error: 'Choose which document this is.' });
    if (!bytes) return json(400, { error: 'Choose a file to upload (under 10 MB).' });
    if (bytes.length < 1 || bytes.length > MAX_BYTES) return json(400, { error: 'Each file must be under 10 MB.' });
    const mime = sniff(bytes);
    if (!mime || !MIME.has(mime)) return json(400, { error: 'Only PDF, JPG, PNG or WEBP files can be uploaded.' });

    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: link } = await sb.from('upload_links').select('id, lead_id, expires_at, revoked, uses').eq('token_hash', await sha256(token)).maybeSingle();
    if (!link || link.revoked || new Date(link.expires_at) <= new Date()) return json(410, { error: 'This upload link has expired or was switched off. Please ask DigiKarz for a new one.' });
    if (link.uses >= MAX_FILES_PER_LINK) return json(429, { error: 'Too many files on this link. Please ask DigiKarz for a new one.' });
    const { data: lead } = await sb.from('leads').select('id, status').eq('id', link.lead_id).single();
    if (!lead || CLOSED.has(lead.status)) return json(410, { error: 'This application is closed, so no more documents are needed.' });

    const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mime];
    const base = (origName || 'document').replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 60) || 'document';
    const fileName = `${base}.${ext}`;
    const path = `${lead.id}/${crypto.randomUUID()}-${fileName.replace(/\s+/g, '_')}`;
    const up = await sb.storage.from('lead-docs').upload(path, bytes, { contentType: mime, upsert: false });
    if (up.error) return json(500, { error: 'Upload failed. Please try again.' });
    const ins = await sb.from('lead_documents').insert({ lead_id: lead.id, doc_type: docType, file_name: fileName, storage_path: path, mime, size_bytes: bytes.length, uploaded_via: 'customer', uploaded_by: 'Customer' });
    if (ins.error) { await sb.storage.from('lead-docs').remove([path]); return json(500, { error: 'Upload failed. Please try again.' }); }
    await sb.from('upload_links').update({ uses: link.uses + 1 }).eq('id', link.id);
    await sb.from('lead_activity').insert({ lead_id: lead.id, actor: 'Customer', kind: 'update', text: `Customer uploaded a document (${docType.replace(/_/g, ' ')})` });
    return json(200, { ok: true });
  } catch (_e) {
    return json(500, { error: 'Upload failed. Please try again.' });
  }
});
