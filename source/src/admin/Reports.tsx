import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Info } from 'lucide-react';
import { PRODUCTS, PIPELINE, STATUSES, SOURCES, download, statusOf, type Lead, type Product, type Status } from '../lib/store';
import { listCommissions, listPartners, type Commission, type Partner } from '../lib/dsa';
import { useAdmin, Panel, btnGhost, sel, rupees, short, today } from './ui';

/* ───────── periods ───────── */
type Period = 'this_month' | 'last_month' | 'last_3' | 'this_fy' | 'all' | 'custom';
const PERIODS: Record<Period, string> = { this_month: 'This month', last_month: 'Last month', last_3: 'Last 3 months', this_fy: 'This financial year', all: 'All time', custom: 'Custom dates' };
const ymd = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
function range(p: Period, from: string, to: string): [string, string] {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  if (p === 'this_month') return [ymd(new Date(y, m, 1)), today()];
  if (p === 'last_month') return [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))];
  if (p === 'last_3') return [ymd(new Date(y, m - 2, 1)), today()];
  if (p === 'this_fy') return [ymd(new Date(m >= 3 ? y : y - 1, 3, 1)), today()];
  if (p === 'custom') return [from || '2000-01-01', to || today()];
  return ['2000-01-01', today()];
}
const day = (iso?: string | null) => (iso ? ymd(new Date(iso)) : '');
const inR = (d: string, [a, b]: [string, string]) => !!d && d >= a && d <= b;
/** When a disbursed lead was disbursed: commission date if we have one, else when it was closed / last updated. */
const disbDay = (l: Lead, comm: Map<string, Commission>) => comm.get(l.id)?.disbursed_on || day((l as any).closed_at || l.updated_at);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 + '%' : '—');
const CLOSED_LOST: Status[] = ['rejected', 'not_interested'];

/* ───────── CSV ───────── */
const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const table = (title: string, head: string[], rows: unknown[][]) => [esc(title), head.map(esc).join(','), ...rows.map((r) => r.map(esc).join(',')), ''].join('\n');

