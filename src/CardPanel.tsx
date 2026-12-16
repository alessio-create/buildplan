// The open card, in the right panel's Card tab (App.tsx), like Trello's card: title, column, labels, due date, hours, days,
// who, the cards it waits for, description, checklists with their items, comments. Every change is an Op (src/model.ts):
// App applies it at once and sends it to the server, whose answer wins, as on the Kanban.
import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { CalendarDays, ListChecks, MessageSquare, Plus, Trash2, X } from 'lucide-react';
import { NameField, type Doomed } from './BoardMenu.tsx';
import { Rich } from './Chat.tsx';
import { cardsIn, newId, toggledLabels, waitsFor, type Board, type Card, type Checklist, type Label, type Op } from './model.ts';
import './card.css';

const AUTHOR_KEY = 'buildplan:author';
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
const focusLater = (selector: string, select = false) => requestAnimationFrame(() => {
  const el = document.querySelector<HTMLInputElement>(selector);
  el?.focus();
  if (select) el?.select();
});

/**
 * A field edited where it stands: leaving it or Enter saves (Ctrl+Enter in a text with `newlines`), Escape puts back what
 * was there. While it has the cursor it shows what is typed; otherwise the card's value.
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

export default function CardPanel({ board, card, onOp, onAskDelete, onOpenCard }: {
  board: Board; card: Card; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void; onOpenCard: (id: string) => void;
}) {
  const [editDesc, setEditDesc] = useState(false);
  const [me, setMe] = useState(() => { try { return localStorage.getItem(AUTHOR_KEY) || 'Alessio'; } catch { return 'Alessio'; } });
  const [renamingMe, setRenamingMe] = useState(false);
  const [comment, setComment] = useState('');
  const set = (fields: Omit<Extract<Op, { kind: 'card' }>, 'kind' | 'cardId'>) => onOp({ kind: 'card', cardId: card.id, ...fields });
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const names = [...new Set(board.cards.flatMap((c) => [c.who, ...c.checklists.flatMap((l) => l.items.map((i) => i.who))]).filter((w): w is string => !!w))].sort();
  const items = card.checklists.flatMap((l) => l.items);
  const send = () => {
    if (!comment.trim()) return;
    onOp({ kind: 'addComment', cardId: card.id, author: me, text: comment.trim(), id: newId() });
    setComment('');
  };

  return (
    <div className="d-body-scroll cd" role="tabpanel" aria-labelledby="tab-card">
      <Field className="cd-title" value={card.title} label="Card title" rows={1} maxLength={500} onSave={(t) => { if (t.trim()) set({ title: t }); }} />
      <div className="cd-meta">
        <label className="cd-inline">In
          <select value={card.columnId} aria-label="Column" onChange={(e) => onOp({ kind: 'card', cardId: card.id, columnId: e.target.value })}>
            {board.columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <span className="cd-created">Created {dayText(card.createdAt)}</span>
      </div>

      <section aria-label="Labels">
        {GROUPS.map(([group, name]) => {
          const ls = board.labels.filter((l) => l.group === group);
          if (!ls.length) return null;
          return (
            <div key={group} className="cd-labels" role="group" aria-label={name}>
              <h3>{name}{group === 'priority' && <span className="cd-hint">pick one</span>}</h3>
              <div className="cd-chips">
                {ls.map((l) => {
                  const on = card.labelIds.includes(l.id);
                  return (
                    <button key={l.id} type="button" aria-pressed={on} className={`cd-label${on ? ' on' : ''}`} style={{ '--a': l.color } as CSSProperties}
                      onClick={() => set({ labelIds: toggledLabels(board, card, l.id) })}><i aria-hidden="true" />{l.name}</button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      <section className="cd-grid" aria-label="Plan">
        <label>Due date
          <span className="cd-with-clear">
            <input type="date" className="cd-date" value={card.due ?? ''} onChange={(e) => set({ due: e.target.value || null })} />
            {card.due && <button type="button" className="ghost icon small" aria-label="Clear the due date" onClick={() => set({ due: null })}><X size={13} /></button>}
          </span>
        </label>
        <label>Who
          <Field value={card.who ?? ''} label="Who" placeholder="Nobody yet" list="bp-who" maxLength={120} onSave={(w) => set({ who: w })} />
        </label>
        <label>Hours <span className="cd-hint">billable, empty = not billed</span>
          <Field type="number" min={0} step={0.5} value={card.hours === undefined ? '' : String(card.hours)} label="Hours" placeholder="Not billed" onSave={(v) => set({ hours: num(v) })} />
        </label>
        <label>Days <span className="cd-hint">working days</span>
          <Field type="number" min={0} step={0.5} value={card.days === undefined ? '' : String(card.days)} label="Days" placeholder="–" onSave={(v) => set({ days: num(v) })} />
        </label>
        <datalist id="bp-who">{names.map((n) => <option key={n} value={n} />)}</datalist>
      </section>

      <section aria-label="Waits for">
        <h3>Waits for</h3>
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
          <option value="">Add a card it waits for…</option>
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
      </section>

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

      <section aria-label="Comments">
        <h3>Comments{card.comments.length > 0 && <span className="cd-num">{card.comments.length}</span>}</h3>
        {card.comments.length > 0 && (
          <ol className="cd-comments">
            {card.comments.map((m) => (
              <li key={m.id}>
                <div className="cd-c-head">
                  <b>{m.author}</b>
                  <time dateTime={m.at} title={new Date(m.at).toLocaleString('en-GB')}>{ago(m.at)}</time>
                  {m.author === me && (
                    <button type="button" className="ghost icon small" aria-label="Delete your comment"
                      onClick={() => onAskDelete({ kind: 'comment', card: card.id, comment: m.id, name: `“${m.text.length > 60 ? `${m.text.slice(0, 60)}…` : m.text}”` })}>
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
                <p className="cd-c-text">{m.text}</p>
              </li>
            ))}
          </ol>
        )}
        <textarea className="cd-comment" rows={2} maxLength={5000} value={comment} placeholder="Write a comment, Ctrl+Enter to send" aria-label="New comment"
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }} />
        <div className="cd-c-foot">
          <MessageSquare size={13} aria-hidden="true" />
          <span>As</span>
          {renamingMe
            ? <NameField value={me} label="Your name on comments" className="cd-me-field" autoFocus onDone={() => setRenamingMe(false)}
              onSave={(n) => { setMe(n); try { localStorage.setItem(AUTHOR_KEY, n); } catch { /* storage blocked */ } }} />
            : <button type="button" className="cd-me" title="Change your name on comments" onClick={() => setRenamingMe(true)}>{me}</button>}
          <span className="spacer" />
          <button type="button" className="primary small" disabled={!comment.trim()} onClick={send}>Comment</button>
        </div>
      </section>
    </div>
  );
}
