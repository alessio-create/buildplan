// The publisher of online shares (server/shares.ts), against a local git repo standing in for buildplan-shares: a share
// goes online sealed, under a random name, in a commit that says "update"; a change to its board adds a dated version
// with what changed; Stop sharing deletes it, and the repo keeps no history (one commit, force-pushed); the registry,
// which holds the keys, is never inside a workspace file. Git runs with a foreign global identity (GIT_CONFIG_GLOBAL):
// none of it may reach the repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const home = mkdtempSync(join(tmpdir(), 'bp-shares-'));
const slash = (p: string) => p.replace(/\\/g, '/');
process.env.GIT_CONFIG_GLOBAL = join(home, 'global.gitconfig');
writeFileSync(process.env.GIT_CONFIG_GLOBAL, '[user]\n\tname = Foreign Person\n\temail = foreign@example.com\n');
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
const LOCK = join(process.env.BUILDPLAN_HOME, 'shares.lock');
const NOREPLY = 'Alessio <265592666+alessio-create@users.noreply.github.com>';

const ws = store.createWorkspace('SECRETCLIENT Rossi');
const board = store.createBoard(ws.id, 'SECRETBOARD prenotazioni');
store.changeBoard(ws.id, board.id, { kind: 'start', start: '2027-01-11' });
const col = board.columns[1].id;
store.changeBoard(ws.id, board.id, { kind: 'addCard', columnId: col, title: 'SECRETCARD Login', id: 'card0001' });
store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0001', hours: 8, days: 3, description: 'SECRETTEXT for the client.' });

/** Every word anyone can read in the remote: its files at every commit, its commit messages and authors. */
const everything = () => git(remote, 'log', '--all', '-p', '--format=%an %ae %cn %ce %s %b');
const fileIn = (id: string) => join(shares.CLONE, 's', `${id}.json`);
const files = () => git(remote, 'ls-tree', '-r', '--name-only', 'main').trim().split('\n').filter(Boolean);
const commits = () => Number(git(remote, 'rev-list', '--all', '--count').trim());
const registry = () => JSON.parse(readFileSync(shares.REGISTRY, 'utf8')) as { id: string; stopped?: string; note?: string; lastError?: string }[];
/** A pre-push hook in the publisher's clone, run once: `body` is shell. */
function hookOnce(body: string) {
  const mark = slash(join(home, `hook-${Date.now()}`));
  mkdirSync(join(shares.CLONE, '.git', 'hooks'), { recursive: true });
  writeFileSync(join(shares.CLONE, '.git', 'hooks', 'pre-push'), `#!/bin/sh\nunset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE\n[ -f "${mark}" ] && exit 0\ntouch "${mark}"\n${body}\n`);
}
const unhook = () => rmSync(join(shares.CLONE, '.git', 'hooks', 'pre-push'), { force: true });

test('a share goes online sealed: random name, "update", nothing of the board readable; the key only in the registry', async () => {
  const made = await shares.createShare({ ws: ws.id, board: board.id, kind: 'plan', lang: 'en', withBoard: true });
  assert.equal(made.lastError, undefined);
  assert.match(made.link, /^https:\/\/alessio-create\.github\.io\/buildplan-shares\/#s=[0-9a-f]{32}&k=[A-Za-z0-9_-]{43}$/);
  const key = new URLSearchParams(made.link.split('#')[1]).get('k')!;
  assert.ok(files().includes(`s/${made.id}.json`));
  assert.deepEqual(git(remote, 'log', '--format=%s', 'main').trim().split('\n'), ['update'], 'one commit: no history');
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
  const tip = () => git(remote, 'rev-parse', 'main').trim();
  const before = tip();
  assert.equal((await shares.updateShare(made.id)).changed, false);
  assert.equal(tip(), before, 'nothing changed: no commit');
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

test('finding 1: Stop sharing leaves no older version anywhere: the remote holds one commit and no blob of the file', async () => {
  const e = await shares.createShare({ ws: ws.id, board: board.id, kind: 'gantt', lang: 'en', withBoard: true });
  const blobs = [git(remote, 'rev-parse', `main:s/${e.id}.json`).trim()];
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 3 });
  assert.equal((await shares.updateShare(e.id)).changed, true);
  blobs.push(git(remote, 'rev-parse', `main:s/${e.id}.json`).trim());
  assert.deepEqual(await shares.stopShare(e.id), { stopped: true });
  assert.equal(git(remote, 'log', '--all', '--format=%H').trim().split('\n').length, 1, 'git log --all: exactly one commit');
  const reachable = git(remote, 'rev-list', '--all', '--objects');
  for (const b of blobs) assert.ok(!reachable.includes(b), `a version of the stopped file is still in the repo (${b})`);
  assert.ok(!reachable.includes(e.id));
  assert.ok(!existsSync(fileIn(e.id)));
  // A second publish: still one commit.
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 4 });
  const [plan] = shares.listShares(ws.id, board.id);
  assert.equal((await shares.updateShare(plan.id)).changed, true);
  assert.equal(commits(), 1, 'after a second publish');
  assert.ok(files().includes('README.md') && files().includes('.nojekyll') && files().includes('LICENSE'));
  assert.match(git(remote, 'show', 'main:README.md'), /only the current files/);
});

