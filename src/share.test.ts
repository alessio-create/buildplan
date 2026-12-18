// Share any view (src/share.ts): each kind built from a board that holds everything internal (comments, activity,
// attachments, notes after a description's first paragraph, people, hours), then through its link and its sanitizer,
// carries none of it; hours and prices only in the proposal; the older #proposal= and #plan= links still open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLogged, applyOp, newBoard, newWorkspace, type Board } from './model.ts';
import { packLink, proposal } from './proposal.ts';
import { plan } from './plan.ts';
import { buildShare, checkBoard, checkDashboard, checkGantt, decodeShare, encodeShare, shareSlug, shareTitle, type BoardShare, type DashboardShare, type GanttShare, type ShareKind } from './share.ts';

const KINDS: ShareKind[] = ['plan', 'proposal', 'gantt', 'board', 'dashboard'];
const SECRETS = ['SECRET-COMMENT', 'SECRET-NOTE', 'SECRET-FILE', 'SECRET-ACTIVITY', 'SECRET-CHECKLIST', 'file0001', 'comm0001'];

/** A board with all that stays home: a comment, a note in the second paragraph, a file, activity, hours, a person, a Dashboard. */
function seeded() {
  const ws = newWorkspace('Studio Rossi');
  ws.rate = 55;
  const b: Board = newBoard('Sito Rossi');
  ws.boards.push(b);
  applyOp(b, { kind: 'addLabel', name: 'Analisi', color: '#0ea5e9', group: 'phase', id: 'phase001' });
  applyOp(b, { kind: 'start', start: '2027-01-11' });
  const col = b.columns[1].id;
  const alta = b.labels.find((l) => l.name === 'Alta')!.id;
  applyOp(b, { kind: 'addCard', columnId: col, title: 'Requisiti', id: 'reqs0001' });
  applyOp(b, { kind: 'card', cardId: 'reqs0001', hours: 7.25, days: 2, labelIds: [alta, 'phase001'], who: 'SECRET-WHO', due: '2027-01-12', description: 'What the client reads.\n\nSECRET-NOTE: pad 20%' });
  applyOp(b, { kind: 'addCard', columnId: col, title: 'Testi', id: 'text0001' });
  applyOp(b, { kind: 'card', cardId: 'text0001', days: 1 });
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Contatti', id: 'cont0001' });
  applyOp(b, { kind: 'card', cardId: 'cont0001', hours: 3 });
  applyOp(b, { kind: 'addChecklist', cardId: 'reqs0001', title: 'SECRET-CHECKLIST', id: 'list0001' });
  applyOp(b, { kind: 'addItem', cardId: 'reqs0001', checklistId: 'list0001', text: 'Step one', id: 'item0001' });
  applyOp(b, { kind: 'addItem', cardId: 'reqs0001', checklistId: 'list0001', text: 'Step two', id: 'item0002' });
  applyOp(b, { kind: 'item', cardId: 'reqs0001', checklistId: 'list0001', itemId: 'item0001', done: true });
  applyLogged(b, { kind: 'addComment', cardId: 'reqs0001', author: 'Alessio', text: 'SECRET-COMMENT', id: 'comm0001' }, 'Alessio');
  applyOp(b, { kind: 'addAttachment', cardId: 'reqs0001', id: 'file0001', name: 'SECRET-FILE.pdf', type: 'application/pdf', size: 10, by: 'Alessio' });
  b.cards.find((c) => c.id === 'text0001')!.activity = [{ id: 'act00001', at: '2026-12-01T10:00:00Z', by: 'Claude', text: 'SECRET-ACTIVITY' }];
  applyOp(b, { kind: 'addView', name: 'Numbers', type: 'dashboard', id: 'dash0001' });
  return { ws, b, opts: { today: '2026-12-17', start: '2027-01-11', lang: 'en' as const, withBoard: true, dashboard: b.views.find((v) => v.id === 'dash0001') } };
}
const linked = async (s: ReturnType<typeof buildShare>) => decodeShare(`#share=${await encodeShare(s)}`);

