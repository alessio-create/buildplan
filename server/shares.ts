// Online shares, the publisher (docs/plan.md, phase 13). Runs in the app's local server (server/bridge.ts starts it), on
// this computer only. Each share in the registry (~/.buildplan/shares.json, with the keys: never online, never in a
// workspace file) is rebuilt from its board every minute and soon after any save (the app's or Claude's: the workspace
// files' fingerprint is read every 5 s). When what goes online changed, a version is added to its "What changed", the
// file is sealed (src/online.ts) and pushed to the public repo buildplan-shares, from a clone in ~/.buildplan/shares-repo,
// with the git credentials already on this computer. The repo keeps no history: each push is the whole tree as it should
// be now (the viewer, README, LICENSE, .nojekyll and one file per active share) in ONE commit with no parent,
// force-pushed over main, so a stopped share leaves no older version behind ("What changed" lives inside each file).
// One push at a time, at most one a minute unless asked; a failed one (offline, a rejected push) is kept as the share's
// error and tried again a minute later. A share whose board or workspace was deleted stops by itself.
// `node server/shares.ts viewer` publishes the page that opens the links (npm run shares:viewer builds it first).
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIR, readWorkspace, revision, writeWhole } from './store.ts';
import { ID } from '../src/model.ts';
import { SHARE_BASE, startOf } from '../src/proposal.ts';
import { buildShare, linkData, type ShareKind } from '../src/share.ts';
import { HISTORY_MAX, SHARE_ID, diffShare, newKey, newShareId, seal, shareHash, unseal, type Online, type OnlineEntry } from '../src/online.ts';

export const REGISTRY = join(DIR, 'shares.json');
export const CLONE = join(DIR, 'shares-repo');
const LOCK = join(DIR, 'shares.lock');
/** The public repo GitHub Pages serves at SHARE_BASE. BUILDPLAN_SHARES_REPO: another remote (the tests use a local one). */
const REMOTE = process.env.BUILDPLAN_SHARES_REPO ?? 'https://github.com/alessio-create/buildplan-shares.git';
/** Every commit: the same noreply author and committer, whatever this computer's git identity, and the message "update". */
const NAME = 'Alessio', EMAIL = '265592666+alessio-create@users.noreply.github.com';
const AUTHOR = ['-c', `user.name=${NAME}`, '-c', `user.email=${EMAIL}`];
const KINDS: ShareKind[] = ['plan', 'proposal', 'gantt', 'board', 'dashboard'];
const LICENSE = fileURLToPath(new URL('../LICENSE', import.meta.url));
const README = `# buildplan-shares

Shared views from [Buildplan](https://github.com/alessio-create/buildplan), served by GitHub Pages at
https://alessio-create.github.io/buildplan-shares/.

**Every file under \`s/\` is encrypted** (AES-GCM, 256-bit key) on the computer that shared it, before it is uploaded. The
key is only in the link the client gets, after the \`#\`, and a browser never sends that part to any server: neither
GitHub nor anyone reading this repository can read a share. The file names are random and say nothing about what is
inside.

- \`index.html\` and \`assets/\`: the page that opens a link, decrypts the share in the reader's browser and shows it.
- \`s/<random id>.json\`: one share, \`{ v, iv, data }\`, unreadable without its link.

**This repository keeps only the current files.** Each update replaces its single commit ("update", force-pushed), so
there is no history: when a share is stopped its file is gone, with every older version of it, and its link stops working.
GitHub may keep objects no commit points to for a while, but no one has their ids.

Written by Buildplan; not meant to be edited by hand. License: GNU AGPL 3.0, like Buildplan.
`;

