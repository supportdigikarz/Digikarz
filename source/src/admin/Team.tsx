import { useState } from 'react';
import { UserPlus, Pencil, KeyRound } from 'lucide-react';
import { LIVE, ROLES, STAFF_ROLES, saveMember, statusOf, resetPassword, type Member, type Role } from '../lib/store';
import { useAdmin, Panel, Modal, Switch, btnPrimary, sel, short } from './ui';

const roleCls: Record<Role, string> = { admin: 'bg-navy text-ivory', manager: 'bg-ice text-navy', agent: 'bg-sand text-gold-dark', partner: 'bg-gold text-navy' };

export default function Team() {
  const { me, team, leads, reload, toast } = useAdmin();
  const [edit, setEdit] = useState<Partial<Member> | null>(null);
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-3"><h1 className="text-[24px] font-bold md:text-[28px]">Team</h1><button className={btnPrimary} onClick={() => setEdit({ role: 'agent', active: true })}><UserPlus className="size-4" />Add member</button></div>
      <Panel>
        <p className="text-[13.5px] text-charcoal/65"><b>Admin:</b> everything. <b>Manager:</b> all leads, assigning, products. <b>Agent:</b> only leads assigned to them. Switch a member off when they leave, so they can no longer sign in. Their leads stay.</p>
        {LIVE && <p className="mt-2 rounded-xl bg-ice px-3 py-2 text-[13px] text-navy">After adding someone here, create their login in Supabase → Authentication → Users → <b>Add user</b>, using the same email. Then open <b>Edit</b> on their card and tap <b>Send password link</b>: they get an email to choose their own password, and you never need to know it.</p>}
      </Panel>
      <div className="grid gap-3 md:grid-cols-2">
        {team.filter((t) => t.role !== 'partner').map((t) => {
          const mine = leads.filter((l) => l.assigned_to === t.id); const d = mine.filter((l) => l.status === 'disbursed');
          return (
            <div key={t.id} className={`rounded-[20px] bg-white p-4 shadow-soft ring-1 ring-charcoal/5 ${t.active ? '' : 'opacity-55'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3"><span className="grid size-11 flex-none place-items-center rounded-full bg-navy text-[15px] font-bold text-gold">{t.name.split(' ').filter((w) => /^[A-Za-z]/.test(w)).map((x) => x[0]).slice(0, 2).join('').toUpperCase()}</span>
                  <div className="min-w-0"><p className="truncate font-semibold">{t.name}{t.id === me.id && <span className="text-charcoal/45"> (you)</span>}</p><p className="truncate text-[12.5px] text-charcoal/55">{t.email}{t.phone ? ' · ' + t.phone : ''}</p></div></div>
                <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${roleCls[t.role]}`}>{ROLES[t.role]}</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[['Assigned', mine.length], ['Open', mine.filter((l) => statusOf(l.status).open).length], ['Disbursed', `${d.length} · ${short(d.reduce((a, l) => a + (l.disbursed_amount || 0), 0))}`]].map(([k, v]) => <div key={k as string} className="rounded-xl bg-ivory px-2 py-2"><p className="text-[15px] font-bold">{v}</p><p className="text-[11.5px] text-charcoal/55">{k}</p></div>)}
              </div>
              <div className="mt-3 flex items-center justify-between"><span className="text-[12.5px] font-semibold text-charcoal/55">{t.active ? 'Active' : 'Switched off'}</span><button className="inline-flex items-center gap-1 text-[13px] font-semibold text-sapphire" onClick={() => setEdit(t)}><Pencil className="size-3.5" />Edit</button></div>
            </div>
          );
        })}
      </div>
      <MemberModal m={edit} onClose={() => setEdit(null)} onSaved={async (msg) => { setEdit(null); await reload(); toast(msg); }} />
    </div>
  );
}

