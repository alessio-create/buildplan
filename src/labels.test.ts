// Labels the person manages (src/model.ts addLabel, label, deleteLabel): made, renamed, recoloured and moved between
// groups with one priority per card kept, deleted off every card and filter, each change said on the cards that held
// the label; a delete waits for its Undo like a card's (src/boards.ts withPending); Claude makes one with create_label.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LABEL_COLORS, NotFound, applyLogged, applyOp, checkWorkspace, newBoard, newWorkspace, type Board, type Op } from './model.ts';
import { withPending } from './boards.ts';

process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-labels-'));
const store = await import('../server/store.ts');
const { callTool } = await import('../server/tools.ts');

/** A board with the default labels and three cards: A (Alta, Feature), B (Feature), C (none). */
function made() {
  const b = newBoard('Labels');
  const lab = (n: string) => b.labels.find((l) => l.name === n)!.id;
  const col = b.columns[1].id;
  for (const [t, id] of [['A', 'carda111'], ['B', 'cardb111'], ['C', 'cardc111']]) applyOp(b, { kind: 'addCard', columnId: col, title: t, id });
  applyOp(b, { kind: 'card', cardId: 'carda111', labelIds: [lab('Alta'), lab('Feature')] });
  applyOp(b, { kind: 'card', cardId: 'cardb111', labelIds: [lab('Feature')] });
  b.views.find((v) => v.type === 'dashboard')!.id = 'dash1111'; // the board's own dashboard, under a known id
  b.views.find((v) => v.id === 'dash1111')!.filter = { labelIds: [lab('Feature')], who: ['Alessio'] }; // as a file from before phase 16 holds it
  return { b, lab };
}
const log = (b: Board, id: string) => (b.cards.find((c) => c.id === id)!.activity ?? []).map((a) => `${a.by}: ${a.text}`);
const refused = (b: Board, op: Op, why: RegExp | typeof NotFound) => {
  const same = structuredClone(b);
  assert.throws(() => applyOp(b, op), why as RegExp);
  assert.deepEqual(b, same, 'a refusal changes nothing');
};

