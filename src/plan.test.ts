// The schedule the Gantt view, the plan document and the proposal share (src/proposal.ts boardSchedule, workingDays),
// the phases the work is grouped in (src/plan.ts phasesOf), and the plan a client reads (plan): what goes in, what
// never does (prices, hours, comments, activity, files, notes after a description's first paragraph), in English and
// Italian, and through its #plan= link.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLogged, applyOp, checkWorkspace, daysOf, hoursADay, infoOf, newBoard, newWorkspace, type Board } from './model.ts';
import { boardSchedule, proposal, startOf, workingDays } from './proposal.ts';
import { activityOps, checkPlan, phasesOf, plan, withFirst, type Plan } from './plan.ts';
import { decodeShare, encodeShare } from './share.ts';

const linked = async (p: Plan) => (await decodeShare(`#share=${await encodeShare(p)}`)) as Plan;

/**
 * A board for a small site, starting Monday 11 January 2027: two phase labels (Analisi, Sviluppo), a research card, a
 * client task, a card with no days, checklists, a comment, an attachment, and a second paragraph that is an internal note.
 */
function site(): Board {
  const b = newBoard('Sito Rossi');
  const col = b.columns.find((c) => c.name === 'In coda')!.id;
  const lab = (n: string) => b.labels.find((l) => l.name === n)!.id;
  applyOp(b, { kind: 'addLabel', name: 'Analisi', color: '#0ea5e9', group: 'phase', id: 'phasean1' });
  applyOp(b, { kind: 'addLabel', name: 'Sviluppo', color: '#22c55e', group: 'phase', id: 'phasesv1' });
  applyOp(b, { kind: 'start', start: '2027-01-11' });
  const card = (id: string, title: string, f: Omit<Extract<Parameters<typeof applyOp>[1], { kind: 'card' }>, 'kind' | 'cardId'>) => {
    applyOp(b, { kind: 'addCard', columnId: col, title, id });
    applyOp(b, { kind: 'card', cardId: id, ...f });
  };
  card('home1111', 'Home page', { hours: 12, days: 3, labelIds: ['phasesv1'], dependsOn: [], who: 'Giuseppe', description: 'La prima pagina del sito.\n\nNota interna: chiedere budget' });
  card('reqs1111', 'Requisiti', { hours: 4, days: 2, labelIds: ['phasean1', lab('Ricerca')] });
  card('copy1111', 'Testi e foto', { days: 2 }); // no hours: the client's
  card('cont1111', 'Contatti', { hours: 3, days: 0, labelIds: ['phasesv1'] }); // days 0: no days (its own days win over its hours)
  applyOp(b, { kind: 'card', cardId: 'home1111', dependsOn: ['reqs1111', 'copy1111'] });
  applyOp(b, { kind: 'addChecklist', cardId: 'home1111', title: 'Sezioni', id: 'list1111' });
  for (const [t, id] of [['Hero', 'item1111'], ['Servizi', 'item2222']]) applyOp(b, { kind: 'addItem', cardId: 'home1111', checklistId: 'list1111', text: t, id });
  applyOp(b, { kind: 'item', cardId: 'home1111', checklistId: 'list1111', itemId: 'item1111', done: true });
  applyLogged(b, { kind: 'addComment', cardId: 'home1111', author: 'Alessio', text: 'Segreto: margine 40%', id: 'comm1111' }, 'Alessio');
  applyOp(b, { kind: 'addAttachment', cardId: 'home1111', id: 'file1111', name: 'preventivo.pdf', type: 'application/pdf', size: 10, by: 'Alessio' });
  return b;
}

test('the schedule: working days from the board\'s start, after what each card waits for; the proposal reads the same', () => {
  const b = site();
  assert.equal(startOf(b, '2026-12-17'), '2027-01-11');
  assert.equal(startOf({ ...b, start: undefined }, '2026-12-17'), '2026-12-21', 'none set: the next Monday');
  const rows = boardSchedule(b, startOf(b, '2026-12-17'), 8).map((r) => [r.card.title, r.start, r.last]);
  assert.deepEqual(rows, [
    ['Requisiti', '2027-01-11', '2027-01-12'],
    ['Testi e foto', '2027-01-11', '2027-01-12'],
    ['Home page', '2027-01-13', '2027-01-15'],
  ]);
  const p = proposal(newWorkspace('Studio Rossi'), b, { start: '2027-01-11', withBoard: false, today: '2026-12-17' });
  assert.deepEqual(p.timeline.map((t) => [t.title, t.start, t.last]), rows, 'one schedule for the proposal and the views');
  assert.equal(p.end, '2027-01-15');
  // 6 January (Epifania) is a holiday, as in the proposal
  assert.deepEqual(boardSchedule(b, '2027-01-05', 8).map((r) => [r.card.title, r.start, r.last])[0], ['Requisiti', '2027-01-05', '2027-01-07']);
});

