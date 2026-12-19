// Phase 17: archive instead of delete, quick edits, several cards changed as one with one Undo. Archived cards leave the
// board and every view and share but stay in the file whole (their files too); Restore puts them back; Delete for good
// takes them and the waits on them; a card that waits for an archived one keeps the link, which counts for nothing while
// it is archived. A batch is all or nothing; undoOps puts back what it changed. Agents archive and restore, never delete.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  applyLogged, applyOp, cardsIn, checkWorkspace, newBoard, newWorkspace, undoOf, undoOps, waitsFor, type Board, type Op,
} from './model.ts';
import { tileData } from './dashboard.ts';
import { plan } from './plan.ts';
import { boardSchedule } from './proposal.ts';
import { buildShare, buildViews } from './share.ts';

process.env.BUILDPLAN_HOME = mkdtempSync(join(tmpdir(), 'bp-archive-'));
const store = await import('../server/store.ts');
const { withPending } = await import('./boards.ts');
const { TOOLS, callTool } = await import('../server/tools.ts');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c50000000049454e44ae426082', 'hex');

/** Three cards in In coda (Alfa, Beta with days and a label, Gamma waiting for Beta) and one in In corso. */
function seeded() {
  const ws = newWorkspace('Studio');
  const b = newBoard('Sito');
  ws.boards.push(b);
  const coda = b.columns[1].id, corso = b.columns[2].id;
  for (const [t, id, col] of [['Alfa', 'alfa0001', coda], ['Beta', 'beta0001', coda], ['Gamma', 'gamm0001', coda], ['Delta', 'delt0001', corso]]) applyOp(b, { kind: 'addCard', columnId: col, title: t, id });
  const alta = b.labels.find((l) => l.name === 'Alta')!.id;
  applyOp(b, { kind: 'card', cardId: 'beta0001', days: 3, hours: 10, labelIds: [alta], who: 'Giuseppe', due: '2027-01-20' });
  applyOp(b, { kind: 'card', cardId: 'gamm0001', days: 2, dependsOn: ['beta0001'] });
  applyOp(b, { kind: 'start', start: '2027-01-11' });
  return { ws, b, coda, corso, alta };
}
const titles = (b: Board, col: string) => cardsIn(b, col).map((c) => c.title);

test('archive: the card leaves the board into Board.archived, whole, logged; restore puts it at the end of its column', () => {
  const { b, coda } = seeded();
  applyLogged(b, { kind: 'archiveCard', cardId: 'beta0001' }, 'Alessio');
  assert.deepEqual(titles(b, coda), ['Alfa', 'Gamma']);
  const a = b.archived![0];
  assert.equal(a.id, 'beta0001');
  assert.equal(a.columnId, coda);
  assert.equal(a.hours, 10);
  assert.ok(a.archived && !Number.isNaN(Date.parse(a.archived)));
  assert.equal(a.activity!.at(-1)!.text, 'archived the card from In coda');
  // On the board, never: a change to it is refused as a card that is not there.
  assert.throws(() => applyOp(b, { kind: 'card', cardId: 'beta0001', title: 'x' }), /No card/);
  assert.throws(() => applyOp(b, { kind: 'archiveCard', cardId: 'beta0001' }), /No card/);
  applyLogged(b, { kind: 'restoreCard', cardId: 'beta0001' }, 'Alessio');
  assert.deepEqual(titles(b, coda), ['Alfa', 'Gamma', 'Beta']);
  assert.equal(b.archived, undefined);
  const back = b.cards.find((c) => c.id === 'beta0001')!;
  assert.equal(back.archived, undefined);
  assert.equal(back.activity!.at(-1)!.text, 'restored the card to In coda');
  assert.throws(() => applyOp(b, { kind: 'restoreCard', cardId: 'beta0001' }), /No archived card/);
});

test('restore when its column is gone: the first column, said so; with no column at all, refused', () => {
  const { b } = seeded();
  applyOp(b, { kind: 'addColumn', name: 'Tmp', id: 'tmpcol01' });
  applyOp(b, { kind: 'card', cardId: 'alfa0001', columnId: 'tmpcol01' });
  applyOp(b, { kind: 'archiveCard', cardId: 'alfa0001' });
  applyOp(b, { kind: 'deleteColumn', columnId: 'tmpcol01' }); // empty on the board: the archived card does not hold it
  applyLogged(b, { kind: 'restoreCard', cardId: 'alfa0001' }, 'Alessio');
  const c = b.cards.find((x) => x.id === 'alfa0001')!;
  assert.equal(c.columnId, b.columns[0].id);
  assert.equal(c.activity!.at(-1)!.text, `restored the card to ${b.columns[0].name}, its column gone`);
  const bare: Board = { ...newBoard('Vuota'), columns: [], cards: [], archived: [{ ...c, archived: '2026-12-18T10:00:00Z' }] };
  assert.throws(() => applyOp(bare, { kind: 'restoreCard', cardId: 'alfa0001' }), /no column/);
});

