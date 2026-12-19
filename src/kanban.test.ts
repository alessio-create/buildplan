// The Kanban's changes (src/model.ts applyOp): add, move, reorder and delete cards, the order always 0..n-1 per column,
// one priority per card, a column deleted only when empty, an unknown id refused with nothing changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NotFound, applyOp, cardsIn, checkWorkspace, newBoard, newWorkspace, pickLabel, toggledLabels, type Board } from './model.ts';

const board = () => {
  const b = newBoard('Test');
  const [a, c] = b.columns;
  for (const t of ['A1', 'A2', 'A3']) applyOp(b, { kind: 'addCard', columnId: a.id, title: t });
  for (const t of ['C1', 'C2']) applyOp(b, { kind: 'addCard', columnId: c.id, title: t });
  return b;
};
const titles = (b: Board, col: number) => cardsIn(b, b.columns[col].id).map((k) => k.title);
const card = (b: Board, title: string) => b.cards.find((k) => k.title === title)!;
/** Every column's orders are exactly 0..n-1. */
const tidy = (b: Board) => {
  for (const col of b.columns) assert.deepEqual(cardsIn(b, col.id).map((k) => k.order), cardsIn(b, col.id).map((_, i) => i), col.name);
};

test('cards are added at the end of their column, trimmed, with an id of their own; the board keeps its shape', () => {
  const b = board();
  assert.deepEqual(titles(b, 0), ['A1', 'A2', 'A3']);
  assert.deepEqual(titles(b, 1), ['C1', 'C2']);
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: '  A4  ', id: 'given1234' });
  assert.equal(card(b, 'A4').id, 'given1234');
  assert.equal(new Set(b.cards.map((k) => k.id)).size, 6);
  tidy(b);
  const w = newWorkspace('W');
  w.boards.push(b);
  assert.doesNotThrow(() => checkWorkspace(JSON.parse(JSON.stringify(w))));
});

test('a card moves across columns and reorders inside one; the orders stay 0..n-1', () => {
  const b = board();
  applyOp(b, { kind: 'card', cardId: card(b, 'A1').id, columnId: b.columns[1].id, index: 1 });
  assert.deepEqual(titles(b, 0), ['A2', 'A3']);
  assert.deepEqual(titles(b, 1), ['C1', 'A1', 'C2']);
  tidy(b);
  applyOp(b, { kind: 'card', cardId: card(b, 'C2').id, index: 0 });
  assert.deepEqual(titles(b, 1), ['C2', 'C1', 'A1']);
  applyOp(b, { kind: 'card', cardId: card(b, 'C2').id, index: 99 }); // past the end: the end
  assert.deepEqual(titles(b, 1), ['C1', 'A1', 'C2']);
  applyOp(b, { kind: 'card', cardId: card(b, 'A2').id, columnId: b.columns[2].id }); // no index: the end of an empty column
  assert.deepEqual(titles(b, 2), ['A2']);
  tidy(b);
});

test('a deleted card leaves no gap in its column and no dependency behind', () => {
  const b = board();
  card(b, 'A3').dependsOn.push(card(b, 'A2').id);
  applyOp(b, { kind: 'deleteCard', cardId: card(b, 'A2').id });
  assert.deepEqual(titles(b, 0), ['A1', 'A3']);
  assert.deepEqual(card(b, 'A3').dependsOn, []);
  tidy(b);
});

test('duplicated or gapped orders (a file edited by hand) are renumbered on the next change', () => {
  const b = board();
  for (const k of b.cards) k.order = 7;
  applyOp(b, { kind: 'card', cardId: card(b, 'A1').id, title: 'A1 renamed' });
  tidy(b);
  assert.deepEqual(titles(b, 0), ['A1 renamed', 'A2', 'A3'], 'ties keep the order they had');
});

test('a card has one priority at most: toggling Alta takes Media away; type labels add up', () => {
  const b = board();
  const k = card(b, 'A1');
  const id = (n: string) => b.labels.find((l) => l.name === n)!.id;
  const set = (labelId: string) => applyOp(b, { kind: 'card', cardId: k.id, labelIds: toggledLabels(b, k, labelId) });
  set(id('Media'));
  set(id('Feature'));
  set(id('Alta'));
  assert.deepEqual(k.labelIds, [id('Feature'), id('Alta')]);
  set(id('Ricerca'));
  assert.deepEqual(k.labelIds, [id('Feature'), id('Alta'), id('Ricerca')]);
  set(id('Alta')); // on again: off
  assert.deepEqual(k.labelIds, [id('Feature'), id('Ricerca')]);
  assert.throws(() => applyOp(b, { kind: 'card', cardId: k.id, labelIds: [id('Alta'), id('Bassa')] }), /one priority/);
  assert.throws(() => applyOp(b, { kind: 'card', cardId: k.id, labelIds: ['nolabel1'] }), NotFound);
  assert.deepEqual(k.labelIds, [id('Feature'), id('Ricerca')], 'a refused change changes nothing');
});

