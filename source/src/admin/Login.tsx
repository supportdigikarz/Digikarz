import { hrefFor } from '../lib/router';
import { useState } from 'react';
import { Loader2, ShieldCheck, UserCog, Users, Headset, Handshake } from 'lucide-react';
import { signInDemoPartner } from '../lib/dsa';
import { LIVE, signIn, signInDemo, resetPassword, type Member, type Role } from '../lib/store';
import { LogoMark } from '../components/Nav';
import { zoomed } from './ui';

export default function Login({ onIn, notice = '' }: { onIn: (m: Member) => void; notice?: string }) {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(notice); const [info, setInfo] = useState('');
  return (
    <div style={zoomed} className="admin-theme grid min-h-[var(--admin-vh)] place-items-center bg-[radial-gradient(60%_50%_at_20%_10%,#E6F0F9,transparent_70%),radial-gradient(50%_50%_at_90%_90%,#F2F6FB,transparent_70%)] bg-ivory px-4 py-10">
      <div className="w-full max-w-md rounded-[30px] bg-white p-7 shadow-lift md:p-9">
        <div className="flex items-center gap-3"><LogoMark size={44} /><div><p className="text-[22px] font-bold leading-none">Digi<span className="text-gold-dark">Karz</span></p><p className="mt-1 text-[13px] text-charcoal/55">Admin panel</p></div></div>
        {LIVE ? (
          <form className="mt-8 grid gap-4" noValidate onSubmit={async (e) => {
            e.preventDefault(); setErr(''); setInfo('');
            if (!/^\S+@\S+\.\S+$/.test(email) || !pw) { setErr('Enter your email and password.'); return; }
            setBusy(true); try { onIn(await signIn(email, pw)); } catch (x: any) { setErr(x.message); } setBusy(false);
          }}>
            <h1 className="text-[24px] font-bold">Team & partner sign in</h1>
            <div><label className="label" htmlFor="ad-e">Work email</label><input id="ad-e" type="email" className="field" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div><label className="label" htmlFor="ad-p">Password</label><input id="ad-p" type="password" className="field" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
            {err && <p className="err" role="alert">{err}</p>}
            {info && <p className="rounded-xl bg-ice px-3 py-2 text-[13.5px] text-navy">{info}</p>}
            <button className="inline-flex min-h-12 items-center justify-center rounded-full bg-navy text-[15px] font-semibold text-ivory disabled:opacity-60" disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : 'Sign in'}</button>
            <button type="button" className="text-[13.5px] font-semibold text-sapphire hover:underline" onClick={async () => {
              if (!/^\S+@\S+\.\S+$/.test(email)) { setErr('Type your email first, then tap “Forgot password”.'); return; }
              try { await resetPassword(email); setInfo('If this email is in the team, a reset link has been sent.'); setErr(''); } catch (x: any) { setErr(x.message); }
            }}>Forgot password?</button>
            <p className="flex items-center gap-2 text-[12.5px] text-charcoal/55"><ShieldCheck className="size-4 text-sapphire" />Only DigiKarz team members and approved partners can sign in.</p>
          </form>
        ) : (
          <div className="mt-8">
            <h1 className="text-[24px] font-bold">Try the admin panel</h1>
            <p className="mt-2 text-[14.5px] leading-relaxed text-charcoal/65">Demo mode: no database is connected yet, so this uses sample leads saved only in your browser. Pick a role to see what each person can do.</p>
            <div className="mt-6 grid gap-3">
              {([['admin', 'Admin', 'Everything: leads, products, team and settings', UserCog], ['manager', 'Manager', 'All leads, assigning and products. No team changes.', Users], ['agent', 'Agent', 'Only leads assigned to them', Headset]] as [Role, string, string, any][]).map(([r, t, d, I]) => (
                <button key={r} onClick={() => onIn(signInDemo(r))} className="flex min-h-16 items-center gap-3.5 rounded-2xl bg-ivory p-4 text-left ring-1 ring-charcoal/5 transition hover:ring-navy/30">
                  <span className="grid size-11 flex-none place-items-center rounded-xl bg-navy text-gold"><I className="size-5" /></span>
                  <span><span className="block text-[15.5px] font-bold">Continue as {t}</span><span className="block text-[13px] text-charcoal/60">{d}</span></span>
                </button>
              ))}
              <button onClick={() => onIn(signInDemoPartner())} className="flex min-h-16 items-center gap-3.5 rounded-2xl bg-ivory p-4 text-left ring-1 ring-charcoal/5 transition hover:ring-navy/30">
                <span className="grid size-11 flex-none place-items-center rounded-xl bg-gold text-navy"><Handshake className="size-5" /></span>
                <span><span className="block text-[15.5px] font-bold">Continue as Partner</span><span className="block text-[13px] text-charcoal/60">Partner portal: submit leads, see status and payouts</span></span>
              </button>
            </div>
            <p className="mt-5 text-[12.5px] text-charcoal/55">When you connect Supabase, this screen becomes a secure email and password sign-in for your team.</p>
          </div>
        )}
        <a href={hrefFor('home')} className="mt-6 inline-block text-[13.5px] font-semibold text-charcoal/60 hover:text-navy">← Back to website</a>
      </div>
    </div>
  );
}