test('dependsOn: the link is kept while archived and counts for nothing; restore brings the wait back; delete for good drops it', () => {
  const { b, alta } = seeded();
  const before = boardSchedule(b, '2027-01-11', 8).find((r) => r.card.id === 'gamm0001')!;
  applyOp(b, { kind: 'archiveCard', cardId: 'beta0001' });
  const gamma = () => b.cards.find((c) => c.id === 'gamm0001')!;
  assert.deepEqual(gamma().dependsOn, ['beta0001']);
  const rows = boardSchedule(b, '2027-01-11', 8);
  assert.ok(!rows.some((r) => r.card.id === 'beta0001'));
  assert.equal(rows.find((r) => r.card.id === 'gamm0001')!.start, '2027-01-11', 'Gamma no longer waits: it starts on day one');
  assert.notEqual(before.start, '2027-01-11');
  // Editing Gamma's waits with the archived one still listed is fine; a new wait on an archived card is refused.
  applyOp(b, { kind: 'card', cardId: 'gamm0001', dependsOn: ['beta0001', 'alfa0001'] });
  assert.deepEqual(gamma().dependsOn, ['beta0001', 'alfa0001']);
  applyOp(b, { kind: 'card', cardId: 'delt0001', dependsOn: [] });
  assert.throws(() => applyOp(b, { kind: 'card', cardId: 'delt0001', dependsOn: ['beta0001'] }), /No card/);
  // No loop through an archived card: Beta (archived) waits for nothing here, but Alfa cannot wait for Gamma, which waits for Alfa.
  assert.ok(waitsFor(b, 'gamm0001', 'beta0001'));
  assert.throws(() => applyOp(b, { kind: 'card', cardId: 'alfa0001', dependsOn: ['gamm0001'] }), /loop/);
  applyOp(b, { kind: 'restoreCard', cardId: 'beta0001' });
  assert.equal(boardSchedule(b, '2027-01-11', 8).find((r) => r.card.id === 'gamm0001')!.start, before.start);
  // Deleted for good from the Archived list: off the file, and off every wait, the archived cards' too.
  applyOp(b, { kind: 'archiveCard', cardId: 'beta0001' });
  applyOp(b, { kind: 'archiveCard', cardId: 'gamm0001' });
  applyOp(b, { kind: 'deleteCard', cardId: 'beta0001' });
  assert.deepEqual(b.archived!.map((c) => c.id), ['gamm0001']);
  assert.deepEqual(b.archived![0].dependsOn, ['alfa0001']);
  // A label deleted leaves archived cards too, so a restored card never holds a label the board lacks.
  applyOp(b, { kind: 'card', cardId: 'alfa0001', labelIds: [alta] });
  applyOp(b, { kind: 'archiveCard', cardId: 'alfa0001' });
  applyOp(b, { kind: 'deleteLabel', labelId: alta });
  assert.deepEqual(b.archived!.find((c) => c.id === 'alfa0001')!.labelIds, []);
});

test('delete for good from the Archived list waits for its Undo like any delete: hidden on screen, whole on the disk', () => {
  const { b } = seeded();
  applyOp(b, { kind: 'archiveCard', cardId: 'beta0001' });
  const shown = withPending(b, { ws: 'w', board: b.id, op: { kind: 'deleteCard', cardId: 'beta0001' }, name: 'Beta' });
  assert.equal(shown.archived, undefined);
  assert.deepEqual(shown.cards.find((c) => c.id === 'gamm0001')!.dependsOn, []);
  assert.deepEqual(b.archived!.map((c) => c.id), ['beta0001'], 'the board given keeps it: Undo just forgets the delete');
});

test('archived cards are in no view and no share: Gantt, Dashboard, Plan, board, bundle', () => {
  const { ws, b } = seeded();
  applyOp(b, { kind: 'archiveCard', cardId: 'beta0001' });
  // The Gantt's rows: the archived card is none of them (Gamma's own record still lists the link, never shown).
  assert.deepEqual(boardSchedule(b, '2027-01-11', 8).map((r) => r.card.title), ['Gamma']);
  const words = JSON.stringify([
    tileData(b, 55, { by: 'column', measure: 'hours' }), tileData(b, 55, { by: 'who', measure: 'cards' }),
    plan(ws, b, { today: '2026-12-18', lang: 'en', prices: true }),
    ...(['plan', 'gantt', 'board', 'dashboard'] as const).map((k) => buildShare(k, ws, b, { today: '2026-12-18', start: '2027-01-11', lang: 'en', withBoard: true, prices: true, dashboard: b.views.find((v) => v.type === 'dashboard') })),
    buildViews(['plan', 'board', 'gantt', 'dashboard'], ws, b, { today: '2026-12-18', start: '2027-01-11', lang: 'en', withBoard: true, prices: true, dashboard: b.views.find((v) => v.type === 'dashboard') }),
  ]);
  assert.ok(!words.includes('Beta') && !words.includes('beta0001') && !words.includes('Giuseppe'), 'nothing of the archived card');
  assert.ok(words.includes('Gamma'));
  assert.equal(tileData(b, 55, { by: 'column', measure: 'hours' }).total, 0, 'its 10 hours are not counted');
});

