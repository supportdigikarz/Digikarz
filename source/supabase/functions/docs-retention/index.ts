// Daily clean-up: deletes customer documents 90 days after their lead was closed
// (disbursed, rejected or not interested), and removes old upload links.
// Safe to call any time: it only ever deletes what is already past the 90 days.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const KEEP_DAYS = 90;

Deno.serve(async () => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const cutoff = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();
  let files = 0; const leads = new Set<string>();
  for (let round = 0; round < 20; round++) {
    const { data, error } = await sb.from('lead_documents').select('id, storage_path, lead_id, leads!inner(closed_at)').lt('leads.closed_at', cutoff).limit(500);
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
    if (!data || data.length === 0) break;
    const rm = await sb.storage.from('lead-docs').remove(data.map((d) => d.storage_path));
    if (rm.error) return new Response(JSON.stringify({ error: rm.error.message }), { status: 500 });
    await sb.from('lead_documents').delete().in('id', data.map((d) => d.id));
    data.forEach((d) => leads.add(d.lead_id)); files += data.length;
  }
  for (const id of leads) await sb.from('lead_activity').insert({ lead_id: id, actor: 'System', kind: 'update', text: `Documents deleted automatically, ${KEEP_DAYS} days after the application closed` });
  const old = new Date(Date.now() - 30 * 864e5).toISOString();
  await sb.from('upload_links').delete().lt('expires_at', old);
  return new Response(JSON.stringify({ deleted_files: files, leads: leads.size }), { headers: { 'Content-Type': 'application/json' } });
});
