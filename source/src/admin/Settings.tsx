import { Database, Download, RotateCcw, LogOut, Globe, Search } from 'lucide-react';
import { LIVE, ROLES, STATUSES, can, resetDemo, toCSV, download } from '../lib/store';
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
        <Panel title="Database">
          <div className="flex items-start gap-3"><Database className={`mt-0.5 size-5 flex-none ${LIVE ? 'text-[#2F7D6B]' : 'text-gold-dark'}`} />
            <p className="text-[14px] leading-relaxed text-charcoal/75">{LIVE ? <><b>Live.</b> Connected to Supabase. Leads from the website are saved securely, and each team member sees only what their role allows.</> : <><b>Demo mode.</b> No database is connected, so sample leads live only in this browser. Follow SETUP.md (in the project zip) to connect Supabase. After that, real leads from your website appear here.</>}</p></div>
        </Panel>
      </div>
      <Panel title="Data">
        <div className="flex flex-wrap gap-2">
          {can(me, 'export') && <button className={btnPrimary} onClick={() => { download(`digikarz-all-leads-${today()}.csv`, toCSV(leads, team)); toast(`Exported ${leads.length} leads`); }}><Download className="size-4" />Export all leads (Excel / CSV)</button>}
          {!LIVE && <button className={btnGhost} onClick={async () => { if (!window.confirm('Reset the demo? All demo changes in this browser will be replaced with fresh sample data.')) return; resetDemo(); window.location.hash = 'admin'; window.location.reload(); }}><RotateCcw className="size-4" />Reset demo data</button>}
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
        <div className="flex flex-wrap gap-2"><a href="#home" className={btnGhost}><Globe className="size-4" />Open website</a><a href="#track" className={btnGhost}><Search className="size-4" />Customer tracking page</a></div>
        <p className="mt-3 text-[12.5px] text-charcoal/55">Customers track their application with the reference number (starts with DK) and their mobile number.</p>
      </Panel>
    </div>
  );
}
