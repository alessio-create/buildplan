// What the Gantt's colour says (src/plan.ts progressOf, the one DONE / NOW rule): a card is done, in progress or to do by
// its column and its dates; the Gantt share carries done per bar and a link from before opens with none; every bar has
// its hours worked out whatever its state (src/proposal.ts hoursByMonth), with no switch to turn them on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOp, newBoard, newWorkspace, type Board } from './model.ts';
import { labelSide, progressOf } from './plan.ts';
import { boardSchedule, holidaysOf, hoursByMonth, monthTotals } from './proposal.ts';
import { buildShare, checkGantt, decodeShare, encodeShare, linkData, type GanttShare } from './share.ts';

/** A board from Mon 11 Jan 2027, each card after the one before: [title, column, days, hours]. */
function seeded(cards: [title: string, column: string, days: number, hours?: number][]) {
  const ws = newWorkspace('Studio Rossi');
  const b: Board = newBoard('Sito Rossi');
  ws.boards.push(b);
  applyOp(b, { kind: 'start', start: '2027-01-11' });
  let before: string | undefined;
  for (const [title, column, days, hours] of cards) {
    applyOp(b, { kind: 'addCard', columnId: b.columns.find((c) => c.name === column)!.id, title });
    const id = b.cards.at(-1)!.id;
    applyOp(b, { kind: 'card', cardId: id, days, hours, ...(before && { dependsOn: [before] }) });
    before = id;
  }
  return { ws, b };
}
const BOARD: Parameters<typeof seeded>[0] = [
  ['Past, released', 'In produzione', 2, 6],     // 11 to 12 Jan
  ['Past, in staging', 'Staging', 1, 4],         // 13 Jan
  ['Past, not moved', 'In coda', 1, 4],          // 14 Jan: late, not done
  ['Around today', 'In coda', 3, 12],            // 15 to 19 Jan
  ['Under way, dated later', 'In corso', 2, 8],  // 20 to 21 Jan
  ['Later', 'Ricevuto', 2],                      // 22 to 25 Jan, no hours
  ['Later, to release', 'Da rilasciare', 1, 2],  // 26 Jan: done before its dates
];
const TODAY = '2027-01-18';

test('done, in progress, to do: by the column (the plan\'s DONE and NOW) and by today within its dates', () => {
  const { b } = seeded(BOARD);
  const rows = boardSchedule(b, '2027-01-11', 8), progress = progressOf(b);
  assert.deepEqual(rows.map((r) => [r.card.title, r.start, r.last, progress(r.card, r, TODAY)]), [
    ['Past, released', '2027-01-11', '2027-01-12', 'done'],
    ['Past, in staging', '2027-01-13', '2027-01-13', 'done'],
    ['Past, not moved', '2027-01-14', '2027-01-14', 'todo'],
    ['Around today', '2027-01-15', '2027-01-19', 'doing'],
    ['Under way, dated later', '2027-01-20', '2027-01-21', 'doing'],
    ['Later', '2027-01-22', '2027-01-25', 'todo'],
    ['Later, to release', '2027-01-26', '2027-01-26', 'done'],
  ]);
  // the first and the last day of its dates are within them; the day after is not
  const around = rows[3];
  assert.deepEqual(['2027-01-14', '2027-01-15', '2027-01-19', '2027-01-20'].map((d) => progress(around.card, around, d)), ['todo', 'doing', 'doing', 'todo']);
  // the English names, any case, spaces around; a column the rule does not know is to do
  for (const [name, state] of [['Done', 'done'], [' RELEASED ', 'done'], ['In progress', 'doing'], ['Doing', 'doing'], ['Backlog', 'todo']] as const) {
    applyOp(b, { kind: 'column', columnId: b.columns.find((c) => c.id === rows[5].card.columnId)!.id, name });
    assert.equal(progressOf(b)(rows[5].card, rows[5], TODAY), state, name);
  }
});

