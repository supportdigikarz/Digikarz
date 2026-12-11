import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Home, ListChecks, PlusCircle, Wallet, UserRound, LogOut, Loader2, Copy, CheckCircle2, Search, RefreshCw, ChevronRight, TrendingUp, IndianRupee, Clock3, FileUp, Share2 } from 'lucide-react';
import { Link } from '../lib/router';
import { PRODUCTS, PRODUCT_TONE, STATUSES, statusOf, LIVE, type Member, type Product, type Status } from '../lib/store';
import { partnerMe, partnerLeads, partnerEarnings, partnerSubmitLead, PARTNER_KINDS, PARTNER_STATUS, PAY_STATUS, type PartnerMe, type PartnerLead, type PartnerEarning, type PartnerLeadInput } from '../lib/dsa';
import { LogoMark } from '../components/Nav';
import { Panel, StatusBadge, btnPrimary, btnGhost, rupees, short, zoomed, dateTime, ago } from './ui';
import { NewPasswordForm } from './Settings';
import { Modal } from './ui';
import { UploadButton, StateIcon } from './Documents';
import { partnerLeadDocs, uploadDoc, summarise, checkFile, DOC_HINTS, type DocState } from '../lib/docs';

type Data = { me: PartnerMe | null; leads: PartnerLead[]; earnings: PartnerEarning[] };

/* Compact sizes for the partner portal (smaller text, same easy-to-tap buttons). */
const fld = 'field !min-h-10 !rounded-lg !px-3 !py-1.5 !text-[15px]';
const lbl = 'mb-1 block text-[12.5px] font-semibold text-charcoal/75';
const sBtn = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors disabled:opacity-50';
const sPrimary = `${sBtn} bg-navy text-ivory hover:bg-[#003A6E]`;
const sGhost = `${sBtn} bg-white text-navy ring-1 ring-charcoal/15 hover:ring-navy/40`;
const H1 = ({ children, sub }: { children: ReactNode; sub?: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-2"><h1 className="text-[19px] font-bold leading-tight md:text-[21px]">{children}</h1>{sub}</div>
);
const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <section className={`rounded-2xl bg-white p-3.5 shadow-soft ring-1 ring-charcoal/5 md:p-4 ${className}`}>{children}</section>
);
const CardTitle = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="mb-2 flex items-center justify-between gap-2"><h2 className="text-[13.5px] font-bold">{children}</h2>{action}</div>
);
const Badge = ({ s, p }: { s: Status; p?: Product }) => <span className="[&>span]:!px-2 [&>span]:!text-[11.5px]"><StatusBadge s={s} p={p} /></span>;
const isWon = (s: Status) => s === 'disbursed';
const isSanctioned = (s: Status) => s === 'approved';

