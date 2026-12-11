// SLiQ (ValuEnable) loan-against-investments journey: makes the short-lived SDK token on the server,
// so the SLiQ client secret never reaches the browser.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   SLIQ_CLIENT_ID, SLIQ_CLIENT_SECRET     — from SLiQ
//   SLIQ_API_BASE (optional)               — default UAT https://apiuat.valuenable.in ; set the production URL to go live
// Until the two secrets are set, this answers { configured: false } and the website uses its normal apply form.
//
// POST { ref, mobile }                 → { configured, token, reqId }
// POST { ref, mobile, event: 'closed' } → logs that the customer left the SLiQ journey
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });
  const id = Deno.env.get('SLIQ_CLIENT_ID'), secret = Deno.env.get('SLIQ_CLIENT_SECRET');
  const base = (Deno.env.get('SLIQ_API_BASE') || 'https://apiuat.valuenable.in').replace(/\/+$/, '');
  try {
    const { ref = '', mobile = '', event = '' } = await req.json().catch(() => ({}));
    if (!/^[6-9]\d{9}$/.test(String(mobile)) || !/^DK[A-Z0-9]{7}$/.test(String(ref).toUpperCase())) return json(400, { error: 'Invalid details.' });
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    // Only for a real, recent DigiKarz enquiry from this same mobile — stops anyone minting tokens for other numbers.
    const { data: lead } = await db.from('leads').select('id, product, created_at').eq('ref', String(ref).toUpperCase()).eq('mobile', mobile).maybeSingle();
    if (!lead || lead.product !== 'securities' || Date.now() - Date.parse(lead.created_at) > 2 * 864e5) return json(404, { error: 'Enquiry not found.' });

    if (event === 'closed') {
      await db.from('lead_activity').insert({ lead_id: lead.id, actor: 'Website', kind: 'update', text: 'Customer closed the SLiQ loan journey' });
      return json(200, { ok: true });
    }
    if (!id || !secret) return json(200, { configured: false });

    const since = new Date(Date.now() - 36e5).toISOString();
    const { count } = await db.from('lead_activity').select('id', { count: 'exact', head: true }).eq('lead_id', lead.id).like('text', 'Opened the SLiQ%').gte('created_at', since);
    if ((count || 0) >= 5) return json(429, { error: 'Too many attempts. Please try again later.' });

    const r = await fetch(`${base}/lamf/customer/generate-sdk-token`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: id, clientSecret: secret, phoneNumber: '+91' + mobile }), // no verificationTime: the customer always verifies by OTP
    });
    const out = await r.json().catch(() => ({}));
    const token = out?.data?.token;
    const reqId = Array.isArray(out?.data?.req_id) ? out.data.req_id[0] : out?.data?.req_id;
    if (!r.ok || out?.status !== 'success' || !token) {
      console.error('SLiQ token error', r.status, JSON.stringify(out).slice(0, 300));
      return json(502, { configured: true, error: 'The loan partner is not reachable right now.' });
    }
    await db.from('lead_activity').insert({ lead_id: lead.id, actor: 'Website', kind: 'update', text: 'Opened the SLiQ loan journey (shares / mutual funds / insurance)' });
    return json(200, { configured: true, token, reqId });
  } catch (e) {
    console.error(e);
    return json(500, { error: 'Something went wrong.' });
  }
});