export interface Entry {
  id: string; key: string; ws: string; board: string; kind: ShareKind;
  options: { lang: 'en' | 'it'; withBoard: boolean; dashboard?: string };
  created: string; lastHash?: string; lastPublished?: string; lastError?: string; stop?: true;
  /** Stopped by itself (its board or workspace was deleted): when, and why. Kept for the record; never online again. */
  stopped?: string; note?: string;
}
const readAll = (): Entry[] => (existsSync(REGISTRY) ? JSON.parse(readFileSync(REGISTRY, 'utf8')) : []);
const writeAll = (all: Entry[]) => { mkdirSync(DIR, { recursive: true }); writeWhole(REGISTRY, JSON.stringify(all, null, 1)); };
const edit = (fn: (all: Entry[]) => void) => { const all = readAll(); fn(all); writeAll(all); };
export const linkOf = (e: Pick<Entry, 'id' | 'key'>) => `${SHARE_BASE}#s=${e.id}&k=${e.key}`;
const view = (e: Entry): OnlineEntry => ({ id: e.id, kind: e.kind, options: e.options, created: e.created, lastPublished: e.lastPublished, lastError: e.lastError, link: linkOf(e), ...(e.stop && { stopping: true as const }) });
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** A git message without the user:token@ of any URL in it: it goes to the registry, the app and the log. */
export const redact = (s: string) => s.replace(/\/\/[^\s/@'"]+@/g, '//').replace(/[^\s/@'":]+:[^\s/@'"]+@/g, '');

function run(cwd: string, args: string[]): Promise<string> {
  touchLock();
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: NAME, GIT_AUTHOR_EMAIL: EMAIL, GIT_COMMITTER_NAME: NAME, GIT_COMMITTER_EMAIL: EMAIL };
  return new Promise((ok, no) => execFile('git', args, { cwd, timeout: 120_000, windowsHide: true, env }, (e, out, err) => {
    if (!e) return ok(out);
    const line = String(err).split('\n').map((l) => l.trim()).find((l) => /fatal|error|rejected|could not|unable/i.test(l));
    no(new Error(redact(/resolve host|could not connect|timed out|unable to access/i.test(String(err)) ? 'Offline: GitHub could not be reached.' : line ?? e.message)));
  }));
}
const git = (...args: string[]) => run(CLONE, args);

/**
 * One publisher per BUILDPLAN_HOME at a time, across processes (a dev and a preview server on the same folder): a lock
 * file made only if absent, holding our pid and a random token. Its holder refreshes it before every git step (each one
 * at most 120 s), so one untouched for 5 minutes was left by a process that died, and is taken. Only its holder deletes it.
 */
const LOCK_STALE = 5 * 60_000;
let token: string | undefined;
function lock(): boolean {
  mkdirSync(DIR, { recursive: true });
  const mine = `${process.pid} ${randomUUID()}`;
  try { writeFileSync(LOCK, mine, { flag: 'wx' }); token = mine; return true; } catch {
    try { if (Date.now() - statSync(LOCK).mtimeMs > LOCK_STALE) { rmSync(LOCK, { force: true }); return lock(); } } catch { /* gone meanwhile */ }
    return false;
  }
}
const ours = () => { try { return token !== undefined && readFileSync(LOCK, 'utf8') === token; } catch { return false; } };
function touchLock() { if (ours()) { const t = new Date(); utimesSync(LOCK, t, t); } }
function unlock() { if (ours()) rmSync(LOCK, { force: true }); token = undefined; }

/** The clone, as our last push left it. It is only a cache of what each round rebuilds: in any broken state it is cloned again. */
async function ready() {
  try {
    // A clone made before its identity was set locally is made again, like a broken one.
    if (!readFileSync(join(CLONE, '.git', 'config'), 'utf8').includes(EMAIL)) throw new Error('no clone');
    await git('reset', '-q', '--hard', 'HEAD');
    await git('clean', '-qfdx');
  } catch {
    rmSync(CLONE, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    // clone -c: written into the clone's own config, the noreply identity included.
    await run(DIR, ['clone', '-q', '--depth', '1', '-c', 'core.autocrlf=false', ...AUTHOR, REMOTE, CLONE]);
  }
}

/** The clone's files as one commit with no parent, force-pushed over main; nothing when the remote has exactly that already. */
async function commitAndPush() {
  await git('add', '-A');
  const tree = (await git('write-tree')).trim();
  if ((await git('log', '-1', '--format=%T %P')).trim() === tree) return; // the same files in a commit with no parent
  const commit = (await git(...AUTHOR, 'commit-tree', tree, '-m', 'update')).trim();
  await git('push', '-q', '--force', 'origin', `${commit}:refs/heads/main`);
  await git('reset', '-q', '--soft', commit);
  lastPush = Date.now();
}

/** The share an entry sends, as it goes online, from its board as it is now; undefined when its board or workspace is gone. */
function shareOf(e: Entry) {
  const ws = readWorkspace(e.ws), board = ws?.boards.find((b) => b.id === e.board);
  if (!ws || !board) return undefined;
  const today = localDay();
  return linkData(buildShare(e.kind, ws, board, {
    today, start: startOf(board, today), lang: e.options.lang, withBoard: e.options.withBoard,
    dashboard: board.views.find((v) => v.id === e.options.dashboard && v.type === 'dashboard'),
  }));
}

/**
 * One round: rebuild every share; when one changed, was stopped or lost its board (or `viewer` is a built viewer to
 * publish), write the whole tree again and push it as one commit. Nothing touches the clone or the network otherwise.
 */
async function round(viewer?: string) {
  const all = readAll().filter((e) => e.stop || !e.stopped);
  if (!all.length && !viewer) return;
  const now = new Date().toISOString();
  type Got = { e: Entry; share?: ReturnType<typeof shareOf>; hash?: string; gone?: true; error?: string; work?: boolean };
  const got: Got[] = [];
  for (const e of all) {
    if (e.stop) { got.push({ e, work: true }); continue; }
    try {
      const share = shareOf(e);
      if (!share) { got.push({ e, gone: true, work: true }); continue; }
      const hash = await shareHash(share);
      got.push({ e, share, hash, work: hash !== e.lastHash });
    } catch (err) { got.push({ e, error: (err as Error).message }); }
  }
  const sent: Record<string, string> = {}; // id: the hash sent
  let pushed = false, failure: string | undefined;
  if ((got.some((g) => g.work) || viewer) && lock()) {
    try {
      await ready();
      const dir = join(CLONE, 's'), old = (id: string) => { const f = join(dir, `${id}.json`); return existsSync(f) ? readFileSync(f, 'utf8') : undefined; };
      const files: [string, string][] = [];
      for (const { e, share, hash, work, gone } of got) {
        if (e.stop || gone) continue; // stopped, or its board is gone: absent from the tree
        const was = old(e.id);
        if (!share) { if (was) files.push([e.id, was]); continue; } // its board cannot be read now: as it is online
        if (!work && was) { files.push([e.id, was]); continue; }
        const prev = was ? await unseal(JSON.parse(was), e.key).catch(() => null) : null;
        const history: Online['history'] = prev ? [{ at: now, changes: diffShare(prev.share, share) }, ...prev.history] : [{ at: now, changes: [] }];
        files.push([e.id, JSON.stringify(await seal({ share, history: history.slice(0, HISTORY_MAX) }, e.key))]);
        sent[e.id] = hash!;
      }
      // The whole tree, from scratch but for the viewer, which stays as the last push left it unless a new one is given.
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir);
      for (const [id, text] of files) writeFileSync(join(dir, `${id}.json`), text);
      writeFileSync(join(CLONE, 'README.md'), README);
      writeFileSync(join(CLONE, '.nojekyll'), '');
      writeFileSync(join(CLONE, 'LICENSE'), readFileSync(LICENSE, 'utf8').replace(/\r\n/g, '\n'));
      if (viewer) {
        rmSync(join(CLONE, 'assets'), { recursive: true, force: true });
        for (const f of readdirSync(viewer)) cpSync(join(viewer, f), join(CLONE, f === 'viewer.html' ? 'index.html' : f), { recursive: true });
      }
      await commitAndPush();
      pushed = true;
    } catch (err) { failure = redact((err as Error).message); } finally { unlock(); }
  } else if (viewer) throw new Error('Another Buildplan is publishing: try again in a minute.');
  if (viewer && failure) throw new Error(failure);
  edit((list) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i], g = got.find((x) => x.e.id === e.id);
      if (!g) continue; // made meanwhile: the next round
      if (g.error) { e.lastError = g.error; continue; }
      if (!g.work && !(e.id in sent)) { delete e.lastError; continue; } // nothing to send: it is as online
      if (failure) { e.lastError = failure; continue; }
      if (!pushed) continue; // another process holds the lock: the next round
      if (g.e.stop) list.splice(i, 1);
      else if (g.gone) { Object.assign(e, { stopped: now, note: 'Its board or workspace was deleted, so sharing stopped by itself.' }); delete e.lastError; delete e.lastHash; }
      else if (e.id in sent) { Object.assign(e, { lastHash: sent[e.id], lastPublished: now }); delete e.lastError; } // stopped meanwhile: deleted next round
    }
  });
}

