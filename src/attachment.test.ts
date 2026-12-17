// Files on cards (src/model.ts ops, server/store.ts, server/bridge.ts): the ops and their activity lines, the cover's rules,
// a card from before attachments; and the server's guard: no header 403, too big 413, a bad id refused, an image told by its
// bytes, an SVG or a page never shown inline, and a file gone from disk once nothing lists it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FILE_MAX, NotFound, applyLogged, applyOp, checkWorkspace, fileName, mimeOk, newBoard, newWorkspace, type Board, type Op } from './model.ts';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c50000000049454e44ae426082', 'hex');

const board = () => {
  const b = newBoard('Test');
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'A', id: 'carda' });
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'B', id: 'cardb' });
  return b;
};
const card = (b: Board, id = 'carda') => b.cards.find((k) => k.id === id)!;
const add = (b: Board, id: string, name: string, type = 'image/png', cardId = 'carda') =>
  applyLogged(b, { kind: 'addAttachment', cardId, id, name, type, size: 70, by: 'Alessio' }, 'Alessio');
const refused = (b: Board, op: Op, error: RegExp | typeof NotFound) => {
  const before = JSON.stringify(b);
  assert.throws(() => applyOp(b, op), error);
  assert.equal(JSON.stringify(b), before);
};
const lines = (b: Board, id = 'carda') => (card(b, id).activity ?? []).map((a) => a.text);

test('an attachment is added, renamed and removed, each said in the activity; the board keeps its shape', () => {
  const b = board();
  add(b, 'file0001', 'shot.png');
  add(b, 'file0002', 'report.pdf', 'application/pdf');
  assert.deepEqual(card(b).attachments!.map((a) => [a.id, a.name, a.type, a.size, a.by]), [
    ['file0001', 'shot.png', 'image/png', 70, 'Alessio'], ['file0002', 'report.pdf', 'application/pdf', 70, 'Alessio'],
  ]);
  applyLogged(b, { kind: 'attachment', cardId: 'carda', attachmentId: 'file0002', name: ' final.pdf ' }, 'Alessio');
  applyLogged(b, { kind: 'attachment', cardId: 'carda', attachmentId: 'file0002', name: 'final.pdf' }, 'Alessio'); // the same name: no line
  applyLogged(b, { kind: 'deleteAttachment', cardId: 'carda', attachmentId: 'file0001' }, 'Alessio');
  assert.deepEqual(lines(b), ['attached shot.png', 'attached report.pdf', 'renamed attachment report.pdf to final.pdf', 'removed attachment shot.png']);
  applyLogged(b, { kind: 'deleteAttachment', cardId: 'carda', attachmentId: 'file0002' }, 'Alessio');
  assert.ok(!('attachments' in card(b)), 'the last one gone: no empty list left');
  const w = newWorkspace('W');
  w.boards.push(b);
  add(b, 'file0003', 'x.png');
  assert.doesNotThrow(() => checkWorkspace(JSON.parse(JSON.stringify(w))));
});

test('the cover: an image of the card only; removing its attachment clears it; each said in the activity', () => {
  const b = board();
  add(b, 'img00001', 'front.png');
  add(b, 'doc00001', 'page.svg', 'image/svg+xml');
  add(b, 'img00002', 'other.png', 'image/png', 'cardb');
  refused(b, { kind: 'card', cardId: 'carda', cover: 'doc00001' }, /Only a PNG, JPEG, GIF or WebP/);
  refused(b, { kind: 'card', cardId: 'carda', cover: 'img00002' }, NotFound); // another card's image
  refused(b, { kind: 'card', cardId: 'carda', cover: 'nothere1' }, NotFound);
  applyLogged(b, { kind: 'card', cardId: 'carda', cover: 'img00001' }, 'Alessio');
  assert.equal(card(b).cover, 'img00001');
  applyLogged(b, { kind: 'card', cardId: 'carda', cover: null }, 'Alessio');
  assert.ok(!('cover' in card(b)));
  applyLogged(b, { kind: 'card', cardId: 'carda', cover: 'img00001' }, 'Alessio');
  applyLogged(b, { kind: 'deleteAttachment', cardId: 'carda', attachmentId: 'img00001' }, 'Alessio');
  assert.ok(!('cover' in card(b)), 'its image gone, the cover goes too');
  assert.deepEqual(lines(b).slice(-4), ['made front.png the cover', 'removed the cover', 'made front.png the cover', 'removed attachment front.png']);
});

