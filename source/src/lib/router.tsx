import { createContext, useContext, useEffect, useState, type ReactNode, type MouseEvent, type AnchorHTMLAttributes } from 'react';

/**
 * Router with two modes:
 *  • PATH mode (live website, e.g. digikarz.vercel.app/personal-loan): real URLs, so SDK / KYC /
 *    payment redirects can return to a fixed address. Needs the server to send every path to
 *    index.html (see vercel.json "rewrites").
 *  • HASH mode (file previews and claude.ai previews, which have no server): #personal-loan.
 * Old #links are converted automatically in PATH mode, so shared links keep working.
 */
export const PATH_MODE =
  typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol) && !/claude/i.test(window.location.hostname);

/** URL to put in an href for a route, e.g. hrefFor('track') → "/track" or "#track". */
export const hrefFor = (to: string) => (PATH_MODE ? '/' + (to === 'home' ? '' : to) : '#' + to);

const clean = (s: string) => decodeURIComponent(s.replace(/^[#/]+|\/+$/g, ''));
// Supabase sign-in links (password reset, invite) land with #access_token=… or #error_code=… — open the admin panel for those.
const AUTH_HASH = /(^#|&)(access_token|error_code)=/;
const read = () => {
  if (typeof window === 'undefined') return 'home';
  if (AUTH_HASH.test(window.location.hash)) return 'admin';
  if (!PATH_MODE) return clean(window.location.hash) || 'home';
  return clean(window.location.pathname) + window.location.search || 'home';
};

// In PATH mode, turn an old link like /#personal-loan or /#upload/abc into /personal-loan (but leave auth tokens alone).
if (PATH_MODE) {
  const h = window.location.hash;
  if (h.length > 1 && !AUTH_HASH.test(h) && !/(^#|&)type=/.test(h) && (window.location.pathname === '/' || window.location.pathname === '')) {
    window.history.replaceState(null, '', hrefFor(clean(h)));
  }
}

const Ctx = createContext<{ route: string; go: (r: string) => void }>({ route: 'home', go: () => {} });

export function RouterProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState(read);
  const go = (r: string) => {
    if (r === route) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (PATH_MODE) { window.history.pushState(null, '', hrefFor(r)); setRoute(read()); }
    else window.location.hash = r;
  };
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener(PATH_MODE ? 'popstate' : 'hashchange', on);
    // Plain <a href="#route"> or <a href="/route"> anywhere in the app → in-app navigation.
    const click = (e: globalThis.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const href = a.getAttribute('href') || '';
      let to = '';
      if (href.startsWith('#')) { const id = href.slice(1); if (!id || document.getElementById(id)) return; to = clean(id); }
      else if (PATH_MODE && href.startsWith('/') && !href.startsWith('//')) to = clean(href) || 'home';
      else return;
      e.preventDefault(); goRef.current(to || 'home');
    };
    document.addEventListener('click', click);
    return () => { window.removeEventListener(PATH_MODE ? 'popstate' : 'hashchange', on); document.removeEventListener('click', click); };
  }, []);
  goRef.current = go;
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'auto' }); }, [route]);
  return <Ctx.Provider value={{ route, go }}>{children}</Ctx.Provider>;
}
const goRef: { current: (r: string) => void } = { current: () => {} };

export const useRouter = () => useContext(Ctx);

export function Link({ to, children, onClick, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { go } = useRouter();
  return (
    <a
      href={hrefFor(to)}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // let "open in new tab" work
        e.preventDefault(); go(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
