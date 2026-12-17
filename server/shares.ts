// Online shares, the publisher (docs/plan.md, phase 13). Runs in the app's local server (server/bridge.ts starts it), on
// this computer only. Each share in the registry (~/.buildplan/shares.json, with the keys: never online, never in a
// workspace file) is rebuilt from its board every minute and soon after any save (the app's or Claude's: the workspace
// files' fingerprint is read every 5 s). When what goes online changed, a version is added to its "What changed", the
// file is sealed (src/online.ts) and pushed to the public repo buildplan-shares, from a clone in ~/.buildplan/shares-repo,
// with the git credentials already on this computer. One push at a time, at most one a minute unless asked; a failed one
// (offline, a rejected push) is kept as the share's error and tried again a minute later.
// `node server/shares.ts viewer` publishes the page that opens the links (npm run shares:viewer builds it first).
import { execFile } from 'node:child_process';
import { closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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
/** Every commit: the same noreply author and the same message, so the history says nothing of what changed. */
const AUTHOR = ['-c', 'user.name=Alessio', '-c', 'user.email=265592666+alessio-create@users.noreply.github.com'];
const KINDS: ShareKind[] = ['plan', 'proposal', 'gantt', 'board', 'dashboard'];

export interface Entry {
  id: string; key: string; ws: string; board: string; kind: ShareKind;
  options: { lang: 'en' | 'it'; withBoard: boolean; dashboard?: string };
  created: string; lastHash?: string; lastPublished?: string; lastError?: string; stop?: true;
}
const readAll = (): Entry[] => (existsSync(REGISTRY) ? JSON.parse(readFileSync(REGISTRY, 'utf8')) : []);
const writeAll = (all: Entry[]) => { mkdirSync(DIR, { recursive: true }); writeWhole(REGISTRY, JSON.stringify(all, null, 1)); };
const edit = (fn: (all: Entry[]) => void) => { const all = readAll(); fn(all); writeAll(all); };
export const linkOf = (e: Pick<Entry, 'id' | 'key'>) => `${SHARE_BASE}#s=${e.id}&k=${e.key}`;
const view = (e: Entry): OnlineEntry => ({ id: e.id, kind: e.kind, options: e.options, created: e.created, lastPublished: e.lastPublished, lastError: e.lastError, link: linkOf(e), ...(e.stop && { stopping: true as const }) });
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function run(cwd: string, args: string[]): Promise<string> {
  return new Promise((ok, no) => execFile('git', args, { cwd, timeout: 120_000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, out, err) => {
    if (!e) return ok(out);
    const line = String(err).split('\n').map((l) => l.trim()).find((l) => /fatal|error|rejected|could not|unable/i.test(l));
    no(new Error(/resolve host|could not connect|timed out|unable to access/i.test(String(err)) ? 'Offline: GitHub could not be reached.' : line ?? e.message));
  }));
}
const git = (...args: string[]) => run(CLONE, args);

/** The clone, as the remote has it now: it is only a cache of the remote, so a commit that never went is dropped and made again. */
async function sync() {
  if (!existsSync(join(CLONE, '.git'))) {
    rmSync(CLONE, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    await run(DIR, ['clone', '-q', REMOTE, CLONE]);
    await git('config', 'core.autocrlf', 'false');
  } else {
    await git('fetch', '-q', 'origin');
    await git('reset', '-q', '--hard', 'origin/main');
  }
}
/** Commit what changed in the clone and push it; a push the remote refuses is rebased on it once and pushed again. */
async function push(message: string) {
  if (!(await git('status', '--porcelain')).trim()) return;
  await git('add', '-A');
  await git(...AUTHOR, 'commit', '-q', '-m', message);
  try { await git('push', '-q', 'origin', 'HEAD:main'); } catch {
    await git('pull', '-q', '--rebase', 'origin', 'main');
    await git('push', '-q', 'origin', 'HEAD:main');
  }
}

/**
 * One publisher per BUILDPLAN_HOME at a time, across processes (a dev and a preview server on the same folder): a lock
 * file made only if absent; one older than 3 minutes was left by a process that died, and is taken.
 */
function lock(): boolean {
  mkdirSync(DIR, { recursive: true });
  try { closeSync(openSync(LOCK, 'wx')); return true; } catch {
    try { if (Date.now() - statSync(LOCK).mtimeMs > 180_000) { rmSync(LOCK, { force: true }); return lock(); } } catch { /* gone meanwhile */ }
    return false;
  }
}

/** The share an entry sends, as it goes online, from its board as it is now. Throws when the board or its view is gone. */
function shareOf(e: Entry) {
  const ws = readWorkspace(e.ws), board = ws?.boards.find((b) => b.id === e.board);
  if (!ws || !board) throw new Error('Its board was deleted: stop sharing it.');
  const today = localDay();
  return linkData(buildShare(e.kind, ws, board, {
    today, start: startOf(board, today), lang: e.options.lang, withBoard: e.options.withBoard,
    dashboard: board.views.find((v) => v.id === e.options.dashboard && v.type === 'dashboard'),
  }));
}

/**
 * One round: rebuild every share, and seal, commit and push those whose content changed (and delete those stopped).
 * Nothing touches the clone or the network when nothing changed.
 */
async function round() {
  const all = readAll();
  if (!all.length) return;
  const now = new Date().toISOString();
  const work: { e: Entry; share?: Awaited<ReturnType<typeof shareOf>>; hash?: string }[] = [];
  const failed: Record<string, string> = {};
  for (const e of all) {
    if (e.stop) { work.push({ e }); continue; }
    try {
      const share = shareOf(e), hash = await shareHash(share);
      if (hash !== e.lastHash) work.push({ e, share, hash });
    } catch (err) { failed[e.id] = (err as Error).message; }
  }
  const done: Record<string, string | null> = {}; // the hash sent, or null: deleted
  if (work.length && lock()) {
    try {
      await sync();
      mkdirSync(join(CLONE, 's'), { recursive: true });
      for (const { e, share, hash } of work) {
        const file = join(CLONE, 's', `${e.id}.json`);
        if (!share) { rmSync(file, { force: true }); done[e.id] = null; continue; }
        const was = existsSync(file) ? await unseal(JSON.parse(readFileSync(file, 'utf8')), e.key).catch(() => null) : null;
        const history: Online['history'] = was ? [{ at: now, changes: diffShare(was.share, share) }, ...was.history] : [{ at: now, changes: [] }];
        writeFileSync(file, JSON.stringify(await seal({ share, history: history.slice(0, HISTORY_MAX) }, e.key)));
        done[e.id] = hash!;
      }
      await push('update');
      lastPush = Date.now();
    } catch (err) {
      for (const { e } of work) { failed[e.id] = (err as Error).message; delete done[e.id]; }
    } finally { rmSync(LOCK, { force: true }); }
  }
  edit((list) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (done[e.id] === null) list.splice(i, 1);
      else if (e.id in done) { Object.assign(e, { lastHash: done[e.id], lastPublished: now }); delete e.lastError; } // stopped meanwhile: deleted next round
      else if (e.id in failed) e.lastError = failed[e.id];
      else if (!work.some((w) => w.e.id === e.id)) delete e.lastError; // nothing to send: it is as online
    }
  });
}

