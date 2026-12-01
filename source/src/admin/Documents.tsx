import { useEffect, useRef, useState } from 'react';
import { Upload, Eye, Check, X, Trash2, Loader2, Link2, Copy, MessageCircle, Ban, FileText, CircleDashed, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { can, type Lead } from '../lib/store';
import {
  listDocs, uploadDoc, docUrl, reviewDoc, deleteDoc, listLinks, createLink, revokeLinks, uploadPageUrl, summarise, checkFile,
  DOC_LABELS, DOC_HINTS, DOC_STATUS, VIA, ACCEPT, kb, type LeadDoc, type UploadLink, type DocStatus,
} from '../lib/docs';
import { useAdmin, Panel, Modal, btnPrimary, btnGhost, sel, dateTime } from './ui';

export const StateIcon = ({ s }: { s: DocStatus | 'missing' }) =>
  s === 'verified' ? <CheckCircle2 className="size-4 text-[#2F7D6B]" /> : s === 'uploaded' ? <Clock className="size-4 text-sapphire" /> : s === 'rejected' ? <XCircle className="size-4 text-[#A2381F]" /> : <CircleDashed className="size-4 text-charcoal/35" />;

/** Hidden file input + button; uploads each chosen file in turn. */
export function UploadButton({ label, onFiles, busy, small }: { label: string; onFiles: (files: File[]) => void; busy?: boolean; small?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept={ACCEPT} multiple className="hidden" onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; if (f.length) onFiles(f); }} />
      <button type="button" disabled={busy} onClick={() => ref.current?.click()} className={small ? 'inline-flex items-center gap-1 text-[13px] font-semibold text-sapphire disabled:opacity-50' : btnGhost}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}{label}
      </button>
    </>
  );
}

