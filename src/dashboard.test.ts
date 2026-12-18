// The Dashboard (src/dashboard.ts tileData, src/model.ts view ops): every tile number against a board whose answers were
// worked out by hand; filters; cards without hours; an empty board; Italian money and hours; views refused when added, renamed or
// deleted over HTTP, a refused one leaving the file byte for byte, and no view change ever written in a card's activity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyOp, newBoard, NotFound, TILE_BYS, type Board, type Card, type Widget } from './model.ts';
import { autoTitle, euro, hours, matches, NONE, PEOPLE, shares, tileData, weekOf } from './dashboard.ts';

process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-dashboard-'));
const store = await import('../server/store.ts');
const { handler } = await import('../server/bridge.ts');

const TODAY = '2026-12-16'; // a Wednesday: this week ends Sunday 20, next week is 21-27
/**
 * Six cards, answers by hand:
 *   A  In coda        10,5 h  Alessio   Alta   Feature            due 10 Dec (overdue)  items 2 of 3 done
 *   B  In coda         8 h    Giuseppe  Media  Modifica           due 18 Dec (this)     items 0 of 2
 *   C  In corso       12 h    Alessio   Alta   Feature + Ricerca  due 16 Dec (this)
 *   D  In corso       no h    Hodaya    Bassa  no type            due 22 Dec (next)     items 1 of 1
 *   E  Staging         6,5 h  nobody    none   Incidente          no due
 *   F  In produzione   2 h    Giuseppe  Media  Feature            due 5 Jan (later)     items 4 of 4
 * 39 hours, 2.145,00 € at 55 an hour, 7 of 10 items done.
 */
function known() {
  const b = newBoard('Known');
  const col = (n: string) => b.columns.find((c) => c.name === n)!.id;
  const lab = (n: string) => b.labels.find((l) => l.name === n)!.id;
  let k = 0;
  const card = (title: string, column: string, h: number | undefined, who: string | undefined, labels: string[], due: string | undefined, items: boolean[] = []): Card => ({
    id: `card${title.toLowerCase()}000`, columnId: col(column), order: k++, title, description: '', labelIds: labels.map(lab), dependsOn: [],
    ...(h === undefined ? {} : { hours: h }), ...(who ? { who } : {}), ...(due ? { due } : {}), comments: [], createdAt: '2026-12-01T00:00:00Z',
    checklists: items.length ? [{ id: `list${title.toLowerCase()}000`, title: 'Tasks', items: items.map((done, i) => ({ id: `item${title.toLowerCase()}${i}00`, text: `t${i}`, done })) }] : [],
  });
  b.cards = [
    card('A', 'In coda', 10.5, 'Alessio', ['Alta', 'Feature'], '2026-12-10', [true, true, false]),
    card('B', 'In coda', 8, 'Giuseppe', ['Media', 'Modifica'], '2026-12-18', [false, false]),
    card('C', 'In corso', 12, 'Alessio', ['Alta', 'Feature', 'Ricerca'], '2026-12-16'),
    card('D', 'In corso', undefined, 'Hodaya', ['Bassa'], '2026-12-22', [true]),
    card('E', 'Staging', 6.5, undefined, ['Incidente'], undefined),
    card('F', 'In produzione', 2, 'Giuseppe', ['Media', 'Feature'], '2027-01-05', [true, true, true, true]),
  ];
  return { b, col, lab };
}
const run = (b: Board, by: Widget['by'], measure: Widget['measure'], filter = {}) => tileData(b, 55, { by, measure }, filter, TODAY);
const pairs = (b: Board, by: Widget['by'], measure: Widget['measure'], filter = {}) => run(b, by, measure, filter).slices.map((s) => [s.name, s.value]);

