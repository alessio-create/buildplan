// Phase 16: every board has exactly four views, Kanban, Gantt, Dashboard and Plan (src/model.ts fixViews), in the order
// the person dragged them to, and one filter bar for the Kanban, the Gantt and the Dashboard (src/dashboard.ts matches),
// kept in the tab. Here: the four shapes of Alessio's real boards and duplicates, new boards (the app, duplicate, MCP),
// the shared filter, and online shares that keep meaning what they meant.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIXED_VIEWS, addedViewId, applyOp, boardCopy, fixViews, newBoard, type Board, type View } from './model.ts';
import { countText, filtered, liveSearch, matches, searching, tileData } from './dashboard.ts';

const home = mkdtempSync(join(tmpdir(), 'bp-views-'));
process.env.BUILDPLAN_HOME = home;
process.env.BUILDPLAN_SHARES_REPO = join(home, 'no-remote.git'); // never pushed to here: only shareOf is called
const store = await import('../server/store.ts');
const { callTool } = await import('../server/tools.ts');
const { shareOf, adopt, REGISTRY } = await import('../server/shares.ts');

const ORDER = ['kanban', 'gantt', 'dashboard', 'document'];
const NAME: Record<string, string> = Object.fromEntries(FIXED_VIEWS);
/** A view as a file from before phase 16 holds it: its own name, maybe a filter, tiles, a language and prices. */
const v = (id: string, type: string, extra: Partial<View> = {}) => ({ id, name: `My ${type}`, type, filter: {}, ...extra }) as View;
const DASH = v('dashview01', 'dashboard', { filter: { who: ['Alessio'] }, widgets: [{ id: 'tileown001', kind: 'total', by: 'column', measure: 'hours', title: 'Ore' }] });
const PLAN = v('planview01', 'document', { lang: 'it', prices: true });
const board = (id: string, views: View[]): Board => ({ ...newBoard('x'), id, name: id, views: structuredClone(views) });
const shape = (b: Board) => b.views.map((x) => `${x.type}:${x.id}`);
/** A view's filter written in the file, as Buildplan saved it before phase 16 (the app no longer can). */
function saveFilter(ws: string, boardId: string, viewId: string, filter: View['filter']) {
  const file = join(home, 'workspaces', `${ws}.json`);
  const w = JSON.parse(readFileSync(file, 'utf8'));
  w.boards.find((x: Board) => x.id === boardId).views.find((x: View) => x.id === viewId).filter = filter;
  writeFileSync(file, JSON.stringify(w));
}

test('Alessio\'s four boards: kept views keep their ids, settings and order; missing ones go after their default neighbour', () => {
  // Prodotti e software: all four, nothing moves, only the names become the fixed ones
  const prodotti = fixViews(board('prodotti01', [v('kanb000001', 'kanban'), v('gant000001', 'gantt'), DASH, PLAN]));
  assert.deepEqual(shape(prodotti), ['kanban:kanb000001', 'gantt:gant000001', 'dashboard:dashview01', 'document:planview01']);
  assert.deepEqual(prodotti.views.map((x) => x.name), ['Kanban', 'Gantt', 'Dashboard', 'Plan']);
  assert.deepEqual([prodotti.views[2].widgets, prodotti.views[2].filter, prodotti.views[3].lang, prodotti.views[3].prices], [DASH.widgets, DASH.filter, 'it', true]);
  // the funnel board: all four in his own order, Kanban, Dashboard, Plan, Gantt: kept exactly
  const funnel = fixViews(board('funnel0001', [v('kanb000002', 'kanban'), DASH, PLAN, v('gant000002', 'gantt')]));
  assert.deepEqual(shape(funnel), ['kanban:kanb000002', 'dashboard:dashview01', 'document:planview01', 'gantt:gant000002']);
  // Shortplan: no Dashboard. It goes right after the Gantt, wherever the Gantt is
  const short1 = fixViews(board('short00001', [v('kanb000003', 'kanban'), v('gant000003', 'gantt'), PLAN]));
  assert.deepEqual(shape(short1), ['kanban:kanb000003', 'gantt:gant000003', `dashboard:${addedViewId({ id: 'short00001' }, 'dashboard')}`, 'document:planview01']);
  const short2 = fixViews(board('short00002', [v('kanb000004', 'kanban'), PLAN, v('gant000004', 'gantt')]));
  assert.deepEqual(short2.views.map((x) => x.type), ['kanban', 'document', 'gantt', 'dashboard'], 'the person\'s order is never changed');
  const added = short1.views[2];
  assert.deepEqual(added.widgets!.map((w) => [w.kind, w.by, w.measure]), [['pie', 'column', 'cards'], ['bar', 'who', 'hours'], ['total', 'column', 'hours'], ['total', 'column', 'euro'], ['progress', 'column', 'cards']], 'an added Dashboard has the default tiles');
  // Buildplan: only the Kanban. It gets the default order
  const bp = fixViews(board('buildplan1', [v('kanb000005', 'kanban')]));
  assert.deepEqual(bp.views.map((x) => [x.type, x.name]), [['kanban', 'Kanban'], ['gantt', 'Gantt'], ['dashboard', 'Dashboard'], ['document', 'Plan']]);
  assert.equal(bp.views[0].id, 'kanb000005');
  // no Kanban (a hand-made file): it comes first
  assert.deepEqual(fixViews(board('nokanban01', [DASH])).views.map((x) => x.type), ['kanban', 'gantt', 'dashboard', 'document']);
});

