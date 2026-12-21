// The publisher of online shares (server/shares.ts), against a local git repo standing in for buildplan-shares: a share
// goes online sealed, under a random name, in a commit that says "update"; a change to its board adds a dated version
// with what changed; Stop sharing deletes it, and the repo keeps no history (one commit, force-pushed); the registry,
// which holds the keys, is never inside a workspace file. Git runs with a foreign global identity (GIT_CONFIG_GLOBAL):
// none of it may reach the repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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
process.env.BUILDPLAN_NO_TALK = '1';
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

/**
 * Every word anyone can read in the remote: its files at every commit, its commit messages and authors. The viewer's own
 * page and code (sent when this copy has a built dist-viewer) are left out: its sentences ("Prossimi passi") are not the board's.
 */
const everything = () => git(remote, 'log', '--all', '-p', '--format=%an %ae %cn %ce %s %b', '--', '.', ':!index.html', ':!assets');
const fileIn = (id: string) => join(shares.CLONE, 's', `${id}.json`);
const files = (repo = remote) => git(repo, 'ls-tree', '-r', '--name-only', 'main').trim().split('\n').filter(Boolean);
const commits = (repo = remote) => Number(git(repo, 'rev-list', '--all', '--count').trim());
const tip = () => git(remote, 'rev-parse', 'main').trim();
/** The publisher's git dir: a clone's .git, or the bare repo itself. */
const gitDir = () => (existsSync(join(shares.CLONE, '.git')) ? join(shares.CLONE, '.git') : shares.CLONE);
const registry = () => JSON.parse(readFileSync(shares.REGISTRY, 'utf8')) as { id: string; stopped?: string; note?: string; lastError?: string }[];
/** A hook in the publisher's repo (pre-push unless named), run once: `body` is shell. */
function hookOnce(body: string, name = 'pre-push') {
  const mark = slash(join(home, `hook-${Date.now()}`));
  mkdirSync(join(gitDir(), 'hooks'), { recursive: true });
  writeFileSync(join(gitDir(), 'hooks', name), `#!/bin/sh\nunset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE\n[ -f "${mark}" ] && exit 0\ntouch "${mark}"\n${body}\n`);
}
const unhook = (name = 'pre-push') => rmSync(join(gitDir(), 'hooks', name), { force: true });
/**
 * `code` run in another process with its own BUILDPLAN_HOME `name` (another computer, or another folder): `store` and
 * `shares` in scope, its result back as JSON.
 */
function elsewhere(name: string, code: string, repo = remote) {
  const f = join(home, `${name}-${Date.now()}.mjs`), url = (m: string) => JSON.stringify(new URL(m, import.meta.url).href);
  writeFileSync(f, `const store = await import(${url('../server/store.ts')});\nconst shares = await import(${url('../server/shares.ts')});\nconsole.log(JSON.stringify(await (async () => { ${code} })()));\n`);
  const out = execFileSync(process.execPath, [f], { encoding: 'utf8', env: { ...process.env, BUILDPLAN_HOME: join(home, name), BUILDPLAN_SHARES_REPO: repo } });
  return JSON.parse(out.trim().split('\n').pop()!);
}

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
  if (got.lastError || !got.changed) got = await shares.updateShare(plan.id); // refused, or someone pushed first: the next round
  unhook();
  assert.equal(got.lastError, undefined);
  assert.equal(git(remote, 'log', '-1', '--format=%an <%ae>|%cn <%ce>', 'main').trim(), `${NOREPLY}|${NOREPLY}`);
  assert.ok(!/Foreign Person|foreign@example/i.test(everything()), 'the global identity is in the repo');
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
  writeFileSync(join(gitDir(), 'HEAD'), 'garbage\n');
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 8 });
  const got = await shares.updateShare(plan.id);
  assert.equal(got.lastError, undefined);
  assert.equal(got.changed, true);
  assert.equal(commits(), 1);
});

test('finding 5: a deleted board or workspace stops its shares by itself after 24 hours: the file goes, the registry says why', async (t) => {
  const other = store.createBoard(ws.id, 'Other');
  const a = await shares.createShare({ ws: ws.id, board: other.id, kind: 'board', lang: 'en', withBoard: true });
  const gone = store.createWorkspace('Gone');
  const gb = store.createBoard(gone.id, 'Gone board');
  const b = await shares.createShare({ ws: gone.id, board: gb.id, kind: 'plan', lang: 'en', withBoard: true });
  assert.ok(files().includes(`s/${a.id}.json`) && files().includes(`s/${b.id}.json`));
  store.deleteBoard(ws.id, other.id);
  store.deleteWorkspace(gone.id);
  await shares.updateShare(a.id);
  for (const id of [a.id, b.id]) assert.ok(files().includes(`s/${id}.json`), 'taken offline before 24 hours');
  const since = (registry().find((x) => x.id === a.id) as { missingSince?: string }).missingSince!;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(since) + 24 * 3_600_000 });
  await shares.updateShare(a.id);
  t.mock.timers.reset();
  for (const id of [a.id, b.id]) {
    assert.ok(!files().includes(`s/${id}.json`), 'its file is still online');
    const r = registry().find((x) => x.id === id)!;
    assert.ok(r.stopped, 'the registry does not say it stopped');
    assert.match(r.note ?? '', /24 hours/);
    assert.equal(r.lastError, undefined);
  }
  assert.deepEqual(shares.listShares(ws.id, other.id), []);
  assert.equal(commits(), 1);
});

