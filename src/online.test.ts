// Online shares (src/online.ts): a sealed file opens only with its key and says nothing without it; a wrong key fails
// cleanly; "What changed" says each kind's changes in plain sentences, in the share's language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOp, newBoard, newWorkspace, type Board, type Workspace } from './model.ts';
import { buildShare, buildViews, linkData, type BundleShare, type Share, type ViewKind } from './share.ts';
import { WrongKey, diffShare, mayNotOpenYet, newKey, newShareId, seal, shareHash, unseal } from './online.ts';

/** A board whose every name is a SECRET word: none may show in a sealed file. */
function seeded() {
  const ws = newWorkspace('SECRETCLIENT Rossi');
  const b: Board = newBoard('SECRETBOARD prenotazioni');
  ws.boards.push(b);
  applyOp(b, { kind: 'start', start: '2027-01-11' });
  applyOp(b, { kind: 'addLabel', name: 'SECRETPHASE', color: '#0ea5e9', group: 'phase', id: 'phase001' });
  const col = b.columns[1].id;
  applyOp(b, { kind: 'addCard', columnId: col, title: 'SECRETCARD Login', id: 'card0001' });
  applyOp(b, { kind: 'card', cardId: 'card0001', hours: 8, days: 3, labelIds: ['phase001'], description: 'SECRETTEXT what the client reads.' });
  applyOp(b, { kind: 'addCard', columnId: col, title: 'Calendario', id: 'card0002' });
  applyOp(b, { kind: 'card', cardId: 'card0002', hours: 12, days: 4, dependsOn: ['card0001'] });
  applyOp(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Testi del cliente', id: 'card0003' });
  applyOp(b, { kind: 'card', cardId: 'card0003', days: 2 });
  applyOp(b, { kind: 'addChecklist', cardId: 'card0001', title: 'Passi', id: 'list0001' });
  applyOp(b, { kind: 'addItem', cardId: 'card0001', checklistId: 'list0001', text: 'Google', id: 'item0001' });
  applyOp(b, { kind: 'addItem', cardId: 'card0001', checklistId: 'list0001', text: 'Email', id: 'item0002' });
  return { ws, b };
}
const opts = (b: Board, lang: 'en' | 'it' = 'en') => ({ today: '2026-12-17', start: b.start!, lang, withBoard: true, dashboard: b.views.find((v) => v.type === 'dashboard') });
const share = (kind: ViewKind, ws: Workspace, b: Board, lang: 'en' | 'it' = 'en') => linkData(buildShare(kind, ws, b, opts(b, lang)));
/** The same board after `fn`. */
const after = (ws: Workspace, fn: (b: Board) => void) => { const w = structuredClone(ws); fn(w.boards[0]); return w; };

test('a sealed share opens with its key, whole, and checked', async () => {
  const { ws, b } = seeded();
  const key = newKey();
  const s = share('plan', ws, b);
  const file = await seal({ share: s, history: [{ at: '2026-12-17T10:00:00.000Z', changes: [] }] }, key);
  assert.equal(file.v, 1);
  const back = await unseal(JSON.parse(JSON.stringify(file)), key);
  assert.deepEqual(back.share, s);
  assert.deepEqual(back.history, [{ at: '2026-12-17T10:00:00.000Z', changes: [] }]);
  assert.match(newShareId(), /^[0-9a-f]{32}$/);
  assert.notEqual(newKey(), key);
  // A new IV each time: the same share sealed twice is two different files.
  assert.notEqual((await seal(back, key)).data, (await seal(back, key)).data);
});

test('a wrong key, a broken key or a changed file fails cleanly, as WrongKey', async () => {
  const { ws, b } = seeded();
  const file = await seal({ share: share('board', ws, b), history: [] }, newKey());
  await assert.rejects(unseal(file, newKey()), WrongKey);
  await assert.rejects(unseal(file, 'not-a-key'), WrongKey);
  await assert.rejects(unseal(file, ''), WrongKey);
  const key = newKey();
  const good = await seal({ share: share('board', ws, b), history: [] }, key);
  const flipped = { ...good, data: (good.data[0] === 'A' ? 'B' : 'A') + good.data.slice(1) };
  await assert.rejects(unseal(flipped, key), WrongKey);
  await assert.rejects(unseal({ v: 2 }, key), /Not a Buildplan share/);
});

test('the sealed file holds none of the board\'s words, in any kind', async () => {
  const { ws, b } = seeded();
  for (const kind of ['plan', 'proposal', 'gantt', 'board', 'dashboard'] as ViewKind[]) {
    const s = share(kind, ws, b);
    assert.ok(JSON.stringify(s).includes('SECRET'), `${kind}: the share itself does name the board`);
    const text = JSON.stringify(await seal({ share: s, history: [{ at: '2026-12-17T10:00:00.000Z', changes: ['Added SECRETCARD Login'] }] }, newKey()));
    assert.ok(!/secret|rossi|login|calendario|prenotazioni/i.test(text), `${kind}: a word of the board in the sealed file`);
    assert.deepEqual(Object.keys(JSON.parse(text)), ['v', 'iv', 'data']);
  }
});

test('the hash leaves the day out: a share only a day older is the same version', async () => {
  const { ws, b } = seeded();
  const s = share('plan', ws, b);
  assert.equal(await shareHash(s), await shareHash({ ...s, date: '2026-12-18' }));
  const w = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0002', days: 6 }));
  assert.notEqual(await shareHash(s), await shareHash(share('plan', w, w.boards[0])));
});

test('what changed in a plan: the delivery, an activity\'s dates, added and removed, in its language', () => {
  const { ws, b } = seeded();
  const later = after(ws, (x) => {
    applyOp(x, { kind: 'card', cardId: 'card0002', days: 6 });
    applyOp(x, { kind: 'addCard', columnId: x.columns[1].id, title: 'Login con Google', id: 'card0009' });
    applyOp(x, { kind: 'card', cardId: 'card0009', hours: 2, days: 1 });
    applyOp(x, { kind: 'deleteCard', cardId: 'card0003' });
  });
  const en = diffShare(share('plan', ws, b), share('plan', later, later.boards[0]));
  assert.deepEqual(en, [
    'Delivery moved from 19 Jan to 21 Jan',
    'Added Login con Google',
    '1 activity removed',
    'Calendario: 14 Jan to 21 Jan, was 14 Jan to 19 Jan',
  ]);
  const it = diffShare(share('plan', ws, b, 'it'), share('plan', later, later.boards[0], 'it'));
  assert.deepEqual(it, [
    'Consegna spostata dal 19 gen al 21 gen',
    'Aggiunto: Login con Google',
    '1 attività tolta',
    'Calendario: dal 14 gen al 21 gen, prima dal 14 gen al 19 gen',
  ]);
  const moved = after(ws, (x) => applyOp(x, { kind: 'start', start: '2027-01-18' }));
  assert.equal(diffShare(share('plan', ws, b), share('plan', moved, moved.boards[0]))[0], 'Start moved from 11 Jan to 18 Jan');
  assert.equal(diffShare(share('plan', ws, b, 'it'), share('plan', moved, moved.boards[0], 'it'))[0], 'Inizio spostato dall\'11 gen al 18 gen');
  assert.deepEqual(diffShare(share('plan', ws, b), share('plan', ws, b)), [], 'nothing changed: nothing said');
  // A removed activity is counted, never named: its title must not stay online in "What changed".
  const fewer = after(ws, (x) => { applyOp(x, { kind: 'deleteCard', cardId: 'card0003' }); applyOp(x, { kind: 'deleteCard', cardId: 'card0002' }); });
  const gone = [...diffShare(share('plan', ws, b), share('plan', fewer, fewer.boards[0])), ...diffShare(share('plan', ws, b, 'it'), share('plan', fewer, fewer.boards[0], 'it'))];
  assert.ok(gone.includes('2 activities removed') && gone.includes('2 attività tolte'), gone.join(' / '));
  assert.ok(!gone.some((t) => /Testi|Calendario/.test(t)), gone.join(' / '));
});

test('what changed in a proposal (Italian): the price', () => {
  const { ws, b } = seeded();
  const later = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0001', hours: 10 }));
  assert.deepEqual(diffShare(share('proposal', ws, b), share('proposal', later, later.boards[0])), ['Prezzo: 1.210,00 €, prima 1.100,00 €']);
});

test('what changed in a Gantt: an activity\'s days, and the delivery when it moves', () => {
  const { ws, b } = seeded();
  const later = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0003', days: 5 }));
  assert.deepEqual(diffShare(share('gantt', ws, b), share('gantt', later, later.boards[0])), ['Testi del cliente: 11 Jan to 15 Jan, was 11 Jan to 12 Jan']);
  const longer = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0003', days: 9 }));
  assert.deepEqual(diffShare(share('gantt', ws, b), share('gantt', longer, longer.boards[0])), ['Delivery moved from 19 Jan to 21 Jan', 'Testi del cliente: 11 Jan to 21 Jan, was 11 Jan to 12 Jan']);
});

test('what changed on a board: a card moved column, added, removed', () => {
  const { ws, b } = seeded();
  const later = after(ws, (x) => {
    applyOp(x, { kind: 'card', cardId: 'card0001', columnId: x.columns[2].id });
    applyOp(x, { kind: 'addCard', columnId: x.columns[0].id, title: 'Pagamenti', id: 'card0009' });
    applyOp(x, { kind: 'deleteCard', cardId: 'card0003' });
  });
  const [from, to, first] = [b.columns[1].name, b.columns[2].name, b.columns[0].name];
  assert.deepEqual(diffShare(share('board', ws, b), share('board', later, later.boards[0])), [`SECRETCARD Login moved from ${from} to ${to}`, `Added Pagamenti to ${first}`, '1 card removed']);
});

test('what changed on a Dashboard: the cards and the steps done; anything else, said in one line', () => {
  const { ws, b } = seeded();
  const later = after(ws, (x) => {
    applyOp(x, { kind: 'item', cardId: 'card0001', checklistId: 'list0001', itemId: 'item0001', done: true });
    applyOp(x, { kind: 'addCard', columnId: x.columns[0].id, title: 'Pagamenti', id: 'card0009' });
  });
  const got = diffShare(share('dashboard', ws, b), share('dashboard', later, later.boards[0]));
  assert.deepEqual(got, ['Cards: 4, was 3', 'Steps done: 1 of 2, was 0 of 2']);
  const renamed = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0001', description: 'Another first paragraph.' }));
  assert.deepEqual(diffShare(share('plan', ws, b), share('plan', renamed, renamed.boards[0])), ['Other details updated']);
});

test('a long list of changes ends with "and N more"', () => {
  const { ws, b } = seeded();
  const later = after(ws, (x) => { for (let i = 0; i < 20; i++) applyOp(x, { kind: 'addCard', columnId: x.columns[0].id, title: `Nuova ${i}`, id: `new${String(i).padStart(5, '0')}` }); });
  const got = diffShare(share('board', ws, b), share('board', later, later.boards[0]));
  assert.equal(got.length, 12);
  assert.equal(got[11], 'And 9 more changes');
});

// ---------- Phase 15: a bundle online ----------

const bundle = (ws: Workspace, b: Board, lang: 'en' | 'it' = 'en', prices = false) => linkData(buildViews(['plan', 'board', 'gantt'], ws, b, { ...opts(b, lang), prices })) as BundleShare;

test('a bundle seals and opens whole, each view checked; the file says nothing of the board', async () => {
  const { ws, b } = seeded();
  const key = newKey();
  const s = bundle(ws, b, 'en', true);
  const file = await seal({ share: s, history: [{ at: '2026-12-17T10:00:00.000Z', changes: [] }] }, key);
  assert.ok(!/secret|rossi|login|calendario|prenotazioni/i.test(JSON.stringify(file)));
  const back = await unseal(JSON.parse(JSON.stringify(file)), key);
  assert.deepEqual(back.share, s);
  assert.equal(back.share.kind === 'bundle' && back.share.views.length, 3);
  await assert.rejects(unseal(file, newKey()), WrongKey);
});

test('what changed in a bundle: each view\'s lines after its name; a day later and nothing else, the same version', async () => {
  const { ws, b } = seeded();
  const later = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0002', days: 6 }));
  assert.deepEqual(diffShare(bundle(ws, b), bundle(later, later.boards[0])), [
    'Plan + Timeline · Delivery moved from 19 Jan to 21 Jan', 'Plan + Timeline · Calendario: 14 Jan to 21 Jan, was 14 Jan to 19 Jan',
  ], 'a change two views say alike: once, after both names');
  const moved = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0001', columnId: x.columns[2].id }));
  assert.deepEqual(diffShare(bundle(ws, b), bundle(moved, moved.boards[0])), ['Plan · Other details updated', `Board · SECRETCARD Login moved from ${b.columns[1].name} to ${b.columns[2].name}`], 'each view its own line: the plan\'s next steps changed too');
  const it = diffShare(bundle(ws, b, 'it'), bundle(later, later.boards[0], 'it'));
  assert.equal(it[0], 'Piano di lavoro · Consegna spostata dal 19 gen al 21 gen', 'the plan in Italian, the timeline in English: two lines');
  const s = bundle(ws, b);
  const dayAfter = { ...s, date: '2026-12-18', views: s.views.map((v) => ({ ...v, date: '2026-12-18' })) };
  assert.equal(await shareHash(s), await shareHash(dayAfter), 'its views\' days left out too');
  assert.deepEqual(diffShare(s, dayAfter), []);
  assert.notEqual(await shareHash(s), await shareHash(bundle(later, later.boards[0])));
});

test('PR #35 review, findings 3 and 4: a Gantt bar that becomes done is said; a share from before `done` says nothing of it', () => {
  const { ws, b } = seeded();
  const staging = (x: Board) => x.columns.find((c) => c.name === 'Staging')!.id;
  const done = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0001', columnId: staging(x) }));
  const was = share('gantt', ws, b), now = share('gantt', done, done.boards[0]);
  assert.deepEqual(diffShare(was, now), ['SECRETCARD Login is done']);
  assert.deepEqual(diffShare(now, was), ['Other details updated'], 'back to not done: no sentence of its own');
  // a share published before bars carried `done`: the field appearing is not a change, alone or beside a real one
  const old = <T extends Share>(s: T): T => (s.kind === 'gantt' ? { ...s, phases: s.phases.map((f) => ({ ...f, bars: f.bars.map(({ done: _, ...bar }) => bar) })) } : s);
  assert.deepEqual(diffShare(old(was), was), []);
  assert.deepEqual(diffShare(old(was), now), [], 'done already when the field came: not said either');
  const longer = after(ws, (x) => applyOp(x, { kind: 'card', cardId: 'card0003', days: 5 }));
  assert.deepEqual(diffShare(old(was), share('gantt', longer, longer.boards[0])), ['Testi del cliente: 11 Jan to 15 Jan, was 11 Jan to 12 Jan']);
  // in a bundle too
  const views = (w: Workspace, o = false) => { const s = linkData(buildViews(['gantt', 'board'], w, w.boards[0], opts(w.boards[0]))); return o && s.kind === 'bundle' ? { ...s, views: s.views.map(old) } : s; };
  assert.deepEqual(diffShare(views(ws, true), views(ws)), []);
  assert.ok(diffShare(views(ws), views(done)).includes('Timeline · SECRETCARD Login is done'));
});

test('a new share may not open yet for ten minutes: the dialog asks the site before giving its link; one stopping is not waited for', () => {
  const created = '2026-12-22T22:02:00.000Z', at = Date.parse(created);
  assert.equal(mayNotOpenYet({ created }, at + 37_000), true);
  assert.equal(mayNotOpenYet({ created }, at + 11 * 60_000), false);
  assert.equal(mayNotOpenYet({ created, stopping: true }, at + 37_000), false);
});
