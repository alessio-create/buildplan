import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { isDay, type Op } from './model.ts';

/**
 * A dialog of the browser's own, opened as a modal: Tab stays inside it, and when it goes the focus is back where it was.
 * It is closed only once it has really left the page: React's StrictMode runs this cleanup once on a dialog that stays.
 */
export const asModal = (d: HTMLDialogElement | null) => {
  if (d && !d.open) d.showModal();
  return () => queueMicrotask(() => { if (d && !d.isConnected && d.open) d.close(); });
};

/**
 * The board's start date, in the Gantt, the Document and Share. Saved only once it is a whole day from the year 2000: while
 * a year is typed the browser gives 0002, 0020, 0202 first, and a part erased gives nothing. Leaving the field shows the
 * saved date again. Clear (once one is set) goes back to next Monday.
 */
export function StartDate({ label, className, start, isSet, onOp }: { label: string; className: string; start: string; isSet: boolean; onOp: (op: Op) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <>
      <label className={className}><span className="date-label">{label}</span><input type="date" value={draft ?? start} onBlur={() => setDraft(null)}
        onChange={(e) => { const v = e.target.value; setDraft(v); if (isDay(v) && v >= '2000') onOp({ kind: 'start', start: v }); }} /></label>
      {isSet && <button type="button" className="ghost small date-clear" onClick={() => onOp({ kind: 'start', start: null })}>Clear</button>}
    </>
  );
}

/** A menu that closes on a click outside or Escape: the top bar's menus. */
export function Popover({ label, children, align = 'left', className = '' }: {
  label: ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className={`pop ${className}`} ref={ref}>
      <button className={`ghost pop-trigger${open ? ' on' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && <div className={`pop-panel ${align}`}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

/** "Fri 29 Jan": a day as the Gantt and the Document bars say it. */
export const words = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
/** What the Gantt's and the Document's bars say beside the title: "next Monday · delivery Fri 29 Jan". */
export const deliveryMeta = (isSet: boolean, end?: string) => `${isSet ? '' : 'next Monday · '}${end ? `delivery ${words(end)}` : 'no card has days yet'}`;

/** How a view works, behind an info button at the end of its bar: never a sentence in the bar. */
export function ViewTip({ children }: { children: ReactNode }) {
  return (
    <Popover className="view-tip" align="right" label={<Info size={15} aria-label="How this view works" />}>
      {() => <div className="pop-section"><p className="view-tip-text">{children}</p></div>}
    </Popover>
  );
}
