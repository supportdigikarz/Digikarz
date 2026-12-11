import { useCallback, useEffect, useState } from 'react';
import { LayoutDashboard, ListChecks, Package, Users, Settings as Cog, LogOut, Globe, RefreshCw, Loader2, KeyRound, Handshake, IndianRupee, ScrollText, BarChart3, CalendarCheck, MessagesSquare, ShieldCheck } from 'lucide-react';
import { getSession, listLeads, listMembers, signOut, can, LIVE, ROLES, RECOVERY, type Lead, type Member } from '../lib/store';
import { Link, hrefFor, PATH_MODE } from '../lib/router';
import { LogoMark } from '../components/Nav';
import { Ctx, zoomed } from './ui';
import { NewPasswordForm } from './Settings';
import Login from './Login';
import Dashboard from './Dashboard';
import Leads from './Leads';
import LeadDetail from './LeadDetail';
import Products from './Products';
import Team from './Team';
import Settings from './Settings';
import Partners from './Partners';
import Payouts from './Payouts';
import Audit from './Audit';
import Reports from './Reports';
import TasksPage from './Tasks';
import Messages, { NotificationBell } from './Alerts';
import Compliance from './Compliance';
import { listTasks, getSla, remind, whenOf, type Task } from '../lib/tasks';
import PartnerApp from './PartnerApp';
import { seedDsa } from '../lib/dsa';

/** A reset / invite link that failed (e.g. expired) lands with #error_code=…&error_description=… */
const linkError = () => {
  const p = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  if (!p.get('error_code')) return '';
  return p.get('error_code') === 'otp_expired' ? 'That email link has expired or was already used. Type your email and tap “Forgot password?” to get a new one.' : (p.get('error_description') || 'That email link did not work.').replace(/\+/g, ' ');
};
const cleanUrl = () => window.history.replaceState(null, '', PATH_MODE ? '/admin' : window.location.pathname + window.location.search + '#admin');

