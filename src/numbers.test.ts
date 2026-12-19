// Phase 21: a number per card on its board, read with the board's key ("APP-12"), as Kan numbers its cards. Given at
// creation and never again; the cards of a file from before get theirs once, in the order they were made, the same on every
// read until a change saves them; archived cards keep theirs; a duplicated board numbers its copies from 1. The key comes
// from the board's name and can be set; the MCP tools show the numbers and find a card by one; no share carries them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KEY, applyLogged, applyOp, boardCopy, cardRef, checkWorkspace, fixNumbers, keyFrom, newBoard, newWorkspace, type Board, type Card } from './model.ts';
import { SEND, buildShare, buildViews } from './share.ts';

const home = mkdtempSync(join(tmpdir(), 'bp-numbers-'));
process.env.BUILDPLAN_HOME = home;
const store = await import('../server/store.ts');
const { callTool } = await import('../server/tools.ts');

const nums = (b: Board) => Object.fromEntries([...b.cards, ...(b.archived ?? [])].map((c) => [c.title, c.num]));
const add = (b: Board, title: string, col = 0) => { applyOp(b, { kind: 'addCard', columnId: b.columns[col].id, title }); return b.cards.at(-1)!; };

test('the key comes from the board name: first letters of its words, or three of its one word; KEY checks a typed one', () => {
  assert.equal(keyFrom('App prenotazioni'), 'AP');
  assert.equal(keyFrom('Buildplan'), 'BUI');
  assert.equal(keyFrom('Cliente · Sito e blog nuovo'), 'CSEB', 'four words at most');
  assert.equal(keyFrom('Società Ùnica'), 'SU', 'accents dropped');
  assert.equal(keyFrom('x'), 'BP', 'no two letters: BP');
  assert.equal(keyFrom('2026'), 'BP');
  for (const k of ['AP', 'APP1', 'Q4']) assert.ok(KEY.test(k), k);
  for (const k of ['A', 'APPLE', '1AB', 'A-B', 'ap', 'ÈB']) assert.ok(!KEY.test(k), k);
});

test('a new card takes the next number; a number is never given twice, deleted or archived', () => {
  const b = newBoard('Fotoplan');
  assert.deepEqual([b.key, b.nextNum], ['FOT', 1]);
  const one = add(b, 'one'), two = add(b, 'two', 2);
  assert.deepEqual([one.num, two.num, cardRef(b, two)], [1, 2, 'FOT-2']);
  applyOp(b, { kind: 'deleteCard', cardId: two.id });
  assert.equal(add(b, 'three').num, 3, 'the deleted card\'s 2 is not given again');
  applyOp(b, { kind: 'archiveCard', cardId: one.id });
  assert.equal(add(b, 'four').num, 4);
  applyOp(b, { kind: 'restoreCard', cardId: one.id });
  assert.equal(b.cards.find((c) => c.id === one.id)!.num, 1, 'restored with its number');
  applyOp(b, { kind: 'addChecklist', cardId: one.id, title: 'L', id: 'list0001' });
  applyOp(b, { kind: 'addItem', cardId: one.id, checklistId: 'list0001', text: 'five', id: 'item0001' });
  applyOp(b, { kind: 'itemToCard', cardId: one.id, checklistId: 'list0001', itemId: 'item0001', id: 'card0005' });
  assert.equal(b.cards.find((c) => c.id === 'card0005')!.num, 5, 'a card made from an item is numbered too');
  assert.equal(b.nextNum, 6);
  // A refused add gives nothing away.
  assert.throws(() => applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: '' }));
  assert.equal(b.nextNum, 6);
  // A batch is all or nothing, the counter with it.
  assert.throws(() => applyOp(b, { kind: 'batch', ops: [{ kind: 'archiveCard', cardId: one.id }, { kind: 'archiveCard', cardId: 'nocard01' }] }));
  assert.deepEqual(nums(b), { one: 1, three: 3, four: 4, five: 5 });
});

/** A card as a file from before phase 21 holds it: no number. */
const old = (id: string, title: string, columnId: string, order: number, createdAt: string, firstLine?: string): Card => ({
  id, columnId, order, title, description: '', labelIds: [], dependsOn: [], checklists: [], comments: [], createdAt,
  ...(firstLine && { activity: [{ id: `a${id}`.slice(0, 24), at: firstLine, by: 'Alessio', text: 'added this card to In coda' }] }),
});
const oldBoard = (): Board => {
  const b = newBoard('Prodotti e software');
  delete b.key; delete b.nextNum;
  const [c0, c1] = b.columns.map((c) => c.id);
  b.cards = [
    old('cardlate1', 'made last', c0, 0, '2026-12-10T09:00:00.000Z'),
    old('cardfirst', 'made first', c1, 0, '2026-12-12T09:00:00.000Z', '2026-11-01T09:00:00.000Z'), // its activity is older: that counts
    old('cardtieb1', 'same time, right column', c1, 1, '2026-12-05T09:00:00.000Z'),
    old('cardtiea1', 'same time, left column', c0, 1, '2026-12-05T09:00:00.000Z'),
  ];
  b.archived = [{ ...old('cardarch1', 'archived', c0, 2, '2026-11-20T09:00:00.000Z'), archived: '2026-12-01T09:00:00.000Z' }];
  return b;
};