test('a bar dragged to a day: the working days from its first day to that day, weekends and holidays left out', () => {
  assert.equal(workingDays('2027-01-13', '2027-01-13', []), 1);
  assert.equal(workingDays('2027-01-13', '2027-01-18', []), 4, 'Wed to Mon: Sat and Sun are not counted');
  assert.equal(workingDays('2027-01-13', '2027-01-12', []), 0);
  assert.equal(workingDays('2027-01-04', '2027-01-08', ['2027-01-06']), 4);
});

test('the phases: one per phase label, in the order the work happens; the cards with no phase apart; one phase per card', () => {
  const b = site();
  const rows = boardSchedule(b, '2027-01-11', 8);
  const when = new Map(rows.map((r) => [r.card.id, r]));
  const groups = phasesOf(b, b.cards, when);
  assert.deepEqual(groups.map((g) => [g.label?.name ?? '-', g.start, g.last, g.cards.map((c) => c.title)]), [
    ['Analisi', '2027-01-11', '2027-01-12', ['Requisiti']],
    ['-', '2027-01-11', '2027-01-12', ['Testi e foto']],
    ['Sviluppo', '2027-01-13', '2027-01-15', ['Home page', 'Contatti']],
  ]);
  assert.throws(() => applyOp(b, { kind: 'card', cardId: 'home1111', labelIds: ['phasesv1', 'phasean1'] }), /one phase at most/);
});

test('the plan in English: intro dates, phases with steps, days, dates and who; the client\'s activities apart; open questions', () => {
  const p = plan({ name: 'Studio Rossi' }, site(), { today: '2026-12-17', lang: 'en' });
  assert.deepEqual([p.client, p.board, p.start, p.end, p.lang], ['Studio Rossi', 'Sito Rossi', '2027-01-11', '2027-01-15', 'en']);
  assert.deepEqual(p.phases.map((f) => [f.name, f.start, f.last, f.activities.map((a) => a.title)]), [
    ['Analisi', '2027-01-11', '2027-01-12', ['Requisiti']],
    ['Sviluppo', '2027-01-13', '2027-01-15', ['Home page', 'Contatti']],
  ]);
  const home = p.phases[1].activities[0];
  assert.deepEqual(home, {
    id: 'home1111', title: 'Home page', text: 'La prima pagina del sito.', steps: ['Hero', 'Servizi'], days: 3, start: '2027-01-13', last: '2027-01-15', who: 'Giuseppe',
  });
  assert.deepEqual(p.phases[1].activities[1], { id: 'cont1111', title: 'Contatti', text: '', steps: [] }, 'no days: no dates');
  assert.deepEqual(p.yours.map((a) => [a.title, a.start]), [['Testi e foto', '2027-01-11']]);
  assert.deepEqual(p.questions, [{ title: 'Requisiti', why: 'research' }, { title: 'Contatti', why: 'days' }]);
  const all = JSON.stringify(p);
  for (const secret of ['Nota interna', 'Segreto', 'preventivo', '€', 'hours', '"12"', 'comm1111', 'Alessio']) assert.ok(!all.includes(secret), `nothing of «${secret}» in the plan`);
});

test('the plan in Italian: its own words, and the elision before 8 and 11', async () => {
  const { PLAN_TEXT, dayText } = await import('./plan.ts');
  const T = PLAN_TEXT.it;
  assert.equal(T.intro('Sito', dayText('2027-01-11', 'it'), dayText('2027-03-08', 'it')), 'Sito parte l\'11 gennaio 2027, con la consegna prevista l\'8 marzo 2027.');
  assert.equal(T.when(dayText('2027-01-08', 'it'), dayText('2027-01-11', 'it')), 'dall\'8 gennaio 2027 all\'11 gennaio 2027');
  assert.equal(T.days(1), '1 giorno lavorativo');
  assert.equal(PLAN_TEXT.en.when(dayText('2027-01-13', 'en'), dayText('2027-01-15', 'en')), 'from 13 January 2027 to 15 January 2027');
  const p = plan({ name: 'Studio Rossi' }, site(), { today: '2026-12-17', lang: 'it' });
  assert.equal(p.lang, 'it');
  assert.ok(![...Object.values(PLAN_TEXT.en), ...Object.values(T)].some((t) => typeof t === 'string' && t.includes('\u2014')), 'no em dash');
});

test('the plan through its link: no card ids; a forged link is cleaned', async () => {
  const p = plan({ name: 'Studio Rossi' }, site(), { today: '2026-12-17', lang: 'en' });
  const back = await linked(p);
  assert.ok(!JSON.stringify(back).includes('home1111'), 'no ids');
  assert.deepEqual(back.phases.map((f) => f.activities.map((a) => a.title)), p.phases.map((f) => f.activities.map((a) => a.title)));
  assert.equal(back.end, '2027-01-15');
  const forged = checkPlan({ v: 1, start: '2027-01-11', lang: 'xx', phases: [{ name: 'X', color: 'red;background:url(x)', activities: [{ title: 1, steps: 'no', start: '2027-02-01', last: '2027-01-01' }] }], extra: '<script>' });
  assert.deepEqual(forged.phases, [{ name: 'X', activities: [{ title: '', text: '', steps: [] }] }]);
  assert.equal(forged.lang, 'en');
  assert.throws(() => checkPlan({ v: 2 }), /Not a Buildplan plan/);
});

