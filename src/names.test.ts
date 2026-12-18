// How a card should be named (src/names.ts): the notes the agent tools answer with, on titles from real boards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameNotes, NAMING } from './names.ts';

const board = { name: 'Datyca · Corso TAIG e Datyca OS', labels: [{ name: 'Datyca OS', group: 'phase' }, { name: 'Campagne Meta', group: 'phase' }, { name: 'Alta', group: 'priority' }] };
const notes = (t: string) => nameNotes(t, board);

test('a good name has no notes', () => {
  for (const t of ['Landing del corso TAIG', 'Guida: contatti più qualificati', 'Pilastro SEO «Legge 132/2025»', 'Approvazione LUMSA di nome e logo', 'Set up the Stripe webhook', 'Marketing plan'])
    assert.deepEqual(notes(t), [], t);
});

test('a month, a quarter, a sprint or a date in the name', () => {
  assert.match(notes('Gennaio · Report del corso').join(), /date or period/);
  assert.match(notes('March review of the funnel').join(), /date or period/);
  assert.match(notes('Q1 · plan').join(), /date or period/);
  assert.match(notes('Sprint 4: checkout').join(), /date or period/);
  assert.match(notes('Budget del 21/12: freddo e retargeting').join(), /date or period/);
  assert.match(notes('Release 2026-12-21').join(), /date or period/);
});

test('the phase, the board or the client in front, a status word, an em dash, a long name', () => {
  assert.match(notes('Datyca OS · filtri per data e fonte').join(), /«Datyca OS»/);
  assert.match(notes('campagne meta: controllo').join(), /«Campagne Meta»/);
  assert.match(notes('Datyca · Corso TAIG e Datyca OS: report').join(), /board/);
  assert.deepEqual(notes('Alta · something'), []); // a priority label is not a prefix the board carries as a phase
  assert.match(notes('Landing fatto').join(), /status/);
  assert.match(notes('Landing \u2014 modulo').join(), /em dash/);
  assert.match(notes('x'.repeat(71)).join(), /70/);
});

test('the rule says what the checks check', () => {
  for (const w of ['result', 'date', 'phase', 'status', 'em dash', '70']) assert.match(NAMING, new RegExp(w));
});
