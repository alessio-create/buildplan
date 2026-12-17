// The publisher of online shares (server/shares.ts), against a local git repo standing in for buildplan-shares: a share
// goes online sealed, under a random name, in a commit that says "update"; a change to its board adds a dated version
// with what changed; Stop sharing deletes it; the registry, which holds the keys, is never inside a workspace file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = mkdtempSync(join(tmpdir(), 'bp-shares-'));
const remote = join(home, 'remote.git');
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
// The stand-in for buildplan-shares: a bare repo with one first commit on main.
git(home, 'init', '-q', '--bare', '-b', 'main', remote);
const seed = join(home, 'seed');
git(home, 'clone', '-q', remote, seed);
git(seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'Start');
git(seed, 'push', '-q', 'origin', 'HEAD:main');

process.env.BUILDPLAN_HOME = join(home, 'bp');
process.env.BUILDPLAN_SHARES_REPO = remote;
const store = await import('../server/store.ts');
const shares = await import('../server/shares.ts');
const { unseal } = await import('./online.ts');

const ws = store.createWorkspace('SECRETCLIENT Rossi');
const board = store.createBoard(ws.id, 'SECRETBOARD prenotazioni');
store.changeBoard(ws.id, board.id, { kind: 'start', start: '2027-01-11' });
const col = board.columns[1].id;
store.changeBoard(ws.id, board.id, { kind: 'addCard', columnId: col, title: 'SECRETCARD Login', id: 'card0001' });
store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0001', hours: 8, days: 3, description: 'SECRETTEXT for the client.' });

/** Every word anyone can read in the remote: its files at every commit, its commit messages and authors. */
const everything = () => git(remote, 'log', '--all', '-p', '--format=%an %ae %s %b');
const fileIn = (id: string) => join(shares.CLONE, 's', `${id}.json`);

test('a share goes online sealed: random name, "update", nothing of the board readable; the key only in the registry', async () => {
  const made = await shares.createShare({ ws: ws.id, board: board.id, kind: 'plan', lang: 'en', withBoard: true });
  assert.equal(made.lastError, undefined);
  assert.match(made.link, /^https:\/\/alessio-create\.github\.io\/buildplan-shares\/#s=[0-9a-f]{32}&k=[A-Za-z0-9_-]{43}$/);
  const key = new URLSearchParams(made.link.split('#')[1]).get('k')!;
  assert.ok(git(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n').includes(`s/${made.id}.json`));
  assert.deepEqual(git(remote, 'log', '--format=%s', 'main').trim().split('\n'), ['update', 'Start']);
  assert.match(git(remote, 'log', '-1', '--format=%an <%ae>', 'main'), /^Alessio <265592666\+alessio-create@users\.noreply\.github\.com>/);
  assert.ok(!/secret|rossi|prenotazioni|login/i.test(everything()), 'a word of the board in the repo');
  const online = await unseal(JSON.parse(git(remote, 'show', `main:s/${made.id}.json`)), key);
  assert.equal(online.share.kind, 'plan');
  assert.equal(online.share.board, 'SECRETBOARD prenotazioni');
  assert.deepEqual(online.history.map((h) => h.changes), [[]]);

  // The registry: its own file beside the workspaces, never in one; no workspace file holds the id or the key.
  assert.equal(shares.REGISTRY, join(process.env.BUILDPLAN_HOME!, 'shares.json'));
  assert.ok(readFileSync(shares.REGISTRY, 'utf8').includes(key));
  const wsDir = join(process.env.BUILDPLAN_HOME!, 'workspaces');
  assert.ok(!shares.REGISTRY.startsWith(wsDir));
  for (const f of readdirSync(wsDir)) {
    const text = readFileSync(join(wsDir, f), 'utf8');
    assert.ok(!text.includes(key) && !text.includes(made.id), `${f} holds the share`);
  }
  assert.deepEqual(shares.listShares(ws.id, board.id).map((e) => e.id), [made.id]);
  assert.ok(!('key' in shares.listShares(ws.id, board.id)[0]));
});

test('a change to the board is a new version with what changed; nothing changed, nothing pushed', async () => {
  const [made] = shares.listShares(ws.id, board.id);
  const key = new URLSearchParams(made.link.split('#')[1]).get('k')!;
  const commits = () => git(remote, 'rev-list', '--count', 'main').trim();
  const before = commits();
  assert.equal((await shares.updateShare(made.id)).changed, false);
  assert.equal(commits(), before, 'nothing changed: no commit');
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0001', days: 5 });
  store.changeBoard(ws.id, board.id, { kind: 'addCard', columnId: col, title: 'SECRETCARD Calendario', id: 'card0002' });
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', hours: 4, days: 1 });
  const got = await shares.updateShare(made.id);
  assert.equal(got.changed, true);
  const online = await unseal(JSON.parse(git(remote, 'show', `main:s/${made.id}.json`)), key);
  assert.deepEqual(online.history[0].changes, ['Delivery moved from 13 Jan to 15 Jan', 'Added SECRETCARD Calendario', 'SECRETCARD Login: 11 Jan to 15 Jan, was 11 Jan to 13 Jan']);
  assert.equal(online.history.length, 2);
  assert.ok(!/secret/i.test(everything()));
});

test('a deleted board is said as the share\'s error, and Stop sharing deletes the file and the entry', async () => {
  const other = store.createBoard(ws.id, 'Other');
  const e = await shares.createShare({ ws: ws.id, board: other.id, kind: 'board', lang: 'en', withBoard: true });
  store.deleteBoard(ws.id, other.id);
  const after = await shares.updateShare(e.id);
  assert.match(after.lastError ?? '', /board was deleted/);
  assert.deepEqual(await shares.stopShare(e.id), { stopped: true });
  assert.ok(!git(remote, 'ls-tree', '-r', '--name-only', 'main').includes(e.id));
  assert.ok(!existsSync(fileIn(e.id)));
  assert.deepEqual(shares.listShares(ws.id, other.id), []);
  await assert.rejects(shares.updateShare(e.id), /No online share/);
});

test('a share is refused for a missing board, a kind it does not know, or a board with no Dashboard view', async () => {
  await assert.rejects(shares.createShare({ ws: ws.id, board: 'zzzz9999zz', kind: 'plan' }), /board was deleted/);
  await assert.rejects(shares.createShare({ ws: ws.id, board: board.id, kind: 'secret' }), /Not a kind/);
  await assert.rejects(shares.createShare({ ws: '../x', board: board.id, kind: 'plan' }), /Not a workspace/);
  await assert.rejects(shares.createShare({ ws: ws.id, board: board.id, kind: 'dashboard' }), /no Dashboard view/);
  assert.equal(shares.listShares(ws.id, board.id).length, 1);
});

test('offline: the error is kept on the share and the next round sends it', async () => {
  const [made] = shares.listShares(ws.id, board.id);
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 2 });
  git(shares.CLONE, 'remote', 'set-url', 'origin', join(home, 'nowhere.git'));
  const failed = await shares.updateShare(made.id);
  assert.ok(failed.lastError, 'the failure is said');
  assert.equal(failed.changed, false);
  git(shares.CLONE, 'remote', 'set-url', 'origin', remote);
  const back = await shares.updateShare(made.id);
  assert.equal(back.lastError, undefined);
  assert.equal(back.changed, true);
  await shares.stopShare(made.id);
  assert.deepEqual(shares.listShares(ws.id, board.id), []);
  assert.deepEqual(git(remote, 'ls-tree', '-r', '--name-only', 'main').trim(), '', 'no share left online');
});
