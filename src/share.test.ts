// Share any view (src/share.ts): each kind built from a board that holds everything internal (comments, activity,
// attachments, notes after a description's first paragraph, people, hours), then through its link and its sanitizer,
// carries none of it; hours and prices only in the proposal; the older #proposal= and #plan= links still open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLogged, applyOp, newBoard, newWorkspace, type Board } from './model.ts';
import { packLink, proposal } from './proposal.ts';
import { plan } from './plan.ts';
import {
  SHARE_TEXT, buildShare, buildViews, canSwitch, checkBoard, checkBundle, checkDashboard, checkGantt, decodeShare, encodeShare, linkData, pickedLang, shareIn, shareLang, shareName, shareSlug, shareTitle, viewInHash,
  type BoardShare, type BundleShare, type DashboardShare, type GanttShare, type ViewKind,
} from './share.ts';

const KINDS: ViewKind[] = ['plan', 'proposal', 'gantt', 'board', 'dashboard'];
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
  b.views.find((v) => v.type === 'dashboard')!.id = 'dash0001'; // the board's own dashboard, under a known id
  return { ws, b, opts: { today: '2026-12-17', start: '2027-01-11', lang: 'en' as const, withBoard: true, dashboard: b.views.find((v) => v.id === 'dash0001') } };
}
const linked = async (s: Parameters<typeof encodeShare>[0]) => decodeShare(`#share=${await encodeShare(s)}`);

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
  const s = linkData(buildShare('board', ws, b, opts)) as BoardShare; // as it leaves: the card ids it is built with dropped (phase 19)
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

// ---------- Phase 15: several views in one share (a bundle); the proposal left the dialog, its links still open ----------

const SEND: ViewKind[] = ['plan', 'board', 'gantt', 'dashboard'];
/** Every set of two or more of the dialog's views. */
const sets = SEND.flatMap((_, i) => SEND.slice(i + 1).map((k) => [SEND[i], k] as ViewKind[])).concat([SEND, ['plan', 'board', 'dashboard'], ['board', 'gantt', 'plan']]);

test('a bundle carries nothing internal, built or through its link, whatever views it holds; prices only with the plan\'s Prices on', async () => {
  const { ws, b, opts } = seeded();
  for (const kinds of sets) {
    for (const prices of [false, true]) {
      const built = buildViews(kinds, ws, b, { ...opts, prices }) as BundleShare;
      assert.equal(built.kind, 'bundle');
      assert.deepEqual(built.views.map((v) => v.kind), SEND.filter((k) => kinds.includes(k)), 'one view per kind, in the dialog\'s order');
      const back = await linked(built);
      assert.equal(back.kind, 'bundle');
      for (const [what, s] of [['built', built], ['through its link', back]] as const) {
        const json = JSON.stringify(s);
        for (const secret of SECRETS) assert.ok(!json.includes(secret), `${kinds} ${what} holds ${secret}`);
        const money = /"(hours|euro|rate|payments)":/.test(json) || json.includes('€') || json.includes('7.25') || json.includes('563.75');
        assert.equal(money, prices && kinds.includes('plan'), `${kinds} prices ${prices}: money ${money ? 'in' : 'out'}`);
        if (!kinds.includes('plan')) assert.ok(!json.includes('SECRET-WHO'), `${kinds}: the person, with no plan`);
      }
      assert.ok(!/reqs0001|text0001|phase001|dash0001/.test(JSON.stringify(back)), 'no ids in the link');
    }
  }
});

test('the plan with Prices on: the price, the hours by phase and the payments go, and only in the plan', async () => {
  const { ws, b, opts } = seeded();
  const s = buildViews(['plan', 'board'], ws, b, { ...opts, prices: true }) as BundleShare;
  const p = s.views[0];
  assert.ok(p.kind === 'plan' && p.price);
  assert.deepEqual(p.kind === 'plan' && p.price && [p.price.rate, p.price.hours, p.price.total, p.price.payments.map((x) => x.euro)], [55, 10.25, 563.75, [169.13, 225.5, 169.12]]);
  assert.ok(!JSON.stringify(s.views[1]).includes('563'), 'the board carries no price');
  const back = (await linked(s)) as BundleShare;
  assert.deepEqual(back.views[0].kind === 'plan' && back.views[0].price, p.kind === 'plan' && p.price, 'the price through the link');
});

test('one view is a share of its kind, never a bundle; none is refused', () => {
  const { ws, b, opts } = seeded();
  assert.equal(buildViews(['gantt'], ws, b, opts).kind, 'gantt');
  assert.equal(buildViews(['plan', 'plan'], ws, b, opts).kind, 'plan', 'a kind twice is once');
  assert.throws(() => buildViews([], ws, b, opts), /at least one/);
});

