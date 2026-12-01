import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Plus, Pencil, Landmark, Wallet, HandCoins, TrendingUp, CheckCheck } from 'lucide-react';
import { Link } from '../lib/router';
import { PRODUCTS, can, download, type Product } from '../lib/store';
import {
  listCommissions, updateCommission, listPartners, listLenders, saveLender, listRules, saveRule, commissionsCSV,
  LENDER_STATUS, PAY_STATUS, LENDER_KINDS, type Commission, type Partner, type Lender, type PayoutRule, type LenderStatus, type PayStatus, type LenderKind,
} from '../lib/dsa';
import { useAdmin, Panel, Modal, Switch, btnPrimary, btnGhost, sel, rupees, short, today } from './ui';

const Pill = ({ cls, children }: { cls: string; children: React.ReactNode }) => <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-bold ${cls}`}>{children}</span>;
const month = (d: string) => d.slice(0, 7);
const monthLabel = (m: string) => new Date(m + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

export default function Payouts({ tab }: { tab?: string }) {
  const { me } = useAdmin();
  const t = tab === 'grid' ? 'grid' : 'commissions';
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[24px] font-bold md:text-[28px]">Payouts</h1>
        <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-charcoal/10">
          {[['commissions', 'Commissions'], ['grid', 'Lenders & payout grid']].map(([id, label]) => (
            <Link key={id} to={id === 'grid' ? 'admin/payouts/grid' : 'admin/payouts'} className={`rounded-full px-4 py-2 text-[13.5px] font-semibold ${t === id ? 'bg-navy text-ivory' : 'text-charcoal/65'}`}>{label}</Link>
          ))}
        </div>
      </div>
      {t === 'grid' ? <Grid editable={can(me, 'rates')} /> : <Commissions />}
    </div>
  );
}

/* ───────── Commissions ───────── */
function Commissions() {
  const { leads, toast } = useAdmin();
  const [rows, setRows] = useState<Commission[] | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [err, setErr] = useState('');
  const [m, setM] = useState(''); const [ls_, setLs] = useState<'' | LenderStatus>(''); const [ps, setPs] = useState<'' | PayStatus>(''); const [pid, setPid] = useState('');
  const [edit, setEdit] = useState<Commission | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const load = () => Promise.all([listCommissions(), listPartners()]).then(([c, p]) => { setRows(c); setPartners(p); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const months = useMemo(() => [...new Set((rows || []).map((r) => month(r.disbursed_on)))].sort().reverse(), [rows]);
  const list = useMemo(() => (rows || []).filter((r) => (!m || month(r.disbursed_on) === m) && (!ls_ || r.lender_status === ls_) && (!ps || r.partner_status === ps) && (!pid || r.partner_id === pid)), [rows, m, ls_, ps, pid]);
  const sum = (f: (r: Commission) => number, w: (r: Commission) => boolean = () => true) => list.filter(w).reduce((a, r) => a + (f(r) || 0), 0);
  const lead = (id: string) => leads.find((l) => l.id === id);
  const pname = (id?: string | null) => partners.find((p) => p.id === id)?.name;

  const cards: [string, string, string, any][] = [
    ['Commission earned', short(sum((r) => r.commission_amount)), `${list.length} disbursals`, TrendingUp],
    ['Received from lenders', short(sum((r) => r.received_amount || 0, (r) => r.lender_status === 'received')), `Pending ${short(sum((r) => r.commission_amount, (r) => r.lender_status !== 'received'))}`, Landmark],
    ['Partner payouts due', short(sum((r) => r.partner_amount, (r) => r.partner_status === 'pending' || r.partner_status === 'approved')), `Paid ${short(sum((r) => r.partner_amount, (r) => r.partner_status === 'paid'))}`, HandCoins],
    ['Net to DigiKarz', short(sum((r) => r.commission_amount - r.partner_amount)), 'Commission minus partner payouts', Wallet],
  ];
  const bulkPay = async (status: PayStatus) => {
    const extra = status === 'paid' ? { paid_on: today() } : {};
    for (const id of picked) await updateCommission(id, { partner_status: status, ...extra });
    setPicked([]); await load(); toast(`${picked.length} payout${picked.length > 1 ? 's' : ''} marked ${PAY_STATUS[status].label.toLowerCase()}`);
  };
  const payable = list.filter((r) => r.partner_status === 'pending' || r.partner_status === 'approved');

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(([k, v, s, I]) => (
        <div key={k} className="rounded-[20px] bg-white p-4 shadow-soft ring-1 ring-charcoal/5"><I className="size-5 text-gold-dark" /><p className="mt-2 text-[22px] font-bold">{v}</p><p className="text-[13.5px] font-semibold">{k}</p><p className="text-[12px] text-charcoal/55">{s}</p></div>
      ))}</div>
      <Panel>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <select className={sel} value={m} onChange={(e) => setM(e.target.value)} aria-label="Month"><option value="">All months</option>{months.map((x) => <option key={x} value={x}>{monthLabel(x)}</option>)}</select>
          <select className={sel} value={ls_} onChange={(e) => setLs(e.target.value as any)} aria-label="From lender"><option value="">Lender: any status</option>{Object.entries(LENDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <select className={sel} value={ps} onChange={(e) => setPs(e.target.value as any)} aria-label="Partner payout"><option value="">Payout: any status</option>{Object.entries(PAY_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <select className={sel} value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Partner"><option value="">All partners</option>{partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <button className={btnGhost} onClick={() => download(`digikarz-commissions-${m || 'all'}-${today()}.csv`, commissionsCSV(list, leads, partners))}><Download className="size-4" />Export</button>
        </div>
        {picked.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-ice px-3 py-2 text-[13.5px] text-navy">
          <b>{picked.length} selected</b>
          <button className={`${btnGhost} !min-h-9 !px-3 !text-[13px]`} onClick={() => bulkPay('approved')}>Approve payouts</button>
          <button className={`${btnPrimary} !min-h-9 !px-3 !text-[13px]`} onClick={() => bulkPay('paid')}><CheckCheck className="size-4" />Mark paid today</button>
          <button className="text-[13px] font-semibold underline" onClick={() => setPicked([])}>Clear</button>
        </div>}
      </Panel>
      {err && <p className="rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] text-[#A2381F]">{err}</p>}
      {!rows ? <div className="grid h-40 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>
        : list.length === 0 ? <Panel><p className="text-[14px] text-charcoal/60">{rows.length ? 'Nothing matches these filters.' : 'No commissions yet. They appear here automatically when a lead is marked Disbursed with its lender and amount.'}</p></Panel>
        : <div className="overflow-x-auto rounded-[22px] bg-white shadow-soft ring-1 ring-charcoal/5">
          <table className="w-full min-w-[920px] text-left text-[13.5px]">
            <thead className="bg-ivory text-[12px] uppercase tracking-wide text-charcoal/55"><tr>
              <th className="py-3 pl-4"><input type="checkbox" aria-label="Select all payable" checked={payable.length > 0 && payable.every((r) => picked.includes(r.id))} onChange={(e) => setPicked(e.target.checked ? payable.map((r) => r.id) : [])} /></th>
              <th className="px-3">Customer</th><th className="px-3">Lender</th><th className="px-3 text-right">Disbursed</th><th className="px-3 text-right">Commission</th><th className="px-3">From lender</th><th className="px-3">Partner</th><th className="px-3 text-right">Payout</th><th className="px-3">Payout status</th><th className="pr-4" />
            </tr></thead>
            <tbody>{list.map((r) => {
              const l = lead(r.lead_id), canPick = r.partner_status === 'pending' || r.partner_status === 'approved';
              return (
                <tr key={r.id} className="border-t border-charcoal/5 hover:bg-ivory/60">
                  <td className="py-3 pl-4">{canPick && <input type="checkbox" aria-label="Select" checked={picked.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} />}</td>
                  <td className="px-3">{l ? <Link to={`admin/lead/${l.id}`} className="font-semibold text-navy hover:underline">{l.name}</Link> : '—'}<p className="text-[12px] text-charcoal/55">{l?.ref} · {r.product ? PRODUCTS[r.product] : ''} · {new Date(r.disbursed_on).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p></td>
                  <td className="px-3">{r.lender || <span className="text-[#A2381F]">Missing</span>}</td>
                  <td className="px-3 text-right">{rupees(r.disbursed_amount)}</td>
                  <td className="px-3 text-right font-semibold">{rupees(r.commission_amount)}<p className="text-[11.5px] font-normal text-charcoal/55">{r.rate_pct ? r.rate_pct + '%' : ''}{r.rate_pct && r.flat_amount ? ' + ' : ''}{r.flat_amount ? rupees(r.flat_amount) : ''}{!r.rate_pct && !r.flat_amount ? 'No rate set' : ''}</p></td>
                  <td className="px-3"><Pill cls={LENDER_STATUS[r.lender_status].cls}>{LENDER_STATUS[r.lender_status].label}</Pill></td>
                  <td className="px-3">{pname(r.partner_id) || <span className="text-charcoal/40">—</span>}</td>
                  <td className="px-3 text-right">{r.partner_id ? rupees(r.partner_amount) : '—'}</td>
                  <td className="px-3"><Pill cls={PAY_STATUS[r.partner_status].cls}>{PAY_STATUS[r.partner_status].label}</Pill></td>
                  <td className="pr-4 text-right"><button className="inline-flex items-center gap-1 text-[13px] font-semibold text-sapphire" onClick={() => setEdit(r)}><Pencil className="size-3.5" />Edit</button></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>}
      <CommissionModal c={edit} partnerName={pname(edit?.partner_id)} leadName={edit ? lead(edit.lead_id)?.name : ''} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load(); toast('Commission updated'); }} />
    </>
  );
}

function CommissionModal({ c, partnerName, leadName, onClose, onSaved }: { c: Commission | null; partnerName?: string; leadName?: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Partial<Commission>>({});
  const [lastId, setLastId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  if (c && lastId !== c.id) { setLastId(c.id); setF({ ...c }); setErr(''); }
  const num = (v: string) => (v === '' ? null : Number(v.replace(/[^0-9.]/g, '')));
  const set = (k: keyof Commission, v: any) => setF({ ...f, [k]: v });
  const field = (id: string, label: string, k: keyof Commission, type: 'money' | 'pct' | 'text' | 'date' = 'text') => (
    <div><label className="label" htmlFor={id}>{label}</label>
      <input id={id} type={type === 'date' ? 'date' : 'text'} inputMode={type === 'money' || type === 'pct' ? 'decimal' : undefined} className={sel} value={(f[k] as any) ?? ''}
        onChange={(e) => set(k, type === 'money' || type === 'pct' ? num(e.target.value) : e.target.value || null)} /></div>
  );
  return (
    <Modal open={!!c} onClose={() => { setLastId(null); onClose(); }} title={`Commission · ${leadName || ''}`}>
      <form noValidate className="grid gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!c) return; setBusy(true); setErr('');
        const amountsChanged = (['rate_pct', 'flat_amount', 'commission_amount', 'partner_pct', 'partner_amount'] as const).some((k) => Number(f[k] ?? 0) !== Number(c[k] ?? 0));
        try {
          await updateCommission(c.id, {
            commission_amount: Number(f.commission_amount) || 0, rate_pct: Number(f.rate_pct) || 0, flat_amount: Number(f.flat_amount) || 0,
            lender_status: f.lender_status, invoice_no: f.invoice_no || null, received_amount: f.received_amount ?? null, received_on: f.received_on || null,
            partner_pct: Number(f.partner_pct) || 0, partner_amount: Number(f.partner_amount) || 0, partner_status: c.partner_id ? f.partner_status : 'none',
            paid_on: f.paid_on || null, payout_ref: f.payout_ref || null, notes: f.notes || null, manual: c.manual || amountsChanged,
          });
          setLastId(null); onSaved();
        } catch (x: any) { setErr(x.message); }
        setBusy(false);
      }}>
        <p className="text-[13px] text-charcoal/60">{c?.lender || 'Lender missing'} · disbursed {rupees(c?.disbursed_amount)} on {c && new Date(c.disbursed_on).toLocaleDateString('en-IN')}. {c?.manual ? 'Amounts were edited by hand, so they no longer follow the payout grid.' : 'Amounts follow the payout grid until you edit them here.'}</p>
        <p className="text-[13px] font-bold text-charcoal/70">From the lender</p>
        <div className="grid grid-cols-3 gap-3">{field('cm-r', 'Rate %', 'rate_pct', 'pct')}{field('cm-f', 'Flat ₹', 'flat_amount', 'money')}{field('cm-a', 'Commission ₹', 'commission_amount', 'money')}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="cm-ls">Status</label><select id="cm-ls" className={sel} value={f.lender_status || 'expected'} onChange={(e) => set('lender_status', e.target.value)}>{Object.entries(LENDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          {field('cm-in', 'Invoice no.', 'invoice_no')}{field('cm-ra', 'Amount received ₹', 'received_amount', 'money')}{field('cm-ro', 'Received on', 'received_on', 'date')}
        </div>
        {c?.partner_id ? <>
          <p className="text-[13px] font-bold text-charcoal/70">To the partner · {partnerName}</p>
          <div className="grid grid-cols-2 gap-3">{field('cm-pp', 'Payout %', 'partner_pct', 'pct')}{field('cm-pa', 'Payout ₹', 'partner_amount', 'money')}</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className="label" htmlFor="cm-ps">Status</label><select id="cm-ps" className={sel} value={f.partner_status || 'pending'} onChange={(e) => setF({ ...f, partner_status: e.target.value as PayStatus, paid_on: e.target.value === 'paid' && !f.paid_on ? today() : f.paid_on })}>{Object.entries(PAY_STATUS).filter(([k]) => k !== 'none').map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
            {field('cm-po', 'Paid on', 'paid_on', 'date')}{field('cm-ref', 'UTR / payment ref', 'payout_ref')}
          </div>
        </> : <p className="rounded-xl bg-white px-3 py-2 text-[13px] text-charcoal/60">No partner on this lead, so there is no payout.</p>}
        <div><label className="label" htmlFor="cm-no">Notes</label><textarea id="cm-no" className="field !rounded-xl" rows={2} value={f.notes || ''} onChange={(e) => set('notes', e.target.value)} /></div>
        {err && <p className="err">{err}</p>}
        <button className={btnPrimary} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : 'Save'}</button>
      </form>
    </Modal>
  );
}

/* ───────── Lenders & payout grid ───────── */
const GRID_PRODUCTS: Product[] = ['personal', 'business', 'securities', 'card'];
function Grid({ editable }: { editable: boolean }) {
  const { toast } = useAdmin();
  const [lenders, setLenders] = useState<Lender[] | null>(null);
  const [rules, setRules] = useState<PayoutRule[]>([]);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState<Partial<Lender> | null>(null);
  const [draft, setDraft] = useState<Record<string, { rate_pct: string; flat_amount: string }>>({});
  const load = () => Promise.all([listLenders(), listRules()]).then(([l, r]) => { setLenders(l); setRules(r); setDraft({}); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const key = (l: string, p: Product) => l + '|' + p;
  const val = (l: string, p: Product) => {
    const d = draft[key(l, p)]; if (d) return d;
    const r = rules.find((x) => x.lender_id === l && x.product === p);
    return { rate_pct: r?.rate_pct ? String(r.rate_pct) : '', flat_amount: r?.flat_amount ? String(r.flat_amount) : '' };
  };
  const saveAll = async () => {
    try {
      for (const [k, v] of Object.entries(draft)) {
        const [lender_id, product] = k.split('|');
        const rate = Number(v.rate_pct) || 0, flat = Number(v.flat_amount) || 0;
        if (rate < 0 || rate > 10) throw new Error('Rates must be between 0% and 10%.');
        await saveRule({ lender_id, product: product as Product, rate_pct: rate, flat_amount: flat });
      }
      const n = Object.keys(draft).length; await load(); toast(`Saved ${n} rate${n > 1 ? 's' : ''}`);
    } catch (x: any) { setErr(x.message); }
  };
  return (
    <>
      <Panel>
        <p className="text-[13.5px] text-charcoal/65">What each lender pays DigiKarz per disbursal: a <b>% of the disbursed amount</b>, a <b>flat ₹ per case</b> (useful for credit cards), or both. When a lead is marked <b>Disbursed</b>, its commission is worked out from this grid using the lead’s lender name. Changing a rate here does not change commissions already created.{!editable && ' Only admins can change rates.'}</p>
      </Panel>
      {err && <p className="rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] text-[#A2381F]">{err}</p>}
      {!lenders ? <div className="grid h-40 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div> : <>
        <div className="overflow-x-auto rounded-[22px] bg-white shadow-soft ring-1 ring-charcoal/5">
          <table className="w-full min-w-[760px] text-left text-[13.5px]">
            <thead className="bg-ivory text-[12px] uppercase tracking-wide text-charcoal/55"><tr><th className="py-3 pl-4">Lender</th>{GRID_PRODUCTS.map((p) => <th key={p} className="px-2">{PRODUCTS[p]}<span className="block text-[10.5px] normal-case">% · ₹ flat</span></th>)}<th className="pr-4" /></tr></thead>
            <tbody>{lenders.map((l) => (
              <tr key={l.id} className={`border-t border-charcoal/5 ${l.active ? '' : 'opacity-50'}`}>
                <td className="py-3 pl-4"><p className="font-semibold">{l.name}</p><p className="text-[12px] text-charcoal/55">{LENDER_KINDS[l.kind]}{l.active ? '' : ' · inactive'}</p></td>
                {GRID_PRODUCTS.map((p) => { const v = val(l.id, p); return (
                  <td key={p} className="px-2"><div className="flex gap-1">
                    <input aria-label={`${l.name} ${PRODUCTS[p]} rate %`} disabled={!editable} inputMode="decimal" placeholder="%" className={`${sel} !w-16 !px-2 text-center`} value={v.rate_pct} onChange={(e) => setDraft({ ...draft, [key(l.id, p)]: { ...v, rate_pct: e.target.value.replace(/[^0-9.]/g, '') } })} />
                    <input aria-label={`${l.name} ${PRODUCTS[p]} flat amount`} disabled={!editable} inputMode="numeric" placeholder="₹" className={`${sel} !w-20 !px-2 text-center`} value={v.flat_amount} onChange={(e) => setDraft({ ...draft, [key(l.id, p)]: { ...v, flat_amount: e.target.value.replace(/\D/g, '') } })} />
                  </div></td>); })}
                <td className="pr-4 text-right">{editable && <button className="inline-flex items-center gap-1 text-[13px] font-semibold text-sapphire" onClick={() => setEdit(l)}><Pencil className="size-3.5" />Edit</button>}</td>
              </tr>
            ))}{lenders.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-charcoal/60">No lenders yet. Add the banks and NBFCs you work with.</td></tr>}</tbody>
          </table>
        </div>
        {editable && <div className="flex flex-wrap gap-2">
          <button className={btnGhost} onClick={() => setEdit({ kind: 'bank', active: true })}><Plus className="size-4" />Add lender</button>
          {Object.keys(draft).length > 0 && <><button className={btnPrimary} onClick={saveAll}>Save {Object.keys(draft).length} change{Object.keys(draft).length > 1 ? 's' : ''}</button><button className={btnGhost} onClick={() => setDraft({})}>Undo</button></>}
        </div>}
      </>}
      <LenderModal l={edit} onClose={() => setEdit(null)} onSaved={async () => { setEdit(null); await load(); toast('Lender saved'); }} />
    </>
  );
}

function LenderModal({ l, onClose, onSaved }: { l: Partial<Lender> | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Partial<Lender>>({}); const [lastId, setLastId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  if (l && lastId !== (l.id ?? 'new')) { setLastId(l.id ?? 'new'); setF({ ...l }); setErr(''); }
  return (
    <Modal open={!!l} onClose={() => { setLastId(null); onClose(); }} title={l?.id ? 'Edit lender' : 'Add lender'}>
      <form noValidate className="grid gap-3" onSubmit={async (e) => {
        e.preventDefault(); if (!f.name || f.name.trim().length < 2) { setErr('Enter the lender’s name.'); return; }
        setBusy(true); setErr(''); try { await saveLender({ ...f, name: f.name }); setLastId(null); onSaved(); } catch (x: any) { setErr(x.message); } setBusy(false);
      }}>
        <div><label className="label" htmlFor="le-n">Name (use exactly this on leads)</label><input id="le-n" className={sel} value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. HDFC Bank" /></div>
        <div><label className="label" htmlFor="le-k">Type</label><select id="le-k" className={sel} value={f.kind || 'bank'} onChange={(e) => setF({ ...f, kind: e.target.value as LenderKind })}>{Object.entries(LENDER_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {l?.id && <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2.5"><span className="text-[14px] font-semibold">Active</span><Switch label="Active" on={f.active !== false} onChange={(v) => setF({ ...f, active: v })} /></div>}
        {l?.id && <p className="text-[12px] text-charcoal/55">Renaming a lender doesn’t rename it on existing leads.</p>}
        {err && <p className="err">{err}</p>}
        <button className={btnPrimary} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : 'Save'}</button>
      </form>
    </Modal>
  );
}