export default function AdminApp({ route }: { route: string }) {
  const [me, setMe] = useState<Member | null | undefined>(undefined);
  const [notice] = useState(linkError);
  const [recovering, setRecovering] = useState(RECOVERY);
  useEffect(() => {
    document.title = 'Admin · DigiKarz';
    getSession().then(setMe).catch(() => setMe(null)).finally(() => { if (/(^#|&)(access_token|error_code)=/.test(window.location.hash)) cleanUrl(); });
  }, []);
  if (me === undefined) return <div style={zoomed} className="admin-theme grid min-h-[var(--admin-vh)] place-items-center bg-ivory"><Loader2 className="size-6 animate-spin text-navy" /></div>;
  if (!me) return <Login onIn={setMe} notice={notice} />;
  if (recovering) return <SetPassword me={me} onDone={() => setRecovering(false)} />;
  const out = async () => { await signOut(); setMe(null); };
  if (me.role === 'partner') return <PartnerApp user={me} route={route} onOut={out} />;
  return <Shell me={me} route={route} onOut={out} />;
}

function Shell({ me, route, onOut }: { me: Member; route: string; onOut: () => void }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [team, setTeam] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sla, setSlaLocal] = useState(60);
  const reloadTasks = useCallback(async () => { try { const t = await listTasks(); setTasks(t); remind(t, me.id); } catch { /* tasks table missing: ignore */ } }, [me]);
  useEffect(() => { getSla().then(setSlaLocal).catch(() => {}); }, []);
  useEffect(() => { reloadTasks(); const t = setInterval(reloadTasks, 60000); return () => clearInterval(t); }, [reloadTasks]);
  const reload = useCallback(async () => {
    setLoading(true);
    try { seedDsa(); const [l, t] = await Promise.all([listLeads(me), listMembers()]); setLeads(l); setTeam(t); setErr(''); }
    catch (e: any) { setErr(e.message || 'Could not load data.'); }
    setLoading(false);
  }, [me]);
  useEffect(() => { reload(); const t = setInterval(reload, 60000); return () => clearInterval(t); }, [reload]);
  const toast = (m: string) => { setMsg(m); setTimeout(() => setMsg((x) => (x === m ? '' : x)), 2600); };

  const [path, qs = ''] = route.split('?'); const parts = path.split('/'); const page = parts[1] || 'dashboard';
  const nav = [
    { to: 'admin', id: 'dashboard', label: 'Dashboard', I: LayoutDashboard, show: true },
    { to: 'admin/leads', id: 'leads', label: 'Leads', I: ListChecks, show: true },
    { to: 'admin/tasks', id: 'tasks', label: 'Tasks', I: CalendarCheck, show: true },
    { to: 'admin/messages', id: 'messages', label: 'Messages', I: MessagesSquare, show: true },
    { to: 'admin/reports', id: 'reports', label: 'Reports', I: BarChart3, show: can(me, 'payouts') },
    { to: 'admin/partners', id: 'partners', label: 'Partners', I: Handshake, show: can(me, 'partners') },
    { to: 'admin/payouts', id: 'payouts', label: 'Payouts', I: IndianRupee, show: can(me, 'payouts') },
    { to: 'admin/products', id: 'products', label: 'Products', I: Package, show: can(me, 'products') },
    { to: 'admin/team', id: 'team', label: 'Team', I: Users, show: can(me, 'team') },
    { to: 'admin/compliance', id: 'compliance', label: 'Compliance', I: ShieldCheck, show: can(me, 'payouts') },
    { to: 'admin/audit', id: 'audit', label: 'Audit log', I: ScrollText, show: can(me, 'audit') },
    { to: 'admin/settings', id: 'settings', label: 'Settings', I: Cog, show: true },
  ].filter((n) => n.show);
  const active = (id: string) => page === id || (id === 'leads' && page === 'lead');
  const newCount = leads.filter((l) => l.status === 'new').length;
  const overdueTasks = tasks.filter((t) => t.assigned_to === me.id && whenOf(t) === 'overdue').length;

  let body;
  if (page === 'leads') body = <Leads key={qs} query={new URLSearchParams(qs)} />;
  else if (page === 'lead') body = <LeadDetail id={parts[2]} />;
  else if (page === 'products' && can(me, 'products')) body = <Products />;
  else if (page === 'team' && can(me, 'team')) body = <Team />;
  else if (page === 'settings') body = <Settings onOut={onOut} />;
  else if (page === 'partners' && can(me, 'partners')) body = <Partners />;
  else if (page === 'payouts' && can(me, 'payouts')) body = <Payouts tab={parts[2]} />;
  else if (page === 'audit' && can(me, 'audit')) body = <Audit />;
  else if (page === 'reports' && can(me, 'payouts')) body = <Reports />;
  else if (page === 'tasks') body = <TasksPage view={parts[2]} />;
  else if (page === 'messages') body = <Messages />;
  else if (page === 'compliance' && can(me, 'payouts')) body = <Compliance tab={parts[2]} />;
  else body = <Dashboard />;

  return (
    <Ctx.Provider value={{ me, leads, team: team.filter((t) => t.role !== 'partner'), members: team, loading, reload, toast, tasks, reloadTasks, sla, setSlaLocal }}>
      <div style={zoomed} className="admin-theme min-h-[var(--admin-vh)] bg-[#EEF4FA] font-sans text-charcoal lg:pl-[248px]">
        {/* desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 hidden w-[248px] flex-col border-r border-[#D6E4F2] bg-white p-4 text-charcoal lg:flex">
          <div className="flex items-center gap-2.5 px-2 py-2"><LogoMark size={36} /><div><p className="text-[18px] font-bold leading-none">Digi<span className="text-navy">Karz</span></p><p className="mt-1 text-[11.5px] text-charcoal/55">Admin panel</p></div><div className="ml-auto"><NotificationBell dark /></div></div>
          <nav className="mt-6 grid gap-1" aria-label="Admin">
            {nav.map(({ to, id, label, I }) => (
              <Link key={id} to={to} className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-[14.5px] font-semibold transition-colors ${active(id) ? 'bg-navy text-white shadow-soft' : 'text-charcoal/70 hover:bg-ice hover:text-navy'}`}>
                <I className="size-[18px]" />{label}{id === 'leads' && newCount > 0 && <span className="ml-auto rounded-full bg-[#FFE7A3] px-2 text-[12px] font-bold text-[#7A5200]">{newCount}</span>}{id === 'tasks' && overdueTasks > 0 && <span className="ml-auto rounded-full bg-[#C0392B] px-2 text-[12px] font-bold text-white" title="Overdue tasks">{overdueTasks}</span>}
              </Link>
            ))}
          </nav>
          <div className="mt-auto grid gap-2">
            <a href={hrefFor('home')} className="flex min-h-10 items-center gap-2 rounded-xl px-3 text-[13.5px] text-charcoal/65 hover:text-navy"><Globe className="size-4" />View website</a>
            <div className="rounded-2xl bg-ice p-3">
              <p className="truncate text-[14px] font-semibold">{me.name}</p><p className="text-[12px] text-charcoal/55">{ROLES[me.role]} · {LIVE ? 'Live' : 'Demo mode'}</p>
              <button onClick={onOut} className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-navy hover:underline"><LogOut className="size-3.5" />Sign out</button>
            </div>
          </div>
        </aside>

        {/* mobile top bar */}
        <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-charcoal/5 bg-ivory/90 px-4 py-2.5 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2"><LogoMark size={32} /><p className="text-[16px] font-bold">Digi<span className="text-gold-dark">Karz</span> <span className="text-[12px] font-semibold text-charcoal/50">Admin</span></p></div>
          <div className="flex items-center gap-1">
            {!LIVE && <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-bold text-gold-dark">DEMO</span>}
            <NotificationBell /><button onClick={reload} className="grid size-10 place-items-center rounded-full hover:bg-white" aria-label="Refresh">{loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}</button>
          </div>
        </header>

        <main className="w-full px-3.5 pb-28 pt-4 md:px-6 lg:px-8 lg:pb-12 lg:pt-7">
          {!LIVE && <p className="mb-4 hidden rounded-2xl bg-sand px-4 py-2.5 text-[13px] text-[#9B0F1E] ring-1 ring-gold/30 lg:block"><b>Demo mode.</b> Sample data saved only in this browser. Connect Supabase (see SETUP.md) to manage real leads.</p>}
          {err && <p className="mb-4 rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] text-[#A2381F]">{err}</p>}
          {body}
        </main>

        {/* mobile bottom nav */}
        <nav className="fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-charcoal/10 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur [scrollbar-width:none] lg:hidden" aria-label="Admin">
          {nav.map(({ to, id, label, I }) => (
            <Link key={id} to={to} className={`relative flex min-h-[58px] min-w-[76px] flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap text-[11px] font-semibold ${active(id) ? 'text-navy' : 'text-charcoal/50'}`}>
              <I className="size-5" />{label}
              {id === 'leads' && newCount > 0 && <span className="absolute right-[22%] top-1.5 min-w-4 rounded-full bg-[#C0392B] px-1 text-center text-[10px] font-bold text-white">{newCount}</span>}{id === 'tasks' && overdueTasks > 0 && <span className="absolute right-[22%] top-1.5 min-w-4 rounded-full bg-[#C0392B] px-1 text-center text-[10px] font-bold text-white">{overdueTasks}</span>}
              {active(id) && <span className="absolute top-0 h-0.5 w-8 rounded bg-gold" />}
            </Link>
          ))}
        </nav>

        {msg && <div role="status" className="fixed inset-x-0 bottom-20 z-[95] mx-auto w-fit max-w-[90vw] rounded-full bg-charcoal px-5 py-2.5 text-[14px] font-semibold text-white shadow-lift lg:bottom-8">{msg}</div>}
      </div>
    </Ctx.Provider>
  );
}

/** Shown after opening a password-reset or invite email: the person must choose a new password before continuing. */
function SetPassword({ me, onDone }: { me: Member; onDone: () => void }) {
  return (
    <div style={zoomed} className="admin-theme grid min-h-[var(--admin-vh)] place-items-center bg-ivory px-4 py-10">
      <div className="w-full max-w-md rounded-[30px] bg-white p-7 shadow-lift md:p-9">
        <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-navy text-gold"><KeyRound className="size-5" /></span><div><h1 className="text-[22px] font-bold leading-tight">Set a new password</h1><p className="text-[13px] text-charcoal/55">{me.email}</p></div></div>
        <div className="mt-6"><NewPasswordForm submitLabel="Save and continue" onSaved={onDone} /></div>
      </div>
    </div>
  );
}
