// Sends queued customer update emails (outbound_messages) through Resend, when connected.
// Runs every 10 minutes (pg_cron). Does nothing until both are set:
//   • Edge Function secret RESEND_API_KEY  (Supabase → Edge Functions → Secrets)
//   • app_settings 'email_from', e.g. "DigiKarz <updates@yourdomain.in>" (a domain verified in Resend)
// WhatsApp messages stay in the admin Outbox for one-tap sending by the team.
// Messages older than 7 days are marked skipped, so connecting a provider later never sends stale updates.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

Deno.serve(async () => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  await sb.from('outbound_messages').update({ status: 'skipped', error: 'Not sent within 7 days' }).eq('status', 'pending').lt('created_at', weekAgo);

  const key = Deno.env.get('RESEND_API_KEY');
  const { data: fromRow } = await sb.from('app_settings').select('value').eq('key', 'email_from').maybeSingle();
  const from = typeof fromRow?.value === 'string' ? fromRow.value : '';
  if (!key || !from) return new Response(JSON.stringify({ sent: 0, note: 'Email provider not connected' }), { headers: { 'Content-Type': 'application/json' } });

  const { data: rows } = await sb.from('outbound_messages').select('id, to_email, body, event').eq('status', 'pending').is('email_sent_at', null).not('to_email', 'is', null).gte('created_at', weekAgo).limit(50);
  let sent = 0, failed = 0;
  for (const m of rows || []) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [m.to_email], subject: 'Update on your DigiKarz application', html: `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${esc(m.body)}</p><p style="font-family:Arial,sans-serif;font-size:12px;color:#666">DigiKarz never asks for your OTP, PIN or passwords.</p>`, text: m.body }),
    });
    if (r.ok) { sent++; await sb.from('outbound_messages').update({ email_sent_at: new Date().toISOString() }).eq('id', m.id); }
    else { failed++; await sb.from('outbound_messages').update({ error: `Email failed (${r.status})` }).eq('id', m.id); }
  }
  return new Response(JSON.stringify({ sent, failed }), { headers: { 'Content-Type': 'application/json' } });
});
