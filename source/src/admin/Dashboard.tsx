import { useMemo } from 'react';
import { CalendarClock, Inbox, TrendingUp, IndianRupee, UserX, ArrowRight, AlarmClock, CalendarCheck } from 'lucide-react';
import { Link } from '../lib/router';
import { PRODUCTS, PRODUCT_TONE, STATUSES, statusOf, can, type Product } from '../lib/store';
import { slaLate, whenOf } from '../lib/tasks';
import { useAdmin, Panel, StatusBadge, ProductTag, short, ago, isDue, today } from './ui';

export default function Dashboard() {
  const { me, leads, team, sla, tasks } = useAdmin();
  const late = leads.filter((l) => slaLate(l, sla) && (can(me, 'all_leads') || l.assigned_to === me.id));
  const myDue = tasks.filter((t) => t.assigned_to === me.id && (whenOf(t) === 'overdue' || whenOf(t) === 'today'));
  const s = useMemo(() => {
    const t = today(); const month = t.slice(0, 7);
    const local = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString(); };
    const todayN = leads.filter((l) => local(l.created_at).startsWith(t)).length;
    const monthLeads = leads.filter((l) => local(l.created_at).startsWith(month));
    const open = leads.filter((l) => statusOf(l.status).open).length;
    const disb = leads.filter((l) => l.status === 'disbursed');
    const disbMonth = disb.filter((l) => local(l.updated_at).startsWith(month));
    const conv = leads.length ? Math.round((disb.length / leads.length) * 1000) / 10 : 0;
    const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() - (13 - i) * 864e5); const k = local(d.toISOString()).slice(0, 10); return { k, label: d.toLocaleDateString('en-IN', { day: 'numeric' }), wd: d.toLocaleDateString('en-IN', { weekday: 'narrow' }), n: leads.filter((l) => local(l.created_at).startsWith(k)).length }; });
    const byProduct = (Object.keys(PRODUCTS) as Product[]).map((p) => ({ p, n: leads.filter((l) => l.product === p).length })).filter((x) => x.n);
    const byStatus = STATUSES.map((x) => ({ ...x, n: leads.filter((l) => l.status === x.id).length }));
    const due = leads.filter(isDue).sort((a, b) => (a.follow_up! < b.follow_up! ? -1 : 1));
    const unassigned = leads.filter((l) => !l.assigned_to && statusOf(l.status).open).length;
    return { todayN, monthN: monthLeads.length, open, disbN: disbMonth.length, disbAmt: disbMonth.reduce((a, l) => a + (l.disbursed_amount || 0), 0), conv, days, byProduct, byStatus, due, unassigned };
  }, [leads]);
  const maxDay = Math.max(1, ...s.days.map((d) => d.n));
  const maxP = Math.max(1, ...s.byProduct.map((d) => d.n));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><p className="text-[13px] font-semibold text-gold-dark">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1 className="text-[24px] font-bold md:text-[28px]">Hello, {me.name.split(' ')[0]}</h1></div>
        {me.role === 'agent' && <p className="text-[13px] text-charcoal/55">Showing leads assigned to you</p>}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[[Inbox, 'New today', s.todayN, `${s.monthN} this month`], [TrendingUp, 'Open leads', s.open, 'Still being worked on'], [IndianRupee, 'Disbursed this month', s.disbN, short(s.disbAmt) + ' total'], [CalendarClock, 'Follow-ups due', s.due.length, 'Today or overdue']].map(([I, t, v, sub]: any) => (
          <div key={t} className="rounded-[20px] bg-white p-4 shadow-soft ring-1 ring-charcoal/5">
            <I className="size-5 text-gold-dark" /><p className="mt-3 text-[28px] font-bold leading-none text-navy">{v}</p>
            <p className="mt-1.5 text-[13.5px] font-semibold">{t}</p><p className="text-[12px] text-charcoal/55">{sub}</p>
          </div>
        ))}
      </div>

      {late.length > 0 && (
        <Link to="admin/leads?status=new" className="flex items-center gap-3 rounded-2xl bg-[#FBE6E3] px-4 py-3 text-[14px] font-semibold text-[#A2381F] ring-1 ring-[#F2B8AE]">
          <AlarmClock className="size-5" />{late.length} new {late.length === 1 ? 'lead is' : 'leads are'} waiting longer than {sla} minutes for a first call<ArrowRight className="ml-auto size-4" />
        </Link>
      )}
      {myDue.length > 0 && (
        <Link to="admin/tasks" className="flex items-center gap-3 rounded-2xl bg-ice px-4 py-3 text-[14px] font-semibold text-navy ring-1 ring-sapphire/20">
          <CalendarCheck className="size-5" />You have {myDue.length} task{myDue.length === 1 ? '' : 's'} due today or overdue<ArrowRight className="ml-auto size-4" />
        </Link>
      )}
      {can(me, 'assign') && s.unassigned > 0 && (
        <Link to="admin/leads?assigned=none" className="flex items-center gap-3 rounded-2xl bg-[#FFF1DC] px-4 py-3 text-[14px] font-semibold text-[#8A4E12] ring-1 ring-[#F0C987]">
          <UserX className="size-5" />{s.unassigned} open {s.unassigned === 1 ? 'lead has' : 'leads have'} no one assigned<ArrowRight className="ml-auto size-4" />
        </Link>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Leads in the last 14 days">
          <div className="flex h-56 items-end gap-1.5">
            {s.days.map((d) => (
              <div key={d.k} className="flex flex-1 flex-col items-center gap-1" title={`${d.k}: ${d.n}`}>
                <span className="text-[10.5px] font-semibold text-charcoal/60">{d.n || ''}</span>
                <div className="w-full rounded-t-md bg-sapphire/85" style={{ height: `${(d.n / maxDay) * 170 + 2}px` }} />
                <span className="text-[10px] text-charcoal/50">{d.label}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="By product">
          <div className="grid gap-3">
            {s.byProduct.map(({ p, n }) => (
              <div key={p}><div className="flex justify-between text-[13.5px]"><ProductTag p={p} /><b>{n}</b></div>
                <div className="mt-1 h-2 rounded-full bg-charcoal/5"><div className="h-full rounded-full" style={{ width: `${(n / maxP) * 100}%`, background: PRODUCT_TONE[p] }} /></div></div>
            ))}
            {!s.byProduct.length && <p className="text-[14px] text-charcoal/55">No leads yet.</p>}
          </div>
          <p className="mt-4 border-t border-charcoal/10 pt-3 text-[13px] text-charcoal/60">Conversion to disbursed / card issued: <b className="text-navy">{s.conv}%</b></p>
        </Panel>
      </div>

      <Panel title="Pipeline">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {s.byStatus.map((x) => (
            <Link key={x.id} to={`admin/leads?status=${x.id}`} className="rounded-2xl bg-ivory p-3 ring-1 ring-charcoal/5 hover:ring-navy/30">
              <p className="text-[22px] font-bold leading-none">{x.n}</p><span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-bold ${x.cls}`}>{x.label}</span>
            </Link>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Follow-ups due" action={<Link to="admin/leads?due=1" className="text-[13px] font-semibold text-sapphire">See all</Link>}>
          {s.due.length ? <ul className="divide-y divide-charcoal/5">{s.due.slice(0, 6).map((l) => (
            <li key={l.id}><Link to={`admin/lead/${l.id}`} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="block truncate font-semibold">{l.name}</span><ProductTag p={l.product} /></span>
              <span className={`whitespace-nowrap text-[12.5px] font-bold ${l.follow_up! < today() ? 'text-[#A2381F]' : 'text-gold-dark'}`}>{l.follow_up! < today() ? 'Overdue' : 'Today'}</span>
            </Link></li>))}</ul> : <p className="text-[14px] text-charcoal/55">Nothing due. Set follow-up dates on leads to see them here.</p>}
        </Panel>
        <Panel title="Latest leads" action={<Link to="admin/leads" className="text-[13px] font-semibold text-sapphire">All leads</Link>}>
          <ul className="divide-y divide-charcoal/5">{leads.slice(0, 6).map((l) => (
            <li key={l.id}><Link to={`admin/lead/${l.id}`} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="block truncate font-semibold">{l.name}</span><span className="text-[12px] text-charcoal/55">{ago(l.created_at)} · {PRODUCTS[l.product]}</span></span>
              <StatusBadge s={l.status} p={l.product} />
            </Link></li>))}</ul>
          {!leads.length && <p className="text-[14px] text-charcoal/55">No leads yet.</p>}
        </Panel>
      </div>

      {can(me, 'all_leads') && (
        <Panel title="Team performance">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-[14px]">
              <thead className="text-[12px] text-charcoal/55"><tr><th className="py-2 font-semibold">Member</th><th className="font-semibold">Assigned</th><th className="font-semibold">Open</th><th className="font-semibold">Disbursed</th><th className="font-semibold">Amount</th></tr></thead>
              <tbody>{team.filter((t) => t.active).map((t) => { const mine = leads.filter((l) => l.assigned_to === t.id); const d = mine.filter((l) => l.status === 'disbursed'); return (
                <tr key={t.id} className="border-t border-charcoal/5"><td className="py-2.5 font-semibold">{t.name}</td><td>{mine.length}</td><td>{mine.filter((l) => statusOf(l.status).open).length}</td><td>{d.length}</td><td>{short(d.reduce((a, l) => a + (l.disbursed_amount || 0), 0))}</td></tr>); })}</tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
