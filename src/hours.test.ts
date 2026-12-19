// The Gantt's hours a month (phase 20, src/proposal.ts hoursByMonth, monthTotals): a card's hours spread over its working
// days and summed per calendar month, holidays skipped, ≈ days × hours a day for a begun card with no hours, none for one
// not begun; the totals per month; an old file loads and is never written to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOp, checkWorkspace, newBoard, newWorkspace, type Board } from './model.ts';
import { boardSchedule, holidaysOf, hoursByMonth, monthTotals } from './proposal.ts';

const card = (b: Board, title: string, hours?: number, days?: number) => {
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title });
  const c = b.cards.at(-1)!;
  applyOp(b, { kind: 'card', cardId: c.id, hours, days });
  return c.id;
};
const bars = (b: Board, start: string, today: string, perDay = 8) => {
  const hol = holidaysOf(b, start);
  return new Map(boardSchedule(b, start, perDay).map((r) => [r.card.title, hoursByMonth(r.card, r, perDay, hol, today)]));
};
const months = (h: { months: { month: string; days: number; hours: number }[] }) => h.months.map((m) => [m.month, m.days, m.hours]);

test('a card across two months: its hours split by its working days in each', () => {
  const b = newBoard('T');
  card(b, 'Across', 40, 10); // Mon 25 Jan 2027: 5 working days in January, 5 in February
  const h = bars(b, '2027-01-25', '2027-01-01').get('Across')!;
  assert.equal(h.kind, 'set');
  assert.deepEqual(months(h), [['2027-01', 5, 20], ['2027-02', 5, 20]]);
  assert.deepEqual([h.months[0].first, h.months[0].last, h.months[1].first, h.months[1].last], ['2027-01-25', '2027-01-29', '2027-02-01', '2027-02-05']);
  // 14 h from its hours alone (2 days at 8 h, from the start too): both days in January
  card(b, 'Hours only', 14);
  assert.deepEqual(months(bars(b, '2027-01-25', '2027-01-01').get('Hours only')!), [['2027-01', 2, 14]]);
});

test('holidays are skipped: no hours on them', () => {
  const b = newBoard('T');
  b.holidays = ['2026-12-30'];
  card(b, 'Over new year', 30, 6); // Mon 28 Dec 2026: 28, 29, 31 (30 the board's), 1 Jan and 6 Jan Italy's: 4, 5, 7 Jan
  const h = bars(b, '2026-12-28', '2026-12-01').get('Over new year')!;
  assert.deepEqual(months(h), [['2026-12', 3, 15], ['2027-01', 3, 15]]);
  assert.equal(h.months[1].last, '2027-01-07');
});

test('a begun card with no hours gets ≈ days × hours a day; a card not begun gets none', () => {
  const b = newBoard('T');
  card(b, 'Past', undefined, 3);
  const id = card(b, 'Later', undefined, 2);
  applyOp(b, { kind: 'card', cardId: id, dependsOn: [b.cards[0].id] });
  const all = bars(b, '2027-03-01', '2027-03-02', 7); // Past Mon 1 to Wed 3 March (begun), Later from Thu 4 (not yet)
  assert.deepEqual({ ...all.get('Past')!, months: months(all.get('Past')!) }, { kind: 'approx', total: 21, months: [['2027-03', 3, 21]] });
  assert.deepEqual(all.get('Later'), { kind: 'none', total: 0, months: [] });
  // the day it starts counts as begun; nothing is written to the card
  assert.equal(bars(b, '2027-03-01', '2027-03-04').get('Later')!.kind, 'approx');
  assert.equal(b.cards.find((c) => c.title === 'Past')!.hours, undefined);
  // a card with hours keeps them, past or future
  card(b, 'Billed', 12, 1);
  assert.equal(bars(b, '2027-03-01', '2027-01-01').get('Billed')!.kind, 'set');
});

test('the totals per month: every bar summed, ≈ when an approximation is in it', () => {
  const b = newBoard('T');
  card(b, 'A', 40, 10);   // 25 Jan: 20 h January, 20 h February
  card(b, 'B', undefined, 2); // 25-26 Jan, begun: ≈ 16 h January
  card(b, 'C', 6, 1);     // 25 Jan: 6 h
  const all = [...bars(b, '2027-01-25', '2027-01-26').values()];
  assert.deepEqual(monthTotals(all), [{ month: '2027-01', hours: 42, approx: true }, { month: '2027-02', hours: 20, approx: false }]);
  assert.deepEqual(monthTotals([]), []);
});

test('an old file loads unchanged: no new field, the hours worked out at 8 h a day, the file never written', () => {
  const b = newBoard('Old');
  card(b, 'Old card', undefined, 2);
  const ws = { ...newWorkspace('Old'), boards: [b] } as Record<string, unknown>;
  delete ws.hoursADay; // files from before 0.1.1
  const text = JSON.stringify(ws);
  const loaded = checkWorkspace(JSON.parse(text));
  const lb = loaded.boards[0];
  const h = bars(lb, '2027-01-04', '2027-01-05').get('Old card')!;
  assert.equal(h.total, 16);
  assert.equal(JSON.stringify(loaded), text);
});