test('cards per column, in the board\'s column order, empty columns left out', () => {
  const { b } = known();
  assert.deepEqual(pairs(b, 'column', 'cards'), [['In coda', 2], ['In corso', 2], ['Staging', 1], ['In produzione', 1]]);
  const d = run(b, 'column', 'cards');
  assert.equal(d.total, 6);
  assert.equal(d.cards, 6);
  assert.deepEqual(d.slices.map((s) => s.color), [b.columns[1].color, b.columns[2].color, b.columns[4].color, b.columns[6].color]);
});

test('hours and euro: a card without hours counts 0, euro is hours × 55, 39 h make 2.145,00 €', () => {
  const { b } = known();
  assert.equal(run(b, 'column', 'hours').total, 39);
  assert.equal(run(b, 'column', 'euro').total, 2145);
  assert.equal(euro(run(b, 'column', 'euro').total), '2.145,00 €');
  assert.deepEqual(pairs(b, 'column', 'hours'), [['In coda', 18.5], ['In corso', 12], ['Staging', 6.5], ['In produzione', 2]]);
  assert.equal(tileData(b, 60, { by: 'column', measure: 'euro' }, {}, TODAY).total, 2340); // the workspace's own rate
});

test('hours per person: largest first, unassigned last, a person with 0 hours left out, colours by name', () => {
  const { b } = known();
  const d = run(b, 'who', 'hours');
  assert.deepEqual(d.slices.map((s) => [s.name, s.value]), [['Alessio', 22.5], ['Giuseppe', 10], ['Unassigned', 6.5]]);
  assert.deepEqual(d.slices.map((s) => s.color), [PEOPLE[0], PEOPLE[1], NONE]);
  assert.deepEqual(pairs(b, 'who', 'cards'), [['Alessio', 2], ['Giuseppe', 2], ['Hodaya', 1], ['Unassigned', 1]]);
  // A filter never repaints a person: Giuseppe keeps the second colour alone on the tile.
  const g = run(b, 'who', 'hours', { who: ['Giuseppe'] });
  assert.deepEqual(g.slices.map((s) => [s.name, s.value, s.color]), [['Giuseppe', 10, PEOPLE[1]]]);
  // Hours on cards nobody has (the boards as they come from Kan): one Unassigned bar, never an empty tile.
  for (const c of b.cards) delete c.who;
  assert.deepEqual(run(b, 'who', 'hours').slices.map((s) => [s.key, s.name, s.value]), [['none', 'Unassigned', 39]]);
  // No hours on any card: nothing to draw, the tile says how to get some.
  for (const c of b.cards) delete c.hours;
  assert.deepEqual(run(b, 'who', 'hours').slices, []);
});

test('priority and type splits; a card with two types counts in both, once in the total', () => {
  const { b } = known();
  assert.deepEqual(pairs(b, 'label-priority', 'cards'), [['Bassa', 1], ['Media', 2], ['Alta', 2], ['No priority', 1]]);
  assert.deepEqual(pairs(b, 'label-priority', 'hours'), [['Media', 10], ['Alta', 22.5], ['No priority', 6.5]]);
  assert.deepEqual(pairs(b, 'label-type', 'cards'), [['Feature', 3], ['Modifica', 1], ['Incidente', 1], ['Ricerca', 1], ['No type', 1]]);
  assert.equal(run(b, 'label-type', 'cards').total, 6);
});

test('phase split: phases in the board order, a card with no phase under "No phase", a tile by phase saves', () => {
  const { b } = known();
  b.labels.push({ id: 'phasebuild0', name: 'Build', color: '#338ced', group: 'phase' }, { id: 'phaselaunch', name: 'Launch', color: '#00a888', group: 'phase' });
  const on = (title: string, id: string) => b.cards.find((c) => c.title === title)!.labelIds.push(id);
  on('A', 'phasebuild0'); on('C', 'phasebuild0'); on('B', 'phaselaunch'); on('F', 'phaselaunch');
  assert.deepEqual(pairs(b, 'label-phase', 'hours'), [['Build', 22.5], ['Launch', 10], ['No phase', 6.5]]);
  assert.deepEqual(pairs(b, 'label-phase', 'cards'), [['Build', 2], ['Launch', 2], ['No phase', 2]]);
  assert.equal(autoTitle({ kind: 'bar', by: 'label-phase', measure: 'euro' }), 'Euro per phase');
  const dash = b.views.find((v) => v.type === 'dashboard')!;
  applyOp(b, { kind: 'view', viewId: dash.id, widgets: [{ id: 'tilephase01', kind: 'bar', by: 'label-phase', measure: 'euro' }] });
  assert.deepEqual(dash.widgets!.map((w) => w.by), ['label-phase']);
});