test('the Gantt share says done per bar, never in progress, hours or the column; a link from before has no done and still opens', async () => {
  const { ws, b } = seeded(BOARD);
  const g = buildShare('gantt', ws, b, { today: TODAY, start: '2027-01-11', lang: 'en', withBoard: true }) as GanttShare;
  assert.deepEqual(g.phases.flatMap((p) => p.bars.map((x) => [x.title, x.done])), [
    ['Past, released', true], ['Past, in staging', true], ['Past, not moved', false], ['Around today', false],
    ['Under way, dated later', false], ['Later', false], ['Later, to release', true],
  ]);
  const json = JSON.stringify(g);
  assert.ok(!/"(hours|state|column)":|In produzione|Staging|In corso/.test(json), 'no hours, no column names');
  const back = await decodeShare(`#share=${await encodeShare(g)}`) as GanttShare;
  assert.deepEqual(back, linkData(g), 'through its link: the same, done with it');
  // a link made before: its bars have no done; they keep none (drawn filled, as they were), and nothing is refused
  const old = linkData(g) as unknown as { phases: { bars: { done?: boolean }[] }[] };
  for (const p of old.phases) for (const x of p.bars) delete x.done;
  const opened = await decodeShare(`#share=${await encodeShare(old as unknown as GanttShare)}`) as GanttShare;
  assert.ok(opened.phases.flatMap((p) => p.bars).every((x) => !('done' in x)), 'no done made up');
  assert.deepEqual(opened.phases.flatMap((p) => p.bars.map((x) => [x.title, x.start, x.last])), g.phases.flatMap((p) => p.bars.map((x) => [x.title, x.start, x.last])));
  // only true or false is taken
  const odd = checkGantt({ ...g, phases: [{ name: 'P', bars: [{ title: 'A', start: '2027-01-11', last: '2027-01-11', days: 1, done: 'yes' }] }] });
  assert.ok(!('done' in odd.phases[0].bars[0]));
});

test('hours on every bar, whatever its state: set, ≈ for a card begun with none, none only for one not begun; the totals a month', () => {
  const { b } = seeded([...BOARD.slice(0, 5), ['Begun, no hours', 'In corso', 1], ['Later', 'Ricevuto', 2]]);
  const rows = boardSchedule(b, '2027-01-11', 8), hol = holidaysOf(b, '2027-01-11'), progress = progressOf(b);
  const bars = rows.map((r) => ({ title: r.card.title, state: progress(r.card, r, '2027-01-22'), h: hoursByMonth(r.card, r, 8, hol, '2027-01-22') }));
  assert.deepEqual(bars.map((x) => [x.title, x.state, x.h.kind, x.h.total]), [
    ['Past, released', 'done', 'set', 6],
    ['Past, in staging', 'done', 'set', 4],
    ['Past, not moved', 'todo', 'set', 4],
    ['Around today', 'todo', 'set', 12],
    ['Under way, dated later', 'doing', 'set', 8],
    ['Begun, no hours', 'doing', 'approx', 8],
    ['Later', 'todo', 'none', 0],
  ]);
  assert.deepEqual(monthTotals(bars.map((x) => x.h)), [{ month: '2027-01', hours: 42, approx: true }]);
});

test('PR #35 review, finding 2: a card in Serve feedback (Needs feedback, Feedback, Review) is in progress, not back to to do', () => {
  const { b } = seeded(BOARD);
  const rows = boardSchedule(b, '2027-01-11', 8), later = rows[5]; // 22 to 25 Jan: today is not within its dates
  const col = b.columns.find((c) => c.id === later.card.columnId)!.id;
  for (const name of ['Serve feedback', 'Needs feedback', ' FEEDBACK ', 'Review']) {
    applyOp(b, { kind: 'column', columnId: col, name });
    assert.equal(progressOf(b)(later.card, later, TODAY), 'doing', name);
  }
});

test('"no hours" stays on the chart: after a bar, before one that ends near the end, inside a long one', () => {
  assert.equal(labelSide(10, 20, 0, 100), 'after');
  assert.equal(labelSide(10, 80, 0, 100), 'after');
  assert.equal(labelSide(85, 97, 0, 100), 'before'); // the last bar, a few days of air after it
  assert.equal(labelSide(5, 97, 0, 100), 'inside');
  // whichever side, a fifth of the chart is there for the words
  for (let a = 0; a < 100; a++) for (let z = a + 1; z <= 100; z++) {
    const s = labelSide(a, z, 0, 100);
    assert.ok((s === 'after' ? 100 - z : s === 'before' ? a : z - a) >= 20, `${a}-${z} ${s}`);
  }
});
