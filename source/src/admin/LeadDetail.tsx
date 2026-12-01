import { useEffect, useState } from 'react';
import DocsPanel from './Documents';
import { LeadTasks } from './Tasks';
import { LeadPrivacy } from './Compliance';
import { listLenders, listPartners, listCommissions, LENDER_STATUS, PAY_STATUS, type Lender, type Partner, type Commission } from '../lib/dsa';
import { ArrowLeft, Phone, MessageCircle, Mail, Copy, Trash2, Send, Loader2, Pencil } from 'lucide-react';
import { Link, useRouter } from '../lib/router';
import { PRODUCTS, SOURCES, STATUSES, PIPELINE, can, listActivity, addActivity, updateLead, deleteLead, statusLabel, statusOf, type Activity, type Lead, type Status } from '../lib/store';
import { useAdmin, Panel, StatusBadge, ProductTag, rupees, dateTime, ago, Modal, btnPrimary, btnGhost, sel, today } from './ui';

export default function LeadDetail({ id }: { id: string }) {
  const { me, leads, team, reload, toast, loading } = useAdmin();
  const { go } = useRouter();
  const lead = leads.find((l) => l.id === id);
  const [acts, setActs] = useState<Activity[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [work, setWork] = useState<Partial<Lead>>({});
  const [editing, setEditing] = useState(false);
  const loadActs = () => listActivity(id).then(setActs).catch(() => setActs([]));
  useEffect(() => { loadActs(); }, [id]);
  const [lenders, setLenders] = useState<Lender[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [comm, setComm] = useState<Commission | null>(null);
  useEffect(() => {
    listLenders().then(setLenders).catch(() => setLenders([]));
    if (can(me, 'partners')) listPartners().then(setPartners).catch(() => setPartners([]));
  }, []);
  useEffect(() => {
    if (can(me, 'payouts') && lead?.status === 'disbursed') listCommissions().then((c) => setComm(c.find((x) => x.lead_id === id) ?? null)).catch(() => setComm(null));
    else setComm(null);
  }, [id, lead?.status, lead?.updated_at]);
  useEffect(() => { if (lead) setWork({ assigned_to: lead.assigned_to ?? '', follow_up: lead.follow_up ?? '', lender: lead.lender ?? '', sanctioned_amount: lead.sanctioned_amount ?? null, disbursed_amount: lead.disbursed_amount ?? null, partner_id: lead.partner_id ?? '' }); }, [lead?.id, lead?.updated_at]);

  if (!lead) return loading ? <div className="grid h-60 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div> : (
    <Panel><p className="text-[15px]">This lead was not found, or it isn’t assigned to you.</p><Link to="admin/leads" className="mt-3 inline-block font-semibold text-sapphire">Back to leads</Link></Panel>
  );

  const actor = me.name;
  const refresh = async () => { await reload(); await loadActs(); };
  const setStatus = async (s: Status) => {
    if (s === lead.status) return;
    setBusy(true); await updateLead(lead.id, { status: s }, actor, [{ kind: 'status', text: `Status changed from ${statusLabel(lead.status, lead.product)} to ${statusLabel(s, lead.product)}` }]);
    await refresh(); setBusy(false); toast('Status updated');
  };
  const saveWork = async () => {
    const patch: Partial<Lead> = {
      assigned_to: (work.assigned_to as string) || null, follow_up: (work.follow_up as string) || null, lender: (work.lender as string)?.trim() || null,
      sanctioned_amount: work.sanctioned_amount || null, disbursed_amount: work.disbursed_amount || null,
      ...(can(me, 'partners') ? { partner_id: (work.partner_id as string) || null } : {}),
    };
    const logs: { kind: 'assign' | 'update'; text: string }[] = [];
    if ((patch.assigned_to || null) !== (lead.assigned_to || null)) logs.push({ kind: 'assign', text: patch.assigned_to ? `Assigned to ${team.find((t) => t.id === patch.assigned_to)?.name}` : 'Assignment removed' });
    if ((patch.follow_up || null) !== (lead.follow_up || null)) logs.push({ kind: 'update', text: patch.follow_up ? `Follow-up set for ${new Date(patch.follow_up).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : 'Follow-up cleared' });
    if ((patch.lender || null) !== (lead.lender || null)) logs.push({ kind: 'update', text: `Lender: ${patch.lender || '—'}` });
    if ('partner_id' in patch && (patch.partner_id || null) !== (lead.partner_id || null)) logs.push({ kind: 'update', text: patch.partner_id ? `Partner: ${partners.find((p) => p.id === patch.partner_id)?.name}` : 'Partner removed' });
    if ((patch.sanctioned_amount || null) !== (lead.sanctioned_amount || null)) logs.push({ kind: 'update', text: `Sanctioned amount: ${rupees(patch.sanctioned_amount)}` });
    if ((patch.disbursed_amount || null) !== (lead.disbursed_amount || null)) logs.push({ kind: 'update', text: `Disbursed amount: ${rupees(patch.disbursed_amount)}` });
    if (!logs.length) { toast('Nothing changed'); return; }
    setBusy(true); await updateLead(lead.id, patch, actor, logs); await refresh(); setBusy(false); toast('Saved');
  };
  const others = leads.filter((l) => l.mobile === lead.mobile && l.id !== lead.id);
  const wa = `https://wa.me/91${lead.mobile}?text=${encodeURIComponent(`Hello ${lead.name.split(' ')[0]}, this is the DigiKarz team about your ${PRODUCTS[lead.product].toLowerCase()} enquiry (ref ${lead.ref}).`)}`;
  const money = (v?: number | null) => (v ? v.toLocaleString('en-IN') : '');
  const toNum = (s: string) => Number(s.replace(/\D/g, '')) || null;
  const closed = !statusOf(lead.status).open;

  const details: [string, React.ReactNode][] = ([
    ['Mobile', '+91 ' + lead.mobile], ['Email', lead.email], ['City', lead.city], ['PIN code', lead.pincode],
    ['Card', lead.card_name], ['Work type', lead.emp_type], ['Employer', lead.employer], ['Business', lead.business_name],
    [lead.product === 'securities' ? 'Investments value' : lead.product === 'business' ? 'Yearly sales' : 'Monthly pay', lead.income ? rupees(lead.income) : null],
    ['Amount needed', lead.amount ? rupees(lead.amount) : null], ['Purpose', lead.purpose], ['Other details', lead.message],
    ['Came from', SOURCES[lead.source]], ['OK to send updates', lead.consent_comms ? 'Yes' : 'No'],
  ] as [string, React.ReactNode][]).filter(([, v]) => v != null && v !== '');

  return (
    <div className="grid gap-4">
      <Link to="admin/leads" className="inline-flex w-fit items-center gap-1.5 text-[14px] font-semibold text-navy"><ArrowLeft className="size-4" />Leads</Link>

      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><h1 className="text-[22px] font-bold md:text-[26px]">{lead.name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-charcoal/60"><ProductTag p={lead.product} /><span>{lead.ref}</span><span>{dateTime(lead.created_at)}</span></p></div>
          <StatusBadge s={lead.status} p={lead.product} />
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2 sm:flex sm:flex-wrap">
          <a href={`tel:+91${lead.mobile}`} onClick={() => addActivity(lead.id, 'call', 'Called the customer', actor).then(loadActs)} className={`${btnPrimary} !px-3`}><Phone className="size-4" /><span className="hidden sm:inline">Call</span></a>
          <a href={wa} target="_blank" rel="noopener noreferrer" onClick={() => addActivity(lead.id, 'call', 'Opened WhatsApp chat', actor).then(loadActs)} className={`${btnGhost} !px-3`}><MessageCircle className="size-4 text-[#1F9D55]" /><span className="hidden sm:inline">WhatsApp</span></a>
          {lead.email ? <a href={`mailto:${lead.email}?subject=${encodeURIComponent('Your DigiKarz enquiry ' + lead.ref)}`} className={`${btnGhost} !px-3`}><Mail className="size-4" /><span className="hidden sm:inline">Email</span></a> : <span className={`${btnGhost} !px-3 opacity-40`}><Mail className="size-4" /></span>}
          <button className={`${btnGhost} !px-3`} onClick={() => { navigator.clipboard?.writeText(lead.ref).then(() => toast('Reference copied'), () => toast(lead.ref)); }}><Copy className="size-4" /><span className="hidden sm:inline">Copy ref</span></button>
        </div>
      </Panel>

      <Panel title="Status">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {PIPELINE.map((s, i) => {
            const idx = PIPELINE.indexOf(lead.status); const done = !closed && idx >= i;
            return <button key={s} disabled={busy} onClick={() => setStatus(s)} className={`min-h-11 flex-none rounded-xl px-3 text-[13px] font-semibold ring-1 transition ${lead.status === s ? 'bg-navy text-ivory ring-navy' : done ? 'bg-ice text-navy ring-sapphire/30' : 'bg-white text-charcoal/60 ring-charcoal/10 hover:ring-navy/30'}`}>{i + 1}. {statusLabel(s, lead.product)}</button>;
          })}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {(['rejected', 'not_interested'] as Status[]).map((s) => <button key={s} disabled={busy} onClick={() => setStatus(s)} className={`min-h-10 rounded-xl px-3 text-[13px] font-semibold ring-1 ${lead.status === s ? statusOf(s).cls + ' ring-transparent' : 'bg-white text-charcoal/60 ring-charcoal/10'}`}>Close: {statusOf(s).label}</button>)}
        </div>
      </Panel>

      {comm && <Panel title="Commission" action={<Link to="admin/payouts" className="text-[13px] font-semibold text-sapphire">Open payouts</Link>}>
          <div className="grid grid-cols-2 gap-3 text-[13.5px] sm:grid-cols-4">
            <div className="rounded-xl bg-ivory p-3"><p className="text-[16px] font-bold">{rupees(comm.commission_amount)}</p><p className="text-charcoal/55">From {comm.lender || 'lender'}{comm.rate_pct ? ` · ${comm.rate_pct}%` : ''}{comm.flat_amount ? ` + ${rupees(comm.flat_amount)}` : ''}</p></div>
            <div className="rounded-xl bg-ivory p-3"><p className="font-bold">{LENDER_STATUS[comm.lender_status].label}</p><p className="text-charcoal/55">{comm.received_amount ? 'Received ' + rupees(comm.received_amount) : 'Lender payment'}</p></div>
            <div className="rounded-xl bg-ivory p-3"><p className="text-[16px] font-bold">{comm.partner_id ? rupees(comm.partner_amount) : '—'}</p><p className="text-charcoal/55">{comm.partner_id ? `Partner payout · ${comm.partner_pct}%` : 'No partner'}</p></div>
            <div className="rounded-xl bg-ivory p-3"><p className="font-bold">{PAY_STATUS[comm.partner_status].label}</p><p className="text-charcoal/55">Net {rupees(comm.commission_amount - comm.partner_amount)}</p></div>
          </div>
          {!comm.rate_pct && !comm.flat_amount && <p className="mt-2 text-[12.5px] text-[#8A4E12]">No rate was found for this lender and product. Add it under Payouts → Lenders & payout grid, or edit this commission by hand.</p>}
        </Panel>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Work on this lead">
          <div className="grid gap-3">
            {can(me, 'assign') && <div><label className="label" htmlFor="ld-as">Assigned to</label><select id="ld-as" className={sel} value={(work.assigned_to as string) || ''} onChange={(e) => setWork({ ...work, assigned_to: e.target.value })}><option value="">Not assigned</option>{team.filter((t) => t.active || t.id === lead.assigned_to).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>}
            <div><label className="label" htmlFor="ld-fu">Next follow-up</label><div className="flex gap-2"><input id="ld-fu" type="date" className={sel} min={today()} value={(work.follow_up as string) || ''} onChange={(e) => setWork({ ...work, follow_up: e.target.value })} />{work.follow_up && <button className={btnGhost} onClick={() => setWork({ ...work, follow_up: '' })}>Clear</button>}</div></div>
            <div><label className="label" htmlFor="ld-ln">Lender / bank</label><input id="ld-ln" list="ld-lenders" className={sel} value={(work.lender as string) || ''} onChange={(e) => setWork({ ...work, lender: e.target.value })} placeholder="e.g. HDFC Bank" /><datalist id="ld-lenders">{(lenders.length ? lenders.filter((l) => l.active).map((l) => l.name) : ['HDFC Bank']).map((n) => <option key={n} value={n} />)}</datalist>{(work.lender as string)?.trim() && lenders.length > 0 && !lenders.some((l) => l.name.toLowerCase() === (work.lender as string).trim().toLowerCase()) && <p className="mt-1 text-[12px] text-[#8A4E12]">Not in your lender list, so no commission rate will be found for it.</p>}</div>
            {can(me, 'partners') && <div><label className="label" htmlFor="ld-pt">Partner (connector / sub-DSA)</label><select id="ld-pt" className={sel} value={(work.partner_id as string) || ''} onChange={(e) => setWork({ ...work, partner_id: e.target.value })}><option value="">No partner (direct)</option>{partners.filter((p) => p.status !== 'suspended' || p.id === lead.partner_id).map((p) => <option key={p.id} value={p.id}>{p.name}{p.firm_name ? ' · ' + p.firm_name : ''}</option>)}</select></div>}
            {lead.product !== 'card' && lead.product !== 'other' && <div className="grid grid-cols-2 gap-3">
              <div><label className="label" htmlFor="ld-sa">Sanctioned (₹)</label><input id="ld-sa" className={sel} inputMode="numeric" value={money(work.sanctioned_amount)} onChange={(e) => setWork({ ...work, sanctioned_amount: toNum(e.target.value) })} /></div>
              <div><label className="label" htmlFor="ld-da">Disbursed (₹)</label><input id="ld-da" className={sel} inputMode="numeric" value={money(work.disbursed_amount)} onChange={(e) => setWork({ ...work, disbursed_amount: toNum(e.target.value) })} /></div>
            </div>}
            <button className={btnPrimary} disabled={busy} onClick={saveWork}>{busy ? <Loader2 className="size-4 animate-spin" /> : 'Save changes'}</button>
          </div>
        </Panel>

        <Panel title="Customer details" action={<button className="inline-flex items-center gap-1 text-[13px] font-semibold text-sapphire" onClick={() => setEditing(true)}><Pencil className="size-3.5" />Edit</button>}>
          <dl className="grid gap-2 text-[14px]">{details.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-charcoal/5 pb-2 last:border-0"><dt className="text-charcoal/55">{k}</dt><dd className="text-right font-semibold [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>
          {others.length > 0 && <div className="mt-3 rounded-xl bg-[#FFF1DC] p-3 text-[13px] text-[#8A4E12]"><b>Same mobile, {others.length} other {others.length === 1 ? 'lead' : 'leads'}:</b> {others.map((o) => <Link key={o.id} to={`admin/lead/${o.id}`} className="ml-1 underline">{o.ref} ({PRODUCTS[o.product]})</Link>)}</div>}
        </Panel>
      </div>

      <LeadTasks lead={lead} />

      <DocsPanel lead={lead} />

      <LeadPrivacy lead={lead} />

      <Panel title="Notes and history">
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!note.trim()) return; setBusy(true); await addActivity(lead.id, 'note', note.trim(), actor); setNote(''); await loadActs(); setBusy(false); }}>
          <input className="field !min-h-11" placeholder="Add a note: spoke to customer, docs asked…" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
          <button className={`${btnPrimary} !min-h-11 !px-4`} disabled={busy || !note.trim()} aria-label="Add note"><Send className="size-4" /></button>
        </form>
        <ol className="mt-4 grid gap-0">
          {acts.map((a) => (
            <li key={a.id} className="relative border-l-2 border-ice pb-4 pl-5 last:pb-0">
              <span className={`absolute -left-[7px] top-1 size-3 rounded-full ring-2 ring-white ${a.kind === 'note' ? 'bg-gold' : a.kind === 'status' ? 'bg-navy' : a.kind === 'call' ? 'bg-[#1F9D55]' : 'bg-sapphire'}`} />
              <p className={`text-[14px] ${a.kind === 'note' ? 'rounded-xl bg-sand px-3 py-2' : 'font-medium'}`}>{a.text}</p>
              <p className="mt-0.5 text-[12px] text-charcoal/50">{a.actor} · {ago(a.created_at)}</p>
            </li>
          ))}
          {!acts.length && <p className="text-[14px] text-charcoal/55">No history yet.</p>}
        </ol>
      </Panel>

      {can(me, 'delete') && (
        <button className="mx-auto inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[14px] font-semibold text-[#A2381F] hover:bg-[#FBE6E3]" onClick={async () => {
          if (!window.confirm(`Delete ${lead.name}'s lead (${lead.ref}) and its history? This can't be undone.`)) return;
          await deleteLead(lead.id); await reload(); toast('Lead deleted'); go('admin/leads');
        }}><Trash2 className="size-4" />Delete lead</button>
      )}

      <EditDetails lead={lead} open={editing} onClose={() => setEditing(false)} onSaved={async () => { setEditing(false); await refresh(); toast('Details updated'); }} />
    </div>
  );
}

function EditDetails({ lead, open, onClose, onSaved }: { lead: Lead; open: boolean; onClose: () => void; onSaved: () => void }) {
  const { me } = useAdmin();
  const init = () => ({ name: lead.name, email: lead.email || '', city: lead.city || '', pincode: lead.pincode || '', employer: lead.employer || '', business_name: lead.business_name || '', amount: lead.amount ? lead.amount.toLocaleString('en-IN') : '', purpose: lead.purpose || '' });
  const [f, setF] = useState(init); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setF(init()); }, [open]);
  const set = (k: keyof ReturnType<typeof init>) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open={open} onClose={onClose} title="Edit customer details">
      <form className="grid gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (f.name.trim().length < 2) return; setBusy(true);
        await updateLead(lead.id, { name: f.name.trim(), email: f.email || null, city: f.city || null, pincode: f.pincode || null, employer: f.employer || null, business_name: f.business_name || null, amount: Number(f.amount.replace(/\D/g, '')) || null, purpose: f.purpose || null }, me.name, [{ kind: 'update', text: 'Customer details edited' }]);
        setBusy(false); onSaved();
      }}>
        {([['name', 'Full name'], ['email', 'Email'], ['city', 'City'], ['pincode', 'PIN code'], ['employer', 'Employer'], ['business_name', 'Business name'], ['amount', 'Amount needed (₹)'], ['purpose', 'Purpose']] as const).map(([k, l]) => (
          <div key={k}><label className="label" htmlFor={`ed-${k}`}>{l}</label><input id={`ed-${k}`} className={sel} value={f[k]} onChange={k === 'amount' ? (e) => setF({ ...f, amount: e.target.value.replace(/\D/g, '') ? Number(e.target.value.replace(/\D/g, '')).toLocaleString('en-IN') : '' }) : set(k)} /></div>
        ))}
        <p className="text-[12.5px] text-charcoal/55">The mobile number can’t be changed because the customer uses it to track their application.</p>
        <button className={btnPrimary} disabled={busy}>Save</button>
      </form>
    </Modal>
  );
}