test('a forged bundle: each view checked by its own kind, never a proposal or a bundle inside, one of each kind, at most four', () => {
  const { ws, b, opts } = seeded();
  const plan = linkData(buildShare('plan', ws, b, opts)), board = linkData(buildShare('board', ws, b, opts));
  const proposal = linkData(buildShare('proposal', ws, b, opts));
  const f = checkBundle({
    v: 1, client: 'C', board: 'B', date: '2026-12-17', extra: '<script>',
    views: [{ ...plan, secret: 'x' }, proposal, { ...board, columns: [{ name: 'X', color: 'url(x)', cards: [] }] }, plan, board],
  });
  assert.deepEqual(f.views.map((v) => v.kind), ['plan', 'board'], 'the proposal and the second plan left out; a fifth view never read');
  assert.deepEqual(checkBundle({ v: 1, views: [{ kind: 'bundle', v: 1, views: [plan] }, { kind: 'gantt', v: 1 }, 'nonsense', board] }).views.map((v) => v.kind), ['board'], 'a bundle inside, a broken Gantt, a string: left out');
  assert.ok(!('secret' in f.views[0]) && !('extra' in f));
  assert.equal(f.views[1].kind === 'board' && f.views[1].columns[0].color, '#8f8f8f');
  assert.throws(() => checkBundle({ v: 1, views: [proposal] }), /Not a Buildplan share/);
  assert.throws(() => checkBundle({ v: 1, views: [] }), /Not a Buildplan share/);
  assert.equal(checkBundle({ v: 1, views: [plan, board, linkData(buildShare('gantt', ws, b, opts)), linkData(buildShare('dashboard', ws, b, opts)), plan] }).views.length, 4);
});

test('the links: a bundle\'s #share= with its tab after &v=, and the single ones made before (#share=, #plan=, #proposal=) still open', async () => {
  const { ws, b, opts } = seeded();
  const s = buildViews(['plan', 'gantt'], ws, b, opts);
  const code = await encodeShare(s);
  assert.equal((await decodeShare(`#share=${code}&v=gantt`)).kind, 'bundle');
  assert.equal(viewInHash(`#share=${code}&v=gantt`), 'gantt');
  assert.equal(viewInHash('#s=0123&k=abc&v=board'), 'board');
  assert.equal(viewInHash(`#share=${code}`), undefined);
  await assert.rejects(decodeShare(`#share=${code}&v=<x>`), /Not a Buildplan link/);
  for (const kind of KINDS) {
    const one = linkData(buildShare(kind, ws, b, opts));
    assert.equal((await decodeShare(`#share=${await packLink(one)}`)).kind, kind, `an old #share= ${kind} link`);
  }
  const { kind: _p, ...oldProposal } = proposal(ws, b, { start: opts.start, withBoard: true, today: opts.today });
  assert.equal((await decodeShare(`#proposal=${await packLink(oldProposal)}`)).kind, 'proposal');
  const { kind: _l, ...oldPlan } = plan(ws, b, { today: opts.today, lang: 'en' });
  assert.equal((await decodeShare(`#plan=${await packLink(oldPlan)}`)).kind, 'plan');
});

test('a bundle\'s page: its title, file name and language say its views', () => {
  const { ws, b, opts } = seeded();
  const s = buildViews(['gantt', 'plan', 'board'], ws, { ...b }, { ...opts, lang: 'it' });
  assert.equal(shareTitle(s), 'Piano di lavoro + Board + Timeline · Sito Rossi · Studio Rossi');
  assert.equal(shareSlug(s), 'piano-board-timeline-sito-rossi');
  assert.equal(shareLang(s), 'it');
  assert.equal(shareLang(buildViews(['board', 'gantt'], ws, b, { ...opts, lang: 'it' })), 'en');
});

// ---------- PR #19 review ----------

test('review 4: a day passing is no new version: the next steps, which move with the date alone, are outside the hash and What changed', async () => {
  const { shareHash, diffShare } = await import('./online.ts');
  const { ws, b } = seeded(); // starts Monday 11 January 2027
  const o = (today: string) => ({ today, start: '2027-01-11', lang: 'en' as const, withBoard: false });
  for (const kinds of [['plan'], ['plan', 'board']] as ViewKind[][]) {
    const before = buildViews(kinds, ws, b, o('2027-01-08')), after = buildViews(kinds, ws, b, o('2027-01-13'));
    const plans = [before, after].map((s) => (s.kind === 'bundle' ? s.views[0] : s));
    assert.notDeepEqual(plans[0].kind === 'plan' && plans[0].next, plans[1].kind === 'plan' && plans[1].next, 'the next steps did move with the day');
    assert.equal(await shareHash(after), await shareHash(before), `${kinds.join('+')}: a later today, a new version`);
    assert.deepEqual(diffShare(before, after), [], kinds.join('+'));
  }
  // What is under way is the board's, not the day's: a card moved to In corso is a new version.
  const moved = structuredClone(b);
  applyOp(moved, { kind: 'card', cardId: 'reqs0001', columnId: moved.columns.find((c) => c.name === 'In corso')!.id });
  assert.notEqual(await shareHash(buildViews(['plan'], ws, moved, o('2027-01-13'))), await shareHash(buildViews(['plan'], ws, b, o('2027-01-13'))));
});

