// The board menu, under the board's name in the top bar: every workspace with its
// boards; open one, rename either where it stands, add a board or a workspace, delete (asked in a dialog, ConfirmDelete).
// A board's menu also makes a new board from it (Duplicate board) and, for the open board, edits its labels (Labels.tsx)
// and opens its archived cards (ArchivedCards) and its card key (KeyFields). Under New workspace: the Agents panel (AgentsPanel.tsx).
import { useEffect, useRef, useState } from 'react';
import { Archive, Copy, Ellipsis, Euro, Hash, MessageSquare, Pencil, Plus, Search, Tag, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { asModal } from './Bar.tsx';
import { AgentsEntry } from './AgentsPanel.tsx';
import type { Open } from './boards.ts';
import { fold } from './dashboard.ts';
import Labels from './Labels.tsx';
import { KEY, NAME_MAX, keyFrom, type Board, type Op, type WorkspaceInfo } from './model.ts';
import { checkContact, type Contact } from './contact.ts';
import './maps.css';

/**
 * A name edited where it stands. Enter or leaving the field saves, Escape puts back what
 * was there. An emptied name is no name: the old one stays.
 */
export function NameField({ value, onSave, onDone, label, className = '', placeholder, autoFocus }: {
  value: string; onSave: (v: string) => void; onDone?: () => void; label: string; className?: string; placeholder?: string; autoFocus?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const el = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  const now = useRef({ draft, onSave }); // read when the field goes away, outside a render
  now.current = { draft, onSave };
  const sent = useRef(value); // the text as given or as last saved: nothing is saved twice
  useEffect(() => { setDraft(value); sent.current = value; }, [value]);
  useEffect(() => { if (autoFocus) { el.current?.focus(); el.current?.select(); } }, [autoFocus]);
  const save = () => {
    const next = now.current.draft.trim();
    if (next === sent.current || !next) return false;
    sent.current = next;
    now.current.onSave(next);
    return true;
  };
  const finish = () => {
    if (cancelled.current || !save()) { setDraft(sent.current); now.current.draft = sent.current; }
    cancelled.current = false;
    onDone?.();
  };
  // The menu closed around the field (a click outside it): the field goes with no blur, and what was typed is saved all the same.
  useEffect(() => () => { if (!cancelled.current) save(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input ref={el} maxLength={120} className={`name-field ${className}`} value={draft} placeholder={placeholder} aria-label={label} onBlur={finish}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        // Escape here puts the text back: it must not also close the menu around the field.
        if (e.key === 'Escape') { e.stopPropagation(); cancelled.current = true; e.currentTarget.blur(); }
      }} />
  );
}

/** What is about to be deleted, as the dialog says it. A column with cards is never deleted: the dialog says why (src/model.ts). */
export type Doomed = { kind: 'workspace'; ws: string; name: string; boards: number } | { kind: 'board'; ws: string; board: string; name: string }
  | { kind: 'card'; card: string; name: string } | { kind: 'column'; column: string; name: string; cards: number }
  | { kind: 'checklist'; card: string; checklist: string; name: string; items: number } | { kind: 'comment'; card: string; comment: string; name: string }
  | { kind: 'attachment'; card: string; attachment: string; name: string }
  | { kind: 'label'; label: string; name: string; cards: number };

/** Delete, asked in a dialog of the browser's own: Tab stays inside, Escape or Cancel keeps it. */
export function ConfirmDelete({ what, onDelete, onClose }: { what: Doomed; onDelete: () => void; onClose: () => void }) {
  if (what.kind === 'column' && what.cards) {
    const n = what.cards === 1 ? 'a card' : `${what.cards} cards`;
    return (
      <dialog ref={asModal} className="modal-back" aria-label={`${what.name} is not empty`} onClose={onClose} onClick={onClose}>
        <form method="dialog" className="modal confirm" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onClose(); }}>
          <h2><TriangleAlert size={18} /> Column not empty</h2>
          <p><b>{what.name}</b> still holds {n}. A column is deleted only when it is empty: move {what.cards === 1 ? 'it' : 'them'} to another column first. Nothing was deleted.</p>
          <div className="row"><span className="spacer" /><button type="submit" className="ghost" autoFocus>OK</button></div>
        </form>
      </dialog>
    );
  }
  const tail = what.kind === 'board' ? 'and every card on it'
    : what.kind === 'workspace' && what.boards ? `and its ${what.boards === 1 ? 'board' : `${what.boards} boards`}, with every card on them,`
      : what.kind === 'checklist' ? `and its ${what.items === 1 ? 'item' : `${what.items} items`}` : '';
  const where = what.kind === 'workspace' || what.kind === 'board' ? 'from this computer' : what.kind === 'card' ? 'from this board' : 'from this card';
  return (
    <dialog ref={asModal} className="modal-back" aria-label={`Delete ${what.name}?`} onClose={onClose} onClick={onClose}>
      <form method="dialog" className="modal confirm" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); onDelete(); }}>
        <h2><TriangleAlert size={18} /> Delete {what.kind}?</h2>
        <p><b className="confirm-name">{what.name}</b> {tail} will be deleted {where}. This cannot be undone.</p>
        <div className="row">
          <span className="spacer" />
          <button type="button" className="ghost" autoFocus onClick={onClose}>Cancel</button>
          <button type="submit" className="primary danger">Delete</button>
        </div>
      </form>
    </dialog>
  );
}

