import { useState } from 'react';
import { Loader2, PhoneCall } from 'lucide-react';
import { Link } from '../lib/router';
import { submitLead, type Product, type Source } from '../lib/store';

/** Small "get a call back" form that saves a lead for the DigiKarz team. */
export default function CallbackForm({ product, source, cardId, cardName, title = 'Get a call back' }: { product: Product; source: Source; cardId?: string; cardName?: string; title?: string }) {
  const [name, setName] = useState(''); const [mobile, setMobile] = useState(''); const [agree, setAgree] = useState(true);
  const [tried, setTried] = useState(false); const [busy, setBusy] = useState(false); const [ref, setRef] = useState(''); const [fail, setFail] = useState('');
  const eN = name.trim().length < 3, eM = !/^[6-9]\d{9}$/.test(mobile);
  if (ref) return (
    <div role="status" className="rounded-2xl bg-ice p-4 text-[14px] text-navy ring-1 ring-sapphire/20">
      <b className="block text-[15px]">Thanks, {name.split(' ')[0]}! Our team will call you soon.</b>
      Reference: <b>{ref}</b>. Approval and credit limit are decided by the bank.
    </div>
  );
  return (
    <form noValidate className="rounded-2xl bg-white p-4 shadow-soft ring-1 ring-charcoal/5" onSubmit={async (e) => {
      e.preventDefault(); setTried(true); if (eN || eM || !agree) return;
      setBusy(true); setFail('');
      try { const r = await submitLead({ product, source, name: name.trim(), mobile, card_id: cardId ?? null, card_name: cardName ?? null, consent_comms: true }); setRef(r.ref); }
      catch { setFail('We could not send your details right now. Please try again.'); }
      setBusy(false);
    }}>
      <p className="flex items-center gap-2 text-[15px] font-semibold"><PhoneCall className="size-4 text-gold-dark" />{title}</p>
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <div><label htmlFor="cb-n" className="sr-only">Full name</label><input id="cb-n" className="field" placeholder="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={tried && eN} />{tried && eN && <p className="err">Enter your full name.</p>}</div>
        <div><label htmlFor="cb-m" className="sr-only">Mobile number</label><input id="cb-m" className="field" placeholder="Mobile number" inputMode="numeric" autoComplete="tel-national" value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))} aria-invalid={tried && eM} />{tried && eM && <p className="err">Enter a valid 10-digit mobile.</p>}</div>
      </div>
      <label className="mt-2.5 flex items-start gap-2 text-[12.5px] leading-snug text-charcoal/60">
        <input type="checkbox" className="mt-0.5 size-4 flex-none accent-[#0062B1]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>I agree to the <Link to="terms" className="text-sapphire underline">Terms</Link> and <Link to="privacy" className="text-sapphire underline">Privacy Policy</Link>, and to be called about this.</span>
      </label>
      {tried && !agree && <p className="err">Please accept to continue.</p>}
      {fail && <p className="err">{fail}</p>}
      <button type="submit" disabled={busy} className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-navy px-5 text-[14.5px] font-semibold text-ivory disabled:opacity-60">{busy ? <Loader2 className="size-4 animate-spin" /> : 'Request call back'}</button>
    </form>
  );
}