test('a share is refused for a missing board or a kind it does not know (every board has its Dashboard since phase 16)', async () => {
  await assert.rejects(shares.createShare({ ws: ws.id, board: 'zzzz9999zz', kind: 'plan' }), /board was deleted/);
  await assert.rejects(shares.createShare({ ws: ws.id, board: board.id, kind: 'secret' }), /Not a kind/);
  await assert.rejects(shares.createShare({ ws: '../x', board: board.id, kind: 'plan' }), /Not a workspace/);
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

// ---------- Second review: the remote, not this registry, is what is online ----------

/** A Board share of a new board in another BUILDPLAN_HOME, made there: its id, workspace and board. */
const theirShare = (name: string, repo = remote): { id: string; ws: string; board: string; error?: string } => elsewhere(name, `
  const w = store.createWorkspace('Theirs'), b = store.createBoard(w.id, 'Their board');
  const e = await shares.createShare({ ws: w.id, board: b.id, kind: 'board', lang: 'en', withBoard: true });
  return { id: e.id, error: e.lastError, ws: w.id, board: b.id };`, repo);

let theirs: { id: string; ws: string; board: string };
test('review 2, finding 2: two registries publishing to one remote both keep their files, in 1 commit', async () => {
  const made = theirShare('their-home');
  assert.equal(made.error, undefined);
  theirs = made;
  const mine = await shares.createShare({ ws: ws.id, board: board.id, kind: 'plan', lang: 'en', withBoard: true });
  assert.equal(mine.lastError, undefined);
  assert.ok(files().includes(`s/${mine.id}.json`));
  assert.ok(files().includes(`s/${theirs.id}.json`), 'our push wiped the share of the other registry');
  assert.equal(commits(), 1);
  // They change their board: ours stays online too.
  const got = elsewhere('their-home', `
    const b = store.readWorkspace('${theirs.ws}').boards.find((x) => x.id === '${theirs.board}');
    store.changeBoard('${theirs.ws}', '${theirs.board}', { kind: 'addCard', columnId: b.columns[0].id, title: 'More' });
    return await shares.updateShare('${theirs.id}');`);
  assert.equal(got.changed, true);
  assert.ok(files().includes(`s/${mine.id}.json`) && files().includes(`s/${theirs.id}.json`), 'their push wiped ours');
  assert.equal(commits(), 1);
});

test('review 2, finding 3: the viewer published with an empty registry keeps every share online', async () => {
  const before = files().filter((f) => f.startsWith('s/'));
  assert.ok(before.length >= 1);
  const from = join(home, 'dist-viewer-2');
  mkdirSync(join(from, 'assets'), { recursive: true });
  writeFileSync(join(from, 'viewer.html'), '<!doctype html><title>viewer 2</title>');
  writeFileSync(join(from, 'assets', 'v2.js'), 'console.log(2)');
  elsewhere('empty-home', `await shares.publishViewer(${JSON.stringify(from)}); return 1;`);
  assert.deepEqual(files().filter((f) => f.startsWith('s/')), before, 'the viewer took shares offline');
  assert.equal(git(remote, 'show', 'main:index.html'), '<!doctype html><title>viewer 2</title>');
  assert.ok(files().includes('assets/v2.js') && !files().includes('assets/v.js'), 'the old viewer files stay');
  assert.equal(commits(), 1);
});

test('review 2, finding 1: someone pushing between our fetch and our push keeps their push; the next round sends ours', async () => {
  const other = 'cafe'.repeat(8);
  hookOnce(`cd "${slash(seed)}" && git fetch -q origin && git reset -q --hard origin/main && mkdir -p s && printf '{}' > s/${other}.json && git add -A && git -c user.name=t -c user.email=t@t commit -q -m other && git push -q -f origin HEAD:main`, 'post-index-change');
  const [plan] = shares.listShares(ws.id, board.id);
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 9 });
  const lost = await shares.updateShare(plan.id);
  unhook('post-index-change');
  assert.equal(git(remote, 'log', '-1', '--format=%s', 'main').trim(), 'other', 'a blind force over their push');
  assert.ok(files().includes(`s/${other}.json`));
  assert.equal(lost.changed, false);
  assert.equal(lost.lastError, undefined, 'a lost race is not an error');
  const next = await shares.updateShare(plan.id);
  assert.equal(next.changed, true);
  assert.equal(next.lastError, undefined);
  for (const id of [other, plan.id, theirs.id]) assert.ok(files().includes(`s/${id}.json`), id);
  assert.equal(commits(), 1);
});

test('review 2, finding 1: a lock taken from us before the push aborts it', async () => {
  const [plan] = shares.listShares(ws.id, board.id);
  const before = tip();
  hookOnce(`printf '999 someone-else' > "${slash(LOCK)}"`, 'post-index-change');
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0002', days: 10 });
  const got = await shares.updateShare(plan.id);
  unhook('post-index-change');
  const held = readFileSync(LOCK, 'utf8');
  rmSync(LOCK);
  assert.equal(tip(), before, 'pushed with a lock it no longer held');
  assert.equal(got.changed, false);
  assert.equal(held, '999 someone-else');
  assert.equal((await shares.updateShare(plan.id)).changed, true);
});

