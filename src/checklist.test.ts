// Checklists like Trello (phase 7a): items dragged inside a checklist and across checklists of a card, checklists
// reordered, checked items hidden, an item made a card, a checklist copied from another card, late items; each said in
// the card's activity, refused ops changing nothing on disk, old files without the new field, and Claude's two new tools.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NotFound, applyLogged, applyOp, cardsIn, checkWorkspace, describe, isLate, newBoard, today, type Board, type Op } from './model.ts';

process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-checklist-'));
const store = await import('../server/store.ts');
const { handler } = await import('../server/bridge.ts');
const { callTool } = await import('../server/tools.ts');

/** Cards A, B, C in the first column; A has Backend (one, two, three) and Frontend (x); B has Tests (t1 ticked, t2). */
const board = () => {
  const b = newBoard('Test');
  for (const t of ['A', 'B', 'C']) applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: `Card ${t}`, id: `card${t.toLowerCase()}111` });
  applyOp(b, { kind: 'addChecklist', cardId: 'carda111', title: 'Backend', id: 'back1111' });
  applyOp(b, { kind: 'addChecklist', cardId: 'carda111', title: 'Frontend', id: 'front111' });
  for (const t of ['one', 'two', 'three']) applyOp(b, { kind: 'addItem', cardId: 'carda111', checklistId: 'back1111', text: t, id: `item${t}` });
  applyOp(b, { kind: 'addItem', cardId: 'carda111', checklistId: 'front111', text: 'x', id: 'itemx111' });
  applyOp(b, { kind: 'addChecklist', cardId: 'cardb111', title: 'Tests', id: 'test1111' });
  applyOp(b, { kind: 'addItem', cardId: 'cardb111', checklistId: 'test1111', text: 't1', id: 'itemt111' });
  applyOp(b, { kind: 'addItem', cardId: 'cardb111', checklistId: 'test1111', text: 't2', id: 'itemt222' });
  applyOp(b, { kind: 'item', cardId: 'cardb111', checklistId: 'test1111', itemId: 'itemt111', done: true, due: '2027-01-02', who: 'Hodaya' });
  return b;
};
const card = (b: Board, id = 'carda111') => b.cards.find((k) => k.id === id)!;
const texts = (b: Board, list: string, id = 'carda111') => card(b, id).checklists.find((l) => l.id === list)!.items.map((i) => i.text);
const refused = (b: Board, op: Op, error: RegExp | typeof NotFound) => {
  const before = JSON.stringify(b);
  assert.throws(() => applyOp(b, op), error);
  assert.equal(JSON.stringify(b), before);
};
const says = (b: Board, op: Op) => { const before = structuredClone(b); applyOp(b, op); return describe(op, before); };
const shapeOk = (b: Board) => assert.doesNotThrow(() => checkWorkspace(JSON.parse(JSON.stringify({ id: 'wsaaaa11', name: 'W', color: '#000', rate: 55, payments: [], boards: [b] }))));
const A = { cardId: 'carda111', checklistId: 'back1111' };

