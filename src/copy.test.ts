// A new board from another (src/model.ts boardCopy, server/store.ts duplicateBoard), the Gantt and Document views and the
// board's start date (addView, view, start), and files written before them: they load, take the new views and keep a view
// or a label group of a kind this version does not know.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyLogged, applyOp, boardCopy, cardsIn, checkWorkspace, newBoard, type Board } from './model.ts';

const home = mkdtempSync(join(tmpdir(), 'bp-copy-'));
process.env.BUILDPLAN_HOME = home;
const store = await import('../server/store.ts');

/** A board with a bit of everything on its cards: labels, a dependency, checklists half ticked, a comment, a file. */
function full() {
  const b = newBoard('Sito Rossi');
  b.start = '2027-01-11';
  const lab = (n: string) => b.labels.find((l) => l.name === n)!.id;
  const col = (n: string) => b.columns.find((c) => c.name === n)!.id;
  applyOp(b, { kind: 'addCard', columnId: col('In coda'), title: 'Home', id: 'home1111' });
  applyOp(b, { kind: 'addCard', columnId: col('In coda'), title: 'Contatti', id: 'cont1111' });
  applyOp(b, { kind: 'addCard', columnId: col('In corso'), title: 'Logo', id: 'logo1111' });
  applyOp(b, { kind: 'card', cardId: 'home1111', labelIds: [lab('Alta'), lab('Feature')], hours: 6, days: 2, who: 'Giuseppe', due: '2027-01-20', description: 'La pagina' });
  applyOp(b, { kind: 'card', cardId: 'cont1111', dependsOn: ['home1111'] });
  applyOp(b, { kind: 'addChecklist', cardId: 'home1111', title: 'Sezioni', id: 'list1111' });
  applyOp(b, { kind: 'addItem', cardId: 'home1111', checklistId: 'list1111', text: 'Hero', id: 'item1111' });
  applyOp(b, { kind: 'item', cardId: 'home1111', checklistId: 'list1111', itemId: 'item1111', done: true, who: 'Hodaya', due: '2027-01-15' });
  applyOp(b, { kind: 'checklist', cardId: 'home1111', checklistId: 'list1111', hideDone: true });
  applyLogged(b, { kind: 'addComment', cardId: 'home1111', author: 'Alessio', text: 'Ok', id: 'comm1111' }, 'Alessio');
  applyOp(b, { kind: 'addAttachment', cardId: 'logo1111', id: 'file1111', name: 'logo.png', type: 'image/png', size: 10, by: 'Alessio' });
  applyOp(b, { kind: 'card', cardId: 'logo1111', cover: 'file1111' });
  applyOp(b, { kind: 'addView', name: 'Numbers', type: 'dashboard', id: 'dash1111' });
  applyOp(b, { kind: 'view', viewId: 'dash1111', filter: { labelIds: [lab('Alta')], columnIds: [col('In coda')], who: ['Giuseppe'] } });
  return b;
}
const allIds = (b: Board) => [b.id, ...b.columns, ...b.labels, ...b.views, ...b.views.flatMap((v) => v.widgets ?? []), ...b.cards,
  ...b.cards.flatMap((c) => [...c.checklists, ...c.checklists.flatMap((l) => l.items)])].map((x) => (typeof x === 'string' ? x : x.id));

test('a board made from another has its columns, labels and views (filters and tiles) under new ids, and no cards unasked', () => {
  const from = full();
  const was = structuredClone(from);
  const b = boardCopy(from, 'Sito Bianchi', false, 'Alessio');
  assert.deepEqual(from, was, 'the board copied from is never changed');
  assert.equal(b.name, 'Sito Bianchi');
  assert.equal(b.start, '2027-01-11');
  assert.deepEqual(b.cards, []);
  assert.deepEqual(b.columns.map((c) => [c.name, c.color]), from.columns.map((c) => [c.name, c.color]));
  assert.deepEqual(b.labels.map((l) => [l.name, l.color, l.group]), from.labels.map((l) => [l.name, l.color, l.group]));
  assert.deepEqual(b.views.map((v) => [v.name, v.type, v.widgets?.map((w) => w.kind)]), from.views.map((v) => [v.name, v.type, v.widgets?.map((w) => w.kind)]));
  const old = new Set(allIds(from));
  assert.ok(allIds(b).every((id) => !old.has(id)), 'every id is new');
  const dash = b.views.find((v) => v.type === 'dashboard')!;
  assert.deepEqual(dash.filter, { labelIds: [b.labels.find((l) => l.name === 'Alta')!.id], columnIds: [b.columns.find((c) => c.name === 'In coda')!.id], who: ['Giuseppe'] });
});