test('a card from before attachments has none and no cover, and still passes the shape check', () => {
  const b = board();
  const old = JSON.parse(JSON.stringify(card(b)));
  assert.ok(!('attachments' in old) && !('cover' in old));
  const w = newWorkspace('Old');
  w.boards.push(b);
  assert.doesNotThrow(() => checkWorkspace(JSON.parse(JSON.stringify(w))));
  refused(b, { kind: 'deleteAttachment', cardId: 'carda', attachmentId: 'file0001' }, NotFound);
  refused(b, { kind: 'card', cardId: 'carda', cover: 'file0001' }, NotFound);
  // a broken attachment record is not a workspace
  (card(b) as unknown as { attachments: unknown[] }).attachments = [{ id: 'file0001', name: 'x' }];
  assert.throws(() => checkWorkspace(JSON.parse(JSON.stringify(w))), /Not a Buildplan workspace/);
});

test('an added attachment is checked: id, size, name and type', () => {
  const b = board();
  const op = (o: Partial<Extract<Op, { kind: 'addAttachment' }>>): Op => ({ kind: 'addAttachment', cardId: 'carda', id: 'file0001', name: 'a.png', type: 'image/png', size: 1, by: 'A', ...o });
  refused(b, op({ id: undefined as unknown as string }), /Not an id/);
  refused(b, op({ id: '../etc' }), /Not an id/);
  refused(b, op({ size: FILE_MAX + 1 }), /10 MB/);
  refused(b, op({ name: '///' }), /file name/);
  refused(b, op({ cardId: 'nocard12' }), NotFound);
  applyOp(b, op({ name: '..\\..\\secret<1>.png', type: 'IMAGE/PNG; charset=x' }));
  assert.deepEqual([card(b).attachments![0].name, card(b).attachments![0].type], ['secret_1_.png', 'image/png']);
  refused(b, op({}), /taken/);
  assert.equal(fileName('C:/x/y/.hidden\u0000.txt'), 'hidden_.txt');
  assert.equal(mimeOk('text/html<script>'), 'application/octet-stream');
});

