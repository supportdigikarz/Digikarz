import { hrefFor } from '../lib/router';
import { useMemo, useState } from 'react';
import { Search, ExternalLink } from 'lucide-react';
import { cards, HDFC_CARDS_URL } from '../data/content';
import { saveProductSetting, type ProductSetting } from '../lib/store';
import { useProductSettings, isVisible, isPopular, LOAN_KEYS } from '../lib/useProducts';
import { CardFace } from '../components/CreditCard';
import { useAdmin, Panel, Switch, sel, btnPrimary } from './ui';

export default function Products() {
  const { toast, leads } = useAdmin();
  const ps = useProductSettings();
  const [tab, setTab] = useState<'loans' | 'cards'>('loans');
  const [q, setQ] = useState(''); const [show, setShow] = useState<'all' | 'visible' | 'hidden' | 'popular'>('all');
  const [open, setOpen] = useState<string | null>(null); const [url, setUrl] = useState('');
  const save = async (s: ProductSetting, m: string) => { try { await saveProductSetting(s); toast(m); } catch (e: any) { toast(e.message); } };
  const cur = (id: string): ProductSetting => ({ id, visible: isVisible(ps, id), popular: ps[id]?.popular ?? null, apply_url: ps[id]?.apply_url ?? null });
  const list = useMemo(() => cards.filter((c) => {
    if (q && !c.name.toLowerCase().includes(q.toLowerCase())) return false;
    if (show === 'visible') return isVisible(ps, c.id); if (show === 'hidden') return !isVisible(ps, c.id); if (show === 'popular') return isPopular(ps, c.id, c.popular);
    return true;
  }), [q, show, ps]);
  const popCount = cards.filter((c) => isVisible(ps, c.id) && isPopular(ps, c.id, c.popular)).length;
  const cardLeads = (id: string) => leads.filter((l) => l.card_id === id).length;

  return (
    <div className="grid gap-4">
      <h1 className="text-[24px] font-bold md:text-[28px]">Products</h1>
      <div className="grid w-full max-w-sm grid-cols-2 rounded-full bg-white p-1 ring-1 ring-charcoal/10" role="tablist">
        {(['loans', 'cards'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-10 rounded-full text-[14px] font-semibold ${tab === t ? 'bg-navy text-ivory' : 'text-charcoal/60'}`}>{t === 'loans' ? 'Products on site' : `HDFC cards (${cards.length})`}</button>)}
      </div>

      {tab === 'loans' ? (
        <Panel>
          <p className="mb-3 text-[13.5px] text-charcoal/60">Switch a product off to hide it from the menu and the home page. Its page link still works, so nothing breaks.</p>
          <ul className="divide-y divide-charcoal/5">{LOAN_KEYS.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-3 py-3.5">
              <div><p className="font-semibold">{k.label}</p><a href={hrefFor(k.route)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12.5px] text-sapphire">Open page <ExternalLink className="size-3" /></a></div>
              <div className="flex items-center gap-2"><span className="text-[12.5px] font-semibold text-charcoal/55">{isVisible(ps, k.id) ? 'Shown' : 'Hidden'}</span>
                <Switch label={`Show ${k.label}`} on={isVisible(ps, k.id)} onChange={(v) => save({ ...cur(k.id), visible: v }, `${k.label} ${v ? 'shown' : 'hidden'}`)} /></div>
            </li>))}</ul>
        </Panel>
      ) : (
        <>
          <div className="grid gap-2 md:grid-cols-[1fr_200px]">
            <div className="relative"><Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-charcoal/40" /><input className="field !pl-11" placeholder="Search cards" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search cards" /></div>
            <select className={sel} value={show} onChange={(e) => setShow(e.target.value as any)} aria-label="Show"><option value="all">All cards</option><option value="visible">Shown on site</option><option value="hidden">Hidden</option><option value="popular">Popular</option></select>
          </div>
          <p className="text-[13px] text-charcoal/60"><b>{popCount}</b> cards are marked Popular. They appear on the home page, in the card match game and under the Popular tab. Tip: keep 6 to 12.</p>
          <div className="grid gap-3 md:grid-cols-2">
            {list.map((c) => {
              const s = cur(c.id); const vis = s.visible; const pop = isPopular(ps, c.id, c.popular);
              return (
                <div key={c.id} className={`rounded-[20px] bg-white p-4 shadow-soft ring-1 ring-charcoal/5 ${vis ? '' : 'opacity-60'}`}>
                  <div className="flex items-center gap-3">
                    <div className="w-[86px] flex-none"><CardFace finish={c.finish} sub="" network="" /></div>
                    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{c.name}</p><p className="text-[12.5px] text-charcoal/55">{c.category} · {cardLeads(c.id)} leads</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] font-semibold">
                    <span className="flex items-center gap-2"><Switch label={`Show ${c.name}`} on={vis} onChange={(v) => save({ ...s, visible: v }, v ? 'Card shown' : 'Card hidden')} />Shown</span>
                    <span className="flex items-center gap-2"><Switch label={`Popular ${c.name}`} on={pop} disabled={!vis} onChange={(v) => save({ ...s, popular: v }, v ? 'Marked popular' : 'Removed from popular')} />Popular</span>
                    <button className="ml-auto text-sapphire" onClick={() => { setOpen(open === c.id ? null : c.id); setUrl(s.apply_url || ''); }}>{s.apply_url ? 'Apply link ✓' : 'Apply link'}</button>
                  </div>
                  {open === c.id && (
                    <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); if (url && !/^https:\/\//.test(url)) { toast('Link must start with https://'); return; } save({ ...s, apply_url: url.trim() || null }, url ? 'Apply link saved' : 'Using default link'); setOpen(null); }}>
                      <label className="text-[12.5px] text-charcoal/60" htmlFor={`u-${c.id}`}>Your HDFC partner link for this card. Leave empty to use {HDFC_CARDS_URL.replace('https://', '')}.</label>
                      <input id={`u-${c.id}`} className={sel} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
                      <button className={btnPrimary}>Save link</button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
          {!list.length && <p className="text-center text-[14px] text-charcoal/55">No cards match.</p>}
        </>
      )}
    </div>
  );
}