test('items move inside a checklist and across checklists of the card; positions are bounded', () => {
  const b = board();
  applyOp(b, { kind: 'item', ...A, itemId: 'itemthree', index: 0 });
  assert.deepEqual(texts(b, 'back1111'), ['three', 'one', 'two']);
  applyOp(b, { kind: 'item', ...A, itemId: 'itemone', toChecklistId: 'front111', index: 0 });
  assert.deepEqual([texts(b, 'back1111'), texts(b, 'front111')], [['three', 'two'], ['one', 'x']]);
  applyOp(b, { kind: 'item', cardId: 'carda111', checklistId: 'front111', itemId: 'itemone', toChecklistId: 'back1111' }); // no index: the end
  assert.deepEqual([texts(b, 'back1111'), texts(b, 'front111')], [['three', 'two', 'one'], ['x']]);
  applyOp(b, { kind: 'item', ...A, itemId: 'itemthree', toChecklistId: 'front111', index: 99 }); // past the end: the end
  assert.deepEqual(texts(b, 'front111'), ['x', 'three']);
  applyOp(b, { kind: 'item', cardId: 'carda111', checklistId: 'front111', itemId: 'itemthree', toChecklistId: 'front111', index: 0 }); // its own list named: a move inside
  assert.deepEqual(texts(b, 'front111'), ['three', 'x']);
  refused(b, { kind: 'item', ...A, itemId: 'itemtwo', toChecklistId: 'front111', index: -1 }, /position/);
  refused(b, { kind: 'item', ...A, itemId: 'itemtwo', toChecklistId: 'front111', index: 1.5 }, /position/);
  refused(b, { kind: 'item', ...A, itemId: 'itemtwo', toChecklistId: 'test1111' }, NotFound); // another card's checklist
  refused(b, { kind: 'item', ...A, itemId: 'itemtwo', toChecklistId: 'nolist12', done: true }, NotFound); // nothing changes, not even done
  shapeOk(b);
});

test('checklists reorder, and hide their checked items; the flag is checked and cleared', () => {
  const b = board();
  applyOp(b, { kind: 'addChecklist', cardId: 'carda111', title: 'QA', id: 'qa111111' });
  applyOp(b, { kind: 'checklist', cardId: 'carda111', checklistId: 'qa111111', index: 0 });
  assert.deepEqual(card(b).checklists.map((l) => l.title), ['QA', 'Backend', 'Frontend']);
  applyOp(b, { kind: 'checklist', cardId: 'carda111', checklistId: 'qa111111', index: 50 });
  assert.deepEqual(card(b).checklists.map((l) => l.title), ['Backend', 'Frontend', 'QA']);
  refused(b, { kind: 'checklist', cardId: 'carda111', checklistId: 'qa111111', index: -1 }, /position/);
  applyOp(b, { kind: 'checklist', ...A, hideDone: true });
  assert.equal(card(b).checklists[0].hideDone, true);
  assert.equal(card(b).checklists[0].title, 'Backend', 'no title sent: kept');
  shapeOk(b);
  applyOp(b, { kind: 'checklist', ...A, hideDone: false });
  assert.ok(!('hideDone' in card(b).checklists[0]), 'shown again: the field goes, as in an old file');
  refused(b, { kind: 'checklist', ...A, hideDone: 'yes' as unknown as boolean }, /true or false/);
  refused(b, { kind: 'checklist', ...A, title: ' ', hideDone: true }, /checklist title/);
  const bad = JSON.parse(JSON.stringify({ id: 'wsaaaa11', name: 'W', color: '#000', rate: 55, payments: [], boards: [b] }));
  bad.boards[0].cards[0].checklists[0].hideDone = 'yes';
  assert.throws(() => checkWorkspace(bad), /Not a Buildplan workspace/);
});

test('an item becomes a card right under its own, with text, who and due; both cards log it', () => {
  const b = board();
  applyOp(b, { kind: 'item', ...A, itemId: 'itemtwo', who: 'Giuseppe', due: '2027-03-01', done: true });
  applyLogged(b, { kind: 'itemToCard', ...A, itemId: 'itemtwo', id: 'cardnew1' }, 'Alessio');
  const made = card(b, 'cardnew1');
  assert.deepEqual(
    { ...made, createdAt: '', activity: made.activity!.map((x) => [x.by, x.text]) },
    {
      id: 'cardnew1', columnId: card(b).columnId, order: 1, title: 'two', description: 'From the checklist «Backend» of «Card A»',
      labelIds: [], dependsOn: [], checklists: [], comments: [], createdAt: '', due: '2027-03-01', who: 'Giuseppe',
      activity: [['Alessio', 'made from a checklist item of «Card A»']],
    },
  );
  assert.deepEqual(cardsIn(b, card(b).columnId).map((c) => c.title), ['Card A', 'two', 'Card B', 'Card C'], 'right under its card');
  assert.deepEqual(texts(b, 'back1111'), ['one', 'three'], 'the item left the checklist');
  assert.deepEqual(card(b).activity!.map((x) => x.text), ['turned «two» into a card']);
  refused(b, { kind: 'itemToCard', ...A, itemId: 'itemtwo' }, NotFound); // already gone
  refused(b, { kind: 'itemToCard', ...A, itemId: 'itemone', id: 'cardb111' }, /taken/);
  refused(b, { kind: 'itemToCard', cardId: 'cardb111', checklistId: 'back1111', itemId: 'itemone' }, NotFound);
  shapeOk(b);
});

