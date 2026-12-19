// Share as a proposal (src/proposal.ts): the same money, payments and dates as progetto-su-misura's gantt.mjs for the
// same input (its own self-test's numbers), unbilled cards out of the price, nothing internal in the data, the link
// round-trips and a forged one is cleaned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOp, newBoard, newWorkspace, type Board } from './model.ts';
import {
  MOMENTS, article, clientsOf, italianHolidays, checkProposal, longDate, euro, nextMonday, noDash, proposal, schedule, short, split,
} from './proposal.ts';
import { decodeShare, encodeShare, shareSlug } from './share.ts';

// gantt.mjs --test: T01 4 h 2 d, T02 6,5 h 3 d after T01, T03 5 h 1 d after T02, T04 the client's, 2 d after T01 and T03.
const gantt = [
  { id: 'T01', days: 2, deps: [] }, { id: 'T02', days: 3, deps: ['T01'] },
  { id: 'T03', days: 1, deps: ['T02'] }, { id: 'T04', days: 2, deps: ['T01', 'T03'] },
];

test('schedule: working days, weekends skipped, after its dependencies (gantt.mjs dates)', () => {
  // 2027-01-07 is a Thursday: T01 Thu-Fri, T02 Mon-Wed, T03 Thu, T04 Fri+Mon
  assert.deepEqual(schedule(gantt, '2027-01-07').map((t) => [t.id, t.start, t.last]), [
    ['T01', '2027-01-07', '2027-01-08'], ['T02', '2027-01-11', '2027-01-13'],
    ['T03', '2027-01-14', '2027-01-14'], ['T04', '2027-01-15', '2027-01-18'],
  ]);
  // a holiday on Monday 11 pushes T02 by one day
  assert.equal(schedule(gantt, '2027-01-07', ['2027-01-11'])[1].last, '2027-01-14');
  // a start on a Saturday begins on Monday; half a day is a whole one
  assert.deepEqual(schedule([{ id: 'A', days: 0.5, deps: [] }], '2027-01-09').map((t) => [t.start, t.last]), [['2027-01-11', '2027-01-11']]);
  assert.throws(() => schedule([{ id: 'A', days: 1, deps: ['B'] }, { id: 'B', days: 1, deps: ['A'] }], '2027-01-07'), /cycle/);
  assert.throws(() => schedule([{ id: 'A', days: 1, deps: ['Z'] }], '2027-01-07'), /unknown/);
});

test('payments: 852,50 € at 30/40/30 = 255,75 + 341,00 + 255,75, the last one takes the rounding rest', () => {
  assert.deepEqual(split(852.5, [30, 40, 30]), [255.75, 341, 255.75]);
  assert.deepEqual(split(100, [33, 33, 34]), [33, 33, 34]);
  assert.deepEqual(split(0.1, [33, 33, 34]), [0.03, 0.03, 0.04]);
  const parts = split(1234.57, [30, 40, 30]);
  assert.equal(Math.round(parts.reduce((a, b) => a + b, 0) * 100), 123457);
  assert.equal(euro(852.5), '852,50 €');
  assert.equal(euro(2145), '2.145,00 €');
  assert.equal(nextMonday('2026-12-17'), '2026-12-21'); // a Thursday
  assert.equal(nextMonday('2026-12-21'), '2026-12-28'); // a Monday: the next one
  assert.equal(nextMonday('2026-12-20'), '2026-12-21'); // a Sunday
});

/** gantt.mjs's table as a board: T04 has no hours (the client's), with a comment, activity, a checklist and a file. */
function testBoard(): { ws: ReturnType<typeof newWorkspace>; b: Board } {
  const ws = newWorkspace('Studio Prova');
  const b = newBoard('App prenotazioni');
  ws.boards.push(b);
  const [ricevuto, , inCorso] = b.columns;
  const add = (col: string, title: string, hours: number | null, days: number, deps: string[] = []) => {
    applyOp(b, { kind: 'addCard', columnId: col, title });
    const c = b.cards[b.cards.length - 1];
    applyOp(b, { kind: 'card', cardId: c.id, hours, days, dependsOn: deps, description: `About ${title}.\n\nSecond paragraph, internal.` });
    return c.id;
  };
  const t1 = add(inCorso.id, 'Interviste', 4, 2);
  const t2 = add(ricevuto.id, 'PRD', 6.5, 3, [t1]);
  const t3 = add(ricevuto.id, 'Login', 5, 1, [t2]);
  const t4 = add(ricevuto.id, 'Prova del cliente', null, 2, [t1, t3]);
  applyOp(b, { kind: 'addComment', cardId: t1, author: 'Alessio', text: 'SECRET-COMMENT' });
  applyOp(b, { kind: 'addChecklist', cardId: t2, title: 'SECRET-LIST', id: 'list1' });
  applyOp(b, { kind: 'addItem', cardId: t2, checklistId: 'list1', text: 'SECRET-ITEM' });
  applyOp(b, { kind: 'card', cardId: t3, who: 'SECRET-WHO', labelIds: [b.labels.find((l) => l.name === 'Alta')!.id] });
  const c4 = b.cards.find((c) => c.id === t4)!;
  c4.activity = [{ id: 'act1', at: '2026-12-01T10:00:00Z', by: 'Claude', text: 'SECRET-ACTIVITY' }];
  c4.attachments = [{ id: 'file1', name: 'SECRET-FILE.pdf', type: 'application/pdf', size: 10, at: '2026-12-01', by: 'Alessio' }];
  return { ws, b };
}
const opts = { start: '2027-01-07', withBoard: true, today: '2026-12-17' };