/**
 * A workspace's price, in its row: euro an hour, the payment shares ("30 / 40 / 30", adding up to 100; empty = paid in
 * one go) and the hours of work in a day (a card with hours and no days is planned by them). Save or Enter keeps it,
 * Escape leaves it as it was. The server checks it again (server/store.ts priceWorkspace).
 */
function PriceFields({ w, onSave, onDone }: { w: WorkspaceInfo; onSave: (rate: number, payments: number[], hoursADay: number) => void; onDone: () => void }) {
  const [rate, setRate] = useState(String(w.rate));
  const [pay, setPay] = useState(w.payments.join(' / '));
  const [perDay, setPerDay] = useState(String(w.hoursADay));
  // Opened in the menu's scrolling list: the whole form comes into view, its Save row too.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const shares = pay.split(/[\s/,;%]+/).filter(Boolean).map(Number);
  const sum = shares.reduce((a, b) => a + b, 0);
  const rateOk = rate.trim() !== '' && Number(rate) >= 0 && Number(rate) <= 10_000;
  const payOk = shares.length <= 6 && shares.every((n) => n > 0) && (!shares.length || Math.abs(sum - 100) < 1e-9);
  const perDayOk = perDay.trim() !== '' && Number(perDay) > 0 && Number(perDay) <= 24;
  return (
    <form ref={form} className="ws-price" aria-label={`Price of ${w.name}`}
      onSubmit={(e) => { e.preventDefault(); if (rateOk && payOk && perDayOk) { onSave(Number(rate), shares, Number(perDay)); onDone(); } }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); } }}>
      <label>Euro an hour<input type="number" min={0} max={10000} step="any" value={rate} autoFocus onChange={(e) => setRate(e.target.value)} /></label>
      <label>Payments, % of the total<input value={pay} placeholder="30 / 40 / 30" onChange={(e) => setPay(e.target.value)} /></label>
      <p className={payOk ? '' : 'error'}>{!payOk ? `They add up to ${sum}%. Use up to 6 shares that make 100, like 30 / 40 / 30.` : shares.length ? `${shares.length} payment${shares.length === 1 ? '' : 's'}, as a shared proposal lists them.` : 'Paid in one go.'}</p>
      <label>Hours of work a day<input type="number" min={0} max={24} step="any" value={perDay} onChange={(e) => setPerDay(e.target.value)} /></label>
      <p className={perDayOk ? '' : 'error'}>{perDayOk ? `A card with hours and no days is planned at ${Number(perDay)} h a day, in whole working days.` : 'Hours a day are more than 0 and at most 24, like 8.'}</p>
      <div className="ws-price-row">
        <button type="button" className="ghost small" onClick={onDone}>Cancel</button>
        <button type="submit" className="primary small" disabled={!rateOk || !payOk || !perDayOk}>Save</button>
      </div>
    </form>
  );
}