test('a checklist copied from another card: title kept (or given), items unticked with new ids, nothing else carried', () => {
  const b = board();
  applyLogged(b, { kind: 'addChecklist', cardId: 'cardc111', from: { cardId: 'cardb111', checklistId: 'test1111' }, id: 'copy1111' }, 'Alessio');
  const copy = card(b, 'cardc111').checklists[0];
  assert.equal(copy.id, 'copy1111');
  assert.equal(copy.title, 'Tests');
  assert.deepEqual(copy.items.map((i) => ({ ...i, id: '' })), [{ id: '', text: 't1', done: false }, { id: '', text: 't2', done: false }]);
  assert.ok(copy.items.every((i) => !['itemt111', 'itemt222'].includes(i.id)), 'new ids');
  assert.deepEqual(texts(b, 'test1111', 'cardb111'), ['t1', 't2'], 'the source is untouched');
  assert.equal(card(b, 'cardb111').checklists[0].items[0].done, true);
  assert.deepEqual(card(b, 'cardc111').activity!.map((x) => x.text), ['copied checklist Tests from «Card B»']);
  applyOp(b, { kind: 'addChecklist', cardId: 'cardc111', from: { cardId: 'cardb111', checklistId: 'test1111' }, title: 'Tests again' });
  assert.equal(card(b, 'cardc111').checklists[1].title, 'Tests again');
  refused(b, { kind: 'addChecklist', cardId: 'cardc111', from: { cardId: 'cardb111', checklistId: 'back1111' } }, NotFound); // not that card's
  refused(b, { kind: 'addChecklist', cardId: 'cardc111', from: { cardId: 'nocard12', checklistId: 'test1111' } }, NotFound);
  refused(b, { kind: 'addChecklist', cardId: 'cardc111', from: 'test1111' as unknown as { cardId: string; checklistId: string } }, NotFound);
  refused(b, { kind: 'addChecklist', cardId: 'cardc111' }, /checklist title/); // neither a title nor a source
  shapeOk(b);
});

test('describe: the new changes in a sentence each', () => {
  const b = board();
  const cases: [Op, string | null][] = [
    [{ kind: 'item', ...A, itemId: 'itemone', toChecklistId: 'front111' }, 'moved «one» to Frontend'],
    [{ kind: 'item', ...A, itemId: 'itemthree', index: 0 }, 'moved three in Backend'],
    [{ kind: 'item', ...A, itemId: 'itemthree', toChecklistId: 'back1111', index: 0 }, null], // already there
    [{ kind: 'checklist', ...A, hideDone: true }, 'hid checked items of Backend'],
    [{ kind: 'checklist', ...A, hideDone: true }, null],
    [{ kind: 'checklist', ...A, hideDone: false }, 'showed checked items of Backend'],
    [{ kind: 'checklist', ...A, index: 1 }, 'moved checklist Backend'],
    [{ kind: 'checklist', ...A, index: 1 }, null],
    [{ kind: 'checklist', ...A, title: 'Server', hideDone: true }, 'renamed checklist Backend to Server, hid checked items of Server'],
    [{ kind: 'addChecklist', cardId: 'carda111', from: { cardId: 'cardb111', checklistId: 'test1111' } }, 'copied checklist Tests from «Card B»'],
    [{ kind: 'itemToCard', ...A, itemId: 'itemtwo' }, 'turned «two» into a card'],
  ];
  for (const [op, want] of cases) assert.equal(says(b, op), want, JSON.stringify(op));
});