test('whose card: a team member\'s card without hours is not the client\'s, in the proposal as in the plan; never priced', () => {
  const { ws, b } = testBoard();
  const id = (t: string) => b.cards.find((c) => c.title === t)!.id;
  applyOp(b, { kind: 'card', cardId: id('PRD'), who: 'Alessio' });              // Alessio has billed hours: he is the team
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Report' });
  applyOp(b, { kind: 'card', cardId: b.cards.at(-1)!.id, who: 'Alessio', days: 1, dependsOn: [id('Prova del cliente')] });
  applyOp(b, { kind: 'card', cardId: id('Prova del cliente'), who: 'Cliente' });
  const isClients = clientsOf(b);
  assert.deepEqual(b.cards.map((c) => [c.title, isClients(c)]),
    [['Interviste', false], ['PRD', false], ['Login', false], ['Prova del cliente', true], ['Report', false]]);
  const p = proposal(ws, b, opts);
  assert.deepEqual(p.yours.map((x) => x.title), ['Prova del cliente']);
  assert.deepEqual(p.timeline.map((t) => [t.title, t.yours]), [['Interviste', false], ['PRD', false], ['Login', false], ['Prova del cliente', true], ['Report', false]]);
  assert.equal(p.total, 852.5); // the team's unbilled card adds nothing to the price
  assert.ok(!p.phases.some((x) => x.title === 'Report'));
});

test('proposal: phases in the order the work happens, hours × rate, the unbilled card apart and out of the price', () => {
  const { ws, b } = testBoard();
  const p = proposal(ws, b, opts);
  // the timeline's order (Interviste first), not the board's (Interviste sits in In corso, after Ricevuto)
  assert.deepEqual(p.phases.map((x) => [x.title, x.hours, x.euro]), [['Interviste', 4, 220], ['PRD', 6.5, 357.5], ['Login', 5, 275]]);
  assert.deepEqual(p.yours.map((x) => x.title), ['Prova del cliente']);
  assert.equal(p.hours, 15.5);
  assert.equal(p.total, 852.5); // gantt.mjs: | **Totale** | ... | 15.5 | 852,50 € |
  assert.deepEqual(p.payments, [
    { share: 30, when: MOMENTS[0], euro: 255.75 }, { share: 40, when: MOMENTS[1], euro: 341 }, { share: 30, when: MOMENTS[2], euro: 255.75 },
  ]);
  assert.equal(p.phases[1].text, 'About PRD.'); // the first paragraph only
  // the timeline: gantt.mjs's dates, in time order, the client's card marked, the end its last working day
  assert.deepEqual(p.timeline.map((t) => [t.title, t.start, t.last, t.yours]), [
    ['Interviste', '2027-01-07', '2027-01-08', false], ['PRD', '2027-01-11', '2027-01-13', false],
    ['Login', '2027-01-14', '2027-01-14', false], ['Prova del cliente', '2027-01-15', '2027-01-18', true],
  ]);
  assert.equal(p.end, '2027-01-18');
  // a card at 0 hours is the client's too; a split that does not add up to 100 shows no payments; four shares pay "rata N"
  b.cards.find((c) => c.title === 'Login')!.hours = 0;
  assert.equal(proposal(ws, b, opts).total, 577.5);
  assert.deepEqual(proposal({ ...ws, payments: [50, 40] }, b, opts).payments, []);
  assert.deepEqual(proposal({ ...ws, payments: [25, 25, 25, 25] }, b, opts).payments.map((x) => x.when), ['rata 1', 'rata 2', 'rata 3', 'rata 4']);
});

test('proposal: nothing internal (comments, activity, checklists, who, attachments) in the data', () => {
  const { ws, b } = testBoard();
  const json = JSON.stringify(proposal(ws, b, opts));
  for (const s of ['SECRET-COMMENT', 'SECRET-LIST', 'SECRET-ITEM', 'SECRET-WHO', 'SECRET-ACTIVITY', 'SECRET-FILE', 'internal']) assert.ok(!json.includes(s), s);
  const p = proposal(ws, b, opts);
  assert.deepEqual(p.columns!.map((c) => c.name), ['Ricevuto', 'In corso']); // empty columns left out
  assert.deepEqual(p.columns![0].cards[1].labels.map((l) => l.name), ['Alta']);
  assert.equal(proposal(ws, b, { ...opts, withBoard: false }).columns, undefined);
});