test('cards from before take numbers by when they were made, ties in board order, archived ones too; a number given stays', () => {
  const b = fixNumbers(oldBoard());
  assert.equal(b.key, 'PES');
  assert.deepEqual(nums(b), { 'made first': 1, archived: 2, 'same time, left column': 3, 'same time, right column': 4, 'made last': 5 });
  assert.equal(b.nextNum, 6);
  assert.deepEqual(nums(fixNumbers(structuredClone(b))), nums(b), 'read again: the same');
  // A board half numbered (an older Buildplan added a card meanwhile): the new card goes after the highest.
  const half = oldBoard();
  half.cards[0].num = 9;
  half.nextNum = 12;
  fixNumbers(half);
  assert.equal(half.cards[0].num, 9);
  assert.deepEqual(Object.values(nums(half)).sort((x, y) => x! - y!), [9, 12, 13, 14, 15]);
  assert.equal(half.nextNum, 16);
});

test('a file from before: the same numbers on every read with no write, saved by the next change; the file check', () => {
  mkdirSync(join(home, 'workspaces'), { recursive: true });
  const ws = { ...newWorkspace('Studio Vecchio'), id: 'oldnums01', boards: [{ ...oldBoard(), id: 'oldboard1' }] };
  const file = join(home, 'workspaces', 'oldnums01.json');
  writeFileSync(file, JSON.stringify(ws));
  const disk = readFileSync(file);
  const first = nums(store.readWorkspace('oldnums01')!.boards[0]);
  assert.deepEqual(nums(store.readWorkspace('oldnums01')!.boards[0]), first);
  assert.deepEqual(readFileSync(file), disk, 'a read writes nothing');
  assert.ok(!disk.toString().includes('"num"'));
  store.changeBoard('oldnums01', 'oldboard1', { kind: 'start', start: '2027-01-11' });
  const saved = JSON.parse(readFileSync(file, 'utf8')).boards[0] as Board;
  assert.deepEqual(nums(saved), first, 'the next change saves them as read');
  assert.deepEqual([saved.key, saved.nextNum], ['PES', 6]);
  // Renamed, the board keeps its key: numbers written down elsewhere still find their card.
  store.renameBoard('oldnums01', 'oldboard1', 'Tutt\'altro');
  assert.equal(store.readWorkspace('oldnums01')!.boards[0].key, 'PES');
  // The shape check: a key and numbers of the right form only.
  const bad = (f: (b: Board) => void) => { const w = structuredClone(ws); f(w.boards[0]); return () => checkWorkspace(w); };
  assert.doesNotThrow(bad(() => {}));
  assert.throws(bad((b) => { b.key = 'app'; }));
  assert.throws(bad((b) => { b.nextNum = 0; }));
  assert.throws(bad((b) => { b.cards[0].num = 1.5; }));
});

test('the board key: set from the board menu, upper-cased; refused unless 2 to 4 letters or digits, a letter first', () => {
  const b = newBoard('Sito');
  add(b, 'one');
  applyOp(b, { kind: 'key', key: ' web ' });
  assert.equal(cardRef(b, b.cards[0]), 'WEB-1');
  for (const key of ['W', 'WEBSITE', '1WEB', 'W-B', '', 'ÉCO']) assert.throws(() => applyOp(b, { kind: 'key', key }), /2 to 4 letters or digits/, key);
  assert.throws(() => applyOp(b, { kind: 'key', key: 7 as unknown as string }));
  assert.equal(b.key, 'WEB');
  const before = structuredClone(b);
  applyLogged(b, { kind: 'key', key: 'SW' }, 'Alessio');
  assert.deepEqual(b.cards[0].activity, before.cards[0].activity, 'never logged on a card');
});

test('a duplicated board: its key from its new name, its copies numbered from 1 in the order of their numbers', () => {
  const from = newBoard('Fotoplan');
  for (const t of ['a', 'b', 'c', 'd']) add(from, t, t === 'c' ? 0 : 3);
  applyOp(from, { kind: 'deleteCard', cardId: from.cards[1].id }); // b: the copies are 1, 2, 3 all the same
  const copy = boardCopy(from, 'Shortplan', true, 'Alessio');
  assert.equal(copy.key, 'SHO');
  assert.deepEqual(nums(copy), { a: 1, c: 2, d: 3 });
  assert.equal(copy.nextNum, 4);
  const empty = boardCopy(from, 'Vuota', false, 'Alessio');
  assert.deepEqual([empty.key, empty.nextNum], ['VUO', 1]);
  assert.deepEqual(nums(from), { a: 1, c: 3, d: 4 }, 'the original is untouched');
});