test('due weeks against today, and their euro', () => {
  const { b } = known();
  assert.deepEqual(pairs(b, 'due-week', 'cards'), [['Overdue', 1], ['This week', 2], ['Next week', 1], ['Later', 1], ['No due date', 1]]);
  assert.deepEqual(run(b, 'due-week', 'euro').slices.map((s) => [s.name, euro(s.value)]),
    [['Overdue', '577,50 €'], ['This week', '1.100,00 €'], ['Later', '110,00 €'], ['No due date', '357,50 €']]);
  // A Sunday: that day is this week, Monday is next week, the Monday after is later.
  assert.deepEqual(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-27', '2026-12-28', undefined].map((d) => weekOf(d, '2026-12-20')),
    ['overdue', 'this', 'next', 'next', 'later', 'none']);
});

test('checklist progress: items done of all, across the filtered cards', () => {
  const { b, lab } = known();
  const d = run(b, 'column', 'cards');
  assert.deepEqual([d.done, d.items], [7, 10]);
  const g = run(b, 'column', 'cards', { who: ['Giuseppe'] });
  assert.deepEqual([g.done, g.items], [4, 6]);
  // "on N cards" counts the cards that hold the items (A, B, D, F), and that have hours (all but D): not every card.
  assert.deepEqual([d.cards, d.itemCards, d.hourCards], [6, 4, 5]);
  const one = run(b, 'column', 'cards', { labelIds: [lab('Bassa')] }); // D alone: 1 item on 1 card, no hours
  assert.deepEqual([one.itemCards, one.hourCards], [1, 0]);
});

test('donut shares are whole percents that add up to 100', () => {
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  assert.deepEqual(shares([1, 1, 1]), [34, 33, 33]);
  // Six equal parts: rounded one by one they make 102% (the critique's donut made 103%).
  const six = [1, 1, 1, 1, 1, 1];
  assert.equal(sum(six.map((v) => Math.round((v / 6) * 100))), 102);
  assert.deepEqual(shares(six), [17, 17, 17, 17, 16, 16]);
  assert.deepEqual(shares([18.5, 12, 6.5, 2]), [47, 31, 17, 5]);
  assert.deepEqual(shares([0, 0]), [0, 0]);
});

test('the Kanban find bar: words in a title or description, labels, people (unassigned too), due', () => {
  const { b, lab } = known();
  const hit = (s: Parameters<typeof matches>[1]) => b.cards.filter((c) => matches(c, s, TODAY)).map((c) => c.title).join('');
  b.cards[0].description = 'Login con la città';
  assert.equal(hit({}), 'ABCDEF');
  assert.equal(hit({ text: '  ' }), 'ABCDEF');
  assert.equal(hit({ text: 'CITTA login' }), 'A'); // every word, any case, accents ignored
  assert.equal(hit({ text: 'citta nope' }), '');
  assert.equal(hit({ text: 'c' }), 'AC'); // in the title "C" too
  assert.equal(hit({ labelIds: [lab('Alta'), lab('Incidente')] }), 'ACE'); // any of the labels, as the Dashboard's filter
  assert.equal(hit({ who: ['Giuseppe', ''] }), 'BEF'); // '' is unassigned
  assert.equal(hit({ due: ['late'] }), 'A');
  assert.equal(hit({ due: ['week', 'none'] }), 'BCE');
  assert.equal(hit({ labelIds: [lab('Feature')], who: ['Alessio'], due: ['week'] }), 'C'); // each set must match
});

