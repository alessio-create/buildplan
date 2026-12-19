// The card detail's changes (src/model.ts applyOp): fields, checklists and items, comments, dependencies without loops;
// every refusal changes nothing, on the board and on disk; and each op's address (ROUTES) through the real server routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NotFound, applyOp, checkWorkspace, newBoard, newWorkspace, type Board, type Op } from './model.ts';

const board = () => {
  const b = newBoard('Test');
  for (const t of ['A', 'B', 'C']) applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: t, id: `card${t.toLowerCase()}` });
  return b;
};
const card = (b: Board, id = 'carda') => b.cards.find((k) => k.id === id)!;
/** The op is refused with `error`, and the board is exactly as before. */
const refused = (b: Board, op: Op, error: RegExp | typeof NotFound) => {
  const before = JSON.stringify(b);
  assert.throws(() => applyOp(b, op), error);
  assert.equal(JSON.stringify(b), before);
};
const shapeOk = (b: Board) => {
  const w = newWorkspace('W');
  w.boards.push(b);
  assert.doesNotThrow(() => checkWorkspace(JSON.parse(JSON.stringify(w))));
};

test('a card\'s fields are set, and cleared with null; the board keeps its shape', () => {
  const b = board();
  applyOp(b, { kind: 'card', cardId: 'carda', description: '## Scope\n- login\n- **bookings**', due: '2026-12-31', hours: 12.5, days: 3, who: '  Giuseppe ' });
  assert.deepEqual(
    (({ description, due, hours, days, who }) => ({ description, due, hours, days, who }))(card(b)),
    { description: '## Scope\n- login\n- **bookings**', due: '2026-12-31', hours: 12.5, days: 3, who: 'Giuseppe' },
  );
  applyOp(b, { kind: 'card', cardId: 'carda', hours: 0 });
  assert.equal(card(b).hours, 0, '0 hours is a value, not empty');
  applyOp(b, { kind: 'card', cardId: 'carda', due: null, hours: null, days: null, who: '' });
  for (const k of ['due', 'hours', 'days', 'who']) assert.ok(!(k in card(b)), `${k} cleared`);
  assert.equal(card(b).description, '## Scope\n- login\n- **bookings**', 'left alone when not sent');
  shapeOk(b);
});

test('due, hours, days, who and description are checked', () => {
  const b = board();
  for (const due of ['2026-13-01', '2026-02-30', '31/12/2026', '2026-1-1', 20261231]) refused(b, { kind: 'card', cardId: 'carda', due: due as string }, /YYYY-MM-DD/);
  for (const hours of [-1, Number.NaN, Infinity, '3']) refused(b, { kind: 'card', cardId: 'carda', hours: hours as number }, /Hours are a number from 0/);
  refused(b, { kind: 'card', cardId: 'carda', days: -0.5 }, /Days are a number from 0/);
  refused(b, { kind: 'card', cardId: 'carda', who: 'x'.repeat(121) }, /up to 120/);
  refused(b, { kind: 'card', cardId: 'carda', who: 7 as unknown as string }, /up to 120/);
  refused(b, { kind: 'card', cardId: 'carda', description: 'x'.repeat(20_001) }, /description/);
  refused(b, { kind: 'card', cardId: 'carda', title: 'Ok', due: 'nope' }, /YYYY-MM-DD/); // one bad field: the good one is not saved either
});

test('dependencies: cards of the board, no loop, no self; a deleted card leaves none behind', () => {
  const b = board();
  applyOp(b, { kind: 'card', cardId: 'cardb', dependsOn: ['carda', 'carda'] });
  assert.deepEqual(card(b, 'cardb').dependsOn, ['carda'], 'once');
  applyOp(b, { kind: 'card', cardId: 'cardc', dependsOn: ['cardb'] });
  refused(b, { kind: 'card', cardId: 'carda', dependsOn: ['cardc'] }, /already waits for this card: that would make a loop/); // A -> C -> B -> A
  refused(b, { kind: 'card', cardId: 'carda', dependsOn: ['cardb'] }, /loop/);
  refused(b, { kind: 'card', cardId: 'carda', dependsOn: ['carda'] }, /itself/);
  refused(b, { kind: 'card', cardId: 'carda', dependsOn: ['nocard12'] }, NotFound);
  refused(b, { kind: 'card', cardId: 'carda', dependsOn: 'cardb' as unknown as string[] }, /list of card ids/);
  applyOp(b, { kind: 'card', cardId: 'cardc', dependsOn: ['cardb', 'carda'] }); // more edges, still no loop
  applyOp(b, { kind: 'deleteCard', cardId: 'cardb' });
  assert.deepEqual(card(b, 'cardc').dependsOn, ['carda']);
});