export default function PartnerApp({ user, route, onOut }: { user: Member; route: string; onOut: () => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try { const [me, leads, earnings] = await Promise.all([partnerMe(), partnerLeads(), partnerEarnings()]); setD({ me, leads, earnings }); setErr(''); }
    catch (e: any) { setErr(e.message || 'Could not load.'); }
    setBusy(false);
  }, []);
  useEffect(() => { document.title = 'Partner · DigiKarz'; load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  const toast = (m: string) => { setMsg(m); setTimeout(() => setMsg((x) => (x === m ? '' : x)), 2600); };

  const [path, qs = ''] = route.split('?');
  const page = path.split('/')[1] || 'home';
  const openCount = d?.leads.filter((l) => statusOf(l.status).open).length || 0;
  const nav = [
    { to: 'admin', id: 'home', label: 'Home', I: Home },
    { to: 'admin/leads', id: 'leads', label: 'My leads', I: ListChecks },
    { to: 'admin/add', id: 'add', label: 'Add lead', I: PlusCircle },
    { to: 'admin/earnings', id: 'earnings', label: 'Earnings', I: Wallet },
    { to: 'admin/account', id: 'account', label: 'Account', I: UserRound },
  ];
  let body;
  if (!d) body = <div className="grid h-60 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>;
  else if (!d.me) body = <Card><p className="text-[13.5px]">This login isn’t linked to a partner account yet. Please contact DigiKarz.</p></Card>;
  else if (page === 'leads') body = <MyLeads key={qs} leads={d.leads} partnerName={d.me.name} toast={toast} initial={new URLSearchParams(qs).get('f') || ''} />;
  else if (page === 'add') body = <AddLead me={d.me} onDone={async (ref) => { await load(); toast(`Lead submitted · ${ref}`); }} />;
  else if (page === 'earnings') body = <Earnings me={d.me} rows={d.earnings} />;
  else if (page === 'account') body = <Account me={d.me} email={user.email} onOut={onOut} toast={toast} />;
  else body = <HomePage d={d as Required<Data>} />;

  return (
    <div style={zoomed} className="admin-theme min-h-[var(--admin-vh)] bg-[#EEF4FA] font-sans text-[14px] text-charcoal lg:pl-[224px]">
      <aside className="fixed inset-y-0 left-0 hidden w-[224px] flex-col border-r border-[#D6E4F2] bg-white p-3.5 text-charcoal lg:flex">
        <div className="flex items-center gap-2.5 px-1.5 py-1.5"><LogoMark size={32} /><div><p className="text-[16px] font-bold leading-none">Digi<span className="text-navy">Karz</span></p><p className="mt-1 text-[11.5px] text-charcoal/55">Partner portal</p></div></div>
        <Link to="admin/add" className={`${sPrimary} mt-5 w-full`}><PlusCircle className="size-4" />Add a lead</Link>
        <nav className="mt-4 grid gap-0.5" aria-label="Partner">{nav.filter((n) => n.id !== 'add').map(({ to, id, label, I }) => (
          <Link key={id} to={to} className={`flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] font-semibold ${page === id ? 'bg-ice text-navy' : 'text-charcoal/70 hover:bg-ice/60 hover:text-navy'}`}>
            <I className="size-4" />{label}{id === 'leads' && openCount > 0 && <span className="ml-auto rounded-full bg-navy px-1.5 text-[11.5px] font-bold text-white">{openCount}</span>}
          </Link>
        ))}</nav>
        <div className="mt-auto rounded-xl bg-ice p-3"><p className="truncate text-[13px] font-semibold">{d?.me?.name || user.name}</p><p className="text-[12px] text-charcoal/55">{d?.me ? PARTNER_KINDS[d.me.kind] : 'Partner'}{LIVE ? '' : ' · Demo'}</p>
          <button onClick={onOut} className="mt-1.5 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-navy hover:underline"><LogOut className="size-3.5" />Sign out</button></div>
      </aside>
      <header className="sticky top-0 z-40 flex items-center gap-2 border-b border-charcoal/5 bg-white/90 px-3.5 py-2 backdrop-blur lg:hidden">
        <LogoMark size={28} /><p className="min-w-0 flex-1 truncate text-[14.5px] font-bold">Digi<span className="text-gold-dark">Karz</span> <span className="text-[12px] font-semibold text-charcoal/50">Partner</span></p>
        <button onClick={load} className="grid size-9 place-items-center rounded-full hover:bg-ice" aria-label="Refresh">{busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}</button>
      </header>
      <main className="w-full max-w-[1400px] px-3 pb-24 pt-3.5 md:px-5 lg:px-7 lg:pb-10 lg:pt-6">
        {err && <p className="mb-3 rounded-xl bg-[#FBE6E3] px-3 py-2 text-[13px] text-[#A2381F]">{err}</p>}
        {body}
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-charcoal/10 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Partner">{nav.map(({ to, id, label, I }) => (
        id === 'add'
          ? <Link key={id} to={to} className="flex min-h-[54px] flex-col items-center justify-center" aria-label="Add lead"><span className={`grid size-10 place-items-center rounded-full ${page === id ? 'bg-[#003A6E]' : 'bg-navy'} text-white shadow-soft`}><PlusCircle className="size-5" /></span></Link>
          : <Link key={id} to={to} className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${page === id ? 'text-navy' : 'text-charcoal/50'}`}><I className="size-[18px]" />{label}{page === id && <span className="absolute top-0 h-0.5 w-7 rounded bg-gold" />}</Link>
      ))}</nav>
      {msg && <div role="status" className="fixed inset-x-0 bottom-20 z-[95] mx-auto w-fit max-w-[90vw] rounded-full bg-charcoal px-4 py-2 text-[13px] font-semibold text-white shadow-lift lg:bottom-8">{msg}</div>}
    </div>
  );
}

function HomePage({ d }: { d: Required<Data> }) {
  const me = d.me!;
  const s = useMemo(() => {
    const open = d.leads.filter((l) => statusOf(l.status).open);
    const disb = d.leads.filter((l) => isWon(l.status));
    const month = new Date().toISOString().slice(0, 7);
    const sum = (st: string[]) => d.earnings.filter((e) => st.includes(e.partner_status)).reduce((a, e) => a + e.partner_amount, 0);
    const funnel: [string, number, string][] = [
      ['Submitted', d.leads.length, ''],
      ['In progress', open.length, 'open'],
      ['Sanctioned', d.leads.filter((l) => isSanctioned(l.status) || isWon(l.status)).length, ''],
      ['Disbursed', disb.length, 'won'],
    ];
    return {
      open, disb, funnel,
      disbAmt: disb.reduce((a, l) => a + (l.disbursed_amount || 0), 0),
      thisMonth: d.leads.filter((l) => l.created_at.startsWith(month)).length,
      conv: d.leads.length ? Math.round((disb.length / d.leads.length) * 100) : 0,
      due: sum(['pending', 'approved']), paid: sum(['paid']),
      byProduct: (Object.keys(PRODUCTS) as Product[]).map((p) => [p, d.leads.filter((l) => l.product === p).length] as [Product, number]).filter(([, n]) => n),
      recent: [...d.leads].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6),
    };
  }, [d]);
  const maxP = Math.max(1, ...s.byProduct.map(([, n]) => n));
  const kpis: [typeof TrendingUp, string, ReactNode, string][] = [
    [ListChecks, 'Leads submitted', d.leads.length, `${s.thisMonth} this month`],
    [Clock3, 'In progress', s.open.length, 'Being worked on'],
    [TrendingUp, 'Disbursed', `${s.disb.length} · ${short(s.disbAmt)}`, `${s.conv}% conversion`],
    [IndianRupee, 'Your payout', short(s.due), `${short(s.paid)} paid so far`],
  ];
  return (
    <div className="grid gap-3">
      <H1 sub={<span className="text-[12px] font-semibold text-gold-dark">{PARTNER_KINDS[me.kind]} · {me.payout_pct}% payout</span>}>Hello, {me.name.split(' ')[0]}</H1>
      {me.status !== 'active' && <p className={`rounded-xl px-3 py-2 text-[13px] ${PARTNER_STATUS[me.status].cls}`}><b>{PARTNER_STATUS[me.status].label}.</b> {me.status === 'pending' ? 'DigiKarz is completing your KYC. You can submit leads once your account is active.' : 'Your account is on hold. Please contact DigiKarz.'}</p>}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">{kpis.map(([I, k, v, sub]) => (
        <div key={k} className="rounded-2xl bg-white p-3 shadow-soft ring-1 ring-charcoal/5">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-charcoal/60"><I className="size-3.5 text-navy" />{k}</div>
          <p className="mt-1.5 text-[18px] font-bold leading-tight text-navy">{v}</p><p className="text-[12px] text-charcoal/55">{sub}</p>
        </div>
      ))}</div>

      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardTitle action={<Link to="admin/leads" className="inline-flex items-center text-[12px] font-semibold text-sapphire">All leads<ChevronRight className="size-3.5" /></Link>}>Recent updates</CardTitle>
          {s.recent.length === 0 ? <p className="py-3 text-[13px] text-charcoal/60">No leads yet. Tap <b>Add a lead</b> to send your first customer.</p> :
            <ul className="divide-y divide-charcoal/5">{s.recent.map((l) => (
              <li key={l.ref}><Link to={`admin/leads?f=${l.ref}`} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0"><span className="block truncate text-[13.5px] font-semibold">{l.name}</span><span className="block truncate text-[12px] text-charcoal/55">{PRODUCTS[l.product]}{l.amount ? ' · ' + short(l.amount) : ''} · {ago(l.updated_at)}</span></span>
                <Badge s={l.status} p={l.product} />
              </Link></li>
            ))}</ul>}
        </Card>
        <div className="grid content-start gap-3">
          <Card>
            <CardTitle>Your funnel</CardTitle>
            <div className="grid grid-cols-4 gap-1.5 text-center">{s.funnel.map(([k, n, f]) => (
              <Link key={k} to={f ? `admin/leads?f=${f}` : 'admin/leads'} className="rounded-xl bg-ivory px-1 py-2 hover:bg-ice"><p className="text-[17px] font-bold text-navy">{n}</p><p className="text-[11px] leading-tight text-charcoal/60">{k}</p></Link>
            ))}</div>
          </Card>
          {s.byProduct.length > 0 && <Card>
            <CardTitle>By product</CardTitle>
            <div className="grid gap-2">{s.byProduct.map(([p, n]) => (
              <div key={p}><div className="flex justify-between text-[12px]"><span className="text-charcoal/70">{PRODUCTS[p]}</span><b>{n}</b></div>
                <div className="mt-0.5 h-1.5 rounded-full bg-charcoal/5"><div className="h-full rounded-full" style={{ width: `${(n / maxP) * 100}%`, background: PRODUCT_TONE[p] }} /></div></div>
            ))}</div>
          </Card>}
          <Link to="admin/add" className={`${sPrimary} w-full lg:hidden`}><PlusCircle className="size-4" />Add a lead</Link>
        </div>
      </div>
    </div>
  );
}

function MyLeads({ leads, partnerName, toast, initial }: { leads: PartnerLead[]; partnerName: string; toast: (m: string) => void; initial: string }) {
  const [docsFor, setDocsFor] = useState<PartnerLead | null>(null);
  const isFilter = ['open', 'closed', 'won'].includes(initial);
  const [q, setQ] = useState(isFilter ? '' : initial);
  const [f, setF] = useState<'' | 'open' | 'closed' | 'won'>(isFilter ? (initial as any) : '');
  const [prod, setProd] = useState<Product | ''>('');
  const counts = { '': leads.length, open: leads.filter((l) => statusOf(l.status).open).length, won: leads.filter((l) => isWon(l.status)).length, closed: leads.filter((l) => !statusOf(l.status).open).length };
  const list = useMemo(() => leads.filter((l) =>
    (!f || (f === 'won' ? isWon(l.status) : statusOf(l.status).open === (f === 'open'))) &&
    (!prod || l.product === prod) &&
    (!q || (l.name + l.ref + l.mobile_last4 + (l.city || '')).toLowerCase().includes(q.toLowerCase()))), [leads, q, f, prod]);
  const products = (Object.keys(PRODUCTS) as Product[]).filter((p) => leads.some((l) => l.product === p));
  return (
    <div className="grid gap-3">
      <H1 sub={<Link to="admin/add" className={sPrimary}><PlusCircle className="size-4" />Add lead</Link>}>My leads <span className="text-[13px] font-semibold text-charcoal/50">{list.length}</span></H1>
      <label className="relative block"><span className="sr-only">Search</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-charcoal/40" /><input className={`${fld} !pl-9`} placeholder="Name, reference, city or last 4 digits" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">
        {([['', 'All'], ['open', 'In progress'], ['won', 'Disbursed'], ['closed', 'Closed']] as [typeof f, string][]).map(([id, label]) => (
          <button key={label} aria-pressed={f === id} onClick={() => setF(id)} className={`min-h-8 flex-none rounded-full px-3 text-[12.5px] font-semibold ${f === id ? 'bg-navy text-white' : 'bg-white text-charcoal/70 ring-1 ring-charcoal/10'}`}>{label} <span className="opacity-60">{counts[id]}</span></button>
        ))}
        {products.length > 1 && <select className="min-h-8 flex-none rounded-full bg-white px-3 text-[12.5px] font-semibold text-charcoal/70 ring-1 ring-charcoal/10" value={prod} onChange={(e) => setProd(e.target.value as any)} aria-label="Product">
          <option value="">All products</option>{products.map((p) => <option key={p} value={p}>{PRODUCTS[p]}</option>)}</select>}
      </div>
      {list.length === 0 ? <Card><p className="text-[13px] text-charcoal/60">{leads.length ? 'No leads match.' : 'No leads yet.'}</p></Card> :
        <div className="grid gap-2 lg:grid-cols-2">{list.map((l) => {
          const step = ['new', 'contacted', 'docs_pending', 'sent_to_bank', 'approved', 'disbursed'].indexOf(l.status);
          return (
            <div key={l.ref} className="rounded-xl bg-white p-3 shadow-soft ring-1 ring-charcoal/5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate text-[13.5px] font-semibold">{l.name} <span className="font-normal text-charcoal/45">••{l.mobile_last4}</span></p>
                  <p className="truncate text-[12px] text-charcoal/55"><span className="mr-1 inline-block size-1.5 rounded-full align-middle" style={{ background: PRODUCT_TONE[l.product] }} />{PRODUCTS[l.product]}{l.card_name ? ' · ' + l.card_name : ''}{l.city ? ' · ' + l.city : ''} · {l.ref}</p></div>
                <Badge s={l.status} p={l.product} />
              </div>
              {step >= 0 && <div className="mt-2 flex gap-0.5" aria-hidden>{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-navy' : 'bg-charcoal/10'}`} />)}</div>}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="text-[12px] text-charcoal/60">Sent {new Date(l.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · updated {ago(l.updated_at)}{l.amount ? ' · asked ' + short(l.amount) : ''}{l.lender ? ' · ' + l.lender : ''}{l.sanctioned_amount ? ' · sanctioned ' + short(l.sanctioned_amount) : ''}{l.disbursed_amount ? ' · disbursed ' + short(l.disbursed_amount) : ''}</p>
                <span className="flex gap-3">
                  <button className="inline-flex items-center gap-1 text-[12px] font-semibold text-charcoal/60 hover:text-navy" onClick={() => { navigator.clipboard?.writeText(l.ref).then(() => toast('Reference copied'), () => toast(l.ref)); }}><Copy className="size-3.5" />Ref</button>
                  {statusOf(l.status).open && <button className="inline-flex items-center gap-1 text-[12px] font-semibold text-sapphire" onClick={() => setDocsFor(l)}><FileUp className="size-3.5" />Documents</button>}
                </span>
              </div>
            </div>
          );
        })}</div>}
      <PartnerDocs lead={docsFor} partnerName={partnerName} onClose={() => setDocsFor(null)} toast={toast} />
    </div>
  );
}