// ---------- One round at a time; when ----------

let queue: Promise<unknown> = Promise.resolve();
let lastPush = 0;
/** Run a round after the ones already asked; resolves when it is done. */
const enqueue = () => { const p = queue.then(round); queue = p.catch((e) => console.error('[buildplan shares]', e)); return p; };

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
export const listShares = (ws: string, board: string): OnlineEntry[] => readAll().filter((e) => e.ws === ws && e.board === board).map(view);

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
  shareOf(e); // a missing board or Dashboard view says so now, before anything is kept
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
/** Stop sharing: the file is deleted from the repo and the entry goes. Offline, it stays marked and goes once a push works. */
export async function stopShare(id: string): Promise<{ stopped: boolean; error?: string }> {
  entry(id);
  edit((all) => { const e = all.find((x) => x.id === id); if (e) e.stop = true; });
  await enqueue();
  const left = readAll().find((x) => x.id === id);
  return left ? { stopped: false, error: left.lastError } : { stopped: true };
}

// ---------- The page that opens the links ----------

/** Copy the built viewer (dist-viewer, `vite build --mode viewer`) into the repo, its page as index.html, and push it. */
export async function publishViewer(from = 'dist-viewer') {
  if (!lock()) throw new Error('Another Buildplan is publishing: try again in a minute.');
  try {
    await sync();
    rmSync(join(CLONE, 'assets'), { recursive: true, force: true });
    for (const f of readdirSync(from)) cpSync(join(from, f), join(CLONE, f === 'viewer.html' ? 'index.html' : f), { recursive: true });
    await push('viewer');
  } finally { rmSync(LOCK, { force: true }); }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('server/shares.ts') && process.argv[2] === 'viewer') {
  await publishViewer();
  console.log(`Viewer published: ${SHARE_BASE}`);
}