// ---------- One round at a time; when ----------

let queue: Promise<unknown> = Promise.resolve();
let lastPush = 0;
/** Run a round after the ones already asked; resolves when it is done. */
const enqueue = (viewer?: string) => { const p = queue.then(() => round(viewer)); queue = p.catch((e) => console.error('[buildplan shares]', e)); return p; };

let timer: ReturnType<typeof setTimeout> | undefined;
/** A round soon: `ms` from now, and never sooner than a minute after the last push (each push is a GitHub Pages build). */
function soon(ms: number) {
  if (timer) return;
  timer = setTimeout(() => { timer = undefined; enqueue(); }, Math.max(ms, lastPush + 60_000 - Date.now()));
  timer.unref?.();
}

let started = false;
/** Start following the boards: a round every minute, and 3 s after the workspace files change (read every 5 s). */
export function startPublisher() {
  if (started) return;
  started = true;
  let rev = revision();
  setInterval(() => soon(0), 60_000).unref();
  setInterval(() => { const r = revision(); if (r !== rev) { rev = r; soon(3_000); } }, 5_000).unref();
  soon(0);
}

// ---------- What the app asks (server/bridge.ts /api/shares) ----------

/** This board's online shares, for the Share dialog. */
export const listShares = (ws: string, board: string): OnlineEntry[] => readAll().filter((e) => e.ws === ws && e.board === board && !e.stopped).map(view);