test('no kind carries anything internal: comments, activity, files, checklist names, notes after the first paragraph', async () => {
  const { ws, b, opts } = seeded();
  for (const kind of KINDS) {
    const built = buildShare(kind, ws, b, opts);
    const back = await linked(built);
    assert.equal(back.kind, kind);
    for (const [what, s] of [['built', built], ['through its link', back]] as const) {
      const json = JSON.stringify(s);
      for (const secret of SECRETS) assert.ok(!json.includes(secret), `${kind} ${what} holds ${secret}`);
      assert.ok(!/reqs0001|text0001|phase001|dash0001/.test(JSON.stringify(back)), `${kind}: no ids in the link`);
    }
  }
});

test('hours and prices only in the proposal; the person only in the plan', () => {
  const { ws, b, opts } = seeded();
  for (const kind of KINDS) {
    const json = JSON.stringify(buildShare(kind, ws, b, opts));
    const money = /"(hours|euro|rate|total|payments)":/.test(json.replace(/"total":\d+,"done"/g, '')) || json.includes('€') || json.includes('7.25') || json.includes('398.75');
    assert.equal(money, kind === 'proposal', `${kind}: hours or prices ${money ? 'in' : 'missing'}`);
    if (kind !== 'plan') assert.ok(!json.includes('SECRET-WHO'), `${kind} names the person`);
  }
});

test('the Gantt: bars and dates by phase (a card with hours and no days from its hours), the cards without days counted, never drawn', () => {
  const { ws, b, opts } = seeded();
  const g = buildShare('gantt', ws, b, opts) as GanttShare;
  assert.deepEqual(g.phases.map((p) => [p.name, p.color, p.bars.map((x) => [x.title, x.start, x.last, x.days, x.yours])]), [
    ['Analisi', '#0ea5e9', [['Requisiti', '2027-01-11', '2027-01-12', 2, false]]],
    ['No phase', undefined, [['Contatti', '2027-01-11', '2027-01-11', 1, false], ['Testi', '2027-01-11', '2027-01-11', 1, true]]],
  ]);
  assert.equal(g.end, '2027-01-12');
  assert.equal(g.undated, 0, 'Contatti has 3 h: 1 day at 8 h a day');
  applyOp(b, { kind: 'card', cardId: 'cont0001', days: 0 });
  assert.equal((buildShare('gantt', ws, b, opts) as GanttShare).undated, 1, 'days 0: none, never drawn');
});

test('the board: every column, its cards\' titles, labels (phase first), due dates and checklist counts, nothing else', () => {
  const { ws, b, opts } = seeded();
  const s = buildShare('board', ws, b, opts) as BoardShare;
  assert.equal(s.columns.length, b.columns.length, 'empty columns too: the board as it is');
  const reqs = s.columns[1].cards[0];
  assert.deepEqual(reqs, { title: 'Requisiti', labels: [{ name: 'Analisi', color: '#0ea5e9' }, { name: 'Alta', color: b.labels.find((l) => l.name === 'Alta')!.color }], due: '2027-01-12', done: 1, items: 2 });
  assert.deepEqual(s.columns[1].cards[1], { title: 'Testi', labels: [] });
});

test('the dashboard: its tiles of cards and checklist items as they are, the tiles of hours or euro left out and counted', () => {
  const { ws, b, opts } = seeded();
  const s = buildShare('dashboard', ws, b, opts) as DashboardShare;
  assert.deepEqual(s.tiles.map((t) => [t.title, t.kind]), [['Cards per column', 'pie'], ['Checklist progress', 'progress']]);
  assert.equal(s.left, 3, 'hours per person, total hours, total euro');
  assert.equal(s.cards, 3);
  assert.deepEqual([s.tiles[1].done, s.tiles[1].items], [1, 2]);
  assert.throws(() => buildShare('dashboard', ws, b, { ...opts, dashboard: undefined }), /no Dashboard view/);
});

test('the dashboard never names people or carries hours, whatever a tile was switched to; a forged link cannot overflow a meter', async () => {
  const { ws, b, opts } = seeded();
  const v = opts.dashboard!;
  v.widgets = [
    { id: 'w1', kind: 'bar', by: 'who', measure: 'cards' },        // cards per person: names the person
    { id: 'w2', kind: 'progress', by: 'who', measure: 'hours' },   // a bar of hours per person switched to Progress
    { id: 'w3', kind: 'pie', by: 'column', measure: 'cards' },
  ];
  const s = buildShare('dashboard', ws, b, opts) as DashboardShare;
  for (const json of [JSON.stringify(s), JSON.stringify(await linked(s))]) {
    assert.ok(!json.includes('SECRET-WHO'), 'no person in a shared dashboard');
    assert.ok(!json.includes('7.25') && !json.includes('10.25'), 'no hours in a shared dashboard');
  }
  assert.equal(s.left, 1, 'the tile by person is left out and counted');
  const progress = s.tiles.find((t) => t.kind === 'progress')!;
  assert.deepEqual([progress.done, progress.items, progress.total, progress.slices], [1, 2, 0, []]);
  const d = checkDashboard({ v: 1, tiles: [{ kind: 'progress', done: 5, items: 2, total: -4 }, { kind: 'progress', done: 3, items: -2 }] });
  assert.deepEqual(d.tiles.map((t) => [t.done, t.items, t.total]), [[2, 2, 0], [0, 0, 0]]);
});

