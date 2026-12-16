// A card's activity (src/model.ts describe, applyLogged): every kind of card change said in a sentence; the server logs
// exactly one line per accepted change and none for a refused one; the last 200 kept; who made it (`by`) checked;
// a comment edited by its author only; and workspace files from before the activity still load and save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ACTIVITY_MAX, applyLogged, applyOp, byOk, checkWorkspace, describe, newBoard, type Board, type Op } from './model.ts';

process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-activity-'));
const store = await import('../server/store.ts');
const { handler } = await import('../server/bridge.ts');

/** A board with columns In coda / In corso, cards A and B, a checklist Backend with "Slots table" on A, and one comment. */
const board = () => {
  const b = newBoard('Test');
  const [, coda, corso] = b.columns;
  applyOp(b, { kind: 'addCard', columnId: coda.id, title: 'A', id: 'carda111' });
  applyOp(b, { kind: 'addCard', columnId: coda.id, title: 'Fase 3 · Kanban', id: 'cardb111' });
  applyOp(b, { kind: 'addChecklist', cardId: 'carda111', title: 'Backend', id: 'list1111' });
  applyOp(b, { kind: 'addItem', cardId: 'carda111', checklistId: 'list1111', text: 'Slots table', id: 'item1111' });
  applyOp(b, { kind: 'addItem', cardId: 'carda111', checklistId: 'list1111', text: 'Auth', id: 'item2222' });
  applyOp(b, { kind: 'addComment', cardId: 'carda111', author: 'Alessio', text: 'Hi', id: 'comm1111' });
  return { b, coda: coda.id, corso: corso.id, label: (name: string) => b.labels.find((l) => l.name === name)!.id };
};
/** What `op` would say, run as the server runs it. */
const says = (b: Board, op: Op) => { const before = structuredClone(b); applyOp(b, op); return describe(op, before); };

