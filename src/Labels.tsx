// The board's labels, by group: picked for cards (LabelList, one picker in the card menu, quick edit, the selection bar and
// the "+" by the open card's title) and made, renamed, recoloured, moved to another group and deleted, there and in the
// board menu ("Labels"). A delete goes at once with Undo, off every card that has it (App, src/boards.ts Pending). The
// colours are LABEL_COLORS only; the server checks every change again.
import { Fragment, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Check, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Doomed } from './BoardMenu.tsx';
import { Pick } from './Pick.tsx';
import { LABEL_COLORS, LABEL_MAX, ONE_OF, labelsOf, newId, pickLabel, type Board, type Card, type Label, type Op } from './model.ts';
import './labels.css';

export const GROUPS: [Label['group'], string][] = [['priority', 'Priority'], ['type', 'Type'], ['phase', 'Phase'], ['other', 'Other']];
type Draft = { id: string | null; name: string; color: string; group: Label['group'] };
const cardsText = (n: number) => (n === 1 ? '1 card' : `${n} cards`);
const focusLater = (selector: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(selector)?.focus());

/** A label's name, colour and group, new or as it is; Enter or Save keeps it, Escape or Cancel leaves it as it was. */
function LabelForm({ board, draft, onDone, onOp, onAskDelete }: {
  board: Board; draft: Draft; onDone: () => void; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void;
}) {
  const [d, setD] = useState(draft);
  // Opened in a scrolling list (the picker, the board menu): the whole form comes into view, its Save row too.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const label = d.id ? board.labels.find((l) => l.id === d.id) : undefined;
  const name = d.name.trim();
  const twin = board.labels.find((l) => l !== label && l.name.toLowerCase() === name.toLowerCase());
  const uses = label ? board.cards.filter((c) => c.labelIds.includes(label.id)) : [];
  const groupOf = (id: string) => board.labels.find((l) => l.id === id)?.group;
  const clash = label && ONE_OF.includes(d.group) && label.group !== d.group ? uses.filter((c) => c.labelIds.some((id) => groupOf(id) === d.group)).length : 0;
  const error = twin ? `There is a label «${twin.name}» already.` : clash ? `${cardsText(clash)} with it ${clash === 1 ? 'has' : 'have'} a ${d.group} already: a card has one at most.` : '';
  const save = () => {
    if (!name || error) return;
    if (!label) onOp({ kind: 'addLabel', name, color: d.color, group: d.group, id: newId() });
    else if (name !== label.name || d.color !== label.color || d.group !== label.group) {
      // only what changed: a colour from before the palette is kept as it is
      onOp({ kind: 'label', labelId: label.id, name: name !== label.name ? name : undefined, color: d.color !== label.color ? d.color : undefined, group: d.group !== label.group ? d.group : undefined });
    }
    onDone();
  };
  return (
    <form ref={form} className="lb-form" aria-label={label ? `Edit label ${label.name}` : 'New label'} onSubmit={(e) => { e.preventDefault(); save(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onDone(); } }}>
      <div className="lb-top">
        <input className="lb-name" autoFocus maxLength={LABEL_MAX} value={d.name} placeholder="Label name" aria-label="Label name" aria-invalid={!!error}
          onChange={(e) => setD({ ...d, name: e.target.value })} />
        <Pick className="lb-group" label="Group" value={d.group} groups={[{ options: GROUPS.map(([g, n]) => ({ value: g, label: n })) }]} onPick={(v) => setD({ ...d, group: v as Label['group'] })} />
      </div>
      <div className="lb-swatches" role="group" aria-label="Colour">
        {LABEL_COLORS.map(([hex, n]) => (
          <button key={hex} type="button" className="lb-swatch" style={{ '--a': hex } as CSSProperties} aria-label={n} title={n} aria-pressed={d.color === hex}
            onClick={() => setD({ ...d, color: hex })} />
        ))}
      </div>
      <div className="lb-preview"><span className="lb-pill" style={{ '--a': d.color } as CSSProperties}>{name || 'Label'}</span>
        {label && <small>On {cardsText(uses.length)}</small>}
      </div>
      {error && <p className="lb-error" role="alert">{error}</p>}
      <div className="lb-row">
        {label && (
          <button type="button" className="ghost small danger" onClick={() => { onDone(); onAskDelete({ kind: 'label', label: label.id, name: label.name, cards: uses.length }); }}>
            <Trash2 size={13} /> Delete
          </button>
        )}
        <span className="spacer" />
        <button type="button" className="ghost small" onClick={onDone}>Cancel</button>
        <button type="submit" className="primary small" disabled={!name || !!error}>{label ? 'Save' : 'Add label'}</button>
      </div>
    </form>
  );
}

/** Up and Down (Home and End, off a field) move the focus among `items`; at either end the key goes on to a menu around. */
export function moveFocus(e: KeyboardEvent, items: HTMLElement[]) {
  const t = e.target as HTMLElement;
  const i = items.indexOf(t);
  if (i < 0 || ((e.key === 'Home' || e.key === 'End') && t.matches('input'))) return;
  const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1;
  if (to < 0 || to >= items.length || to === i) return;
  e.preventDefault();
  e.stopPropagation();
  items[to].focus();
}
/** More labels than this on the board: a field to find one by name heads the list. */
const FIND_FROM = 9;

/**
 * The board's labels by group: one picker wherever a card's labels are chosen (the card menu, quick edit and the selection
 * bar's Labels, the open card's "+"), the same look in each. With `cards`: the labels they all have head the list as chips;
 * each label is a row to click (`onPick`), a radio in a pick-one group (priority, phase), a checkbox in the others, mixed
 * with a count when only some of the cards have it; a picked label's name is its chip. Without: each says how many cards
 * have it. `menu`: inside a menu, so menu item roles. `row`: wraps each label's row (the pencil, the label's form).
 */