/**
 * How this workspace's clients reach its owner (phase 18): a name, a WhatsApp number in international format and an
 * email, each optional. Every page shared from its boards then has Request a change (src/Ask.tsx); all empty, none.
 * Checked here as the server checks it (src/contact.ts checkContact): Save or Enter keeps it, Escape leaves it.
 */
function ContactFields({ w, onSave, onDone }: { w: WorkspaceInfo; onSave: (c: Contact | null) => void; onDone: () => void }) {
  const [name, setName] = useState(w.contact?.name ?? '');
  const [whatsapp, setWhatsapp] = useState(w.contact?.whatsapp ?? '');
  const [email, setEmail] = useState(w.contact?.email ?? '');
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }); }, []);
  let why = '', c: Contact | undefined;
  try { c = checkContact({ name, whatsapp, email }); } catch (e) { why = (e as Error).message; }
  return (
    <form ref={form} className="ws-price ws-contact" aria-label={`Contact for the clients of ${w.name}`}
      onSubmit={(e) => { e.preventDefault(); if (!why) { onSave(c ?? null); onDone(); } }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); } }}>
      <label>Name<input value={name} maxLength={80} placeholder="Who the client talks to" autoFocus onChange={(e) => setName(e.target.value)} /></label>
      <label>WhatsApp<input type="tel" inputMode="tel" value={whatsapp} placeholder="+39 333 123 4567" autoComplete="off" onChange={(e) => setWhatsapp(e.target.value)} /></label>
      <label>Email<input type="email" value={email} placeholder="name@studio.it" autoComplete="off" onChange={(e) => setEmail(e.target.value)} /></label>
      <p className={why ? 'error' : ''} role={why ? 'alert' : undefined}>{why || (c?.whatsapp || c?.email
        ? `Every page shared from this workspace gets Request a change, opening ${c.whatsapp && c.email ? 'WhatsApp or an email' : c.whatsapp ? 'WhatsApp' : 'an email'} with the item written in.`
        : 'Empty: shared pages have no Request a change button.')}</p>
      <div className="ws-price-row">
        <button type="button" className="ghost small" onClick={onDone}>Cancel</button>
        <button type="submit" className="primary small" disabled={!!why}>Save</button>
      </div>
    </form>
  );
}

/**
 * A new board from `name`: its own name (`<name> copy` to start) and whether its cards come too. Duplicate or Enter makes
 * it, Escape leaves it. The server copies the board as it is on the disk (server/store.ts duplicateBoard).
 */
function CopyFields({ name, onSave, onDone }: { name: string; onSave: (name: string, cards: boolean) => void; onDone: () => void }) {
  const [n, setN] = useState(`${name} copy`.slice(0, NAME_MAX));
  const [cards, setCards] = useState(true);
  return (
    <form className="ws-price bd-copy" aria-label={`New board from ${name}`}
      onSubmit={(e) => { e.preventDefault(); if (n.trim()) onSave(n.trim(), cards); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); } }}>
      <label>Name of the new board<input value={n} maxLength={NAME_MAX} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => setN(e.target.value)} /></label>
      <label className="bd-check"><input type="checkbox" checked={cards} onChange={(e) => setCards(e.target.checked)} /> Copy the cards too</label>
      <p>{cards
        ? 'Columns, labels, views and cards, with their hours, dates, people and checklists (unticked). Comments, files and activity stay here.'
        : 'Columns, labels and views, with no cards.'}</p>
      <div className="ws-price-row">
        <button type="button" className="ghost small" onClick={onDone}>Cancel</button>
        <button type="submit" className="primary small" disabled={!n.trim()}>Duplicate</button>
      </div>
    </form>
  );
}

/**
 * The open board's card key, the letters before each card's number (APP in APP-12): 2 to 4 letters or digits, a letter
 * first, typed in any case. Save or Enter keeps it (the server checks it again, src/model.ts KEY), Escape leaves it.
 */