test('describe: each kind of card change in a sentence', () => {
  const { b, coda, corso, label } = board();
  const at = { cardId: 'carda111', checklistId: 'list1111' };
  const cases: [Op, string | null][] = [
    [{ kind: 'addCard', columnId: coda, title: 'New', id: 'cardc111' }, 'added this card to In coda'],
    [{ kind: 'card', cardId: 'carda111', columnId: corso }, 'moved from In coda to In corso'],
    [{ kind: 'card', cardId: 'cardc111', index: 0 }, 'moved within In coda'],
    [{ kind: 'card', cardId: 'cardc111', index: 0 }, null], // already first: nothing moved
    [{ kind: 'card', cardId: 'carda111', labelIds: [label('Media')] }, 'set priority Media'],
    [{ kind: 'card', cardId: 'carda111', labelIds: [label('Alta'), label('Feature')] }, 'set priority Alta, added label Feature'], // Alta replaces Media
    [{ kind: 'card', cardId: 'carda111', labelIds: [label('Feature')] }, 'removed priority Alta'],
    [{ kind: 'card', cardId: 'carda111', labelIds: [] }, 'removed label Feature'],
    [{ kind: 'card', cardId: 'carda111', title: 'A, renamed' }, 'renamed the card'],
    [{ kind: 'card', cardId: 'carda111', title: 'A, renamed' }, null],
    [{ kind: 'card', cardId: 'carda111', description: 'Scope' }, 'added a description'],
    [{ kind: 'card', cardId: 'carda111', description: 'Scope, longer' }, 'changed the description'],
    [{ kind: 'card', cardId: 'carda111', description: '' }, 'cleared the description'],
    [{ kind: 'card', cardId: 'carda111', due: '2027-01-20' }, 'set the due date to 20 Jan 2027'],
    [{ kind: 'card', cardId: 'carda111', due: '2027-02-03' }, 'changed the due date to 3 Feb 2027'],
    [{ kind: 'card', cardId: 'carda111', due: null }, 'removed the due date'],
    [{ kind: 'card', cardId: 'carda111', hours: 1 }, 'set the hours to 1 hour'],
    [{ kind: 'card', cardId: 'carda111', hours: 12.5, days: 3 }, 'set the hours to 12.5 hours, set the days to 3 days'],
    [{ kind: 'card', cardId: 'carda111', hours: null, days: null }, 'cleared the hours, cleared the days'],
    [{ kind: 'card', cardId: 'carda111', who: ' Giuseppe ' }, 'gave it to Giuseppe'],
    [{ kind: 'card', cardId: 'carda111', who: '' }, 'took it off Giuseppe'],
    [{ kind: 'card', cardId: 'carda111', dependsOn: ['cardb111'] }, 'now waits for Fase 3 · Kanban'],
    [{ kind: 'card', cardId: 'carda111', dependsOn: [] }, 'no longer waits for Fase 3 · Kanban'],
    [{ kind: 'addChecklist', ...at, title: ' Frontend ', id: 'list2222' }, 'added checklist Frontend'],
    [{ kind: 'checklist', cardId: 'carda111', checklistId: 'list2222', title: 'UI' }, 'renamed checklist Frontend to UI'],
    [{ kind: 'deleteChecklist', cardId: 'carda111', checklistId: 'list2222' }, 'deleted checklist UI'],
    [{ kind: 'addItem', ...at, text: 'Emails', id: 'item3333' }, 'added Emails to Backend'],
    [{ kind: 'item', ...at, itemId: 'item1111', done: true }, 'ticked Slots table'],
    [{ kind: 'item', ...at, itemId: 'item1111', done: false }, 'unticked Slots table'],
    [{ kind: 'item', ...at, itemId: 'item1111', text: 'Slots' }, 'renamed Slots table to Slots'],
    [{ kind: 'item', ...at, itemId: 'item1111', due: '2027-01-05', who: 'Hodaya' }, 'set the due date of Slots to 5 Jan 2027, gave Slots to Hodaya'],
    [{ kind: 'item', ...at, itemId: 'item1111', due: null, who: null }, 'removed the due date of Slots, took Slots off Hodaya'],
    [{ kind: 'item', ...at, itemId: 'item3333', index: 0 }, 'moved Emails in Backend'],
    [{ kind: 'deleteItem', ...at, itemId: 'item3333' }, 'removed Emails from Backend'],
    [{ kind: 'addComment', cardId: 'carda111', author: 'Alessio', text: 'Shows itself', id: 'comm2222' }, null],
    [{ kind: 'comment', cardId: 'carda111', commentId: 'comm2222', author: 'Alessio', text: 'Edited' }, null],
    [{ kind: 'deleteComment', cardId: 'carda111', commentId: 'comm2222' }, 'deleted a comment'],
    [{ kind: 'deleteCard', cardId: 'cardc111' }, null],
    [{ kind: 'addColumn', name: 'QA' }, null],
  ];
  for (const [op, want] of cases) assert.equal(says(b, op), want, JSON.stringify(op));
  assert.equal(says(b, { kind: 'card', cardId: 'carda111', title: 'x'.repeat(10) }), 'renamed the card');
  assert.equal(says(b, { kind: 'card', cardId: 'carda111', dependsOn: ['cardb111'] }), 'now waits for Fase 3 · Kanban');
  applyOp(b, { kind: 'card', cardId: 'cardb111', title: 'y'.repeat(80) });
  applyOp(b, { kind: 'card', cardId: 'carda111', dependsOn: [] });
  assert.equal(says(b, { kind: 'card', cardId: 'carda111', dependsOn: ['cardb111'] }), `now waits for ${'y'.repeat(60)}…`, 'a long title is cut');
});

test('applyLogged: one line on the card, with who and when; the last 200 kept; a refusal logs nothing', () => {
  const { b, corso } = board();
  applyLogged(b, { kind: 'card', cardId: 'carda111', columnId: corso }, 'Giuseppe');
  const a = b.cards.find((c) => c.id === 'carda111')!;
  assert.equal(a.activity!.length, 1);
  assert.deepEqual({ ...a.activity![0], id: '', at: '' }, { id: '', at: '', by: 'Giuseppe', text: 'moved from In coda to In corso' });
  assert.ok(Math.abs(Date.parse(a.activity![0].at) - Date.now()) < 5000);
  applyLogged(b, { kind: 'addCard', columnId: corso, title: 'Made', id: 'cardm111' }, 'Alessio');
  assert.deepEqual(b.cards.find((c) => c.id === 'cardm111')!.activity!.map((x) => x.text), ['added this card to In corso'], 'a new card logs on itself');
  const before = JSON.stringify(b);
  assert.throws(() => applyLogged(b, { kind: 'card', cardId: 'carda111', hours: -1 }, 'Alessio'), /Hours/);
  assert.equal(JSON.stringify(b), before, 'refused: no line, nothing changed');
  for (let i = 0; i < ACTIVITY_MAX + 30; i++) applyLogged(b, { kind: 'item', cardId: 'carda111', checklistId: 'list1111', itemId: 'item1111', done: i % 2 === 0 }, 'Alessio');
  assert.equal(a.activity!.length, ACTIVITY_MAX, 'capped at 200');
  assert.equal(a.activity!.at(-1)!.text, 'unticked Slots table', 'the newest kept');
  assert.ok(!a.activity!.some((x) => x.by === 'Giuseppe'), 'the oldest dropped');
});

