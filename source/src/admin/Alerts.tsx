import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, MessageCircle, SkipForward, Loader2, Mail, Undo2, UserPlus, FileText, Sparkles } from 'lucide-react';
import { Link, useRouter } from '../lib/router';
import { statusOf, statusLabel, STATUSES, type Status } from '../lib/store';
import { listNotices, markRead, listOutbox, setMsgStatus, waLink, getAlertStatuses, setAlertStatuses, getEmailFrom, setEmailFrom, ALERT_STATUSES, MSG_STATUS, type Notice, type OutMsg } from '../lib/alerts';
import { useAdmin, Panel, btnPrimary, btnGhost, sel, ago, dateTime } from './ui';

/* ───────── bell with a dropdown of the latest notifications ───────── */
export function NotificationBell({ dark }: { dark?: boolean }) {
  const { go } = useRouter();
  const [list, setList] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const load = useCallback(() => listNotices().then(setList).catch(() => {}), []);
  useEffect(() => { load(); const t = setInterval(load, 45000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const unread = list.filter((n) => !n.read_at);
  const icon = { new_lead: Sparkles, assigned: UserPlus, document: FileText, task: Bell, system: Bell };
  return (
    <div ref={box} className="relative">
      <button onClick={() => { setOpen(!open); if (!open) load(); }} className={`relative grid size-10 place-items-center rounded-full ${dark ? 'hover:bg-ice' : 'hover:bg-white'}`} aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ''}`}>
        <Bell className="size-[18px]" />
        {unread.length > 0 && <span className="absolute right-1 top-1 min-w-4 rounded-full bg-[#C0392B] px-1 text-center text-[10px] font-bold leading-4 text-white">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>
      {open && (
        <div className="absolute left-0 top-12 z-[80] w-[340px] max-w-[85vw] overflow-hidden rounded-2xl bg-white shadow-lift ring-1 ring-charcoal/10 max-lg:left-auto max-lg:right-0">
          <div className="flex items-center justify-between border-b border-charcoal/5 px-4 py-3"><p className="font-bold">Notifications</p>
            {unread.length > 0 && <button className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-sapphire" onClick={async () => { await markRead(unread.map((n) => n.id)); load(); }}><CheckCheck className="size-4" />Mark all read</button>}</div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {list.length === 0 && <li className="px-4 py-6 text-center text-[13.5px] text-charcoal/55">Nothing yet. New leads, assignments and documents from customers or partners show up here.</li>}
            {list.map((n) => { const I = icon[n.kind] || Bell; return (
              <li key={n.id}><button className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-ivory ${n.read_at ? '' : 'bg-ice/60'}`} onClick={async () => { if (!n.read_at) await markRead([n.id]); setOpen(false); load(); if (n.lead_id) go(`admin/lead/${n.lead_id}`); }}>
                <I className="mt-0.5 size-4 flex-none text-sapphire" />
                <span className="min-w-0"><span className={`block truncate text-[13.5px] ${n.read_at ? '' : 'font-bold'}`}>{n.title}</span>{n.body && <span className="block truncate text-[12.5px] text-charcoal/60">{n.body}</span>}<span className="block text-[11.5px] text-charcoal/45">{ago(n.created_at)}</span></span>
              </button></li>
            ); })}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ───────── outbox: customer update messages ───────── */