test('old files load unchanged; a file with archived cards is checked like any; ids of archived cards stay taken', () => {
  const { ws, b } = seeded();
  const old = structuredClone(ws);
  assert.deepEqual(checkWorkspace(structuredClone(old)), old);
  applyOp(b, { kind: 'archiveCard', cardId: 'beta0001' });
  assert.doesNotThrow(() => checkWorkspace(structuredClone(ws)));
  const bad = structuredClone(ws);
  (bad.boards[0].archived![0] as unknown as Record<string, unknown>).title = 7;
  assert.throws(() => checkWorkspace(bad), /Not a Buildplan workspace/);
  assert.throws(() => applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Twin', id: 'beta0001' }), /taken/);
});

test('the store keeps an archived card\'s files, and deletes them with the card for good', () => {
  const w = store.createWorkspace('Files');
  const b = store.createBoard(w.id, 'Board');
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: 'With a file', id: 'file0001' });
  const { attachment } = store.attachFile(w.id, b.id, 'file0001', PNG, 'shot.png', 'image/png');
  const path = store.fileIn(w.id, attachment.id);
  store.changeBoard(w.id, b.id, { kind: 'archiveCard', cardId: 'file0001' });
  assert.ok(existsSync(path), 'archived: the file stays');
  assert.equal(store.readAttachment(w.id, b.id, 'file0001', attachment.id).bytes.length, PNG.length, 'and is served (a cover asked for while a Restore is on its way)');
  store.changeBoard(w.id, b.id, { kind: 'restoreCard', cardId: 'file0001' });
  store.changeBoard(w.id, b.id, { kind: 'archiveCard', cardId: 'file0001' });
  store.changeBoard(w.id, b.id, { kind: 'deleteCard', cardId: 'file0001' });
  assert.ok(!existsSync(path), 'deleted for good: the file goes');
});

test('quick edits are the card op: labels, due date and who from the card, each said in its activity', () => {
  const { b, alta } = seeded();
  const media = b.labels.find((l) => l.name === 'Media')!.id;
  const feat = b.labels.find((l) => l.name === 'Feature')!.id;
  applyLogged(b, { kind: 'card', cardId: 'alfa0001', labelIds: [alta, feat] }, 'Alessio');
  applyLogged(b, { kind: 'card', cardId: 'alfa0001', labelIds: [media, feat] }, 'Alessio'); // a priority replaces the other
  applyLogged(b, { kind: 'card', cardId: 'alfa0001', due: '2027-02-01' }, 'Alessio');
  applyLogged(b, { kind: 'card', cardId: 'alfa0001', due: null }, 'Alessio');
  applyLogged(b, { kind: 'card', cardId: 'alfa0001', who: 'Hodaya' }, 'Alessio');
  applyLogged(b, { kind: 'card', cardId: 'alfa0001', who: null }, 'Alessio');
  assert.deepEqual(b.cards.find((c) => c.id === 'alfa0001')!.activity!.map((a) => a.text), [
    'set priority Alta, added label Feature', 'set priority Media', 'set the due date to 1 Feb 2027', 'removed the due date', 'gave it to Hodaya', 'took it off Hodaya',
  ]);
});