test('a label is made with a new name, a colour of the palette and a group; the board keeps its shape', () => {
  const { b } = made();
  applyLogged(b, { kind: 'addLabel', name: '  Cliente  ', color: '#14b8a6', group: 'other', id: 'labnew11' }, 'Alessio');
  assert.deepEqual(b.labels.at(-1), { id: 'labnew11', name: 'Cliente', color: '#14b8a6', group: 'other' });
  assert.ok(b.cards.every((c) => !c.activity?.length), 'on no card yet: said nowhere');
  refused(b, { kind: 'addLabel', name: 'cliente', color: '#14b8a6', group: 'type' }, /a label «Cliente» already/);
  refused(b, { kind: 'addLabel', name: 'Viola', color: '#8b5cf6', group: 'type' }, /colour is one of Grey/);
  refused(b, { kind: 'addLabel', name: 'Viola', color: '#14b8a6', group: 'urgent' as 'type' }, /priority, a type, a phase or other/);
  refused(b, { kind: 'addLabel', name: ' ', color: '#14b8a6', group: 'type' }, /1 to 40/);
  refused(b, { kind: 'addLabel', name: 'x'.repeat(41), color: '#14b8a6', group: 'type' }, /1 to 40/);
  refused(b, { kind: 'addLabel', name: 'Again', color: '#14b8a6', group: 'type', id: 'carda111' }, /taken/);
  const w = newWorkspace('W');
  w.boards.push(b);
  assert.doesNotThrow(() => checkWorkspace(JSON.parse(JSON.stringify(w))));
  assert.ok(LABEL_COLORS.every(([hex]) => !/^#(8b5cf6|a855f7|7c3aed|9333ea)$/.test(hex)), 'no purple in the palette');
});

test('a rename, a new colour and a new group are said on every card that holds the label, and only there', () => {
  const { b, lab } = made();
  const feature = lab('Feature');
  applyLogged(b, { kind: 'label', labelId: feature, name: 'Funzione', color: '#22c55e' }, 'Alessio');
  assert.deepEqual(b.labels.find((l) => l.id === feature), { id: feature, name: 'Funzione', color: '#22c55e', group: 'type' });
  assert.deepEqual(log(b, 'carda111'), ['Alessio: renamed label Feature to Funzione, made label Funzione green']);
  assert.deepEqual(log(b, 'cardb111'), ['Alessio: renamed label Feature to Funzione, made label Funzione green']);
  assert.deepEqual(log(b, 'cardc111'), []);
  applyLogged(b, { kind: 'label', labelId: feature, name: 'Funzione', color: '#22c55e' }, 'Alessio'); // nothing new: nothing said
  assert.equal(log(b, 'carda111').length, 1);
  applyLogged(b, { kind: 'label', labelId: feature, group: 'other' }, 'Claude');
  assert.deepEqual(log(b, 'cardb111').at(-1), 'Claude: moved label Funzione to Other');
  refused(b, { kind: 'label', labelId: lab('Bassa'), name: 'funzione' }, /already/);
  refused(b, { kind: 'label', labelId: 'nothere1', name: 'X' }, NotFound);
  refused(b, { kind: 'label', labelId: feature, color: 'teal' }, /colour/);
});

test('a label moves to Priority only when no card would hold two priorities', () => {
  const { b, lab } = made();
  refused(b, { kind: 'label', labelId: lab('Feature'), group: 'priority' }, /«A» has a priority already/);
  applyOp(b, { kind: 'card', cardId: 'carda111', labelIds: [lab('Feature')] }); // A drops Alta
  applyOp(b, { kind: 'label', labelId: lab('Feature'), group: 'priority' });
  assert.equal(b.labels.find((l) => l.id === lab('Feature'))!.group, 'priority');
  // and the one-priority rule holds for it from now on
  assert.throws(() => applyOp(b, { kind: 'card', cardId: 'cardb111', labelIds: [lab('Feature'), lab('Alta')] }), /one priority/);
});

test('a deleted label leaves every card and every filter, said on each card that held it; the rest is kept', () => {
  const { b, lab } = made();
  const feature = lab('Feature');
  applyLogged(b, { kind: 'deleteLabel', labelId: feature }, 'Alessio');
  assert.ok(!b.labels.some((l) => l.id === feature));
  assert.deepEqual(b.cards.find((c) => c.id === 'carda111')!.labelIds, [lab('Alta')]);
  assert.deepEqual(b.cards.find((c) => c.id === 'cardb111')!.labelIds, []);
  assert.deepEqual(b.views.find((v) => v.id === 'dash1111')!.filter, { who: ['Alessio'] }, 'an emptied label filter goes');
  assert.deepEqual(log(b, 'carda111'), ['Alessio: removed label Feature: deleted from the board']);
  assert.deepEqual(log(b, 'cardc111'), []);
  refused(b, { kind: 'deleteLabel', labelId: feature }, NotFound);
});

test('a label delete waits for its Undo: hidden on screen, whole on the disk until it is sent', () => {
  const w = store.createWorkspace('Undo labels');
  const made = store.createBoard(w.id, 'Board');
  const alta = made.labels.find((l) => l.name === 'Alta')!.id;
  store.changeBoard(w.id, made.id, { kind: 'addCard', columnId: made.columns[0].id, title: 'Urgent', id: 'urgent11' });
  store.changeBoard(w.id, made.id, { kind: 'card', cardId: 'urgent11', labelIds: [alta] });
  const disk = () => store.readWorkspace(w.id)!.boards[0];
  const before = disk();
  const shown = withPending(before, { ws: w.id, board: made.id, op: { kind: 'deleteLabel', labelId: alta }, name: 'label Alta' });
  assert.ok(!shown.labels.some((l) => l.id === alta) && !shown.cards[0].labelIds.length, 'gone on screen');
  assert.deepEqual(disk(), before, 'kept on the disk: Undo just forgets it');
  store.changeBoard(w.id, made.id, { kind: 'deleteLabel', labelId: alta }); // the time is up: sent
  assert.deepEqual(disk().cards[0].labelIds, []);
  assert.equal(disk().cards[0].activity!.at(-1)!.text, 'removed label Alta: deleted from the board');
  assert.throws(() => store.changeBoard(w.id, made.id, { kind: 'deleteLabel', labelId: alta }), NotFound); // already gone: the app ignores a 404
});

test('Claude makes a label with create_label, by colour name; it can then put it on a card; it deletes none', () => {
  const ok = (name: string, args: object) => { const r = callTool(name, args); assert.ok(!r.isError, r.content[0].text); return r.content[0].text; };
  const no = (name: string, args: object) => { const r = callTool(name, args); assert.equal(r.isError, true, r.content[0].text); return r.content[0].text; };
  ok('create_board', { workspace: 'Agente', board: 'Piano' });
  assert.match(ok('create_label', { board: 'Piano', name: 'Design', group: 'other', color: 'teal' }), /^Made label Design \[\w+\] \(other, Teal\) on Piano\. Labels: .*Design \(other\)/);
  assert.match(ok('create_label', { board: 'Piano', name: 'Backend' }), /\(type, (Slate|Stone|Green|Pink)\)/, 'a colour the board does not use yet, type by default');
  assert.match(no('create_label', { board: 'Piano', name: 'design' }), /already/);
  assert.match(no('create_label', { board: 'Piano', name: 'Viola', color: 'purple' }), /No colour «purple»\. Colours: Grey/);
  const card = /\[(\w+)\]/.exec(ok('create_card', { board: 'Piano', column: 'In coda', title: 'Mockup', labels: ['design'] }))![1];
  assert.match(ok('get_card', { card }), /Labels: Design/);
  assert.equal(callTool('delete_label', {}).isError, true);
});
