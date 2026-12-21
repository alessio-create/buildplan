// The Kanban: the board's columns side by side, its cards stacked in them, over the dot grid.
// A click on a card (or Enter) opens it in a window over the board (CardWindow.tsx); "Comment" in its menu opens it with the
// comment box ready. Cards are added, renamed ("Edit title" in the
// card menu edits it where it stands), labelled, moved (drag and drop, Alt + arrow keys, or "Move to" in the card menu) and
// deleted; columns are added, renamed, moved and deleted when empty.
// The filter bar (Filters.tsx, the board's, the same in the Gantt and the Dashboard) shows only the cards that match;
// the counts are of those, and with Columns picked only those columns show.
// Every change is an Op (src/model.ts): App applies it at once and sends it to the server, whose answer wins.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react';
import { Archive, ArrowLeft, ArrowRight, CalendarDays, Check, Ellipsis, ListChecks, MessageSquare, Paperclip, Pencil, Plus, Tag, TextAlignStart, Trash2, UserRound, X } from 'lucide-react';
import { NameField, type Doomed } from './BoardMenu.tsx';
import { FileImg } from './CardWindow.tsx';
import { LabelList, moveFocus } from './Labels.tsx';
import { AgentMark } from './agentMarks.tsx';
import { AGENTS, agentsOn } from './agents.ts';
import { FilterBar } from './Filters.tsx';
import { Pick } from './Pick.tsx';
import { countText, matches, people, searching, type Search } from './dashboard.ts';
import { NAME_MAX, cardRef, cardsIn, isDay, isLate, labelsOf, newId, pickLabel, today, type Board, type Card, type Column, type Label, type Op } from './model.ts';
import './kanban.css';