test('filters: labels, people, columns; each set must match, any of its list', () => {
  const { b, col, lab } = known();
  const alta = run(b, 'column', 'euro', { labelIds: [lab('Alta')] });
  assert.deepEqual([alta.cards, euro(alta.total)], [2, '1.237,50 €']);
  assert.equal(run(b, 'column', 'hours', { labelIds: [lab('Bassa'), lab('Incidente')] }).total, 6.5); // D (no hours) and E
  assert.equal(run(b, 'column', 'hours', { columnIds: [col('In corso')], who: ['Alessio'] }).total, 12); // C only
  const none = run(b, 'column', 'cards', { who: ['Nobody at all'] });
  assert.deepEqual([none.slices, none.total, none.cards, none.items], [[], 0, 0, 0]);
});

test('an empty board: no slices, every number 0', () => {
  for (const by of TILE_BYS) {
    assert.deepEqual(tileData(newBoard('Empty'), 55, { by, measure: 'euro' }, {}, TODAY), { slices: [], total: 0, cards: 0, done: 0, items: 0, itemCards: 0, hourCards: 0 });
  }
});

test('money and hours in Italian, titles in English', () => {
  assert.equal(euro(2145), '2.145,00 €');
  assert.equal(euro(1234567.891), '1.234.567,89 €');
  assert.equal(euro(0.5), '0,50 €');
  assert.equal(hours(10.5), '10,5');
  assert.equal(hours(1500), '1.500');
  assert.equal(autoTitle({ kind: 'pie', by: 'column', measure: 'cards' }), 'Cards per column');
  assert.equal(autoTitle({ kind: 'bar', by: 'who', measure: 'hours' }), 'Hours per person');
  assert.equal(autoTitle({ kind: 'total', by: 'column', measure: 'euro' }), 'Total euro');
  assert.equal(autoTitle({ kind: 'progress', by: 'who', measure: 'hours' }), 'Checklist progress');
});

test('view ops: tiles, a Document\'s language, the place among the tabs; add, rename and delete refused with why', () => {
  const { b, lab } = known();
  const kanban = b.views[0].id;
  const v = b.views.find((x) => x.type === 'dashboard')!;
  assert.deepEqual(v.widgets!.map((w) => [w.kind, w.by, w.measure]), [['pie', 'column', 'cards'], ['bar', 'who', 'hours'], ['total', 'column', 'hours'], ['total', 'column', 'euro'], ['progress', 'column', 'cards']]);
  // its own name is no rename
  applyOp(b, { kind: 'view', viewId: v.id, name: 'Dashboard' });
  applyOp(b, { kind: 'view', viewId: v.id, widgets: [{ id: 'tile1111', kind: 'bar', by: 'due-week', measure: 'euro', title: '  ' }, { id: 'tile2222', kind: 'pie', by: 'who', measure: 'cards', title: ' Chi ', extra: 1 } as Widget] });
  assert.deepEqual(v.widgets, [{ id: 'tile1111', kind: 'bar', by: 'due-week', measure: 'euro' }, { id: 'tile2222', kind: 'pie', by: 'who', measure: 'cards', title: 'Chi' }]);
  applyOp(b, { kind: 'view', viewId: kanban, index: 3 });
  assert.deepEqual(b.views.map((x) => x.type), ['gantt', 'dashboard', 'document', 'kanban'], 'a tab dragged to the end');
  const same = structuredClone(b);
  const refused: [Parameters<typeof applyOp>[1], RegExp | typeof NotFound][] = [
    [{ kind: 'view', viewId: v.id, filter: { labelIds: [lab('Alta')] } }, /keeps no filter.*browser tab/],
    [{ kind: 'view', viewId: v.id, filter: {} }, /keeps no filter/],
    [{ kind: 'view', viewId: v.id, name: 'Soldi' }, /four views.*not added, renamed or deleted/],
    [{ kind: 'view', viewId: v.id, name: '' }, /four views/],
    [{ kind: 'view', viewId: v.id, widgets: [{ id: 'tile1111', kind: 'line', by: 'who', measure: 'cards' } as unknown as Widget] }, /A tile is/],
    [{ kind: 'view', viewId: v.id, widgets: [{ id: 'tile1111', kind: 'pie', by: 'who', measure: 'cards' }, { id: 'tile1111', kind: 'pie', by: 'who', measure: 'cards' }] }, /A tile is/],
    [{ kind: 'view', viewId: kanban, widgets: [] }, /Only a Dashboard/],
    [{ kind: 'view', viewId: kanban, index: -1 }, /whole number/],
    [{ kind: 'view', viewId: 'nothere1', name: 'X' }, NotFound],
    [{ kind: 'addView', name: 'Numbers', type: 'dashboard', id: 'view1111' }, /four views.*Drag a tab/],
    [{ kind: 'deleteView', viewId: v.id }, /four views/],
    [{ kind: 'deleteView', viewId: 'nothere1' }, /four views/],
  ];
  for (const [op, why] of refused) assert.throws(() => applyOp(b, op), why as RegExp);
  assert.deepEqual(b, same); // a refusal changes nothing
});