/** A new online share of `board`, published now. Its first push can fail (offline): it is kept and tried again. */
export async function createShare(body: Record<string, unknown>): Promise<OnlineEntry> {
  const { ws, board, kind, lang, withBoard, dashboard } = body;
  if (typeof ws !== 'string' || !ID.test(ws) || typeof board !== 'string' || !ID.test(board)) throw new Error('Not a workspace or board id.');
  if (!KINDS.includes(kind as ShareKind)) throw new Error('Not a kind of share.');
  if (dashboard !== undefined && (typeof dashboard !== 'string' || !ID.test(dashboard))) throw new Error('Not a view id.');
  const e: Entry = {
    id: newShareId(), key: newKey(), ws, board, kind: kind as ShareKind,
    options: { lang: lang === 'it' ? 'it' : 'en', withBoard: withBoard !== false, ...(dashboard !== undefined && { dashboard: dashboard as string }) },
    created: new Date().toISOString(),
  };
  if (!shareOf(e)) throw new Error('Its board was deleted.'); // a missing board or Dashboard view says so now, before anything is kept
  edit((all) => all.push(e));
  await enqueue();
  return view(readAll().find((x) => x.id === e.id)!);
}

const entry = (id: string) => {
  const e = SHARE_ID.test(id) ? readAll().find((x) => x.id === id) : undefined;
  if (!e) throw Object.assign(new Error('No online share with that id.'), { status: 404 });
  return e;
};
/** Update now: a round at once. `changed`: whether it sent a new version. */
export async function updateShare(id: string): Promise<OnlineEntry & { changed: boolean }> {
  const before = entry(id).lastPublished;
  await enqueue();
  const e = entry(id);
  return { ...view(e), changed: e.lastPublished !== before };
}
/** Stop sharing: the file is left out of the next push and the entry goes. Offline, it stays marked and goes once a push works. */
export async function stopShare(id: string): Promise<{ stopped: boolean; error?: string }> {
  entry(id);
  edit((all) => { const e = all.find((x) => x.id === id); if (e) e.stop = true; });
  await enqueue();
  const left = readAll().find((x) => x.id === id);
  return left ? { stopped: false, error: left.lastError } : { stopped: true };
}

// ---------- The page that opens the links ----------

/** Publish the built viewer (dist-viewer, `vite build --mode viewer`), its page as index.html: a round like any other. */
export const publishViewer = (from = 'dist-viewer') => enqueue(from);

if (process.argv[1]?.replace(/\\/g, '/').endsWith('server/shares.ts') && process.argv[2] === 'viewer') {
  await publishViewer();
  console.log(`Viewer published: ${SHARE_BASE}`);
}