test('checklists: added, renamed, deleted; several per card', () => {
  const b = board();
  applyOp(b, { kind: 'addChecklist', cardId: 'carda', title: ' Backend ', id: 'list1111' });
  applyOp(b, { kind: 'addChecklist', cardId: 'carda', title: 'Frontend', id: 'list2222' });
  assert.deepEqual(card(b).checklists.map((l) => [l.id, l.title, l.items.length]), [['list1111', 'Backend', 0], ['list2222', 'Frontend', 0]]);
  applyOp(b, { kind: 'checklist', cardId: 'carda', checklistId: 'list2222', title: 'UI' });
  assert.equal(card(b).checklists[1].title, 'UI');
  refused(b, { kind: 'checklist', cardId: 'carda', checklistId: 'list2222', title: '  ' }, /checklist title is 1 to 120/);
  refused(b, { kind: 'addChecklist', cardId: 'carda', title: 'x'.repeat(121) }, /checklist title/);
  refused(b, { kind: 'addChecklist', cardId: 'carda', title: 'Dup', id: 'cardb' }, /taken/);
  applyOp(b, { kind: 'deleteChecklist', cardId: 'carda', checklistId: 'list1111' });
  assert.deepEqual(card(b).checklists.map((l) => l.title), ['UI']);
  shapeOk(b);
});

test('items: added in order, ticked, edited, given a due date and a person, reordered, deleted', () => {
  const b = board();
  applyOp(b, { kind: 'addChecklist', cardId: 'carda', title: 'Steps', id: 'list1111' });
  const at = { cardId: 'carda', checklistId: 'list1111' };
  for (const [i, t] of ['one', 'two', 'three'].entries()) applyOp(b, { kind: 'addItem', ...at, text: t, id: `item${i}aaa` });
  const items = () => card(b).checklists[0].items;
  assert.deepEqual(items().map((i) => [i.text, i.done]), [['one', false], ['two', false], ['three', false]]);
  applyOp(b, { kind: 'item', ...at, itemId: 'item1aaa', done: true, text: 'two, edited', due: '2027-01-15', who: 'Hodaya' });
  assert.deepEqual(items()[1], { id: 'item1aaa', text: 'two, edited', done: true, due: '2027-01-15', who: 'Hodaya' });
  applyOp(b, { kind: 'item', ...at, itemId: 'item1aaa', due: null, who: null });
  assert.deepEqual(items()[1], { id: 'item1aaa', text: 'two, edited', done: true });
  applyOp(b, { kind: 'item', ...at, itemId: 'item2aaa', index: 0 });
  assert.deepEqual(items().map((i) => i.text), ['three', 'one', 'two, edited']);
  applyOp(b, { kind: 'item', ...at, itemId: 'item2aaa', index: 99 }); // past the end: the end
  assert.deepEqual(items().map((i) => i.text), ['one', 'two, edited', 'three']);
  refused(b, { kind: 'item', ...at, itemId: 'item0aaa', index: -1 }, /position/);
  refused(b, { kind: 'item', ...at, itemId: 'item0aaa', done: 'yes' as unknown as boolean }, /true or false/);
  refused(b, { kind: 'item', ...at, itemId: 'item0aaa', due: '2027-02-29' }, /YYYY-MM-DD/);
  refused(b, { kind: 'item', ...at, itemId: 'item0aaa', text: '' }, /An item is 1 to 500/);
  refused(b, { kind: 'addItem', ...at, text: 'x'.repeat(501) }, /An item/);
  applyOp(b, { kind: 'deleteItem', ...at, itemId: 'item0aaa' });
  assert.deepEqual(items().map((i) => i.text), ['two, edited', 'three']);
  shapeOk(b);
});

test('comments: added newest last with author and time, deleted; text and author checked', () => {
  const b = board();
  applyOp(b, { kind: 'addComment', cardId: 'carda', author: 'Alessio', text: ' First ', id: 'comm1111' });
  applyOp(b, { kind: 'addComment', cardId: 'carda', author: 'Giuseppe', text: 'Second', id: 'comm2222' });
  assert.deepEqual(card(b).comments.map((m) => [m.author, m.text]), [['Alessio', 'First'], ['Giuseppe', 'Second']]);
  assert.ok(Math.abs(Date.parse(card(b).comments[0].at) - Date.now()) < 5000);
  refused(b, { kind: 'addComment', cardId: 'carda', author: '', text: 'Hi' }, /A name is 1 to 120/);
  refused(b, { kind: 'addComment', cardId: 'carda', author: 'A', text: '   ' }, /A comment is 1 to 5000/);
  refused(b, { kind: 'addComment', cardId: 'carda', author: 'A', text: 'x'.repeat(5001) }, /A comment/);
  applyOp(b, { kind: 'deleteComment', cardId: 'carda', commentId: 'comm1111' });
  assert.deepEqual(card(b).comments.map((m) => m.id), ['comm2222']);
  shapeOk(b);
});

