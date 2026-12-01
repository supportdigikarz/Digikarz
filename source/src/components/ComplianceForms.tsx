import { useState } from 'react';
import { Loader2, CheckCircle2, Search } from 'lucide-react';
import { submitGrievance, trackGrievance, submitDataRequest, G_CATS, G_STATUS, DR_KINDS, type GCat, type DRKind, type GStatus } from '../lib/compliance';

const box = 'rounded-[24px] bg-white p-5 shadow-soft ring-1 ring-charcoal/5 md:p-6';
const btn = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-navy px-6 text-[15px] font-semibold text-white disabled:opacity-60';
const okMobile = (m: string) => /^[6-9][0-9]{9}$/.test(m);

function Done({ ticket, what }: { ticket: string; what: string }) {
  return (
    <div className="grid justify-items-start gap-2">
      <p className="flex items-center gap-2 text-[18px] font-bold"><CheckCircle2 className="size-6 text-[#2F7D6B]" />{what} received</p>
      <p className="text-[15px] text-charcoal/75">Your ticket number is <b className="font-mono text-navy">{ticket}</b>. Please note it down. We reply within 30 days, usually much sooner.</p>
    </div>
  );
}

/** Website: raise a complaint. */
export function GrievanceForm() {
  const [f, setF] = useState({ name: '', mobile: '', email: '', lead_ref: '', category: 'service' as GCat, details: '' });
  const [tried, setTried] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ticket, setTicket] = useState('');
  const e = { name: f.name.trim().length < 2, mobile: !okMobile(f.mobile), details: f.details.trim().length < 10, email: !!f.email && !/^\S+@\S+\.\S+$/.test(f.email) };
  if (ticket) return <div className={box}><Done ticket={ticket} what="Complaint" /></div>;
  return (
    <form noValidate className={`${box} grid gap-4`} onSubmit={async (ev) => {
      ev.preventDefault(); setTried(true); if (Object.values(e).some(Boolean)) return; setBusy(true); setErr('');
      try { setTicket(await submitGrievance({ ...f, name: f.name.trim(), details: f.details.trim(), lead_ref: f.lead_ref.trim() || undefined, email: f.email.trim() || undefined })); } catch (x: any) { setErr(x.message); }
      setBusy(false);
    }}>
      <h3 className="text-[20px] font-bold">Raise a complaint</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="gr-n">Your name</label><input id="gr-n" className="field" value={f.name} aria-invalid={tried && e.name} onChange={(x) => setF({ ...f, name: x.target.value })} />{tried && e.name && <p className="err">Enter your name.</p>}</div>
        <div><label className="label" htmlFor="gr-m">Mobile number</label><input id="gr-m" className="field" inputMode="numeric" value={f.mobile} aria-invalid={tried && e.mobile} onChange={(x) => setF({ ...f, mobile: x.target.value.replace(/\D/g, '').slice(0, 10) })} />{tried && e.mobile && <p className="err">Enter a valid 10-digit mobile.</p>}</div>
        <div><label className="label" htmlFor="gr-e">Email (optional)</label><input id="gr-e" type="email" className="field" value={f.email} aria-invalid={tried && e.email} onChange={(x) => setF({ ...f, email: x.target.value })} />{tried && e.email && <p className="err">Enter a valid email.</p>}</div>
        <div><label className="label" htmlFor="gr-r">Application reference (if you have one)</label><input id="gr-r" className="field" placeholder="DK…" value={f.lead_ref} onChange={(x) => setF({ ...f, lead_ref: x.target.value.toUpperCase().slice(0, 12) })} /></div>
      </div>
      <div><label className="label" htmlFor="gr-c">What is it about?</label><select id="gr-c" className="field" value={f.category} onChange={(x) => setF({ ...f, category: x.target.value as GCat })}>{Object.entries(G_CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div><label className="label" htmlFor="gr-d">Tell us what happened</label><textarea id="gr-d" className="field" rows={5} maxLength={3000} value={f.details} aria-invalid={tried && e.details} onChange={(x) => setF({ ...f, details: x.target.value })} />{tried && e.details && <p className="err">Please describe the problem (at least 10 characters).</p>}</div>
      <p className="text-[13px] text-charcoal/60">Don’t include card numbers, OTPs, passwords or Aadhaar numbers.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button className={btn} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : 'Submit complaint'}</button>
    </form>
  );
}

