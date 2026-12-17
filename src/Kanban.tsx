// The Kanban: the board's columns side by side, its cards stacked in them, over the dot grid.
// A click on a card (or Enter) opens it in a window over the board (CardWindow.tsx); "Comment" in its menu opens it with the
// comment box ready. Cards are added, renamed ("Edit title" in the
// card menu edits it where it stands), labelled, moved (drag and drop, Alt + arrow keys, or "Move to" in the card menu) and
// deleted; columns are added, renamed, moved and deleted when empty.
// The find bar above the columns (F) shows only the cards that match the words typed, labels, people and due dates
// picked; the counts are of those. It is kept for this view in this tab (sessionStorage), never in the workspace file.
// Every change is an Op (src/model.ts): App applies it at once and sends it to the server, whose answer wins.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, Ellipsis, ListChecks, MessageSquare, Paperclip, Pencil, Plus, SearchIcon, Trash2, X } from 'lucide-react';
import { NameField, type Doomed } from './BoardMenu.tsx';
import { FileImg } from './CardWindow.tsx';
import { FilterPick } from './Dashboard.tsx';
import { Pick } from './Pick.tsx';
import { DUES, matches, people, searching, type Due, type Search } from './dashboard.ts';
import { cardsIn, isLate, labelsOf, newId, today, toggledLabels, type Board, type Card, type Column, type Label, type Op } from './model.ts';
import './kanban.css';