function KeyFields({ board, onSave, onDone }: { board: Board; onSave: (key: string) => void; onDone: () => void }) {
  const [k, setK] = useState(board.key ?? keyFrom(board.name));
  const key = k.trim().toUpperCase();
  const ok = KEY.test(key);
  return (
    <form className="ws-price bd-copy" aria-label={`Card numbers of ${board.name}`}
      onSubmit={(e) => { e.preventDefault(); if (ok) { if (key !== board.key) onSave(key); onDone(); } }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); } }}>
      <label>Card key<input value={k} maxLength={4} autoFocus spellCheck={false} autoCapitalize="characters" onFocus={(e) => e.currentTarget.select()} onChange={(e) => setK(e.target.value)} /></label>
      <p className={ok ? '' : 'error'}>{ok ? `Cards read ${key}-1, ${key}-2… Their numbers stay.` : '2 to 4 letters or digits, a letter first, like APP.'}</p>
      <div className="ws-price-row">
        <button type="button" className="ghost small" onClick={onDone}>Cancel</button>
        <button type="submit" className="primary small" disabled={!ok}>Save</button>
      </div>
    </form>
  );
}

/**
 * The open board's archived cards, the last archived first: words find them by title (case and accents ignored); Restore
 * puts one back at the end of its column (of the first column when its own is gone); Delete deletes it for good, with Undo
 * in the toast for 8 seconds (App, as a card was deleted before phase 17).
 */
