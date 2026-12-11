import { hrefFor } from '../lib/router';
import { useEffect, useRef, useState } from 'react';
import { Loader2, ShieldCheck, Upload as UploadIcon, CheckCircle2, Clock, XCircle, CircleDashed, Lock } from 'lucide-react';
import { PRODUCTS } from '../lib/store';
import { linkInfo, customerUpload, summarise, checkFile, DOC_HINTS, ACCEPT, MAX_MB, type LinkInfo } from '../lib/docs';
import { LogoMark } from '../components/Nav';

/** Public page a customer opens from their private upload link: /upload/<token> (or #upload/<token> in previews). No login. */
export default function CustomerUpload({ token }: { token: string }) {
  const [info, setInfo] = useState<LinkInfo | null | undefined>(undefined);
  const [busy, setBusy] = useState(''); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => linkInfo(token).then(setInfo).catch(() => setInfo(null));
  useEffect(() => { document.title = 'Upload documents · DigiKarz'; load(); }, [token]);

  const send = async (docType: string, files: File[]) => {
    setBusy(docType); setMsg(null);
    const errs: string[] = []; let ok = 0;
    for (const f of files) {
      const bad = checkFile(f); if (bad) { errs.push(bad); continue; }
      try { await customerUpload(token, docType, f); ok++; } catch (x: any) { errs.push(`${f.name}: ${x.message}`); }
    }
    await load(); setBusy('');
    setMsg(errs.length ? { ok: false, text: errs.join(' ') } : { ok: true, text: `${ok} file${ok > 1 ? 's' : ''} received. Thank you!` });
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(70%_50%_at_10%_0%,#E6F0F9,transparent_70%)] bg-ivory px-4 py-8">
      <div className="mx-auto w-full max-w-xl">
        <div className="flex items-center gap-3"><LogoMark size={40} /><p className="text-[20px] font-bold">Digi<span className="text-gold-dark">Karz</span></p></div>
        {info === undefined ? <div className="grid h-60 place-items-center"><Loader2 className="size-6 animate-spin text-navy" /></div>
          : info === null ? (
            <div className="mt-8 rounded-[26px] bg-white p-6 shadow-soft">
              <h1 className="text-[22px] font-bold">This link isn’t working</h1>
              <p className="mt-2 text-[15px] text-charcoal/70">It may have expired (links work for 7 days), been switched off, or your application may already be closed. Please ask your DigiKarz advisor for a new link.</p>
              <a href={hrefFor('home')} className="mt-4 inline-block font-semibold text-sapphire">Go to the DigiKarz website</a>
            </div>
          ) : (
            <>
              <div className="mt-6">
                <h1 className="text-[26px] font-bold leading-tight">Hello {info.first_name}, please upload your documents</h1>
                <p className="mt-2 text-[14.5px] text-charcoal/70">For your {PRODUCTS[info.product]} application, reference <b>{info.ref}</b>. This link works until {new Date(info.expires_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}.</p>
              </div>
              {msg && <p role="status" className={`mt-4 rounded-2xl px-4 py-3 text-[14px] ${msg.ok ? 'bg-[#E3F1EC] text-[#2F7D6B]' : 'bg-[#FBE6E3] text-[#A2381F]'}`}>{msg.text}</p>}
              <ul className="mt-5 grid gap-3">{summarise(info.product, info.uploaded.map((u) => ({ doc_type: u.doc_type, status: u.status, reject_reason: u.reason }))).map((it) => (
                <li key={it.id} className="rounded-2xl bg-white p-4 shadow-soft ring-1 ring-charcoal/5">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5">{it.state === 'verified' ? <CheckCircle2 className="size-5 text-[#2F7D6B]" /> : it.state === 'uploaded' ? <Clock className="size-5 text-sapphire" /> : it.state === 'rejected' ? <XCircle className="size-5 text-[#A2381F]" /> : <CircleDashed className="size-5 text-charcoal/35" />}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{it.label}{!it.required && <span className="font-normal text-charcoal/50"> (if you have it)</span>}</p>
                      <p className="text-[13px] text-charcoal/60">{it.state === 'verified' ? 'Received and checked. Thank you.' : it.state === 'uploaded' ? `Received${it.count > 1 ? ` (${it.count} files)` : ''}. We will check it soon.` : it.state === 'rejected' ? `Please upload again${it.reason ? `: ${it.reason}` : '.'}` : DOC_HINTS[it.id] || 'Not uploaded yet.'}</p>
                    </div>
                    {it.state !== 'verified' && <PickButton busy={busy === it.id} disabled={!!busy} label={it.count ? 'Add' : 'Upload'} onFiles={(f) => send(it.id, f)} />}
                  </div>
                </li>
              ))}</ul>
              <div className="mt-5 grid gap-2 rounded-2xl bg-white/70 p-4 text-[13px] text-charcoal/65">
                <p className="flex gap-2"><Lock className="size-4 flex-none text-sapphire" />Your files go to a private, encrypted store. Only the DigiKarz team working on your application can open them, and they are deleted 90 days after your application closes.</p>
                <p className="flex gap-2"><ShieldCheck className="size-4 flex-none text-sapphire" />Upload a <b>masked Aadhaar</b> only (just the last 4 digits visible). PDF, JPG, PNG or WEBP, up to {MAX_MB} MB each. Photos taken with your phone are fine if they’re clear.</p>
                <p>DigiKarz will never ask for your OTP, PIN, CVV or passwords.</p>
              </div>
            </>
          )}
      </div>
    </div>
  );
}

function PickButton({ label, onFiles, busy, disabled }: { label: string; onFiles: (f: File[]) => void; busy: boolean; disabled: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept={ACCEPT} multiple className="hidden" onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; if (f.length) onFiles(f); }} />
      <button type="button" disabled={disabled} onClick={() => ref.current?.click()} className="inline-flex min-h-10 flex-none items-center gap-1.5 rounded-full bg-navy px-4 text-[13.5px] font-semibold text-white disabled:opacity-60">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <UploadIcon className="size-4" />}{label}
      </button>
    </>
  );
}