// ---------- PR #13 review ----------

test('an empty first paragraph keeps the notes after it private: they never move up into the plan or the proposal', () => {
  const b = site();
  applyOp(b, { kind: 'card', cardId: 'home1111', description: '\n\nINTERNAL: pad 20%' });
  const p = plan({ name: 'Studio Rossi' }, b, { today: '2026-12-17', lang: 'en' });
  assert.equal(p.phases[1].activities[0].text, '');
  const pr = proposal(newWorkspace('Studio Rossi'), b, { start: '2027-01-11', withBoard: true, today: '2026-12-17' });
  for (const shared of [p, pr]) assert.ok(!JSON.stringify(shared).includes('INTERNAL'), 'the note stays out');
});

test('each phase carries its label id in the app, so a phase is found by id and not by its shown name; never in the link', async () => {
  const b = site();
  applyOp(b, { kind: 'label', labelId: 'phasean1', name: 'Fase 1 \u2014 Analisi' });
  applyOp(b, { kind: 'label', labelId: 'phasesv1', name: 'Other activities' });
  const p = plan({ name: 'Studio Rossi' }, b, { today: '2026-12-17', lang: 'en' });
  assert.deepEqual(p.phases.map((f) => [f.name, f.labelId]), [['Fase 1, Analisi', 'phasean1'], ['Other activities', 'phasesv1']]);
  const back = await linked(p);
  assert.ok(!/phasean1|phasesv1|labelId/.test(JSON.stringify(back)), 'no label ids in the link');
});

test('a forged link: dates must be days that exist, a phase\'s start before its last day, the delivery after the start', () => {
  const f = checkPlan({
    v: 1, start: '2027-01-11', date: '2026-99-99', end: '2027-01-04',
    phases: [{ name: 'X', start: '2027-02-01', last: '2027-01-01', activities: [{ title: 'a', start: '2027-02-30', last: '2027-03-01' }] },
      { name: 'Y', start: '2027-01-11', last: '2027-01-12', activities: [] }],
  });
  assert.equal(f.date, '');
  assert.equal(f.end, undefined);
  assert.deepEqual(f.phases, [{ name: 'X', activities: [{ title: 'a', text: '', steps: [] }] }, { name: 'Y', start: '2027-01-11', last: '2027-01-12', activities: [] }]);
  assert.equal(checkPlan({ v: 1, start: '2027-01-11', end: '2027-02-28' }).end, '2027-02-28');
  assert.throws(() => checkPlan({ v: 1, start: '2026-99-99' }), /Not a Buildplan plan/);
});

test('the text edited in the Document: one paragraph, the notes after it kept after it, never moved up', () => {
  const d = 'Build the site\n\nINTERNAL: pad 20%';
  assert.equal(withFirst(d, ''), '\n\nINTERNAL: pad 20%', 'cleared: an empty first paragraph, the note still after it');
  assert.equal(withFirst(d, 'A\n\nB'), 'A\nB\n\nINTERNAL: pad 20%', 'a blank line typed is closed up: B is not hidden');
  assert.equal(withFirst(d, ' New text '), 'New text\n\nINTERNAL: pad 20%');
  assert.equal(withFirst('Only one', 'Other'), 'Other');
  const b = site();
  applyOp(b, { kind: 'card', cardId: 'home1111', description: withFirst('Build the site\n\nINTERNAL: pad 20%', '') });
  assert.ok(!JSON.stringify(plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'en' })).includes('INTERNAL'));
});

test('Add activity: the phase by its label id, every op tried first, a board with no column said', () => {
  const b = site();
  applyOp(b, { kind: 'label', labelId: 'phasesv1', name: 'Fase 2 \u2014 Sviluppo' });
  const ops = activityOps(b, 'phasesv1', { title: 'Footer', hours: 2, days: 1 }, '2026-12-17', 8);
  assert.deepEqual(ops.map((o) => o.kind), ['addCard', 'card']);
  assert.deepEqual(ops[1].kind === 'card' && [ops[1].labelIds, ops[1].dependsOn], [['phasesv1'], ['home1111']], 'in its phase, after the last card of it');
  const none = activityOps(b, undefined, { title: 'Hosting', hours: 1 }, '2026-12-17', 8);
  assert.ok(none[1].kind === 'card' && !none[1].labelIds, 'no label id: no phase');
  const n = b.cards.length;
  assert.throws(() => activityOps(b, 'phasesv1', { title: 'Bad', hours: -1 }, '2026-12-17', 8), /Hours are a number from 0/);
  assert.throws(() => activityOps(b, undefined, { title: 'Bad', days: 200000 }, '2026-12-17', 8), /Days are a number from 0/);
  assert.equal(b.cards.length, n, 'the board itself is not touched');
  const empty = newBoard('Vuota');
  empty.columns = [];
  assert.throws(() => activityOps(empty, undefined, { title: 'X' }, '2026-12-17', 8), /no column/);
});