test('a second view of a type, or one of a kind this version has not, is dropped; the first of each stays; it is all idempotent', () => {
  const b = fixViews(board('dupes00001', [v('kanb000001', 'kanban'), v('dash000001', 'dashboard'), v('kanb000002', 'kanban'), v('list000001', 'list'), v('dash000002', 'dashboard'), v('time000001', 'timeline'), v('gant000001', 'gantt'), PLAN, v('docu000002', 'document')]));
  assert.deepEqual(shape(b), ['kanban:kanb000001', 'dashboard:dash000001', 'gantt:gant000001', 'document:planview01']);
  const again = structuredClone(b);
  assert.deepEqual(fixViews(again), b, 'a second pass changes nothing');
  // the id a view is added with comes from the board: two reads agree
  assert.deepEqual(fixViews(board('same000001', [])).views.map((x) => x.id), fixViews(board('same000001', [])).views.map((x) => x.id));
  // an added id that a card already has: another, the same on every read (a random one would change the picked view)
  const clash = board('clash00001', [v('kanb000001', 'kanban')]);
  clash.cards.push({ id: addedViewId(clash, 'gantt'), columnId: clash.columns[0].id, order: 0, title: 'x', description: '', labelIds: [], dependsOn: [], checklists: [], comments: [], createdAt: '2026-12-18T00:00:00Z' });
  const one = fixViews(structuredClone(clash)).views[1].id, two = fixViews(structuredClone(clash)).views[1].id;
  assert.notEqual(one, clash.cards[0].id);
  assert.equal(one, two, 'two reads, one id');
});

test('a second Dashboard\'s tiles join the first\'s: an identical one once, at most TILES_MAX; a second Plan goes', () => {
  const tile = (id: string, by: string, measure = 'cards') => ({ id, kind: 'pie', by, measure }) as NonNullable<View['widgets']>[number];
  const first = v('dash000001', 'dashboard', { widgets: [tile('tilea00001', 'column'), tile('tileb00001', 'who')] });
  const second = v('dash000002', 'dashboard', { filter: { who: ['Giuseppe'] }, widgets: [tile('tilec00001', 'column'), tile('tiled00001', 'label-type'), tile('tilee00001', 'due-week', 'hours')] });
  const b = fixViews(board('twodash001', [v('kanb000001', 'kanban'), first, second, PLAN, v('docu000002', 'document', { lang: 'en' })]));
  assert.deepEqual(b.views.map((x) => x.id), ['kanb000001', 'ganttwodash001', 'dash000001', 'planview01']);
  assert.deepEqual(b.views[2].widgets!.map((w) => w.id), ['tilea00001', 'tileb00001', 'tiled00001', 'tilee00001'], 'its tiles kept, the identical pie by column once');
  assert.equal(b.views[3].lang, 'it', 'the first Plan is kept');
  const many = (n: number, p: string) => Array.from({ length: n }, (_, i) => ({ ...tile(`${p}${String(i).padStart(6, '0')}`, 'column'), title: `${p}${i}` }));
  const full = fixViews(board('fulldash01', [v('dash000001', 'dashboard', { widgets: many(20, 'tilex') }), v('dash000002', 'dashboard', { widgets: many(10, 'tiley') })]));
  assert.equal(full.views.find((x) => x.type === 'dashboard')!.widgets!.length, 24, 'at most TILES_MAX');
});