test('one picker for one card or several: a pick-one label replaces the one each had, a second click takes it off all', () => {
  const b = newBoard('Test');
  for (const t of ['A', 'B', 'C']) applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: t });
  applyOp(b, { kind: 'addLabel', name: 'Sito', color: '#14b8a6', group: 'phase', id: 'phase001' });
  applyOp(b, { kind: 'addLabel', name: 'Video', color: '#22c55e', group: 'phase', id: 'phase002' });
  const id = (n: string) => b.labels.find((l) => l.name === n)!.id;
  const [A, B, C] = ['A', 'B', 'C'].map((t) => card(b, t));
  const pick = (cards: typeof A[], n: string) => { for (const x of pickLabel(b, cards, id(n))) applyOp(b, { kind: 'card', ...x }); };
  applyOp(b, { kind: 'card', cardId: A.id, labelIds: [id('Media'), id('Feature'), id('Sito')] });
  applyOp(b, { kind: 'card', cardId: B.id, labelIds: [id('Alta')] });
  // Alta on all three: A's Media goes, B keeps its Alta untouched, C gets it
  assert.deepEqual(pickLabel(b, [A, B, C], id('Alta')).map((x) => x.cardId), [A.id, C.id], 'only the cards that change');
  pick([A, B, C], 'Alta');
  assert.deepEqual([A, B, C].map((k) => k.labelIds), [[id('Feature'), id('Sito'), id('Alta')], [id('Alta')], [id('Alta')]]);
  // a phase replaces the phase, a type adds up
  pick([A], 'Video');
  assert.deepEqual(A.labelIds, [id('Feature'), id('Alta'), id('Video')]);
  pick([A, C], 'Modifica');
  assert.deepEqual(A.labelIds, [id('Feature'), id('Alta'), id('Video'), id('Modifica')]);
  // every one has Alta: the click takes it off all
  pick([A, B, C], 'Alta');
  assert.ok([A, B, C].every((k) => !k.labelIds.includes(id('Alta'))));
  assert.deepEqual(pickLabel(b, [], id('Alta')), [], 'no cards: no change');
});

test('columns: added at the end, renamed, moved; deleted only when empty', () => {
  const b = board();
  applyOp(b, { kind: 'addColumn', name: ' Review ' });
  const review = b.columns.at(-1)!;
  assert.equal(review.name, 'Review');
  applyOp(b, { kind: 'column', columnId: review.id, name: 'QA', index: 0 });
  assert.deepEqual(b.columns.slice(0, 2).map((c) => c.name), ['QA', 'Ricevuto']);
  const full = b.columns[1];
  assert.throws(() => applyOp(b, { kind: 'deleteColumn', columnId: full.id }), /still holds 3 cards: move them/);
  assert.equal(b.columns[1], full);
  assert.equal(b.cards.length, 5, 'no card deleted or moved');
  applyOp(b, { kind: 'deleteColumn', columnId: review.id });
  assert.ok(!b.columns.some((c) => c.id === review.id));
  assert.throws(() => applyOp(b, { kind: 'column', columnId: full.id, name: '  ' }), /column name/);
});

test('unknown ids, bad titles, bad positions and unknown ops are refused, and change nothing', () => {
  const b = board();
  const before = JSON.stringify(b);
  const a = b.columns[0].id;
  const k = card(b, 'A1').id;
  assert.throws(() => applyOp(b, { kind: 'addCard', columnId: 'nocolumn1', title: 'X' }), NotFound);
  assert.throws(() => applyOp(b, { kind: 'card', cardId: 'nocard123', title: 'X' }), NotFound);
  assert.throws(() => applyOp(b, { kind: 'card', cardId: k, columnId: 'nocolumn1' }), NotFound);
  assert.throws(() => applyOp(b, { kind: 'deleteCard', cardId: 'nocard123' }), NotFound);
  assert.throws(() => applyOp(b, { kind: 'column', columnId: 'nocolumn1', name: 'X' }), NotFound);
  assert.throws(() => applyOp(b, { kind: 'deleteColumn', columnId: 'nocolumn1' }), NotFound);
  assert.throws(() => applyOp(b, { kind: 'addCard', columnId: a, title: '   ' }), /card title/);
  assert.throws(() => applyOp(b, { kind: 'addCard', columnId: a, title: 'x'.repeat(501) }), /card title/);
  assert.throws(() => applyOp(b, { kind: 'addCard', columnId: a, title: 'X', id: k }), /taken/);
  assert.throws(() => applyOp(b, { kind: 'addCard', columnId: a, title: 'X', id: '../x' }), /Not an id/);
  assert.throws(() => applyOp(b, { kind: 'card', cardId: k, index: -1 }), /position/);
  assert.throws(() => applyOp(b, { kind: 'card', cardId: k, index: 1.5 }), /position/);
  assert.throws(() => applyOp(b, { kind: 'card', cardId: k, title: 'Y', index: '2' as unknown as number }), /position/);
  assert.throws(() => applyOp(b, { kind: 'nope' } as never), /knows/);
  assert.equal(JSON.stringify(b), before);
});
