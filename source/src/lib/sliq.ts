/**
 * SLiQ (ValuEnable) loan against shares / mutual funds / insurance — JavaScript SDK.
 * The token is made by the Supabase Edge Function "sliq-token" (client secret stays on the server).
 * If SLiQ isn't set up yet (no keys, demo mode, partner down) this returns false and the site
 * falls back to its own application form.
 */
import { LIVE, internals } from './store';

const SDK_URL = 'https://las.sliqfin.com/sdk/las.js';
declare global { interface Window { SliqSDK?: new () => { launch: (o: Record<string, unknown>) => void }; closeSliqSdk?: () => void } }

let loading: Promise<void> | null = null;
const loadSdk = () => (loading ??= new Promise<void>((ok, bad) => {
  if (window.SliqSDK) return ok();
  const s = document.createElement('script');
  s.src = SDK_URL; s.async = true;
  s.onload = () => (window.SliqSDK ? ok() : bad(new Error('SDK missing')));
  s.onerror = () => { loading = null; bad(new Error('SDK failed to load')); };
  document.head.appendChild(s);
}));

export async function startSliq(o: { ref: string; mobile: string; onClose?: () => void }): Promise<boolean> {
  if (!LIVE) return false;
  try {
    const c = await internals.sb();
    const { data, error } = await c.functions.invoke('sliq-token', { body: { ref: o.ref, mobile: o.mobile } });
    if (error || !data?.configured || !data?.token) return false;
    await loadSdk();
    window.closeSliqSdk = () => {
      c.functions.invoke('sliq-token', { body: { ref: o.ref, mobile: o.mobile, event: 'closed' } }).catch(() => {});
      o.onClose?.();
    };
    new window.SliqSDK!().launch({
      token: data.token,
      reqId: data.reqId,
      mobile: '+91' + o.mobile,
      sourceName: 'digikarz_web',
      allowedJourneys: 'LAMF,LAS,LAIP', // mutual funds, shares, insurance policies
    });
    return true;
  } catch {
    return false;
  }
}