test('a batch is all or nothing, each change logged; undoOps puts the cards back in one go, places included', () => {
  const { b, coda, corso, alta } = seeded();
  const was = structuredClone(b);
  const ids = ['alfa0001', 'gamm0001'];
  const fwd: Op = { kind: 'batch', ops: ids.map((id): Op => ({ kind: 'card', cardId: id, columnId: corso })) };
  const after = structuredClone(b);
  applyOp(after, fwd);
  applyLogged(b, fwd, 'Alessio');
  assert.deepEqual(titles(b, coda), ['Beta']);
  assert.deepEqual(titles(b, corso), ['Delta', 'Alfa', 'Gamma']);
  assert.equal(b.cards.find((c) => c.id === 'alfa0001')!.activity!.at(-1)!.text, 'moved from In coda to In corso');
  applyLogged(b, { kind: 'batch', ops: undoOps(b, undoOf(was, after, ids)) }, 'Alessio');
  assert.deepEqual(titles(b, coda), ['Alfa', 'Beta', 'Gamma']);
  assert.deepEqual(titles(b, corso), ['Delta']);

  // Labels, who, due and archive on several at once, then undone: every field and place as it was.
  const snap = structuredClone(b);
  const all = ['alfa0001', 'beta0001', 'gamm0001'];
  const ops: Op[] = [
    ...all.map((id): Op => ({ kind: 'card', cardId: id, labelIds: [alta], who: 'Lorenzo', due: '2027-03-01' })),
    { kind: 'archiveCard', cardId: 'beta0001' }, { kind: 'archiveCard', cardId: 'alfa0001' },
  ];
  const mid = structuredClone(b);
  applyOp(mid, { kind: 'batch', ops });
  applyOp(b, { kind: 'batch', ops });
  assert.deepEqual(titles(b, coda), ['Gamma']);
  applyOp(b, { kind: 'batch', ops: undoOps(b, undoOf(snap, mid, all)) });
  const strip = (x: Board) => x.cards.map(({ activity: _, ...c }) => c).sort((p, q) => p.id.localeCompare(q.id));
  assert.deepEqual(strip(b), strip(snap));
  assert.equal(b.archived, undefined);

  // One bad change: nothing of the batch is kept.
  const keep = JSON.stringify(b);
  assert.throws(() => applyLogged(b, { kind: 'batch', ops: [{ kind: 'card', cardId: 'alfa0001', who: 'X' }, { kind: 'card', cardId: 'nope0001', who: 'Y' }] }, 'Alessio'), /No card/);
  assert.equal(JSON.stringify(b), keep);
  // Only card changes, archive and restore; never empty, never nested.
  assert.throws(() => applyOp(b, { kind: 'batch', ops: [] }), /A batch is 1 to/);
  assert.throws(() => applyOp(b, { kind: 'batch', ops: [{ kind: 'deleteCard', cardId: 'alfa0001' }] }), /A batch is 1 to/);
  assert.throws(() => applyOp(b, { kind: 'batch', ops: [{ kind: 'batch', ops: [] }] as unknown as Op[] }), /A batch is 1 to/);
  assert.equal(JSON.stringify(b), keep);
});

test('the store takes a batch in one write, as one request would', () => {
  const w = store.createWorkspace('Batch');
  const b = store.createBoard(w.id, 'Board');
  for (const id of ['bat00001', 'bat00002']) store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: id, id });
  const saved = store.changeBoard(w.id, b.id, { kind: 'batch', ops: [{ kind: 'card', cardId: 'bat00001', who: 'Ada' }, { kind: 'archiveCard', cardId: 'bat00002' }] });
  assert.equal(saved.cards.find((c) => c.id === 'bat00001')!.who, 'Ada');
  assert.deepEqual(store.readWorkspace(w.id)!.boards[0].archived!.map((c) => c.id), ['bat00002']);
});

test('MCP: archive_card and restore_card, by id, as the agent; find_card lists archived cards; no tool deletes one', () => {
  const r = (name: string, args: object) => callTool(name, args, { agent: 'codex', client: 'codex-mcp-client' });
  const ok = (name: string, args: object) => { const x = r(name, args); assert.ok(!x.isError, x.content[0].text); return x.content[0].text; };
  const no = (name: string, args: object) => { const x = r(name, args); assert.equal(x.isError, true, x.content[0].text); return x.content[0].text; };
  ok('create_board', { workspace: 'Agenti', board: 'Tool' });
  ok('create_card', { board: 'Tool', column: 'In coda', title: 'Da archiviare' });
  const id = /\[([a-z0-9]+)\]/.exec(ok('find_card', { title: 'Da archiviare' }))![1];
  assert.match(ok('archive_card', { card: id }), /^Archived TOO-\d+ «Da archiviare» \[\w+\] archived from In coda on Tool\. restore_card puts it back\.$/);
  assert.match(ok('find_card', { title: 'archiviare' }), /archived from In coda/);
  assert.match(ok('get_board', { board: 'Tool' }), /Archived: 1 card/);
  assert.match(no('update_card', { card: id, title: 'x' }), /is archived: restore_card puts it back/);
  assert.match(no('archive_card', { card: id }), /is archived/);
  assert.match(ok('restore_card', { card: id }), /^Restored TOO-\d+ «Da archiviare» \[\w+\] in In coda on Tool\.$/);
  assert.match(no('restore_card', { card: id }), /on its board, not archived/);
  const w = store.listWorkspaces().find((x) => x.name === 'Agenti')!;
  const card = store.readWorkspace(w.id)!.boards[0].cards.find((c) => c.id === id)!;
  assert.deepEqual(card.activity!.slice(-2).map((a) => [a.by, a.text, a.agent]), [['Codex', 'archived the card from In coda', 'codex'], ['Codex', 'restored the card to In coda', 'codex']]);
  assert.ok(!Object.keys(TOOLS).some((n) => /delete/.test(n)), 'no delete tool');
});