test('the server: guarded uploads, files served safely, and deleted with what listed them', async () => {
  const home = mkdtempSync(join(tmpdir(), 'bp-files-'));
  process.env.BUILDPLAN_HOME = home;
  const { handler } = await import('../server/bridge.ts');
  const store = await import('../server/store.ts');
  const server = createServer((req, res) => handler(req as never, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    const w = store.createWorkspace('Files');
    const b = store.createBoard(w.id, 'Board');
    store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: 'Card', id: 'cardone1' });
    store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: 'Other', id: 'cardtwo1' });
    const at = (card = 'cardone1') => `${base}/api/workspaces/${w.id}/boards/${b.id}/cards/${card}/attachments`;
    const up = (body: BodyInit, name: string, type: string, card = 'cardone1', header = true) => fetch(at(card), {
      method: 'POST', body, headers: { ...(header ? { 'x-buildplan': '1' } : {}), 'content-type': type, 'x-file-name': encodeURIComponent(name), 'x-by': encodeURIComponent('Niccolò') },
    });
    const files = () => (existsSync(join(home, 'files', w.id)) ? readdirSync(join(home, 'files', w.id)) : []);
    const get = (id: string, card = 'cardone1', header = true) => fetch(`${at(card)}/${id}`, { headers: header ? { 'x-buildplan': '1' } : {} });

    assert.equal((await up(PNG, 'a.png', 'image/png', 'cardone1', false)).status, 403, 'no header: forbidden');
    const big = await up(new Uint8Array(FILE_MAX + 1), 'big.bin', 'application/octet-stream');
    assert.equal(big.status, 413);
    assert.deepEqual(files(), [], 'nothing kept of a refused upload');
    assert.equal((await fetch(`${base}/api/workspaces/${w.id}/boards/${b.id}/cards/..%2Fx/attachments`, { method: 'POST', body: PNG, headers: { 'x-buildplan': '1' } })).status, 400);
    assert.equal((await fetch(`${base}/api/workspaces/BAD/boards/${b.id}/cards/cardone1/attachments`, { method: 'POST', body: PNG, headers: { 'x-buildplan': '1' } })).status, 400);
    assert.equal((await up(PNG, 'a.png', 'image/png', 'nocard12')).status, 404);
    assert.deepEqual(files(), [], 'a refused card keeps no file');

    // An image, told by its bytes; its file on disk under the id the server made.
    const r = await up(PNG, 'Screen shot: 1.png', 'image/png');
    assert.equal(r.status, 201);
    const png = ((await r.json()) as Board).cards.find((c) => c.id === 'cardone1')!.attachments![0];
    assert.deepEqual([png.name, png.type, png.size, png.by], ['Screen shot_ 1.png', 'image/png', PNG.length, 'Niccolò']);
    assert.deepEqual(files(), [png.id]);
    assert.ok(readFileSync(join(home, 'files', w.id, png.id)).equals(PNG));
    assert.equal((await get(png.id, 'cardone1', false)).status, 403, 'a download needs the header too');
    const g = await get(png.id);
    assert.equal(g.status, 200);
    assert.equal(g.headers.get('content-type'), 'image/png');
    assert.equal(g.headers.get('x-content-type-options'), 'nosniff');
    assert.match(g.headers.get('content-disposition')!, /^inline; /);
    assert.ok(Buffer.from(await g.arrayBuffer()).equals(PNG));
    assert.equal((await get(png.id, 'cardtwo1')).status, 404, 'only through the card that lists it');
    assert.equal((await get('nothere1')).status, 404);

    // An SVG and a page dressed as a PNG: kept, never shown inline, never run.
    const svg = ((await (await up('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'x.svg', 'image/svg+xml')).json()) as Board)
      .cards[0].attachments!.at(-1)!;
    const fake = ((await (await up('<html><script>alert(1)</script></html>', 'photo.png', 'image/png')).json()) as Board).cards[0].attachments!.at(-1)!;
    assert.equal(fake.type, 'application/octet-stream', 'a page called photo.png is no image');
    for (const a of [svg, fake]) {
      const s = await get(a.id);
      assert.equal(s.headers.get('content-type'), a.type);
      assert.match(s.headers.get('content-disposition')!, /^attachment; filename="/);
      assert.equal(s.headers.get('x-content-type-options'), 'nosniff');
      assert.match(s.headers.get('content-security-policy')!, /sandbox/);
    }
    const cover = await fetch(`${base}/api/workspaces/${w.id}/boards/${b.id}/cards/cardone1`, { method: 'PATCH', headers: { 'x-buildplan': '1' }, body: JSON.stringify({ cover: svg.id }) });
    assert.equal(cover.status, 400, 'an SVG is never the cover');

    // Renamed through its address; removed, its file goes; the card deleted, its files go; the workspace, its folder.
    const renamed = await fetch(`${at()}/${png.id}`, { method: 'PATCH', headers: { 'x-buildplan': '1' }, body: JSON.stringify({ name: 'front.png' }) });
    assert.equal(((await renamed.json()) as Board).cards[0].attachments![0].name, 'front.png');
    assert.equal((await fetch(`${at()}/${svg.id}`, { method: 'DELETE', headers: { 'x-buildplan': '1' } })).status, 200);
    assert.deepEqual(files().sort(), [png.id, fake.id].sort());
    const other = ((await (await up(PNG, 'b.png', 'image/png', 'cardtwo1')).json()) as Board).cards.find((c) => c.id === 'cardtwo1')!.attachments![0];
    store.changeBoard(w.id, b.id, { kind: 'deleteCard', cardId: 'cardone1' });
    assert.deepEqual(files(), [other.id], 'the deleted card\'s files are gone, the other card\'s stay');
    store.deleteBoard(w.id, b.id);
    assert.deepEqual(files(), []);
    store.deleteWorkspace(w.id);
    assert.ok(!existsSync(join(home, 'files', w.id)));
  } finally {
    server.close();
  }
});
