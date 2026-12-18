// The workspaces on disk (server/store.ts): made, renamed and deleted; what a new board holds; kept across a restart;
// two processes saving at once; a broken file never read as empty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// server/store.ts reads BUILDPLAN_HOME when it loads: a fresh folder first.
const home = mkdtempSync(join(tmpdir(), 'bp-store-'));
process.env.BUILDPLAN_HOME = home;
const store = await import('../server/store.ts');
const url = new URL('../server/store.ts', import.meta.url).href;
/** Run code in a new node process (a restarted server, or Claude's MCP server) with `s` = the store. */
const inProcess = (code: string) => new Promise<{ code: number; out: string }>((done) => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `const s = await import(${JSON.stringify(url)}); ${code}`],
    { env: { ...process.env, BUILDPLAN_HOME: home }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.on('close', (c) => done({ code: c ?? 1, out }));
});

test('a workspace is made, renamed and deleted; a bad name is refused', () => {
  const w = store.createWorkspace('  Studio Rossi ');
  assert.equal(w.name, 'Studio Rossi');
  assert.equal(w.rate, 55);
  assert.deepEqual(w.payments, [30, 40, 30]);
  assert.deepEqual(w.boards, []);
  store.renameWorkspace(w.id, 'Studio Bianchi');
  assert.equal(store.readWorkspace(w.id)?.name, 'Studio Bianchi');
  assert.ok(store.listWorkspaces().some((x) => x.id === w.id && x.name === 'Studio Bianchi'));
  assert.throws(() => store.renameWorkspace(w.id, '   '), /1 to 120/);
  assert.throws(() => store.createWorkspace('x'.repeat(121)), /1 to 120/);
  assert.throws(() => store.renameWorkspace('nothere1', 'A'), store.NotFound);
  store.priceWorkspace(w.id, 60, [50, 50]);
  assert.deepEqual([store.readWorkspace(w.id)!.rate, store.readWorkspace(w.id)!.payments], [60, [50, 50]]);
  store.priceWorkspace(w.id, 60, []); // paid in one go
  for (const [rate, pay] of [[-1, [100]], [Number.NaN, [100]], ['55', [100]], [55, [30, 30]], [55, [0, 100]], [55, [10, 10, 10, 10, 10, 10, 40]], [55, '30/70']]) {
    assert.throws(() => store.priceWorkspace(w.id, rate, pay), /rate|Payments/);
  }
  assert.deepEqual(store.readWorkspace(w.id)!.payments, []);
  // the hours of work in a day: 8 until set; more than 0, at most 24; not sent, kept
  assert.equal(store.listWorkspaces().find((x) => x.id === w.id)!.hoursADay, 8);
  store.priceWorkspace(w.id, 60, [], 7);
  store.priceWorkspace(w.id, 60, []);
  assert.equal(store.readWorkspace(w.id)!.hoursADay, 7);
  for (const bad of [0, -2, 24.5, '7', Number.NaN]) assert.throws(() => store.priceWorkspace(w.id, 60, [], bad), /Hours a day/, String(bad));
  assert.equal(store.readWorkspace(w.id)!.hoursADay, 7);
  assert.throws(() => store.readWorkspace('../x'), /Not a workspace id/);
  store.deleteWorkspace(w.id);
  assert.equal(store.readWorkspace(w.id), null);
  assert.ok(!store.listWorkspaces().some((x) => x.id === w.id));
});

test('a board is made, renamed and deleted inside its workspace', () => {
  const w = store.createWorkspace('Acme');
  const a = store.createBoard(w.id, 'App prenotazioni');
  const b = store.createBoard(w.id, 'Sito');
  store.renameBoard(w.id, a.id, 'App');
  assert.deepEqual(store.readWorkspace(w.id)?.boards.map((x) => x.name), ['App', 'Sito']);
  store.deleteBoard(w.id, b.id);
  assert.deepEqual(store.listWorkspaces().find((x) => x.id === w.id)?.boards, [{ id: a.id, name: 'App' }]);
  assert.throws(() => store.deleteBoard(w.id, b.id), store.NotFound);
  assert.throws(() => store.createBoard(w.id, ''), /1 to 120/);
});

test('a new board has the ticket columns, the priority and type labels, and the four views, the Plan last', () => {
  const w = store.createWorkspace('Defaults');
  const b = store.createBoard(w.id, 'Board');
  assert.deepEqual(b.columns.map((c) => c.name), ['Ricevuto', 'In coda', 'In corso', 'Serve feedback', 'Staging', 'Da rilasciare', 'In produzione', 'In attesa']);
  assert.deepEqual(b.labels.map((l) => [l.group, l.name, l.color]), [
    ['priority', 'Bassa', '#3b82f6'], ['priority', 'Media', '#f59e0b'], ['priority', 'Alta', '#ef4444'],
    ['type', 'Feature', '#0ea5e9'], ['type', 'Modifica', '#d97706'], ['type', 'Incidente', '#dc2626'], ['type', 'Ricerca', '#6b7280'],
  ]);
  assert.deepEqual(b.views.map((v) => v.type), ['kanban', 'gantt', 'dashboard', 'document']);
  assert.deepEqual(b.cards, []);
  assert.equal(new Set([...b.columns, ...b.labels, ...b.views].map((x) => x.id)).size, 19, 'every id is its own');
});