test('by: 1 to 60 characters, trimmed; Alessio when not given', () => {
  assert.equal(byOk(undefined), 'Alessio');
  assert.equal(byOk('  Hodaya '), 'Hodaya');
  assert.equal(byOk('x'.repeat(60)), 'x'.repeat(60));
  for (const bad of ['', '   ', 'x'.repeat(61), 7, null, ['A']]) assert.throws(() => byOk(bad), /A name is 1 to 60/, JSON.stringify(bad));
});

test('a comment is edited by its author only, its text checked; it shows it was edited', () => {
  const { b } = board();
  const before = JSON.stringify(b);
  assert.throws(() => applyOp(b, { kind: 'comment', cardId: 'carda111', commentId: 'comm1111', author: 'Giuseppe', text: 'Mine now' }), /Only its author/);
  assert.throws(() => applyOp(b, { kind: 'comment', cardId: 'carda111', commentId: 'comm1111', author: 'Alessio', text: '  ' }), /A comment is 1 to 5000/);
  assert.throws(() => applyOp(b, { kind: 'comment', cardId: 'carda111', commentId: 'comm1111', author: 'Alessio', text: 'x'.repeat(5001) }), /A comment/);
  assert.throws(() => applyOp(b, { kind: 'comment', cardId: 'carda111', commentId: 'nocomm12', author: 'Alessio', text: 'X' }), /No comment/);
  assert.equal(JSON.stringify(b), before);
  applyOp(b, { kind: 'comment', cardId: 'carda111', commentId: 'comm1111', author: 'Alessio', text: ' Hello again ' });
  const m = b.cards.find((c) => c.id === 'carda111')!.comments[0];
  assert.equal(m.text, 'Hello again');
  assert.ok(m.edited && Math.abs(Date.parse(m.edited) - Date.now()) < 5000);
});