test('through the store: a file with old views reads as the four, the same ids every read, saved so at the next change', () => {
  mkdirSync(join(home, 'workspaces'), { recursive: true });
  const file = join(home, 'workspaces', 'realws0001.json');
  const boards = [
    board('prodotti01', [v('kanb000001', 'kanban'), v('gant000001', 'gantt'), DASH, PLAN]),
    board('funnel0001', [v('kanb000002', 'kanban'), DASH, PLAN, v('gant000002', 'gantt')]),
    board('short00001', [v('kanb000003', 'kanban'), v('gant000003', 'gantt'), PLAN]),
    board('buildplan1', [v('kanb000005', 'kanban')]),
  ];
  writeFileSync(file, JSON.stringify({ id: 'realws0001', name: 'Alexissolutions', color: '#3b82f6', rate: 55, payments: [30, 40, 30], boards }));
  const first = store.readWorkspace('realws0001')!;
  assert.deepEqual(store.readWorkspace('realws0001'), first, 'two reads, same views and ids');
  for (const b of first.boards) assert.deepEqual(b.views.map((x) => x.type).sort(), [...ORDER].sort(), b.name);
  assert.deepEqual(first.boards[1].views.map((x) => x.type), ['kanban', 'dashboard', 'document', 'gantt']);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).boards[3].views.length, 1, 'reading writes nothing');
  store.renameBoard('realws0001', 'buildplan1', 'Buildplan');
  const saved = JSON.parse(readFileSync(file, 'utf8')) as { boards: Board[] };
  assert.deepEqual(saved.boards.map((b) => b.views.map((x) => x.id)), first.boards.map((b) => b.views.map((x) => x.id)), 'saved with the ids it was read with');
  // dragged: the order a person gives is the one kept
  const kanban = saved.boards[3].views[0].id;
  store.changeBoard('realws0001', 'buildplan1', { kind: 'view', viewId: kanban, index: 2 });
  assert.deepEqual(store.readWorkspace('realws0001')!.boards[3].views.map((x) => x.name), ['Gantt', 'Dashboard', 'Kanban', 'Plan']);
});

test('new boards have the four in the default order: the app, a duplicate, and create_board through MCP', () => {
  const names = (b: { views: View[] }) => b.views.map((x) => `${x.name}:${x.type}`);
  const want = ['Kanban:kanban', 'Gantt:gantt', 'Dashboard:dashboard', 'Plan:document'];
  assert.deepEqual(names(newBoard('Nuovo')), want);
  const w = store.createWorkspace('Nuovi');
  const made = store.createBoard(w.id, 'Dal menu');
  assert.deepEqual(names(made), want);
  const from = store.readWorkspace(w.id)!.boards[0];
  applyOp(from, { kind: 'view', viewId: from.views[3].id, index: 0 });
  assert.deepEqual(names(boardCopy(from, 'Copia', false, 'Alessio')), ['Plan:document', 'Kanban:kanban', 'Gantt:gantt', 'Dashboard:dashboard'], 'a copy keeps its board\'s order');
  const said = callTool('create_board', { workspace: 'Cliente MCP', board: 'Sito' });
  assert.ok(!said.isError, said.content[0].text);
  assert.match(said.content[0].text, /Views: Kanban, Gantt, Dashboard, Plan\.$/);
  const ws = store.listWorkspaces().find((x) => x.name === 'Cliente MCP')!;
  assert.deepEqual(names(store.readWorkspace(ws.id)!.boards[0]), want);
});

/** A board with answers known by hand: four cards in three columns. */
function known() {
  const b = newBoard('Filtri');
  const lab = (n: string) => b.labels.find((l) => l.name === n)!.id;
  const [ricevuto, coda, corso] = b.columns;
  applyOp(b, { kind: 'addCard', columnId: ricevuto.id, title: 'Login Google', id: 'cardlogin1' });
  applyOp(b, { kind: 'addCard', columnId: coda.id, title: 'Pagamenti', id: 'cardpay001' });
  applyOp(b, { kind: 'addCard', columnId: corso.id, title: 'Calendario', id: 'cardcal001' });
  applyOp(b, { kind: 'addCard', columnId: corso.id, title: 'Città e mappe', id: 'cardmap001' });
  applyOp(b, { kind: 'card', cardId: 'cardlogin1', labelIds: [lab('Alta'), lab('Feature')], who: 'Alessio', due: '2026-12-10', hours: 4, days: 1 });
  applyOp(b, { kind: 'card', cardId: 'cardpay001', labelIds: [lab('Media')], who: 'Giuseppe', due: '2026-12-19', hours: 8 });
  applyOp(b, { kind: 'card', cardId: 'cardcal001', labelIds: [lab('Alta')], hours: 6, description: 'Slot e prenotazioni' });
  return { b, lab, cols: { ricevuto: ricevuto.id, coda: coda.id, corso: corso.id } };
}
const TODAY = '2026-12-16';
const ids = (b: Board, s: Parameters<typeof matches>[1]) => filtered(b, s, TODAY).map((c) => c.id);