test('review 2, finding 4: a workspace file missing for a round keeps the share online; missing over 24 hours stops it', async (t) => {
  const [plan] = shares.listShares(ws.id, board.id);
  const file = join(process.env.BUILDPLAN_HOME!, 'workspaces', `${ws.id}.json`), away = `${file}.away`;
  const blob = () => git(remote, 'rev-parse', `main:s/${plan.id}.json`).trim();
  const was = blob();
  const mine = () => registry().find((x) => x.id === plan.id) as { stopped?: string; note?: string; lastError?: string; missingSince?: string };
  renameSync(file, away); // a sync placeholder, a restore, an undo
  await shares.updateShare(plan.id);
  assert.ok(files().includes(`s/${plan.id}.json`), 'taken offline at once');
  assert.equal(blob(), was, 'its online file changed');
  assert.equal(mine().stopped, undefined, 'stopped at once');
  assert.ok(mine().missingSince);
  assert.match(mine().lastError ?? '', /24 hours/);
  renameSync(away, file);
  await shares.updateShare(plan.id);
  assert.equal(mine().missingSince, undefined, 'back: missingSince stays');
  assert.equal(mine().lastError, undefined);
  renameSync(file, away);
  await shares.updateShare(plan.id);
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(mine().missingSince!) + 24 * 3_600_000 + 60_000 });
  await shares.updateShare(plan.id);
  t.mock.timers.reset();
  renameSync(away, file);
  assert.ok(!files().includes(`s/${plan.id}.json`), 'still online after 24 hours missing');
  assert.ok(mine().stopped);
  assert.match(mine().note ?? '', /24 hours/);
  assert.ok(files().includes(`s/${theirs.id}.json`));
});

test('review 2, finding 5: an empty remote (no commit) gets its first publish', async () => {
  const empty = join(home, 'empty.git');
  git(home, 'init', '-q', '--bare', '-b', 'main', empty);
  const first = theirShare('first-home', empty);
  assert.equal(first.error, undefined);
  assert.ok(files(empty).includes(`s/${first.id}.json`));
  assert.ok(files(empty).includes('README.md'));
  assert.equal(commits(empty), 1);
});

test('review 3, finding 1: a board missing across a restart gets 24 hours of watching, not of the time Buildplan was closed', () => {
  const r = elsewhere('restart', `
    const w = store.createWorkspace('Restart'), b = store.createBoard(w.id, 'Board');
    const made = await shares.createShare({ ws: w.id, board: b.id, kind: 'board', lang: 'en', withBoard: true });
    const { readFileSync, writeFileSync, renameSync } = await import('node:fs');
    const list = JSON.parse(readFileSync(shares.REGISTRY, 'utf8'));
    list.find((e) => e.id === made.id).missingSince = new Date(Date.now() - 3 * 24 * 3_600_000).toISOString(); // seen missing, then closed for 3 days
    writeFileSync(shares.REGISTRY, JSON.stringify(list));
    const file = process.env.BUILDPLAN_HOME + '/workspaces/' + w.id + '.json';
    renameSync(file, file + '.away'); // not synced back yet when this Buildplan starts
    await shares.updateShare(made.id);
    const e = JSON.parse(readFileSync(shares.REGISTRY, 'utf8')).find((x) => x.id === made.id);
    return { id: made.id, stopped: !!e.stopped };
  `);
  assert.equal(r.stopped, false, 'stopped on its first round after a restart');
  assert.ok(files().includes(`s/${r.id}.json`), 'taken offline on its first round after a restart');
});

test('review 3, finding 2: a damaged cache is made again: one failed round, then the next one publishes', async () => {
  const made = await shares.createShare({ ws: ws.id, board: board.id, kind: 'gantt', lang: 'en', withBoard: true });
  const objects = join(gitDir(), 'objects');
  for (const d of readdirSync(objects)) if (/^[0-9a-f]{2}$/.test(d)) for (const f of readdirSync(join(objects, d))) { chmodSync(join(objects, d, f), 0o644); writeFileSync(join(objects, d, f), 'damaged'); }
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0001', days: 4 });
  await shares.updateShare(made.id); // may fail on the damaged cache
  await shares.updateShare(made.id);
  const e = registry().find((x) => x.id === made.id)!;
  assert.equal(e.lastError, undefined, `still failing: ${e.lastError}`);
  await shares.stopShare(made.id);
});

// ---------- Phase 15: several views as one online share ----------

