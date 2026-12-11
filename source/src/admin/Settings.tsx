import { hrefFor } from '../lib/router';
import { useState } from 'react';
import { setSla } from '../lib/tasks';
import { CustomerAlertsPanel } from './Alerts';
import { Database, Download, RotateCcw, LogOut, Globe, Search, Eye, EyeOff, Loader2 } from 'lucide-react';
import { LIVE, ROLES, STATUSES, PW_MIN, can, resetDemo, toCSV, download, updatePassword } from '../lib/store';
import { useAdmin, Panel, btnGhost, btnPrimary, today } from './ui';

export default function Settings({ onOut }: { onOut: () => void }) {
  const { me, leads, team, reload, toast } = useAdmin();
  return (
    <div className="grid gap-4">
      <h1 className="text-[24px] font-bold md:text-[28px]">Settings</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="My account">
          <dl className="grid gap-2 text-[14px]">{[['Name', me.name], ['Email', me.email], ['Role', ROLES[me.role]]].map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-charcoal/5 pb-2 last:border-0"><dt className="text-charcoal/55">{k}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>
          <button className={`${btnGhost} mt-4`} onClick={onOut}><LogOut className="size-4" />Sign out</button>
        </Panel>
        <Panel title="Change password">
          {LIVE
            ? <NewPasswordForm submitLabel="Change password" onSaved={() => toast('Password changed')} />
            : <p className="text-[14px] leading-relaxed text-charcoal/70">Demo mode has no passwords. Once Supabase is connected, each team member can change their own password here.</p>}
        </Panel>
        <Panel title="Database">
          <div className="flex items-start gap-3"><Database className={`mt-0.5 size-5 flex-none ${LIVE ? 'text-[#2F7D6B]' : 'text-gold-dark'}`} />
            <p className="text-[14px] leading-relaxed text-charcoal/75">{LIVE ? <><b>Live.</b> Connected to Supabase. Leads from the website are saved securely, and each team member sees only what their role allows.</> : <><b>Demo mode.</b> No database is connected, so sample leads live only in this browser. Follow SETUP.md (in the project zip) to connect Supabase. After that, real leads from your website appear here.</>}</p></div>
        </Panel>
      </div>
      {me.role === 'admin' && <SlaPanel />}
      {me.role === 'admin' && <CustomerAlertsPanel />}
      <Panel title="Data">
        <div className="flex flex-wrap gap-2">
          {can(me, 'export') && <button className={btnPrimary} onClick={() => { download(`digikarz-all-leads-${today()}.csv`, toCSV(leads, team)); toast(`Exported ${leads.length} leads`); }}><Download className="size-4" />Export all leads (Excel / CSV)</button>}
          {!LIVE && <button className={btnGhost} onClick={async () => { if (!window.confirm('Reset the demo? All demo changes in this browser will be replaced with fresh sample data.')) return; resetDemo(); window.location.href = hrefFor('admin'); window.location.reload(); }}><RotateCcw className="size-4" />Reset demo data</button>}
          <button className={btnGhost} onClick={() => reload().then(() => toast('Refreshed'))}>Refresh</button>
        </div>
        <p className="mt-3 text-[12.5px] text-charcoal/55">Exported files hold customer details. Store them safely and share only inside your team.</p>
      </Panel>
      <Panel title="Status meanings">
        <ul className="grid gap-2 text-[14px] sm:grid-cols-2">{STATUSES.map((s) => (
          <li key={s.id} className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${s.cls}`}>{s.label}</span><span className="text-charcoal/60">{({ new: 'Just arrived, nobody has called yet', contacted: 'Spoke to the customer', docs_pending: 'Waiting for documents', sent_to_bank: 'File logged with the bank / card applied', approved: 'Bank sanctioned the loan or approved the card', disbursed: 'Money paid out / card issued', rejected: 'Bank declined', not_interested: 'Customer dropped out' } as Record<string, string>)[s.id]}</span></li>
        ))}</ul>
      </Panel>
      <Panel title="Website">
        <div className="flex flex-wrap gap-2"><a href={hrefFor('home')} className={btnGhost}><Globe className="size-4" />Open website</a><a href={hrefFor('track')} className={btnGhost}><Search className="size-4" />Customer tracking page</a></div>
        <p className="mt-3 text-[12.5px] text-charcoal/55">Customers track their application with the reference number (starts with DK) and their mobile number.</p>
      </Panel>
    </div>
  );
}

/** New password + confirm. Used in Settings and on the "Set a new password" screen after a reset / invite email. */
export function NewPasswordForm({ submitLabel, onSaved }: { submitLabel: string; onSaved: () => void }) {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  return (
    <form noValidate className="grid gap-3" onSubmit={async (e) => {
      e.preventDefault(); setErr('');
      if (pw.length < PW_MIN) { setErr(`Use at least ${PW_MIN} characters.`); return; }
      if (pw !== pw2) { setErr('The two passwords do not match.'); return; }
      setBusy(true);
      try { await updatePassword(pw); setPw(''); setPw2(''); onSaved(); } catch (x: any) { setErr(x.message); }
      setBusy(false);
    }}>
      <div><label className="label" htmlFor="np-1">New password</label>
        <div className="relative"><input id="np-1" type={show ? 'text' : 'password'} className="field pr-12" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-1 grid w-10 place-items-center text-charcoal/55" aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>
        <p className="mt-1 text-[12px] text-charcoal/55">At least {PW_MIN} characters. A short sentence is easy to remember and hard to guess.</p></div>
      <div><label className="label" htmlFor="np-2">Type it again</label><input id="np-2" type={show ? 'text' : 'password'} className="field" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
      {err && <p className="err" role="alert">{err}</p>}
      <button className={btnPrimary} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : submitLabel}</button>
    </form>
  );
}

/** Admins set how fast a new lead must get its first call; late leads are flagged on the dashboard and leads list. */
function SlaPanel() {
  const { sla, setSlaLocal, toast } = useAdmin();
  const [v, setV] = useState(String(sla)); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  return (
    <Panel title="Response time target">
      <p className="text-[13.5px] text-charcoal/65">New leads still not worked on after this time are flagged in red on the dashboard and the leads list, so nobody waits too long for a call.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div><label className="label" htmlFor="sla-m">Call new leads within (minutes)</label><input id="sla-m" className="field !min-h-11 !w-40 !rounded-xl !py-2" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, '').slice(0, 4))} /></div>
        <div className="flex flex-wrap gap-1.5 pb-1">{[15, 30, 60, 120, 240].map((m) => <button key={m} type="button" className="rounded-full bg-white px-3 py-1.5 text-[13px] ring-1 ring-charcoal/15 hover:ring-navy/40" onClick={() => setV(String(m))}>{m < 60 ? `${m} min` : `${m / 60} h`}</button>)}</div>
        <button className={btnPrimary} disabled={busy} onClick={async () => {
          const n = Number(v); if (!(n >= 5 && n <= 1440)) { setErr('Between 5 minutes and 24 hours (1440).'); return; }
          setBusy(true); setErr(''); try { await setSla(n); setSlaLocal(n); toast('Target saved'); } catch (x: any) { setErr(x.message); } setBusy(false);
        }}>Save</button>
      </div>
      {err && <p className="err">{err}</p>}
    </Panel>
  );
}