test('with its cards: new ids, same columns, order, fields, labels and waits; checklists unticked; no comments, files, cover or old activity', () => {
  const from = full();
  const b = boardCopy(from, 'Sito Bianchi', true, 'Alessio');
  const col = (bd: Board, n: string) => bd.columns.find((c) => c.name === n)!.id;
  assert.deepEqual(cardsIn(b, col(b, 'In coda')).map((c) => c.title), ['Home', 'Contatti']);
  assert.deepEqual(cardsIn(b, col(b, 'In corso')).map((c) => c.title), ['Logo']);
  const home = b.cards.find((c) => c.title === 'Home')!;
  const label = (bd: Board, id: string) => bd.labels.find((l) => l.id === id)!.name;
  assert.deepEqual(home.labelIds.map((id) => label(b, id)), ['Alta', 'Feature']);
  assert.deepEqual([home.hours, home.days, home.who, home.due, home.description], [6, 2, 'Giuseppe', '2027-01-20', 'La pagina']);
  assert.deepEqual(b.cards.find((c) => c.title === 'Contatti')!.dependsOn, [home.id]);
  assert.deepEqual(home.checklists.map((l) => [l.title, l.hideDone, l.items.map((i) => [i.text, i.done, i.who, i.due])]), [['Sezioni', undefined, [['Hero', false, 'Hodaya', '2027-01-15']]]]);
  assert.deepEqual(home.comments, []);
  const logo = b.cards.find((c) => c.title === 'Logo')!;
  assert.equal(logo.attachments, undefined);
  assert.equal(logo.cover, undefined);
  assert.deepEqual(b.cards.map((c) => c.activity!.map((a) => `${a.by}: ${a.text}`)), [0, 1, 2].map(() => ['Alessio: copied from «Sito Rossi»']));
  const old = new Set(allIds(from));
  assert.ok(allIds(b).every((id) => !old.has(id)), 'every id is new');
});

test('the store makes the copy right after its board, under the lock; the source on disk is untouched; bad asks are refused', () => {
  const w = store.createWorkspace('Copie');
  const src = store.createBoard(w.id, 'Sorgente');
  store.createBoard(w.id, 'Altro');
  store.changeBoard(w.id, src.id, { kind: 'addCard', columnId: src.columns[0].id, title: 'Una', id: 'unacard1' });
  const before = store.readWorkspace(w.id)!.boards[0];
  const copy = store.duplicateBoard(w.id, src.id, '  Copia  ', true, 'Alessio');
  const saved = store.readWorkspace(w.id)!;
  assert.deepEqual(saved.boards.map((b) => b.name), ['Sorgente', 'Copia', 'Altro']);
  assert.deepEqual(saved.boards[1], copy);
  assert.deepEqual(saved.boards[0], before);
  assert.equal(copy.cards[0].title, 'Una');
  assert.equal(store.duplicateBoard(w.id, src.id, 'Vuota', 'yes', undefined).cards.length, 0, 'cards only when asked with true');
  assert.throws(() => store.duplicateBoard(w.id, 'nothere1', 'X', true), store.NotFound);
  assert.throws(() => store.duplicateBoard(w.id, src.id, ' ', true), /1 to 120/);
  assert.throws(() => store.duplicateBoard('nothere1', src.id, 'X', true), store.NotFound);
});

test('a Gantt and a Document view are added, renamed and deleted like the others; only a Document has a language', () => {
  const b = newBoard('Plan');
  applyOp(b, { kind: 'addView', name: ' Gantt ', type: 'gantt', id: 'gantt111' });
  applyOp(b, { kind: 'addView', name: 'Piano', type: 'document', id: 'docu1111' });
  assert.deepEqual(b.views.slice(1), [{ id: 'gantt111', name: 'Gantt', type: 'gantt', filter: {} }, { id: 'docu1111', name: 'Piano', type: 'document', filter: {} }]);
  applyOp(b, { kind: 'view', viewId: 'docu1111', lang: 'it' });
  assert.equal(b.views[2].lang, 'it');
  applyOp(b, { kind: 'view', viewId: 'docu1111', lang: 'en' });
  assert.equal(b.views[2].lang, undefined, 'English is the default: nothing kept');
  const same = structuredClone(b);
  assert.throws(() => applyOp(b, { kind: 'view', viewId: 'gantt111', name: 'X', lang: 'it' }), /Only a Document has a language/);
  assert.throws(() => applyOp(b, { kind: 'view', viewId: 'docu1111', lang: 'fr' as 'it' }), /Only a Document has a language/);
  assert.throws(() => applyOp(b, { kind: 'view', viewId: 'docu1111', widgets: [] }), /Only a Dashboard/);
  assert.throws(() => applyOp(b, { kind: 'addView', name: 'L', type: 'list' as 'kanban' }), /Kanban, a Dashboard, a Gantt or a Document/);
  assert.deepEqual(b, same, 'a refusal changes nothing');
  applyOp(b, { kind: 'deleteView', viewId: 'gantt111' });
  applyOp(b, { kind: 'deleteView', viewId: 'docu1111' });
  assert.equal(b.views.length, 1);
});

