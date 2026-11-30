import { useEffect, useState } from 'react';
import { loadProductSettings, type ProductSetting } from './store';

/** Admin-controlled product settings (show/hide, popular, apply link). Empty = defaults. */
export function useProductSettings() {
  const [s, setS] = useState<Record<string, ProductSetting>>({});
  useEffect(() => {
    let live = true;
    const load = () => loadProductSettings().then((v) => live && setS(v));
    load(); window.addEventListener('dk-products', load);
    return () => { live = false; window.removeEventListener('dk-products', load); };
  }, []);
  return s;
}
export const isVisible = (s: Record<string, ProductSetting>, id: string) => s[id]?.visible !== false;
export const isPopular = (s: Record<string, ProductSetting>, id: string, dflt?: boolean) => (s[id]?.popular == null ? !!dflt : !!s[id]?.popular);
export const applyUrl = (s: Record<string, ProductSetting>, id: string, dflt: string) => s[id]?.apply_url || dflt;

/** Loan product ids used in product_settings */
export const LOAN_KEYS = [
  { id: 'product-personal', label: 'Personal Loan', route: 'personal-loan' },
  { id: 'product-business', label: 'Business Loan', route: 'business-loan' },
  { id: 'product-securities', label: 'Loan Against Investments', route: 'loan-against-securities' },
  { id: 'product-cards', label: 'Credit Cards', route: 'credit-cards' },
];
export const routeKey = (route: string) => LOAN_KEYS.find((k) => k.route === route)?.id;

import { useMemo } from 'react';
import { cards as allCards } from '../data/content';
/** HDFC card list with admin overrides applied (hidden cards removed, "popular" overridden). */
export function useCards() {
  const s = useProductSettings();
  return useMemo(() => allCards.filter((c) => isVisible(s, c.id)).map((c) => ({ ...c, popular: isPopular(s, c.id, c.popular) })), [s]);
}