function ArchivedCards({ board, onOp, onAskDelete }: { board: Board; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void }) {
  const [q, setQ] = useState('');
  const all = [...(board.archived ?? [])].reverse();
  const words = fold(q).split(/\s+/).filter(Boolean);
  const shown = all.filter((c) => words.every((w) => fold(c.title).includes(w)));
  const when = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
  return (
    <div className="map-archived" role="group" aria-label={`Archived cards of ${board.name}`}>
      {all.length > 0 && (
        <label className="ar-search"><Search size={14} aria-hidden="true" />
          <input type="search" value={q} placeholder="Find archived cards" aria-label="Find archived cards: words in a title" autoFocus
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); } }} />
        </label>
      )}
      {!all.length && <p className="map-none">No archived cards. Archive one from its menu, or press the Delete key on a card.</p>}
      {all.length > 0 && !shown.length && <p className="map-none">No archived card has those words.</p>}
      {shown.length > 0 && (
        <ul className="ar-list">
          {shown.map((c) => {
            const col = board.columns.find((k) => k.id === c.columnId);
            const meta = `${col ? col.name : `${board.columns[0]?.name ?? 'No column'}, its own is gone`} · ${when(c.archived)}`;
            return (
              <li key={c.id} className="ar-row">
                <span className="ar-title" title={c.title}>{c.title}</span>
                <small title={meta}>{meta}</small>
                <span className="ar-acts">
                  <button type="button" className="ghost small" aria-label={`Restore ${c.title}`} onClick={() => onOp({ kind: 'restoreCard', cardId: c.id })}><Undo2 size={13} /> Restore</button>
                  <button type="button" className="ghost small danger" aria-label={`Delete ${c.title} for good`} onClick={() => onAskDelete({ kind: 'card', card: c.id, name: c.title })}><Trash2 size={13} /> Delete</button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type Act =
  | { kind: 'ws'; id: string; mode: 'more' | 'rename' | 'price' | 'contact' }
  | { kind: 'board'; id: string; mode: 'more' | 'rename' | 'copy' | 'labels' | 'archived' | 'key' }
  | { kind: 'new-board'; ws: string }
  | { kind: 'new-ws' }
  | null;

export default function BoardMenu(p: {
  close: () => void; list: WorkspaceInfo[] | null; error: string; open: Open | null; onShown: () => void;
  onOpen: (o: Open) => void; onRenameWorkspace: (ws: string, name: string) => void; onPriceWorkspace: (ws: string, rate: number, payments: number[], hoursADay: number) => void;
  onContactWorkspace: (ws: string, contact: Contact | null) => void; onRenameBoard: (ws: string, board: string, name: string) => void;
  onNewWorkspace: (name: string) => void; onNewBoard: (ws: string, name: string) => void; onAskDelete: (what: Doomed) => void;
  /** A new board in `ws` from board `from`, then opened (App). */
  onDuplicateBoard: (ws: string, from: string, name: string, cards: boolean) => void;
  /** The open board as on screen, and its changes: for its labels. */
  board: Board | null; onOp: (op: Op) => void;
  /** Open the Agents panel (App). */
  onAgents: () => void;
}) {
  const [act, setAct] = useState<Act>(null);
  const { onShown } = p;
  useEffect(() => { onShown(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the menu opens: the files may have changed (Claude, another tab)
  const list = p.list ?? [];
  const more = (kind: 'ws' | 'board', id: string) => act && 'id' in act && act.kind === kind && act.id === id ? act.mode : null;
  // A form opened in a row of the scrolling list comes into view whole (it may open near the menu's foot).
  useEffect(() => { document.querySelector('.map-menu .bd-copy, .map-menu .map-labels, .map-menu .map-archived')?.scrollIntoView({ block: 'nearest' }); }, [act]);
  const toggleMore = (kind: 'ws' | 'board', id: string) => setAct(more(kind, id) === 'more' ? null : { kind, id, mode: 'more' });
  const ask = (what: Doomed) => { p.close(); p.onAskDelete(what); };

  return (
    <>
      <div className="pop-section map-maps">
        <div className="pop-label">Workspaces<span className="num">{list.length}</span></div>
        <div className="map-list">
          {p.error && <p className="map-none error">{p.error}</p>}
          {!p.error && p.list && !list.length && <p className="map-none">No workspace yet. Make one for each client: its boards, its hourly rate and its payments live in it.</p>}
          {list.map((w) => {
            const wMode = more('ws', w.id);
            return (
              <div key={w.id} className="ws-group" role="group" aria-label={w.name}>
                <div className="map-row ws-row">
                  <span className="ws-dot" style={{ background: w.color }} aria-hidden="true" />
                  {wMode === 'rename'
                    ? <span className="map-open"><NameField autoFocus value={w.name} label={`New name for ${w.name}`} onSave={(v) => p.onRenameWorkspace(w.id, v)} onDone={() => setAct(null)} /></span>
                    : <span className="map-open ws-name"><b>{w.name}</b></span>}
                  <button className={`ghost icon small${wMode === 'more' ? ' on' : ''}`} aria-label={`More for ${w.name}`} aria-expanded={wMode === 'more'}
                    onClick={() => toggleMore('ws', w.id)}><Ellipsis size={16} /></button>
                  {wMode === 'more' && (
                    <div className="map-more">
                      <button className="pop-item compact" onClick={() => setAct({ kind: 'ws', id: w.id, mode: 'rename' })}><Pencil size={14} /> Rename</button>
                      <button className="pop-item compact" onClick={() => setAct({ kind: 'ws', id: w.id, mode: 'price' })}><Euro size={14} /> Rate and payments<small>{w.rate} €/h · {w.payments.join(' / ') || 'one go'} · {w.hoursADay} h a day</small></button>
                      <button className="pop-item compact" onClick={() => setAct({ kind: 'ws', id: w.id, mode: 'contact' })}><MessageSquare size={14} /> Contact for clients<small>{
                        [w.contact?.whatsapp && 'WhatsApp', w.contact?.email && 'Email'].filter(Boolean).join(' · ') || 'None'}</small></button>
                      <button className="pop-item compact" onClick={() => setAct({ kind: 'new-board', ws: w.id })}><Plus size={14} /> New board</button>
                      <button className="pop-item compact danger" onClick={() => ask({ kind: 'workspace', ws: w.id, name: w.name, boards: w.boards.length })}><Trash2 size={14} /> Delete workspace</button>
                    </div>
                  )}
                  {wMode === 'price' && <PriceFields w={w} onSave={(rate, payments, hours) => p.onPriceWorkspace(w.id, rate, payments, hours)} onDone={() => setAct(null)} />}
                  {wMode === 'contact' && <ContactFields w={w} onSave={(c) => p.onContactWorkspace(w.id, c)} onDone={() => setAct(null)} />}
                </div>
                {w.boards.map((b) => {
                  const on = p.open?.ws === w.id && p.open.board === b.id;
                  const bMode = more('board', b.id);
                  return (
                    <div key={b.id} className={`map-row board-row${on ? ' on' : ''}`}>
                      {bMode === 'rename' ? (
                        <span className="map-open"><NameField autoFocus value={b.name} label={`New name for ${b.name}`} onSave={(v) => p.onRenameBoard(w.id, b.id, v)} onDone={() => setAct(null)} /></span>
                      ) : (
                        <button className="map-open" aria-current={on || undefined} title={on ? 'The board on screen' : `Open ${b.name}`}
                          onClick={() => { p.close(); if (!on) p.onOpen({ ws: w.id, board: b.id }); }}>
                          <b>{b.name}</b>
                        </button>
                      )}
                      {on && <span className="map-mark">Open</span>}
                      <button className={`ghost icon small${bMode === 'more' ? ' on' : ''}`} aria-label={`More for ${b.name}`} aria-expanded={bMode === 'more'}
                        onClick={() => toggleMore('board', b.id)}><Ellipsis size={16} /></button>
                      {bMode === 'more' && (
                        <div className="map-more">
                          <button className="pop-item compact" onClick={() => setAct({ kind: 'board', id: b.id, mode: 'rename' })}><Pencil size={14} /> Rename</button>
                          {on && p.board?.id === b.id && <button className="pop-item compact" onClick={() => setAct({ kind: 'board', id: b.id, mode: 'labels' })}><Tag size={14} /> Labels<small>{p.board.labels.length}</small></button>}
                          {on && p.board?.id === b.id && <button className="pop-item compact" onClick={() => setAct({ kind: 'board', id: b.id, mode: 'archived' })}><Archive size={14} /> Archived cards<small>{p.board.archived?.length ?? 0}</small></button>}
                          {on && p.board?.id === b.id && <button className="pop-item compact" onClick={() => setAct({ kind: 'board', id: b.id, mode: 'key' })}><Hash size={14} /> Card numbers<small>{p.board.key ?? keyFrom(p.board.name)}-1</small></button>}
                          <button className="pop-item compact" onClick={() => setAct({ kind: 'board', id: b.id, mode: 'copy' })}><Copy size={14} /> Duplicate board</button>
                          <button className="pop-item compact danger" onClick={() => ask({ kind: 'board', ws: w.id, board: b.id, name: b.name })}><Trash2 size={14} /> Delete board</button>
                        </div>
                      )}
                      {bMode === 'copy' && <CopyFields name={b.name} onDone={() => setAct(null)} onSave={(name, cards) => { p.close(); p.onDuplicateBoard(w.id, b.id, name, cards); }} />}
                      {bMode === 'labels' && p.board?.id === b.id && (
                        <div className="map-labels" role="group" aria-label={`Labels of ${b.name}`}><Labels board={p.board} onOp={p.onOp} onAskDelete={p.onAskDelete} /></div>
                      )}
                      {bMode === 'key' && p.board?.id === b.id && <KeyFields board={p.board} onSave={(key) => p.onOp({ kind: 'key', key })} onDone={() => setAct(null)} />}
                      {bMode === 'archived' && p.board?.id === b.id && <ArchivedCards board={p.board} onOp={p.onOp} onAskDelete={p.onAskDelete} />}
                    </div>
                  );
                })}
                {act?.kind === 'new-board' && act.ws === w.id ? (
                  <div className="map-row board-row adding">
                    <span className="map-open"><NameField autoFocus value="" placeholder="Board name, e.g. the app or the site" label={`New board in ${w.name}`} onSave={(v) => p.onNewBoard(w.id, v)} onDone={() => setAct(null)} /></span>
                  </div>
                ) : (
                  <button className="pop-item compact board-add" onClick={() => setAct({ kind: 'new-board', ws: w.id })}><Plus size={14} /> New board</button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="pop-section">
        {act?.kind === 'new-ws' ? (
          <NameField autoFocus value="" placeholder="Workspace name, e.g. the client" label="New workspace" onSave={p.onNewWorkspace} onDone={() => setAct(null)} />
        ) : (
          <button className="pop-item map-new" disabled={!!p.error} onClick={() => setAct({ kind: 'new-ws' })}>
            <span className="pop-icon"><Plus size={16} /></span>
            <span className="pop-text"><b>New workspace</b><small>One per client: its boards, its hourly rate and its payments</small></span>
          </button>
        )}
      </div>
      <div className="pop-section agents-section">
        <AgentsEntry onOpen={p.onAgents} />
      </div>
    </>
  );
}
