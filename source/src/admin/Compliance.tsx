import { useEffect, useState } from 'react';
import { Loader2, Search, ShieldAlert, Clock, CheckCircle2, XCircle, Eraser, BellOff, Bell } from 'lucide-react';
import { Link } from '../lib/router';
import { can, updateLead, type Lead } from '../lib/store';
import {
  listGrievances, updateGrievance, listDataRequests, updateDataRequest, listConsents, eraseLead, demoRecordConsent, overdue, daysLeft,
  G_CATS, G_STATUS, DR_KINDS, DR_STATUS, PURPOSES, type Grievance, type GStatus, type DataRequest, type DRStatus, type Consent,
} from '../lib/compliance';
import { useAdmin, Panel, Modal, btnPrimary, btnGhost, sel, dateTime, ago } from './ui';

const Pill = ({ cls, children }: { cls: string; children: React.ReactNode }) => <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-bold ${cls}`}>{children}</span>;
const Due = ({ due, done }: { due: string; done: boolean }) => done ? null : overdue(due, false)
  ? <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#A2381F]"><ShieldAlert className="size-3.5" />Overdue by {-daysLeft(due)} d</span>
  : <span className={`inline-flex items-center gap-1 text-[12px] ${daysLeft(due) <= 5 ? 'font-bold text-[#8A4E12]' : 'text-charcoal/55'}`}><Clock className="size-3.5" />{daysLeft(due)} days left</span>;

export default function Compliance({ tab }: { tab?: string }) {
  const { me } = useAdmin();
  const t = tab === 'requests' && me.role === 'admin' ? 'requests' : tab === 'consents' ? 'consents' : 'grievances';
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-[24px] font-bold md:text-[28px]">Compliance</h1>
        <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-charcoal/10">
          {([['grievances', 'Complaints'], ...(me.role === 'admin' ? [['requests', 'Data requests']] : []), ['consents', 'Consent lookup']] as [string, string][]).map(([id, l]) => (
            <Link key={id} to={id === 'grievances' ? 'admin/compliance' : `admin/compliance/${id}`} className={`rounded-full px-4 py-2 text-[13.5px] font-semibold ${t === id ? 'bg-navy text-ivory' : 'text-charcoal/65'}`}>{l}</Link>
          ))}
        </div></div>
      {t === 'grievances' && <Grievances />}
      {t === 'requests' && <DataRequests />}
      {t === 'consents' && <ConsentLookup />}
    </div>
  );
}

/* ───────── complaints ───────── */
function Grievances() {
  const { team, toast } = useAdmin();
  const [rows, setRows] = useState<Grievance[] | null>(null); const [err, setErr] = useState('');
  const [f, setF] = useState<'' | 'active' | GStatus>('active'); const [edit, setEdit] = useState<Grievance | null>(null);
  const load = () => listGrievances().then((r) => { setRows(r); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const active = (g: Grievance) => !['resolved', 'closed'].includes(g.status);
  const list = (rows || []).filter((g) => !f || (f === 'active' ? active(g) : g.status === f));
  const late = (rows || []).filter((g) => active(g) && overdue(g.due_at, false)).length;
  return (
    <>
      <Panel><p className="text-[13.5px] text-charcoal/65">Complaints from the website’s <b>Grievance Redressal</b> page arrive here with a ticket number (GR…). Resolve each within <b>30 days</b>; the customer can track progress with the ticket and their mobile. If not resolved, they can go to the lender and then the RBI Ombudsman.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2"><select className={`${sel} sm:w-64`} value={f} onChange={(e) => setF(e.target.value as any)} aria-label="Status"><option value="active">Open & in progress</option><option value="">All</option>{Object.entries(G_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          {late > 0 && <span className="text-[13px] font-bold text-[#A2381F]">{late} past the 30-day deadline</span>}</div></Panel>
      {err && <p className="rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] text-[#A2381F]">{err}</p>}
      {!rows ? <div className="grid h-32 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>
        : list.length === 0 ? <Panel><p className="text-[14px] text-charcoal/60">No complaints here.</p></Panel>
        : <ul className="grid gap-2">{list.map((g) => (
          <li key={g.id} className="rounded-2xl bg-white p-4 shadow-soft ring-1 ring-charcoal/5">
            <div className="flex flex-wrap items-center gap-2 text-[13px]"><b className="font-mono">{g.ticket}</b><Pill cls={G_STATUS[g.status].cls}>{G_STATUS[g.status].label}</Pill><span className="text-charcoal/60">{G_CATS[g.category]}</span><Due due={g.due_at} done={!['open', 'in_progress', 'escalated'].includes(g.status)} /><span className="ml-auto text-[12px] text-charcoal/50">{ago(g.created_at)}</span></div>
            <p className="mt-1.5 font-semibold">{g.name} <span className="font-normal text-charcoal/55">· +91 {g.mobile}{g.email ? ` · ${g.email}` : ''}</span>{g.lead_id && <> · <Link to={`admin/lead/${g.lead_id}`} className="text-[13px] font-semibold text-sapphire">Lead {g.lead_ref}</Link></>}{!g.lead_id && g.lead_ref && <span className="text-[13px] text-charcoal/55"> · ref {g.lead_ref} (not matched)</span>}</p>
            <p className="mt-1 text-[14px] text-charcoal/80 [overflow-wrap:anywhere]">{g.details}</p>
            {g.resolution && <p className="mt-2 rounded-xl bg-ivory px-3 py-2 text-[13px]"><b>Resolution:</b> {g.resolution}</p>}
            <div className="mt-2 flex items-center justify-between text-[12.5px] text-charcoal/55"><span>{g.assigned_to ? `Handled by ${team.find((t) => t.id === g.assigned_to)?.name || '—'}` : 'Not assigned'}</span><button className="font-semibold text-sapphire" onClick={() => setEdit(g)}>Update</button></div>
          </li>
        ))}</ul>}
      <GrievanceModal g={edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load(); toast('Complaint updated'); }} />
    </>
  );
}
function GrievanceModal({ g, onClose, onSaved }: { g: Grievance | null; onClose: () => void; onSaved: () => void }) {
  const { team } = useAdmin();
  const [f, setF] = useState<Partial<Grievance>>({}); const [last, setLast] = useState<string | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  if (g && last !== g.id) { setLast(g.id); setF({ status: g.status, assigned_to: g.assigned_to, resolution: g.resolution }); setErr(''); }
  return (
    <Modal open={!!g} onClose={() => { setLast(null); onClose(); }} title={`Complaint ${g?.ticket || ''}`}>
      <form noValidate className="grid gap-3" onSubmit={async (e) => {
        e.preventDefault(); if ((f.status === 'resolved' || f.status === 'closed') && !(f.resolution || '').trim()) { setErr('Write what was done before resolving. The customer sees this.'); return; }
        setBusy(true); setErr(''); try { await updateGrievance(g!.id, { status: f.status, assigned_to: f.assigned_to || null, resolution: f.resolution?.trim() || null }); setLast(null); onSaved(); } catch (x: any) { setErr(x.message); } setBusy(false);
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="gv-s">Status</label><select id="gv-s" className={sel} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as GStatus })}>{Object.entries(G_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          <div><label className="label" htmlFor="gv-a">Handled by</label><select id="gv-a" className={sel} value={f.assigned_to || ''} onChange={(e) => setF({ ...f, assigned_to: e.target.value || null })}><option value="">Not assigned</option>{team.filter((t) => t.active && t.role !== 'agent').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
        </div>
        <div><label className="label" htmlFor="gv-r">Resolution (shown to the customer when resolved)</label><textarea id="gv-r" className="field !rounded-xl" rows={4} maxLength={3000} value={f.resolution || ''} onChange={(e) => setF({ ...f, resolution: e.target.value })} /></div>
        {err && <p className="err">{err}</p>}
        <button className={btnPrimary} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : 'Save'}</button>
      </form>
    </Modal>
  );
}

/* ───────── data requests (admins) ───────── */
function DataRequests() {
  const { me, leads, toast } = useAdmin();
  const [rows, setRows] = useState<DataRequest[] | null>(null); const [err, setErr] = useState(''); const [edit, setEdit] = useState<DataRequest | null>(null);
  const load = () => listDataRequests().then((r) => { setRows(r); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  return (
    <>
      <Panel><p className="text-[13.5px] text-charcoal/65">Requests from customers under the Digital Personal Data Protection Act, from the website’s <b>Privacy Policy</b> page. <b>Always confirm the person’s identity first</b> (call the mobile on record) before sharing, correcting or deleting anything. Respond within 30 days.</p></Panel>
      {err && <p className="rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] text-[#A2381F]">{err}</p>}
      {!rows ? <div className="grid h-32 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>
        : rows.length === 0 ? <Panel><p className="text-[14px] text-charcoal/60">No data requests yet.</p></Panel>
        : <ul className="grid gap-2">{rows.map((d) => { const matches = leads.filter((l) => l.mobile === d.mobile); return (
          <li key={d.id} className="rounded-2xl bg-white p-4 shadow-soft ring-1 ring-charcoal/5">
            <div className="flex flex-wrap items-center gap-2 text-[13px]"><b className="font-mono">{d.ticket}</b><Pill cls={DR_STATUS[d.status].cls}>{DR_STATUS[d.status].label}</Pill><b>{DR_KINDS[d.kind]}</b><Due due={d.due_at} done={d.status === 'done' || d.status === 'rejected'} /><span className="ml-auto text-[12px] text-charcoal/50">{ago(d.created_at)}</span></div>
            <p className="mt-1.5 font-semibold">{d.name} <span className="font-normal text-charcoal/55">· +91 {d.mobile}{d.email ? ` · ${d.email}` : ''}</span></p>
            {d.details && <p className="mt-1 text-[14px] text-charcoal/80 [overflow-wrap:anywhere]">{d.details}</p>}
            <p className="mt-2 text-[12.5px] text-charcoal/60">Leads with this mobile: {matches.length ? matches.map((l) => <Link key={l.id} to={`admin/lead/${l.id}`} className="ml-1 font-semibold text-sapphire">{l.ref}</Link>) : 'none found'}{d.kind === 'deletion' && matches.length > 0 && ' — open each lead and use “Erase personal data” after verifying identity.'}</p>
            {d.outcome && <p className="mt-2 rounded-xl bg-ivory px-3 py-2 text-[13px]"><b>Outcome:</b> {d.outcome} {d.handled_by && <span className="text-charcoal/55">({d.handled_by}{d.done_at ? `, ${dateTime(d.done_at)}` : ''})</span>}</p>}
            <div className="mt-2 text-right"><button className="text-[12.5px] font-semibold text-sapphire" onClick={() => setEdit(d)}>Update</button></div>
          </li>
        ); })}</ul>}
      <DRModal d={edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load(); toast('Request updated'); }} by={me.name} />
    </>
  );
}
function DRModal({ d, onClose, onSaved, by }: { d: DataRequest | null; onClose: () => void; onSaved: () => void; by: string }) {
  const [s, setS] = useState<DRStatus>('open'); const [o, setO] = useState(''); const [last, setLast] = useState<string | null>(null); const [err, setErr] = useState('');
  if (d && last !== d.id) { setLast(d.id); setS(d.status); setO(d.outcome || ''); setErr(''); }
  return (
    <Modal open={!!d} onClose={() => { setLast(null); onClose(); }} title={`Data request ${d?.ticket || ''}`}>
      <div className="grid gap-3">
        <div><label className="label" htmlFor="dr-s">Status</label><select id="dr-s" className={sel} value={s} onChange={(e) => setS(e.target.value as DRStatus)}>{Object.entries(DR_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div><label className="label" htmlFor="dr-o">What was done (kept as a record)</label><textarea id="dr-o" className="field !rounded-xl" rows={4} maxLength={3000} value={o} onChange={(e) => setO(e.target.value)} placeholder="e.g. Identity confirmed by call on 2 Dec. Data erased from lead DK… Customer informed by WhatsApp." /></div>
        {err && <p className="err">{err}</p>}
        <button className={btnPrimary} onClick={async () => { if ((s === 'done' || s === 'rejected') && !o.trim()) { setErr('Record what was done.'); return; } try { await updateDataRequest(d!.id, { status: s, outcome: o.trim() || null }, by); setLast(null); onSaved(); } catch (x: any) { setErr(x.message); } }}>Save</button>
      </div>
    </Modal>
  );
}

/* ───────── consent lookup ───────── */
function ConsentLookup() {
  const [m, setM] = useState(''); const [rows, setRows] = useState<Consent[] | null>(null); const [err, setErr] = useState('');
  return (
    <>
      <Panel>
        <p className="text-[13.5px] text-charcoal/65">Every lead records what the customer agreed to, when, and how (website form, partner, or team). Changes, like a customer asking to stop updates, are added on top. Look up a customer by mobile number.</p>
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e) => { e.preventDefault(); if (!/^[6-9][0-9]{9}$/.test(m)) { setErr('Enter a 10-digit mobile number.'); return; } setErr(''); try { setRows(await listConsents({ mobile: m })); } catch (x: any) { setErr(x.message); } }}>
          <input className={`${sel} w-56`} inputMode="numeric" placeholder="Mobile number" value={m} onChange={(e) => setM(e.target.value.replace(/\D/g, '').slice(0, 10))} />
          <button className={btnPrimary}><Search className="size-4" />Look up</button>
        </form>
        {err && <p className="err">{err}</p>}
      </Panel>
      {rows && <Panel title={`Consent history · ${rows.length} record${rows.length === 1 ? '' : 's'}`}><ConsentTable rows={rows} /></Panel>}
    </>
  );
}
export function ConsentTable({ rows }: { rows: Consent[] }) {
  if (!rows.length) return <p className="text-[14px] text-charcoal/60">No consent records.</p>;
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-[13.5px]">
      <thead className="text-[12px] uppercase tracking-wide text-charcoal/50"><tr><th className="py-2 pr-2">When</th><th className="px-2">Purpose</th><th className="px-2">Answer</th><th className="px-2">How</th><th className="px-2">Recorded by</th></tr></thead>
      <tbody>{rows.map((c) => <tr key={c.id} className="border-t border-charcoal/5"><td className="py-2 pr-2 whitespace-nowrap">{dateTime(c.created_at)}</td><td className="px-2">{PURPOSES[c.purpose]}</td>
        <td className="px-2">{c.granted ? <span className="inline-flex items-center gap-1 font-semibold text-[#2F7D6B]"><CheckCircle2 className="size-4" />Yes</span> : <span className="inline-flex items-center gap-1 font-semibold text-[#A2381F]"><XCircle className="size-4" />No / withdrawn</span>}</td>
        <td className="px-2 capitalize">{c.source}<span className="text-charcoal/45"> · notice {c.notice}</span></td><td className="px-2 text-charcoal/60">{c.recorded_by}</td></tr>)}</tbody>
    </table></div>
  );
}

/* ───────── on a lead: consent + erase ───────── */
export function LeadPrivacy({ lead }: { lead: Lead }) {
  const { me, reload, toast } = useAdmin();
  const [rows, setRows] = useState<Consent[] | null>(null); const [erase, setErase] = useState(false); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const load = () => listConsents({ leadId: lead.id }).then(setRows).catch(() => setRows([]));
  useEffect(() => { load(); }, [lead.id, lead.consent_comms]);
  const erased = lead.name === 'Erased customer';
  const toggle = async () => {
    const next = !lead.consent_comms;
    if (!next && !window.confirm('Record that the customer asked to stop receiving updates? Pending updates will be cancelled.')) return;
    await updateLead(lead.id, { consent_comms: next }, me.name, [{ kind: 'update', text: next ? 'Customer agreed to receive updates' : 'Customer asked to stop updates' }]);
    demoRecordConsent(lead, next, me.name); await reload(); await load(); toast(next ? 'Updates switched on' : 'Updates stopped');
  };
  return (
    <Panel title="Privacy & consent" action={!erased && <button className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-sapphire" onClick={toggle}>{lead.consent_comms ? <><BellOff className="size-4" />Customer asked to stop updates</> : <><Bell className="size-4" />Customer agreed to updates</>}</button>}>
      {rows ? <ConsentTable rows={rows.slice(0, 8)} /> : <Loader2 className="size-5 animate-spin text-navy" />}
      {can(me, 'delete') && !erased && <div className="mt-4 border-t border-charcoal/5 pt-3">
        <button className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#A2381F]" onClick={() => setErase(true)}><Eraser className="size-4" />Erase personal data (deletion request)</button>
      </div>}
      {erased && <p className="mt-3 rounded-xl bg-sand px-3 py-2 text-[13px]">This customer’s personal data was erased. Reference, product, status, lender and amounts are kept for accounts.</p>}
      <Modal open={erase} onClose={() => setErase(false)} title="Erase personal data">
        <div className="grid gap-3">
          <p className="text-[14px] text-charcoal/75">This permanently removes the customer’s name, mobile, email, address details, income, notes, call logs, messages and <b>all uploaded documents</b>, and masks them in the audit log. The reference, product, status, lender and amounts stay for accounts and lender reconciliation. <b>This can’t be undone.</b></p>
          <p className="rounded-xl bg-[#FFF1DC] px-3 py-2 text-[13px] text-[#8A4E12]">Only do this after confirming the customer’s identity, for a deletion request (or when the data is no longer needed). If the lender still needs it for an active loan, record that and keep it.</p>
          <div><label className="label" htmlFor="er-r">Reason / request ticket</label><input id="er-r" className={sel} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. DR7KQ2MX, identity confirmed by call" /></div>
          {err && <p className="err">{err}</p>}
          <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#A2381F] px-5 text-[14.5px] font-semibold text-white disabled:opacity-50" disabled={busy || reason.trim().length < 3} onClick={async () => {
            setBusy(true); setErr(''); try { await eraseLead(lead, reason.trim(), me.name); setErase(false); await reload(); toast('Personal data erased'); } catch (x: any) { setErr(x.message); } setBusy(false);
          }}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Eraser className="size-4" />}Erase permanently</button>
          <button className={btnGhost} onClick={() => setErase(false)}>Cancel</button>
        </div>
      </Modal>
    </Panel>
  );
}