test('what is saved survives a restart: a new process reads it back', async () => {
  const w = store.createWorkspace('Kept');
  const b = store.createBoard(w.id, 'Kept board');
  const { code, out } = await inProcess(`process.stdout.write(JSON.stringify(s.readWorkspace(${JSON.stringify(w.id)})));`);
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(out), store.readWorkspace(w.id));
  assert.equal(JSON.parse(out).boards[0].id, b.id);
  // And the other way: a process that made a board and ended, this one reads it.
  const made = await inProcess(`process.stdout.write(s.createBoard(${JSON.stringify(w.id)}, 'From elsewhere').id);`);
  assert.equal(store.readWorkspace(w.id)?.boards.find((x) => x.id === made.out)?.name, 'From elsewhere');
});

test('two processes adding boards at once: none is lost, no temp file is left', async () => {
  const w = store.createWorkspace('Busy');
  const add = (who: string) => inProcess(`for (let i = 0; i < 40; i++) s.createBoard(${JSON.stringify(w.id)}, '${who} ' + i);`);
  const codes = await Promise.all([add('app'), add('claude'), Promise.resolve().then(() => { for (let i = 0; i < 40; i++) store.createBoard(w.id, `here ${i}`); return { code: 0 }; })]);
  assert.deepEqual(codes.map((c) => c.code), [0, 0, 0]);
  const names = store.readWorkspace(w.id)!.boards.map((b) => b.name);
  assert.equal(names.length, 120, 'every board of the three writers is there');
  for (const who of ['app', 'claude', 'here']) assert.equal(names.filter((n) => n.startsWith(`${who} `)).length, 40, who);
  assert.deepEqual(readdirSync(join(home, 'workspaces')).filter((f) => !f.endsWith('.json')), [], 'no .tmp left behind');
});

test('a broken file throws, on reading and on saving, and is never written over', () => {
  const w = store.createWorkspace('Broken');
  const file = join(home, 'workspaces', `${w.id}.json`);
  writeFileSync(file, '{"id": "' + w.id + '", "name": "half wri');
  assert.throws(() => store.readWorkspace(w.id), /cannot be read/);
  assert.throws(() => store.listWorkspaces(), /cannot be read/);
  assert.throws(() => store.createBoard(w.id, 'One more'), /cannot be read/);
  assert.equal(readFileSync(file, 'utf8'), '{"id": "' + w.id + '", "name": "half wri');
  // Valid JSON but not a workspace: the same.
  writeFileSync(file, JSON.stringify({ id: w.id, name: 'No boards field' }));
  assert.throws(() => store.readWorkspace(w.id), /cannot be read/);
  assert.throws(() => store.writeWorkspace({ ...w, rate: Number.NaN }), /Not a Buildplan workspace/);
  rmSync(file);
});

test('a Kanban change is saved under the lock and read back by a new process; an unknown id changes nothing on disk', async () => {
  const w = store.createWorkspace('Kanban');
  const b = store.createBoard(w.id, 'Board');
  const [a, c] = b.columns;
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: a.id, title: 'One' });
  const saved = store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: a.id, title: 'Two' });
  const two = saved.cards.find((k) => k.title === 'Two')!;
  store.changeBoard(w.id, b.id, { kind: 'card', cardId: two.id, columnId: c.id, index: 0 });
  const { out } = await inProcess(`process.stdout.write(JSON.stringify(s.readWorkspace(${JSON.stringify(w.id)}).boards[0].cards.map((k) => [k.title, k.columnId, k.order])));`);
  assert.deepEqual(JSON.parse(out), [['One', a.id, 0], ['Two', c.id, 0]]);
  const file = join(home, 'workspaces', `${w.id}.json`);
  const disk = readFileSync(file, 'utf8');
  assert.throws(() => store.changeBoard(w.id, b.id, { kind: 'deleteCard', cardId: 'nocard123' }), store.NotFound);
  assert.throws(() => store.changeBoard(w.id, 'noboard12', { kind: 'addColumn', name: 'X' }), store.NotFound);
  assert.throws(() => store.changeBoard('nows12345', b.id, { kind: 'addColumn', name: 'X' }), store.NotFound);
  assert.throws(() => store.changeBoard(w.id, b.id, { kind: 'deleteColumn', columnId: a.id }), /still holds a card/);
  assert.equal(readFileSync(file, 'utf8'), disk);
});

test('tabs moved keep their order on disk, read back by a new process; the plan\'s description and Prices too', async () => {
  const w = store.createWorkspace('Tabs');
  const b = store.createBoard(w.id, 'Board');
  const id = (type: string) => b.views.find((v) => v.type === type)!.id;
  store.changeBoard(w.id, b.id, { kind: 'view', viewId: id('document'), index: 0 }); // dragged to the front
  store.changeBoard(w.id, b.id, { kind: 'view', viewId: id('dashboard'), index: 1 }); // Alt + left, twice
  store.changeBoard(w.id, b.id, { kind: 'view', viewId: id('document'), name: 'Plan', prices: true }); // its own name: no rename; Prices on
  store.changeBoard(w.id, b.id, { kind: 'about', description: 'Il progetto, in breve.' });
  const { out } = await inProcess(`const b = s.readWorkspace(${JSON.stringify(w.id)}).boards[0]; process.stdout.write(JSON.stringify([b.views.map((v) => [v.name, v.prices ?? false]), b.description]));`);
  assert.deepEqual(JSON.parse(out), [[['Plan', true], ['Dashboard', false], ['Kanban', false], ['Gantt', false]], 'Il progetto, in breve.']);
  assert.throws(() => store.changeBoard(w.id, b.id, { kind: 'view', viewId: id('gantt'), index: 9.5 }), /./);
  assert.throws(() => store.changeBoard(w.id, b.id, { kind: 'view', viewId: id('document'), name: 'Piano' }), /four views/);
});