function MemberModal({ m, onClose, onSaved }: { m: Partial<Member> | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const { me } = useAdmin();
  const [f, setF] = useState<Partial<Member>>({});
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [tried, setTried] = useState(false);
  const [lastId, setLastId] = useState<string | undefined | null>(null);
  if (m && lastId !== (m.id ?? 'new')) { setLastId(m.id ?? 'new'); setF({ ...m }); setErr(''); setTried(false); }
  const self = m?.id === me.id;
  const eN = !f.name || f.name.trim().length < 2, eE = !/^\S+@\S+\.\S+$/.test(f.email || '');
  return (
    <Modal open={!!m} onClose={() => { setLastId(null); onClose(); }} title={m?.id ? 'Edit member' : 'Add team member'}>
      <form noValidate className="grid gap-3" onSubmit={async (e) => {
        e.preventDefault(); setTried(true); if (eN || eE) return; setBusy(true); setErr('');
        try { await saveMember({ ...f, name: f.name!, email: f.email!, role: (f.role || 'agent') as Role }); setLastId(null); onSaved(m?.id ? 'Member updated' : 'Member added'); }
        catch (x: any) { setErr(/duplicate|unique/i.test(x.message) ? 'Someone with this email is already in the team.' : x.message); }
        setBusy(false);
      }}>
        <div><label className="label" htmlFor="tm-n">Full name</label><input id="tm-n" className={sel} value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={tried && eN} />{tried && eN && <p className="err">Enter a name.</p>}</div>
        <div><label className="label" htmlFor="tm-e">Work email (used to sign in)</label><input id="tm-e" type="email" className={sel} value={f.email || ''} onChange={(e) => setF({ ...f, email: e.target.value })} aria-invalid={tried && eE} />{tried && eE && <p className="err">Enter a valid email.</p>}</div>
        <div><label className="label" htmlFor="tm-p">Phone (optional)</label><input id="tm-p" className={sel} inputMode="numeric" value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} /></div>
        <div><label className="label" htmlFor="tm-r">Role</label><select id="tm-r" className={sel} value={f.role || 'agent'} disabled={self} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{STAFF_ROLES.map((k) => <option key={k} value={k}>{ROLES[k]}</option>)}</select>{self && <p className="mt-1 text-[12px] text-charcoal/55">You can’t change your own role.</p>}</div>
        {m?.id && <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2.5"><span className="text-[14px] font-semibold">Can sign in (active)</span><Switch label="Active" on={f.active !== false} disabled={self} onChange={(v) => setF({ ...f, active: v })} /></div>}
        {m?.id && LIVE && <PasswordLink email={m.email || ''} />}
        {err && <p className="err">{err}</p>}
        <button className={btnPrimary} disabled={busy}>{m?.id ? 'Save' : 'Add member'}</button>
      </form>
    </Modal>
  );
}

/** Admin sends a member an email link to set (or reset) their own password. Admins never see or type anyone else's password. */
function PasswordLink({ email }: { email: string }) {
  const [state, setState] = useState<'' | 'busy' | 'sent'>(''); const [err, setErr] = useState('');
  return (
    <div className="rounded-xl bg-white px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[14px] font-semibold">Password</span>
        <button type="button" disabled={state === 'busy'} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-sapphire disabled:opacity-60" onClick={async () => {
          setState('busy'); setErr('');
          try { await resetPassword(email); setState('sent'); } catch (x: any) { setErr(x.message); setState(''); }
        }}><KeyRound className="size-3.5" />{state === 'sent' ? 'Send again' : 'Send password link'}</button>
      </div>
      <p className="mt-1 text-[12px] text-charcoal/55">{state === 'sent' ? `Sent to ${email}. The link works once and expires after a while.` : 'Emails them a link to choose a new password. Use it for new members, or when someone forgets theirs.'}</p>
      {err && <p className="err mt-1">{/rate limit/i.test(err) ? 'Too many emails sent. Wait a minute and try again.' : err}</p>}
    </div>
  );
}
