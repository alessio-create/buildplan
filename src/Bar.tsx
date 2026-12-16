import { useEffect, useRef, useState, type ReactNode } from 'react';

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
      {open && <div className={`pop-panel ${align}`} role="menu">{children(() => setOpen(false))}</div>}
    </div>
  );
}