test('late: a due date before today on an item not done; today is this computer\'s day', () => {
  const day = '2026-12-16';
  assert.equal(isLate({ id: 'i', text: 'a', done: false, due: '2026-12-15' }, day), true);
  assert.equal(isLate({ id: 'i', text: 'a', done: false, due: '2026-12-16' }, day), false, 'due today is not late yet');
  assert.equal(isLate({ id: 'i', text: 'a', done: true, due: '2026-01-01' }, day), false, 'done is never late');
  assert.equal(isLate({ id: 'i', text: 'a', done: false }, day), false, 'no due date');
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(today(new Date(2026, 11, 31, 0, 1)), '2026-12-31');
});

test('the server: the new ops through their addresses; unknown ids refused with the file byte-identical; an old file without hideDone', async () => {
  const server = createServer((req, res) => handler(req as never, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const { api } = await import('./boards.ts');
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => realFetch(base + url, init);
  try {
    // An old file: written as phase 6 wrote it, no hideDone anywhere.
    const old = board();
    mkdirSync(join(process.env.BUILDPLAN_HOME!, 'workspaces'), { recursive: true });
    const file = join(process.env.BUILDPLAN_HOME!, 'workspaces', 'wsold111.json');
    writeFileSync(file, JSON.stringify({ id: 'wsold111', name: 'Old', color: '#3b82f6', rate: 55, payments: [30, 40, 30], boards: [old] }, null, 1));
    assert.ok(!readFileSync(file, 'utf8').includes('hideDone'));
    const send = (op: Op) => api.change('wsold111', old.id, op);
    await send({ kind: 'item', ...A, itemId: 'itemone', toChecklistId: 'front111', index: 0 });
    await send({ kind: 'checklist', ...A, hideDone: true, index: 1 });
    await send({ kind: 'addChecklist', cardId: 'cardc111', from: { cardId: 'cardb111', checklistId: 'test1111' }, id: 'copy1111' });
    const saved = await send({ kind: 'itemToCard', ...A, itemId: 'itemtwo', id: 'cardnew1' });
    assert.deepEqual(store.readWorkspace('wsold111')!.boards[0], saved, 'the answer is what is on disk');
    const a = saved.cards.find((c) => c.id === 'carda111')!;
    assert.deepEqual(a.checklists.map((l) => [l.title, l.items.map((i) => i.text), !!l.hideDone]), [['Frontend', ['one', 'x'], false], ['Backend', ['three'], true]]);
    assert.deepEqual(a.activity!.map((x) => x.text), ['moved «one» to Frontend', 'hid checked items of Backend, moved checklist Backend', 'turned «two» into a card']);
    assert.equal(saved.cards.find((c) => c.id === 'cardnew1')!.activity![0].text, 'made from a checklist item of «Card A»');
    assert.deepEqual(saved.cards.find((c) => c.id === 'cardc111')!.checklists[0].items.map((i) => [i.text, i.done]), [['t1', false], ['t2', false]]);

    const disk = readFileSync(file);
    for (const op of [
      { kind: 'item', ...A, itemId: 'itemthree', toChecklistId: 'nolist12' },
      { kind: 'item', ...A, itemId: 'itemthree', toChecklistId: 'test1111' },
      { kind: 'checklist', cardId: 'carda111', checklistId: 'nolist12', hideDone: true },
      { kind: 'itemToCard', ...A, itemId: 'noitem12' },
      { kind: 'itemToCard', cardId: 'nocard12', checklistId: 'back1111', itemId: 'itemthree' },
      { kind: 'addChecklist', cardId: 'carda111', from: { cardId: 'nocard12', checklistId: 'test1111' } },
      { kind: 'addChecklist', cardId: 'carda111', from: { cardId: 'cardb111', checklistId: 'nolist12' } },
    ] as Op[]) await assert.rejects(send(op), /No (card|checklist|item)/, JSON.stringify(op));
    await assert.rejects(send({ kind: 'checklist', ...A, hideDone: 1 as unknown as boolean }), /true or false/);
    await assert.rejects(send({ kind: 'item', ...A, itemId: 'itemthree', toChecklistId: 'front111', index: -3 }), /position/);
    assert.deepEqual(readFileSync(file), disk, 'refused changes leave the file byte-identical');
    const r = await realFetch(`${base}/api/workspaces/wsold111/boards/${old.id}/cards/carda111/checklists/back1111/items/itemthree/card`, { method: 'PATCH', headers: { 'x-buildplan': '1' } });
    assert.equal(r.status, 405);
    assert.deepEqual(readFileSync(file), disk);
  } finally {
    globalThis.fetch = realFetch;
    server.close();
  }
});

test('Claude\'s tools: move_checklist_item and item_to_card, by Claude; a refusal changes nothing', () => {
  const ok = (name: string, args: object) => { const r = callTool(name, args); assert.ok(!r.isError, r.content[0].text); return r.content[0].text; };
  const made = ok('create_board', { workspace: 'Tools', board: 'Checklists' });
  const ws = [...made.matchAll(/\[([a-z0-9]{4,24})\]/g)][0][1];
  const cardId = [...ok('create_card', { workspace: 'Tools', board: 'Checklists', column: 'In coda', title: 'Login page' }).matchAll(/\[([a-z0-9]{4,24})\]/g)][0][1];
  ok('add_checklist', { card: cardId, title: 'Backend', items: ['Auth', 'Sessions'] });
  ok('add_checklist', { card: cardId, title: 'Frontend', items: ['Form'] });
  assert.equal(ok('move_checklist_item', { card: cardId, item: 'sessions', checklist: 'frontend', index: 0 }), 'Moved «Sessions» to position 0 of Frontend.');
  assert.equal(ok('move_checklist_item', { card: cardId, item: 'Form', index: 0 }), 'Moved «Form» to position 0 of Frontend.');
  const out = ok('item_to_card', { card: cardId, item: 'Auth' });
  assert.match(out, /^Made «Auth» \[[a-z0-9]+\] in In coda on Checklists from «Auth»\.$/);
  const b = store.readWorkspace(ws)!.boards[0];
  const login = b.cards.find((c) => c.id === cardId)!;
  assert.deepEqual(login.checklists.map((l) => l.items.map((i) => i.text)), [[], ['Form', 'Sessions']]);
  assert.deepEqual(login.activity!.slice(-3).map((x) => [x.by, x.text]), [['Claude', 'moved «Sessions» to Frontend'], ['Claude', 'moved Form in Frontend'], ['Claude', 'turned «Auth» into a card']]);
  assert.equal(b.cards.find((c) => c.title === 'Auth')!.activity![0].text, 'made from a checklist item of «Login page»');
  const file = join(process.env.BUILDPLAN_HOME!, 'workspaces', `${ws}.json`);
  const disk = readFileSync(file);
  for (const [name, args, error] of [
    ['move_checklist_item', { card: cardId, item: 'Nope', checklist: 'Frontend' }, /No item reads «Nope»/],
    ['move_checklist_item', { card: cardId, item: 'Form', checklist: 'QA' }, /No checklist is called «QA»/],
    ['move_checklist_item', { card: cardId, item: 'Form', index: -1 }, /index/],
    ['item_to_card', { card: 'Login page', item: 'Form' }, /needs the card's id/],
  ] as const) {
    const r = callTool(name, args);
    assert.equal(r.isError, true, name);
    assert.match(r.content[0].text, error);
  }
  assert.deepEqual(readFileSync(file), disk);
});
