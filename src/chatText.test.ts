import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocksOf, eventReader, spansOf, tookText } from './chatText.ts';

test('an answer reads as paragraphs, labels and lists', () => {
  const text = 'The weak point is **Thank-you page**.\nIt asks for nothing.\n\nWhat to change:\n- **Thank-you page**: add the call link\n- **Email 2**: one ask\n\n1. Write it\n2. Test it\nThat is all.';
  assert.deepEqual(blocksOf(text), [
    { kind: 'p', lines: ['The weak point is **Thank-you page**.', 'It asks for nothing.'] },
    { kind: 'label', lines: ['What to change'] },
    { kind: 'ul', lines: ['**Thank-you page**: add the call link', '**Email 2**: one ask'] },
    { kind: 'ol', lines: ['Write it', 'Test it'] },
    { kind: 'p', lines: ['That is all.'] },
  ]);
});

test('a long line ending in a colon stays a sentence, and stray markup shows as typed', () => {
  const long = 'This sentence is far too long to be a label for the list that follows it below:';
  assert.equal(blocksOf(long)[0].kind, 'p');
  assert.deepEqual(blocksOf('# Not a heading'), [{ kind: 'p', lines: ['# Not a heading'] }]);
  assert.deepEqual(spansOf('Open **Email 2** and **Ad**.'), ['Open ', 'Email 2', ' and ', 'Ad', '.']);
  assert.deepEqual(spansOf('a * b'), ['a * b']);
  // Mid-stream, a bold that has not closed yet reads as plain words.
  assert.deepEqual(spansOf('- **Email 2**: one ask, **Intake form*'), ['- ', 'Email 2', ': one ask, Intake form']);
  assert.deepEqual(spansOf('**Intake fo'), ['Intake fo']);
});

test('time worked reads short', () => {
  assert.equal(tookText(300), '1 s');
  assert.equal(tookText(12_400), '12 s');
  assert.equal(tookText(60_000), '1 min');
  assert.equal(tookText(72_000), '1 min 12 s');
});

test('Claude Code events: the last line is read without a line break, and a chunk may cut a line anywhere', () => {
  const delta = (t: string) => JSON.stringify({ type: 'stream_event', event: { delta: { type: 'text_delta', text: t } } });
  const done = JSON.stringify({ type: 'result', result: 'Hello there' });
  const said: string[] = [];
  const r = eventReader((t) => said.push(t));
  const whole = `${delta('Hello')}\n${delta(' there')}\n${done}`; // no line break after the answer
  r.push(whole.slice(0, 17)); r.push(whole.slice(17, 90)); r.push(whole.slice(90));
  assert.deepEqual(said, ['Hello', ' there']);
  assert.deepEqual(r.end(), { result: 'Hello there', failure: null });
  // a last text delta with no line break is not lost either; a line that is not JSON is skipped; an error is said
  const tail: string[] = [], e = eventReader((t) => tail.push(t));
  e.push(`${JSON.stringify({ type: 'result', is_error: true, result: 'No credit' })}\nnot json\n${delta('tail')}`);
  assert.deepEqual(e.end(), { result: null, failure: 'No credit' });
  assert.deepEqual(tail, ['tail']);
  assert.deepEqual(eventReader(() => {}).end(), { result: null, failure: null });
});

