// Undo after a delete (src/boards.ts Pending and withPending, App.tsx): a card or a checklist deleted in the app is only
// hidden while its Undo shows. The disk keeps it whole (its place, comments, activity, checklists, attachments and their
// files), Claude may write on it meanwhile, Undo shows it back with that, and the delete sent at the end takes the files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cardsIn, type Board } from './model.ts';

process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-undo-'));
const store = await import('../server/store.ts');
const { serial, withPending } = await import('./boards.ts');
type Pending = import('./boards.ts').Pending;

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c50000000049454e44ae426082', 'hex');

/** A board with three cards in In coda; the middle one, "Doomed", carries a bit of everything. */
function made() {
  const w = store.createWorkspace('Undo');
  const b = store.createBoard(w.id, 'Board');
  const col = b.columns.find((c) => c.name === 'In coda')!.id;
  const go = (op: Parameters<typeof store.changeBoard>[2]) => store.changeBoard(w.id, b.id, op);
  for (const [title, id] of [['Before', 'before01'], ['Doomed', 'doomed01'], ['After', 'after001']]) go({ kind: 'addCard', columnId: col, title, id });
  go({ kind: 'card', cardId: 'doomed01', hours: 6, who: 'Giuseppe', labelIds: [b.labels[2].id], description: 'Keep me' });
  go({ kind: 'card', cardId: 'after001', dependsOn: ['doomed01'] });
  go({ kind: 'addChecklist', cardId: 'doomed01', title: 'Steps', id: 'list0001' });
  go({ kind: 'addChecklist', cardId: 'doomed01', title: 'Other', id: 'list0002' });
  go({ kind: 'addItem', cardId: 'doomed01', checklistId: 'list0001', text: 'One', id: 'item0001' });
  go({ kind: 'addItem', cardId: 'doomed01', checklistId: 'list0002', text: 'Two', id: 'item0002' });
  go({ kind: 'addComment', cardId: 'doomed01', author: 'Alessio', text: 'A comment', id: 'comm0001' });
  const { attachment } = store.attachFile(w.id, b.id, 'doomed01', PNG, 'shot.png', 'image/png');
  go({ kind: 'card', cardId: 'doomed01', cover: attachment.id });
  return { ws: w.id, board: b.id, col, file: store.fileIn(w.id, attachment.id), attachment: attachment.id };
}
const disk = (ws: string, board: string) => store.readWorkspace(ws)!.boards.find((b) => b.id === board)!;
const titles = (b: Board, col: string) => cardsIn(b, col).map((c) => c.title);

test('a deleted card is hidden, not gone: Undo shows it back whole, with its files and what Claude wrote meanwhile', () => {
  const { ws, board, col, file, attachment } = made();
  const before = disk(ws, board);
  const p: Pending = { ws, board, op: { kind: 'deleteCard', cardId: 'doomed01' }, name: 'Doomed' };

  // Deleted in the app: the board on screen lost it, the board given and the disk did not.
  const shown = withPending(before, p);
  assert.deepEqual(titles(shown, col), ['Before', 'After']);
  assert.deepEqual(shown.cards.find((c) => c.id === 'after001')!.dependsOn, []);
  assert.deepEqual(disk(ws, board), before);
  assert.ok(existsSync(file));

  // Claude, through the MCP server, comments on it and moves another card meanwhile: still hidden on screen.
  store.changeBoard(ws, board, { kind: 'addComment', cardId: 'doomed01', author: 'Claude', text: 'Tested', id: 'comm0002' }, 'Claude');
  store.changeBoard(ws, board, { kind: 'card', cardId: 'before01', index: 2 }, 'Claude');
  const now = disk(ws, board);
  assert.deepEqual(titles(withPending(now, p), col), ['After', 'Before']);

  // Undo: the app forgets p. The card is where it was among the others, everything on it, Claude's comment too.
  assert.deepEqual(titles(now, col), ['Doomed', 'After', 'Before']);
  const back = now.cards.find((c) => c.id === 'doomed01')!;
  const was = before.cards.find((c) => c.id === 'doomed01')!;
  assert.deepEqual({ ...back, order: was.order, comments: back.comments.slice(0, 1) }, was);
  assert.deepEqual(back.comments.map((m) => [m.author, m.text]), [['Alessio', 'A comment'], ['Claude', 'Tested']]);
  assert.deepEqual(now.cards.find((c) => c.id === 'after001')!.dependsOn, ['doomed01']);
  assert.deepEqual(store.readAttachment(ws, board, 'doomed01', attachment).bytes, PNG);

  // Not undone: the delete is sent when the toast goes, and its file goes with it.
  store.changeBoard(ws, board, p.op);
  assert.ok(!disk(ws, board).cards.some((c) => c.id === 'doomed01'));
  assert.ok(!existsSync(file));
  // A delete that waits for a card already gone (sent by another tab) hides nothing and throws nothing.
  const gone = disk(ws, board);
  assert.equal(withPending(gone, p), gone);
});

test('a deleted checklist is hidden on its card only; Undo shows it back in its place with its items', () => {
  const { ws, board } = made();
  const before = disk(ws, board);
  const p: Pending = { ws, board, op: { kind: 'deleteChecklist', cardId: 'doomed01', checklistId: 'list0001' }, name: 'Steps' };
  const card = (b: Board) => b.cards.find((c) => c.id === 'doomed01')!;
  assert.deepEqual(card(withPending(before, p)).checklists.map((l) => l.title), ['Other']);
  assert.deepEqual(disk(ws, board), before);
  store.changeBoard(ws, board, { kind: 'item', cardId: 'doomed01', checklistId: 'list0001', itemId: 'item0001', done: true }, 'Claude');
  const now = disk(ws, board);
  assert.deepEqual(card(now).checklists.map((l) => [l.title, l.items.map((i) => [i.text, i.done])]), [['Steps', [['One', true]]], ['Other', [['Two', false]]]]);
  // Another board's delete never hides anything here.
  assert.equal(withPending(now, { ...p, board: 'another1' }), now);
});

test('changes go to the server one at a time, in the order made, however long each takes or if one is refused', async () => {
  // The waiting delete of a column's only card, then that column: the column must never arrive first (refused, not empty).
  const queue = serial();
  const log: string[] = [];
  const req = (name: string, ms: number, refused = false) => queue(async () => {
    log.push(`start ${name}`);
    await new Promise((r) => setTimeout(r, ms));
    log.push(`end ${name}`);
    if (refused) throw new Error(`${name} refused`);
    return name;
  });
  const got = await Promise.allSettled([req('deleteCard', 40), req('deleteColumn', 0, true), req('move', 0)]);
  assert.deepEqual(log, ['start deleteCard', 'end deleteCard', 'start deleteColumn', 'end deleteColumn', 'start move', 'end move']);
  assert.deepEqual(got.map((g) => g.status), ['fulfilled', 'rejected', 'fulfilled']);
});