// ---------- Plan by hours alone ----------

test('a card with hours and no days lasts its hours over the hours a day, in whole working days; holidays still skip', () => {
  assert.equal(daysOf({ hours: 14 }, 7), 2);
  assert.equal(daysOf({ hours: 14 }, 8), 2, '1.75 days: 2 whole days');
  assert.equal(daysOf({ hours: 0.5 }, 8), 1);
  assert.equal(daysOf({}, 8), undefined, 'no hours, no days: none');
  assert.equal(daysOf({ hours: 0 }, 8), undefined, 'not billed: none');
  const b = newBoard('Ore');
  const col = b.columns[0].id;
  applyOp(b, { kind: 'addCard', columnId: col, title: 'Solo ore', id: 'hour1111' });
  applyOp(b, { kind: 'card', cardId: 'hour1111', hours: 14 });
  applyOp(b, { kind: 'addCard', columnId: col, title: 'Dopo', id: 'next1111' });
  applyOp(b, { kind: 'card', cardId: 'next1111', hours: 8, dependsOn: ['hour1111'] });
  // Tue 5 January 2027; Wed 6 (Epifania) is a holiday: 2 working days are Tue 5 and Thu 7, the next card Fri 8
  assert.deepEqual(boardSchedule(b, '2027-01-05', 8).map((r) => [r.card.title, r.start, r.last, r.days]),
    [['Solo ore', '2027-01-05', '2027-01-07', 2], ['Dopo', '2027-01-08', '2027-01-08', 1]]);
  assert.deepEqual(boardSchedule(b, '2027-01-05', 4).map((r) => [r.card.title, r.last, r.days]),
    [['Solo ore', '2027-01-11', 4], ['Dopo', '2027-01-13', 2]], '4 h a day: twice as long');
});

test('explicit days always win over hours, 0 too', () => {
  assert.equal(daysOf({ hours: 40, days: 1 }, 8), 1);
  assert.equal(daysOf({ hours: 40, days: 0 }, 8), undefined, 'days 0: no length, whatever the hours');
  const b = newBoard('Giorni');
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Uno', id: 'one11111' });
  applyOp(b, { kind: 'card', cardId: 'one11111', hours: 40, days: 1 });
  assert.deepEqual(boardSchedule(b, '2027-01-11', 8).map((r) => [r.start, r.last]), [['2027-01-11', '2027-01-11']]);
});

test('the hours a day are the workspace\'s: none (an older file) is 8; the proposal, the plan and the Gantt share read them', async () => {
  const old = { id: 'wsold111', name: 'Old', color: '#3b82f6', rate: 55, payments: [30, 40, 30], boards: [site()] };
  const w = checkWorkspace(JSON.parse(JSON.stringify(old)));
  assert.equal(hoursADay(w), 8);
  assert.equal(infoOf(w).hoursADay, 8);
  for (const bad of [0, -1, 25, '8', Number.NaN]) assert.throws(() => checkWorkspace({ ...old, hoursADay: bad }), /Not a Buildplan workspace/, String(bad));
  const b = site();
  applyOp(b, { kind: 'card', cardId: 'cont1111', days: null }); // Contatti: 3 h, no days
  const ws = { ...newWorkspace('Studio Rossi'), hoursADay: 2 };
  const p = proposal(ws, b, { start: '2027-01-11', withBoard: false, today: '2026-12-17' });
  assert.deepEqual(p.timeline.find((t) => t.title === 'Contatti'), { title: 'Contatti', start: '2027-01-11', last: '2027-01-12', yours: false }, '3 h at 2 h a day: 2 days');
  const doc = plan(ws, b, { today: '2026-12-17', lang: 'en' });
  assert.equal(doc.phases.flatMap((f) => f.activities).find((a) => a.title === 'Contatti')?.days, 2);
  assert.ok(!doc.questions.some((q) => q.title === 'Contatti'), 'it has days now: not an open question');
  const { buildShare } = await import('./share.ts');
  const g = buildShare('gantt', ws, b, { today: '2026-12-17', start: '2027-01-11', lang: 'en', withBoard: false });
  assert.ok(g.kind === 'gantt' && g.phases.flatMap((f) => f.bars).some((x) => x.title === 'Contatti' && x.days === 2));
  assert.ok(g.kind === 'gantt' && g.undated === 0);
});