test('views over HTTP: saved, refused byte for byte, never in a card\'s activity', async () => {
  const w = store.createWorkspace('Dash');
  const made = store.createBoard(w.id, 'Board');
  store.changeBoard(w.id, made.id, { kind: 'addCard', columnId: made.columns[0].id, title: 'One', id: 'cardone1' });
  const file = join(process.env.BUILDPLAN_HOME!, 'workspaces', `${w.id}.json`);
  const server = createServer((req, res) => handler(req as never, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/workspaces/${w.id}/boards/${made.id}`;
  const send = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: { 'x-buildplan': '1', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  };
  try {
    const dash = made.views.find((v) => v.type === 'dashboard')!.id;
    const moved = await send('PATCH', `/views/${dash}`, { index: 0, by: 'Niccolò' }); // the app's requests are a person's (an agent's name is refused: agents.test.ts)
    assert.equal(moved.status, 200);
    assert.deepEqual(moved.json.views.map((v: { name: string }) => v.name), ['Dashboard', 'Kanban', 'Gantt', 'Plan']);
    const before = readFileSync(file);
    // what an app or agent from before phase 16 may still send: each refused with why, nothing written
    for (const [method, path, body, status] of [
      ['POST', '/views', { name: 'Numbers', type: 'dashboard' }, 400],
      ['DELETE', `/views/${dash}`, undefined, 400],
      ['PATCH', `/views/${dash}`, { name: 'Numbers' }, 400],
      ['PATCH', '/views/nothere1', { name: 'X' }, 404],
      ['PATCH', `/views/${dash}`, { widgets: 'all of them' }, 400],
      ['PATCH', `/views/${dash}`, { filter: { who: ['Alessio'] } }, 400],
    ] as const) {
      const r = await send(method, path, body);
      assert.equal(r.status, status, `${method} ${path} ${JSON.stringify(body)}`);
      assert.match(r.json.error, body && 'filter' in body ? /keeps no filter/ : status === 400 && !(body && 'widgets' in body) ? /four views/ : /\w/);
    }
    assert.deepEqual(readFileSync(file), before); // byte for byte
    const after = store.readWorkspace(w.id)!.boards[0];
    assert.deepEqual(after.views.map((v) => v.name), ['Dashboard', 'Kanban', 'Gantt', 'Plan']);
    assert.deepEqual(after.cards[0].activity?.map((a) => a.text), ['added this card to Ricevuto']); // only the card's own change
  } finally { server.close(); }
});