test('one filter for the three views: words, labels, people with Unassigned, due, columns; each set must match', () => {
  const { b, lab, cols } = known();
  assert.deepEqual(ids(b, {}), ['cardlogin1', 'cardpay001', 'cardcal001', 'cardmap001']);
  assert.deepEqual(ids(b, { text: 'citta' }), ['cardmap001'], 'accents and case ignored');
  assert.deepEqual(ids(b, { text: 'prenotazioni' }), ['cardcal001'], 'the description too');
  assert.deepEqual(ids(b, { labelIds: [lab('Alta'), lab('Media')] }), ['cardlogin1', 'cardpay001', 'cardcal001'], 'any label of the list');
  assert.deepEqual(ids(b, { who: ['', 'Giuseppe'] }), ['cardpay001', 'cardcal001', 'cardmap001'], 'Unassigned is the empty name');
  assert.deepEqual(ids(b, { due: ['late'] }), ['cardlogin1']);
  assert.deepEqual(ids(b, { due: ['week', 'none'] }), ['cardpay001', 'cardcal001', 'cardmap001']);
  assert.deepEqual(ids(b, { columnIds: [cols.corso] }), ['cardcal001', 'cardmap001']);
  assert.deepEqual(ids(b, { labelIds: [lab('Alta')], columnIds: [cols.corso] }), ['cardcal001'], 'every set must match');
  // the Dashboard's tiles count through the same filter, the Gantt hides its bars with it (GanttView.tsx: matches)
  const f = { labelIds: [lab('Alta')], columnIds: [cols.ricevuto, cols.corso] };
  assert.equal(tileData(b, 55, { by: 'column', measure: 'cards' }, f, TODAY).cards, 2);
  assert.equal(tileData(b, 55, { by: 'column', measure: 'hours' }, f, TODAY).total, 10);
  assert.deepEqual(b.cards.filter((c) => matches(c, f, TODAY)).map((c) => c.id), ids(b, f));
  // the count every view's head says
  assert.equal(countText(2, 4, true), '2 of 4 cards');
  assert.equal(countText(4, 4, false), '4 cards');
  assert.equal(countText(1, 1, false), '1 card');
  assert.equal(countText(0, 1, true), '0 of 1 card');
  assert.equal(searching({ text: '  ' }), false);
  assert.equal(searching({ columnIds: [cols.coda] }), true);
  // a label or a column deleted since leaves the filter, never hiding every card
  applyOp(b, { kind: 'deleteLabel', labelId: lab('Media') });
  assert.deepEqual(liveSearch(b, { labelIds: ['gonelabel1', lab('Alta')], columnIds: ['gonecol001'] }), { labelIds: [lab('Alta')], columnIds: [] });
});

test('online shares: an old one of a filtered Dashboard keeps its filter, a new one counts every card; an old plan keeps its own language', () => {
  const w = store.createWorkspace('Condivisi');
  const b = store.createBoard(w.id, 'Con filtro');
  const col = b.columns[0].id;
  for (const [id, who] of [['cardaa0001', 'Alessio'], ['cardbb0001', 'Giuseppe'], ['cardcc0001', '']] as const) {
    store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: col, title: id, id });
    if (who) store.changeBoard(w.id, b.id, { kind: 'card', cardId: id, who });
  }
  const dash = b.views.find((x) => x.type === 'dashboard')!;
  saveFilter(w.id, b.id, dash.id, { who: ['Alessio'] });
  const entry = (options: object) => ({ id: 'x', key: 'k', ws: w.id, board: b.id, kind: 'dashboard' as const, created: '2026-12-01T00:00:00Z', options: { lang: 'en' as const, withBoard: false, dashboard: dash.id, ...options } });
  const cards = (s: unknown) => (s as { cards: number }).cards;
  assert.equal(cards(shareOf(entry({}))), 1, 'made before: the client still sees one card');
  assert.equal(cards(shareOf(entry({ whole: true }))), 3, 'made since: every card');
  assert.equal(cards(shareOf(entry({ dashboard: 'gonedash01' }))), 1, 'a Dashboard dropped as a second one: the board\'s, with its old filter');
  // a plan shared in Italian from a board that had no Plan view: the Plan added in phase 16 (English) does not take it over
  mkdirSync(join(home, 'workspaces'), { recursive: true });
  const old = board('noplan0001', [v('kanb000009', 'kanban')]);
  writeFileSync(join(home, 'workspaces', 'oldplan001.json'), JSON.stringify({ id: 'oldplan001', name: 'Vecchio', color: '#3b82f6', rate: 55, payments: [30, 40, 30], boards: [old] }));
  const plan = (options: object) => shareOf({ id: 'y', key: 'k', ws: 'oldplan001', board: 'noplan0001', kind: 'plan', created: '2026-12-01T00:00:00Z', options: { lang: 'it', withBoard: false, prices: true, ...options } }) as { lang: string; price?: unknown };
  assert.equal(plan({}).lang, 'it');
  assert.ok(plan({}).price, 'with the prices it was made with');
  // one made from the added Plan follows it, as any share made from a Plan view does
  assert.equal(plan({ document: addedViewId({ id: 'noplan0001' }, 'document') }).lang, 'en');
});