test('a 0.1.0 file still loads and plans its cards with hours at 8 a day', () => {
  // As Buildplan 0.1.0 wrote it: no hoursADay; a card with hours and no days.
  const file = {
    id: 'ws010aaa', name: 'Studio 0.1.0', color: '#22c55e', rate: 55, payments: [30, 40, 30],
    boards: [{
      id: 'bd010aaa', name: 'Sito', start: '2027-01-11',
      columns: [{ id: 'cl010aaa', name: 'In coda', color: '#94a3b8' }],
      labels: [{ id: 'lb010aaa', name: 'Sviluppo', color: '#22c55e', group: 'phase' }],
      views: [{ id: 'vw010aaa', name: 'Kanban', type: 'kanban', filter: {} }, { id: 'vw010bbb', name: 'Plan', type: 'document', filter: {}, lang: 'it' }],
      cards: [{ id: 'cd010aaa', columnId: 'cl010aaa', order: 0, title: 'Home', description: '', labelIds: ['lb010aaa'], hours: 20, dependsOn: [], checklists: [], comments: [], createdAt: '2026-12-16T10:00:00.000Z' }],
    }],
  };
  const w = checkWorkspace(JSON.parse(JSON.stringify(file)));
  assert.deepEqual(boardSchedule(w.boards[0], '2027-01-11', hoursADay(w)).map((r) => [r.start, r.last, r.days]), [['2027-01-11', '2027-01-13', 3]]);
});

// ---------- Phase 15: the plan's sections ----------

test('the plan\'s sections on a seeded board: description, milestones, next steps; the description the board\'s own once written', () => {
  const b = site();
  applyOp(b, { kind: 'addCard', columnId: b.columns.find((c) => c.name === 'In coda')!.id, title: 'Milestone: go live', id: 'live1111' });
  applyOp(b, { kind: 'card', cardId: 'live1111', days: 1, dependsOn: ['home1111'] });
  applyOp(b, { kind: 'card', cardId: 'reqs1111', columnId: b.columns.find((c) => c.name === 'In corso')!.id });
  const p = plan({ name: 'Studio Rossi' }, b, { today: '2026-12-17', lang: 'en' });
  assert.equal(p.about, 'The Sito Rossi project for Studio Rossi runs in 2 phases: Analisi and Sviluppo.');
  assert.deepEqual(p.milestones, [
    { title: 'Analisi', date: '2027-01-12', end: true },
    { title: 'Sviluppo', date: '2027-01-15', end: true },
    { title: 'Go live', date: '2027-01-18' },
  ]);
  assert.deepEqual(p.next, [
    { title: 'Requisiti', start: '2027-01-11', last: '2027-01-12', now: true },
    { title: 'Testi e foto', start: '2027-01-11', last: '2027-01-12' },
  ], 'in progress now, then what starts first');
  applyOp(b, { kind: 'card', cardId: 'reqs1111', columnId: b.columns.find((c) => c.name === 'In produzione')!.id });
  assert.ok(!plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'en' }).questions.some((q) => q.title === 'Requisiti'), 'a research card already done is no open question');
  assert.equal(plan({ name: 'Studio Rossi' }, b, { today: '2026-12-17', lang: 'it' }).about, 'Il progetto Sito Rossi per Studio Rossi si svolge in 2 fasi: Analisi e Sviluppo.');
  applyOp(b, { kind: 'about', description: '  A new site \u2014 bookings and payments.  ' });
  assert.equal(b.description, 'A new site \u2014 bookings and payments.');
  assert.equal(plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'en' }).about, 'A new site, bookings and payments.', 'its own, with no em dash');
  applyOp(b, { kind: 'about', description: ' ' });
  assert.equal(b.description, undefined, 'emptied: the plan writes it again');
  assert.throws(() => applyOp(b, { kind: 'about', description: 'x'.repeat(1201) }), /up to 1200/);
  const none = newBoard('Vuota');
  const q = plan({ name: 'S' }, none, { today: '2026-12-17', lang: 'en' });
  assert.deepEqual([q.about, q.milestones, q.next, q.price], ['The Vuota project for S.', [], [], undefined], 'an empty board: a short description, no other section');
});

