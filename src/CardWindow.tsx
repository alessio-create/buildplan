// The open card, as a window over the dimmed board, like Kan's and Trello's card page (App.tsx opens it).
// Left: the title, the labels as tags (a "+" opens the grouped picker), the description, the checklists, and the
// activity: a comment box, then comments and the card's change log in one timeline, newest first.
// Right: the card's properties (column, due date, who, hours, days, the cards it waits for, created, delete).
// It is a dialog of the browser's own: Tab stays inside, Escape, a click beside it or the close button closes it.
// Every change is an Op (src/model.ts): App applies it at once and sends it to the server, whose answer wins and carries
// the activity line the server wrote for it.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { CalendarDays, Check, ListChecks, Plus, Trash2, X } from 'lucide-react';
import { asModal } from './Bar.tsx';
import { NameField, type Doomed } from './BoardMenu.tsx';
import { Rich } from './Chat.tsx';
import { readMe, saveMe } from './boards.ts';
import { cardsIn, newId, toggledLabels, waitsFor, type Activity as ActivityLine, type Board, type Card, type Checklist, type Comment, type Label, type Op } from './model.ts';
import './card.css';

const GROUPS: [Label['group'], string][] = [['priority', 'Priority'], ['type', 'Type'], ['other', 'Other']];
const dayText = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** "just now", "5 minutes ago", "yesterday", then the date. */
function ago(iso: string) {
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
/** A person's first letter in a grey circle: who wrote or changed it. */
const Face = ({ name }: { name: string }) => <span className="cw-face" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || '?'}</span>;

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