test('the older links still open: #proposal= and #plan= carry no kind, their name says it', async () => {
  const { ws, b, opts } = seeded();
  const { kind: _p, ...oldProposal } = proposal(ws, b, { start: opts.start, withBoard: true, today: opts.today });
  const p = await decodeShare(`#proposal=${await packLink(oldProposal)}`);
  assert.equal(p.kind, 'proposal');
  assert.equal(p.kind === 'proposal' && p.total, 563.75);
  const { kind: _l, ...oldPlan } = plan(ws, b, { today: opts.today, lang: 'it' });
  const l = await decodeShare(`#plan=${await packLink(oldPlan)}`);
  assert.equal(l.kind === 'plan' && l.lang, 'it');
  await assert.rejects(decodeShare(`#share=${await packLink({ ...oldPlan, kind: 'calendar' })}`), /Not a Buildplan link/);
  await assert.rejects(decodeShare(`#share=${await packLink({ ...oldPlan })}`), /Not a Buildplan link/, 'a #share= link names its kind');
  await assert.rejects(decodeShare('#card=abc'), /Not a Buildplan link/);
});

test('a forged link is cleaned, kind by kind: colours that are CSS, days that do not exist, fields that are not there', () => {
  const g = checkGantt({ v: 1, start: '2027-01-11', end: '2027-01-04', phases: [{ name: 'X', color: 'red;background:url(x)', bars: [{ title: 'a', start: '2027-02-30', last: '2027-03-01' }, { title: 'b', start: '2027-01-11', last: '2027-01-11', days: 1, hours: 9 }] }], extra: 1 });
  assert.deepEqual(g.phases, [{ name: 'X', bars: [{ title: 'b', start: '2027-01-11', last: '2027-01-11', days: 1, yours: false }] }]);
  assert.equal(g.end, undefined);
  assert.ok(!('extra' in g));
  const bd = checkBoard({ v: 1, columns: [{ name: 'C', color: 'url(x)', cards: [{ title: 'T', labels: [{ name: 'L', color: '#fff;x' }], due: 'soon', done: 9, items: 2, comments: ['x'] }] }] });
  assert.deepEqual(bd.columns, [{ name: 'C', color: '#8f8f8f', cards: [{ title: 'T', labels: [{ name: 'L', color: '#8f8f8f' }], done: 2, items: 2 }] }]);
  const d = checkDashboard({ v: 1, view: 'V', tiles: [{ title: 'T', kind: 'script', total: 'x', slices: [{ name: 'a', color: 'javascript:1', value: -3 }, { name: 'b', color: '#123', value: 2 }] }] });
  assert.deepEqual(d.tiles, [{ title: 'T', kind: 'total', total: 0, done: 0, items: 0, slices: [{ name: 'b', color: '#123', value: 2 }] }]);
  assert.throws(() => checkGantt({ v: 1 }), /Not a Buildplan timeline/);
});

test('each kind its page: language, title and file name', () => {
  const { ws, b, opts } = seeded();
  const names = KINDS.map((k) => { const s = buildShare(k, ws, b, { ...opts, lang: 'it' }); return [shareSlug(s), shareTitle(s)]; });
  assert.deepEqual(names, [
    ['piano-sito-rossi', 'Piano di lavoro · Sito Rossi · Studio Rossi'], ['proposta-sito-rossi', 'Proposta · Sito Rossi · Studio Rossi'],
    ['timeline-sito-rossi', 'Timeline · Sito Rossi · Studio Rossi'], ['board-sito-rossi', 'Board · Sito Rossi · Studio Rossi'], ['dashboard-sito-rossi', 'Dashboard · Sito Rossi · Studio Rossi'],
  ]);
});