export default function DocsPanel({ lead }: { lead: Lead }) {
  const { me, toast } = useAdmin();
  const [docs, setDocs] = useState<LeadDoc[] | null>(null);
  const [links, setLinks] = useState<UploadLink[]>([]);
  const [busyType, setBusyType] = useState(''); const [err, setErr] = useState('');
  const [rejecting, setRejecting] = useState<LeadDoc | null>(null);
  const [share, setShare] = useState<string | null>(null);
  const load = () => Promise.all([listDocs(lead.id), listLinks(lead.id)]).then(([d, l]) => { setDocs(d); setLinks(l); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { setDocs(null); load(); }, [lead.id]);

  const upload = async (docType: string, files: File[]) => {
    setBusyType(docType); setErr('');
    const problems: string[] = []; let ok = 0;
    for (const f of files) {
      const bad = checkFile(f); if (bad) { problems.push(bad); continue; }
      try { await uploadDoc(lead.id, docType, f, 'team', me.name); ok++; } catch (x: any) { problems.push(`${f.name}: ${x.message}`); }
    }
    await load(); setBusyType('');
    if (problems.length) setErr(problems.join(' ')); if (ok) toast(`${ok} file${ok > 1 ? 's' : ''} uploaded`);
  };
  const open = async (d: LeadDoc) => { try { window.open(await docUrl(d), '_blank', 'noopener'); } catch (x: any) { setErr(x.message); } };
  const review = async (d: LeadDoc, s: DocStatus, reason: string | null = null) => { try { await reviewDoc(d, s, reason, me.name); await load(); toast(s === 'verified' ? 'Marked verified' : s === 'rejected' ? 'Marked rejected' : 'Updated'); } catch (x: any) { setErr(x.message); } };
  const remove = async (d: LeadDoc) => { if (!window.confirm(`Delete ${d.file_name}? This can't be undone.`)) return; try { await deleteDoc(d, me.name); await load(); toast('Deleted'); } catch (x: any) { setErr(x.message); } };
  const closed = ['disbursed', 'rejected', 'not_interested'].includes(lead.status);
  const activeLink = links.find((l) => !l.revoked && new Date(l.expires_at) > new Date());
  const items = summarise(lead.product, docs || []);
  const need = items.filter((i) => i.required);
  const done = need.filter((i) => i.state === 'verified').length;

  return (
    <Panel title={`Documents${docs ? ` · ${done}/${need.length} required verified` : ''}`} action={!closed && <button className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-sapphire" onClick={async () => {
      try { const t = await createLink(lead.id, 7, me.name); setShare(uploadPageUrl(t)); await load(); } catch (x: any) { setErr(x.message); }
    }}><Link2 className="size-4" />Ask customer to upload</button>}>
      {activeLink && <p className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-ice px-3 py-2 text-[13px] text-navy">
        <Link2 className="size-4" />Customer upload link active until {new Date(activeLink.expires_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · {activeLink.uses} file{activeLink.uses === 1 ? '' : 's'} received
        <button className="ml-auto inline-flex items-center gap-1 font-semibold text-[#A2381F]" onClick={async () => { if (!window.confirm('Switch off the customer’s upload link?')) return; await revokeLinks(lead.id); await load(); toast('Link switched off'); }}><Ban className="size-3.5" />Switch off</button>
      </p>}
      {closed && <p className="mb-3 rounded-xl bg-sand px-3 py-2 text-[13px] text-charcoal/70">This lead is closed. Its documents are deleted automatically 90 days after closing.</p>}
      {err && <p className="mb-3 rounded-xl bg-[#FBE6E3] px-3 py-2 text-[13px] text-[#A2381F]">{err}</p>}
      {!docs ? <div className="grid h-24 place-items-center"><Loader2 className="size-5 animate-spin text-navy" /></div> : (
        <ul className="grid gap-2">{items.map((it) => {
          const files = docs.filter((d) => d.doc_type === it.id);
          return (
            <li key={it.id} className="rounded-2xl bg-ivory p-3">
              <div className="flex flex-wrap items-center gap-2">
                <StateIcon s={it.state} />
                <span className="font-semibold">{it.label}</span>
                {it.required ? <span className="text-[11.5px] font-bold uppercase tracking-wide text-gold-dark">Required</span> : <span className="text-[11.5px] text-charcoal/45">Optional</span>}
                <span className="ml-auto">{!closed && <UploadButton small label={files.length ? 'Add file' : 'Upload'} busy={busyType === it.id} onFiles={(f) => upload(it.id, f)} />}</span>
              </div>
              {DOC_HINTS[it.id] && files.length === 0 && <p className="mt-1 text-[12px] text-charcoal/55">{DOC_HINTS[it.id]}</p>}
              {files.length > 0 && <ul className="mt-2 grid gap-1.5">{files.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2 text-[13px]">
                  <FileText className="size-4 flex-none text-charcoal/45" />
                  <button className="min-w-0 truncate font-semibold text-navy hover:underline" onClick={() => open(d)} title="Open (secure link valid 2 minutes)">{d.file_name}</button>
                  <span className="text-[12px] text-charcoal/50">{kb(d.size_bytes)} · {VIA[d.uploaded_via]}{d.uploaded_via === 'team' ? ` (${d.uploaded_by})` : ''} · {dateTime(d.created_at)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${DOC_STATUS[d.status].cls}`}>{DOC_STATUS[d.status].label}</span>
                  <span className="ml-auto flex items-center gap-1">
                    <button className="grid size-8 place-items-center rounded-full hover:bg-ice" title="Open" aria-label="Open" onClick={() => open(d)}><Eye className="size-4" /></button>
                    {d.status !== 'verified' && <button className="grid size-8 place-items-center rounded-full text-[#2F7D6B] hover:bg-[#E3F1EC]" title="Verify" aria-label="Verify" onClick={() => review(d, 'verified')}><Check className="size-4" /></button>}
                    {d.status !== 'rejected' && <button className="grid size-8 place-items-center rounded-full text-[#A2381F] hover:bg-[#FBE6E3]" title="Reject" aria-label="Reject" onClick={() => setRejecting(d)}><X className="size-4" /></button>}
                    {can(me, 'delete') && <button className="grid size-8 place-items-center rounded-full text-charcoal/50 hover:bg-[#FBE6E3] hover:text-[#A2381F]" title="Delete" aria-label="Delete" onClick={() => remove(d)}><Trash2 className="size-4" /></button>}
                  </span>
                  {d.status === 'rejected' && d.reject_reason && <p className="w-full text-[12px] text-[#A2381F]">Reason: {d.reject_reason}</p>}
                </li>
              ))}</ul>}
            </li>
          );
        })}</ul>
      )}
      <p className="mt-3 text-[12px] text-charcoal/55">Files are private: they open only through a link that works for 2 minutes. Only masked Aadhaar may be stored. PDF, JPG, PNG or WEBP up to 10 MB.</p>
      <RejectModal d={rejecting} onClose={() => setRejecting(null)} onDone={async (reason) => { const d = rejecting!; setRejecting(null); await review(d, 'rejected', reason); }} />
      <ShareModal url={share} name={lead.name} mobile={lead.mobile} onClose={() => setShare(null)} />
    </Panel>
  );
}

function RejectModal({ d, onClose, onDone }: { d: LeadDoc | null; onClose: () => void; onDone: (reason: string) => void }) {
  const [r, setR] = useState('');
  const quick = ['Blurry or cut off', 'Wrong document', 'Expired', 'Name does not match', 'Pages missing', 'Password protected'];
  return (
    <Modal open={!!d} onClose={() => { setR(''); onClose(); }} title="Reject document">
      <div className="grid gap-3">
        <p className="text-[13.5px] text-charcoal/65">{d && `${DOC_LABELS[d.doc_type] || d.doc_type} · ${d.file_name}`}. The reason is shown to the customer and partner so they can send a better one.</p>
        <div className="flex flex-wrap gap-2">{quick.map((q) => <button key={q} type="button" onClick={() => setR(q)} className={`rounded-full px-3 py-1.5 text-[13px] ring-1 ${r === q ? 'bg-navy text-ivory ring-navy' : 'bg-white ring-charcoal/15'}`}>{q}</button>)}</div>
        <div><label className="label" htmlFor="rj-r">Reason</label><input id="rj-r" className={sel} maxLength={300} value={r} onChange={(e) => setR(e.target.value)} /></div>
        <button className={btnPrimary} disabled={!r.trim()} onClick={() => { const v = r.trim(); setR(''); onDone(v); }}>Reject</button>
      </div>
    </Modal>
  );
}

function ShareModal({ url, name, mobile, onClose }: { url: string | null; name: string; mobile: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const msg = url ? `Hello ${name.split(' ')[0]}, please upload your documents for your DigiKarz application here: ${url}\nThe link is private to you and works for 7 days.` : '';
  return (
    <Modal open={!!url} onClose={() => { setCopied(false); onClose(); }} title="Customer upload link">
      <div className="grid gap-3">
        <p className="text-[13.5px] text-charcoal/65">Send this link to the customer. It opens a page where they can upload documents for <b>this application only</b>. It works for 7 days, can be switched off any time, and is shown only now, so copy or send it before closing.</p>
        <div className="break-all rounded-xl bg-white px-3 py-2 font-mono text-[12.5px] ring-1 ring-charcoal/10">{url}</div>
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimary} onClick={() => { navigator.clipboard?.writeText(msg); setCopied(true); }}><Copy className="size-4" />{copied ? 'Copied' : 'Copy message'}</button>
          <a className={btnGhost} href={`https://wa.me/91${mobile}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4" />Send on WhatsApp</a>
        </div>
      </div>
    </Modal>
  );
}
