// The open card, as a window over the dimmed board, like Kan's and Trello's card page (App.tsx opens it).
// Left: the title, the labels as tags (a "+" opens the grouped picker), the description, the idea behind the work (plain
// text: the plan's «The idea behind the work»), the checklists, and the activity: comments and the card's change log in
// one timeline on Kan's model, then the comment box.
// Right: the card's properties (column, due date, who, hours, days, the cards it waits for, created, delete).
// It is a dialog of the browser's own: Tab stays inside, Escape, a click beside it or the close button closes it.
// Every change is an Op (src/model.ts): App applies it at once and sends it to the server, whose answer wins and carries
// the activity line the server wrote for it.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import {
  Archive, ArchiveRestore, ArrowDown, ArrowDownWideNarrow, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, ArrowUpNarrowWide, CalendarDays, Clock, Copy, Ellipsis, Globe, GripVertical, Link2,
  ListChecks, MessageSquare, Paperclip, Pencil, Plus, SquareArrowOutUpRight, Tag, Trash2, UserRound, X,
} from 'lucide-react';
import { asModal } from './Bar.tsx';
import { NameField, type Doomed } from './BoardMenu.tsx';
import { Rich } from './Chat.tsx';
import { AgentMark } from './agentMarks.tsx';
import { AGENTS, agentIn, type AgentId } from './agents.ts';
import { authorOf } from './talk.ts';
import Labels from './Labels.tsx';
import { Pick } from './Pick.tsx';
import { fileUrl, online, readMe, saveMe, showFile } from './boards.ts';
import {
  cardRef, cardsIn, daysOf, isImage, isLate, labelsOf, newId, today, waitsFor,
  type Activity as ActivityLine, type Attachment, type Board, type Card, type Checklist, type Comment, type Op,
} from './model.ts';
import './card.css';

const dayText = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** "just now", "5 minutes ago", "yesterday", then the date. */
export function ago(iso: string) {
  let v = (Date.parse(iso) - Date.now()) / 1000;
  if (Math.abs(v) < 45) return 'just now';
  for (const [unit, size] of [['second', 60], ['minute', 60], ['hour', 24], ['day', 7]] as const) {
    if (Math.abs(v) < size) return rtf.format(Math.round(v), unit);
    v /= size;
  }
  return dayText(iso);
}
const When = ({ at }: { at: string }) => <time dateTime={at} title={new Date(at).toLocaleString('en-GB')}>{ago(at)}</time>;
const focusLater = (selector: string, select = false) => requestAnimationFrame(() => {
  const el = document.querySelector<HTMLInputElement>(selector);
  el?.focus();
  if (select) el?.select();
});
/** "Codex, by OpenAI": what an agent's mark says on hover. */
const madeBy = (a: AgentId) => (AGENTS[a].maker ? `${AGENTS[a].name}, by ${AGENTS[a].maker}` : AGENTS[a].name);
/** A person's first letter in a grey circle, or an agent's mark: who wrote or changed it. */
const Face = ({ name, agent }: { name: string; agent?: AgentId }) => (agent
  ? <span className="cw-face is-agent" title={madeBy(agent)}><AgentMark agent={agent} size={15} /></span>
  : <span className="cw-face" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || '?'}</span>);

/**
 * A field edited where it stands: leaving it or Enter saves (Ctrl+Enter in a text with `newlines`), Escape puts back what
 * was there (and does not close the card). While it has the cursor it shows what is typed; otherwise the card's value.
 */
