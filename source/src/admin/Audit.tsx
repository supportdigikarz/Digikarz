import { useEffect, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { Link } from '../lib/router';
import { listAudit, type AuditEntry } from '../lib/dsa';
import { Panel, sel, dateTime } from './ui';

const TABLES: Record<string, string> = { leads: 'Leads', team: 'Team', partners: 'Partners', commissions: 'Commissions', lenders: 'Lenders', payout_rules: 'Payout grid', product_settings: 'Products' };
const ACTION: Record<AuditEntry['action'], { label: string; cls: string }> = {
  insert: { label: 'Added', cls: 'bg-[#E3F1EC] text-[#2F7D6B]' },
  update: { label: 'Changed', cls: 'bg-ice text-navy' },
  delete: { label: 'Deleted', cls: 'bg-[#FBE6E3] text-[#A2381F]' },
};
/** Fields shown masked in the log, so the log itself doesn't spread personal data. */
const SENSITIVE = new Set(['pan', 'bank_account', 'mobile', 'gstin']);
const show = (k: string, v: unknown) => {
  if (v == null || v === '') return '—';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (SENSITIVE.has(k)) return '•••' + s.slice(-4);
  return s.length > 80 ? s.slice(0, 80) + '…' : s;
};
const NAME_KEYS = ['name', 'ref', 'email', 'lender', 'product'];

export default function Audit() {
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [t, setT] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { setRows(null); listAudit({ table: t || undefined, limit: 300 }).then((r) => { setRows(r); setErr(''); }).catch((e) => setErr(e.message)); }, [t]);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-[24px] font-bold md:text-[28px]">Audit log</h1>
        <select className={sel} value={t} onChange={(e) => setT(e.target.value)} aria-label="Area"><option value="">Everything</option>{Object.entries(TABLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <Panel><p className="flex items-start gap-2 text-[13.5px] text-charcoal/65"><ShieldCheck className="mt-0.5 size-4 flex-none text-sapphire" />Every change to leads, team, partners, payouts, lenders and products is recorded automatically by the database: who did it, when, and what changed. Nobody can edit or delete these records from the admin panel. Showing the latest 300.</p></Panel>
      {err && <p className="rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] text-[#A2381F]">{err}</p>}
      {!rows ? <div className="grid h-40 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>
        : rows.length === 0 ? <Panel><p className="text-[14px] text-charcoal/60">Nothing recorded yet.</p></Panel>
        : <div className="grid gap-2">{rows.map((r) => {
          const c = r.changes || {};
          const title = r.action === 'update' ? null : NAME_KEYS.map((k) => c[k]).find((v) => v && typeof v === 'string');
          const fields = r.action === 'update' ? Object.entries(c) : [];
          return (
            <div key={r.id} className="rounded-2xl bg-white px-4 py-3 shadow-soft ring-1 ring-charcoal/5">
              <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
                <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${ACTION[r.action].cls}`}>{ACTION[r.action].label}</span>
                <b>{TABLES[r.table_name] || r.table_name}</b>
                {title && <span className="text-charcoal/70">{show('name', title)}</span>}
                {r.table_name === 'leads' && r.row_id && r.action !== 'delete' && <Link to={`admin/lead/${r.row_id}`} className="text-[12.5px] font-semibold text-sapphire hover:underline">Open lead</Link>}
                <span className="ml-auto text-[12px] text-charcoal/55">{r.actor} · {dateTime(r.at)}</span>
              </div>
              {fields.length > 0 && <ul className="mt-2 grid gap-1 text-[12.5px]">{fields.map(([k, v]: [string, any]) => (
                <li key={k} className="[overflow-wrap:anywhere]"><span className="font-semibold text-charcoal/70">{k.replace(/_/g, ' ')}:</span> <span className="text-charcoal/50 line-through">{show(k, v?.old)}</span> → <span>{show(k, v?.new)}</span></li>
              ))}</ul>}
            </div>
          );
        })}</div>}
    </div>
  );
}