test('the server: one activity line per accepted change, none for a refused one (file byte-identical); by checked; edit by author', async () => {
  const server = createServer((req, res) => handler(req as never, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/workspaces`;
  const send = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: { 'x-buildplan': '1', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  };
  try {
    const w = store.createWorkspace('Activity');
    const b = store.createBoard(w.id, 'Board');
    const at = `/${w.id}/boards/${b.id}`;
    const file = join(process.env.BUILDPLAN_HOME!, 'workspaces', `${w.id}.json`);
    const lines = () => store.readWorkspace(w.id)!.boards[0].cards.find((c) => c.id === 'cardone1')?.activity ?? [];

    assert.equal((await send('POST', `${at}/cards`, { columnId: b.columns[1].id, title: 'One', id: 'cardone1' })).status, 201);
    assert.deepEqual(lines().map((x) => [x.by, x.text]), [['Alessio', 'added this card to In coda']], 'no by: Alessio');
    const accepted: [string, string, unknown, string][] = [
      ['PATCH', '/cards/cardone1', { columnId: b.columns[2].id, by: 'Giuseppe' }, 'moved from In coda to In corso'],
      ['POST', '/cards/cardone1/checklists', { title: 'Backend', id: 'list1111', by: 'Giuseppe' }, 'added checklist Backend'],
      ['POST', '/cards/cardone1/checklists/list1111/items', { text: 'Slots table', id: 'item1111', by: 'Giuseppe' }, 'added Slots table to Backend'],
      ['PATCH', '/cards/cardone1/checklists/list1111/items/item1111', { done: true, by: ' Hodaya ' }, 'ticked Slots table'],
      ['DELETE', '/cards/cardone1/checklists/list1111/items/item1111', { by: 'Hodaya' }, 'removed Slots table from Backend'],
    ];
    for (const [method, path, body, text] of accepted) {
      const n = lines().length;
      const r = await send(method, at + path, body);
      assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.json)}`);
      assert.equal(lines().length, n + 1, `${method} ${path}: exactly one line`);
      assert.deepEqual([lines().at(-1)!.by, lines().at(-1)!.text], [(body as { by: string }).by.trim(), text]);
      assert.deepEqual(r.json.cards.find((c: { id: string }) => c.id === 'cardone1').activity, lines(), 'the answer carries it');
    }
    // A comment logs no line (it shows itself); an edit by someone else is refused.
    await send('POST', `${at}/cards/cardone1/comments`, { author: 'Alessio', text: 'Hi', id: 'comm1111', by: 'Alessio' });
    const n = lines().length;
    const ok = await send('PATCH', `${at}/cards/cardone1/comments/comm1111`, { author: 'Alessio', text: 'Hi, edited', by: 'Alessio' });
    assert.equal(ok.status, 200);
    assert.equal(lines().length, n);

    const disk = readFileSync(file);
    const refused: [string, string, unknown, RegExp][] = [
      ['PATCH', '/cards/cardone1/comments/comm1111', { author: 'Giuseppe', text: 'Mine', by: 'Giuseppe' }, /Only its author/],
      ['PATCH', '/cards/cardone1', { hours: -1, by: 'Alessio' }, /Hours/],
      ['PATCH', '/cards/cardone1', { title: 'Fine', by: '' }, /A name is 1 to 60/],
      ['PATCH', '/cards/cardone1', { title: 'Fine', by: 'x'.repeat(61) }, /A name is 1 to 60/],
      ['PATCH', '/cards/cardone1', { title: 'Fine', by: 42 }, /A name is 1 to 60/],
      ['PATCH', '/cards/nocard12', { title: 'Fine' }, /No card/],
    ];
    for (const [method, path, body, error] of refused) {
      const r = await send(method, at + path, body);
      assert.ok(r.status === 400 || r.status === 404, `${path}: ${r.status}`);
      assert.match(r.json.error, error);
    }
    assert.deepEqual(readFileSync(file), disk, 'refused changes leave the file byte-identical, with no line logged');
  } finally {
    server.close();
  }
});

test('a workspace file from before the activity (no activity, no edited) loads, takes a change, and saves', () => {
  const b = newBoard('Old');
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Old card', id: 'cardold1' });
  applyOp(b, { kind: 'addComment', cardId: 'cardold1', author: 'Alessio', text: 'Old comment', id: 'comm1111' });
  const old = { id: 'wsold111', name: 'Old', color: '#3b82f6', rate: 55, payments: [30, 40, 30], boards: [b] };
  assert.ok(!('activity' in b.cards[0]) && !('edited' in b.cards[0].comments[0]));
  assert.doesNotThrow(() => checkWorkspace(JSON.parse(JSON.stringify(old))));
  mkdirSync(join(process.env.BUILDPLAN_HOME!, 'workspaces'), { recursive: true });
  writeFileSync(join(process.env.BUILDPLAN_HOME!, 'workspaces', 'wsold111.json'), JSON.stringify(old, null, 1));
  assert.equal(store.readWorkspace('wsold111')!.boards[0].cards[0].title, 'Old card');
  store.writeWorkspace(store.readWorkspace('wsold111')!); // saved again as it is
  assert.ok(!('activity' in store.readWorkspace('wsold111')!.boards[0].cards[0]));
  const saved = store.changeBoard('wsold111', b.id, { kind: 'card', cardId: 'cardold1', who: 'Hodaya' });
  assert.deepEqual(saved.cards[0].activity!.map((x) => [x.by, x.text]), [['Alessio', 'gave it to Hodaya']]);
  assert.deepEqual(store.readWorkspace('wsold111')!.boards[0], saved);
  // A bad activity line is still refused by the shape check.
  const broken = JSON.parse(JSON.stringify(old));
  broken.boards[0].cards[0].activity = [{ id: 'act11111', at: 'now', by: 'A' }];
  assert.throws(() => checkWorkspace(broken), /Not a Buildplan workspace/);
});
