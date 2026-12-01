import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { Task } from '../lib/tasks';
import { PRODUCTS, PRODUCT_TONE, statusOf, statusLabel, type Lead, type Member, type Product, type Status } from '../lib/store';

/** team = DigiKarz staff only; members = staff + partner logins (used by the Partners page). */
export type AdminCtx = { me: Member; leads: Lead[]; team: Member[]; members: Member[]; loading: boolean; reload: () => Promise<void>; toast: (m: string) => void;
  tasks: Task[]; reloadTasks: () => Promise<void>; sla: number; setSlaLocal: (n: number) => void };
/** The admin panel is drawn 20% smaller than the website, so more fits on each screen. Change ADMIN_SCALE to adjust. */
export const ADMIN_SCALE = 0.8;
export const zoomed = { zoom: ADMIN_SCALE, '--admin-vh': `calc(100dvh / ${ADMIN_SCALE})` } as CSSProperties;

export const Ctx = createContext<AdminCtx>(null!);
export const useAdmin = () => useContext(Ctx);

export const rupees = (n?: number | null) => (n == null || isNaN(n) ? '—' : '₹' + Math.round(n).toLocaleString('en-IN'));
export const short = (n?: number | null) => {
  if (n == null) return '—';
  if (n >= 1e7) return '₹' + (n / 1e7).toFixed(n >= 1e8 ? 0 : 2).replace(/\.?0+$/, '') + ' Cr';
  if (n >= 1e5) return '₹' + (n / 1e5).toFixed(1).replace(/\.0$/, '') + ' L';
  return rupees(n);
};
export const ago = (iso: string) => {
  const s = (Date.now() - +new Date(iso)) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 86400 * 7) return Math.floor(s / 86400) + 'd ago';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
export const dateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
export const isDue = (l: Lead) => !!l.follow_up && l.follow_up <= today() && statusOf(l.status).open;

export function StatusBadge({ s, p }: { s: Status; p?: Product }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-bold ${statusOf(s).cls}`}>{statusLabel(s, p)}</span>;
}
export function ProductTag({ p }: { p: Product }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-semibold text-charcoal/70"><span className="size-2 rounded-full" style={{ background: PRODUCT_TONE[p] }} />{PRODUCTS[p]}</span>;
}
export function Panel({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[22px] bg-white p-4 shadow-soft ring-1 ring-charcoal/5 md:p-5 ${className}`}>
      {(title || action) && <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-[16px] font-bold">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={`relative h-7 w-12 flex-none rounded-full transition-colors disabled:opacity-40 ${on ? 'bg-navy' : 'bg-charcoal/20'}`}>
      <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
    </button>
  );
}
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[90] flex items-end justify-center bg-charcoal/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()} initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }}
            className="max-h-[calc(var(--admin-vh,100dvh)*0.92)] w-full max-w-lg overflow-y-auto rounded-t-[26px] bg-ivory p-5 shadow-lift sm:rounded-[26px] md:p-6">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-[19px] font-bold">{title}</h2><button onClick={onClose} className="grid size-10 place-items-center rounded-full hover:bg-white" aria-label="Close"><X className="size-5" /></button></div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
export const btn = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-semibold transition-colors disabled:opacity-50';
export const btnPrimary = `${btn} bg-navy text-ivory hover:bg-[#003A6E]`;
export const btnGhost = `${btn} bg-white text-navy ring-1 ring-charcoal/15 hover:ring-navy/40`;
export const sel = 'field !min-h-11 !rounded-xl !py-2';