test('a bundle goes online as one share: sealed, its views checked when opened, What changed by view; a new proposal is refused', async () => {
  // its plan follows the board's Plan, Prices on there (PR #21 review, finding 1: every share has its board's Plan)
  store.changeBoard(ws.id, board.id, { kind: 'view', viewId: board.views.find((v) => v.type === 'document')!.id, prices: true });
  const made = await shares.createShare({ ws: ws.id, board: board.id, kinds: ['board', 'plan'], lang: 'en', prices: true });
  assert.equal(made.lastError, undefined);
  assert.equal(made.kind, 'bundle');
  assert.deepEqual(made.options.kinds, ['plan', 'board'], 'in the dialog\'s order');
  assert.equal(made.options.prices, true);
  const key = new URLSearchParams(made.link.split('#')[1]).get('k')!;
  const read = async () => unseal(JSON.parse(git(remote, 'show', `main:s/${made.id}.json`)), key);
  const first = await read();
  assert.ok(first.share.kind === 'bundle' && first.share.views.map((v) => v.kind).join() === 'plan,board');
  assert.ok(first.share.kind === 'bundle' && first.share.views[0].kind === 'plan' && first.share.views[0].price, 'the plan with its price');
  assert.ok(!/secret|rossi|prenotazioni|login/i.test(everything()), 'a word of the board in the repo');
  store.changeBoard(ws.id, board.id, { kind: 'addCard', columnId: col, title: 'SECRETCARD Pagamenti', id: 'card0015' });
  store.changeBoard(ws.id, board.id, { kind: 'card', cardId: 'card0015', hours: 2, days: 1 });
  assert.equal((await shares.updateShare(made.id)).changed, true);
  const second = await read();
  assert.ok(second.history[0].changes.includes('Plan · Added SECRETCARD Pagamenti'), second.history[0].changes.join(' / '));
  assert.ok(second.history[0].changes.some((c) => /^Board · Added SECRETCARD Pagamenti to /.test(c)), second.history[0].changes.join(' / '));
  assert.ok(!/secret/i.test(everything()));
  for (const bad of [['plan', 'plan'], ['proposal'], [], ['plan', 'board', 'gantt', 'dashboard', 'plan'], 'plan']) {
    await assert.rejects(shares.createShare({ ws: ws.id, board: board.id, kinds: bad }), /Not a kind/, JSON.stringify(bad));
  }
  await assert.rejects(shares.createShare({ ws: ws.id, board: board.id, kind: 'proposal' }), /Not a kind/, 'the proposal left Share');
  await shares.stopShare(made.id);
  assert.ok(!files().includes(`s/${made.id}.json`));
});

// ---------- PR #19 review ----------

test('review 3: an online plan follows its Document view: Prices off takes the price out at the next round, the language follows too', async () => {
  const docv0001 = board.views.find((v) => v.type === 'document')!.id; // every board has its Plan
  store.changeBoard(ws.id, board.id, { kind: 'view', viewId: docv0001, prices: true });
  const made = await shares.createShare({ ws: ws.id, board: board.id, kinds: ['plan', 'board'], lang: 'en', prices: true, document: docv0001 });
  assert.equal(made.lastError, undefined);
  const key = new URLSearchParams(made.link.split('#')[1]).get('k')!;
  const sealed = async () => (await unseal(JSON.parse(git(remote, 'show', `main:s/${made.id}.json`)), key));
  const planOf = (o: Awaited<ReturnType<typeof sealed>>) => (o.share.kind === 'bundle' ? o.share.views.find((v) => v.kind === 'plan') : o.share);
  const first = planOf(await sealed());
  assert.ok(first?.kind === 'plan' && first.price && first.price.total > 0, 'online with its price');
  store.changeBoard(ws.id, board.id, { kind: 'view', viewId: docv0001, prices: false });
  assert.equal((await shares.updateShare(made.id)).changed, true, 'Prices off is a new version');
  const off = await sealed();
  assert.ok(!/"price"|"euro"|"hours"|"rate"|€/.test(JSON.stringify(off)), JSON.stringify(off));
  assert.equal(shares.listShares(ws.id, board.id).find((e) => e.id === made.id)?.options.prices, undefined, 'the dialog says it has no prices');
  store.changeBoard(ws.id, board.id, { kind: 'view', viewId: docv0001, lang: 'it' });
  await shares.updateShare(made.id);
  const it = planOf(await sealed());
  assert.ok(it?.kind === 'plan' && it.lang === 'it', 'the language follows');
  assert.equal(shares.listShares(ws.id, board.id).find((e) => e.id === made.id)?.options.lang, 'it');
  await assert.rejects(shares.createShare({ ws: ws.id, board: board.id, kind: 'plan', document: '../x' }), /Not a view id/);
  await shares.stopShare(made.id);
});

test('PR #21 review, finding 1: a board made since phase 16 (MCP create_board), shared with no document, follows its Plan\'s language and Prices', async () => {
  const { callTool } = await import('../server/tools.ts');
  const said = callTool('create_board', { workspace: 'Cliente nuovo', board: 'Sito nuovo' });
  assert.ok(!said.isError, said.content[0].text);
  const w = store.listWorkspaces().find((x) => x.name === 'Cliente nuovo')!;
  const b = store.readWorkspace(w.id)!.boards[0];
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: 'Home', id: 'cardnew001' });
  store.changeBoard(w.id, b.id, { kind: 'card', cardId: 'cardnew001', hours: 8 });
  const made = await shares.createShare({ ws: w.id, board: b.id, kind: 'plan', lang: 'en', withBoard: true }); // the old app's call: no document
  const entry = (JSON.parse(readFileSync(shares.REGISTRY, 'utf8')) as { id: string; options: { document?: string } }[]).find((e) => e.id === made.id)!;
  assert.equal(entry.options.document, b.views.find((v) => v.type === 'document')!.id, 'the board\'s Plan is kept with it');
  const plan = b.views.find((v) => v.type === 'document')!.id;
  store.changeBoard(w.id, b.id, { kind: 'view', viewId: plan, lang: 'it' });
  store.changeBoard(w.id, b.id, { kind: 'view', viewId: plan, prices: true });
  assert.deepEqual([shares.listShares(w.id, b.id)[0].options.lang, shares.listShares(w.id, b.id)[0].options.prices], ['it', true], 'the Plan\'s Italian and Prices on');
  await shares.stopShare(made.id);
});