/** Partners upload documents for their own leads and see what arrived. They can't open the files. */
function PartnerDocs({ lead, partnerName, onClose, toast }: { lead: PartnerLead | null; partnerName: string; onClose: () => void; toast: (m: string) => void }) {
  const [docs, setDocs] = useState<DocState[] | null>(null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const load = (id: string) => partnerLeadDocs(id).then(setDocs).catch((e) => setErr(e.message));
  useEffect(() => { setDocs(null); setErr(''); if (lead) load(lead.id); }, [lead?.id]);
  const send = async (type: string, files: File[]) => {
    if (!lead) return; setBusy(type); setErr(''); const errs: string[] = []; let ok = 0;
    for (const f of files) { const bad = checkFile(f); if (bad) { errs.push(bad); continue; } try { await uploadDoc(lead.id, type, f, 'partner', partnerName); ok++; } catch (x: any) { errs.push(`${f.name}: ${x.message}`); } }
    await load(lead.id); setBusy(''); if (errs.length) setErr(errs.join(' ')); if (ok) toast(`${ok} file${ok > 1 ? 's' : ''} uploaded`);
  };
  return (
    <Modal open={!!lead} onClose={onClose} title={lead ? `Documents · ${lead.name}` : 'Documents'}>
      {!docs ? <div className="grid h-24 place-items-center"><Loader2 className="size-5 animate-spin text-navy" /></div> : <div className="grid gap-2">
        {err && <p className="rounded-xl bg-[#FBE6E3] px-3 py-2 text-[12px] text-[#A2381F]">{err}</p>}
        {summarise(lead!.product, docs).map((it) => (
          <div key={it.id} className="flex items-start gap-2.5 rounded-xl bg-white p-3">
            <span className="mt-0.5"><StateIcon s={it.state} /></span>
            <div className="min-w-0 flex-1"><p className="text-[12px] font-semibold">{it.label}{!it.required && <span className="font-normal text-charcoal/50"> (optional)</span>}</p>
              <p className="text-[12px] text-charcoal/60">{it.state === 'verified' ? 'Verified' : it.state === 'uploaded' ? `Received${it.count > 1 ? ` · ${it.count} files` : ''}, waiting for review` : it.state === 'rejected' ? `Rejected${it.reason ? `: ${it.reason}` : ''}. Please upload again.` : DOC_HINTS[it.id] || 'Not uploaded yet'}</p></div>
            {it.state !== 'verified' && <UploadButton small label={it.count ? 'Add' : 'Upload'} busy={busy === it.id} onFiles={(f) => send(it.id, f)} />}
          </div>
        ))}
        <p className="mt-1 text-[12px] text-charcoal/55">Once uploaded, files go straight to the DigiKarz team. For the customer’s privacy you can’t open them again from here. Masked Aadhaar only. PDF, JPG, PNG or WEBP up to 10 MB.</p>
      </div>}
    </Modal>
  );
}

const PRODUCT_CHOICES: Product[] = ['personal', 'business', 'securities', 'card'];
function AddLead({ me, onDone }: { me: PartnerMe; onDone: (ref: string) => Promise<void> }) {
  const blank: PartnerLeadInput = { product: 'personal', name: '', mobile: '', consent: false };
  const [f, setF] = useState<PartnerLeadInput>(blank);
  const [more, setMore] = useState(false);
  const [tried, setTried] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ref, setRef] = useState('');
  const set = (k: keyof PartnerLeadInput, v: any) => setF({ ...f, [k]: v });
  const e = { name: f.name.trim().length < 2, mobile: !/^[6-9][0-9]{9}$/.test(f.mobile), email: !!f.email && !/^\S+@\S+\.\S+$/.test(f.email), consent: !f.consent };
  if (me.status !== 'active') return <Card><CardTitle>Add a lead</CardTitle><p className="text-[13px]">Your partner account is {PARTNER_STATUS[me.status].label.toLowerCase()}. You can submit leads once DigiKarz activates it.</p></Card>;
  if (ref) return (
    <Card><div className="grid justify-items-center gap-2.5 py-5 text-center"><CheckCircle2 className="size-9 text-[#2F7D6B]" /><h1 className="text-[18px] font-bold">Lead submitted</h1>
      <p className="text-[13px] text-charcoal/70">Reference <b>{ref}</b>. The DigiKarz team will call the customer. Track progress under “My leads”.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button className={sGhost} onClick={() => navigator.clipboard?.writeText(ref)}><Copy className="size-3.5" />Copy reference</button>
        {typeof navigator !== 'undefined' && 'share' in navigator && <button className={sGhost} onClick={() => (navigator as any).share({ text: `Your DigiKarz application reference is ${ref}. Track it at ${window.location.origin}/track` }).catch(() => {})}><Share2 className="size-3.5" />Send to customer</button>}
        <button className={sPrimary} onClick={() => { setRef(''); setF(blank); setTried(false); setMore(false); }}>Add another</button>
      </div></div></Card>
  );
  const inp = (id: string, label: string, k: keyof PartnerLeadInput, opts: { err?: boolean; msg?: string; digits?: number; mode?: 'numeric' | 'email' | 'tel'; money?: boolean } = {}) => (
    <div><label className={lbl} htmlFor={id}>{label}</label><input id={id} className={fld} inputMode={opts.mode} value={(f[k] as string) || ''} aria-invalid={tried && opts.err}
      onChange={(ev) => set(k, opts.digits ? ev.target.value.replace(/\D/g, '').slice(0, opts.digits) : ev.target.value)} />
      {opts.money && f[k] ? <p className="mt-0.5 text-[11.5px] text-charcoal/55">{rupees(Number(f[k]))}</p> : null}
      {tried && opts.err && <p className="err !text-[12px]">{opts.msg}</p>}</div>
  );
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-3">
      <H1>Add a lead</H1>
      <Card>
        <form noValidate className="grid gap-3" onSubmit={async (ev) => {
          ev.preventDefault(); setTried(true); if (Object.values(e).some(Boolean)) return; setBusy(true); setErr('');
          try { const r = await partnerSubmitLead({ ...f, name: f.name.trim() }); setRef(r); await onDone(r); } catch (x: any) { setErr(x.message); }
          setBusy(false);
        }}>
          <div><span className={lbl}>Product</span><div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">{PRODUCT_CHOICES.map((p) => (
            <button type="button" key={p} aria-pressed={f.product === p} onClick={() => set('product', p)} className={`min-h-9 rounded-lg px-2 text-[12.5px] font-semibold ring-1 ${f.product === p ? 'bg-navy text-ivory ring-navy' : 'bg-white ring-charcoal/15'}`}>{PRODUCTS[p]}</button>
          ))}</div></div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="col-span-2 sm:col-span-1">{inp('pl-n', 'Customer name *', 'name', { err: e.name, msg: 'Enter the customer’s name.' })}</div>
            <div className="col-span-2 sm:col-span-1">{inp('pl-m', 'Customer mobile *', 'mobile', { err: e.mobile, msg: 'Enter a valid 10-digit mobile.', digits: 10, mode: 'tel' })}</div>
            {f.product === 'card' ? inp('pl-cd', 'Card wanted', 'card_name') : inp('pl-a', f.product === 'securities' ? 'Loan needed (₹)' : 'Amount needed (₹)', 'amount', { digits: 10, mode: 'numeric', money: true })}
            {inp('pl-c', 'City', 'city')}
          </div>
          <button type="button" className="w-fit text-[12.5px] font-semibold text-sapphire" onClick={() => setMore(!more)} aria-expanded={more}>{more ? '− Hide extra details' : '+ Add work, income and notes (optional)'}</button>
          {more && <div className="grid grid-cols-2 gap-2.5">
            <div><label className={lbl} htmlFor="pl-w">Work type</label><select id="pl-w" className={fld} value={f.emp_type || ''} onChange={(ev) => set('emp_type', ev.target.value)}><option value="">Select</option><option value="salaried">Salaried</option><option value="self_employed">Self-employed</option><option value="business">Business owner</option></select></div>
            {inp('pl-i', f.product === 'business' ? 'Yearly sales (₹)' : 'Monthly income (₹)', 'income', { digits: 12, mode: 'numeric', money: true })}
            {f.product === 'business' ? inp('pl-b', 'Business name', 'business_name') : inp('pl-em', 'Employer', 'employer')}
            {inp('pl-e', 'Email', 'email', { err: e.email, msg: 'Enter a valid email.', mode: 'email' })}
            <div className="col-span-2"><label className={lbl} htmlFor="pl-msg">Notes for the DigiKarz team</label><textarea id="pl-msg" className={`${fld} !min-h-0`} rows={2} maxLength={2000} value={f.message || ''} onChange={(ev) => set('message', ev.target.value)} /></div>
          </div>}
          <label className="flex items-start gap-2 rounded-lg bg-ivory p-2.5 text-[12.5px] leading-snug"><input type="checkbox" className="mt-0.5 size-4 flex-none" checked={f.consent} onChange={(ev) => set('consent', ev.target.checked)} aria-invalid={tried && e.consent} />
            <span>The customer agreed that DigiKarz may contact them about this product and share their details with lending partners.</span></label>
          {tried && e.consent && <p className="err !mt-0 !text-[12px]">Please confirm the customer’s consent.</p>}
          {err && <p className="err !mt-0 !text-[12px]" role="alert">{err}</p>}
          <button className={`${sPrimary} !min-h-10 w-full`} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : 'Submit lead'}</button>
          <p className="text-[11.5px] text-charcoal/50">Don’t send PAN, Aadhaar, bank statements or documents here. Upload documents from “My leads” after submitting.</p>
        </form>
      </Card>
    </div>
  );
}

