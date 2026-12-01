import { useEffect, useMemo, useState } from 'react';
import { UserPlus, Pencil, Search, Loader2, KeyRound, ShieldCheck } from 'lucide-react';
import { LIVE, can, saveMember, resetPassword, statusOf } from '../lib/store';
import { listPartners, savePartner, listCommissions, PARTNER_KINDS, PARTNER_STATUS, isPAN, isGSTIN, isIFSC, isAccount, mask, type Partner, type PartnerKind, type PartnerStatus, type Commission } from '../lib/dsa';
import { useAdmin, Panel, Modal, Switch, btnPrimary, btnGhost, sel, short } from './ui';

export default function Partners() {
  const { me, leads, members: team, reload, toast } = useAdmin();
  const [rows, setRows] = useState<Partner[] | null>(null);
  const [comm, setComm] = useState<Commission[]>([]);
  const [err, setErr] = useState('');
  const [q, setQ] = useState(''); const [st, setSt] = useState<'' | PartnerStatus>('');
  const [edit, setEdit] = useState<Partial<Partner> | null>(null);
  const load = () => Promise.all([listPartners(), can(me, 'payouts') ? listCommissions() : Promise.resolve([])])
    .then(([p, c]) => { setRows(p); setComm(c); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const list = useMemo(() => (rows || []).filter((p) => (!st || p.status === st) && (!q || [p.name, p.firm_name, p.mobile, p.city, p.email].some((v) => v?.toLowerCase().includes(q.toLowerCase())))), [rows, q, st]);
  const stats = (p: Partner) => {
    const mine = leads.filter((l) => l.partner_id === p.id), c = comm.filter((x) => x.partner_id === p.id);
    return { leads: mine.length, open: mine.filter((l) => statusOf(l.status).open).length, disb: mine.filter((l) => l.status === 'disbursed').reduce((a, l) => a + (l.disbursed_amount || 0), 0),
      due: c.filter((x) => x.partner_status === 'pending' || x.partner_status === 'approved').reduce((a, x) => a + x.partner_amount, 0), paid: c.filter((x) => x.partner_status === 'paid').reduce((a, x) => a + x.partner_amount, 0) };
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-[24px] font-bold md:text-[28px]">Partners</h1><button className={btnPrimary} onClick={() => setEdit({ kind: 'connector', status: 'pending', payout_pct: 0.5 })}><UserPlus className="size-4" />Add partner</button></div>
      <Panel>
        <p className="text-[13.5px] text-charcoal/65">Connectors, sub-DSAs and referral partners who bring you customers. Their leads come in with source <b>Partner</b>. When a lead is disbursed, their payout is worked out from their <b>payout %</b> and shows under <b>Payouts</b>.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
          <label className="relative"><span className="sr-only">Search partners</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-charcoal/40" /><input className={`${sel} w-full !pl-9`} placeholder="Search name, firm, mobile, city" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <select className={sel} value={st} onChange={(e) => setSt(e.target.value as any)} aria-label="Status"><option value="">All statuses</option>{Object.entries(PARTNER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        </div>
      </Panel>
      {err && <p className="rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] text-[#A2381F]">{err}</p>}
      {!rows ? <div className="grid h-40 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>
        : list.length === 0 ? <Panel><p className="text-[14px] text-charcoal/60">{rows.length ? 'No partners match.' : 'No partners yet. Add your first connector or sub-DSA.'}</p></Panel>
        : <div className="grid gap-3 md:grid-cols-2">{list.map((p) => {
          const s = stats(p), login = team.find((t) => t.role === 'partner' && t.partner_id === p.id);
          return (
            <div key={p.id} className={`rounded-[20px] bg-white p-4 shadow-soft ring-1 ring-charcoal/5 ${p.status === 'suspended' ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="truncate font-semibold">{p.name}</p><p className="truncate text-[12.5px] text-charcoal/55">{[PARTNER_KINDS[p.kind], p.firm_name, p.city].filter(Boolean).join(' · ')}</p><p className="truncate text-[12.5px] text-charcoal/55">{[p.mobile && '+91 ' + p.mobile, p.email].filter(Boolean).join(' · ')}</p></div>
                <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-bold ${PARTNER_STATUS[p.status].cls}`}>{PARTNER_STATUS[p.status].label}</span>
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                {([['Leads', s.leads], ['Open', s.open], ['Disbursed', short(s.disb)], [can(me, 'payouts') ? 'Payout due' : 'Payout %', can(me, 'payouts') ? short(s.due) : p.payout_pct + '%']] as [string, any][]).map(([k, v]) => <div key={k} className="rounded-xl bg-ivory px-1 py-2"><p className="text-[14px] font-bold">{v}</p><p className="text-[11px] text-charcoal/55">{k}</p></div>)}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                <span className="text-charcoal/55">Payout {p.payout_pct}% · PAN {p.pan ? mask(p.pan) : 'missing'} · Bank {p.bank_account ? mask(p.bank_account) : 'missing'}{login ? ' · Portal login' : ''}</span>
                <button className="inline-flex items-center gap-1 text-[13px] font-semibold text-sapphire" onClick={() => setEdit(p)}><Pencil className="size-3.5" />Edit</button>
              </div>
            </div>
          );
        })}</div>}
      <PartnerModal p={edit} onClose={() => setEdit(null)} onSaved={async (msg) => { setEdit(null); await Promise.all([load(), reload()]); toast(msg); }} />
    </div>
  );
}

function PartnerModal({ p, onClose, onSaved }: { p: Partial<Partner> | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const { me, members: team } = useAdmin();
  const [f, setF] = useState<Partial<Partner>>({});
  const [portal, setPortal] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [tried, setTried] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  const login = p?.id ? team.find((t) => t.role === 'partner' && t.partner_id === p.id) : undefined;
  if (p && lastId !== (p.id ?? 'new')) { setLastId(p.id ?? 'new'); setF({ ...p }); setPortal(!!login?.active); setErr(''); setTried(false); }
  const set = (k: keyof Partner, v: any) => setF({ ...f, [k]: v });
  const up = (v: string) => v.toUpperCase().replace(/\s/g, '');
  const e = {
    name: !f.name || f.name.trim().length < 2,
    mobile: !!f.mobile && !/^[6-9][0-9]{9}$/.test(f.mobile),
    email: (!!f.email || portal) && !/^\S+@\S+\.\S+$/.test(f.email || ''),
    pan: !!f.pan && !isPAN(f.pan), gstin: !!f.gstin && !isGSTIN(f.gstin), ifsc: !!f.ifsc && !isIFSC(f.ifsc), acct: !!f.bank_account && !isAccount(f.bank_account),
    pct: !(Number(f.payout_pct) >= 0 && Number(f.payout_pct) <= 10),
    active: f.status === 'active' && (!f.pan || !f.bank_account || !f.ifsc),
  };
  const bad = Object.values(e).some(Boolean);
  const canPortal = can(me, 'team');
  const input = (id: string, label: string, k: keyof Partner, opts: { err?: boolean; msg?: string; upper?: boolean; digits?: number; ph?: string; mode?: 'numeric' | 'email' | 'decimal' } = {}) => (
    <div><label className="label" htmlFor={id}>{label}</label>
      <input id={id} className={sel} inputMode={opts.mode} placeholder={opts.ph} value={(f[k] as any) ?? ''} aria-invalid={tried && opts.err}
        onChange={(ev) => set(k, opts.upper ? up(ev.target.value) : opts.digits ? ev.target.value.replace(/\D/g, '').slice(0, opts.digits) : ev.target.value)} />
      {tried && opts.err && <p className="err">{opts.msg}</p>}</div>
  );
  return (
    <Modal open={!!p} onClose={() => { setLastId(null); onClose(); }} title={p?.id ? 'Edit partner' : 'Add partner'}>
      <form noValidate className="grid gap-3" onSubmit={async (ev) => {
        ev.preventDefault(); setTried(true); if (bad) return; setBusy(true); setErr('');
        try {
          const saved = await savePartner({ ...f, name: f.name! });
          if (canPortal && (portal || login)) {
            await saveMember({ id: login?.id, name: saved.name, email: (saved.email || login?.email)!, phone: saved.mobile, role: 'partner', active: portal && saved.status !== 'suspended', partner_id: saved.id });
          }
          setLastId(null); onSaved(p?.id ? 'Partner updated' : 'Partner added');
        } catch (x: any) { setErr(/duplicate|unique/i.test(x.message) ? 'This email is already used by a team member or another partner.' : x.message); }
        setBusy(false);
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          {input('pt-n', 'Partner name', 'name', { err: e.name, msg: 'Enter a name.' })}
          {input('pt-f', 'Firm name (optional)', 'firm_name')}
          <div><label className="label" htmlFor="pt-k">Type</label><select id="pt-k" className={sel} value={f.kind || 'connector'} onChange={(ev) => set('kind', ev.target.value as PartnerKind)}>{Object.entries(PARTNER_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          {input('pt-c', 'City', 'city')}
          {input('pt-m', 'Mobile', 'mobile', { err: e.mobile, msg: 'Enter a valid 10-digit mobile.', digits: 10, mode: 'numeric' })}
          {input('pt-e', portal ? 'Email (used to sign in)' : 'Email', 'email', { err: e.email, msg: 'Enter a valid email.', mode: 'email' })}
        </div>
        <p className="mt-1 text-[13px] font-bold text-charcoal/70">KYC and payout details</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {input('pt-pan', 'PAN', 'pan', { err: e.pan, msg: 'PAN looks like ABCDE1234F.', upper: true, ph: 'ABCDE1234F' })}
          {input('pt-gst', 'GSTIN (if registered)', 'gstin', { err: e.gstin, msg: 'GSTIN is 15 characters.', upper: true })}
          {input('pt-bn', 'Bank name', 'bank_name')}
          {input('pt-ba', 'Account number', 'bank_account', { err: e.acct, msg: 'Digits only, 6 to 20.', digits: 20, mode: 'numeric' })}
          {input('pt-if', 'IFSC', 'ifsc', { err: e.ifsc, msg: 'IFSC looks like HDFC0001234.', upper: true })}
          <div><label className="label" htmlFor="pt-pc">Payout (% of disbursed amount)</label><input id="pt-pc" className={sel} inputMode="decimal" value={f.payout_pct ?? ''} aria-invalid={tried && e.pct} onChange={(ev) => set('payout_pct', ev.target.value.replace(/[^0-9.]/g, ''))} />{tried && e.pct && <p className="err">Between 0 and 10.</p>}</div>
        </div>
        <div><label className="label" htmlFor="pt-s">Status</label><select id="pt-s" className={sel} value={f.status || 'pending'} onChange={(ev) => set('status', ev.target.value as PartnerStatus)}>{Object.entries(PARTNER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          {tried && e.active && <p className="err">To mark a partner Active, add their PAN, account number and IFSC first.</p>}</div>
        <div><label className="label" htmlFor="pt-no">Internal notes (partner can’t see these)</label><textarea id="pt-no" className="field !rounded-xl" rows={2} value={f.notes || ''} onChange={(ev) => set('notes', ev.target.value)} /></div>
        {canPortal && <div className="rounded-xl bg-white px-3 py-2.5">
          <div className="flex items-center justify-between gap-3"><span className="text-[14px] font-semibold">Partner portal login</span><Switch label="Partner portal login" on={portal} onChange={setPortal} /></div>
          <p className="mt-1 text-[12px] text-charcoal/55">Lets this partner sign in to submit leads and see their own leads and payouts. They never see other partners, your commission rates or customer data from other sources.{LIVE && portal && !login && ' After saving, create their login in Supabase → Authentication → Users with the same email, then open Edit and tap “Send password link”.'}</p>
          {LIVE && login && <PartnerPasswordLink email={login.email} />}
        </div>}
        {err && <p className="err">{err}</p>}
        <button className={btnPrimary} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : p?.id ? 'Save' : 'Add partner'}</button>
        <p className="flex items-center gap-2 text-[12px] text-charcoal/55"><ShieldCheck className="size-4 text-sapphire" />PAN and bank details are visible only to admins and managers, and every change is recorded in the audit log.</p>
      </form>
    </Modal>
  );
}

function PartnerPasswordLink({ email }: { email: string }) {
  const [sent, setSent] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
      <span className="text-[12px] text-charcoal/55">{sent ? `Password link sent to ${email}.` : `Login: ${email}`}</span>
      <button type="button" className={`${btnGhost} !min-h-9 !px-3 !text-[13px]`} disabled={busy} onClick={async () => { setBusy(true); setErr(''); try { await resetPassword(email); setSent(true); } catch (x: any) { setErr(x.message); } setBusy(false); }}><KeyRound className="size-3.5" />{sent ? 'Send again' : 'Send password link'}</button>
      {err && <p className="err w-full">{err}</p>}
    </div>
  );
}