test('the board\'s start date: set to a day that exists, cleared with null; never on a card\'s activity', () => {
  const b = newBoard('Start');
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'A', id: 'carda111' });
  applyLogged(b, { kind: 'start', start: '2027-01-11' }, 'Alessio');
  assert.equal(b.start, '2027-01-11');
  assert.equal(b.cards[0].activity, undefined, 'said on no card');
  assert.throws(() => applyOp(b, { kind: 'start', start: '2027-02-30' }), /a day that exists/);
  applyOp(b, { kind: 'start', start: null });
  assert.equal('start' in b, false);
});

// A workspace as Buildplan 0.1.0 wrote it: no Gantt or Document view, no phase label, an itemToCard description.
const OLD = {
  id: 'oldws0001', name: 'Studio Vecchio', color: '#3b82f6', rate: 55, payments: [30, 40, 30],
  boards: [{
    id: 'oldboard01', name: 'App', start: '2026-12-21',
    columns: [{ id: 'oldcol0001', name: 'In coda', color: '#94a3b8' }],
    labels: [{ id: 'oldlab0001', name: 'Alta', color: '#ef4444', group: 'priority' }, { id: 'oldlab0002', name: 'Prodotto mio', color: '#a3e635', group: 'other' }],
    cards: [{
      id: 'oldcard001', columnId: 'oldcol0001', order: 0, title: 'Login', description: 'From the checklist «A» of «B»', labelIds: ['oldlab0001', 'oldlab0002'],
      dependsOn: [], checklists: [], comments: [], createdAt: '2026-12-16T10:00:00.000Z',
    }],
    views: [{ id: 'oldview001', name: 'Kanban', type: 'kanban', filter: {} }, { id: 'oldview002', name: 'Dashboard', type: 'dashboard', filter: { labelIds: ['oldlab0002'] }, widgets: [{ id: 'oldtile001', kind: 'total', by: 'column', measure: 'hours' }] }],
  }],
};

test('a file from 0.1.0 loads, keeps a colour outside the palette, takes the new views, a phase label and a start, and its labels change', () => {
  mkdirSync(join(home, 'workspaces'), { recursive: true });
  const file = join(home, 'workspaces', 'oldws0001.json');
  writeFileSync(file, JSON.stringify(OLD));
  const w = store.readWorkspace('oldws0001')!;
  assert.deepEqual(w, OLD);
  store.changeBoard('oldws0001', 'oldboard01', { kind: 'addView', name: 'Gantt', type: 'gantt', id: 'newgant001' });
  store.changeBoard('oldws0001', 'oldboard01', { kind: 'addView', name: 'Plan', type: 'document', id: 'newdocu001' });
  store.changeBoard('oldws0001', 'oldboard01', { kind: 'addLabel', name: 'Analisi', color: '#0ea5e9', group: 'phase', id: 'newphas001' });
  store.changeBoard('oldws0001', 'oldboard01', { kind: 'start', start: '2027-01-11' });
  store.changeBoard('oldws0001', 'oldboard01', { kind: 'label', labelId: 'oldlab0002', name: 'Mio' }); // its colour, not in the palette, is kept
  store.changeBoard('oldws0001', 'oldboard01', { kind: 'deleteLabel', labelId: 'oldlab0001' });
  const b = store.readWorkspace('oldws0001')!.boards[0];
  assert.deepEqual(b.views.map((v) => v.type), ['kanban', 'dashboard', 'gantt', 'document']);
  assert.equal(b.start, '2027-01-11');
  assert.deepEqual(b.labels, [{ id: 'oldlab0002', name: 'Mio', color: '#a3e635', group: 'other' }, { id: 'newphas001', name: 'Analisi', color: '#0ea5e9', group: 'phase' }]);
  assert.deepEqual(b.cards[0].labelIds, ['oldlab0002']);
  assert.equal(b.cards[0].description, 'From the checklist «A» of «B»', 'old text is the person\'s now: never rewritten');
  assert.deepEqual(b.views[1].filter, { labelIds: ['oldlab0002'] });
});

test('a view or a label group of a kind a newer Buildplan made loads and is kept on save; a malformed one is still refused', () => {
  const newer = structuredClone(OLD);
  newer.boards[0].views.push({ id: 'timeline01', name: 'Timeline', type: 'timeline', filter: {} });
  newer.boards[0].labels.push({ id: 'milestone1', name: 'Milestone', color: '#3b82f6', group: 'milestone' });
  writeFileSync(join(home, 'workspaces', 'oldws0001.json'), JSON.stringify(newer));
  store.renameBoard('oldws0001', 'oldboard01', 'App 2');
  const saved = JSON.parse(readFileSync(join(home, 'workspaces', 'oldws0001.json'), 'utf8'));
  assert.deepEqual(saved.boards[0].views.at(-1), { id: 'timeline01', name: 'Timeline', type: 'timeline', filter: {} });
  assert.equal(saved.boards[0].labels.at(-1).group, 'milestone');
  for (const type of ['', 'Kanban', 'a b', 42]) {
    const bad = structuredClone(OLD) as { boards: { views: { type: unknown }[] }[] };
    bad.boards[0].views[0].type = type;
    assert.throws(() => checkWorkspace(bad), /Not a Buildplan workspace/, String(type));
  }
});
