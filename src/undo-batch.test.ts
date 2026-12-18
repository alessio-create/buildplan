// The Undo of the selection bar (and of an archive) reverses only what the batch changed, against the board as it is when
// Undo is pressed: places by index among the column's cards (never `order`), one restore per archived card at its old place,
// batches of BATCH_MAX at most, a field changed since left alone, a label or card deleted since skipped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from './model.ts';
import { applyLogged, applyOp, cardsIn, newBoard, type Board, type Op } from './model.ts';

/**
 * Undo pressed on `now` for the batch that took `before` to `after` on cards `ids`: the ops the app sends, in order.
 * (Without undoOps, the app of f1bb42f: the snapshot undoOf, sent as one op or one batch.)
 */
function undoNow(before: Board, after: Board, ids: string[], now: Board): Op[] {
  const m = M as unknown as Record<string, (...a: unknown[]) => Op[]>;
  if (m.undoOps) return m.inBatches(m.undoOps(now, M.undoOf(before, after, ids)));
  const ops = M.undoOf(before, after, ids) as unknown as Op[];
  return [ops.length === 1 ? ops[0] : { kind: 'batch', ops }];
}
/** The batch `ops` on `b` as the selection bar sends it (logged, as the server does): the board before and after it. */
function batch(b: Board, ops: Op[]) {
  const before = structuredClone(b);
  applyLogged(b, { kind: 'batch', ops }, 'Alessio');
  return { before, after: structuredClone(b), ids: ops.map((o) => ('cardId' in o ? o.cardId : '')) };
}
const undo = (b: Board, u: ReturnType<typeof batch>) => { for (const op of undoNow(u.before, u.after, u.ids, b)) applyLogged(b, op, 'Alessio'); };
const titles = (b: Board, col: string) => cardsIn(b, col).map((c) => c.title);
const label = (b: Board, name: string) => b.labels.find((l) => l.name === name)!.id;

/** Alfa, Beta (Alta, Giuseppe), Gamma, Delta in In coda, Epsilon in In corso. */
function seeded() {
  const b = newBoard('Sito');
  const coda = b.columns[1].id, corso = b.columns[2].id;
  for (const t of ['Alfa', 'Beta', 'Gamma', 'Delta']) applyOp(b, { kind: 'addCard', columnId: coda, title: t, id: `${t.toLowerCase()}0001`.slice(0, 8) });
  applyOp(b, { kind: 'addCard', columnId: corso, title: 'Epsilon', id: 'epsi0001' });
  applyOp(b, { kind: 'card', cardId: 'beta0001', labelIds: [label(b, 'Alta')], who: 'Giuseppe' });
  return { b, coda, corso };
}

test('(1) a label-only batch, then Undo: places and activity as they were, no false "moved within"', () => {
  const { b, coda } = seeded();
  // Orders with gaps, as a file can hold them (checkWorkspace takes any number; the next change numbers them again).
  for (const c of b.cards) c.order *= 10;
  const feature = label(b, 'Feature');
  const u = batch(b, ['beta0001', 'gamma000'].map((id): Op => ({ kind: 'card', cardId: id, labelIds: [...b.cards.find((c) => c.id === id)!.labelIds, feature] })));
  const lines = (id: string) => b.cards.find((c) => c.id === id)!.activity!.map((a) => a.text);
  const had = { beta: lines('beta0001'), gamma: lines('gamma000') };
  undo(b, u);
  assert.deepEqual(titles(b, coda), ['Alfa', 'Beta', 'Gamma', 'Delta']);
  assert.deepEqual(lines('beta0001'), [...had.beta, 'removed label Feature']);
  assert.deepEqual(lines('gamma000'), [...had.gamma, 'removed label Feature']);
});

test('(2) archive 300 cards, then Undo: all 300 back, each in its place', () => {
  const b = newBoard('Grande');
  const coda = b.columns[1].id;
  for (let i = 0; i < 400; i++) applyOp(b, { kind: 'addCard', columnId: coda, title: `C${i}` });
  const was = titles(b, coda);
  const gone = cardsIn(b, coda).filter((_, i) => i % 4).map((c): Op => ({ kind: 'archiveCard', cardId: c.id }));
  assert.equal(gone.length, 300);
  const u = batch(b, gone);
  assert.equal(cardsIn(b, coda).length, 100);
  undo(b, u);
  assert.deepEqual(titles(b, coda), was);
  assert.equal(b.archived, undefined);
});