test('proposal copy: no em dash, a short description, a file name', () => {
  assert.equal(noDash('Login \u2014 Google'), 'Login, Google');
  assert.equal(short('# Title\n- **one** [link](https://x.y) `two`'), 'Title one link two');
  const long = short('word '.repeat(100));
  assert.ok(long.length <= 201 && long.endsWith('…'), long);
  const { ws, b } = testBoard();
  b.name = 'App \u2014 Più bella!';
  assert.ok(!JSON.stringify(proposal(ws, b, opts)).includes('\u2014'));
  assert.equal(shareSlug(proposal(ws, b, opts)), 'proposta-app-piu-bella');
  // Italian dates: "il 21", "l'8", "Dall'11", "1° marzo"
  assert.equal(`${article('2027-01-08', 'il')}${longDate('2027-01-08')}`, "l'8 gennaio 2027");
  assert.equal(`${article('2027-01-11', 'Dal')}${longDate('2027-01-11')}`, "Dall'11 gennaio 2027");
  assert.equal(`${article('2027-03-01', 'il')}${longDate('2027-03-01')}`, 'il 1° marzo 2027');
  assert.equal(`${article('2026-12-21', 'Dal')}${longDate('2026-12-21')}`, 'Dal 21 dicembre 2026');
});

test('link: the proposal round-trips through #proposal=, covers left out; a forged link is cleaned', async () => {
  const { ws, b } = testBoard();
  const first = b.cards[0].id;
  const p = proposal(ws, b, { ...opts, covers: { [first]: 'data:image/png;base64,iVBORw0KGgo=' } });
  assert.ok(p.columns!.some((c) => c.cards.some((k) => k.cover)));
  const code = await encodeShare(p);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const back = await decodeShare(`#share=${code}`);
  const bare = structuredClone(p);
  for (const c of bare.columns!) for (const k of c.cards) delete k.cover;
  assert.deepEqual(back, bare);
  // forged: a colour that is CSS, a cover that is not an image, extra fields, a wrong kind
  const forged = checkProposal({
    ...bare, extra: 'x', rate: '55',
    columns: [{ name: 'X', color: 'red;background:url(//evil)', cards: [{ title: 'T', labels: [{ name: 'L', color: '#fff' }], cover: 'javascript:alert(1)' }] }],
  });
  assert.equal(forged.rate, 0);
  assert.equal(forged.columns![0].color, '#8f8f8f');
  assert.equal(forged.columns![0].cards[0].cover, undefined);
  assert.ok(!('extra' in forged));
  assert.throws(() => checkProposal({ v: 2 }), /Not a Buildplan proposal/);
  await assert.rejects(decodeShare('#proposal=not-a-proposal'));
});

test('timeline: a dependency on a card without days passes through to what that card waits for', () => {
  const ws = newWorkspace('Studio Prova');
  const b = newBoard('Catena');
  ws.boards.push(b);
  const col = b.columns[0].id;
  const add = (title: string, days: number | null, deps: string[] = []) => {
    applyOp(b, { kind: 'addCard', columnId: col, title });
    const c = b.cards[b.cards.length - 1];
    applyOp(b, { kind: 'card', cardId: c.id, hours: 1, days, dependsOn: deps });
    return c.id;
  };
  const a = add('A', 2);
  const mid = add('Senza giorni', 0, [a]); // days 0: no length, its hour aside
  add('C', 1, [mid]);
  const t = proposal(ws, b, { start: '2027-01-11', withBoard: false, today: '2026-12-17' }).timeline;
  assert.deepEqual(t.map((x) => [x.title, x.start, x.last]), [['A', '2027-01-11', '2027-01-12'], ['C', '2027-01-13', '2027-01-13']]);
});

test('link: one that inflates past the cap is refused before it is read', async () => {
  const big = { v: 1, client: 'x'.repeat(5000) };
  const code = toB64(await deflate(JSON.stringify(big)));
  await assert.rejects(decodeShare(`#proposal=${code}`, 1000), /too long/);
});
const deflate = async (t: string) => new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
const toB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

test('timeline: Italian national holidays are not working days (Pasquetta from Easter)', () => {
  const h = italianHolidays(2026, 2028);
  for (const d of ['2026-04-06', '2027-03-29', '2028-04-17', '2026-12-25', '2026-12-26', '2027-01-01', '2027-01-06']) assert.ok(h.includes(d), d);
  const ws = newWorkspace('Studio Prova');
  const b = newBoard('Natale');
  ws.boards.push(b);
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Lavoro' });
  applyOp(b, { kind: 'card', cardId: b.cards[0].id, hours: 1, days: 5 });
  // Mon 21/12 to Fri 25/12 would be 5 days; Christmas, Santo Stefano (a Saturday) and the weekend move the last day to Mon 28/12
  const p = proposal(ws, b, { start: '2026-12-21', withBoard: false, today: '2026-12-17' });
  assert.deepEqual([p.timeline[0].start, p.timeline[0].last, p.end], ['2026-12-21', '2026-12-28', '2026-12-28']);
});