/** "Due 20 Dec 2026": day, month, year, in English words. */
export const dueText = (d: string) => `Due ${new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;

/**
 * The menu over the board: a card's or a column's, or a quick edit (labels, due date, who) of the cards in `ids`: one card
 * (its quick buttons, L / D / W, its menu) or the selection (`bulk`, the selection bar).
 */
type Menu = { kind: 'card' | 'column' | 'labels' | 'due' | 'who'; id: string; from: HTMLElement; ids?: string[]; bulk?: boolean };
type CardFields = Omit<Extract<Op, { kind: 'card' }>, 'kind' | 'cardId'>;
const cardsWord = (n: number) => (n === 1 ? '1 card' : `${n} cards`);
/** The quick edits a key opens on the focused card. */
const QUICK_KEYS: Record<string, 'labels' | 'due' | 'who'> = { l: 'labels', d: 'due', w: 'who' };

/** A due date for the cards of a quick edit: a day (the calendar or typed), set with Set or Enter; Clear takes it off. */
function DueFields({ value, any, onSet }: { value: string; any: boolean; onSet: (d: string | null) => void }) {
  const [d, setD] = useState(value);
  return (
    <form className="kb-quick-form" onSubmit={(e) => { e.preventDefault(); if (isDay(d)) onSet(d); }}>
      <label className="kb-menu-label">Due date<input type="date" value={d} onChange={(e) => setD(e.target.value)} /></label>
      <div className="kb-quick-row">
        <button type="button" className="ghost small" disabled={!any} onClick={() => onSet(null)}>Clear</button>
        <button type="submit" className="primary small" disabled={!isDay(d) || d === value}>Set</button>
      </div>
    </form>
  );
}

/** Who does the cards of a quick edit: a name typed (Enter), one already on the board, or Nobody. */
function WhoFields({ names, value, any, onSet }: { names: string[]; value: string; any: boolean; onSet: (who: string | null) => void }) {
  const [t, setT] = useState(value);
  return (
    <form className="kb-quick-form" onSubmit={(e) => { e.preventDefault(); if (t.trim()) onSet(t.trim()); }}>
      <label className="kb-menu-label">Who<input value={t} maxLength={NAME_MAX} placeholder="A name, then Enter" onFocus={(e) => e.currentTarget.select()} onChange={(e) => setT(e.target.value)} /></label>
      {names.map((n) => (
        <button key={n} type="button" className="kb-item" aria-pressed={n === value} onClick={() => onSet(n)}>
          <UserRound size={14} />{n}{n === value && <Check size={14} className="kb-on" />}
        </button>
      ))}
      <button type="button" className="kb-item" disabled={!any} onClick={() => onSet(null)}><X size={14} /> Nobody</button>
    </form>
  );
}
type Drop = { columnId: string; index: number };
/** What a card holds, as one small icon in its counts row: the tooltip and the screen reader's words say it whole. */
const Holds = ({ Icon, said, n, className }: { Icon: typeof Tag; said: string; n?: string | number; className?: string }) => (
  <span role="img" aria-label={said} title={said} className={className}><Icon size={13} aria-hidden="true" />{n !== undefined && <> {n}</>}</span>
);
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Focus a card once the board shows it where it now is. */
const focusCard = (id: string) => requestAnimationFrame(() => {
  const el = document.querySelector<HTMLElement>(`[data-card="${id}"]`);
  el?.focus();
  el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
});

/** A card's title edited where it stands: Enter or leaving saves, Escape puts it back. */
function TitleField({ value, onSave, onDone }: { value: string; onSave: (v: string) => void; onDone: () => void }) {
  const [text, setText] = useState(value);
  const done = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const t = text.trim();
    if (save && t && t !== value) onSave(t);
    onDone();
  };
  return (
    <textarea className="kb-title-field" autoFocus rows={1} maxLength={500} value={text} aria-label="Card title"
      onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value)} onBlur={() => finish(true)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      }} />
  );
}

/** "+ Add card", then a field: Enter adds and stays open for the next one, Escape closes. */
function AddCard({ onAdd }: { onAdd: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false); // Esc: a blur fired while the field closes must not add the old text
  if (!open) return <button ref={button} type="button" className="kb-add" onClick={() => setOpen(true)}><Plus size={14} /> Add card</button>;
  const close = (refocus: boolean) => {
    setText('');
    setOpen(false);
    if (refocus) requestAnimationFrame(() => button.current?.focus());
  };
  // The new card as it will look: a card's surface and title type, the box growing with the title.
  return (
    <div className="kb-add-form">
    <textarea className="kb-add-field" autoFocus rows={1} maxLength={500} value={text} placeholder="Card title" aria-label="New card title"
      onChange={(e) => setText(e.target.value)} onInput={(e) => grow(e.currentTarget)}
      onBlur={() => { if (cancelled.current) { cancelled.current = false; return; } if (text.trim()) onAdd(text.trim()); close(false); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); if (text.trim()) onAdd(text.trim()); setText(''); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelled.current = true; close(true); }
      }} />
    <small className="kb-field-hint">Enter to add · Esc to close</small>
    </div>
  );
}

/** A box that grows with its text where the browser has no `field-sizing: content` (Firefox, older Safari). */
const grow = (t: HTMLTextAreaElement) => {
  if (CSS.supports('field-sizing', 'content')) return;
  t.style.height = 'auto';
  t.style.height = `${t.scrollHeight + 2}px`;
};

/** "+ Add column" at the end of the board, then a field: Enter adds it, Escape closes. */
function AddColumn({ onAdd }: { onAdd: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="kb-new-col" onClick={() => setOpen(true)}><Plus size={14} /> Add column</button>;
  // The new column as it will look: a column's head, its name in the head's type, the box growing with the name.
  return (
    <div className="kb-new-col-form">
      <span className="kb-dot" aria-hidden="true" />
      <NameField value="" label="New column name" placeholder="Column name" className="kb-new-col-field" autoFocus onSave={onAdd} onDone={() => setOpen(false)} />
      <small className="kb-field-hint">Enter to add · Esc to close</small>
    </div>
  );
}

export default function Kanban({ ws, board, title, open, find, onFind, onOp, onMany, onAskDelete, onOpenCard }: {
  ws: string; board: Board; title: string; open: string | null; find: Search; onFind: (s: Search) => void;
  /** Changes to cards as one, with Undo in the toast (App): an archive, the selection bar's. `said`: what the toast says. */
  onOp: (op: Op) => void; onMany: (ops: Op[], said: string) => void; onAskDelete: (what: Doomed) => void; onOpenCard: (id: string, comment?: boolean) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null); // the card whose title is being edited
  const [renaming, setRenaming] = useState<string | null>(null); // the column whose name is being edited
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [moved, setMoved] = useState(''); // a keyboard move, said to a screen reader
  const [drop, setDrop] = useState<Drop | null>(null);
  const dragId = useRef<string | null>(null); // set at once on dragstart; `dragging` follows a frame later, so the drag image is not faded
  const pop = useRef<HTMLDivElement>(null);
  const day = today();
  // ---------- The filter bar: what is on screen ----------
  const finding = searching(find);
  const added = useRef(new Set<string>()); // cards and columns added here while finding: shown, though they may not match
  const shows = (c: Card) => !finding || added.current.has(c.id) || matches(c, find, day, board.key);
  // Columns picked: only those show, and those added here meanwhile (Alt + left and right move a card among them).
  const shownCols = find.columnIds?.length ? board.columns.filter((c) => find.columnIds!.includes(c.id) || added.current.has(c.id)) : board.columns;
  const columns = shownCols.map((col) => ({ col, cards: cardsIn(board, col.id).filter(shows) }));
  const total = board.cards.length;
  const matched = columns.reduce((n, c) => n + c.cards.length, 0);
  // A new search brings the first column with a match into view: matches past the right edge are not missed.
  const firstHit = finding ? columns.find((c) => c.cards.length)?.col.id : undefined;
  useEffect(() => {
    if (firstHit) document.querySelector(`[data-column="${firstHit}"]`)?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [JSON.stringify(find)]); // eslint-disable-line react-hooks/exhaustive-deps
  // An edge where more columns lie past the view fades out (kanban.css), so a cut column reads as "scroll for more".
  const cols = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = cols.current;
    if (!el) return;
    const edges = () => { // a column cut by an edge, not the scroll position: a phone snaps the first column a little in
      const box = el.getBoundingClientRect(), first = el.firstElementChild?.getBoundingClientRect(), last = el.lastElementChild?.getBoundingClientRect();
      el.toggleAttribute('data-more-left', !!first && first.left < box.left - 1);
      el.toggleAttribute('data-more-right', !!last && last.right > box.right + 1);
    };
    // Scrolling: the wheel goes up and down only (Alessio); a trackpad's sideways swipe and Shift + wheel move the board
    // sideways, over a card too (kanban.css lets them pass the columns). Nothing to do here.
    // The same up and down, in each column: its list fades where more cards lie past its top or its foot.
    const lists = [...el.querySelectorAll<HTMLElement>('.kb-cards')];
    const ends = () => { for (const l of lists) { l.toggleAttribute('data-more-up', l.scrollTop > 1); l.toggleAttribute('data-more-down', l.scrollTop + l.clientHeight < l.scrollHeight - 1); } };
    edges(); ends();
    el.addEventListener('scroll', edges, { passive: true });
    for (const l of lists) l.addEventListener('scroll', ends, { passive: true });
    const seen = new ResizeObserver(() => { edges(); ends(); });
    seen.observe(el);
    for (const c of el.children) seen.observe(c);
    for (const l of lists) { seen.observe(l); for (const c of l.children) seen.observe(c); }
    return () => { el.removeEventListener('scroll', edges); for (const l of lists) l.removeEventListener('scroll', ends); seen.disconnect(); };
  }, [columns.length, matched, board.cards.length]);
  /** A place among a column's shown cards as a place among all its cards (some hidden by the find bar): before the same card, or right after the last shown one. */
  const realIndex = (columnId: string, at: number, moving: string) => {
    const all = cardsIn(board, columnId).filter((c) => c.id !== moving);
    const seen = all.filter(shows);
    return at < seen.length ? all.indexOf(seen[at]) : seen.length ? all.indexOf(seen.at(-1)!) + 1 : all.length;
  };

  // ---------- Several cards selected (Shift or Ctrl + click, Space, a long press on a phone): the selection bar acts on them ----------
  // Only cards on screen stay selected: one a filter hides, or archived, or gone, leaves the selection for good.
  const [picked, setPicked] = useState<string[]>([]);
  const onScreen = columns.flatMap((c) => c.cards);
  const selCards = onScreen.filter((c) => picked.includes(c.id)); // in board order: columns left to right, cards top to bottom
  useEffect(() => { if (selCards.length !== picked.length) setPicked(selCards.map((c) => c.id)); }, [selCards.length, picked.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const select = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  useEffect(() => {
    if (!picked.length) return;
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || pop.current?.matches(':popover-open') || (e.target as HTMLElement).closest('input, textarea, dialog, .pick-panel, .pop-panel')) return;
      setPicked([]);
    };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [picked.length]);
  const press = useRef<{ id: string; timer: number; fired: boolean } | null>(null); // a long press on a phone
  const touch = useRef(false); // the last click came from a finger: with cards selected, a tap selects
  const unpress = () => { if (press.current && !press.current.fired) { clearTimeout(press.current.timer); press.current = null; } };

  // ---------- The menu: one popover of the browser's own (Escape and a click outside close it), placed by its button ----------
  const shown = useRef<Menu | null>(null); // the menu last opened: a board change alone never opens it again
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el || !menu) return;
    if (shown.current !== menu) { shown.current = menu; if (!el.matches(':popover-open')) el.showPopover(); }
    // "Move to" closes the menu and changes the board in one go; the close's toggle event comes after this effect
    if (!el.matches(':popover-open')) return;
    if (placed.current === menu) return; // placed once per opening: a pick inside it never moves the rows under the pointer
    placed.current = menu;
    const r = menu.from.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
    el.style.top = `${r.bottom + 4 + h <= innerHeight - 8 ? r.bottom + 4 : Math.max(8, r.top - 4 - h)}px`;
    // a phone's keyboard would hide the labels: there the find field waits for a tap
    if (!el.contains(document.activeElement)) el.querySelector<HTMLElement>(matchMedia('(pointer: coarse)').matches ? 'input:not(.lb-find), button, select' : 'input, button, select')?.focus();
  }, [menu, board]);
  const placed = useRef<Menu | null>(null);
  // A click on the button of the menu that is open: the click outside closed it just before, so it is not opened again.
  const closed = useRef({ id: '', at: 0 });
  const openMenu = (kind: Menu['kind'], id: string, from: HTMLElement, ids?: string[], bulk = false) => {
    if (closed.current.id === `${kind}:${id}` && performance.now() - closed.current.at < 400) return;
    setMenu({ kind, id, from, ids, bulk });
  };
  const closeMenu = () => { if (pop.current?.matches(':popover-open')) pop.current.hidePopover(); };
  const menuCard = menu?.kind === 'card' ? board.cards.find((c) => c.id === menu.id) : undefined;
  const menuCol = menu?.kind === 'column' ? board.columns.find((c) => c.id === menu.id) : undefined;
  // A quick edit's cards: those still on the board.
  const quick = menu && menu.ids ? board.cards.filter((c) => menu.ids!.includes(c.id)) : [];
  /**
   * Change the cards of a quick edit, each as `fields` says (null: that card is left as it is). One card's change goes as
   * itself, its activity says it; the selection's go as one, with Undo.
   */
  const setCards = (cards: Card[], fields: (c: Card) => CardFields | null, said: string, bulk = !!menu?.bulk) => {
    const ops = cards.flatMap((c): Op[] => { const f = fields(c); return f ? [{ kind: 'card', cardId: c.id, ...f }] : []; });
    if (!ops.length) return;
    if (bulk) onMany(ops, said); else ops.forEach(onOp);
  };
  /** The label picker (Labels.tsx) for the cards of a quick edit: a label off when every one has it, else on each that lacks it. */
  const labelItems = (cards: Card[]) => (
    <LabelList board={board} cards={cards} menu onPick={(l: Label) => {
      const n = cards.filter((c) => c.labelIds.includes(l.id)).length, off = n === cards.length;
      const next = new Map(pickLabel(board, cards, l.id).map((x) => [x.cardId, x.labelIds]));
      setCards(cards, (c) => (next.has(c.id) ? { labelIds: next.get(c.id)! } : null), `${off ? 'Took' : 'Put'} ${l.name} ${off ? 'off' : 'on'} ${cardsWord(off ? n : cards.length - n)}`);
    }} />
  );
  /** One value the cards share (their due date, who), else ''. */
  const same = (cards: Card[], k: 'due' | 'who') => (cards.length && cards.every((c) => c[k] === cards[0][k]) ? cards[0][k] ?? '' : '');
  const archive = (cards: Card[]) => onMany(cards.map((c) => ({ kind: 'archiveCard', cardId: c.id })), cards.length === 1 ? `Archived ${cards[0].title}` : `Archived ${cardsWord(cards.length)}`);

  const moveCard = (card: Card, columnId: string, index?: number) => { onOp({ kind: 'card', cardId: card.id, columnId, index: index === undefined ? undefined : realIndex(columnId, index, card.id) }); focusCard(card.id); };
  const askDeleteColumn = (col: Column) => {
    const n = cardsIn(board, col.id).length;
    // An empty column goes at once: nothing is lost. One with cards is never deleted: the dialog says why.
    if (n) onAskDelete({ kind: 'column', column: col.id, name: col.name, cards: n });
    else onOp({ kind: 'deleteColumn', columnId: col.id });
  };

  // ---------- Keys on a focused card ----------
  const cardKey = (e: KeyboardEvent<HTMLElement>, card: Card) => {
    if (e.target !== e.currentTarget) return;
    const ci = shownCols.findIndex((c) => c.id === card.columnId);
    const list = cardsIn(board, card.columnId).filter(shows);
    const i = list.indexOf(card);
    if (e.key === 'Enter') { e.preventDefault(); onOpenCard(card.id); return; }
    if (e.key === 'Delete') { e.preventDefault(); archive([card]); return; }
    if (e.key === ' ') { e.preventDefault(); select(card.id); return; }
    const q = !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey ? QUICK_KEYS[e.key.toLowerCase()] : undefined;
    if (q) {
      e.preventDefault();
      openMenu(q, card.id, e.currentTarget.querySelector<HTMLElement>(`[data-quick="${q}"]`) ?? e.currentTarget, [card.id]);
      return;
    }
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      openMenu('card', card.id, e.currentTarget.querySelector<HTMLElement>('.kb-more') ?? e.currentTarget);
      return;
    }
    if (!e.altKey) return;
    const to = e.key === 'ArrowUp' && i > 0 ? [card.columnId, i - 1]
      : e.key === 'ArrowDown' && i < list.length - 1 ? [card.columnId, i + 1]
        : e.key === 'ArrowLeft' && ci > 0 ? [shownCols[ci - 1].id, i]
          : e.key === 'ArrowRight' && ci >= 0 && ci < shownCols.length - 1 ? [shownCols[ci + 1].id, i] : null;
    if (!to) return;
    e.preventDefault();
    const n = cardsIn(board, to[0] as string).filter((c) => c.id !== card.id && shows(c)).length + 1;
    setMoved(`Moved to ${board.columns.find((c) => c.id === to[0])?.name}, ${Math.min(to[1] as number, n - 1) + 1} of ${n}`);
    moveCard(card, to[0] as string, to[1] as number);
  };

  // ---------- Drag and drop (the browser's own): the place is worked out from the pointer against the cards' middles ----------
  const indexAt = (e: DragEvent<HTMLElement>) => {
    const others = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-card]')].filter((el) => el.dataset.card !== dragId.current);
    const i = others.findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    return i < 0 ? others.length : i;
  };
  const dragOver = (e: DragEvent<HTMLElement>, col: Column) => {
    if (!dragId.current) return; // a file or some text: not ours
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const index = indexAt(e);
    if (drop?.columnId !== col.id || drop.index !== index) setDrop({ columnId: col.id, index });
  };
  const endDrag = () => { dragId.current = null; setDragging(null); setDrop(null); };
  const dropOn = (e: DragEvent<HTMLElement>, col: Column) => {
    const card = board.cards.find((c) => c.id === dragId.current);
    if (!card) return;
    e.preventDefault();
    const index = realIndex(col.id, indexAt(e), card.id);
    const same = card.columnId === col.id && cardsIn(board, col.id).indexOf(card) === index;
    endDrag();
    if (!same) onOp({ kind: 'card', cardId: card.id, columnId: col.id, index });
  };

  const cardView = (card: Card, mark: '' | ' drop-before' | ' drop-after') => {
    const labels = labelsOf(board, card.labelIds);
    const items = card.checklists.flatMap((c) => c.items);
    const done = items.filter((i) => i.done).length;
    const late = items.some((i) => isLate(i, day));
    const files = card.attachments?.length ?? 0;
    const cover = card.cover ? card.attachments?.find((a) => a.id === card.cover) : undefined;
    const agents = agentsOn(card);
    const agentNames = agents.map((a) => AGENTS[a].name).join(', ');
    const on = picked.includes(card.id);
    const desc = card.description.trim() !== '';
    const ref = cardRef(board, card);
    const quickBtn = (kind: 'labels' | 'due' | 'who', Icon: typeof Tag, name: string, key: string) => (
      // Out of the Tab order (the card's keys reach them), shown only on hover or focus (kanban.css).
      <button type="button" tabIndex={-1} data-quick={kind} aria-label={name} title={`${name} (${key})`} aria-haspopup="menu" aria-expanded={menu?.kind === kind && menu.id === card.id}
        onClick={(e) => { e.stopPropagation(); openMenu(kind, card.id, e.currentTarget, [card.id]); }}><Icon size={14} /></button>
    );
    return (
      <article key={card.id} data-card={card.id} tabIndex={0} draggable={editing !== card.id} aria-label={on ? `${card.title}, selected` : card.title}
        aria-keyshortcuts="Enter Space Delete L D W Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
        aria-current={open === card.id || undefined}
        className={`kb-card${cover ? ' has-cover' : ''}${dragging === card.id ? ' dragging' : ''}${open === card.id ? ' open' : ''}${on ? ' selected' : ''}${mark}`}
        onPointerDown={(e) => {
          touch.current = e.pointerType === 'touch';
          if (!touch.current || editing === card.id) return;
          const p = { id: card.id, fired: false, timer: 0 };
          p.timer = window.setTimeout(() => { p.fired = true; select(card.id); }, 500);
          press.current = p;
        }}
        onPointerUp={unpress} onPointerCancel={unpress} onPointerLeave={unpress}
        onContextMenu={(e) => { if (touch.current) e.preventDefault(); }} // a long press selects; no menu of the browser's own
        onClick={(e) => {
          if (press.current?.fired) { press.current = null; return; } // the long press that selected it
          if (editing === card.id) return;
          if (e.shiftKey || e.ctrlKey || e.metaKey || (touch.current && picked.length)) { e.preventDefault(); select(card.id); return; }
          onOpenCard(card.id);
        }} onKeyDown={(e) => cardKey(e, card)}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', card.title);
          dragId.current = card.id;
          requestAnimationFrame(() => setDragging(dragId.current));
        }}
        onDragEnd={endDrag}>
        {cover && <FileImg ws={ws} board={board.id} card={card.id} a={cover} className="kb-cover" />}
        {ref && <span className="kb-num">{ref}</span>}
        {editing === card.id
          ? <TitleField value={card.title} onSave={(t) => onOp({ kind: 'card', cardId: card.id, title: t })} onDone={() => { setEditing(null); focusCard(card.id); }} />
          : <h3 className="kb-title">{card.title}</h3>}
        <button type="button" className="kb-more" aria-label="Card menu" aria-haspopup="menu" aria-expanded={menu?.id === card.id}
          onClick={(e) => { e.stopPropagation(); openMenu('card', card.id, e.currentTarget); }}><Ellipsis size={15} /></button>
        {labels.length > 0 && (
          <div className="kb-labels">{labels.map((l) => <span key={l.id} className="kb-label chip" style={{ '--a': l.color } as CSSProperties}>{l.name}</span>)}</div>
        )}
        {card.due && <div className="kb-due">{dueText(card.due)}</div>}
        {(desc || card.comments.length > 0 || items.length > 0 || files > 0 || agents.length > 0) && (
          <div className="kb-counts">
            {desc && <Holds Icon={TextAlignStart} said="Has a description" />}
            {card.comments.length > 0 && <Holds Icon={MessageSquare} said={many(card.comments.length, 'comment')} n={card.comments.length} />}
            {files > 0 && <Holds Icon={Paperclip} said={many(files, 'attachment')} n={files} />}
            {items.length > 0 && <Holds Icon={ListChecks} said={`Checklist: ${done} of ${items.length} done${late ? ', an item is late' : ''}`} n={`${done}/${items.length}`} className={late ? 'late' : done === items.length ? 'all' : ''} />}
            {agents.length > 0 && (
              <span className="kb-agents" role="img" aria-label={`Agents: ${agentNames}`} title={`Worked on by ${agentNames}`}>
                {agents.slice(0, 3).map((a) => <i key={a}><AgentMark agent={a} size={11} mono /></i>)}
                {agents.length > 3 && <i className="more">+{agents.length - 3}</i>}
              </span>
            )}
          </div>
        )}
        {editing !== card.id && (
          <div className="kb-quick" role="group" aria-label="Quick edit">
            {quickBtn('labels', Tag, 'Labels', 'L')}{quickBtn('due', CalendarDays, 'Due date', 'D')}{quickBtn('who', UserRound, 'Who', 'W')}
          </div>
        )}
      </article>
    );
  };

  return (
    <section className="kanban" aria-label={title}>
      <div className="kb-head view-bar">
        <h1 className="kb-board-title view-title">{title}</h1>
        <span className="kb-total view-meta" role="status">{countText(matched, total, finding)}</span>
        <span className="sr-only" role="status">{moved}</span>
        <span className="sr-only" role="status">{selCards.length ? `${selCards.length} selected. The selection bar is at the foot of the board; Escape clears it.` : ''}</span>
        <FilterBar board={board} filter={find} onFilter={onFind} onClear={() => added.current.clear()} />
      </div>
      <div className="kb-cols" ref={cols}>
        {columns.map(({ col, cards }) => {
          const others = cards.filter((c) => c.id !== dragging);
          const here = drop?.columnId === col.id ? drop.index : -1;
          const mark = (c: Card) => (here < 0 ? '' : others[here]?.id === c.id ? ' drop-before' : here === others.length && others.at(-1)?.id === c.id ? ' drop-after' : '') as '' | ' drop-before' | ' drop-after';
          return (
            <div key={col.id} data-column={col.id} className={`kb-col${here >= 0 && !others.length ? ' drop-empty' : ''}`}
              onDragOver={(e) => dragOver(e, col)} onDrop={(e) => dropOn(e, col)}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop((d) => (d?.columnId === col.id ? null : d)); }}>
              <header className="kb-col-head">
                <i className="kb-dot" style={{ background: col.color }} aria-hidden="true" />
                {renaming === col.id
                  ? <NameField value={col.name} label="Column name" className="kb-col-field" autoFocus onSave={(n) => onOp({ kind: 'column', columnId: col.id, name: n })} onDone={() => setRenaming(null)} />
                  : <button type="button" className="kb-col-name" title={`${col.name}: click to rename`} onClick={() => setRenaming(col.id)}>{col.name}</button>}
                <span className="kb-count" aria-label={`${cards.length} cards`}>{cards.length}</span>
                <button type="button" className="kb-more" aria-label={`${col.name} column menu`} aria-haspopup="menu" aria-expanded={menu?.id === col.id}
                  onClick={(e) => openMenu('column', col.id, e.currentTarget)}><Ellipsis size={15} /></button>
              </header>
              <div className="kb-cards">{cards.map((c) => cardView(c, mark(c)))}</div>
              <AddCard onAdd={(t) => {
                const id = newId();
                if (finding) added.current.add(id);
                onOp({ kind: 'addCard', columnId: col.id, title: t, id });
                requestAnimationFrame(() => { const el = document.querySelector(`[data-column="${col.id}"] .kb-cards`); if (el) el.scrollTop = el.scrollHeight; });
              }} />
            </div>
          );
        })}
        <div className="kb-col kb-col-new"><AddColumn onAdd={(name) => {
          const id = newId();
          if (finding) added.current.add(id);
          onOp({ kind: 'addColumn', name, id });
        }} /></div>
      </div>

      <div ref={pop} popover="auto" className={`kb-menu${menu?.kind === 'due' || menu?.kind === 'who' ? ' kb-quick-menu' : ''}`}
        role={menu?.kind === 'due' || menu?.kind === 'who' ? 'dialog' : 'menu'}
        aria-label={menuCard ? 'Card' : menuCol ? `${menuCol.name} column` : menu?.kind === 'labels' ? 'Labels' : menu?.kind === 'due' ? 'Due date' : menu?.kind === 'who' ? 'Who' : 'Menu'}
        onToggle={(e) => {
          if (e.newState !== 'closed') return;
          const from = menu?.from;
          closed.current = { id: `${menu?.kind}:${menu?.id ?? ''}`, at: performance.now() };
          setMenu(null);
          const a = document.activeElement;
          if (from?.isConnected && (!a || a === document.body || pop.current?.contains(a))) from.focus();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); return; }
          moveFocus(e, [...e.currentTarget.querySelectorAll<HTMLElement>('.kb-item:not(:disabled), .kb-move button, .lb-find, button.lb-pick')]); // Up and Down through the menu
        }}>
        {menuCard && (
          <>
            <button type="button" role="menuitem" className="kb-item" onClick={() => { closeMenu(); setEditing(menuCard.id); }}><Pencil size={14} /> Edit title</button>
            <button type="button" role="menuitem" className="kb-item" onClick={() => { closeMenu(); onOpenCard(menuCard.id, true); }}><MessageSquare size={14} /> Comment</button>
            {/* the due date and who, as the card's quick buttons give them (the only way on a phone, which has no hover) */}
            <button type="button" role="menuitem" className="kb-item" onClick={() => openMenu('due', menuCard.id, menu!.from, [menuCard.id])}><CalendarDays size={14} /> Due date…</button>
            <button type="button" role="menuitem" className="kb-item" onClick={() => openMenu('who', menuCard.id, menu!.from, [menuCard.id])}><UserRound size={14} /> Who…</button>
            {labelItems([menuCard])}
            <div className="kb-move">Move to
              <Pick label="Move to" value={menuCard.columnId} groups={[{ options: board.columns.map((c) => ({ value: c.id, label: c.name, dot: c.color })) }]}
                onPick={(v) => { closeMenu(); moveCard(menuCard, v); }} />
            </div>
            <button type="button" role="menuitem" className="kb-item kb-archive" aria-keyshortcuts="Delete"
              onClick={() => { closeMenu(); archive([menuCard]); }}><Archive size={14} /> Archive card</button>
          </>
        )}
        {menu?.kind === 'labels' && quick.length > 0 && labelItems(quick)}
        {menu?.kind === 'due' && quick.length > 0 && (
          <DueFields key={menu.id} value={same(quick, 'due')} any={quick.some((c) => c.due)}
            onSet={(d) => { closeMenu(); setCards(quick, (c) => ((c.due ?? null) === d ? null : { due: d }), d ? `Due ${dueText(d).slice(4)} on ${cardsWord(quick.length)}` : `Took the due date off ${cardsWord(quick.length)}`); }} />
        )}
        {menu?.kind === 'who' && quick.length > 0 && (
          <WhoFields key={menu.id} names={people(board)} value={same(quick, 'who')} any={quick.some((c) => c.who)}
            onSet={(who) => { closeMenu(); setCards(quick, (c) => ((c.who ?? null) === who ? null : { who }), who ? `Gave ${cardsWord(quick.length)} to ${who}` : `Took ${cardsWord(quick.length)} off their person`); }} />
        )}
        {menuCol && (() => {
          const at = board.columns.indexOf(menuCol);
          return (
            <>
              <button type="button" role="menuitem" className="kb-item" onClick={() => { closeMenu(); setRenaming(menuCol.id); }}><Pencil size={14} /> Rename</button>
              <button type="button" role="menuitem" className="kb-item" disabled={at === 0} onClick={() => onOp({ kind: 'column', columnId: menuCol.id, index: at - 1 })}><ArrowLeft size={14} /> Move left</button>
              <button type="button" role="menuitem" className="kb-item" disabled={at === board.columns.length - 1} onClick={() => onOp({ kind: 'column', columnId: menuCol.id, index: at + 1 })}><ArrowRight size={14} /> Move right</button>
              <button type="button" role="menuitem" className="kb-item danger" onClick={() => { closeMenu(); askDeleteColumn(menuCol); }}><Trash2 size={14} /> Delete column</button>
            </>
          );
        })()}
      </div>

      {selCards.length > 0 && (
        <div className="kb-selbar" role="region" aria-label="Selected cards">
          <b className="kb-sel-n">{selCards.length}<span> selected</span></b>
          <Pick label="Move to" placeholder="Move to" className="kb-sel-move" groups={[{ options: board.columns.map((c) => ({ value: c.id, label: c.name, dot: c.color })) }]}
            onPick={(v) => {
              const moving = selCards.filter((c) => c.columnId !== v);
              setCards(moving, () => ({ columnId: v }), `Moved ${cardsWord(moving.length)} to ${board.columns.find((c) => c.id === v)?.name}`, true);
            }} />
          {([['labels', Tag, 'Labels'], ['who', UserRound, 'Who'], ['due', CalendarDays, 'Due']] as const).map(([kind, Icon, name]) => (
            <button key={kind} type="button" className="ghost small" aria-haspopup={kind === 'labels' ? 'menu' : 'dialog'} aria-expanded={menu?.kind === kind && menu.bulk === true}
              aria-label={name} title={name} onClick={(e) => openMenu(kind, 'selection', e.currentTarget, selCards.map((c) => c.id), true)}><Icon size={14} /><span>{name}</span></button>
          ))}
          <button type="button" className="ghost small" aria-label="Archive" title="Archive" onClick={() => archive(selCards)}><Archive size={14} /><span>Archive</span></button>
          <button type="button" className="ghost icon small kb-sel-clear" aria-label="Clear the selection" aria-keyshortcuts="Escape" title="Clear the selection (Esc)" onClick={() => setPicked([])}><X size={14} /></button>
        </div>
      )}
    </section>
  );
}