test('(3) a due date set after a Move to survives its Undo; the cards still go back', () => {
  const { b, coda, corso } = seeded();
  const u = batch(b, ['alfa0001', 'gamma000'].map((id): Op => ({ kind: 'card', cardId: id, columnId: corso })));
  assert.deepEqual(titles(b, corso), ['Epsilon', 'Alfa', 'Gamma']);
  applyLogged(b, { kind: 'card', cardId: 'alfa0001', due: '2027-02-01' }, 'Alessio');
  undo(b, u);
  assert.deepEqual(titles(b, coda), ['Alfa', 'Beta', 'Gamma', 'Delta']);
  assert.equal(b.cards.find((c) => c.id === 'alfa0001')!.due, '2027-02-01');
});

test('(4) a label deleted meanwhile does not block the Undo of the other changes', () => {
  const { b, coda, corso } = seeded();
  const u = batch(b, ['alfa0001', 'beta0001'].map((id): Op => ({ kind: 'card', cardId: id, columnId: corso, who: 'Lorenzo' })));
  applyLogged(b, { kind: 'deleteLabel', labelId: label(b, 'Alta') }, 'Alessio'); // Beta had it before the batch
  undo(b, u);
  assert.deepEqual(titles(b, coda), ['Alfa', 'Beta', 'Gamma', 'Delta']);
  assert.equal(b.cards.find((c) => c.id === 'beta0001')!.who, 'Giuseppe');
  assert.equal(b.cards.find((c) => c.id === 'alfa0001')!.who, undefined);
});

test('only what is left: a field changed since stays, a card gone is skipped, nothing left is said as nothing', () => {
  const { b, coda } = seeded();
  const feature = label(b, 'Feature');
  const u = batch(b, ['alfa0001', 'gamma000', 'delta000'].map((id): Op => ({ kind: 'card', cardId: id, labelIds: [feature], who: 'Lorenzo' })));
  applyLogged(b, { kind: 'card', cardId: 'alfa0001', who: 'Hodaya' }, 'Alessio');
  applyLogged(b, { kind: 'deleteCard', cardId: 'delta000' }, 'Alessio');
  undo(b, u);
  const card = (id: string) => b.cards.find((c) => c.id === id)!;
  assert.equal(card('alfa0001').who, 'Hodaya');
  assert.deepEqual(card('alfa0001').labelIds, []);
  assert.equal(card('gamma000').who, undefined);
  assert.deepEqual(titles(b, coda), ['Alfa', 'Beta', 'Gamma']);
  // A labels-only change whose label was deleted since: nothing to undo, so nothing is sent.
  const v = batch(b, [{ kind: 'card', cardId: 'gamma000', labelIds: [feature] }]);
  applyLogged(b, { kind: 'deleteLabel', labelId: feature }, 'Alessio');
  assert.deepEqual(undoNow(v.before, v.after, v.ids, b), []);
});

test('one archived card, Undo: one restore, to its old place', () => {
  const { b, coda } = seeded();
  const u = batch(b, [{ kind: 'archiveCard', cardId: 'beta0001' }]);
  const ops = undoNow(u.before, u.after, u.ids, b);
  assert.deepEqual(ops, [{ kind: 'restoreCard', cardId: 'beta0001', index: 1 }]);
  undo(b, u);
  assert.deepEqual(titles(b, coda), ['Alfa', 'Beta', 'Gamma', 'Delta']);
  assert.deepEqual(b.cards.find((c) => c.id === 'beta0001')!.activity!.map((a) => a.text).slice(-2), ['archived the card from In coda', 'restored the card to In coda']);
});

test('an Undo past BATCH_MAX goes as several batches, in order', () => {
  const op: Op = { kind: 'restoreCard', cardId: 'alfa0001' };
  const sizes = M.inBatches(Array(M.BATCH_MAX * 2 + 1).fill(op)).map((o) => (o.kind === 'batch' ? o.ops.length : 1));
  assert.deepEqual(sizes, [M.BATCH_MAX, M.BATCH_MAX, 1]);
});
