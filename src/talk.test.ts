// Client comments (phase 19, src/talk.ts, src/supabase.ts, server/comments.ts): a comment sealed and opened with the
// link's key and nothing else; item refs that say nothing of the card and survive every sanitizer; the import onto the
// card once, whatever is read again; only an explicit Reply to client goes out; a client's comment stays as written;
// files from before load. No call to Supabase: pull is given its reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-talk-'));
const store = await import('../server/store.ts');
const { itemRef, pull, withTalk } = await import('../server/comments.ts');
const { open } = await import('./supabase.ts');
const { checkSaid, checkReplies } = await import('./talk.ts');
const { newKey, newShareId, sealJson, diffShare } = await import('./online.ts');
const { applyLogged, applyOp, checkWorkspace } = await import('./model.ts');
const { buildViews, checkShare, linkData } = await import('./share.ts');
import type { Row } from './talk.ts';

const key = newKey(), share = newShareId();
let n = 0;
const row = async (kind: Row['kind'], item: string, said: unknown, k = key): Promise<Row> =>
  ({ n: ++n, id: crypto.randomUUID(), item, kind, sealed: await sealJson(said, k), at: new Date(Date.UTC(2026, 11, 21, 10, n)).toISOString().replace('Z', '+00:00') });

const ws = store.createWorkspace('Talk client');
const board = store.createBoard(ws.id, 'Talk board');
store.changeBoard(ws.id, board.id, { kind: 'start', start: '2027-01-11' });
store.changeBoard(ws.id, board.id, { kind: 'addCard', columnId: board.columns[1].id, title: 'Login page', id: 'cardlogin1' });
store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'cardlogin1', hours: 8, days: 2 });
const entry = { id: share, key, ws: ws.id, board: board.id };
const card = () => store.readWorkspace(ws.id)!.boards.find((b) => b.id === board.id)!.cards.find((c) => c.id === 'cardlogin1')!;

test('a comment is sealed with the link\'s key: opened with it, checked; another key opens nothing', async () => {
  const r = await row('comment', itemRef(key, 'cardlogin1'), { name: '  Mario\u202e Rossi ', text: 'Can the login\nwait a week?' });
  assert.ok(!JSON.stringify(r.sealed).includes('Mario') && !JSON.stringify(r.sealed).includes('login'), 'only ciphertext');
  assert.deepEqual(await open(r, key), { name: 'Mario Rossi', text: 'Can the login\nwait a week?' });
  assert.equal(await open(r, newKey()), null, 'a key that does not open it: dropped');
  assert.equal(await open({ ...r, sealed: { iv: 'x', data: 'y' } }, key), null, 'garbage: dropped');
  assert.equal(checkSaid({ name: '', text: 'x' }), null, 'no name, no comment');
  assert.equal(checkSaid({ name: 'A', text: 'x'.repeat(5000) })!.text.length, 1000, 'cut at 1,000');
  assert.deepEqual(await open(await row('opened', '', {}), key), { name: '', text: '' });
});