test('npm run shares:viewer: a viewer folder given relative to where the command runs is found', async () => {
  const from = join(home, 'dist-viewer');
  mkdirSync(join(from, 'assets'), { recursive: true });
  writeFileSync(join(from, 'viewer.html'), '<!doctype html><title>viewer 2</title>');
  writeFileSync(join(from, 'assets', 'v2.js'), 'console.log(2)');
  const was = process.cwd();
  process.chdir(home);
  try { await shares.publishViewer('dist-viewer'); } finally { process.chdir(was); }
  assert.ok(files().includes('assets/v2.js'), 'the relative folder was not published');
});

test('phase 18: a change of the workspace\'s contact publishes a new version carrying it; cleared, the next one has none', async () => {
  const w = store.createWorkspace('Contatto Rossi');
  const b = store.createBoard(w.id, 'Sito contatto');
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: 'Home', id: 'cardctc001' });
  store.changeBoard(w.id, b.id, { kind: 'card', cardId: 'cardctc001', hours: 8 });
  const made = await shares.createShare({ ws: w.id, board: b.id, kinds: ['plan', 'board'], lang: 'en', withBoard: true });
  const key = new URLSearchParams(made.link.split('#')[1]).get('k')!;
  const read = async () => (await unseal(JSON.parse(git(remote, 'show', `main:s/${made.id}.json`)), key)).share;
  assert.equal((await read()).contact, undefined, 'no contact yet: none in the share');
  assert.equal((await shares.updateShare(made.id)).changed, false);
  store.contactWorkspace(w.id, { name: 'Alessio', whatsapp: '+39 333 123 4567', email: 'alessio@example.com' });
  assert.equal((await shares.updateShare(made.id)).changed, true, 'the contact changed: a new version');
  const s = await read();
  assert.equal(s.kind, 'bundle');
  assert.deepEqual(s.contact, { name: 'Alessio', whatsapp: '393331234567', email: 'alessio@example.com' });
  if (s.kind === 'bundle') for (const v of s.views) assert.deepEqual(v.contact, s.contact, `${v.kind} carries it too`);
  store.contactWorkspace(w.id, { email: 'other@example.com' });
  assert.equal((await shares.updateShare(made.id)).changed, true, 'another email: a new version');
  assert.deepEqual((await read()).contact, { email: 'other@example.com' });
  store.contactWorkspace(w.id, null);
  assert.equal((await shares.updateShare(made.id)).changed, true);
  assert.equal((await read()).contact, undefined, 'cleared: no button on the page');
  await shares.stopShare(made.id);
});

test('phase 19: only a Reply to client goes online, in the sealed file, on its item\'s ref; it adds no version to What changed', async () => {
  const w = store.createWorkspace('Talk Rossi');
  const b = store.createBoard(w.id, 'Talk board');
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[1].id, title: 'Talk card', id: 'cardtalk01' });
  store.changeBoard(w.id, b.id, { kind: 'card', cardId: 'cardtalk01', hours: 8 });
  const made = await shares.createShare({ ws: w.id, board: b.id, kinds: ['plan', 'board', 'gantt'], lang: 'en', withBoard: true });
  const key = new URLSearchParams(made.link.split('#')[1]).get('k')!;
  const file = () => git(remote, 'show', `main:s/${made.id}.json`);
  const read = async () => unseal(JSON.parse(file()), key);
  const { itemRef, pull } = await import('../server/comments.ts');
  const { sealJson } = await import('./online.ts');
  const ref = itemRef(key, 'cardtalk01');
  // The client's comment, as the publisher takes it from Supabase: a reply answers one of these.
  const row = { n: 1, id: crypto.randomUUID(), item: ref, kind: 'comment' as const, sealed: await sealJson({ name: 'Mario', text: 'When?' }, key, `${made.id}|${ref}|comment`), at: new Date().toISOString() };
  await pull([{ id: made.id, key, ws: w.id, board: b.id }], async () => [row]);
  const asked = store.readWorkspace(w.id)!.boards[0].cards[0].comments.find((m) => m.client)!;
  assert.equal((await shares.updateShare(made.id)).changed, false, 'the client\'s own comment changes nothing online');
  const first = await read();
  assert.ok(first.share.kind === 'bundle' && first.share.views.every((v) => JSON.stringify(v).includes(ref)), 'the card carries its ref in every view');
  assert.ok(!JSON.stringify(first.share).includes('cardtalk01'), 'never the card id');
  store.changeBoard(w.id, b.id, { kind: 'addComment', cardId: 'cardtalk01', author: 'Alessio', text: 'INTERNALNOTE not for the client' });
  assert.equal((await shares.updateShare(made.id)).changed, false, 'an internal comment changes nothing online');
  store.changeBoard(w.id, b.id, { kind: 'addComment', cardId: 'cardtalk01', author: 'Alessio', text: 'Yes, by Friday.', replyTo: asked.id });
  assert.equal((await shares.updateShare(made.id)).changed, true, 'a reply to the client: a new version');
  const now = await read();
  assert.deepEqual(now.share.replies?.map((r) => [r.ref, r.text, r.by]), [[ref, 'Yes, by Friday.', 'Alessio']]);
  assert.ok(!JSON.stringify(now).includes('INTERNALNOTE'), 'the internal comment never goes');
  assert.deepEqual(now.history, first.history, 'no "What changed" line for a reply');
  assert.ok(!file().includes('Friday'), 'sealed: the reply is not readable in the repo');
  await shares.stopShare(made.id);
});