/** "Due 20 Dec 2026": day, month, year, in English words. */
export const dueText = (d: string) => `Due ${new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;

type Menu = { kind: 'card' | 'column'; id: string; from: HTMLElement };
type Drop = { columnId: string; index: number };
const GROUPS: [Label['group'], string][] = [['priority', 'Priority'], ['type', 'Type'], ['phase', 'Phase'], ['other', 'Other']];

/** The find bar of each Kanban view, kept in this tab: a reload keeps it, a new tab or tomorrow opens on every card. */
const searchKey = (view: string) => `buildplan:find:${view}`;
const readSearch = (view: string): Search => { try { return JSON.parse(sessionStorage.getItem(searchKey(view)) ?? '{}') ?? {}; } catch { return {}; } };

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

export default function Kanban({ ws, board, view, title, open, onOp, onAskDelete, onOpenCard }: {
  ws: string; board: Board; view: string; title: string; open: string | null; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void; onOpenCard: (id: string, comment?: boolean) => void;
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
  // ---------- The find bar: what is on screen ----------
  const [kept, setFindRaw] = useState(() => readSearch(view));
  // A label deleted since is no longer looked for: an id left behind would hide every card.
  const live = kept.labelIds?.filter((id) => board.labels.some((l) => l.id === id));
  const find = live && live.length !== kept.labelIds!.length ? { ...kept, labelIds: live } : kept;
  const setFind = (s: Search) => {
    setFindRaw(s);
    try { if (searching(s)) sessionStorage.setItem(searchKey(view), JSON.stringify(s)); else sessionStorage.removeItem(searchKey(view)); } catch { /* storage blocked */ }
  };
  const finding = searching(find);
  const added = useRef(new Set<string>()); // cards added here while finding: shown, though they may not match
  const shows = (c: Card) => !finding || added.current.has(c.id) || matches(c, find, day);
  const toggle = <K extends 'labelIds' | 'who' | 'due'>(k: K, v: string) => {
    const list = (find[k] ?? []) as string[];
    setFind({ ...find, [k]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] });
  };
  const columns = board.columns.map((col) => ({ col, cards: cardsIn(board, col.id).filter(shows) }));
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
    // A plain mouse wheel over the board moves it sideways, unless the column under the pointer still has cards to scroll
    // that way. A trackpad's sideways swipe and Shift + wheel are the browser's own (kanban.css lets them pass the columns).
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || !e.deltaY || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || el.scrollWidth <= el.clientWidth) return;
      const at = e.target as Element;
      if (at.closest('textarea, input, [popover]')) return;
      const list = at.closest('.kb-cards');
      if (list && (e.deltaY > 0 ? list.scrollTop + list.clientHeight < list.scrollHeight - 1 : list.scrollTop > 0)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    };
    edges();
    el.addEventListener('scroll', edges, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false });
    const seen = new ResizeObserver(edges);
    seen.observe(el);
    for (const c of el.children) seen.observe(c);
    return () => { el.removeEventListener('scroll', edges); el.removeEventListener('wheel', wheel); seen.disconnect(); };
  }, [board.columns.length, matched]);
  /** A place among a column's shown cards as a place among all its cards (some hidden by the find bar): before the same card, or right after the last shown one. */
  const realIndex = (columnId: string, at: number, moving: string) => {
    const all = cardsIn(board, columnId).filter((c) => c.id !== moving);
    const seen = all.filter(shows);
    return at < seen.length ? all.indexOf(seen[at]) : seen.length ? all.indexOf(seen.at(-1)!) + 1 : all.length;
  };

  // ---------- The menu: one popover of the browser's own (Escape and a click outside close it), placed by its button ----------
  const shown = useRef<Menu | null>(null); // the menu last opened: a board change alone never opens it again
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el || !menu) return;
    if (shown.current !== menu) { shown.current = menu; if (!el.matches(':popover-open')) el.showPopover(); }
    // "Move to" closes the menu and changes the board in one go; the close's toggle event comes after this effect
    if (!el.matches(':popover-open')) return;
    const r = menu.from.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
    el.style.top = `${r.bottom + 4 + h <= innerHeight - 8 ? r.bottom + 4 : Math.max(8, r.top - 4 - h)}px`;
    if (!el.contains(document.activeElement)) el.querySelector<HTMLElement>('button, select')?.focus();
  }, [menu, board]);
  // A click on the button of the menu that is open: the click outside closed it just before, so it is not opened again.
  const closed = useRef({ id: '', at: 0 });
  const openMenu = (kind: Menu['kind'], id: string, from: HTMLElement) => {
    if (closed.current.id === id && performance.now() - closed.current.at < 400) return;
    setMenu({ kind, id, from });
  };
  const closeMenu = () => { if (pop.current?.matches(':popover-open')) pop.current.hidePopover(); };
  const menuCard = menu?.kind === 'card' ? board.cards.find((c) => c.id === menu.id) : undefined;
  const menuCol = menu?.kind === 'column' ? board.columns.find((c) => c.id === menu.id) : undefined;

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
    const ci = board.columns.findIndex((c) => c.id === card.columnId);
    const list = cardsIn(board, card.columnId).filter(shows);
    const i = list.indexOf(card);
    if (e.key === 'Enter') { e.preventDefault(); onOpenCard(card.id); return; }
    if (e.key === 'Delete') { e.preventDefault(); onAskDelete({ kind: 'card', card: card.id, name: card.title }); return; }
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      openMenu('card', card.id, e.currentTarget.querySelector<HTMLElement>('.kb-more') ?? e.currentTarget);
      return;
    }
    if (!e.altKey) return;
    const to = e.key === 'ArrowUp' && i > 0 ? [card.columnId, i - 1]
      : e.key === 'ArrowDown' && i < list.length - 1 ? [card.columnId, i + 1]
        : e.key === 'ArrowLeft' && ci > 0 ? [board.columns[ci - 1].id, i]
          : e.key === 'ArrowRight' && ci < board.columns.length - 1 ? [board.columns[ci + 1].id, i] : null;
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
    return (
      <article key={card.id} data-card={card.id} tabIndex={0} draggable={editing !== card.id} aria-label={card.title}
        aria-keyshortcuts="Enter Delete Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight"
        aria-current={open === card.id || undefined}
        className={`kb-card${cover ? ' has-cover' : ''}${dragging === card.id ? ' dragging' : ''}${open === card.id ? ' open' : ''}${mark}`}
        onClick={() => { if (editing !== card.id) onOpenCard(card.id); }} onKeyDown={(e) => cardKey(e, card)}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', card.title);
          dragId.current = card.id;
          requestAnimationFrame(() => setDragging(dragId.current));
        }}
        onDragEnd={endDrag}>
        {cover && <FileImg ws={ws} board={board.id} card={card.id} a={cover} className="kb-cover" />}
        {editing === card.id
          ? <TitleField value={card.title} onSave={(t) => onOp({ kind: 'card', cardId: card.id, title: t })} onDone={() => { setEditing(null); focusCard(card.id); }} />
          : <h3 className="kb-title">{card.title}</h3>}
        <button type="button" className="kb-more" aria-label="Card menu" aria-haspopup="menu" aria-expanded={menu?.id === card.id}
          onClick={(e) => { e.stopPropagation(); openMenu('card', card.id, e.currentTarget); }}><Ellipsis size={15} /></button>
        {labels.length > 0 && (
          <div className="kb-labels">{labels.map((l) => <span key={l.id} className="kb-label chip" style={{ '--a': l.color } as CSSProperties}>{l.name}</span>)}</div>
        )}
        {card.due && <div className="kb-due">{dueText(card.due)}</div>}
        {(card.comments.length > 0 || items.length > 0 || files > 0) && (
          <div className="kb-counts">
            {card.comments.length > 0 && <span title="Comments"><MessageSquare size={13} aria-label="Comments" /> {card.comments.length}</span>}
            {files > 0 && <span title="Attachments"><Paperclip size={13} aria-label="Attachments" /> {files}</span>}
            {items.length > 0 && <span title={late ? 'Checklist done: an item is late' : 'Checklist done'} className={late ? 'late' : done === items.length ? 'all' : ''}><ListChecks size={13} aria-label="Checklist" /> {done}/{items.length}</span>}
          </div>
        )}
      </article>
    );
  };

  return (
    <section className="kanban" aria-label={title}>
      <div className="kb-head view-bar">
        <h1 className="kb-board-title view-title">{title}</h1>
        <span className="kb-total view-meta" role="status">{finding ? `${matched} of ${total} cards` : total === 1 ? '1 card' : `${total} cards`}</span>
        <span className="sr-only" role="status">{moved}</span>
        <div className="kb-find db-filters view-tools" role="search" aria-label="Find cards">
          <label className="kb-search">
            <SearchIcon size={14} aria-hidden="true" />
            <input type="search" value={find.text ?? ''} placeholder="Find cards" aria-label="Find cards: words in a title or description" aria-keyshortcuts="F"
              onChange={(e) => setFind({ ...find, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                e.preventDefault();
                if (find.text) setFind({ ...find, text: '' }); else e.currentTarget.blur();
              }} />
          </label>
          <FilterPick name="Labels" on={find.labelIds ?? []} onToggle={(id) => toggle('labelIds', id)}
            options={board.labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))} />
          <FilterPick name="People" on={find.who ?? []} onToggle={(id) => toggle('who', id)}
            options={[...people(board).map((p) => ({ id: p, name: p })), { id: '', name: 'Unassigned' }]} />
          <FilterPick name="Due" on={find.due ?? []} onToggle={(id) => toggle('due', id as Due)} options={DUES.map(([id, name]) => ({ id, name }))} />
          {/* always there, hidden when nothing is set: the bar never shifts under the pointer as a filter goes on or off */}
          <button type="button" className="ghost small kb-clear" hidden={!finding} onClick={() => { added.current.clear(); setFind({}); }}><X size={13} /> Clear</button>
        </div>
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
        <div className="kb-col kb-col-new"><AddColumn onAdd={(name) => onOp({ kind: 'addColumn', name, id: newId() })} /></div>
      </div>

      <div ref={pop} popover="auto" className="kb-menu" role="menu" aria-label={menuCard ? 'Card' : menuCol ? `${menuCol.name} column` : 'Menu'}
        onToggle={(e) => {
          if (e.newState !== 'closed') return;
          const from = menu?.from;
          closed.current = { id: menu?.id ?? '', at: performance.now() };
          setMenu(null);
          const a = document.activeElement;
          if (from?.isConnected && (!a || a === document.body || pop.current?.contains(a))) from.focus();
        }}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); } }}>
        {menuCard && (
          <>
            <button type="button" role="menuitem" className="kb-item" onClick={() => { closeMenu(); setEditing(menuCard.id); }}><Pencil size={14} /> Edit title</button>
            <button type="button" role="menuitem" className="kb-item" onClick={() => { closeMenu(); onOpenCard(menuCard.id, true); }}><MessageSquare size={14} /> Comment</button>
            {GROUPS.map(([group, name]) => {
              const ls = board.labels.filter((l) => l.group === group);
              if (!ls.length) return null;
              return (
                <div key={group} role="group" aria-label={name}>
                  <div className="kb-menu-label">{name}{(group === 'priority' || group === 'phase') && <span> · pick one</span>}</div>
                  {ls.map((l) => {
                    const on = menuCard.labelIds.includes(l.id);
                    return (
                      <button key={l.id} type="button" role="menuitemcheckbox" aria-checked={on} className="kb-item"
                        onClick={() => onOp({ kind: 'card', cardId: menuCard.id, labelIds: toggledLabels(board, menuCard, l.id) })}>
                        <i style={{ background: l.color }} aria-hidden="true" />{l.name}{on && <Check size={14} className="kb-on" />}
                      </button>
                    );
                  })}
                </div>
              );
            })}
            <div className="kb-move">Move to
              <Pick label="Move to" value={menuCard.columnId} groups={[{ options: board.columns.map((c) => ({ value: c.id, label: c.name, dot: c.color })) }]}
                onPick={(v) => { closeMenu(); moveCard(menuCard, v); }} />
            </div>
            <button type="button" role="menuitem" className="kb-item danger"
              onClick={() => { closeMenu(); onAskDelete({ kind: 'card', card: menuCard.id, name: menuCard.title }); }}><Trash2 size={14} /> Delete card</button>
          </>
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
    </section>
  );
}