function Earnings({ me, rows }: { me: PartnerMe; rows: PartnerEarning[] }) {
  const tot = (s: string[]) => rows.filter((r) => s.includes(r.partner_status)).reduce((a, r) => a + r.partner_amount, 0);
  const [f, setF] = useState('');
  const list = f ? rows.filter((r) => r.partner_status === f) : rows;
  return (
    <div className="grid gap-3">
      <H1 sub={<span className="text-[12px] text-charcoal/60">You earn <b>{me.payout_pct}%</b> of disbursed amount</span>}>Earnings</H1>
      <div className="grid grid-cols-3 gap-2">{([['pending', 'Pending'], ['approved', 'Approved'], ['paid', 'Paid']] as [string, string][]).map(([id, k]) => (
        <button key={id} aria-pressed={f === id} onClick={() => setF(f === id ? '' : id)} className={`rounded-2xl p-3 text-left shadow-soft ring-1 ${f === id ? 'bg-ice ring-navy/40' : 'bg-white ring-charcoal/5'}`}>
          <p className="text-[16px] font-bold text-navy md:text-[18px]">{short(tot([id]))}</p><p className="text-[12px] text-charcoal/60">{k} · {rows.filter((r) => r.partner_status === id).length}</p>
        </button>
      ))}</div>
      <details className="rounded-xl bg-white px-3 py-2 text-[12.5px] text-charcoal/70 ring-1 ring-charcoal/5"><summary className="cursor-pointer font-semibold text-navy">How payouts work</summary>
        <p className="mt-1.5">A payout is <b>Pending</b> until the bank pays DigiKarz, <b>Approved</b> when it is cleared for payment, and <b>Paid</b> once sent to your bank account ending {me.bank_last4 || '—'}. TDS may be deducted as per law.</p></details>
      {list.length === 0 ? <Card><p className="text-[13px] text-charcoal/60">{rows.length ? 'Nothing here.' : 'No earnings yet. They appear here when one of your leads is disbursed.'}</p></Card> :
        <Card className="!p-0 overflow-hidden"><ul className="divide-y divide-charcoal/5">{list.map((r) => (
          <li key={r.ref} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <div className="min-w-0"><p className="truncate text-[13.5px] font-semibold">{r.name}</p>
              <p className="truncate text-[12px] text-charcoal/55">{PRODUCTS[r.product]}{r.lender ? ' · ' + r.lender : ''} · {short(r.disbursed_amount)} on {new Date(r.disbursed_on).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
              {r.partner_status === 'paid' && <p className="truncate text-[11.5px] text-charcoal/50">Paid {r.paid_on ? new Date(r.paid_on).toLocaleDateString('en-IN') : ''}{r.payout_ref ? ' · UTR ' + r.payout_ref : ''}</p>}</div>
            <div className="flex-none text-right"><p className="text-[14px] font-bold">{rupees(r.partner_amount)}</p><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${PAY_STATUS[r.partner_status].cls}`}>{PAY_STATUS[r.partner_status].label}</span></div>
          </li>
        ))}</ul></Card>}
    </div>
  );
}

function Account({ me, email, onOut, toast }: { me: PartnerMe; email: string; onOut: () => void; toast: (m: string) => void }) {
  return (
    <div className="grid gap-4">
      <H1>Account</H1>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Your details">
          <dl className="grid gap-2 text-[12px]">{([['Name', me.name], ['Firm', me.firm_name], ['Type', PARTNER_KINDS[me.kind]], ['Sign-in email', email], ['Mobile', me.mobile && '+91 ' + me.mobile], ['City', me.city], ['PAN', me.pan_last4 ? '••••••' + me.pan_last4 : 'Not added'], ['Bank account', me.bank_last4 ? '••••' + me.bank_last4 + (me.ifsc ? ' · ' + me.ifsc : '') : 'Not added'], ['Payout', me.payout_pct + '% of disbursed amount'], ['Status', PARTNER_STATUS[me.status].label]] as [string, any][]).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-charcoal/5 pb-2 last:border-0"><dt className="text-charcoal/55">{k}</dt><dd className="text-right font-semibold [overflow-wrap:anywhere]">{v || '—'}</dd></div>
          ))}</dl>
          <p className="mt-3 text-[12px] text-charcoal/55">To change your bank account, PAN or payout, contact DigiKarz. Changes are made by the DigiKarz team for your safety.</p>
          <button className={`${sGhost} mt-3`} onClick={onOut}><LogOut className="size-4" />Sign out</button>
        </Panel>
        <Panel title="Change password">{LIVE ? <NewPasswordForm submitLabel="Change password" onSaved={() => toast('Password changed')} /> : <p className="text-[12px] text-charcoal/70">Demo mode has no passwords.</p>}</Panel>
      </div>
    </div>
  );
}