test('review 6: a reply to the client goes only to the share the client wrote on, not to another share of the same card', async () => {
  const w = store.createWorkspace('Reply Rossi');
  const b = store.createBoard(w.id, 'Reply board');
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[1].id, title: 'Reply card', id: 'cardreply1' });
  const a = await shares.createShare({ ws: w.id, board: b.id, kinds: ['plan', 'board', 'gantt'], lang: 'en', withBoard: true });
  const other = await shares.createShare({ ws: w.id, board: b.id, kinds: ['board'], lang: 'en', withBoard: true });
  const keyOf = (link: string) => new URLSearchParams(link.split('#')[1]).get('k')!;
  const replies = async (s: { id: string; link: string }) => (await unseal(JSON.parse(git(remote, 'show', `main:s/${s.id}.json`)), keyOf(s.link))).share.replies?.map((r) => r.text);
  const { itemRef, pull } = await import('../server/comments.ts');
  const { sealJson } = await import('./online.ts');
  const key = keyOf(a.link), ref = itemRef(key, 'cardreply1');
  const row = { n: 1, id: crypto.randomUUID(), item: ref, kind: 'comment' as const, sealed: await sealJson({ name: 'Mario', text: 'When?' }, key, `${a.id}|${ref}|comment`), at: new Date().toISOString() };
  await pull([{ id: a.id, key, ws: w.id, board: b.id }], async () => [row]);
  const asked = store.readWorkspace(w.id)!.boards[0].cards[0].comments.find((m) => m.client)!;
  store.changeBoard(w.id, b.id, { kind: 'addComment', cardId: 'cardreply1', author: 'Alessio', text: 'By Friday.', replyTo: asked.id });
  await shares.updateShare(a.id); await shares.updateShare(other.id);
  assert.deepEqual(await replies(a), ['By Friday.'], 'on the share it answers');
  assert.equal(await replies(other), undefined, 'not on the other share, though it shows the same card');
  await shares.stopShare(a.id); await shares.stopShare(other.id);
});

test('review 8: a registry that cannot be read does not throw out of the comments\' timer', async () => {
  const kept = existsSync(shares.REGISTRY) ? readFileSync(shares.REGISTRY, 'utf8') : '[]';
  writeFileSync(shares.REGISTRY, '{ not json');
  delete process.env.BUILDPLAN_NO_TALK; // the timer as it runs in the app; the registry is read before anything is sent
  const said = console.error;
  console.error = () => {};
  try { await assert.doesNotReject(async () => { await shares.listen(); }, 'logged, tried again the next minute'); } finally {
    console.error = said; process.env.BUILDPLAN_NO_TALK = '1'; writeFileSync(shares.REGISTRY, kept);
  }
  assert.ok(Array.isArray(shares.listShares('none', 'none')), 'and with the file back the registry reads again');
});

/** The comments' side as it runs in the app, Supabase stood in for: `supa`'s calls replaced (all answer yes, nothing to read), then put back. */
async function withSupa(fake: Partial<typeof shares.supa>, fn: () => Promise<void>) {
  const kept = { ...shares.supa }, warn = console.warn;
  Object.assign(shares.supa, { register: async () => true, unregister: async () => true, read: async () => [], ...fake });
  delete process.env.BUILDPLAN_NO_TALK;
  console.warn = () => {};
  try { await fn(); } finally { Object.assign(shares.supa, kept); process.env.BUILDPLAN_NO_TALK = '1'; console.warn = warn; }
}
const talkBoard = (name: string) => {
  const w = store.createWorkspace(`${name} Rossi`), b = store.createBoard(w.id, `${name} board`);
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[1].id, title: `${name} card` });
  return { ws: w.id, board: b.id, kinds: ['board'], lang: 'en', withBoard: true };
};