test('unknown cards, checklists, items and comments are refused with NotFound and change nothing', () => {
  const b = board();
  applyOp(b, { kind: 'addChecklist', cardId: 'carda', title: 'Steps', id: 'list1111' });
  applyOp(b, { kind: 'addItem', cardId: 'carda', checklistId: 'list1111', text: 'one', id: 'item1111' });
  const ops: Op[] = [
    { kind: 'addChecklist', cardId: 'nocard12', title: 'X' },
    { kind: 'checklist', cardId: 'carda', checklistId: 'nolist12', title: 'X' },
    { kind: 'checklist', cardId: 'cardb', checklistId: 'list1111', title: 'X' }, // a checklist of another card
    { kind: 'deleteChecklist', cardId: 'carda', checklistId: 'nolist12' },
    { kind: 'addItem', cardId: 'carda', checklistId: 'nolist12', text: 'X' },
    { kind: 'item', cardId: 'carda', checklistId: 'list1111', itemId: 'noitem12', done: true },
    { kind: 'deleteItem', cardId: 'carda', checklistId: 'list1111', itemId: 'noitem12' },
    { kind: 'addComment', cardId: 'nocard12', author: 'A', text: 'X' },
    { kind: 'deleteComment', cardId: 'carda', commentId: 'nocomm12' },
  ];
  for (const op of ops) refused(b, op, NotFound);
});