test('finding 2: every commit is the noreply author and committer, whatever the global identity, even after a refused push', async () => {
  assert.equal(git(home, 'config', '--global', 'user.email').trim(), 'foreign@example.com');
  // The first push is refused, and meanwhile someone else's commit lands on the remote (the old rebase fallback).
  hookOnce(`git -C "${slash(seed)}" fetch -q origin && git -C "${slash(seed)}" reset -q --hard origin/main && git -C "${slash(seed)}" -c user.name=Other -c user.email=other@x commit -q --allow-empty -m other && git -C "${slash(seed)}" push -q -f origin HEAD:main\nexit 1`);
  const [plan] = shares.listShares(ws.id, board.id);
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 5 });
  let got = await shares.updateShare(plan.id);
  if (got.lastError) got = await shares.updateShare(plan.id);
  unhook();
  assert.equal(got.lastError, undefined);
  assert.equal(git(remote, 'log', '-1', '--format=%an <%ae>|%cn <%ce>', 'main').trim(), `${NOREPLY}|${NOREPLY}`);
  assert.ok(!/foreign/i.test(everything()), 'the global identity is in the repo');
  assert.equal(git(shares.CLONE, 'config', '--local', 'user.email').trim(), '265592666+alessio-create@users.noreply.github.com');
});

test('finding 4: a lock another process holds survives the end of our round', async () => {
  hookOnce(`printf '999 someone-else' > "${slash(LOCK)}"`);
  const [plan] = shares.listShares(ws.id, board.id);
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 6 });
  await shares.updateShare(plan.id);
  unhook();
  assert.ok(existsSync(LOCK), 'our finally deleted a lock that was not ours');
  assert.equal(readFileSync(LOCK, 'utf8'), '999 someone-else');
  rmSync(LOCK);
});

test('finding 6: a git error never carries the credentials of a URL into the registry', async () => {
  const [plan] = shares.listShares(ws.id, board.id);
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 7 });
  git(shares.CLONE, 'remote', 'set-url', 'origin', 'file://user:SECRETTOKEN@/nowhere/x.git');
  const failed = await shares.updateShare(plan.id);
  git(shares.CLONE, 'remote', 'set-url', 'origin', remote);
  assert.ok(failed.lastError, 'the failure is said');
  assert.ok(!failed.lastError!.includes('SECRETTOKEN'), failed.lastError);
  assert.ok(!readFileSync(shares.REGISTRY, 'utf8').includes('SECRETTOKEN'));
  assert.equal((await shares.updateShare(plan.id)).lastError, undefined);
});

test('finding 3: a broken clone is deleted and cloned again', async () => {
  const [plan] = shares.listShares(ws.id, board.id);
  writeFileSync(join(shares.CLONE, '.git', 'HEAD'), 'garbage\n');
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 8 });
  const got = await shares.updateShare(plan.id);
  assert.equal(got.lastError, undefined);
  assert.equal(got.changed, true);
  assert.equal(commits(), 1);
});

test('finding 5: a deleted board or workspace stops its shares by itself: the file goes, the registry says why', async () => {
  const other = store.createBoard(ws.id, 'Other');
  const a = await shares.createShare({ ws: ws.id, board: other.id, kind: 'board', lang: 'en', withBoard: true });
  const gone = store.createWorkspace('Gone');
  const gb = store.createBoard(gone.id, 'Gone board');
  const b = await shares.createShare({ ws: gone.id, board: gb.id, kind: 'plan', lang: 'en', withBoard: true });
  assert.ok(files().includes(`s/${a.id}.json`) && files().includes(`s/${b.id}.json`));
  store.deleteBoard(ws.id, other.id);
  store.deleteWorkspace(gone.id);
  await shares.updateShare(a.id);
  for (const id of [a.id, b.id]) {
    assert.ok(!files().includes(`s/${id}.json`), 'its file is still online');
    const r = registry().find((x) => x.id === id)!;
    assert.ok(r.stopped, 'the registry does not say it stopped');
    assert.match(r.note ?? '', /deleted/);
    assert.equal(r.lastError, undefined);
  }
  assert.deepEqual(shares.listShares(ws.id, other.id), []);
  assert.equal(commits(), 1);
});

test('a share is refused for a missing board, a kind it does not know, or a board with no Dashboard view', async () => {
  await assert.rejects(shares.createShare({ ws: ws.id, board: 'zzzz9999zz', kind: 'plan' }), /board was deleted/);
  await assert.rejects(shares.createShare({ ws: ws.id, board: board.id, kind: 'secret' }), /Not a kind/);
  await assert.rejects(shares.createShare({ ws: '../x', board: board.id, kind: 'plan' }), /Not a workspace/);
  await assert.rejects(shares.createShare({ ws: ws.id, board: board.id, kind: 'dashboard' }), /no Dashboard view/);
  assert.equal(shares.listShares(ws.id, board.id).length, 1);
});

test('the viewer goes out through the same single commit, beside the shares', async () => {
  const from = join(home, 'dist-viewer');
  mkdirSync(join(from, 'assets'), { recursive: true });
  writeFileSync(join(from, 'viewer.html'), '<!doctype html><title>viewer</title>');
  writeFileSync(join(from, 'assets', 'v.js'), 'console.log(1)');
  await shares.publishViewer(from);
  assert.ok(files().includes('index.html') && files().includes('assets/v.js'));
  assert.equal(shares.listShares(ws.id, board.id).filter((e) => files().includes(`s/${e.id}.json`)).length, 1, 'the share is still online');
  assert.equal(commits(), 1);
  assert.equal(git(remote, 'log', '-1', '--format=%s|%an <%ae>|%cn <%ce>', 'main').trim(), `update|${NOREPLY}|${NOREPLY}`);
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
  assert.deepEqual(files().filter((f) => f.startsWith('s/')), [], 'no share left online');
  assert.equal(commits(), 1);
});