test('review 2.2 and 2.3: only this install registers, with its publisher secret; a share whose registration fails goes online with comments off, says why, and is connected at a later round', async () => {
  const at = talkBoard('Connect');
  await withSupa({ register: async () => { throw new Error('Supabase could not be reached.'); } }, async () => {
    const made = await shares.createShare(at);
    const key = new URLSearchParams(made.link.split('#')[1]).get('k')!;
    const online = async () => JSON.stringify((await unseal(JSON.parse(git(remote, 'show', `main:s/${made.id}.json`)), key)).share);
    const row = () => shares.listShares(at.ws, at.board)[0];
    assert.equal(made.lastError, undefined, 'online all the same');
    assert.ok(!(await online()).includes('"ref"'), 'no item carries a ref: the page shows no Comment');
    assert.match(row().talkError ?? '', /could not be reached/, 'the Share dialog row says why');
    shares.supa.register = async () => false;
    await shares.listen();
    assert.match(row().talkError ?? '', /shares:enrol/, 'not enrolled: it says the step to take');
    assert.ok(!(await online()).includes('"ref"'));
    const sent: string[] = [];
    shares.supa.register = async (_id, _key, publisher) => { sent.push(publisher); return true; };
    await shares.updateShare(made.id);
    assert.equal(row().talkError, undefined);
    assert.ok((await online()).includes('"ref"'), 'registered: republished with comments on');
    const secret = readFileSync(join(process.env.BUILDPLAN_HOME!, 'shares-publisher.key'), 'utf8').trim();
    assert.match(secret, /^[A-Za-z0-9_-]{43}$/, '32 random bytes, made on first use, in the registry folder');
    assert.deepEqual([...new Set(sent)], [secret], 'registration is asked with it');
    assert.ok(!everything().includes(secret) && !(await online()).includes(secret) && !readFileSync(shares.REGISTRY, 'utf8').includes(secret), 'never in the shares repo, a shared file or beside the keys');
    await shares.stopShare(made.id);
  });
});

test('review 2.6 and 2.10: a stop Supabase does not confirm (unreachable, or answered false) is tried again until it answers true', async () => {
  const at = talkBoard('Forget'), calls: string[] = [];
  let answer: () => Promise<boolean> = async () => { throw new Error('offline'); };
  await withSupa({ unregister: async (id) => { calls.push(id); return answer(); } }, async () => {
    const made = await shares.createShare(at), tries = () => calls.filter((x) => x === made.id).length;
    assert.deepEqual(await shares.stopShare(made.id), { stopped: true }, 'the link stops whatever Supabase says');
    await shares.listen();
    assert.equal(tries(), 2, 'asked at the stop, and again at the next minute');
    answer = async () => false;
    await shares.listen();
    await shares.listen();
    assert.equal(tries(), 4, 'false is not done: asked again');
    answer = async () => true;
    await shares.listen();
    await shares.listen();
    assert.equal(tries(), 5, 'answered true: never asked again');
  });
});

test('review 2.8: a share stopped a moment ago is not registered again', async () => {
  const at = talkBoard('Late'), asked: string[] = [];
  await withSupa({ register: async () => false }, async () => {
    const p = await shares.createShare(at), q = await shares.createShare({ ...at, kinds: ['plan'] });
    shares.supa.register = async (id) => { // while the first is being registered, the second is stopped
      asked.push(id);
      if (id === p.id) writeFileSync(shares.REGISTRY, JSON.stringify((registry() as { id: string }[]).map((e) => (e.id === q.id ? { ...e, stop: true } : e))));
      return true;
    };
    await shares.listen();
    assert.ok(asked.includes(p.id) && !asked.includes(q.id), 'the registry is read again right before each registration');
    await shares.stopShare(p.id); // the round takes the second one offline too
    assert.ok(registry().filter((e) => e.id === p.id || e.id === q.id).every((e) => e.stopped), 'both stopped');
  });
});

const KEY_FILE = join(process.env.BUILDPLAN_HOME, 'shares-publisher.key'), FORGET = join(process.env.BUILDPLAN_HOME, 'shares-forget.json');
const quiet = async (fn: () => unknown) => { const warn = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = warn; } };
const refsOnline = async (s: { id: string; link: string }) =>
  JSON.stringify((await unseal(JSON.parse(git(remote, 'show', `main:s/${s.id}.json`)), new URLSearchParams(s.link.split('#')[1]).get('k')!)).share).includes('"ref"');

test('review 3.1: an empty or damaged publisher key is never used: a new one is made, whole', async () => {
  for (const bad of ['', '\n', 'short', 'x'.repeat(44), `${'x'.repeat(42)}!`]) {
    writeFileSync(KEY_FILE, bad);
    const secret = await quiet(() => shares.publisher());
    assert.match(String(secret), /^[A-Za-z0-9_-]{43}$/, `«${bad.slice(0, 8)}» is not handed out as the secret`);
    assert.equal(readFileSync(KEY_FILE, 'utf8').trim(), secret, 'the file holds the new one');
  }
  const kept = shares.publisher();
  assert.equal(shares.publisher(), kept, 'a whole one is kept');
  assert.deepEqual(readdirSync(process.env.BUILDPLAN_HOME!).filter((f) => f.startsWith('shares-publisher.key.')), [], 'written beside and renamed: no half file left');
});