test('the client\'s language switch: a share said in the other language is the one built in it, and back', () => {
  const { ws, b, opts } = seeded();
  ws.payments = [30, 40, 30];
  // A card with no phase, so the plan and the Gantt hold the group Buildplan names itself.
  const en = { ...opts, lang: 'en' as const, prices: true }, it = { ...opts, lang: 'it' as const, prices: true };
  // The plan: every sentence plan() writes (the group with no phase, the payments, the description) is said again.
  assert.deepEqual(shareIn(buildShare('plan', ws, b, en), 'it'), buildShare('plan', ws, b, it));
  assert.deepEqual(shareIn(buildShare('plan', ws, b, it), 'en'), buildShare('plan', ws, b, en));
  const plan3 = buildShare('plan', ws, b, it);
  assert.equal(plan3.kind === 'plan' && plan3.price?.payments[0].when, 'Alla firma dell\'incarico');
  assert.ok(plan3.kind === 'plan' && plan3.phases.some((f) => f.name === 'Altre attività'));
  // A description a person wrote is never touched.
  const own = structuredClone(b); own.description = 'Scritta a mano.';
  const mine = shareIn(buildShare('plan', ws, own, en), 'it');
  assert.equal(mine.kind === 'plan' && mine.about, 'Scritta a mano.');
  // The Gantt and the Dashboard: only the names Buildplan wrote change, and switching back gives the share as built.
  const g = buildShare('gantt', ws, b, en) as GanttShare, gi = shareIn(g, 'it');
  assert.ok(g.phases.some((f) => f.name === 'No phase') && gi.phases.some((f) => f.name === 'Senza fase'));
  assert.ok(gi.phases.some((f) => f.name === 'Analisi'), 'a phase a person named stays');
  assert.deepEqual(shareIn(gi, 'en'), g);
  const d = buildShare('dashboard', ws, b, en) as DashboardShare, di = shareIn(d, 'it');
  assert.ok(d.tiles.length > 0 && !JSON.stringify(di.tiles.map((t) => t.title)).match(/Cards per|Checklist progress|Total cards/), 'no built title left in English');
  assert.deepEqual(shareIn(di, 'en'), d);
  // A board holds only what people wrote: nothing to say again.
  const k = buildShare('board', ws, b, en);
  assert.equal(shareIn(k, 'it'), k);
  // A bundle: each of its views.
  const all = buildViews(['plan', 'board', 'gantt', 'dashboard'], ws, b, en), allIt = shareIn(all, 'it') as BundleShare;
  assert.deepEqual(allIt.views.map((v) => (v.kind === 'plan' ? v.lang : v.kind)), ['it', 'board', 'gantt', 'dashboard']);
  assert.equal(shareName(all, 'it'), 'Piano di lavoro + Board + Tempi + Dashboard');
  assert.equal(shareName(all, 'en'), 'Plan + Board + Timeline + Dashboard');
  assert.equal(shareName(all), 'Plan + Board + Timeline + Dashboard', 'no language given: each view in its own, as before');
  assert.equal(shareTitle(g, 'it'), 'Tempi · Sito Rossi · Studio Rossi');
});

test('who can switch, and the language a page opens in when the client has not picked', () => {
  const { ws, b, opts } = seeded();
  const it = { ...opts, lang: 'it' as const };
  assert.equal(pickedLang(buildShare('plan', ws, b, it)), 'it');
  assert.equal(pickedLang(buildViews(['board', 'plan'], ws, b, it)), 'it', 'a bundle: its plan\'s');
  assert.equal(pickedLang(buildShare('board', ws, b, it)), undefined, 'a board says none: the page opens in the browser\'s');
  assert.equal(pickedLang(buildShare('proposal', ws, b, it)), 'it');
  for (const kind of ['plan', 'board', 'gantt', 'dashboard'] as const) assert.ok(canSwitch(buildShare(kind, ws, b, opts)));
  assert.ok(!canSwitch(buildShare('proposal', ws, b, opts)), 'the old proposal is Italian only');
  // Every sentence has both languages, and no em dash.
  assert.deepEqual(Object.keys(SHARE_TEXT.it), Object.keys(SHARE_TEXT.en));
  for (const lang of ['en', 'it'] as const) assert.ok(!JSON.stringify(Object.values(SHARE_TEXT[lang]).map((v) => (typeof v === 'function' ? (v as (a: number, b: number) => string)(1, 2) : v))).includes('\u2014'));
});