test('item refs: sha256 of key and card, 22 characters, another per share; never the card id; through linkData and every sanitizer', () => {
  const ref = itemRef(key, 'cardlogin1');
  assert.match(ref, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(ref, itemRef(key, 'cardlogin1'), 'stable');
  assert.notEqual(ref, itemRef(newKey(), 'cardlogin1'), 'another share, another ref');
  const w = store.readWorkspace(ws.id)!, b = w.boards.find((x) => x.id === board.id)!;
  const o = { today: '2027-01-04', start: '2027-01-11', lang: 'en' as const, withBoard: true, dashboard: b.views.find((v) => v.type === 'dashboard') };
  const s = linkData(withTalk(buildViews(['plan', 'board', 'gantt'], w, b, o), key, b));
  const text = JSON.stringify(s);
  assert.ok(!text.includes('cardlogin1'), 'no card id goes');
  assert.equal(text.split(ref).length - 1, 3, 'the card\'s ref in the plan, the board and the timeline');
  const back = checkShare(JSON.parse(text));
  assert.equal(JSON.stringify(back).split(ref).length - 1, 3, 'kept by the sanitizers');
  const forged = JSON.parse(text.replaceAll(ref, 'not a ref <script>'));
  assert.ok(!JSON.stringify(checkShare(forged)).includes('script'), 'a forged ref is dropped');
  assert.ok(!JSON.stringify(linkData(buildViews(['board'], w, b, o))).includes('"ref"'), 'a snapshot link has no refs');
});

test('import: each comment onto its card once, as the client\'s; read again, or with the cursor lost, never twice; openings move only "opened"', async () => {
  const ref = itemRef(key, 'cardlogin1');
  const rows = [await row('opened', '', { name: 'Mario' }), await row('comment', ref, { name: 'Mario', text: 'Looks good' }), await row('comment', 'x'.repeat(22), { name: 'M', text: 'on no card' }),
    await row('comment', ref, { name: 'Eve', text: 'forged' }, newKey())];
  const from = async (_id: string, after = 0) => rows.filter((r) => r.n > after);
  const next = await pull([entry], from);
  assert.equal(next[share].after, rows.at(-1)!.n, 'the cursor past everything read');
  assert.equal(next[share].opened, new Date(rows[0].at).toISOString());
  const got = card().comments;
  assert.equal(got.length, 1, 'one: not the one on no card, not the forged one');
  assert.deepEqual({ author: got[0].author, text: got[0].text, client: got[0].client }, { author: 'Mario', text: 'Looks good', client: rows[1].id });
  await pull([{ ...entry, talk: next[share] }], from);
  await pull([entry], from); // the cursor lost: every row read again
  assert.equal(card().comments.length, 1, 'never twice');
  assert.deepEqual(await pull([entry], async () => { throw new Error('offline'); }), {}, 'offline: nothing moves');
});

test('a client\'s comment cannot be edited, by the app as anyone; it can be deleted; only a person replies to the client', () => {
  const b = structuredClone(store.readWorkspace(ws.id)!.boards.find((x) => x.id === board.id)!);
  const m = b.cards.find((c) => c.id === 'cardlogin1')!.comments.find((x) => x.client)!;
  assert.throws(() => applyOp(b, { kind: 'comment', cardId: 'cardlogin1', commentId: m.id, author: m.author, text: 'changed' }), /client wrote this comment/);
  assert.throws(() => applyLogged(b, { kind: 'addComment', cardId: 'cardlogin1', author: 'Claude', text: 'hi', toClient: true }, 'Claude', 'claude'), /Only a person replies/);
  applyOp(b, { kind: 'addComment', cardId: 'cardlogin1', author: 'Alessio', text: 'Internal' });
  applyOp(b, { kind: 'addComment', cardId: 'cardlogin1', author: 'Alessio', text: 'Thanks!', toClient: true });
  const s = withTalk(buildViews(['plan'], { ...store.readWorkspace(ws.id)!, boards: [b] }, b, { today: '2027-01-04', start: '2027-01-11', lang: 'en', withBoard: true }), key, b);
  assert.deepEqual(s.replies?.map((r) => r.text), ['Thanks!'], 'only the explicit reply goes: not the client\'s own, not the internal one');
  applyOp(b, { kind: 'deleteComment', cardId: 'cardlogin1', commentId: m.id });
  assert.ok(!b.cards[0].comments.some((x) => x.client), 'deleted, as anything Alessio does not want on the card');
});

test('old files load: a comment without the new marks, a share without refs or replies; refs and replies are no "What changed"', () => {
  const w = checkWorkspace(JSON.parse(JSON.stringify(store.readWorkspace(ws.id)!).replace(/,"client":"[^"]+"|,"toClient":true/g, '')));
  assert.ok(w.boards[0].cards.every((c) => c.comments.every((m) => !m.client && !m.toClient)));
  assert.throws(() => checkWorkspace(JSON.parse(JSON.stringify(store.readWorkspace(ws.id)!).replace('"client":"', '"client":1,"x":"'))), 'a client mark is text');
  const b = store.readWorkspace(ws.id)!.boards[0];
  const o = { today: '2027-01-04', start: '2027-01-11', lang: 'en' as const, withBoard: true };
  const plain = linkData(buildViews(['board'], store.readWorkspace(ws.id)!, b, o));
  assert.deepEqual(checkShare(JSON.parse(JSON.stringify(plain))), plain, 'a share from before reads the same');
  assert.deepEqual(checkReplies([{ ref: 'short', text: 'x', at: '2026-12-21', by: 'A' }, { ref: 'x'.repeat(22), text: '', at: '2026-12-21', by: 'A' }]), [], 'a bad reply is dropped');
  const talked = linkData(withTalk(buildViews(['board'], store.readWorkspace(ws.id)!, b, o), key, b));
  assert.deepEqual(diffShare(plain, { ...talked, replies: [{ ref: itemRef(key, 'cardlogin1'), text: 'Hi', at: '2026-12-21T10:00:00Z', by: 'A' }] }), []);
});