test('review 3.2: a share stopped while its registration is on its way is unregistered after it lands', async () => {
  const at = talkBoard('Flight'), log: string[] = [];
  await withSupa({ register: async () => false }, async () => {
    const made = await shares.createShare(at);
    let land!: () => void;
    const landed = new Promise<void>((r) => { land = r; });
    shares.supa.register = async (id) => { await landed; log.push(`registered ${id}`); return true; };
    shares.supa.unregister = async (id) => { log.push(`unregistered ${id}`); return true; };
    const round = shares.listen(); // its registration leaves
    assert.deepEqual(await shares.stopShare(made.id), { stopped: true }); // and the share is stopped before Supabase answers
    land();
    await round;
    await shares.listen();
    const mine = log.filter((x) => x.endsWith(made.id));
    assert.ok(mine.includes(`registered ${made.id}`), 'the registration landed after the stop');
    assert.equal(mine.at(-1), `unregistered ${made.id}`, 'and was taken off Supabase after it');
    assert.ok(!readFileSync(FORGET, 'utf8').includes(made.id), 'confirmed: off the list');
  });
});

test('review 3.3: a new share never waits on Supabase: slow, it goes online with comments off and is connected later', async () => {
  const at = talkBoard('Slow');
  let done!: Promise<unknown>;
  await withSupa({ register: () => (done = new Promise((r) => setTimeout(() => r(true), 12_000))) as Promise<boolean> }, async () => {
    const t = Date.now(), made = await shares.createShare(at), took = Date.now() - t;
    assert.ok(took < 9_000, `made in ${took} ms while Supabase took 12 s to answer`);
    assert.equal(made.lastError, undefined, 'online');
    assert.equal(await refsOnline(made), false, 'with comments off');
    await done;
    await shares.updateShare(made.id);
    assert.equal(await refsOnline(made), true, 'once Supabase answered, the next round puts comments on');
    await shares.stopShare(made.id);
  });
});

test('review 3.4: a registration Supabase lost is asked again; refused, comments go off and the dialog says why', async () => {
  const at = talkBoard('Lost'), { Busy } = await import('./supabase.ts'), asked: string[] = [];
  await withSupa({}, async () => {
    const made = await shares.createShare(at), row = () => shares.listShares(at.ws, at.board)[0];
    assert.equal(await refsOnline(made), true);
    shares.supa.read = async () => { throw new Busy('not registered'); }; // Supabase holds no registration of it any more
    shares.supa.register = async (id) => { asked.push(id); return true; };
    await shares.updateShare(made.id);
    assert.deepEqual(asked, [made.id], 'registered again, once');
    assert.equal(row().talkError, undefined);
    assert.equal(await refsOnline(made), true, 'comments stay on');
    shares.supa.register = async () => false; // and now this install is refused
    await shares.updateShare(made.id);
    assert.match(row().talkError ?? '', /shares:enrol/, 'the Share dialog row says why');
    await shares.updateShare(made.id);
    assert.equal(await refsOnline(made), false, 'republished with comments off: the page offers no Comment that would fail');
    await shares.stopShare(made.id);
  });
});

test('review 3.5: a reply goes to a share this registry does not know (online from another computer), not to one it stopped', async () => {
  const at = talkBoard('Reply'), made = await shares.createShare(at);
  assert.deepEqual(shares.stoppedShares(at.ws, at.board), [], 'online, or not ours (its own publisher sends the reply): not refused');
  await shares.stopShare(made.id);
  assert.deepEqual(shares.stoppedShares(at.ws, at.board), [made.id], 'stopped here: the registry still knows, and the reply is refused');
  assert.deepEqual(shares.listShares(at.ws, at.board), [], 'not in the Share dialog');
  assert.ok(!readFileSync(shares.REGISTRY, 'utf8').includes(new URLSearchParams(made.link.split('#')[1]).get('k')!), 'without its key');
});

test('review 3.6: a publisher key that cannot be read skips only the unregistrations, not the reading of comments', async () => {
  const at = talkBoard('Broken'), read: string[] = [];
  await withSupa({ read: async (id) => { read.push(id); return []; } }, async () => {
    const made = await shares.createShare(at), key = readFileSync(KEY_FILE, 'utf8');
    rmSync(KEY_FILE); mkdirSync(KEY_FILE); // neither read nor replaced
    writeFileSync(FORGET, JSON.stringify(['a'.repeat(32)]));
    const said = console.error;
    console.error = () => {};
    try { await shares.listen(); } finally { console.error = said; rmSync(KEY_FILE, { recursive: true }); writeFileSync(KEY_FILE, key); }
    assert.ok(read.includes(made.id), 'its comments were read all the same');
    await shares.listen();
    assert.equal(readFileSync(FORGET, 'utf8'), '[]', 'and with the key back the unregistration goes');
    await shares.stopShare(made.id);
  });
});

test('review 3.7: a registration that lands after another server on this folder stopped the share is taken off again', async () => {
  const at = talkBoard('Twice'), gone: string[] = [];
  await withSupa({ register: async () => false, unregister: async (id) => { gone.push(id); return true; } }, async () => {
    const made = await shares.createShare(at);
    shares.supa.register = async () => { // the other server stops it, and unregisters it, while this one's registration is on its way
      writeFileSync(shares.REGISTRY, JSON.stringify(registry().map((e) => (e.id === made.id ? { ...e, stopped: new Date().toISOString() } : e))));
      return true;
    };
    await shares.listen();
    assert.ok(gone.includes(made.id), 'unregistered once more, after the registration that came late');
    assert.ok(!readFileSync(FORGET, 'utf8').includes(made.id));
  });
});