/** Website: track a complaint with ticket + mobile. */
export function GrievanceTracker() {
  const [t, setT] = useState(''); const [m, setM] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [res, setRes] = useState<{ ticket: string; status: GStatus; created_at: string; due_at: string; resolution?: string | null } | null>(null);
  return (
    <form noValidate className={`${box} grid gap-3`} onSubmit={async (ev) => {
      ev.preventDefault(); setErr(''); setRes(null);
      if (!/^GR[A-Z0-9]{6}$/i.test(t.trim()) || !okMobile(m)) { setErr('Enter your ticket number (GR…) and the mobile you used.'); return; }
      setBusy(true); try { const r = await trackGrievance(t, m); if (r) setRes(r); else setErr('No complaint found with this ticket and mobile.'); } catch (x: any) { setErr(x.message); } setBusy(false);
    }}>
      <h3 className="text-[20px] font-bold">Track a complaint</h3>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div><label className="label" htmlFor="gt-t">Ticket number</label><input id="gt-t" className="field" placeholder="GR…" value={t} onChange={(x) => setT(x.target.value.toUpperCase().slice(0, 8))} /></div>
        <div><label className="label" htmlFor="gt-m">Mobile number</label><input id="gt-m" className="field" inputMode="numeric" value={m} onChange={(x) => setM(x.target.value.replace(/\D/g, '').slice(0, 10))} /></div>
        <button className={btn} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <><Search className="size-4" />Check</>}</button>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
      {res && <div className="rounded-2xl bg-ivory p-4 text-[15px]">
        <p><b className="font-mono">{res.ticket}</b> · <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-bold ${G_STATUS[res.status].cls}`}>{G_STATUS[res.status].label}</span></p>
        <p className="mt-1 text-charcoal/70">Received {new Date(res.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}. {['resolved', 'closed'].includes(res.status) ? '' : `We aim to resolve it by ${new Date(res.due_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}.`}</p>
        {res.resolution && <p className="mt-2"><b>Our response:</b> {res.resolution}</p>}
      </div>}
    </form>
  );
}

/** Website (Privacy page): exercise data rights under the DPDP Act. */
export function DataRightsForm() {
  const [f, setF] = useState({ name: '', mobile: '', email: '', kind: 'access' as DRKind, details: '' });
  const [tried, setTried] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ticket, setTicket] = useState('');
  const e = { name: f.name.trim().length < 2, mobile: !okMobile(f.mobile), email: !!f.email && !/^\S+@\S+\.\S+$/.test(f.email) };
  if (ticket) return <div className={box}><Done ticket={ticket} what="Request" /><p className="mt-2 text-[14px] text-charcoal/65">To protect you, we’ll call the mobile number on record to confirm it’s really you before we act.</p></div>;
  return (
    <form noValidate className={`${box} grid gap-4`} onSubmit={async (ev) => {
      ev.preventDefault(); setTried(true); if (Object.values(e).some(Boolean)) return; setBusy(true); setErr('');
      try { setTicket(await submitDataRequest({ ...f, name: f.name.trim(), email: f.email.trim() || undefined, details: f.details.trim() || undefined })); } catch (x: any) { setErr(x.message); }
      setBusy(false);
    }}>
      <h3 className="text-[20px] font-bold">Your data rights</h3>
      <p className="text-[14.5px] text-charcoal/70">You can ask for a copy of your data, ask us to correct it, ask us to delete it, or withdraw your consent. Use the mobile number you gave us.</p>
      <div><label className="label" htmlFor="dr-k">What would you like?</label><select id="dr-k" className="field" value={f.kind} onChange={(x) => setF({ ...f, kind: x.target.value as DRKind })}>{Object.entries(DR_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="dr-n">Your name</label><input id="dr-n" className="field" value={f.name} aria-invalid={tried && e.name} onChange={(x) => setF({ ...f, name: x.target.value })} />{tried && e.name && <p className="err">Enter your name.</p>}</div>
        <div><label className="label" htmlFor="dr-m">Mobile number</label><input id="dr-m" className="field" inputMode="numeric" value={f.mobile} aria-invalid={tried && e.mobile} onChange={(x) => setF({ ...f, mobile: x.target.value.replace(/\D/g, '').slice(0, 10) })} />{tried && e.mobile && <p className="err">Enter a valid 10-digit mobile.</p>}</div>
        <div className="sm:col-span-2"><label className="label" htmlFor="dr-e">Email (optional)</label><input id="dr-e" type="email" className="field" value={f.email} aria-invalid={tried && e.email} onChange={(x) => setF({ ...f, email: x.target.value })} />{tried && e.email && <p className="err">Enter a valid email.</p>}</div>
      </div>
      <div><label className="label" htmlFor="dr-d">Details (optional)</label><textarea id="dr-d" className="field" rows={3} maxLength={3000} value={f.details} onChange={(x) => setF({ ...f, details: x.target.value })} placeholder={f.kind === 'correction' ? 'What should be corrected?' : ''} /></div>
      {err && <p className="err" role="alert">{err}</p>}
      <button className={btn} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : 'Send request'}</button>
      <p className="text-[12.5px] text-charcoal/55">Some data may have to be kept for a while when the law or a lender requires it (for example for an active loan). We’ll tell you if that applies.</p>
    </form>
  );
}