test('Prices: off, no hour or euro anywhere in the plan; on, the hours by phase, the total and the payments, in its language', async () => {
  const b = site();
  const ws = { name: 'Studio Rossi', rate: 55, payments: [30, 40, 30] };
  const off = plan(ws, b, { today: '2026-12-17', lang: 'en' });
  assert.ok(!('price' in off) && !/hours|euro|€|"rate"/.test(JSON.stringify(off)));
  const on = plan(ws, b, { today: '2026-12-17', lang: 'en', prices: true });
  assert.deepEqual(on.price, {
    rate: 55, hours: 19, total: 1045,
    phases: [{ name: 'Analisi', hours: 4, euro: 220 }, { name: 'Sviluppo', hours: 15, euro: 825 }],
    payments: [
      { share: 30, when: 'On signing the engagement', euro: 313.5 }, { share: 40, when: 'The first flow working in staging, demo approved', euro: 418 },
      { share: 30, when: 'Acceptance report signed', euro: 313.5 },
    ],
  });
  const it = plan(ws, b, { today: '2026-12-17', lang: 'it', prices: true });
  assert.equal(it.price?.payments[0].when, 'Alla firma dell\'incarico');
  assert.deepEqual(plan({ ...ws, payments: [50, 40] }, b, { today: '2026-12-17', lang: 'en', prices: true }).price?.payments, [], 'shares not adding to 100: no rows');
  assert.equal(plan({ ...ws, payments: [50, 50] }, b, { today: '2026-12-17', lang: 'en', prices: true }).price?.payments[1].when, 'Instalment 2');
  const back = await linked(on);
  assert.deepEqual(back.price, on.price, 'through the link');
  const forged = checkPlan({ ...JSON.parse(JSON.stringify(off)), price: { rate: '55', hours: 2, phases: [{ name: 1, euro: 'x' }], payments: 'no' }, about: 7, milestones: [{ title: 'M', date: '2027-02-30', end: 'yes' }], next: [{ title: 'N', start: '2027-02-01', last: '2027-01-01', now: 1 }] });
  assert.deepEqual([forged.price, forged.about, forged.milestones, forged.next], [{ rate: 0, hours: 2, total: 0, phases: [{ name: '', hours: 0, euro: 0 }], payments: [] }, '', [{ title: 'M' }], [{ title: 'N' }]]);
  assert.ok(!('price' in checkPlan(JSON.parse(JSON.stringify(off)))), 'no price in, none out');
  assert.ok(!('price' in checkPlan({ ...JSON.parse(JSON.stringify(off)), price: [1] })), 'a price that is not an object: none');
});

test('the Document\'s Prices is the view\'s own, a Document\'s only; a board\'s description is kept by a duplicate', async () => {
  const b = site();
  b.views.find((v) => v.type === 'document')!.id = 'docv1111'; // the board's own document, under a known id
  applyOp(b, { kind: 'view', viewId: 'docv1111', prices: true });
  assert.equal(b.views.find((v) => v.id === 'docv1111')?.prices, true);
  applyOp(b, { kind: 'view', viewId: 'docv1111', prices: false });
  assert.ok(!('prices' in b.views.find((v) => v.id === 'docv1111')!));
  assert.throws(() => applyOp(b, { kind: 'view', viewId: b.views[0].id, prices: true }), /Only a Document has prices/);
  applyOp(b, { kind: 'about', description: 'Il sito nuovo.' });
  const { boardCopy } = await import('./model.ts');
  assert.equal(boardCopy(b, 'Copia', false, 'Claude').description, 'Il sito nuovo.');
  const ws = { ...newWorkspace('W'), boards: [b] };
  assert.doesNotThrow(() => checkWorkspace(JSON.parse(JSON.stringify(ws))), 'a description and prices load');
  assert.throws(() => checkWorkspace({ ...JSON.parse(JSON.stringify(ws)), boards: [{ ...JSON.parse(JSON.stringify(b)), description: 7 }] }), /Not a Buildplan workspace/);
});

// ---------- PR #19 review ----------

test('review 1: Staging and Da rilasciare (To release) are done for the plan: out of the next steps and the open questions', () => {
  const b = site();
  const to = (name: string) => b.columns.find((c) => c.name === name)!.id;
  applyOp(b, { kind: 'card', cardId: 'reqs1111', columnId: to('Staging') }); // research, 11-12 Jan
  applyOp(b, { kind: 'card', cardId: 'copy1111', columnId: to('Da rilasciare') }); // 11-12 Jan
  const p = plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'en' });
  assert.deepEqual(p.next.map((n) => n.title), ['Home page'], 'finished work is not about to start');
  assert.ok(!p.questions.some((q) => q.title === 'Requisiti'), 'a research card in Staging is no open question');
  // The English names too.
  for (const [col, name] of [['Staging', 'Staging'], ['Da rilasciare', 'To release'], ['In produzione', 'Released']]) applyOp(b, { kind: 'column', columnId: to(col), name });
  const en = plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'en' });
  assert.deepEqual(en.next.map((n) => n.title), ['Home page']);
  assert.ok(!en.questions.some((q) => q.title === 'Requisiti'));
});

test('review 2: work whose start has passed and has not started stays in the next steps, first, marked late', async () => {
  const b = site();
  applyOp(b, { kind: 'addCard', columnId: b.columns.find((c) => c.name === 'In coda')!.id, title: 'Deploy', id: 'depl1111' });
  applyOp(b, { kind: 'card', cardId: 'depl1111', hours: 2, days: 1, dependsOn: ['home1111'] }); // 18 Jan
  const p = plan({ name: 'S' }, b, { today: '2027-01-14', lang: 'en' });
  assert.deepEqual(p.next, [
    { title: 'Requisiti', start: '2027-01-11', last: '2027-01-12', late: true },
    { title: 'Testi e foto', start: '2027-01-11', last: '2027-01-12', late: true },
    { title: 'Home page', start: '2027-01-13', last: '2027-01-15', late: true },
    { title: 'Deploy', start: '2027-01-18', last: '2027-01-18' },
  ]);
  assert.deepEqual((await linked(p)).next, p.next, 'through the link');
  const { PLAN_TEXT, dayText } = await import('./plan.ts');
  assert.equal(PLAN_TEXT.en.late(dayText('2027-01-10', 'en')), 'Was due to start on 10 January 2027');
  assert.equal(PLAN_TEXT.it.late(dayText('2027-01-10', 'it')), 'Doveva iniziare il 10 gennaio 2027');
  assert.equal(PLAN_TEXT.it.late(dayText('2027-01-11', 'it')), 'Doveva iniziare l\'11 gennaio 2027');
});