test('MCP: get_board and find_card show the numbers; find_card takes a number, any case, before the titles that hold it', () => {
  const made = callTool('create_board', { workspace: 'Studio Rossi', board: 'App prenotazioni' }).content[0].text;
  assert.match(made, /Made board App prenotazioni/);
  const first = callTool('create_card', { board: 'App prenotazioni', column: 'In coda', title: 'Login page' }).content[0].text;
  callTool('create_card', { board: 'App prenotazioni', column: 'Ricevuto', title: 'AP-1 follow-up' });
  assert.match(first, /^Added AP-1 «Login page» \[\w+\] in In coda/);
  const board = callTool('get_board', { board: 'App prenotazioni' }).content[0].text;
  assert.match(board, /its cards are numbered AP-1, AP-2…/);
  assert.match(board, /\n {2}- AP-1 Login page \[\w+\]/);
  assert.match(board, /\n {2}- AP-2 AP-1 follow-up \[\w+\]/);
  const found = callTool('find_card', { title: 'ap-1' }).content[0].text.split('\n');
  assert.match(found[0], /^AP-1 «Login page»/, 'the card numbered AP-1 first');
  assert.match(found[1], /^AP-2 «AP-1 follow-up»/, 'then the titles that hold the words');
  assert.equal(callTool('find_card', { title: 'AP-99' }).content[0].text, 'No card is numbered «AP-99» or has it in its title.');
  assert.equal(callTool('find_card', { title: 'nothing like it' }).content[0].text, 'No card has «nothing like it» in its title.');
});

test('no share carries a number or the key: the client sees no internal ids', () => {
  const ws = newWorkspace('Studio Rossi');
  const b = newBoard('Sito Rossi');
  ws.boards.push(b);
  for (const t of ['Requisiti', 'Testi', 'Contatti']) add(b, t, 1);
  applyOp(b, { kind: 'card', cardId: b.cards[0].id, days: 2 });
  const o = { today: '2026-12-17', start: '2027-01-11', lang: 'en' as const, withBoard: true, dashboard: b.views.find((v) => v.type === 'dashboard') };
  for (const s of [...(['plan', 'proposal', 'gantt', 'board', 'dashboard'] as const).map((k) => buildShare(k, ws, b, o)), buildViews(SEND, ws, b, o)]) {
    const json = JSON.stringify(s);
    assert.ok(!/SR-\d|"num"|"nextNum"|"key":"SR"/.test(json), `${s.kind} holds a card number`);
  }
});

test('Find cards takes a card number: "ap-2" finds AP-2 on its board', async () => {
  const { matches, filtered } = await import('./dashboard.ts');
  const b = newBoard('App prenotazioni');
  for (const t of ['Login', 'Calendario', 'Testi']) add(b, t);
  const two = b.cards[1];
  assert.equal(matches(two, { text: 'ap-2' }, '2026-12-19', b.key), true);
  assert.equal(matches(two, { text: 'AP-3' }, '2026-12-19', b.key), false);
  assert.equal(matches(two, { text: 'ap-2' }, '2026-12-19'), false, 'no key given: titles and descriptions only, as before');
  assert.deepEqual(filtered(b, { text: 'AP-2' }, '2026-12-19').map((c) => c.title), ['Calendario']);
});

test('review: a number finds only its card, the board key is no word to search, a shared number is given anew', async () => {
  const { matches, filtered } = await import('./dashboard.ts');
  const b = newBoard('App prenotazioni');
  for (let i = 1; i <= 12; i++) add(b, i === 10 ? 'Funzioni avanzate' : `Card ${i}`);
  assert.deepEqual(filtered(b, { text: 'ap-1' }, '2026-12-19').map((c) => c.num), [1], 'AP-1 finds AP-1, not AP-10 to AP-12');
  assert.deepEqual(filtered(b, { text: 'ap' }, '2026-12-19').map((c) => c.title), [], 'the key alone is not a word every card holds');
  assert.deepEqual(filtered(b, { text: 'funz' }, '2026-12-19').map((c) => c.title), ['Funzioni avanzate']);
  assert.deepEqual(filtered(b, { text: '2' }, '2026-12-19').map((c) => c.title), ['Card 2', 'Card 12'], 'a digit matches titles, not every number holding it');
  assert.equal(matches(b.cards[0], { text: 'AP-1' }, '2026-12-19', b.key), true);
  // two cards with the same number (a hand edit, a backup merged): the one made first keeps it, the other takes a new one
  const d = newBoard('Doppio');
  const x = add(d, 'First'), y = add(d, 'Second');
  y.num = x.num;
  fixNumbers(d);
  assert.notEqual(x.num, y.num, 'still the same number');
  assert.equal(x.num, 1, 'the card made first keeps its number');
  assert.equal(y.num, 3, 'the other takes the next free one');
});