test('a share made before phase 16 adopts, once, its Dashboard\'s filter and the kept Plan, from the file as it was', () => {
  const tile = (id: string, by: string) => ({ id, kind: 'pie', by, measure: 'cards' }) as NonNullable<View['widgets']>[number];
  const raw = board('dupboard01', [
    v('kanb000001', 'kanban'),
    v('dash000001', 'dashboard', { widgets: [tile('tilea00001', 'column')] }),
    v('dash000002', 'dashboard', { filter: { who: ['Giuseppe'] }, widgets: [tile('tileb00001', 'label-type')] }),
    v('docu000001', 'document', { prices: true }),
    v('docu000002', 'document', { lang: 'it' }),
  ]);
  raw.cards = [['cardaa0001', 'Alessio'], ['cardbb0001', 'Giuseppe'], ['cardcc0001', '']].map(([id, who], order) => ({ id, columnId: raw.columns[0].id, order, title: id, description: '', labelIds: [], dependsOn: [], checklists: [], comments: [], createdAt: '2026-12-01T00:00:00Z', ...(who && { who }) }));
  mkdirSync(join(home, 'workspaces'), { recursive: true });
  writeFileSync(join(home, 'workspaces', 'dupws00001.json'), JSON.stringify({ id: 'dupws00001', name: 'Doppi', color: '#3b82f6', rate: 55, payments: [30, 40, 30], boards: [raw] }));
  const made = (id: string, kind: string, options: object) => ({ id, key: 'k', ws: 'dupws00001', board: 'dupboard01', kind, created: '2026-12-01T00:00:00Z', options: { lang: 'en', withBoard: false, ...options } });
  writeFileSync(REGISTRY, JSON.stringify([
    made('olddash001', 'dashboard', { dashboard: 'dash000002' }),
    made('oldplan001', 'plan', { document: 'docu000002', lang: 'it' }),
    made('newdash001', 'dashboard', { dashboard: 'dash000001', whole: true }),
  ]));
  adopt();
  const reg = () => JSON.parse(readFileSync(REGISTRY, 'utf8')) as Parameters<typeof shareOf>[0][];
  const [d, p, n] = reg();
  assert.deepEqual(d.options.filter, { who: ['Giuseppe'] }, 'the dropped Dashboard\'s filter, snapshotted');
  assert.equal(p.options.document, 'docu000001', 'a share of the dropped Plan follows the kept one');
  assert.equal(n.options.filter, undefined, 'one made since phase 16 is left as it is');
  store.renameBoard('dupws00001', 'dupboard01', 'Doppi'); // saved with its four views: the second Dashboard and Plan are gone from the file
  adopt();
  assert.deepEqual(reg()[0].options.filter, { who: ['Giuseppe'] }, 'taken once: never again from the kept Dashboard');
  const dash = shareOf(reg()[0]) as unknown as { cards: number; tiles: { title: string }[] };
  assert.equal(dash.cards, 1, 'the client still counts Giuseppe\'s card only');
  assert.equal(dash.tiles.length, 2, 'its tile, now in the kept Dashboard, still goes');
  const plan = shareOf(reg()[1]) as { lang: string; price?: unknown };
  assert.equal(plan.lang, 'en');
  assert.ok(plan.price, 'the kept Plan\'s Prices');
});

test('NAME covers every fixed view', () => assert.deepEqual(Object.keys(NAME), ORDER));