export default function Reports() {
  const { leads, team } = useAdmin();
  const [comms, setComms] = useState<Commission[] | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [period, setPeriod] = useState<Period>('this_month');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [product, setProduct] = useState<'' | Product>(''); const [agent, setAgent] = useState(''); const [partner, setPartner] = useState('');
  useEffect(() => { Promise.all([listCommissions(), listPartners()]).then(([c, p]) => { setComms(c); setPartners(p); }).catch(() => setComms([])); }, []);

  const r = range(period, from, to);
  const d = useMemo(() => {
    const comm = new Map((comms || []).map((c) => [c.lead_id, c]));
    const base = leads.filter((l) => (!product || l.product === product) && (!agent || (agent === 'none' ? !l.assigned_to : l.assigned_to === agent)) && (!partner || (partner === 'direct' ? !l.partner_id : l.partner_id === partner)));
    const created = base.filter((l) => inR(day(l.created_at), r));
    const disb = base.filter((l) => l.status === 'disbursed' && inR(disbDay(l, comm), r));
    const disbAmt = disb.reduce((a, l) => a + (l.disbursed_amount || 0), 0);
    const cIn = disb.map((l) => comm.get(l.id)).filter(Boolean) as Commission[];
    const commission = cIn.reduce((a, c) => a + c.commission_amount, 0), payout = cIn.reduce((a, c) => a + c.partner_amount, 0);
    const tat = disb.map((l) => (+new Date(disbDay(l, comm)) - +new Date(day(l.created_at))) / 864e5).filter((x) => x >= 0);
    const avgTat = tat.length ? Math.round((tat.reduce((a, b) => a + b, 0) / tat.length) * 10) / 10 : null;

    // funnel: how far leads created in the period got (closed-lost leads count as worked on)
    const reach = (l: Lead) => (CLOSED_LOST.includes(l.status) ? 1 : PIPELINE.indexOf(l.status));
    const funnel = PIPELINE.map((s, i) => ({ s, label: statusOf(s).label, n: created.filter((l) => reach(l) >= i).length }));
    const lost = STATUSES.filter((s) => CLOSED_LOST.includes(s.id)).map((s) => ({ label: s.label, n: created.filter((l) => l.status === s.id).length }));

    // last 12 months
    const months: { k: string; label: string; leads: number; amt: number; n: number }[] = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) { const dt = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ k: ymd(dt).slice(0, 7), label: dt.toLocaleDateString('en-IN', { month: 'short' }), leads: 0, amt: 0, n: 0 }); }
    base.forEach((l) => { const mo = months.find((x) => x.k === day(l.created_at).slice(0, 7)); if (mo) mo.leads++; if (l.status === 'disbursed') { const md = months.find((x) => x.k === disbDay(l, comm).slice(0, 7)); if (md) { md.amt += l.disbursed_amount || 0; md.n++; } } });

    const byProduct = (Object.keys(PRODUCTS) as Product[]).map((p) => ({ p, label: PRODUCTS[p], leads: created.filter((l) => l.product === p).length, disb: disb.filter((l) => l.product === p).length, amt: disb.filter((l) => l.product === p).reduce((a, l) => a + (l.disbursed_amount || 0), 0) })).filter((x) => x.leads || x.disb);
    const bySource = Object.entries(SOURCES).map(([k, label]) => ({ label, leads: created.filter((l) => l.source === k).length, disb: disb.filter((l) => l.source === k).length })).filter((x) => x.leads || x.disb);

    // lender-wise: files that reached the bank stage, by lender
    const lenderNames = [...new Set(base.map((l) => l.lender?.trim()).filter(Boolean) as string[])];
    const byLender = lenderNames.map((name) => {
      const mine = created.filter((l) => l.lender?.trim() === name);
      const logged = mine.filter((l) => ['sent_to_bank', 'approved', 'disbursed', 'rejected'].includes(l.status));
      const sanc = mine.filter((l) => ['approved', 'disbursed'].includes(l.status));
      const dl = disb.filter((l) => l.lender?.trim() === name);
      return { name, logged: logged.length, sanctioned: sanc.length, rejected: mine.filter((l) => l.status === 'rejected').length, disb: dl.length, amt: dl.reduce((a, l) => a + (l.disbursed_amount || 0), 0), commission: dl.reduce((a, l) => a + (comm.get(l.id)?.commission_amount || 0), 0) };
    }).filter((x) => x.logged || x.disb).sort((a, b) => b.amt - a.amt);

    const byAgent = [...team.map((t) => ({ id: t.id, name: t.name })), { id: '', name: 'Not assigned' }].map((t) => {
      const mine = created.filter((l) => (l.assigned_to || '') === t.id); const dl = disb.filter((l) => (l.assigned_to || '') === t.id);
      return { name: t.name, leads: mine.length, open: mine.filter((l) => statusOf(l.status).open).length, worked: mine.filter((l) => l.status !== 'new').length, disb: dl.length, amt: dl.reduce((a, l) => a + (l.disbursed_amount || 0), 0) };
    }).filter((x) => x.leads || x.disb).sort((a, b) => b.amt - a.amt || b.leads - a.leads);

    const byPartner = [...partners.map((p) => ({ id: p.id, name: p.name })), { id: '', name: 'Direct (no partner)' }].map((p) => {
      const mine = created.filter((l) => (l.partner_id || '') === p.id); const dl = disb.filter((l) => (l.partner_id || '') === p.id);
      const pc = dl.map((l) => comm.get(l.id)).filter(Boolean) as Commission[];
      return { name: p.name, leads: mine.length, disb: dl.length, amt: dl.reduce((a, l) => a + (l.disbursed_amount || 0), 0), payout: pc.reduce((a, c) => a + c.partner_amount, 0), paid: pc.filter((c) => c.partner_status === 'paid').reduce((a, c) => a + c.partner_amount, 0) };
    }).filter((x) => x.leads || x.disb).sort((a, b) => b.amt - a.amt || b.leads - a.leads);

    return { created, disb, disbAmt, commission, payout, avgTat, funnel, lost, months, byProduct, bySource, byLender, byAgent, byPartner,
      sanctioned: created.filter((l) => ['approved', 'disbursed'].includes(l.status)).length };
  }, [leads, comms, partners, team, r[0], r[1], product, agent, partner]);

  if (!comms) return <div className="grid h-60 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>;

  const label = period === 'custom' ? `${r[0]} to ${r[1]}` : PERIODS[period];
  const exportMIS = () => {
    const f = [`DigiKarz MIS`, period === 'all' ? 'Period: all time' : `Period: ${r[0]} to ${r[1]}`, `Filters: ${[product && PRODUCTS[product], agent && (team.find((t) => t.id === agent)?.name || 'Not assigned'), partner && (partners.find((p) => p.id === partner)?.name || 'Direct')].filter(Boolean).join(', ') || 'none'}`, ''].join('\n');
    const csv = '﻿' + f + '\n' + [
      table('Summary', ['Measure', 'Value'], [['Leads created', d.created.length], ['Sanctioned / approved (of these)', d.sanctioned], ['Disbursed (in period)', d.disb.length], ['Disbursed amount', d.disbAmt], ['Conversion (disbursed / leads)', pct(d.disb.length, d.created.length)], ['Average days, lead to disbursal', d.avgTat ?? ''], ['Commission earned', d.commission], ['Partner payouts', d.payout], ['Net to DigiKarz', d.commission - d.payout]]),
      table('Funnel (leads created in period)', ['Stage reached', 'Leads', '% of all'], d.funnel.map((x) => [x.label, x.n, pct(x.n, d.created.length)]).concat(d.lost.map((x) => [`Closed: ${x.label}`, x.n, pct(x.n, d.created.length)]))),
      table('Lender-wise', ['Lender', 'Files at bank', 'Sanctioned', 'Rejected', 'Approval rate', 'Disbursed', 'Disbursed amount', 'Commission'], d.byLender.map((x) => [x.name, x.logged, x.sanctioned, x.rejected, pct(x.sanctioned, x.logged), x.disb, x.amt, x.commission])),
      table('Team performance', ['Team member', 'Leads', 'Worked on', 'Still open', 'Disbursed', 'Disbursed amount', 'Conversion'], d.byAgent.map((x) => [x.name, x.leads, x.worked, x.open, x.disb, x.amt, pct(x.disb, x.leads)])),
      table('Partner performance', ['Partner', 'Leads', 'Disbursed', 'Disbursed amount', 'Payout', 'Paid'], d.byPartner.map((x) => [x.name, x.leads, x.disb, x.amt, x.payout, x.paid])),
      table('Products', ['Product', 'Leads', 'Disbursed', 'Disbursed amount'], d.byProduct.map((x) => [x.label, x.leads, x.disb, x.amt])),
      table('Sources', ['Source', 'Leads', 'Disbursed'], d.bySource.map((x) => [x.label, x.leads, x.disb])),
      table('Last 12 months', ['Month', 'Leads created', 'Disbursed', 'Disbursed amount'], d.months.map((x) => [x.k, x.leads, x.n, x.amt])),
    ].join('\n');
    download(period === 'all' ? `digikarz-mis-all-time-${today()}.csv` : `digikarz-mis-${r[0]}-to-${r[1]}.csv`, csv);
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-[24px] font-bold md:text-[28px]">Reports & MIS</h1>
        <button className={btnGhost} onClick={exportMIS}><Download className="size-4" />Download MIS (Excel / CSV)</button></div>

      {/* filters: one row above everything */}
      <Panel>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select className={sel} value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Period">{Object.entries(PERIODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select className={sel} value={product} onChange={(e) => setProduct(e.target.value as any)} aria-label="Product"><option value="">All products</option>{Object.entries(PRODUCTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select className={sel} value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Team member"><option value="">Whole team</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="none">Not assigned</option></select>
          <select className={sel} value={partner} onChange={(e) => setPartner(e.target.value)} aria-label="Partner"><option value="">All partners & direct</option><option value="direct">Direct only</option>{partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </div>
        {period === 'custom' && <div className="mt-2 flex flex-wrap items-center gap-2 text-[13.5px]"><label className="flex items-center gap-2">From <input type="date" className={sel} value={from} max={to || today()} onChange={(e) => setFrom(e.target.value)} /></label><label className="flex items-center gap-2">To <input type="date" className={sel} value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></label></div>}
        <p className="mt-2 text-[12.5px] text-charcoal/55">{period === 'all' ? 'All time' : <>{label}: {new Date(r[0]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} to {new Date(r[1]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</>}. Leads count by the day they arrived; disbursals by the day they were disbursed.</p>
      </Panel>

      {/* headline numbers */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{([
        ['Leads', String(d.created.length), `${d.sanctioned} sanctioned so far`],
        ['Disbursed', String(d.disb.length), `Conversion ${pct(d.disb.length, d.created.length)}`],
        ['Disbursed amount', short(d.disbAmt), d.disb.length ? `Avg ${short(d.disbAmt / d.disb.length)} per case` : '—'],
        ['Avg days to disburse', d.avgTat == null ? '—' : String(d.avgTat), 'From lead to disbursal'],
        ['Commission', short(d.commission), `Partner payouts ${short(d.payout)}`],
        ['Net to DigiKarz', short(d.commission - d.payout), 'Commission minus payouts'],
      ] as [string, string, string][]).map(([k, v, s]) => (
        <div key={k} className="rounded-[20px] bg-white p-4 shadow-soft ring-1 ring-charcoal/5"><p className="text-[13px] font-semibold text-charcoal/60">{k}</p><p className="mt-1 text-[24px] font-bold leading-tight text-navy">{v}</p><p className="text-[12px] text-charcoal/55">{s}</p></div>
      ))}</div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Funnel: how far leads got">
          <HBars rows={d.funnel.map((x) => ({ label: x.label, value: x.n, note: pct(x.n, d.created.length) }))} />
          <p className="mt-3 text-[12.5px] text-charcoal/60">Closed without disbursal: {d.lost.map((x) => `${x.label} ${x.n}`).join(' · ')}. <span className="inline-flex items-center gap-1"><Info className="size-3.5" />Rejected and not-interested leads count as worked on.</span></p>
        </Panel>
        <Panel title="Products">
          <HBars rows={d.byProduct.map((x) => ({ label: x.label, value: x.leads, note: `${x.disb} disbursed · ${short(x.amt)}` }))} unit="leads" />
          <p className="mt-3 text-[12.5px] text-charcoal/60">Sources: {d.bySource.map((x) => `${x.label} ${x.leads}`).join(' · ') || '—'}</p>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Leads per month (last 12 months)"><Columns rows={d.months.map((m) => ({ label: m.label, value: m.leads, tip: `${m.label}: ${m.leads} leads` }))} /></Panel>
        <Panel title="Disbursed amount per month (last 12 months)"><Columns rows={d.months.map((m) => ({ label: m.label, value: m.amt, tip: `${m.label}: ${rupees(m.amt)} · ${m.n} disbursals`, text: m.amt ? short(m.amt) : '' }))} /></Panel>
      </div>

      <Table title="Lender-wise" empty="No leads with a lender yet. Add the lender on a lead once it is logged with a bank."
        head={['Lender', 'Files at bank', 'Sanctioned', 'Rejected', 'Approval rate', 'Disbursed', 'Amount', 'Commission']}
        rows={d.byLender.map((x) => [x.name, x.logged, x.sanctioned, x.rejected, pct(x.sanctioned, x.logged), x.disb, rupees(x.amt), rupees(x.commission)])} />
      <Table title="Team performance" empty="No leads in this period."
        head={['Team member', 'Leads', 'Worked on', 'Still open', 'Disbursed', 'Amount', 'Conversion']}
        rows={d.byAgent.map((x) => [x.name, x.leads, x.worked, x.open, x.disb, rupees(x.amt), pct(x.disb, x.leads)])} />
      <Table title="Partner performance" empty="No leads in this period."
        head={['Partner', 'Leads', 'Disbursed', 'Amount', 'Payout', 'Paid']}
        rows={d.byPartner.map((x) => [x.name, x.leads, x.disb, rupees(x.amt), rupees(x.payout), rupees(x.paid)])} />
    </div>
  );
}

/* ───────── small chart pieces: one hue, labelled, with hover tooltips ───────── */
function HBars({ rows, unit = '' }: { rows: { label: string; value: number; note?: string }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-[14px] text-charcoal/60">Nothing in this period.</p>;
  return (
    <ul className="grid gap-2.5">{rows.map((r) => (
      <li key={r.label} className="group grid grid-cols-[minmax(96px,150px)_1fr_auto] items-center gap-3 text-[13.5px]" title={`${r.label}: ${r.value}${unit ? ' ' + unit : ''}${r.note ? ' · ' + r.note : ''}`}>
        <span className="truncate text-charcoal/75">{r.label}</span>
        <span className="relative h-5 rounded bg-ice"><span className="absolute inset-y-0 left-0 rounded bg-navy transition-[filter] group-hover:brightness-125" style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 4 : 0 }} /></span>
        <span className="whitespace-nowrap text-right"><b>{r.value}</b>{r.note && <span className="ml-1.5 text-[12px] text-charcoal/55">{r.note}</span>}</span>
      </li>
    ))}</ul>
  );
}

function Columns({ rows }: { rows: { label: string; value: number; tip: string; text?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="relative">
      <div className="flex h-48 items-end gap-1.5 border-b border-charcoal/10" onMouseLeave={() => setHover(null)}>
        {rows.map((r, i) => (
          <div key={i} className="relative flex h-full flex-1 cursor-default flex-col justify-end" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={r.tip}>
            <span className={`w-full rounded-t-[4px] ${hover === i ? 'bg-sapphire' : 'bg-navy'}`} style={{ height: `${(r.value / max) * 100}%`, minHeight: r.value ? 3 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5">{rows.map((r, i) => <span key={i} className="flex-1 text-center text-[10.5px] text-charcoal/50">{r.label}</span>)}</div>
      {hover != null && <div className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 rounded-lg bg-charcoal px-2.5 py-1 text-[12px] font-semibold text-white shadow-lift">{rows[hover].tip}</div>}
    </div>
  );
}

function Table({ title, head, rows, empty }: { title: string; head: string[]; rows: (string | number)[][]; empty: string }) {
  return (
    <Panel title={title}>
      {rows.length === 0 ? <p className="text-[14px] text-charcoal/60">{empty}</p> :
        <div className="-mx-1 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-[13.5px]">
          <thead className="text-[12px] uppercase tracking-wide text-charcoal/50"><tr>{head.map((h, i) => <th key={h} className={`px-2 py-2 font-semibold ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-charcoal/5">{r.map((c, j) => <td key={j} className={`px-2 py-2.5 ${j ? 'text-right tabular-nums' : 'font-semibold'}`}>{c}</td>)}</tr>)}</tbody>
        </table></div>}
    </Panel>
  );
}