export default function Messages() {
  const { me, leads, toast } = useAdmin();
  const [rows, setRows] = useState<OutMsg[] | null>(null);
  const [tab, setTab] = useState<'pending' | 'done'>('pending');
  const [err, setErr] = useState('');
  const load = useCallback(() => listOutbox(leads).then((r) => { setRows(r); setErr(''); }).catch((e) => setErr(e.message)), [leads]);
  useEffect(() => { load(); }, [load]);
  const pending = (rows || []).filter((m) => m.status === 'pending');
  const done = (rows || []).filter((m) => m.status !== 'pending');
  const act = async (m: OutMsg, s: 'manual_sent' | 'skipped' | 'pending') => { try { await setMsgStatus(m, s, me.name); await load(); toast(s === 'manual_sent' ? 'Marked as sent' : s === 'skipped' ? 'Skipped' : 'Moved back to “To send”'); } catch (x: any) { setErr(x.message); } };
  const list = tab === 'pending' ? pending : done;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-[24px] font-bold md:text-[28px]">Customer messages</h1>
        <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-charcoal/10">{([['pending', `To send (${pending.length})`], ['done', 'Sent & skipped']] as const).map(([id, l]) => <button key={id} onClick={() => setTab(id)} className={`rounded-full px-4 py-2 text-[13.5px] font-semibold ${tab === id ? 'bg-navy text-ivory' : 'text-charcoal/65'}`}>{l}</button>)}</div></div>
      <Panel><p className="text-[13.5px] text-charcoal/65">When a lead’s status changes, DigiKarz prepares an update for the customer (only if they agreed to receive updates). Tap <b>Send on WhatsApp</b> to open WhatsApp with the message ready, send it, then come back. It’s marked as sent. Messages not sent within 7 days are skipped automatically. Which statuses send updates is set in <Link to="admin/settings" className="font-semibold text-sapphire">Settings</Link>.</p></Panel>
      {err && <p className="rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] text-[#A2381F]">{err}</p>}
      {!rows ? <div className="grid h-40 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>
        : list.length === 0 ? <Panel><p className="text-[14px] text-charcoal/60">{tab === 'pending' ? 'All caught up. No customer updates waiting.' : 'Nothing sent yet.'}</p></Panel>
        : <ul className="grid gap-2">{list.map((m) => { const l = leads.find((x) => x.id === m.lead_id); return (
          <li key={m.id} className="rounded-2xl bg-white p-4 shadow-soft ring-1 ring-charcoal/5">
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              {l ? <Link to={`admin/lead/${l.id}`} className="font-bold text-navy hover:underline">{l.name}</Link> : <b>Lead</b>}
              <span className="text-charcoal/55">+91 {m.to_mobile}{m.to_email ? ` · ${m.to_email}` : ''}</span>
              <span className="rounded-full bg-ice px-2 py-0.5 text-[11.5px] font-bold text-navy">{statusLabel(m.event, l?.product)}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${MSG_STATUS[m.status].cls}`}>{MSG_STATUS[m.status].label}</span>
              {m.email_sent_at && <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F1EC] px-2 py-0.5 text-[11.5px] font-bold text-[#2F7D6B]"><Mail className="size-3" />Emailed</span>}
              <span className="ml-auto text-[12px] text-charcoal/50">{m.status === 'pending' ? ago(m.created_at) : `${m.sent_by ? m.sent_by + ' · ' : ''}${dateTime(m.sent_at || m.created_at)}`}</span>
            </div>
            <p className="mt-2 rounded-xl bg-ivory px-3 py-2 text-[14px] [overflow-wrap:anywhere]">{m.body}</p>
            {m.error && <p className="mt-1 text-[12px] text-[#A2381F]">{m.error}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {m.status === 'pending' ? <>
                <a href={waLink(m)} target="_blank" rel="noopener noreferrer" onClick={() => setTimeout(() => act(m, 'manual_sent'), 800)} className={`${btnPrimary} !min-h-10`}><MessageCircle className="size-4" />Send on WhatsApp</a>
                <button className={`${btnGhost} !min-h-10`} onClick={() => act(m, 'skipped')}><SkipForward className="size-4" />Skip</button>
              </> : m.status !== 'sent' && <button className={`${btnGhost} !min-h-10`} onClick={() => act(m, 'pending')}><Undo2 className="size-4" />Move back to “To send”</button>}
            </div>
          </li>
        ); })}</ul>}
    </div>
  );
}

/* ───────── settings: which statuses send customer updates, email sender ───────── */
export function CustomerAlertsPanel() {
  const { toast } = useAdmin();
  const [on, setOn] = useState<Status[] | null>(null);
  const [from, setFrom] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { getAlertStatuses().then(setOn).catch(() => setOn([])); getEmailFrom().then(setFrom).catch(() => {}); }, []);
  if (!on) return null;
  return (
    <Panel title="Customer updates">
      <p className="text-[13.5px] text-charcoal/65">Send the customer an update when their application reaches these stages (only customers who agreed to receive updates):</p>
      <div className="mt-2 flex flex-wrap gap-2">{ALERT_STATUSES.map((s) => { const active = on.includes(s); return (
        <button key={s} type="button" onClick={async () => { const next = active ? on.filter((x) => x !== s) : [...on, s]; setOn(next); try { await setAlertStatuses(next); toast('Saved'); } catch (x: any) { setErr(x.message); } }}
          className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ring-1 ${active ? 'bg-navy text-ivory ring-navy' : 'bg-white text-charcoal/60 ring-charcoal/15'}`}>{active ? '✓ ' : ''}{STATUSES.find((x) => x.id === s)?.label || statusOf(s).label}</button>
      ); })}</div>
      <p className="mt-2 text-[12px] text-charcoal/55">“Rejected” is off by default: it’s kinder to call the customer first.</p>
      <div className="mt-4 grid gap-2">
        <label className="label !mb-0" htmlFor="em-from">Automatic email sender (optional)</label>
        <div className="flex flex-wrap gap-2"><input id="em-from" className={`${sel} min-w-[260px] flex-1`} placeholder="DigiKarz <updates@yourdomain.in>" value={from} onChange={(e) => setFrom(e.target.value)} />
          <button className={btnGhost} onClick={async () => { try { await setEmailFrom(from); setErr(''); toast('Saved'); } catch (x: any) { setErr(x.message); } }}>Save</button></div>
        <p className="text-[12px] text-charcoal/55">Emails go out automatically once this address is set <b>and</b> a Resend API key is added in Supabase → Edge Functions → Secrets as <code>RESEND_API_KEY</code>. Until then, updates wait in Messages for one-tap WhatsApp sending.</p>
      </div>
      {err && <p className="err">{err}</p>}
    </Panel>
  );
}
