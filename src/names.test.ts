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

test('a card written for someone who missed the briefing has no notes; a missing part is named', async () => {
  const { WRITING, writeNotes } = await import('./names.ts');
  assert.match(WRITING, /missed the briefing/);
  const good = "Oggi la scheda contatto non salva le note e nessuno se ne accorge. Con questa correzione ogni salvataggio va a buon fine o dice perché no.\nFatto quando: una nota scritta nella scheda è ancora lì dopo aver ricaricato la pagina.\n\nNote di lavoro: PR #31, colonna notes mancante.";
  assert.deepEqual(writeNotes(good), []);
  assert.deepEqual(writeNotes('First paragraph.\n**Done when:** the page loads in 2 s.'), []);
  assert.match(writeNotes('').join(), /no description/);
  assert.match(writeNotes('Rileggere lo stato dei due annunci video.').join(), /Done when/);
  assert.match(writeNotes(`${'x'.repeat(460)}\nFatto quando: ok.`).join(), /first paragraph/);
  assert.match(writeNotes('A \u2014 B.\nDone when: done.').join(), /em dash/);
});

test('the agent tools say the writing rule and answer with its notes', async () => {
  const { WRITING } = await import('./names.ts');
  const src = (await import('node:fs')).readFileSync(new URL('../server/tools.ts', import.meta.url), 'utf8');
  assert.equal(src.split('${WRITING}').length - 1, 3, 'create_card, update_card and create_cards say it');
  assert.ok(WRITING.length < 1400, 'short enough for a tool description');
});
