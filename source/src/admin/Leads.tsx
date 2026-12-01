import { useMemo, useState } from 'react';
import { Search, Plus, Download, CalendarClock, X } from 'lucide-react';
import { Link, useRouter } from '../lib/router';
import { PRODUCTS, STATUSES, SOURCES, can, bulkUpdate, createLead, toCSV, download, statusOf, statusLabel, type Lead, type Product, type Status } from '../lib/store';
import { slaLate, waited } from '../lib/tasks';
import { useAdmin, Panel, StatusBadge, ProductTag, short, ago, isDue, Modal, btnPrimary, btnGhost, sel, today } from './ui';

type Range = 'all' | 'today' | '7' | '30' | 'month';

export default function Leads({ query }: { query: URLSearchParams }) {
  const { me, leads, team, reload, toast, sla } = useAdmin();
  const { go } = useRouter();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Status | 'all' | 'open'>((query.get('status') as Status) || 'all');
  const [product, setProduct] = useState<Product | 'all'>('all');
  const [assigned, setAssigned] = useState<string>(query.get('assigned') || 'all');
  const [range, setRange] = useState<Range>('all');
  const [due, setDue] = useState(query.get('due') === '1');
  const [limit, setLimit] = useState(40);
  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState<'' | 'assign' | 'status'>('');

  const list = useMemo(() => {
    const t = q.trim().toLowerCase(); const now = Date.now();
    const month = today().slice(0, 7);
    return leads.filter((l) => {
      if (status === 'open' ? !statusOf(l.status).open : status !== 'all' && l.status !== status) return false;
      if (product !== 'all' && l.product !== product) return false;
      if (assigned === 'none' ? !!l.assigned_to : assigned === 'me' ? l.assigned_to !== me.id : assigned !== 'all' && l.assigned_to !== assigned) return false;
      if (due && !isDue(l)) return false;
      const age = now - +new Date(l.created_at);
      if (range === 'today' && new Date(l.created_at).toDateString() !== new Date().toDateString()) return false;
      if (range === '7' && age > 7 * 864e5) return false;
      if (range === '30' && age > 30 * 864e5) return false;
      if (range === 'month' && !l.created_at.startsWith(month)) return false;
      if (t && !(`${l.name} ${l.mobile} ${l.ref} ${l.email || ''} ${l.city || ''} ${l.card_name || ''} ${l.business_name || ''}`.toLowerCase().includes(t))) return false;
      return true;
    });
  }, [leads, q, status, product, assigned, range, due, me.id]);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s.id, leads.filter((l) => l.status === s.id).length])), [leads]);
  const who = (id?: string | null) => team.find((t) => t.id === id)?.name;
  const filtersOn = status !== 'all' || product !== 'all' || assigned !== 'all' || range !== 'all' || due || q;
  const allPicked = list.length > 0 && list.slice(0, limit).every((l) => picked.includes(l.id));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-bold md:text-[28px]">Leads <span className="text-[16px] font-semibold text-charcoal/50">{list.length}</span></h1>
        <div className="flex gap-2">
          {can(me, 'export') && <button className={btnGhost} onClick={() => { download(`digikarz-leads-${today()}.csv`, toCSV(list, team)); toast(`Exported ${list.length} leads`); }}><Download className="size-4" /><span className="hidden sm:inline">Export</span></button>}
          <button className={btnPrimary} onClick={() => setAdding(true)}><Plus className="size-4" />Add lead</button>
        </div>
      </div>

      <div className="relative"><Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-charcoal/40" />
        <input className="field !pl-11" placeholder="Search name, mobile, reference, city…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search leads" />
      </div>

      <div className="-mx-3.5 flex gap-2 overflow-x-auto px-3.5 pb-1 [scrollbar-width:none]" role="group" aria-label="Status">
        {[{ id: 'all', label: 'All', n: leads.length }, { id: 'open', label: 'Open', n: leads.filter((l) => statusOf(l.status).open).length }, ...STATUSES.map((s) => ({ id: s.id, label: s.label, n: counts[s.id] }))].map((s) => (
          <button key={s.id} aria-pressed={status === s.id} onClick={() => setStatus(s.id as any)} className={`min-h-10 flex-none rounded-full px-3.5 text-[13.5px] font-semibold ${status === s.id ? 'bg-navy text-ivory' : 'bg-white text-charcoal/70 ring-1 ring-charcoal/10'}`}>{s.label} <span className="opacity-60">{s.n}</span></button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <select className={sel} value={product} onChange={(e) => setProduct(e.target.value as any)} aria-label="Product"><option value="all">All products</option>{Object.entries(PRODUCTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className={sel} value={range} onChange={(e) => setRange(e.target.value as Range)} aria-label="Date"><option value="all">Any date</option><option value="today">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="month">This month</option></select>
        {can(me, 'all_leads') && <select className={sel} value={assigned} onChange={(e) => setAssigned(e.target.value)} aria-label="Assigned to"><option value="all">Anyone</option><option value="none">Not assigned</option><option value="me">Assigned to me</option>{team.filter((t) => t.id !== me.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
        <button onClick={() => setDue(!due)} aria-pressed={due} className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold ring-1 ${due ? 'bg-[#FFF1DC] text-[#8A4E12] ring-[#F0C987]' : 'bg-white text-charcoal/70 ring-charcoal/12'}`}><CalendarClock className="size-4" />Follow-up due</button>
      </div>
      {filtersOn && <button className="w-fit text-[13px] font-semibold text-sapphire" onClick={() => { setQ(''); setStatus('all'); setProduct('all'); setAssigned('all'); setRange('all'); setDue(false); }}>Clear filters</button>}

      {can(me, 'assign') && picked.length > 0 && (
        <div className="sticky top-14 z-30 flex flex-wrap items-center gap-2 rounded-2xl bg-navy px-4 py-2.5 text-ivory shadow-lift lg:top-3">
          <b className="text-[14px]">{picked.length} selected</b>
          <button className="rounded-full bg-white/10 px-3 py-1.5 text-[13.5px] font-semibold" onClick={() => setBulk('assign')}>Assign</button>
          <button className="rounded-full bg-white/10 px-3 py-1.5 text-[13.5px] font-semibold" onClick={() => setBulk('status')}>Change status</button>
          <button className="ml-auto grid size-8 place-items-center rounded-full hover:bg-white/10" onClick={() => setPicked([])} aria-label="Clear selection"><X className="size-4" /></button>
        </div>
      )}

      <Panel className="!p-0 overflow-hidden">
        {/* desktop table */}
        <table className="hidden w-full text-left text-[14px] md:table">
          <thead className="bg-ivory text-[12px] text-charcoal/55"><tr>
            {can(me, 'assign') && <th className="w-10 py-3 pl-4"><input type="checkbox" className="size-4 accent-[#004C8F]" checked={allPicked} onChange={() => setPicked(allPicked ? [] : list.slice(0, limit).map((l) => l.id))} aria-label="Select all" /></th>}
            <th className="py-3 pl-4 font-semibold">Customer</th><th className="font-semibold">Product</th><th className="font-semibold">Amount</th><th className="font-semibold">Status</th><th className="font-semibold">Assigned</th><th className="pr-4 font-semibold">Received</th>
          </tr></thead>
          <tbody>{list.slice(0, limit).map((l) => (
            <tr key={l.id} className="cursor-pointer border-t border-charcoal/5 hover:bg-ivory/70" onClick={() => go(`admin/lead/${l.id}`)}>
              {can(me, 'assign') && <td className="pl-4" onClick={(e) => e.stopPropagation()}><input type="checkbox" className="size-4 accent-[#004C8F]" checked={picked.includes(l.id)} onChange={() => setPicked((p) => (p.includes(l.id) ? p.filter((x) => x !== l.id) : [...p, l.id]))} aria-label={`Select ${l.name}`} /></td>}
              <td className="py-3 pl-4"><b className="block">{l.name}</b><span className="text-[12px] text-charcoal/55">{l.ref} · {l.mobile}{l.city ? ' · ' + l.city : ''}</span></td>
              <td><ProductTag p={l.product} />{l.card_name && <span className="block max-w-[180px] truncate text-[12px] text-charcoal/55">{l.card_name}</span>}</td>
              <td>{short(l.amount)}</td>
              <td><StatusBadge s={l.status} p={l.product} />{isDue(l) && <span className="mt-1 block text-[11.5px] font-bold text-[#A2381F]">Follow-up due</span>}{slaLate(l, sla) && <span className="mt-1 block text-[11.5px] font-bold text-[#A2381F]" title={`Target: call within ${sla} minutes`}>Waiting {waited(l.created_at)}</span>}</td>
              <td className="text-[13px]">{who(l.assigned_to) || <span className="text-charcoal/40">—</span>}</td>
              <td className="pr-4 text-[13px] text-charcoal/60">{ago(l.created_at)}</td>
            </tr>))}</tbody>
        </table>
        {/* mobile list */}
        <ul className="divide-y divide-charcoal/5 md:hidden">{list.slice(0, limit).map((l) => (
          <li key={l.id} className="flex items-start gap-3 px-4 py-3">
            {can(me, 'assign') && <input type="checkbox" className="mt-1.5 size-5 flex-none accent-[#004C8F]" checked={picked.includes(l.id)} onChange={() => setPicked((p) => (p.includes(l.id) ? p.filter((x) => x !== l.id) : [...p, l.id]))} aria-label={`Select ${l.name}`} />}
            <Link to={`admin/lead/${l.id}`} className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2"><b className="truncate text-[15.5px]">{l.name}</b><span className="flex-none text-[12px] text-charcoal/50">{ago(l.created_at)}</span></div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1"><ProductTag p={l.product} />{l.amount ? <span className="text-[12.5px] font-semibold">{short(l.amount)}</span> : null}{l.city && <span className="text-[12.5px] text-charcoal/55">{l.city}</span>}</div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2"><StatusBadge s={l.status} p={l.product} />{isDue(l) && <span className="text-[11.5px] font-bold text-[#A2381F]">Follow-up due</span>}{slaLate(l, sla) && <span className="text-[11.5px] font-bold text-[#A2381F]">Waiting {waited(l.created_at)}</span>}<span className="text-[12px] text-charcoal/50">{who(l.assigned_to) ? '→ ' + who(l.assigned_to) : 'Not assigned'}</span></div>
            </Link>
          </li>))}</ul>
        {!list.length && <p className="p-8 text-center text-[14.5px] text-charcoal/55">No leads match these filters.</p>}
        {list.length > limit && <button className="w-full border-t border-charcoal/5 py-3.5 text-[14px] font-semibold text-sapphire" onClick={() => setLimit(limit + 40)}>Show more ({list.length - limit} left)</button>}
      </Panel>

      <AddLead open={adding} onClose={() => setAdding(false)} onSaved={async (id) => { setAdding(false); await reload(); toast('Lead added'); go(`admin/lead/${id}`); }} />
      <BulkModal mode={bulk} ids={picked} onClose={() => setBulk('')} onDone={async (m) => { setBulk(''); setPicked([]); await reload(); toast(m); }} />
    </div>
  );
}

function BulkModal({ mode, ids, onClose, onDone }: { mode: '' | 'assign' | 'status'; ids: string[]; onClose: () => void; onDone: (m: string) => void }) {
  const { me, team } = useAdmin();
  const [v, setV] = useState(''); const [busy, setBusy] = useState(false);
  return (
    <Modal open={!!mode} onClose={onClose} title={mode === 'assign' ? `Assign ${ids.length} leads` : `Change status of ${ids.length} leads`}>
      <select className={sel} value={v} onChange={(e) => setV(e.target.value)} aria-label="Choose">
        <option value="">Choose…</option>
        {mode === 'assign' ? <>{team.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="__none">Remove assignment</option></> : STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      <button className={`${btnPrimary} mt-4 w-full`} disabled={!v || busy} onClick={async () => {
        setBusy(true);
        if (mode === 'assign') { const to = v === '__none' ? null : v; const name = team.find((t) => t.id === v)?.name; await bulkUpdate(ids, { assigned_to: to }, me.name, to ? `Assigned to ${name}` : 'Assignment removed', 'assign'); onDone(to ? `Assigned to ${name}` : 'Assignment removed'); }
        else { await bulkUpdate(ids, { status: v as Status }, me.name, `Status changed to ${statusOf(v as Status).label}`, 'status'); onDone('Status updated'); }
        setBusy(false); setV('');
      }}>Apply</button>
    </Modal>
  );
}

function AddLead({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const { me, team } = useAdmin();
  const blank = { name: '', mobile: '', email: '', city: '', product: 'personal' as Product, amount: '', purpose: '', assigned_to: me.role === 'agent' ? me.id : '', message: '' };
  const [f, setF] = useState(blank); const [tried, setTried] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const e = { name: f.name.trim().length < 2, mobile: !/^[6-9]\d{9}$/.test(f.mobile) };
  const set = (k: keyof typeof blank) => (x: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: x.target.value });
  return (
    <Modal open={open} onClose={onClose} title="Add a lead">
      <p className="-mt-2 mb-4 text-[13.5px] text-charcoal/60">For walk-ins, phone calls and referrals. Get the customer’s permission before adding their details.</p>
      <form noValidate className="grid gap-3" onSubmit={async (x) => {
        x.preventDefault(); setTried(true); if (e.name || e.mobile) return; setBusy(true); setErr('');
        try {
          const l = await createLead({ product: f.product, source: 'manual', name: f.name.trim(), mobile: f.mobile, email: f.email || null, city: f.city || null, amount: Number(f.amount.replace(/\D/g, '')) || null, purpose: f.purpose || null, message: f.message || null, assigned_to: f.assigned_to || null, consent_comms: true }, me.name);
          setF(blank); setTried(false); onSaved(l.id);
        } catch (y: any) { setErr(y.message); }
        setBusy(false);
      }}>
        <div><label className="label" htmlFor="al-n">Full name *</label><input id="al-n" className="field" value={f.name} onChange={set('name')} aria-invalid={tried && e.name} />{tried && e.name && <p className="err">Enter the name.</p>}</div>
        <div><label className="label" htmlFor="al-m">Mobile *</label><input id="al-m" className="field" inputMode="numeric" value={f.mobile} onChange={(x) => setF({ ...f, mobile: x.target.value.replace(/\D/g, '').slice(0, 10) })} aria-invalid={tried && e.mobile} />{tried && e.mobile && <p className="err">Enter a valid 10-digit mobile.</p>}</div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label" htmlFor="al-p">Product</label><select id="al-p" className={sel} value={f.product} onChange={set('product')}>{Object.entries(PRODUCTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label" htmlFor="al-a">Amount (₹)</label><input id="al-a" className="field" inputMode="numeric" value={f.amount} onChange={(x) => setF({ ...f, amount: x.target.value.replace(/\D/g, '') ? Number(x.target.value.replace(/\D/g, '')).toLocaleString('en-IN') : '' })} /></div>
          <div><label className="label" htmlFor="al-e">Email</label><input id="al-e" type="email" className="field" value={f.email} onChange={set('email')} /></div>
          <div><label className="label" htmlFor="al-c">City</label><input id="al-c" className="field" value={f.city} onChange={set('city')} /></div>
        </div>
        {me.role !== 'agent' && <div><label className="label" htmlFor="al-as">Assign to</label><select id="al-as" className={sel} value={f.assigned_to} onChange={set('assigned_to')}><option value="">Not assigned</option>{team.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>}
        <div><label className="label" htmlFor="al-msg">Notes</label><textarea id="al-msg" rows={2} className="field" value={f.message} onChange={set('message')} placeholder="Referred by…, needs it by…" /></div>
        <p className="text-[12.5px] text-charcoal/55">Don’t enter PAN, Aadhaar or bank account numbers.</p>
        {err && <p className="err">{err}</p>}
        <button className={`${btnPrimary} !min-h-12`} disabled={busy}>Save lead</button>
      </form>
    </Modal>
  );
}