test('review 5: a board description is up to 1,200 characters after trimming; the spaces around it do not count', () => {
  const b = site();
  applyOp(b, { kind: 'about', description: `  \n${'x'.repeat(1200)}\n  ` });
  assert.equal(b.description?.length, 1200);
  assert.throws(() => applyOp(b, { kind: 'about', description: ` ${'x'.repeat(1201)} ` }), /up to 1200/);
  assert.equal(b.description?.length, 1200, 'refused: the description as it was');
});

test('review 6: a milestone card\'s title loses its Milestone: / Traguardo: wherever the plan shows it', () => {
  const b = site();
  const col = b.columns.find((c) => c.name === 'In coda')!.id;
  applyOp(b, { kind: 'addCard', columnId: col, title: 'Milestone: demo al cliente', id: 'demo1111' }); // no hours: the client's
  applyOp(b, { kind: 'card', cardId: 'demo1111', days: 1, dependsOn: ['home1111'] });
  applyOp(b, { kind: 'addCard', columnId: col, title: 'Traguardo. consegna', id: 'cons1111' });
  applyOp(b, { kind: 'card', cardId: 'cons1111', hours: 1, days: 0, labelIds: ['phasesv1'] }); // no days: an open question
  applyOp(b, { kind: 'addCard', columnId: col, title: 'Milestones review', id: 'msrv1111' }); // a word, not the prefix
  const p = plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'it' });
  assert.ok(p.yours.some((a) => a.title === 'Demo al cliente'), p.yours.map((a) => a.title).join());
  assert.ok(p.phases[1].activities.some((a) => a.title === 'Consegna'));
  assert.ok(p.questions.some((q) => q.title === 'Consegna'));
  assert.ok(p.milestones.some((m) => m.title === 'Demo al cliente') && p.milestones.some((m) => m.title === 'Consegna'));
  assert.ok(p.questions.some((q) => q.title === 'Milestones review'), 'a title that only starts with the word keeps it');
  assert.ok(!/milestone:|traguardo\./i.test(JSON.stringify(p)), JSON.stringify(p));
});

test('review 7: many late cards never push the work in progress out of the next steps', () => {
  const b = site();
  const queue = b.columns.find((c) => c.name === 'In coda')!.id, doing = b.columns.find((c) => c.name === 'In corso')!.id;
  for (let i = 0; i < 10; i++) {
    applyOp(b, { kind: 'addCard', columnId: queue, title: `Late ${i}`, id: `late${String(i).padStart(4, '0')}` });
    applyOp(b, { kind: 'card', cardId: `late${String(i).padStart(4, '0')}`, hours: 2, days: 1 });
  }
  applyOp(b, { kind: 'addCard', columnId: doing, title: 'Under way', id: 'doin1111' });
  const p = plan({ name: 'S' }, b, { today: '2027-02-01', lang: 'en' });
  assert.ok(p.next.some((s) => s.title === 'Under way' && s.now), `in progress missing: ${p.next.map((s) => s.title).join(', ')}`);
  assert.ok(p.next.some((s) => s.late), 'late work still listed');
  assert.ok(p.next.length <= 8);
});

// ---------- The idea behind the work, and the team's own unbilled work ----------