export function LabelList({ board, cards, menu, onPick, row = (_l, el) => el }: {
  board: Board; cards?: Card[]; menu?: boolean; onPick?: (l: Label) => void; row?: (l: Label, el: ReactNode) => ReactNode;
}) {
  const [q, setQ] = useState('');
  const find = q.trim().toLowerCase();
  const groups = GROUPS.map(([group, gname]) => ({ group, gname, ls: board.labels.filter((l) => l.group === group && (!find || l.name.toLowerCase().includes(find))) }));
  const shown = groups.flatMap((g) => g.ls);
  const has = (l: Label) => cards?.filter((c) => c.labelIds.includes(l.id)).length ?? 0;
  const now = cards && labelsOf(board, board.labels.filter((l) => cards.length && has(l) === cards.length).map((l) => l.id));
  return (
    <div className="lb-list" onKeyDown={(e) => moveFocus(e, [...e.currentTarget.querySelectorAll<HTMLElement>('.lb-find, button.lb-pick')])}>
      {now && (
        <div className="lb-now">
          <span className="lb-now-head">{cards!.length === 1 ? 'On this card' : cards!.length === 2 ? 'On both cards' : `On all ${cards!.length} cards`}</span>
          {now.length
            ? <span className="lb-now-chips">{now.map((l) => <span key={l.id} className="lb-tag on" title={l.name} style={{ '--a': l.color } as CSSProperties}>{l.name}</span>)}</span>
            : <span className="lb-now-none">No labels yet</span>}
        </div>
      )}
      {board.labels.length >= FIND_FROM && (
        <input className="lb-find" type="search" value={q} placeholder="Find a label" aria-label="Find a label" autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && shown[0] && onPick) { e.preventDefault(); onPick(shown[0]); } }} />
      )}
      {groups.map(({ group, gname, ls }) => {
        if (!ls.length) return null;
        const one = ONE_OF.includes(group);
        return (
          <div key={group} className="lb-set" role={!menu && cards && one ? 'radiogroup' : 'group'} aria-label={gname}>
            <div className="lb-head" aria-hidden="true">{gname}<small>{one ? 'pick one' : 'pick any'}</small></div>
            {ls.map((l) => {
              const style = { '--a': l.color } as CSSProperties;
              if (!cards) {
                const uses = board.cards.filter((c) => c.labelIds.includes(l.id)).length;
                return <Fragment key={l.id}>{row(l, <span className="lb-pick" title={l.name}><span className="lb-tag" style={style}>{l.name}</span><small>{cardsText(uses)}</small></span>)}</Fragment>;
              }
              const n = has(l), on = n === cards.length, some = n > 0 && !on;
              return (
                <Fragment key={l.id}>
                  {row(l, (
                    <button type="button" className="lb-pick" title={l.name} data-on={on || undefined}
                      role={`${menu ? 'menuitem' : ''}${one ? 'radio' : 'checkbox'}`} aria-checked={on ? true : some && !one ? 'mixed' : false}
                      onClick={() => onPick?.(l)}>
                      <span className={`lb-mark${one ? ' one' : ''}`} aria-hidden="true">{on && !one && <Check size={12} strokeWidth={3} />}{some && <Minus size={12} strokeWidth={3} />}</span>
                      <span className={`lb-tag${on ? ' on' : ''}`} style={style}>{l.name}</span>
                      {some && <small><span aria-hidden="true">{n}/{cards.length}</span><span className="sr-only"> on {n} of {cards.length} cards</span></small>}
                    </button>
                  ))}
                </Fragment>
              );
            })}
          </div>
        );
      })}
      {find && !shown.length && <p className="lb-none">No label has «{q.trim()}» in its name.</p>}
    </div>
  );
}

/**
 * The labels as LabelList shows them, each with its pencil to edit it, and "New label" at the foot. With `card`, a click puts
 * a label on the card or takes it off (a priority or a phase replaces the one there); without, each says how many cards have it.
 */
export default function Labels({ board, card, onOp, onAskDelete }: { board: Board; card?: Card; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void }) {
  const [edit, setEdit] = useState<Draft | null>(null);
  const done = (back: string) => { setEdit(null); focusLater(back); };
  const form = (draft: Draft, back: string) => <LabelForm key={draft.id ?? 'new'} board={board} draft={draft} onOp={onOp} onAskDelete={onAskDelete} onDone={() => done(back)} />;
  const unused = LABEL_COLORS.find(([hex]) => !board.labels.some((l) => l.color === hex))?.[0] ?? LABEL_COLORS[0][0];
  return (
    <div className="lb">
      <LabelList board={board} cards={card && [card]}
        onPick={(l) => { if (card) for (const x of pickLabel(board, [card], l.id)) onOp({ kind: 'card', ...x }); }}
        row={(l, el) => (edit?.id === l.id ? form(edit, `[data-label="${l.id}"] .lb-edit`) : (
          <div className="lb-item" data-label={l.id}>
            {el}
            <button type="button" className="ghost icon small lb-edit" aria-label={`Edit label ${l.name}`} title="Rename, colour, group, delete"
              onClick={() => setEdit({ id: l.id, name: l.name, color: l.color, group: l.group })}><Pencil size={13} /></button>
          </div>
        ))} />
      {!board.labels.length && <p className="lb-none">No labels yet.</p>}
      {edit && edit.id === null
        ? form(edit, '.lb-new')
        : <button type="button" className="lb-new" onClick={() => setEdit({ id: null, name: '', color: unused, group: 'type' })}><Plus size={14} /> New label</button>}
    </div>
  );
}