test('the server: every op reaches applyOp through its address; a refusal leaves the file byte-identical', async () => {
  process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-card-'));
  const { handler } = await import('../server/bridge.ts');
  const { api } = await import('./boards.ts');
  const store = await import('../server/store.ts');
  const server = createServer((req, res) => handler(req as never, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => realFetch(base + url, init);
  try {
    const w = store.createWorkspace('Routes');
    const b0 = store.createBoard(w.id, 'Board');
    const send = (op: Op) => api.change(w.id, b0.id, op);
    const col = b0.columns[0].id;
    await send({ kind: 'addCard', columnId: col, title: 'One', id: 'cardone1' });
    await send({ kind: 'addCard', columnId: col, title: 'Two', id: 'cardtwo1' });
    await send({ kind: 'card', cardId: 'cardone1', due: '2027-01-10', hours: 8, days: 2, who: 'Alessio', description: 'Text', dependsOn: ['cardtwo1'] });
    await send({ kind: 'addChecklist', cardId: 'cardone1', title: 'List', id: 'list1111' });
    await send({ kind: 'checklist', cardId: 'cardone1', checklistId: 'list1111', title: 'Renamed' });
    await send({ kind: 'addItem', cardId: 'cardone1', checklistId: 'list1111', text: 'a', id: 'itema111' });
    await send({ kind: 'addItem', cardId: 'cardone1', checklistId: 'list1111', text: 'b', id: 'itemb111' });
    await send({ kind: 'item', cardId: 'cardone1', checklistId: 'list1111', itemId: 'itemb111', done: true, index: 0, due: '2027-01-05', who: 'Hodaya' });
    await send({ kind: 'deleteItem', cardId: 'cardone1', checklistId: 'list1111', itemId: 'itema111' });
    await send({ kind: 'addComment', cardId: 'cardone1', author: 'Alessio', text: 'Hi', id: 'comm1111' });
    await send({ kind: 'addComment', cardId: 'cardone1', author: 'Alessio', text: 'Bye', id: 'comm2222' });
    const saved = await send({ kind: 'deleteComment', cardId: 'cardone1', commentId: 'comm1111' });
    const { activity, ...one } = saved.cards.find((k) => k.id === 'cardone1')!;
    assert.equal(activity?.length, 9, 'a line per change but the 2 comments added: addCard, card, 2 checklist, 3 item, deleteItem, deleteComment');
    assert.deepEqual({ ...one, createdAt: '', comments: one.comments.map((m) => [m.id, m.author, m.text]) }, {
      id: 'cardone1', columnId: col, order: 0, title: 'One', description: 'Text', labelIds: [], due: '2027-01-10', hours: 8, days: 2, num: 1,
      dependsOn: ['cardtwo1'], who: 'Alessio', createdAt: '', comments: [['comm2222', 'Alessio', 'Bye']],
      checklists: [{ id: 'list1111', title: 'Renamed', items: [{ id: 'itemb111', text: 'b', done: true, due: '2027-01-05', who: 'Hodaya' }] }],
    });
    assert.deepEqual(store.readWorkspace(w.id)!.boards[0], saved, 'the answer is what is on disk');

    const file = join(process.env.BUILDPLAN_HOME!, 'workspaces', `${w.id}.json`);
    const disk = readFileSync(file);
    await assert.rejects(send({ kind: 'card', cardId: 'cardtwo1', dependsOn: ['cardone1'] }), /loop/);
    await assert.rejects(send({ kind: 'item', cardId: 'cardone1', checklistId: 'list1111', itemId: 'noitem12', done: true }), /No item/);
    await assert.rejects(send({ kind: 'deleteComment', cardId: 'nocard12', commentId: 'comm2222' }), /No card/);
    await assert.rejects(send({ kind: 'card', cardId: 'cardone1', hours: -2 }), /Hours/);
    assert.deepEqual(readFileSync(file), disk, 'refused changes leave the file byte-identical');
    // An id in the body never overrides the one in the address.
    const r = await realFetch(`${base}/api/workspaces/${w.id}/boards/${b0.id}/cards/cardone1/comments/comm2222`, { method: 'DELETE', headers: { 'x-buildplan': '1' }, body: JSON.stringify({ commentId: 'x' }) });
    assert.equal(r.status, 200);
    assert.notDeepEqual(readFileSync(file), disk);
    const after = readFileSync(file);
    for (const [method, path] of [['PUT', 'cards/cardone1'], ['GET', 'cards/cardone1/comments'], ['POST', 'cards/cardone1/items'], ['DELETE', 'cards/../x']] as const) {
      const res = await realFetch(`${base}/api/workspaces/${w.id}/boards/${b0.id}/${path}`, { method, headers: { 'x-buildplan': '1' } });
      assert.ok(res.status === 405 || res.status === 400 || res.status === 404, `${method} ${path}: ${res.status}`);
    }
    assert.deepEqual(readFileSync(file), after, 'refusals leave the file byte-identical');
  } finally {
    globalThis.fetch = realFetch;
    server.close();
  }
});

// ---------- The idea behind the work ----------

test('a card\'s idea: set, kept in the file, cleared by an empty one; checked; said in the activity; kept by a board copy', async () => {
  const { boardCopy, describe } = await import('./model.ts');
  const b = board();
  const says = (op: Op) => { const before = structuredClone(b); applyOp(b, op); return describe(op, before); };
  assert.equal(says({ kind: 'card', cardId: 'carda', idea: 'Bookings online cut the calls: it proves the studio sells without the phone.' }), 'added an idea');
  assert.equal(card(b).idea, 'Bookings online cut the calls: it proves the studio sells without the phone.');
  assert.equal(says({ kind: 'card', cardId: 'carda', idea: 'Fewer calls.' }), 'changed the idea');
  assert.equal(says({ kind: 'card', cardId: 'carda', idea: 'Fewer calls.' }), null, 'the same idea: nothing to say');
  assert.equal(says({ kind: 'card', cardId: 'carda', description: 'Other' }), 'added a description');
  assert.equal(card(b).idea, 'Fewer calls.', 'left alone when not sent');
  shapeOk(b);
  assert.equal(boardCopy(b, 'Copia', true, 'Alessio').cards.find((c) => c.title === 'A')!.idea, 'Fewer calls.', 'a copy with its cards keeps it');
  assert.equal(says({ kind: 'card', cardId: 'carda', idea: '  ' }), 'cleared the idea');
  assert.ok(!('idea' in card(b)), 'blank: none');
  assert.equal(says({ kind: 'card', cardId: 'carda', idea: '' }), null, 'none to clear');
  refused(b, { kind: 'card', cardId: 'carda', idea: 'x'.repeat(20_001) }, /An idea is up to 20000 characters/);
  refused(b, { kind: 'card', cardId: 'carda', idea: 7 as unknown as string }, /An idea is up to 20000 characters/);
  const w = newWorkspace('W');
  w.boards.push(b);
  const raw = JSON.parse(JSON.stringify(w));
  raw.boards[0].cards[0].idea = 7;
  assert.throws(() => checkWorkspace(raw), /Not a Buildplan workspace/, 'an idea that is not text: the file is refused');
});