test('the ideas: every card with one, in any column, grouped and ordered like the phases; none, no section', async () => {
  const b = site();
  assert.ok(!('ideas' in plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'en' })), 'no card has an idea: no section');
  const col = (name: string) => b.columns.find((c) => c.name === name)!.id;
  applyOp(b, { kind: 'addCard', columnId: col('In coda'), title: 'Milestone: go live', id: 'live1111' });
  applyOp(b, { kind: 'card', cardId: 'live1111', days: 1, dependsOn: ['home1111'], idea: 'A date the client can plan around.' }); // 18 Jan, no phase
  applyOp(b, { kind: 'card', cardId: 'home1111', idea: 'The first page decides \u2014 whether they call.' });
  applyOp(b, { kind: 'card', cardId: 'copy1111', idea: 'Real photos build trust.' }); // the client's
  applyOp(b, { kind: 'card', cardId: 'cont1111', idea: 'x'.repeat(1200) });
  applyOp(b, { kind: 'card', cardId: 'reqs1111', columnId: col('In produzione'), idea: 'Ask before building.' }); // done
  // The cards with an idea in board order: Home, Testi e foto, Contatti, Go live (In coda), Requisiti (In produzione).
  // Their groups by first day: Analisi 11 Jan, no phase 11 Jan (after Analisi, the labels' order), Sviluppo 13 Jan;
  // inside each, by first day, the undated (Contatti) last.
  const p = plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'en' });
  assert.deepEqual(p.ideas, [
    { name: 'Analisi', color: '#0ea5e9', items: [{ title: 'Requisiti', idea: 'Ask before building.' }] },
    { name: 'Other activities', items: [{ title: 'Testi e foto', idea: 'Real photos build trust.' }, { title: 'Go live', idea: 'A date the client can plan around.' }] },
    { name: 'Sviluppo', color: '#22c55e', items: [{ title: 'Home page', idea: 'The first page decides, whether they call.' }, { title: 'Contatti', idea: 'x'.repeat(1000) }] },
  ]);
  assert.equal(plan({ name: 'S' }, b, { today: '2026-12-17', lang: 'it' }).ideas?.[1].name, 'Altre attività');
  const back = await linked(p);
  assert.deepEqual(back.ideas, p.ideas, 'through the link');
  const forged = checkPlan({ v: 1, start: '2027-01-11', ideas: [{ name: 1, color: 'red;background:url(x)', items: [{ title: 'T', idea: 'y'.repeat(1500) }, 'junk'] }, 'no'] });
  assert.deepEqual(forged.ideas, [{ name: '', items: [{ title: 'T', idea: 'y'.repeat(1000) }, { title: '', idea: '' }] }, { name: '', items: [] }]);
  assert.ok(!('ideas' in checkPlan({ v: 1, start: '2027-01-11' })), 'an older link: none');
  const { PLAN_TEXT } = await import('./plan.ts');
  assert.deepEqual([PLAN_TEXT.en.ideas, PLAN_TEXT.en.ideasNote], ['The idea behind the work', 'Why each activity is there: the reasoning that backs it.']);
  assert.deepEqual([PLAN_TEXT.it.ideas, PLAN_TEXT.it.ideasNote], ['Le idee dietro il lavoro', 'Perché ogni attività c\'è: il ragionamento che la sostiene.']);
});

test('the team is who has billed hours: their cards without hours are the team\'s own, in the phases and never in the price', () => {
  const b = site(); // Home page: 12 h, Giuseppe; so the team is {Giuseppe}
  const queue = b.columns.find((c) => c.name === 'In coda')!.id;
  const add = (id: string, title: string, f: Omit<Extract<Parameters<typeof applyOp>[1], { kind: 'card' }>, 'kind' | 'cardId'>) => {
    applyOp(b, { kind: 'addCard', columnId: queue, title, id });
    applyOp(b, { kind: 'card', cardId: id, ...f });
  };
  add('serv1111', 'Setup server', { who: 'Giuseppe', days: 1, labelIds: ['phasesv1'], dependsOn: ['reqs1111'] }); // no hours, the team's: 13 Jan
  add('note1111', 'Note server', { who: 'Giuseppe', hours: 0 }); // 0 hours, the team's, no phase, no days
  add('logo1111', 'Logo', { who: 'Maria' }); // no hours, someone outside the team: the client's
  const ws = { name: 'Studio Rossi', rate: 55, payments: [30, 40, 30] };
  const p = plan(ws, b, { today: '2026-12-17', lang: 'en', prices: true });
  // Sviluppo: Home page and Setup server both start 13 Jan (Home first, board order), Contatti undated last.
  assert.deepEqual(p.phases.map((f) => [f.name, f.start, f.last, f.activities.map((a) => a.title)]), [
    ['Analisi', '2027-01-11', '2027-01-12', ['Requisiti']],
    ['Sviluppo', '2027-01-13', '2027-01-15', ['Home page', 'Setup server', 'Contatti']],
    ['Other activities', undefined, undefined, ['Note server']],
  ]);
  assert.equal(p.phases[1].activities[1].who, 'Giuseppe');
  assert.deepEqual(p.yours.map((a) => [a.title, a.who]), [['Testi e foto', undefined], ['Logo', 'Maria']], 'no who, or a who outside the team: the client\'s');
  assert.deepEqual(p.price && [p.price.hours, p.price.total, p.price.phases], [19, 1045, [{ name: 'Analisi', hours: 4, euro: 220 }, { name: 'Sviluppo', hours: 15, euro: 825 }]],
    'the price as before: billed cards only, no row for the team\'s unbilled group');
  applyOp(b, { kind: 'card', cardId: 'home1111', who: 'Hodaya' }); // Giuseppe no longer bills: his unbilled cards are the client's again
  const q = plan(ws, b, { today: '2026-12-17', lang: 'en' });
  // The client's now: Testi e foto, Note server and Logo with no phase (from 11 Jan), then Setup server in Sviluppo (13 Jan).
  assert.deepEqual(q.yours.map((a) => a.title), ['Testi e foto', 'Note server', 'Logo', 'Setup server']);
  assert.deepEqual(q.phases.map((f) => f.activities.map((a) => a.title)), [['Requisiti'], ['Home page', 'Contatti']]);
});
