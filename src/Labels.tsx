// The board's labels, by group: picked for a card (the "+" by the open card's title) and made, renamed, recoloured, moved
// to another group and deleted, there and in the board menu ("Labels"). A delete goes at once with Undo, off every card
// that has it (App, src/boards.ts Pending). The colours are LABEL_COLORS only; the server checks every change again.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Doomed } from './BoardMenu.tsx';
import { LABEL_COLORS, LABEL_MAX, ONE_OF, newId, toggledLabels, type Board, type Card, type Label, type Op } from './model.ts';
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
        <select className="lb-group" value={d.group} aria-label="Group" onChange={(e) => setD({ ...d, group: e.target.value as Label['group'] })}>
          {GROUPS.map(([g, n]) => <option key={g} value={g}>{n}</option>)}
        </select>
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

/**
 * The labels by group, each with its pencil to edit it, and "New label" at the foot. With `card`, a click puts a label on
 * the card or takes it off (a priority replaces the other one); without, each says how many cards have it.
 */
export default function Labels({ board, card, onOp, onAskDelete }: { board: Board; card?: Card; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void }) {
  const [edit, setEdit] = useState<Draft | null>(null);
  const done = (back: string) => { setEdit(null); focusLater(back); };
  const form = (draft: Draft, back: string) => <LabelForm key={draft.id ?? 'new'} board={board} draft={draft} onOp={onOp} onAskDelete={onAskDelete} onDone={() => done(back)} />;
  const unused = LABEL_COLORS.find(([hex]) => !board.labels.some((l) => l.color === hex))?.[0] ?? LABEL_COLORS[0][0];
  return (
    <div className="lb">
      {GROUPS.map(([group, gname]) => {
        const ls = board.labels.filter((l) => l.group === group);
        if (!ls.length) return null;
        return (
          <div key={group} className="lb-groupbox" role="group" aria-label={gname}>
            <div className="lb-label">{gname}{ONE_OF.includes(group) && <span> · one of</span>}</div>
            {ls.map((l) => {
              if (edit?.id === l.id) return form(edit, `[data-label="${l.id}"] .lb-edit`);
              const on = !!card?.labelIds.includes(l.id);
              const dot = <i style={{ background: l.color }} aria-hidden="true" />;
              return (
                <div key={l.id} className="lb-item" data-label={l.id}>
                  {card ? (
                    <button type="button" role={ONE_OF.includes(group) ? 'radio' : 'checkbox'} aria-checked={on} className="lb-pick"
                      onClick={() => onOp({ kind: 'card', cardId: card.id, labelIds: toggledLabels(board, card, l.id) })}>
                      {dot}<span>{l.name}</span>{on && <Check size={14} className="lb-on" aria-hidden="true" />}
                    </button>
                  ) : (
                    <span className="lb-pick">{dot}<span>{l.name}</span><small>{cardsText(board.cards.filter((c) => c.labelIds.includes(l.id)).length)}</small></span>
                  )}
                  <button type="button" className="ghost icon small lb-edit" aria-label={`Edit label ${l.name}`} title="Rename, colour, group, delete"
                    onClick={() => setEdit({ id: l.id, name: l.name, color: l.color, group: l.group })}><Pencil size={13} /></button>
                </div>
              );
            })}
          </div>
        );
      })}
      {!board.labels.length && <p className="lb-none">No labels yet.</p>}
      {edit && edit.id === null
        ? form(edit, '.lb-new')
        : <button type="button" className="lb-new" onClick={() => setEdit({ id: null, name: '', color: unused, group: 'type' })}><Plus size={14} /> New label</button>}
    </div>
  );
}