/** One checklist: its title, done / total and a bar, its items (tick, edit, due and who, Alt+arrows to move, delete), and a field to add the next. */
function ChecklistView({ card, list, onOp, onAskDelete }: { card: Card; list: Checklist; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void }) {
  const [open, setOpen] = useState<string | null>(null); // the item whose due date and person are shown though empty
  const [adding, setAdding] = useState('');
  const at = { cardId: card.id, checklistId: list.id };
  const n = list.items.length;
  const done = list.items.filter((i) => i.done).length;
  const pct = n ? Math.round((done / n) * 100) : 0;
  const cancelled = useRef(false); // Esc then blur: the blur must not add what Esc threw away (its `adding` is still the old text)
  const add = () => {
    if (cancelled.current) { cancelled.current = false; return; }
    if (adding.trim()) onOp({ kind: 'addItem', ...at, text: adding.trim(), id: newId() });
    setAdding('');
  };
  const move = (e: KeyboardEvent<HTMLElement>, itemId: string, i: number) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const to = e.key === 'ArrowUp' ? i - 1 : i + 1;
    if (to < 0 || to >= n) return;
    const was = (e.target as HTMLElement).className.includes('cd-tick') ? '.cd-tick' : '.cd-item-text';
    onOp({ kind: 'item', ...at, itemId, index: to });
    focusLater(`[data-item="${itemId}"] ${was}`);
  };
  return (
    <section className="cd-list" data-checklist={list.id} aria-label={`Checklist ${list.title}`}>
      <div className="cd-list-head">
        <ListChecks size={15} aria-hidden="true" />
        <Field className="cd-list-title" value={list.title} label="Checklist title" maxLength={120}
          onSave={(t) => { if (t.trim()) onOp({ kind: 'checklist', ...at, title: t }); }} />
        <span className={`cd-num${n && done === n ? ' all' : ''}`}>{done}/{n}</span>
        <button type="button" className="ghost icon small" aria-label={`Delete checklist ${list.title}`}
          onClick={() => (n ? onAskDelete({ kind: 'checklist', card: card.id, checklist: list.id, name: list.title, items: n }) : onOp({ kind: 'deleteChecklist', ...at }))}>
          <Trash2 size={14} />
        </button>
      </div>
      <div className="cd-bar" role="progressbar" aria-label={`${list.title}: ${done} of ${n} done`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i style={{ width: `${pct}%` }} />
      </div>
      {n > 0 && (
        <ul className="cd-items">
          {list.items.map((it, i) => {
            const meta = open === it.id || it.due || it.who;
            return (
              <li key={it.id} data-item={it.id} className={`cd-item${it.done ? ' done' : ''}`}>
                <input type="checkbox" className="cd-tick" checked={it.done} aria-label={`Done: ${it.text}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                  onChange={(e) => onOp({ kind: 'item', ...at, itemId: it.id, done: e.target.checked })} onKeyDown={(e) => move(e, it.id, i)} />
                <Field className="cd-item-text" value={it.text} label="Item" maxLength={500} rows={1} onKey={(e) => move(e, it.id, i)}
                  onSave={(t) => { if (t.trim()) onOp({ kind: 'item', ...at, itemId: it.id, text: t }); else onOp({ kind: 'deleteItem', ...at, itemId: it.id }); }} />
                <button type="button" className={`ghost icon small cd-item-more${meta ? ' on' : ''}`} aria-label={`Due date and person: ${it.text}`} aria-expanded={!!meta}
                  onClick={() => { setOpen(open === it.id ? null : it.id); if (open !== it.id) focusLater(`[data-item="${it.id}"] .cd-item-meta input`); }}>
                  <CalendarDays size={13} />
                </button>
                <button type="button" className="ghost icon small" aria-label={`Delete item: ${it.text}`} onClick={() => onOp({ kind: 'deleteItem', ...at, itemId: it.id })}><X size={13} /></button>
                {meta && (
                  <div className="cd-item-meta">
                    <input type="date" className="cd-date" value={it.due ?? ''} aria-label={`Due date: ${it.text}`}
                      onChange={(e) => onOp({ kind: 'item', ...at, itemId: it.id, due: e.target.value || null })} />
                    <Field className="cd-who-small" value={it.who ?? ''} label={`Who: ${it.text}`} placeholder="Who" list="bp-who" maxLength={120}
                      onSave={(w) => onOp({ kind: 'item', ...at, itemId: it.id, who: w })} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <input className="cd-add-item" value={adding} maxLength={500} placeholder="Add an item, Enter for the next" aria-label={`Add an item to ${list.title}`}
        onChange={(e) => setAdding(e.target.value)} onBlur={add}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); add(); }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelled.current = true; setAdding(''); e.currentTarget.blur(); }
        }} />
    </section>
  );
}

/** The card's labels as coloured tags, priority first, and "+" for the picker: Priority (one of), Type, Other. */
function Tags({ board, card, onOp }: { board: Board; card: Card; onOp: (op: Op) => void }) {
  const pop = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const on = GROUPS.flatMap(([g]) => board.labels.filter((l) => l.group === g && card.labelIds.includes(l.id)));
  // Placed under its button, or above it when there is no room below; inside the window either way.
  useLayoutEffect(() => {
    const el = pop.current, b = button.current;
    if (!open || !el || !b) return;
    const r = b.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    el.style.top = `${r.bottom + 6 + h <= innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - 6 - h)}px`;
  }, [open]);
  return (
    <div className="cw-tags" role="group" aria-label="Labels">
      {on.map((l) => <span key={l.id} className="cw-tag" style={{ '--a': l.color } as CSSProperties}>{l.name}</span>)}
      <button ref={button} type="button" className={`cw-tag-add${on.length ? '' : ' empty'}`} aria-haspopup="true" aria-expanded={open}
        aria-label={on.length ? 'Change the labels' : undefined} onClick={() => pop.current?.togglePopover()}>
        <Plus size={13} />{!on.length && 'Add a label'}
      </button>
      <div ref={pop} popover="auto" className="cw-pick" role="group" aria-label="Labels"
        onToggle={(e) => {
          const shown = e.newState === 'open';
          setOpen(shown);
          if (shown) requestAnimationFrame(() => pop.current?.querySelector<HTMLElement>('button')?.focus());
          else if (pop.current?.contains(document.activeElement) || document.activeElement === document.body) button.current?.focus();
        }}>
        {GROUPS.map(([group, name]) => {
          const ls = board.labels.filter((l) => l.group === group);
          if (!ls.length) return null;
          return (
            <div key={group} role="group" aria-label={name}>
              <div className="cw-pick-label">{name}{group === 'priority' && <span> · one of</span>}</div>
              {ls.map((l) => {
                const checked = card.labelIds.includes(l.id);
                return (
                  <button key={l.id} type="button" role={group === 'priority' ? 'radio' : 'checkbox'} aria-checked={checked} className="cw-pick-item"
                    onClick={() => onOp({ kind: 'card', cardId: card.id, labelIds: toggledLabels(board, card, l.id) })}>
                    <i style={{ background: l.color }} aria-hidden="true" />{l.name}{checked && <Check size={14} className="cw-on" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The comment box, the comments and the card's change log, newest first; "Comments only" hides the changes. */
function Activity({ card, focusAt, onOp, onAskDelete }: { card: Card; focusAt: number; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void }) {
  const [me, setMe] = useState(readMe);
  const [renamingMe, setRenamingMe] = useState(false);
  const [text, setText] = useState('');
  const [only, setOnly] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!focusAt) return;
    box.current?.focus();
    box.current?.scrollIntoView({ block: 'center' });
  }, [focusAt]);
  const send = () => {
    if (!text.trim()) return;
    onOp({ kind: 'addComment', cardId: card.id, author: me, text: text.trim(), id: newId() });
    setText('');
  };
  const saveEdit = () => {
    if (!editing) return;
    const was = card.comments.find((m) => m.id === editing.id);
    if (editing.text.trim() && was && editing.text.trim() !== was.text) onOp({ kind: 'comment', cardId: card.id, commentId: editing.id, author: me, text: editing.text.trim() });
    setEditing(null);
    focusLater(`[data-comment="${editing.id}"] .cw-c-edit`);
  };
  const entries: ({ at: string; comment: Comment; change?: undefined } | { at: string; change: ActivityLine; comment?: undefined })[] = [
    ...card.comments.map((m) => ({ at: m.at, comment: m })),
    ...(only ? [] : (card.activity ?? []).map((a) => ({ at: a.at, change: a }))),
  ];
  entries.reverse().sort((x, y) => y.at.localeCompare(x.at)); // reversed first: changes made in the same millisecond (a tool call) stay newest first

  return (
    <section className="cw-activity" aria-label="Activity">
      <div className="cw-act-head">
        <h3>Activity{card.comments.length > 0 && <span className="cd-num">{card.comments.length === 1 ? '1 comment' : `${card.comments.length} comments`}</span>}</h3>
        <div className="seg priority" role="group" aria-label="Show">
          <button type="button" className={only ? '' : 'on'} aria-pressed={!only} onClick={() => setOnly(false)}>All activity</button>
          <button type="button" className={only ? 'on' : ''} aria-pressed={only} onClick={() => setOnly(true)}>Comments only</button>
        </div>
      </div>
      <div className="cw-compose">
        <Face name={me} />
        <div className="cw-compose-body">
          <textarea ref={box} className="cw-comment" rows={2} maxLength={5000} value={text} placeholder="Write a comment…" aria-label="New comment"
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
            <button type="button" className="primary small" disabled={!text.trim()} onClick={send}>Comment</button>
          </div>
        </div>
      </div>
      {entries.length > 0 ? (
        <ol className="cw-feed">
          {entries.map((e) => {
            if (e.change) {
              return (
                <li key={e.change.id} className="cw-log">
                  <span className="cw-log-dot" aria-hidden="true" />
                  <span className="cw-log-text"><b>{e.change.by}</b> {e.change.text}</span>
                  <When at={e.change.at} />
                </li>
              );
            }
            const m = e.comment;
            const mine = m.author === me;
            return (
              <li key={m.id} className="cw-c" data-comment={m.id}>
                <Face name={m.author} />
                <div className="cw-c-body">
                  <div className="cw-c-head">
                    <b>{m.author}</b><When at={m.at} />
                    {m.edited && <span className="cw-edited" title={`Edited ${new Date(m.edited).toLocaleString('en-GB')}`}>edited</span>}
                  </div>
                  {editing && editing.id === m.id ? (
                    <>
                      <textarea className="cw-comment" autoFocus rows={2} maxLength={5000} value={editing.text} aria-label="Edit your comment"
                        onChange={(ev) => setEditing({ id: m.id, text: ev.target.value })}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); saveEdit(); }
                          if (ev.key === 'Escape') { ev.preventDefault(); setEditing(null); focusLater(`[data-comment="${m.id}"] .cw-c-edit`); }
                        }} />
                      <div className="cw-c-actions">
                        <button type="button" className="primary small" disabled={!editing.text.trim()} onClick={saveEdit}>Save</button>
                        <button type="button" className="ghost small" onClick={() => { setEditing(null); focusLater(`[data-comment="${m.id}"] .cw-c-edit`); }}>Cancel</button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="cw-c-text">{m.text}</p>
                      {mine && (
                        <div className="cw-c-actions">
                          <button type="button" className="ghost small cw-c-edit" onClick={() => setEditing({ id: m.id, text: m.text })}>Edit</button>
                          <button type="button" className="ghost small"
                            onClick={() => onAskDelete({ kind: 'comment', card: card.id, comment: m.id, name: `“${m.text.length > 60 ? `${m.text.slice(0, 60)}…` : m.text}”` })}>Delete</button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : <p className="cw-none">{only ? 'No comments yet.' : 'Nothing yet: comments and every change to this card show here.'}</p>}
    </section>
  );
}

export default function CardWindow({ board, card, commentAt, onOp, onAskDelete, onOpenCard, onClose }: {
  board: Board; card: Card; commentAt: number; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void; onOpenCard: (id: string) => void; onClose: () => void;
}) {
  const [editDesc, setEditDesc] = useState(false);
  const win = useRef<HTMLDivElement>(null);
  const downOnBack = useRef(false); // a click closes the card only when it started and ended beside the window (a text selection dragged out does not)
  const set = (fields: Omit<Extract<Op, { kind: 'card' }>, 'kind' | 'cardId'>) => onOp({ kind: 'card', cardId: card.id, ...fields });
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const names = [...new Set(board.cards.flatMap((c) => [c.who, ...c.checklists.flatMap((l) => l.items.map((i) => i.who))]).filter((w): w is string => !!w))].sort();
  const items = card.checklists.flatMap((l) => l.items);
  const column = board.columns.find((c) => c.id === card.columnId);
  // The window takes the cursor, so Tab starts in it; asked from the board's "Comment", the comment box does (Activity).
  useEffect(() => { if (!commentAt) win.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <dialog ref={asModal} className="modal-back cw-back" aria-label={card.title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e: PointerEvent) => { downOnBack.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (downOnBack.current && e.target === e.currentTarget) onClose(); }}>
      <div ref={win} className="cw" tabIndex={-1}>
        <header className="cw-head">
          <span className="cw-where"><i style={{ background: column?.color }} aria-hidden="true" />{column?.name}</span>
          <span className="spacer" />
          <button type="button" className="ghost icon" aria-label="Close the card" aria-keyshortcuts="Escape" onClick={onClose}><X size={17} /></button>
        </header>
        <div className="cw-body">
          <div className="cw-main">
            <Field className="cw-title" value={card.title} label="Card title" rows={1} maxLength={500} onSave={(t) => { if (t.trim()) set({ title: t }); }} />
            <Tags board={board} card={card} onOp={onOp} />

            <section aria-label="Description">
              <h3>Description{card.description && !editDesc && <button type="button" className="ghost small" onClick={() => setEditDesc(true)}>Edit</button>}</h3>
              {card.description && !editDesc
                ? <div className="cd-desc-view" onClick={() => setEditDesc(true)}><Rich text={card.description} /></div>
                : <Field className="cd-desc" value={card.description} label="Description" rows={4} newlines autoFocus={editDesc} maxLength={20_000}
                  placeholder="What it is, what done means. Markdown is kept as text." onSave={(d) => set({ description: d })} onBlur={() => setEditDesc(false)} />}
            </section>

            <section aria-label="Checklists">
              <h3>Checklists{items.length > 0 && <span className="cd-num">{items.filter((i) => i.done).length}/{items.length}</span>}</h3>
              {card.checklists.map((l) => <ChecklistView key={l.id} card={card} list={l} onOp={onOp} onAskDelete={onAskDelete} />)}
              <button type="button" className="ghost small cd-add" onClick={() => {
                const id = newId();
                onOp({ kind: 'addChecklist', cardId: card.id, title: 'Checklist', id });
                focusLater(`[data-checklist="${id}"] .cd-list-title`, true);
              }}><Plus size={14} /> Add checklist</button>
            </section>

            <Activity card={card} focusAt={commentAt} onOp={onOp} onAskDelete={onAskDelete} />
          </div>

          <aside className="cw-side" aria-label="Properties">
            <label>Column
              <select value={card.columnId} onChange={(e) => set({ columnId: e.target.value })}>
                {board.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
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
            <span className="cd-hint">Hours are billable: empty means not billed. Days are working days.</span>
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
              <select className="cd-dep-add" value="" aria-label="Add a card this one waits for" onChange={(e) => { if (e.target.value) set({ dependsOn: [...card.dependsOn, e.target.value] }); }}>
                <option value="">Add a card…</option>
                {board.columns.map((col) => {
                  const cards = cardsIn(board, col.id).filter((c) => c.id !== card.id && !card.dependsOn.includes(c.id));
                  if (!cards.length) return null;
                  return (
                    <optgroup key={col.id} label={col.name}>
                      {cards.map((c) => {
                        const loop = waitsFor(board, c.id, card.id);
                        return <option key={c.id} value={c.id} disabled={loop}>{c.title.length > 70 ? `${c.title.slice(0, 70)}…` : c.title}{loop ? ' · waits for this card' : ''}</option>;
                      })}
                    </optgroup>
                  );
                })}
              </select>
            </div>

            <div className="cw-side-foot">
              <span className="cw-created">Created {dayText(card.createdAt)}</span>
              <button type="button" className="ghost small danger" onClick={() => onAskDelete({ kind: 'card', card: card.id, name: card.title })}><Trash2 size={13} /> Delete card</button>
            </div>
          </aside>
        </div>
      </div>
    </dialog>
  );
}
