// The app's own dropdown, in place of the browser's <select>: a button that opens a list, in the app's black, placed by
// its button in the top layer (a popover of the browser's own, like the card and checklist menus), so a scrolling card
// window or a menu never cuts it and it fits a phone. A listbox: arrows, Home and End move, Enter picks, Escape and a
// click outside close, Tab leaves; with `search`, typing filters (case and accents ignored), else a letter jumps.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { fold } from './dashboard.ts';

/** One choice: what it sends, its words, a dot of its colour, a muted note after it, and whether it can be picked. */
export interface PickOption { value: string; label: string; dot?: string; note?: string; disabled?: boolean }
/** Choices under a heading (a column with its dot; `plain`: words someone wrote, a card's title, not in mono capitals), or under none. */
export interface PickGroup { label?: string; dot?: string; options: PickOption[]; plain?: boolean }

const GAP = 4, EDGE = 8, MIN_W = 220, MAX_W = 360, MIN_H = 160;

export function Pick({ label, groups, value, placeholder = 'Choose…', icon, search, empty = 'Nothing to pick', className = '', onPick }: {
  /** What is picked, for a screen reader ("Column"); the button says it with the choice: "Column: In corso". */
  label: string;
  groups: PickGroup[];
  /** The picked one, on the button and ticked. None: an action ("Add a card…"), the button shows `placeholder`. */
  value?: string;
  placeholder?: string;
  icon?: ReactNode;
  /** A search field at the top, with this placeholder. */
  search?: string;
  /** Said when nothing is there, or nothing matches. */
  empty?: string;
  className?: string;
  onPick: (value: string) => void;
}) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const typed = useRef({ text: '', at: 0 });

  const all = groups.flatMap((g) => g.options);
  const picked = all.find((o) => o.value === value);
  /** The groups with the choices that have every word of `text`, in their own words or their group's. */
  const hits = (text: string) => {
    const words = fold(text).split(/\s+/).filter(Boolean);
    return groups.map((g) => ({ ...g, options: g.options.filter((o) => words.every((w) => fold(`${o.label} ${g.label ?? ''}`).includes(w))) })).filter((g) => g.options.length);
  };
  const shown = hits(q);
  const live = shown.flatMap((g) => g.options).filter((o) => !o.disabled);
  const optId = (v: string) => `${id}-o${all.findIndex((o) => o.value === v)}`;

  // Under its button when it fits there (its own height, once shown), else over it when there is more room; as wide as the
  // button, 220 to 360px, never past the window. Over it, its height is kept: typing a search leaves room at the foot and
  // the search field stays where it is.
  const place = () => {
    const el = panel.current, b = btn.current;
    if (!el || !b) return;
    const r = b.getBoundingClientRect();
    const w = Math.min(Math.max(r.width, MIN_W), MAX_W, innerWidth - 2 * EDGE);
    Object.assign(el.style, { width: `${w}px`, height: '', maxHeight: 'none' });
    const tall = el.matches(':popover-open') ? el.offsetHeight : MIN_H * 2;
    const below = innerHeight - r.bottom - GAP - EDGE, above = r.top - GAP - EDGE;
    const down = below >= Math.min(tall, MIN_H * 2) || below >= above;
    const room = Math.max(MIN_H, down ? below : above);
    Object.assign(el.style, {
      left: `${Math.max(EDGE, Math.min(r.left, innerWidth - w - EDGE))}px`,
      top: down ? `${r.bottom + GAP}px` : 'auto', bottom: down ? 'auto' : `${innerHeight - r.top + GAP}px`,
      maxHeight: `${room}px`, height: down ? '' : `${Math.min(tall, room)}px`,
    } satisfies Partial<CSSStyleDeclaration>);
  };
  useLayoutEffect(() => { if (open) place(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    (field.current ?? list.current)?.focus({ preventScroll: true });
    // the page under it scrolls or the window changes: it follows its button
    const again = (e: Event) => { if (!panel.current?.contains(e.target as Node)) place(); };
    addEventListener('scroll', again, true);
    addEventListener('resize', place);
    return () => { removeEventListener('scroll', again, true); removeEventListener('resize', place); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && active) document.getElementById(optId(active))?.scrollIntoView({ block: 'nearest' }); }, [open, active]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => { panel.current?.hidePopover(); btn.current?.focus(); };
  const choose = (o?: PickOption) => {
    if (!o || o.disabled) return;
    close();
    if (o.value !== value) onPick(o.value);
  };
  const move = (by: number | 'first' | 'last') => {
    if (!live.length) return;
    const at = live.findIndex((o) => o.value === active);
    const next = by === 'first' ? 0 : by === 'last' ? live.length - 1 : at < 0 ? (by > 0 ? 0 : live.length - 1) : (at + by + live.length) % live.length;
    setActive(live[next].value);
  };
  const key = (e: KeyboardEvent) => {
    e.stopPropagation(); // the board's own keys (F, /, Delete) stay out while the list is open
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); move(k === 'ArrowDown' ? 1 : -1); }
    else if ((k === 'Home' || k === 'End') && !search) { e.preventDefault(); move(k === 'Home' ? 'first' : 'last'); }
    else if (k === 'Enter') { e.preventDefault(); choose(live.find((o) => o.value === active)); }
    else if (k === 'Escape') { e.preventDefault(); close(); }
    else if (k === 'Tab') panel.current?.hidePopover();
    else if (!search && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // a letter: the next choice that starts with what was typed in the last second
      const t = typed.current;
      t.text = (performance.now() - t.at < 1000 ? t.text : '') + fold(k);
      t.at = performance.now();
      const from = live.findIndex((o) => o.value === active);
      const hit = [...live.slice(from + 1), ...live.slice(0, from + 1)].find((o) => fold(o.label).startsWith(t.text));
      if (hit) setActive(hit.value);
    }
  };

  const listId = `${id}-list`;
  const activeId = open && active && live.some((o) => o.value === active) ? optId(active) : undefined;
  return (
    <>
      <button ref={btn} type="button" className={`pick-btn ${className}`} popoverTarget={`${id}-pop`} aria-haspopup="listbox" aria-expanded={open}
        aria-label={`${label}: ${picked?.label ?? placeholder}`}>
        {picked?.dot ? <i className="pick-dot" style={{ background: picked.dot }} aria-hidden="true" /> : !picked && icon}
        <span className="pick-text">{picked?.label ?? placeholder}</span>
        <ChevronDown size={14} className="pick-chev" aria-hidden="true" />
      </button>
      <div ref={panel} id={`${id}-pop`} popover="auto" className="pick-panel" onKeyDown={key}
        // React hands a toggle on to the menus around it (the card menu, the label picker): they must not take it for their own
        onBeforeToggle={(e) => { e.stopPropagation(); if (e.newState === 'open') place(); }}
        onToggle={(e) => {
          e.stopPropagation();
          const on = e.newState === 'open';
          setOpen(on);
          setQ('');
          setActive(on ? (picked && !picked.disabled ? picked.value : all.find((o) => !o.disabled)?.value ?? null) : null);
        }}>
        {search && (
          <div className="pick-search">
            <Search size={14} aria-hidden="true" />
            <input ref={field} className="pick-q" role="combobox" aria-expanded={open} aria-controls={listId} aria-activedescendant={activeId} aria-autocomplete="list"
              aria-label={search} placeholder={search} value={q} autoComplete="off" spellCheck={false}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(hits(e.target.value).flatMap((g) => g.options).find((o) => !o.disabled)?.value ?? null);
              }} />
          </div>
        )}
        <div ref={list} id={listId} role="listbox" aria-label={label} className="pick-list" tabIndex={search ? -1 : 0} aria-activedescendant={search ? undefined : activeId}>
          {shown.map((g, gi) => {
            const opts = g.options.map((o) => (
              <div key={o.value} id={optId(o.value)} role="option" aria-selected={o.value === value} aria-disabled={o.disabled || undefined}
                className={`pick-opt${o.value === active ? ' on' : ''}`} title={o.label}
                onPointerMove={() => { if (!o.disabled && active !== o.value) setActive(o.value); }}
                onClick={() => choose(o)}>
                {o.dot && <i className="pick-dot" style={{ background: o.dot }} aria-hidden="true" />}
                <span className="pick-text">{o.label}</span>
                {o.note && <small>{o.note}</small>}
                {o.value === value && <Check size={14} className="pick-on" aria-hidden="true" />}
              </div>
            ));
            if (!g.label) return <div key={gi} role="group">{opts}</div>;
            return (
              <div key={gi} role="group" aria-labelledby={`${id}-g${gi}`}>
                <div id={`${id}-g${gi}`} className={`pick-group${g.plain ? ' plain' : ''}`} title={g.label}>
                  {g.dot && <i className="pick-dot" style={{ background: g.dot }} aria-hidden="true" />}<span>{g.label}</span>
                </div>
                {opts}
              </div>
            );
          })}
          {!shown.length && <p className="pick-none">{empty}</p>}
        </div>
      </div>
    </>
  );
}