function Field({ value, onSave, label, newlines, rows, onKey, className = '', ...rest }: {
  value: string; onSave: (v: string) => void; label: string; newlines?: boolean; rows?: number; onKey?: (e: KeyboardEvent<HTMLElement>) => void;
  className?: string; placeholder?: string; maxLength?: number; type?: string; list?: string; min?: number; step?: number; autoFocus?: boolean; onBlur?: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [undo, setUndo] = useState(false);
  const props = {
    ...rest, className, 'aria-label': label, value: draft ?? value,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => {
      if (!undo && draft !== null && draft !== value) onSave(draft);
      setDraft(null);
      setUndo(false);
      rest.onBlur?.();
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      onKey?.(e);
      if (e.defaultPrevented) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(null); setUndo(true); requestAnimationFrame(() => (e.target as HTMLElement).blur()); }
      if (e.key === 'Enter' && (!newlines || e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.blur(); }
    },
  };
  return rows ? <textarea rows={rows} {...props} /> : <input {...props} />;
}

type Mark = { list: string; before: string | null }; // where a dragged item or checklist lands: before that one, or at the end (null)
type ListMenu = { list: string; item?: string; from: HTMLElement };

/**
 * One checklist: its title, done / total and a bar, its items (tick, edit, due and who, Alt+arrows or drag to move, a
 * menu to move to another checklist, make it a card or delete), and a field to add the next. Checked items can be hidden.
 */
function ChecklistView({ card, list, day, mark, dragging, onOp, onMenu, onDragStart }: {
  card: Card; list: Checklist; day: string; mark: { item?: Mark; list?: Mark }; dragging: string | null; onOp: (op: Op) => void;
  onMenu: (m: ListMenu) => void; onDragStart: (e: DragEvent<HTMLElement>, what: { item?: string; list: string }) => void;
}) {
  const [open, setOpen] = useState<string | null>(null); // the item whose due date and person are shown though empty
  const [adding, setAdding] = useState('');
  const at = { cardId: card.id, checklistId: list.id };
  const n = list.items.length;
  const done = list.items.filter((i) => i.done).length;
  const pct = n ? Math.round((done / n) * 100) : 0;
  const shown = list.hideDone ? list.items.filter((i) => !i.done) : list.items;
  const cancelled = useRef(false); // Esc then blur: the blur must not add what Esc threw away (its `adding` is still the old text)
  const add = () => {
    if (cancelled.current) { cancelled.current = false; return; }
    if (adding.trim()) onOp({ kind: 'addItem', ...at, text: adding.trim(), id: newId() });
    setAdding('');
  };
  // Alt+arrows: past the next item shown (hidden checked items are stepped over); its place in the list is where this one goes.
  const move = (e: KeyboardEvent<HTMLElement>, itemId: string, p: number) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const next = shown[e.key === 'ArrowUp' ? p - 1 : p + 1];
    if (!next) return;
    const was = (e.target as HTMLElement).className.includes('cd-tick') ? '.cd-tick' : '.cd-item-text';
    onOp({ kind: 'item', ...at, itemId, index: list.items.indexOf(next) });
    focusLater(`[data-item="${itemId}"] ${was}`);
  };
  const rest = shown.filter((i) => i.id !== dragging);
  const lineAt = (id: string) => (mark.item?.before === id ? ' drop-before' : mark.item && mark.item.before === null && rest.at(-1)?.id === id ? ' drop-after' : '');
  const listMark = mark.list?.before === list.id ? ' drop-before' : mark.list?.before === null ? ' drop-after' : '';
  return (
    <section className={`cd-list${dragging === list.id ? ' dragging' : ''}${listMark}${mark.item && !rest.length ? ' drop-empty' : ''}`} data-checklist={list.id} aria-label={`Checklist ${list.title}`}>
      <div className="cd-list-head">
        <span className="cd-grip" draggable title="Drag to move the checklist" aria-hidden="true" onDragStart={(e) => onDragStart(e, { list: list.id })}>
          <GripVertical size={14} />
        </span>
        <ListChecks size={15} aria-hidden="true" />
        <Field className="cd-list-title" value={list.title} label="Checklist title" maxLength={120}
          onSave={(t) => { if (t.trim()) onOp({ kind: 'checklist', ...at, title: t }); }} />
        <span className={`cd-num${n && done === n ? ' all' : ''}`}>{done}/{n}</span>
        {done > 0 && (
          <button type="button" className="ghost small cd-hide" aria-pressed={!!list.hideDone} onClick={() => onOp({ kind: 'checklist', ...at, hideDone: !list.hideDone })}>
            {list.hideDone ? `Show checked items (${done})` : `Hide checked items (${done})`}
          </button>
        )}
        <button type="button" className="ghost icon small" aria-label={`Checklist menu: ${list.title}`} aria-haspopup="menu"
          onClick={(e) => onMenu({ list: list.id, from: e.currentTarget })}>
          <Ellipsis size={15} />
        </button>
      </div>
      <div className="cd-bar" role="progressbar" aria-label={`${list.title}: ${done} of ${n} done`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i style={{ width: `${pct}%` }} />
      </div>
      {shown.length > 0 && (
        <ul className="cd-items">
          {shown.map((it, p) => {
            const meta = open === it.id || it.due || it.who;
            const late = isLate(it, day);
            return (
              <li key={it.id} data-item={it.id} className={`cd-item${it.done ? ' done' : ''}${late ? ' late' : ''}${dragging === it.id ? ' dragging' : ''}${lineAt(it.id)}`}>
                <span className="cd-grip" draggable title="Drag to move" aria-hidden="true" onDragStart={(e) => onDragStart(e, { item: it.id, list: list.id })}>
                  <GripVertical size={13} />
                </span>
                <input type="checkbox" className="cd-tick" checked={it.done} aria-label={`Done: ${it.text}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                  onChange={(e) => onOp({ kind: 'item', ...at, itemId: it.id, done: e.target.checked })} onKeyDown={(e) => move(e, it.id, p)} />
                <Field className="cd-item-text" value={it.text} label="Item" maxLength={500} rows={1} onKey={(e) => move(e, it.id, p)}
                  onSave={(t) => { if (t.trim()) onOp({ kind: 'item', ...at, itemId: it.id, text: t }); else onOp({ kind: 'deleteItem', ...at, itemId: it.id }); }} />
                <button type="button" className={`ghost icon small cd-item-more${meta ? ' on' : ''}`} aria-label={`Due date and person: ${it.text}${late ? ' (late)' : ''}`} aria-expanded={!!meta}
                  onClick={() => { setOpen(open === it.id ? null : it.id); if (open !== it.id) focusLater(`[data-item="${it.id}"] .cd-item-meta input`); }}>
                  <CalendarDays size={13} />
                </button>
                <button type="button" className="ghost icon small" aria-label={`Item menu: ${it.text}`} aria-haspopup="menu"
                  onClick={(e) => onMenu({ list: list.id, item: it.id, from: e.currentTarget })}>
                  <Ellipsis size={14} />
                </button>
                {meta && (
                  <div className="cd-item-meta">
                    <input type="date" className="cd-date" value={it.due ?? ''} aria-label={`Due date: ${it.text}`} title={late ? 'Late: past its due date' : undefined}
                      onChange={(e) => onOp({ kind: 'item', ...at, itemId: it.id, due: e.target.value || null })} />
                    {late && <span className="cd-late">Late</span>}
                    <Field className="cd-who-small" value={it.who ?? ''} label={`Who: ${it.text}`} placeholder="Who" list="bp-who" maxLength={120}
                      onSave={(w) => onOp({ kind: 'item', ...at, itemId: it.id, who: w })} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.hideDone && done === n && n > 0 && <p className="cd-all-hidden">Every item is checked.</p>}
      <input className="cd-add-item" value={adding} maxLength={500} placeholder="Add an item, Enter for the next" aria-label={`Add an item to ${list.title}`}
        onChange={(e) => setAdding(e.target.value)} onBlur={add}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); add(); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelled.current = true; setAdding(''); e.currentTarget.blur(); }
        }} />
    </section>
  );
}

/**
 * The card's checklists: dragged by their grip (an item inside its checklist or into another; a checklist among the
 * others), the browser's own drag and drop, with a line where it lands; one menu for a checklist or an item; "Add
 * checklist" and "Copy from…" a checklist of another card of the board.
 */
function Checklists({ board, card, onOp, onAskDelete }: { board: Board; card: Card; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void }) {
  const drag = useRef<{ item?: string; list: string } | null>(null); // set at once on dragstart; `dragging` follows a frame later, so the drag image is not faded
  const [dragging, setDragging] = useState<string | null>(null);
  const [mark, setMark] = useState<{ item?: Mark; list?: Mark }>({});
  const [menu, setMenu] = useState<ListMenu | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const day = today();
  const items = card.checklists.flatMap((l) => l.items);
  const at = (list: string) => ({ cardId: card.id, checklistId: list });

  const startDrag = (e: DragEvent<HTMLElement>, what: { item?: string; list: string }) => {
    const row = (e.currentTarget as HTMLElement).closest<HTMLElement>(what.item ? '[data-item]' : '[data-checklist]')!;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', row.innerText.slice(0, 200));
    e.dataTransfer.setDragImage(row, 16, 16);
    drag.current = what;
    requestAnimationFrame(() => setDragging(drag.current ? drag.current.item ?? drag.current.list : null));
  };
  const endDrag = () => { drag.current = null; setDragging(null); setMark({}); };
  /** Where the pointer is: the first of `els` whose middle is below it, else the end. */
  const before = (els: HTMLElement[], y: number) => els.find((el) => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2; });
  const placeOf = (e: DragEvent<HTMLElement>): { item?: Mark; list?: Mark } | null => {
    const d = drag.current;
    if (!d) return null;
    if (d.item) {
      const section = (e.target as HTMLElement).closest<HTMLElement>('[data-checklist]');
      if (!section) return null;
      const els = [...section.querySelectorAll<HTMLElement>('[data-item]')].filter((el) => el.dataset.item !== d.item);
      return { item: { list: section.dataset.checklist!, before: before(els, e.clientY)?.dataset.item ?? null } };
    }
    const els = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-checklist]')].filter((el) => el.dataset.checklist !== d.list);
    return { list: { list: '', before: before(els, e.clientY)?.dataset.checklist ?? null } };
  };
  const dragOver = (e: DragEvent<HTMLElement>) => {
    const p = placeOf(e);
    if (!p) return; // a file, some text, or an item outside any checklist: not a place
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (JSON.stringify(p) !== JSON.stringify(mark)) setMark(p);
  };
  const dropHere = (e: DragEvent<HTMLElement>) => {
    const p = placeOf(e);
    const d = drag.current;
    endDrag();
    if (!p || !d) return;
    e.preventDefault();
    if (p.item && d.item) {
      const from = card.checklists.find((l) => l.id === d.list)!;
      const to = card.checklists.find((l) => l.id === p.item!.list)!;
      const rest = to.items.filter((i) => i.id !== d.item);
      const index = p.item.before ? rest.findIndex((i) => i.id === p.item!.before) : rest.length;
      if (to === from && from.items.findIndex((i) => i.id === d.item) === index) return;
      onOp({ kind: 'item', ...at(from.id), itemId: d.item, ...(to !== from && { toChecklistId: to.id }), index });
    } else if (p.list) {
      const rest = card.checklists.filter((l) => l.id !== d.list);
      const index = p.list.before ? rest.findIndex((l) => l.id === p.list!.before) : rest.length;
      if (card.checklists.findIndex((l) => l.id === d.list) !== index) onOp({ kind: 'checklist', ...at(d.list), index });
    }
  };

  // ---------- The menu: one popover of the browser's own, placed by its button ----------
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el || !menu) return;
    if (!el.matches(':popover-open')) el.showPopover();
    const r = menu.from.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(r.right - w, innerWidth - w - 8))}px`;
    el.style.top = `${r.bottom + 4 + h <= innerHeight - 8 ? r.bottom + 4 : Math.max(8, r.top - 4 - h)}px`;
    if (!el.contains(document.activeElement)) el.querySelector<HTMLElement>('button:not(:disabled), select')?.focus();
  }, [menu, card]);
  // An action closes it at once: left to its toggle event, the board's change would show it again first (the layout effect above).
  const closeMenu = () => { if (pop.current?.matches(':popover-open')) pop.current.hidePopover(); setMenu(null); };
  const mList = menu && card.checklists.find((l) => l.id === menu.list);
  const mItem = menu?.item ? mList?.items.find((i) => i.id === menu.item) : undefined;
  const li = mList ? card.checklists.indexOf(mList) : -1;
  const others = card.checklists.filter((l) => l !== mList);
  const sources = board.cards.filter((c) => c.id !== card.id && c.checklists.length);

  return (
    <section aria-label="Checklists">
      <h3>Checklists{items.length > 0 && <span className="cd-num">{items.filter((i) => i.done).length}/{items.length}</span>}</h3>
      {card.checklists.length > 0 && (
        <div className="cd-lists" onDragOver={dragOver} onDrop={dropHere} onDragEnd={endDrag}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMark({}); }}>
          {card.checklists.map((l) => (
            <ChecklistView key={l.id} card={card} list={l} day={day} dragging={dragging} onOp={onOp} onMenu={setMenu} onDragStart={startDrag}
              mark={{ item: mark.item?.list === l.id ? mark.item : undefined, list: mark.list && (mark.list.before === l.id || (mark.list.before === null && l === card.checklists.filter((x) => x.id !== dragging).at(-1))) ? mark.list : undefined }} />
          ))}
        </div>
      )}
      <div className="cd-add-row">
        <button type="button" className="ghost small cd-add" onClick={() => {
          const id = newId();
          onOp({ kind: 'addChecklist', cardId: card.id, title: 'Checklist', id });
          focusLater(`[data-checklist="${id}"] .cd-list-title`, true);
        }}><Plus size={14} /> Add checklist</button>
        {sources.length > 0 && (
          <Pick className="cd-copy" label="Copy a checklist from another card" placeholder="Copy from…" icon={<Copy size={13} aria-hidden="true" />}
            search="Find a card or checklist" empty="No checklist matches"
            groups={sources.map((c) => ({ label: c.title, plain: true, options: c.checklists.map((l) => ({ value: `${c.id}:${l.id}`, label: l.title, note: l.items.length === 1 ? '1 item' : `${l.items.length} items` })) }))}
            onPick={(v) => {
              const [cardId, checklistId] = v.split(':');
              onOp({ kind: 'addChecklist', cardId: card.id, from: { cardId, checklistId }, id: newId() });
            }} />
        )}
      </div>

      <div ref={pop} popover="auto" className="cw-pick cd-menu" role="menu" aria-label={mItem ? 'Item' : 'Checklist'}
        onToggle={(e) => {
          if (e.newState !== 'closed') return;
          const from = menu?.from;
          setMenu(null);
          const a = document.activeElement;
          if (from?.isConnected && (!a || a === document.body || pop.current?.contains(a))) from.focus();
        }}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); pop.current?.hidePopover(); } }}>
        {mList && mItem && (
          <>
            {others.length > 0 && (
              <div className="cd-menu-move">Move to checklist
                <Pick label="Move to checklist" groups={[{ options: others.map((l) => ({ value: l.id, label: l.title })) }]} onPick={(v) => {
                  closeMenu();
                  onOp({ kind: 'item', ...at(mList.id), itemId: mItem.id, toChecklistId: v });
                }} />
              </div>
            )}
            <button type="button" role="menuitem" className="cw-pick-item" onClick={() => { closeMenu(); onOp({ kind: 'itemToCard', ...at(mList.id), itemId: mItem.id, id: newId() }); }}>
              <SquareArrowOutUpRight size={14} /> Make it a card
            </button>
            <button type="button" role="menuitem" className="cw-pick-item danger" onClick={() => { closeMenu(); onOp({ kind: 'deleteItem', ...at(mList.id), itemId: mItem.id }); }}>
              <Trash2 size={14} /> Delete item
            </button>
          </>
        )}
        {mList && !menu?.item && (
          <>
            <button type="button" role="menuitem" className="cw-pick-item" disabled={li === 0} onClick={() => onOp({ kind: 'checklist', ...at(mList.id), index: li - 1 })}>
              <ArrowUp size={14} /> Move up
            </button>
            <button type="button" role="menuitem" className="cw-pick-item" disabled={li === card.checklists.length - 1} onClick={() => onOp({ kind: 'checklist', ...at(mList.id), index: li + 1 })}>
              <ArrowDown size={14} /> Move down
            </button>
            <button type="button" role="menuitem" className="cw-pick-item danger" onClick={() => {
              closeMenu();
              onAskDelete({ kind: 'checklist', card: card.id, checklist: mList.id, name: mList.title, items: mList.items.length });
            }}><Trash2 size={14} /> Delete checklist</button>
          </>
        )}
      </div>
    </section>
  );
}

/** An image attachment, fetched with the app's header (boards.ts showFile); an empty block of the same size until it is there. */
export function FileImg({ ws, board, card, a, className }: { ws: string; board: string; card: string; a: Attachment; className: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const f = showFile(ws, board, card, a);
    f.url.then((u) => { if (live) setSrc(u); }, () => {});
    return () => { live = false; f.hide(); };
  }, [ws, board, card, a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return src ? <img className={className} src={src} alt="" draggable={false} /> : <span className={className} aria-hidden="true" />;
}

/** "820 B", "14 KB", "2.4 MB". */
const sizeText = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/**
 * The card's files: a thumbnail for an image, name, size, when and who; open or download, rename, make it the cover,
 * remove. "Attach" picks files; dropping files on the window or pasting an image does the same (CardWindow).
 */
function Attachments({ ws, board, card, pending, onPick, onOp, onAskDelete, onFlash }: {
  ws: string; board: Board; card: Card; pending: string[]; onPick: (files: File[]) => void; onOp: (op: Op) => void;
  onAskDelete: (what: Doomed) => void; onFlash: (msg: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const list = card.attachments ?? [];
  /** An image opens in a new tab; anything else downloads (fileUrl typed it so it never runs here). */
  const open = async (a: Attachment, download = !isImage(a)) => {
    try {
      const u = await fileUrl(ws, board.id, card.id, a);
      const link = document.createElement('a');
      link.href = u;
      if (download) link.download = a.name; else { link.target = '_blank'; link.rel = 'noopener'; }
      link.click();
      setTimeout(() => URL.revokeObjectURL(u), 60_000); // the new tab or the download has it by then
    } catch (e) { onFlash((e as Error).message); }
  };
  return (
    <section className="cw-files" aria-label="Attachments">
      <h3>Attachments{list.length > 0 && <span className="cd-num">{list.length}</span>}
        <button type="button" className="ghost small cw-attach" onClick={() => picker.current?.click()}><Paperclip size={13} /> Attach</button>
      </h3>
      <input ref={picker} type="file" multiple hidden onChange={(e) => { onPick([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {pending.length > 0 && <p className="cw-uploading" role="status">Attaching {pending.join(', ')}…</p>}
      {list.length > 0 ? (
        <ul className="cw-att-list">
          {list.map((a) => {
            const ext = a.name.includes('.') ? a.name.split('.').pop()!.slice(0, 4) : 'file';
            return (
              <li key={a.id} className="cw-att" data-attachment={a.id}>
                <button type="button" className="cw-att-thumb" tabIndex={-1} aria-hidden="true" onClick={() => open(a)}>
                  {isImage(a) ? <FileImg ws={ws} board={board.id} card={card.id} a={a} className="cw-att-img" /> : <span className="cw-att-ext">{ext}</span>}
                </button>
                <div className="cw-att-body">
                  {renaming === a.id
                    ? <Field className="cw-att-field" value={a.name} label={`New name for ${a.name}`} maxLength={120} autoFocus
                      onSave={(n) => { if (n.trim()) onOp({ kind: 'attachment', cardId: card.id, attachmentId: a.id, name: n }); }}
                      onBlur={() => { setRenaming(null); focusLater(`[data-attachment="${a.id}"] .cw-att-rename`); }} />
                    : <button type="button" className="cw-att-name" title={isImage(a) ? `Open ${a.name} in a new tab` : `Download ${a.name}`} onClick={() => open(a)}>{a.name}</button>}
                  <span className="cw-att-meta">
                    {sizeText(a.size)} · <When at={a.at} /> · {a.by}
                    {card.cover === a.id && <span className="cw-att-cover">Cover</span>}
                  </span>
                  <div className="cw-att-actions">
                    <button type="button" className="ghost small" aria-label={`Download ${a.name}`} onClick={() => open(a, true)}>Download</button>
                    <button type="button" className="ghost small cw-att-rename" aria-label={`Rename ${a.name}`} onClick={() => setRenaming(a.id)}>Rename</button>
                    {isImage(a) && (card.cover === a.id
                      ? <button type="button" className="ghost small" onClick={() => onOp({ kind: 'card', cardId: card.id, cover: null })}>Remove cover</button>
                      : <button type="button" className="ghost small" aria-label={`Make ${a.name} the cover`} onClick={() => onOp({ kind: 'card', cardId: card.id, cover: a.id })}>Make cover</button>)}
                    <button type="button" className="ghost small" aria-label={`Remove ${a.name}`}
                      onClick={() => onAskDelete({ kind: 'attachment', card: card.id, attachment: a.id, name: a.name })}>Remove</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : !pending.length && <p className="cw-none">Attach a file, drop one on this card, or paste an image.</p>}
    </section>
  );
}

/**
 * The card's labels as coloured tags, priority first, and "+" for the picker (Labels.tsx, the same as the card menu's), each label
 * with its pencil (rename, colour, group, delete), and New label (Labels.tsx).
 */
function Tags({ board, card, onOp, onAskDelete }: { board: Board; card: Card; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void }) {
  const pop = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const on = labelsOf(board, card.labelIds);
  // Placed under its button, or above it when there is no room below; inside the window either way.
  useLayoutEffect(() => {
    const el = pop.current, b = button.current;
    if (!open || !el || !b) return;
    const r = b.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    const top = r.bottom + 6 + h <= innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - 6 - h);
    el.style.top = `${top}px`;
    el.style.maxHeight = `${innerHeight - 8 - top}px`; // a label's form opening in it scrolls inside, never past the window's foot
  }, [open]);
  return (
    <div className="cw-tags" role="group" aria-label="Labels">
      {on.map((l) => <span key={l.id} className="cw-tag chip" style={{ '--a': l.color } as CSSProperties}>{l.name}</span>)}
      <button ref={button} type="button" className={`cw-tag-add${on.length ? '' : ' empty'}`} aria-haspopup="true" aria-expanded={open}
        aria-label={on.length ? 'Change the labels' : undefined} onClick={() => pop.current?.togglePopover()}>
        <Plus size={13} />{!on.length && 'Add a label'}
      </button>
      <div ref={pop} popover="auto" className="cw-pick" role="group" aria-label="Labels"
        onToggle={(e) => {
          const shown = e.newState === 'open';
          setOpen(shown);
          if (shown) requestAnimationFrame(() => pop.current?.querySelector<HTMLElement>(matchMedia('(pointer: coarse)').matches ? 'button' : '.lb-find, button')?.focus()); // the find field first, not on a phone (its keyboard)
          else if (pop.current?.contains(document.activeElement) || document.activeElement === document.body) button.current?.focus();
        }}>
        {open && <Labels board={board} card={card} onOp={onOp} onAskDelete={onAskDelete} />}
      </div>
    </div>
  );
}

/** What a change says it did (its first part, as src/model.ts describe writes it): the icon on its round in the timeline. */
// Each pattern reads only describe()'s own first words: a title, a label or an item's text later in the line never decides.
const KINDS: [RegExp, typeof Plus][] = [
  [/^(added this card|made from|copied from)/, Plus],
  [/^archived the card/, Archive],
  [/^restored the card/, ArchiveRestore],
  [/^moved within /, ArrowUpDown],
  [/^moved from /, ArrowRight],
  [/^(renamed the card|changed the description|added a description|cleared the description)$/, Pencil],
  [/^((added|removed|renamed|made|moved) label |(set|removed) (priority|phase) )/, Tag],
  [/^(set|cleared) the (hours|days)/, Clock],
  [/^((set|changed) the due date to |removed the due date$)/, CalendarDays],
  [/^(gave|took) it /, UserRound],
  [/^(attached|renamed attachment|removed attachment|removed the cover$|made .+ the cover$)/, Paperclip],
  [/^(now|no longer) waits for /, Link2],
  [/^deleted a comment$/, MessageSquare],
  [/^((added|copied|renamed|deleted|moved|hid|showed) checklist |(ticked|unticked|added|removed|renamed|turned|moved|gave|took|set) )/, ListChecks],
];
/** The icon of a change: a move to a column further left points left. Anything else (a title, the description) is a pencil. */
function kindIcon(text: string, board: Board) {
  const first = text.split(', ')[0];
  const moved = /^moved from (.+) to (.+)$/.exec(first);
  if (moved) {
    const at = (n: string) => board.columns.findIndex((c) => c.name === n);
    return at(moved[2]) >= 0 && at(moved[2]) < at(moved[1]) ? ArrowLeft : ArrowRight;
  }
  return KINDS.find(([re]) => re.test(first))?.[1] ?? Pencil;
}
const ORDER_KEY = 'buildplan:activity-order';
type Entry = { at: string; id: string; comment?: Comment; change?: ActivityLine };

/**
 * The card's activity on Kan's model: one timeline, a round per change (its kind's icon, or the agent's mark) joined by a
 * thin line, «who what · when» (the full date on hover); comments in it as boxes with their author, time and, for one's own,
 * Edit and Delete (an agent's stays as it wrote it). Oldest first with the comment box at the foot, as Kan; newest first
 * puts the box on top. The order is kept in this browser; "Comments only" hides the changes.
 * Since phase 19 a client's comment from a shared page (Comment.client) is marked Client, its name always followed by the
 * client's mark (never an agent's mark, whatever name was typed), and stays as written; Reply to client turns the box into
 * a reply to that comment, which goes on the shared page it was written on (replyTo): offered only while that share is
 * among the board's online ones, since a reply to a page stopped since would reach nobody (the server refuses it too).
 * Any other comment stays in Buildplan.
 */
function Activity({ ws, board, card, focusAt, onOp, onAskDelete }: { ws: string; board: Board; card: Card; focusAt: number; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void }) {
  const [me, setMe] = useState(readMe);
  const [renamingMe, setRenamingMe] = useState(false);
  const [text, setText] = useState('');
  const [only, setOnly] = useState(false);
  const [newest, setNewest] = useState(() => localStorage.getItem(ORDER_KEY) === 'newest');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null); // the client's comment being answered (Reply to client)
  const toClient = replyTo !== null && card.comments.some((m) => m.id === replyTo);
  const fromClient = card.comments.some((m) => m.client && m.share);
  const [gone, setGone] = useState<ReadonlySet<string>>(); // the board's shares stopped on this computer; unknown yet, no reply offered
  useEffect(() => {
    if (fromClient) online.stopped(ws, board.id).then((l) => setGone(new Set(l)), () => { /* offline: no reply offered */ });
  }, [ws, board.id, fromClient]);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!focusAt) return;
    box.current?.focus();
    box.current?.scrollIntoView({ block: 'center' });
  }, [focusAt]);
  const send = () => {
    if (!text.trim()) return;
    onOp({ kind: 'addComment', cardId: card.id, author: me, text: text.trim(), id: newId(), ...(toClient && { replyTo }) });
    setText(''); setReplyTo(null);
  };
  const saveEdit = () => {
    if (!editing) return;
    const was = card.comments.find((m) => m.id === editing.id);
    if (editing.text.trim() && was && editing.text.trim() !== was.text) onOp({ kind: 'comment', cardId: card.id, commentId: editing.id, author: me, text: editing.text.trim() });
    setEditing(null);
    focusLater(`[data-comment="${editing.id}"] .cw-c-edit`);
  };
  const flip = () => { localStorage.setItem(ORDER_KEY, newest ? 'oldest' : 'newest'); setNewest(!newest); };
  const changes = only ? [] : card.activity ?? [];
  // A card with no line for its making (from before the activity, or past its last ACTIVITY_MAX lines) still starts with it.
  const madeLine = !only && !changes.some((a) => KINDS[0][0].test(a.text));
  const entries: Entry[] = [
    ...(madeLine ? [{ at: card.createdAt, id: 'made' }] : []),
    ...card.comments.map((m) => ({ at: m.at, id: m.id, comment: m })),
    ...changes.map((a) => ({ at: a.at, id: a.id, change: a })),
  ].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0)); // stable: changes of one call keep their order
  if (newest) entries.reverse();

  const composer = (
    <div className={`cw-compose${toClient ? ' to-client' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) box.current?.focus(); }}>
      {toClient && (
        <p className="cw-to-client">
          <Globe size={13} aria-hidden="true" /><span>Reply to the client: it goes on the shared page</span>
          <button type="button" className="ghost small" onClick={() => { setReplyTo(null); box.current?.focus(); }}>Cancel</button>
        </p>
      )}
      <textarea ref={box} className="cw-comment" rows={2} maxLength={5000} value={text} placeholder={toClient ? 'Reply to the client…' : 'Add comment…'} aria-label={toClient ? 'Reply to the client' : 'New comment'}
        aria-keyshortcuts="Control+Enter" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
          // Escape with words in the box leaves the box and keeps them; an empty box lets it close the card.
          if (e.key === 'Escape' && text.trim()) { e.preventDefault(); e.currentTarget.blur(); }
        }} />
      <div className="cw-compose-foot">
        <span>As</span>
        {renamingMe
          ? <NameField value={me} label="Your name on comments and changes" className="cw-me-field" autoFocus onDone={() => setRenamingMe(false)}
            onSave={(n) => { saveMe(n); setMe(readMe()); }} />
          : <button type="button" className="cw-me" title="Change your name on comments and changes" onClick={() => setRenamingMe(true)}>{me}</button>}
        <span className="spacer" />
        <kbd className="cw-kbd">Ctrl Enter</kbd>
        <button type="button" className="send cw-send" aria-label={toClient ? 'Send to the client' : 'Comment'} title={toClient ? 'Send to the client (Ctrl+Enter)' : 'Comment (Ctrl+Enter)'} disabled={!text.trim()} onClick={send}><ArrowUp size={16} /></button>
      </div>
    </div>
  );

  return (
    <section className="cw-activity" aria-label="Activity">
      <div className="cw-act-head">
        <h3>Activity{card.comments.length > 0 && <span className="cd-num">{card.comments.length === 1 ? '1 comment' : `${card.comments.length} comments`}</span>}</h3>
        <span className="cw-act-tools">
          <button type="button" className="ghost small" aria-pressed={only} onClick={() => setOnly(!only)}><MessageSquare size={13} /> Comments only</button>
          <button type="button" className="ghost small" title={newest ? 'Show the oldest first' : 'Show the newest first'} onClick={flip}
            aria-label={newest ? 'Newest first: show the oldest first' : 'Oldest first: show the newest first'}>
            {newest ? <ArrowDownWideNarrow size={13} /> : <ArrowUpNarrowWide size={13} />} {newest ? 'Newest first' : 'Oldest first'}
          </button>
        </span>
      </div>
      {newest && composer}
      {entries.length > 0 ? (
        <ol className="cw-feed">
          {entries.map((e) => {
            if (!e.comment) {
              const ag = e.change && agentIn(e.change.by, e.change.agent);
              const Icon = e.change ? kindIcon(e.change.text, board) : Plus;
              return (
                <li key={e.id} className={`cw-log${ag ? ' by-agent' : ''}`}>
                  <span className="cw-node" title={ag ? madeBy(ag) : undefined}>{ag ? <AgentMark agent={ag} size={13} /> : <Icon size={12} aria-hidden="true" />}</span>
                  <p className="cw-log-text">
                    {e.change ? <><b>{e.change.by}</b> {e.change.text}</> : 'Card created'}
                    <span aria-hidden="true"> · </span><When at={e.at} />
                  </p>
                </li>
              );
            }
            const m = e.comment;
            const ag = m.client ? undefined : agentIn(m.author, m.agent); // a client's comment is never an agent's, whatever name was typed
            const mine = !ag && !m.client && m.author === me;
            const open = editing?.id === m.id;
            return (
              <li key={m.id} className="cw-c" data-comment={m.id}>
                <Face name={m.author} agent={ag} />
                <div className="cw-c-box">
                  <div className="cw-c-head">
                    <b>{authorOf(m)}</b><span aria-hidden="true">·</span><When at={m.at} />
                    {m.edited && <span className="cw-edited" title={`Edited ${new Date(m.edited).toLocaleString('en-GB')}`}>edited</span>}
                    {m.client && <span className="cw-chip client" title="Written by the client on the shared page">Client</span>}
                    {m.toClient && <span className="cw-chip" title="Shown to the client on the shared page">Sent to the client</span>}
                    {m.client && (
                      <span className="cw-c-actions">
                        {m.share && gone && !gone.has(m.share) && <button type="button" className="ghost small cw-reply" onClick={() => { setReplyTo(m.id); focusLater('.cw-compose .cw-comment'); }}>Reply to client</button>}
                        <button type="button" className="ghost small"
                          onClick={() => onAskDelete({ kind: 'comment', card: card.id, comment: m.id, name: `“${m.text.length > 60 ? `${m.text.slice(0, 60)}…` : m.text}”` })}>Delete</button>
                      </span>
                    )}
                    {mine && !open && (
                      <span className="cw-c-actions">
                        <button type="button" className="ghost small cw-c-edit" onClick={() => setEditing({ id: m.id, text: m.text })}>Edit</button>
                        <button type="button" className="ghost small"
                          onClick={() => onAskDelete({ kind: 'comment', card: card.id, comment: m.id, name: `“${m.text.length > 60 ? `${m.text.slice(0, 60)}…` : m.text}”` })}>Delete</button>
                      </span>
                    )}
                  </div>
                  {open ? (
                    <>
                      <textarea className="cw-comment" autoFocus rows={2} maxLength={5000} value={editing.text} aria-label="Edit your comment"
                        onChange={(ev) => setEditing({ id: m.id, text: ev.target.value })}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); saveEdit(); }
                          if (ev.key === 'Escape') { ev.preventDefault(); setEditing(null); focusLater(`[data-comment="${m.id}"] .cw-c-edit`); }
                        }} />
                      <div className="cw-c-edit-row">
                        <button type="button" className="ghost small" onClick={() => { setEditing(null); focusLater(`[data-comment="${m.id}"] .cw-c-edit`); }}>Cancel</button>
                        <button type="button" className="primary small" disabled={!editing.text.trim()} onClick={saveEdit}>Save</button>
                      </div>
                    </>
                  ) : <p className="cw-c-text">{m.text}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      ) : <p className="cw-none">No comments yet.</p>}
      {!newest && composer}
    </section>
  );
}

export default function CardWindow({ ws, board, card, perDay, commentAt, onOp, onUpload, onFlash, onAskDelete, onArchive, onOpenCard, onClose, toasts }: {
  ws: string; board: Board; card: Card; perDay: number; commentAt: number; onOp: (op: Op) => void; onUpload: (files: File[]) => Promise<void>; onFlash: (msg: string) => void;
  /** Archive this card (App, with Undo): it leaves the board, so the window closes. Deleting for good is in the board menu's Archived list. */
  onAskDelete: (what: Doomed) => void; onArchive: () => void; onOpenCard: (id: string) => void; onClose: () => void;
  /** The app's toasts (a message, Undo after a delete): shown inside this modal window, where they can be clicked. */
  toasts?: ReactNode;
}) {
  const [editDesc, setEditDesc] = useState(false);
  const [editIdea, setEditIdea] = useState(false);
  // Files on their way to the server, by name; and a file dragged over the window.
  const [pending, setPending] = useState<string[]>([]);
  const [dropping, setDropping] = useState(false);
  const attach = (files: File[]) => {
    if (!files.length) return;
    setPending((p) => [...p, ...files.map((f) => f.name)]);
    onUpload(files).finally(() => setPending((p) => p.slice(files.length)));
  };
  const hasFiles = (e: DragEvent<HTMLElement>) => e.dataTransfer.types.includes('Files');
  const win = useRef<HTMLDivElement>(null);
  const downOnBack = useRef(false); // a click closes the card only when it started and ended beside the window (a text selection dragged out does not)
  const set = (fields: Omit<Extract<Op, { kind: 'card' }>, 'kind' | 'cardId'>) => onOp({ kind: 'card', cardId: card.id, ...fields });
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const names = [...new Set(board.cards.flatMap((c) => [c.who, ...c.checklists.flatMap((l) => l.items.map((i) => i.who))]).filter((w): w is string => !!w))].sort();
  const column = board.columns.find((c) => c.id === card.columnId);
  // The window takes the cursor, so Tab starts in it; asked from the board's "Comment", the comment box does (Activity).
  useEffect(() => { if (!commentAt) win.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <dialog ref={asModal} className="modal-back cw-back" aria-label={card.title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e: PointerEvent) => { downOnBack.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (downOnBack.current && e.target === e.currentTarget) onClose(); }}
      // A file let go beside the card would make the browser open it and leave the app: here it does nothing.
      onDragOver={(e) => { if (hasFiles(e)) e.preventDefault(); }}
      onDrop={(e) => { if (hasFiles(e)) e.preventDefault(); }}
      onPaste={(e) => {
        // An image copied (a screenshot) is attached; text pasted into a field stays text.
        const files = [...e.clipboardData.files];
        const inField = (e.target as HTMLElement).closest('input, textarea') && e.clipboardData.types.includes('text/plain');
        if (!files.length || inField) return;
        e.preventDefault();
        const stamp = new Date().toLocaleString('sv').replace(/:/g, '.');
        attach(files.map((f) => (f.name && f.name !== 'image.png' ? f : new File([f], `Pasted ${stamp}.${f.type.split('/')[1] || 'png'}`, { type: f.type }))));
      }}>
      <div ref={win} className={`cw${dropping ? ' dropping' : ''}`} tabIndex={-1}
        onDragOver={(e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDropping(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false); }}
        onDrop={(e) => { if (!hasFiles(e)) return; e.preventDefault(); setDropping(false); attach([...e.dataTransfer.files]); }}>
        <header className="cw-head">
          {card.num && <span className="cw-num" title="This card's number on the board">{cardRef(board, card)}</span>}
          <span className="cw-where"><i style={{ background: column?.color }} aria-hidden="true" />{column?.name}</span>
          <span className="spacer" />
          <button type="button" className="ghost icon" aria-label="Close the card" aria-keyshortcuts="Escape" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="cw-body">
          <div className="cw-main">
            <Field className="cw-title" value={card.title} label="Card title" rows={1} maxLength={500} onSave={(t) => { if (t.trim()) set({ title: t }); }} />
            <Tags board={board} card={card} onOp={onOp} onAskDelete={onAskDelete} />

            <section aria-label="Description">
              <h3>Description{card.description && !editDesc && <button type="button" className="ghost small" onClick={() => setEditDesc(true)}>Edit</button>}</h3>
              {card.description && !editDesc
                ? <div className="cd-desc-view" onClick={() => setEditDesc(true)}><Rich text={card.description} /></div>
                : <Field className="cd-desc" value={card.description} label="Description" rows={4} newlines autoFocus={editDesc} maxLength={20_000}
                  placeholder="What it is, what done means. Markdown is kept as text." onSave={(d) => set({ description: d })} onBlur={() => setEditDesc(false)} />}
            </section>

            <section aria-label="Idea">
              <h3>Idea{card.idea && !editIdea && <button type="button" className="ghost small" onClick={() => setEditIdea(true)}>Edit</button>}</h3>
              <span className="cd-hint">Why this work: the idea behind it</span>
              {card.idea && !editIdea
                ? <div className="cd-desc-view cd-idea-view" onClick={() => setEditIdea(true)}>{card.idea}</div>
                : <Field className="cd-desc" value={card.idea ?? ''} label="Idea" rows={4} newlines autoFocus={editIdea} maxLength={20_000}
                  placeholder="Why it is done and what it should prove. The plan shows it to the client." onSave={(d) => set({ idea: d })} onBlur={() => setEditIdea(false)} />}
            </section>

            <Attachments ws={ws} board={board} card={card} pending={pending} onPick={attach} onOp={onOp} onAskDelete={onAskDelete} onFlash={onFlash} />

            <Checklists board={board} card={card} onOp={onOp} onAskDelete={onAskDelete} />

            <Activity ws={ws} board={board} card={card} focusAt={commentAt} onOp={onOp} onAskDelete={onAskDelete} />
          </div>

          <aside className="cw-side" aria-label="Properties">
            <div className="cw-side-label">Column
              <Pick label="Column" value={card.columnId} groups={[{ options: board.columns.map((c) => ({ value: c.id, label: c.name, dot: c.color })) }]} onPick={(v) => set({ columnId: v })} />
            </div>
            <label>Due date
              <span className="cd-with-clear">
                <input type="date" className="cd-date" value={card.due ?? ''} onChange={(e) => set({ due: e.target.value || null })} />
                {card.due && <button type="button" className="ghost icon small" aria-label="Clear the due date" onClick={() => set({ due: null })}><X size={13} /></button>}
              </span>
            </label>
            <label>Who
              <Field value={card.who ?? ''} label="Who" placeholder="Nobody yet" list="bp-who" maxLength={120} onSave={(w) => set({ who: w })} />
            </label>
            <div className="cw-two">
              <label>Hours
                <Field type="number" min={0} step={0.5} value={card.hours === undefined ? '' : String(card.hours)} label="Hours" placeholder="Not billed" onSave={(v) => set({ hours: num(v) })} />
              </label>
              <label>Days
                <Field type="number" min={0} step={0.5} value={card.days === undefined ? '' : String(card.days)} label="Days" placeholder="–" onSave={(v) => set({ days: num(v) })} />
              </label>
            </div>
            {card.days === undefined && (card.hours ?? 0) > 0 && (
              <span className="cd-derived">≈ {daysOf(card, perDay) === 1 ? '1 working day' : `${daysOf(card, perDay)} working days`} from {card.hours} h ({perDay} h a day)</span>
            )}
            <span className="cd-hint">Hours are billable: empty means not billed. Days are working days; empty, they come from the hours.</span>
            <datalist id="bp-who">{names.map((n) => <option key={n} value={n} />)}</datalist>

            <div className="cw-waits" role="group" aria-label="Waits for">
              <span className="cw-side-label">Waits for</span>
              {card.dependsOn.length > 0 && (
                <div className="cd-chips">
                  {card.dependsOn.map((id) => {
                    const d = board.cards.find((c) => c.id === id);
                    if (!d) return null;
                    return (
                      <span key={id} className="cd-dep">
                        <button type="button" className="cd-dep-name" title={`Open ${d.title}`} onClick={() => onOpenCard(id)}>{d.title}</button>
                        <button type="button" className="cd-dep-x" aria-label={`Remove ${d.title}`} onClick={() => set({ dependsOn: card.dependsOn.filter((x) => x !== id) })}><X size={12} /></button>
                      </span>
                    );
                  })}
                </div>
              )}
              <Pick className="cd-dep-add" label="Add a card this one waits for" placeholder="Add a card…" icon={<Plus size={14} aria-hidden="true" />}
                search="Find a card" empty="No card to wait for"
                groups={board.columns.map((col) => ({
                  label: col.name, dot: col.color,
                  options: cardsIn(board, col.id).filter((c) => c.id !== card.id && !card.dependsOn.includes(c.id)).map((c) => {
                    const loop = waitsFor(board, c.id, card.id);
                    return { value: c.id, label: c.title, disabled: loop, note: loop ? 'waits for this card' : undefined };
                  }),
                }))}
                onPick={(v) => set({ dependsOn: [...card.dependsOn, v] })} />
            </div>

            <div className="cw-side-foot">
              <span className="cw-created">Created {dayText(card.createdAt)}</span>
              <button type="button" className="ghost small" onClick={onArchive}><Archive size={13} /> Archive card</button>
            </div>
          </aside>
        </div>
      </div>
      {toasts}
    </dialog>
  );
}
