// Online shares, the publisher (docs/plan.md, phase 13). Runs in the app's local server (server/bridge.ts starts it), on
// this computer only. Each share in the registry (~/.buildplan/shares.json, with the keys: never online, never in a
// workspace file) is rebuilt from its board every minute and soon after any save (the app's or Claude's: the workspace
// files' fingerprint is read every 5 s). When what goes online changed, a version is added to its "What changed", the
// file is sealed (src/online.ts) and pushed to the public repo buildplan-shares, through a bare repo in
// ~/.buildplan/shares-repo (objects only, no working tree), with the git credentials already on this computer.
// What is online is the remote's, not this registry's: other computers and other BUILDPLAN_HOMEs publish there too. So
// each push starts from the remote's tip as fetched, changes only the s/<id>.json files of this registry (written, or
// removed when stopped here) and the site files when publishing the viewer (or when missing), and goes as ONE commit
// with no parent: the repo keeps no history, so a stopped share leaves no older version behind ("What changed" lives
// inside each file). It is pushed with a lease on that tip: if anyone pushed meanwhile, this round is dropped and the
// next one starts again from theirs. One push at a time, at most one a minute unless asked; a failed one (offline) is
// kept as the share's error and tried again a minute later. A share whose board or workspace cannot be read stays online
// as it was; after 24 hours of that it stops by itself.
// `node server/shares.ts viewer` publishes the page that opens the links (npm run shares:viewer builds it first).
// Since phase 19 the same loop takes the clients' comments onto the cards every minute (listen, server/comments.ts pull),
// after telling Supabase which write token each share takes (connect), as this install's publisher: only a share
// Supabase registered goes online with comments on, and one it no longer holds is registered again or goes on with
// comments off. A share that stops is always taken off there too, asked until confirmed, and stays here as stopped.
// `node server/shares.ts enrol` (npm run shares:enrol) enrols this install as a publisher, once.
import { execFile, execSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIR, readWorkspace, revision, writeWhole } from './store.ts';
import { ID, addedViewId, type Board, type View } from '../src/model.ts';
import { SHARE_BASE, startOf } from '../src/proposal.ts';
import { SEND, buildShare, buildViews, linkData, type ShareKind, type ViewKind } from '../src/share.ts';
import { liveSearch } from '../src/dashboard.ts';
import { HISTORY_MAX, SHARE_ID, diffShare, newKey, newShareId, seal, shareHash, unseal, type Online, type OnlineEntry } from '../src/online.ts';
import { pull, withTalk, type Talk } from './comments.ts';
import { Busy, SUPABASE_URL, read, register, unregister } from '../src/supabase.ts';

export const REGISTRY = join(DIR, 'shares.json');
export const CLONE = join(DIR, 'shares-repo');
const LOCK = join(DIR, 'shares.lock');
/** The public repo GitHub Pages serves at SHARE_BASE. BUILDPLAN_SHARES_REPO: another remote (the tests use a local one). */
const REMOTE = process.env.BUILDPLAN_SHARES_REPO ?? 'https://github.com/alessio-create/buildplan-shares.git';
/** Every commit: the same noreply author and committer, whatever this computer's git identity, and the message "update". */
const NAME = 'Alessio', EMAIL = '265592666+alessio-create@users.noreply.github.com';
const AUTHOR = ['-c', `user.name=${NAME}`, '-c', `user.email=${EMAIL}`];
const LICENSE = fileURLToPath(new URL('../LICENSE', import.meta.url));
/** The built viewer, if this copy has one: sent by a round that finds the remote without its page. */
const BUILT = fileURLToPath(new URL('../dist-viewer', import.meta.url));
const DAY = 24 * 3_600_000;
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
  /** `kind` bundle: several views, `options.kinds`. A proposal: only an entry made before phase 15, still followed. */
  id: string; key: string; ws: string; board: string; kind: ShareKind;
  /**
   * `document`: the Document view the plan was shared from. While it exists the plan follows its language and Prices, so
   * Prices off there takes the price out of the next version; `lang` and `prices` are what was picked when it was made,
   * used only with no such view (none on the board then, or deleted since). Every share made since phase 16 has one (the
   * board's Plan). Made before `document`: the board's first, never the Plan phase 16 added to a board that had none (the
   * share was made with its own language and prices then).
   * `whole`: made since phase 16, its Dashboard counts every card. Without it (made before), `filter`, its Dashboard's
   * filter as the file held it, taken once (adopt): the client sees what he saw.
   */
  options: { lang: 'en' | 'it'; withBoard: boolean; dashboard?: string; prices?: boolean; kinds?: ViewKind[]; document?: string; whole?: true; filter?: View['filter'] };
  created: string; lastHash?: string; lastPublished?: string; lastError?: string; stop?: true;
  /** Stopped, when: by Stop sharing (its key is dropped), or by itself (its board or workspace missing for 24 hours; `note` says why). Kept for the record; never online again. */
  stopped?: string; note?: string;
  /** Since when its board or workspace cannot be read (a sync placeholder, a restore, an undo): online as it was meanwhile. */
  missingSince?: string;
  /** Since phase 19: the clients' messages read so far (the cursor) and when the client last opened the page (server/comments.ts). */
  talk?: Talk;
  /** Supabase took its registration (connect): only then it goes online with comments on, and its messages are read. Gone when Supabase refuses it later. */
  registered?: true;
  /** Why its last registration did not go through, for the Share dialog ("Comments not connected: …"); tried again every minute. */
  talkError?: string;
}
const readAll = (): Entry[] => (existsSync(REGISTRY) ? JSON.parse(readFileSync(REGISTRY, 'utf8')) : []);
const writeAll = (all: Entry[]) => { mkdirSync(DIR, { recursive: true }); writeWhole(REGISTRY, JSON.stringify(all, null, 1)); };
const edit = (fn: (all: Entry[]) => void) => { const all = readAll(); fn(all); writeAll(all); };
export const linkOf = (e: Pick<Entry, 'id' | 'key'>) => `${SHARE_BASE}#s=${e.id}&k=${e.key}`;
/** The plan's language and prices as it goes now: its Document view's, else the ones it was made with. */
function planOptions(e: Entry, board: Board | undefined): { lang: 'en' | 'it'; prices?: true } {
  const doc = board?.views.find((v) => v.type === 'document' && (e.options.document ? v.id === e.options.document : e.options.whole || v.id !== addedViewId(board, 'document')));
  const prices = doc ? doc.prices === true : e.options.prices === true;
  return { lang: doc ? doc.lang ?? 'en' : e.options.lang, ...(prices && { prices: true as const }) };
}
const view = (e: Entry, board?: Board): OnlineEntry => ({
  id: e.id, kind: e.kind, options: { ...e.options, ...(board && { prices: undefined, ...planOptions(e, board) }) }, created: e.created, lastPublished: e.lastPublished, lastError: e.lastError, link: linkOf(e), ...(e.stop && { stopping: true as const }), ...(e.talk?.opened && { opened: e.talk.opened }), ...(e.talk?.openedBy && { openedBy: e.talk.openedBy }), ...(e.talkError && { talkError: e.talkError }) });
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** A git message without the user:token@ of any URL in it: it goes to the registry, the app and the log. */
export const redact = (s: string) => s.replace(/\/\/[^\s/@'"]+@/g, '//').replace(/[^\s/@'":]+:[^\s/@'"]+@/g, '');

function run(cwd: string, args: string[], more: Record<string, string> = {}, input = ''): Promise<string> {
  touchLock();
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: NAME, GIT_AUTHOR_EMAIL: EMAIL, GIT_COMMITTER_NAME: NAME, GIT_COMMITTER_EMAIL: EMAIL, ...more };
  return new Promise((ok, no) => {
    const child = execFile('git', args, { cwd, timeout: 120_000, maxBuffer: 1 << 28, windowsHide: true, env }, (e, out, err) => {
      if (!e) return ok(out);
      const line = String(err).split('\n').map((l) => l.trim()).find((l) => /fatal|error|rejected|could not|unable/i.test(l));
      no(new Error(redact(/resolve host|could not connect|timed out|unable to access/i.test(String(err)) ? 'Offline: GitHub could not be reached.' : line ?? e.message)));
    });
    child.stdin?.on('error', () => { /* git ended first: its exit says why */ }).end(input);
  });
}
/** git in the bare repo; GIT_DIR so a broken one is never taken for a repo above it. */
const git = (...args: string[]) => run(CLONE, args, { GIT_DIR: CLONE });

/**
 * One publisher per BUILDPLAN_HOME at a time, across processes (a dev and a preview server on the same folder): a lock
 * file made only if absent, holding our pid and a random token. Its holder refreshes it before every git step (each one
 * at most 120 s), so one untouched for 5 minutes was left by a process that died: it is moved aside under a name of our
 * own (only one process can move it) and made again. Its holder checks it still holds it just before pushing, and only
 * its holder deletes it. The lock only saves work: what keeps two pushes from undoing each other is the push's lease.
 */
const LOCK_STALE = 5 * 60_000;
let token: string | undefined;
/** Since when this process has seen each share's board missing: the 24 hours count only while Buildplan runs and watches. */
const watchedMissing = new Map<string, number>();
function lock(): boolean {
  mkdirSync(DIR, { recursive: true });
  const mine = `${process.pid} ${randomUUID()}`;
  const make = () => { writeFileSync(LOCK, mine, { flag: 'wx' }); token = mine; return true; };
  try { return make(); } catch {
    try {
      if (Date.now() - statSync(LOCK).mtimeMs <= LOCK_STALE) return false;
      const aside = `${LOCK}.${randomUUID()}`;
      renameSync(LOCK, aside);
      rmSync(aside, { force: true });
      return make();
    } catch { return false; } // moved or made by another process meanwhile
  }
}
const ours = () => { try { return token !== undefined && readFileSync(LOCK, 'utf8') === token; } catch { return false; } };
function touchLock() { if (ours()) { const t = new Date(); utimesSync(LOCK, t, t); } }
function unlock() { if (ours()) rmSync(LOCK, { force: true }); token = undefined; }

/**
 * The bare repo: objects only, a cache. A missing or broken one, or the working-tree clone of earlier versions, is made
 * again, with the noreply identity in its own config.
 */
async function ready() {
  try {
    if (!readFileSync(join(CLONE, 'config'), 'utf8').includes(EMAIL)) throw new Error('not ours');
    await git('rev-parse', '--git-dir');
  } catch {
    rmSync(CLONE, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    await run(DIR, ['init', '-q', '--bare', CLONE]);
    for (const [k, v] of [['user.name', NAME], ['user.email', EMAIL], ['remote.origin.url', REMOTE]]) await git('config', k, v);
  }
}

/** The remote's main as it is now: its commit, or '' when it has none (a new, empty repo). */
const remoteTip = async () => (await git('ls-remote', 'origin', 'refs/heads/main')).split('\t')[0].trim();

/** The share an entry sends, as it goes online, from its board as it is now; undefined when its board or workspace is gone. */
export function shareOf(e: Entry) {
  const ws = readWorkspace(e.ws), board = ws?.boards.find((b) => b.id === e.board);
  if (!ws || !board) return undefined;
  const today = localDay(), plan = planOptions(e, board);
  // The Dashboard it was made from, else the board's (a second one went in phase 16: src/model.ts fixViews).
  const dashboard = board.views.find((v) => v.id === e.options.dashboard && v.type === 'dashboard') ?? board.views.find((v) => v.type === 'dashboard');
  const o = {
    today, start: startOf(board, today), lang: plan.lang, withBoard: e.options.withBoard, prices: plan.prices === true,
    dashboard, dashboardFilter: e.options.whole ? undefined : liveSearch(board, e.options.filter ?? dashboard?.filter ?? {}),
  };
  const share = e.kind === 'bundle' ? buildViews(e.options.kinds ?? [], ws, board, o) : buildShare(e.kind, ws, board, o);
  // Comments on (the items' refs, the replies) only once Supabase registered the share: without, the page shows no Comment.
  return linkData(e.registered || talkOff() ? withTalk(share, e.id, e.key, board) : share);
}

/**
 * Once for each share made before phase 16, from its board as the file holds it (before fixViews drops a second view of a
 * type): `filter`, the filter of the Dashboard it counted with; and when it followed a second Plan, the first instead (the
 * one kept). Run as the publisher starts, before any board is saved with its four views. A board that cannot be read
 * now is tried at the next start; meanwhile its Dashboard's filter counts, as before.
 */
export function adopt() {
  const todo = readAll().filter((e) => !e.options.whole && !e.options.filter);
  if (!todo.length) return;
  edit((all) => {
    for (const e of all.filter((x) => todo.some((t) => t.id === x.id))) {
      let board: Board | undefined;
      try { board = readWorkspace(e.ws, true)?.boards.find((b) => b.id === e.board); } catch { continue; }
      if (!board) continue;
      const of = (type: View['type']) => board.views.filter((v) => v.type === type);
      const dash = of('dashboard').find((v) => v.id === e.options.dashboard) ?? of('dashboard')[0];
      e.options.filter = structuredClone(dash?.filter ?? {});
      const plans = of('document');
      if (plans.slice(1).some((v) => v.id === e.options.document)) e.options.document = plans[0].id;
    }
  });
}

/** What a share's dialog says while its board or workspace cannot be read. */
const missingNote = (since: string) =>
  `Its board or workspace cannot be read since ${new Date(since).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}: the client still sees the last version. If it is not back within 24 hours, sharing stops by itself.`;

/**
 * One round: rebuild every share of this registry; when one changed or was stopped (or `viewer` is a built viewer to
 * publish), start from the remote's tree, change only those files, and push it as one commit with a lease on that tip.
 * Nothing touches the network otherwise. A viewer round leaves every share as it is online.
 */
async function round(viewer?: string) {
  const list = readAll();
  const all = viewer ? [] : list.filter((e) => e.stop || !e.stopped);
  if (!all.length && !viewer) return;
  const now = Date.now(), at = new Date(now).toISOString();
  type Got = { e: Entry; share?: ReturnType<typeof shareOf>; hash?: string; gone?: true; missing?: string; error?: string; work?: boolean };
  const got: Got[] = [];
  for (const e of all) {
    if (e.stop) { got.push({ e, work: true }); continue; }
    try {
      const share = shareOf(e);
      if (!share) { // its board or workspace cannot be read: online as it was, stopped after 24 hours of that
        const since = e.missingSince ?? at; // shown in the dialog
        if (!watchedMissing.has(e.id)) watchedMissing.set(e.id, now); // a restart counts again: not the time Buildplan was closed
        got.push(now - watchedMissing.get(e.id)! >= DAY ? { e, gone: true, work: true } : { e, missing: since });
        continue;
      }
      watchedMissing.delete(e.id);
      const hash = await shareHash(share);
      got.push({ e, share, hash, work: hash !== e.lastHash });
    } catch (err) { got.push({ e, error: (err as Error).message }); }
  }
  const sent: Record<string, string> = {}; // id: the hash sent
  let pushed = false, lost = false, failure: string | undefined;
  if ((got.some((g) => g.work) || viewer) && lock()) {
    const tmp = mkdtempSync(join(tmpdir(), 'buildplan-round-'));
    try {
      await ready();
      // The tree to send starts as the remote's: other computers' and other homes' shares stay as they are.
      const tip = await remoteTip();
      if (tip) await git('fetch', '-q', 'origin', tip);
      const ix = (args: string[], input?: string) => run(CLONE, args, { GIT_DIR: CLONE, GIT_INDEX_FILE: join(tmp, 'index') }, input);
      await ix(tip ? ['read-tree', tip] : ['read-tree', '--empty']);
      const online = new Set(tip ? (await git('ls-tree', '-r', '-z', '--name-only', tip)).split('\0').filter(Boolean) : []);
      const drop: string[] = [], put: [string, string][] = []; // paths out; [path, a file with its content] in
      const write = (path: string, text: string) => { const f = join(tmp, `f${put.length}`); writeFileSync(f, text); put.push([path, f]); };
      for (const { e, share, hash, work, gone } of got) {
        const path = `s/${e.id}.json`, was = online.has(path);
        if (e.stop || gone) { drop.push(path); continue; }
        if (!share || (!work && was)) continue; // cannot be read now, or as it is online: left as it is
        const prev = was ? await unseal(JSON.parse(await git('cat-file', 'blob', `${tip}:${path}`)), e.key).catch(() => null) : null;
        const changes = prev ? diffShare(prev.share, share) : [];
        // Only a reply to the client or the items' refs changed (phase 19): no new version in "What changed".
        const history: Online['history'] = prev ? (changes.length ? [{ at, changes }, ...prev.history] : prev.history) : [{ at, changes: [] }];
        write(path, JSON.stringify(await seal({ share, history: history.slice(0, HISTORY_MAX) }, e.key)));
        sent[e.id] = hash!;
      }
      for (const e of list) if (!viewer && e.stopped) drop.push(`s/${e.id}.json`); // stopped here before: never back online
      // The site: replaced by a viewer round; otherwise only what is missing (the page, if this copy has a build).
      const site: Record<string, string> = { 'README.md': README, '.nojekyll': '', LICENSE: readFileSync(LICENSE, 'utf8').replace(/\r\n/g, '\n') };
      for (const [path, text] of Object.entries(site)) if (viewer || !online.has(path)) write(path, text);
      const page = viewer ?? (!online.has('index.html') && existsSync(join(BUILT, 'viewer.html')) ? BUILT : undefined);
      if (page) {
        for (const p of online) if (p === 'index.html' || p.startsWith('assets/')) drop.push(p);
        for (const f of readdirSync(page, { recursive: true }) as string[]) {
          if (!statSync(join(page, f)).isFile()) continue;
          const path = f.replace(/\\/g, '/');
          put.push([path === 'viewer.html' ? 'index.html' : path, join(page, f)]);
        }
      }
      const ids = put.length ? (await git('hash-object', '-w', '--no-filters', '--', ...put.map(([, f]) => f))).trim().split('\n') : [];
      const lines = [...drop.filter((p) => online.has(p)).map((p) => `0 ${'0'.repeat(40)}\t${p}`), ...put.map(([p], i) => `100644 ${ids[i]}\t${p}`)];
      await ix(['update-index', '--index-info'], lines.join('\n') + '\n');
      const tree = (await ix(['write-tree'])).trim();
      if (!tip || tree !== (await git('rev-parse', `${tip}^{tree}`)).trim()) { // else: online already
        const commit = (await git(...AUTHOR, 'commit-tree', tree, '-m', 'update')).trim();
        if (!ours()) lost = true; // another process took the lock: its round goes instead
        else {
          try {
            await git('push', '-q', `--force-with-lease=refs/heads/main:${tip}`, 'origin', `${commit}:refs/heads/main`);
            lastPush = Date.now();
          } catch (err) { if ((await remoteTip()) === tip) throw err; lost = true; } // someone pushed meanwhile: next round
        }
      }
      pushed = !lost;
    } catch (err) {
      failure = redact((err as Error).message);
      // A cache: a damaged one (git's own check fails) is fetched again next round; an offline round keeps it.
      // Only while the lock is ours: never under another process's fetch or push.
      if (ours() && !(await git('fsck', '--no-progress').then(() => true, () => false))) rmSync(CLONE, { recursive: true, force: true });
    } finally { unlock(); rmSync(tmp, { recursive: true, force: true }); }
  } else if (viewer) throw new Error('Another Buildplan is publishing: try again in a minute.');
  if (viewer && failure) throw new Error(failure);
  if (viewer && lost) throw new Error('Another Buildplan published meanwhile: try again in a minute.');
  if (viewer) return;
  let forgot = false;
  edit((list) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i], g = got.find((x) => x.e.id === e.id);
      if (!g) continue; // made meanwhile: the next round
      if (g.share) delete e.missingSince; // back
      if (g.error) { e.lastError = g.error; continue; }
      if (g.missing) {
        if (!e.missingSince) console.warn(`[buildplan shares] share ${e.id}: its board or workspace cannot be read; it stays online as it was, and stops by itself if not back within 24 hours.`);
        Object.assign(e, { missingSince: g.missing, lastError: missingNote(g.missing) });
        continue;
      }
      if (!g.work && !(e.id in sent)) { delete e.lastError; continue; } // nothing to send: it is as online
      if (failure) { e.lastError = failure; continue; }
      if (!pushed) continue; // another process holds the lock or pushed first: the next round
      if (g.e.stop || g.gone) { // kept, as stopped: a reply to a comment written on it is refused from now (stoppedShares)
        forget(e.id);
        forgot = true;
        Object.assign(e, { stopped: at }, g.e.stop ? { key: '' } : { note: 'Its board or workspace could not be read for 24 hours, so sharing stopped by itself.' }); // Stop sharing: its key goes
        if (!g.e.stop) console.warn(`[buildplan shares] share ${e.id}: stopped, its board or workspace could not be read for 24 hours.`);
        delete e.stop; delete e.lastError; delete e.lastHash; delete e.missingSince; delete e.talk; delete e.registered; delete e.talkError;
      } else if (e.id in sent) { Object.assign(e, { lastHash: sent[e.id], lastPublished: at }); delete e.lastError; } // stopped meanwhile: deleted next round
    }
  });
  if (forgot && !talkOff()) forgetGone().catch((e) => console.error('[buildplan comments]', e));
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

/** The unit tests: no call to Supabase (src/talk.test.ts drives pull itself), and every share goes online with comments on. */
const talkOff = () => !!process.env.BUILDPLAN_NO_TALK;
/** The calls to Supabase (src/supabase.ts): in one place, so src/shares.test.ts can stand in for it. */
export const supa = { register, unregister, read };

const PUBLISHER = join(DIR, 'shares-publisher.key'), SECRET = /^[A-Za-z0-9_-]{43}$/;
/**
 * This install's publisher secret: 32 random bytes, made on first use, kept beside the registry and nowhere else (never
 * in the repo, a link, a shared file or GitHub). Supabase holds only its sha256, put there once by the database's owner
 * (npm run shares:enrol), and registers or unregisters a share only for whoever sends the secret (server/comments.sql).
 * Only ever a whole secret: a file that is empty or damaged is replaced by a new one (written beside, then renamed), which
 * Supabase does not know until `npm run shares:enrol` is run again; one that can be neither read nor replaced throws.
 */
export function publisher(): string {
  const kept = () => { try { return readFileSync(PUBLISHER, 'utf8').trim(); } catch { return ''; } };
  if (!SECRET.test(kept())) {
    if (existsSync(PUBLISHER)) console.warn('[buildplan comments] shares-publisher.key was empty or damaged: a new publisher key was made. Run "npm run shares:enrol" again.');
    mkdirSync(DIR, { recursive: true });
    const tmp = `${PUBLISHER}.${process.pid}.tmp`;
    writeFileSync(tmp, newKey(), { mode: 0o600 });
    try { renameSync(tmp, PUBLISHER); } finally { rmSync(tmp, { force: true }); }
  }
  const secret = kept(); // the file's, also when another process wrote it a moment ago
  if (!SECRET.test(secret)) throw new Error('The publisher key (shares-publisher.key) could not be read or made.');
  return secret;
}

/** The ids of stopped shares Supabase has not confirmed it unregistered: asked again every minute (forgetGone). */
const FORGET = join(DIR, 'shares-forget.json');
const toForget = (): string[] => { try { return JSON.parse(readFileSync(FORGET, 'utf8')); } catch { return []; } };

const NOT_ENROLLED = 'this Buildplan is not enrolled as a publisher in Supabase. Run "npm run shares:enrol" once.';
/**
 * Tell Supabase which write token each of these shares takes, so its page can send and read comments and no one without
 * the link can. Each entry is read from the registry again right before its call, and again once Supabase answered: one
 * stopped meanwhile (here, or by another server on this folder) is left out, or unregistered again.
 * Refused (this install is not enrolled) or failed: the entry is no longer `registered` and keeps why (`talkError`, shown
 * in the Share dialog), the share stays or goes online with comments off, and it is tried again the next minute. True
 * when what goes online changed: comments on, or off.
 */
async function connect(ids: string[]): Promise<boolean> {
  let news = false;
  for (const id of ids) {
    const e = readAll().find((x) => x.id === id);
    if (!e || e.stop || e.stopped) continue;
    let why: string | undefined;
    try { if (!(await supa.register(id, e.key, publisher()))) why = NOT_ENROLLED; } catch (err) { why = (err as Error).message; }
    const now = readAll().find((x) => x.id === id);
    if (!now || now.stop || now.stopped) { forget(id); continue; } // stopped while Supabase answered: what landed there goes
    if (why === now.talkError && !why === !!now.registered) continue; // as the registry says already
    edit((all) => { const x = all.find((y) => y.id === id); if (!x) return; if (why) { x.talkError = why; delete x.registered; } else { x.registered = true; delete x.talkError; } });
    if (why) console.warn(`[buildplan comments] share ${id}: comments not connected: ${why}`);
    news ||= !why !== !!now.registered;
  }
  return news;
}
/** A share that stopped: its id is kept to unregister, whatever the registry believed (Supabase answers true for one it never had). */
function forget(id: string) {
  if (!talkOff()) writeWhole(FORGET, JSON.stringify([...new Set([...toForget(), id])]));
}
/**
 * The registrations and messages of the stopped shares leave Supabase: each id stays on the list until Supabase answers
 * true. Refused (not enrolled), offline or without a publisher key: the rest would get the same answer, so the next minute.
 */
async function forgetGone() {
  for (const id of toForget()) {
    try { if (!(await supa.unregister(id, publisher()))) return; } catch { return; }
    writeWhole(FORGET, JSON.stringify(toForget().filter((x) => x !== id)));
  }
}
/**
 * Every minute: the shares this registry has online and not registered for comments yet are (connect), the stopped ones
 * unregistered (forgetGone), and the clients' messages of the registered ones put onto their cards (server/comments.ts
 * pull), each share's cursor and last opening kept in its entry. Whether a share is still registered is Supabase's to
 * say: a read it answers "not registered" has the share registered again, and refused, comments go off. One at a time;
 * offline, the next minute does it again.
 * Never throws, a timer calls it: a registry that cannot be read is said in the log and read again the next minute.
 */
let listening: Promise<void> | undefined;
export function listen(): Promise<void> {
  if (talkOff()) return Promise.resolve();
  listening ??= (async () => {
    const on = () => readAll().filter((e) => !e.stop && !e.stopped);
    if (await connect(on().filter((e) => !e.registered).map((e) => e.id))) soon(0);
    await forgetGone();
    const lost: string[] = []; // registered here, not there any more (Supabase says, at the read): asked again, once
    const next = await pull(on().filter((e) => e.registered), (id, ...more) => supa.read(id, ...more).catch((err) => { if (err instanceof Busy) lost.push(id); throw err; }));
    if (Object.keys(next).length) edit((all) => { for (const e of all) if (next[e.id]) e.talk = next[e.id]; });
    if (await connect(lost)) soon(0);
  })().catch((e) => console.error('[buildplan comments]', e)).finally(() => { listening = undefined; });
  return listening;
}

let started = false;
/** Start following the boards: a round every minute, and 3 s after the workspace files change (read every 5 s); the clients' messages every minute. */
export function startPublisher() {
  if (started) return;
  started = true;
  try { adopt(); } catch (e) { console.error(`Buildplan: online shares from before phase 16 not adopted: ${(e as Error).message}`); }
  let rev = revision();
  setInterval(() => soon(0), 60_000).unref();
  setInterval(listen, 60_000).unref();
  setTimeout(listen, 5_000).unref();
  setInterval(() => { const r = revision(); if (r !== rev) { rev = r; soon(3_000); } }, 5_000).unref();
  soon(0);
}

// ---------- What the app asks (server/bridge.ts /api/shares) ----------

/**
 * The ids of this board's shares stopped here: a reply to a comment written on one has no page to go to, so the card
 * offers none and the server refuses it. A share this registry does not hold is online from another computer or home,
 * whose Buildplan sends the reply.
 */
export const stoppedShares = (ws: string, board: string) => readAll().filter((e) => e.ws === ws && e.board === board && (e.stop || e.stopped)).map((e) => e.id);

/** This board's online shares, for the Share dialog. */
export function listShares(ws: string, board: string): OnlineEntry[] {
  const mine = readAll().filter((e) => e.ws === ws && e.board === board && !e.stopped);
  const b = mine.length ? readWorkspace(ws)?.boards.find((x) => x.id === board) : undefined;
  return mine.map((e) => view(e, b));
}

/**
 * A new online share of `board`, published now: `kinds`, the views it sends (one, or several as a bundle; `kind` alone
 * still means one); `document`, the Document view whose language and Prices its plan follows. Its first push can fail
 * (offline): it is kept and tried again.
 */
export async function createShare(body: Record<string, unknown>): Promise<OnlineEntry> {
  const { ws, board, kind, kinds, lang, withBoard, dashboard, prices } = body;
  // The board's Plan, so the plan follows its language and Prices (every board has one since phase 16).
  const document = body.document ?? (typeof ws === 'string' && ID.test(ws) ? readWorkspace(ws)?.boards.find((b) => b.id === board)?.views.find((v) => v.type === 'document')?.id : undefined);
  if (typeof ws !== 'string' || !ID.test(ws) || typeof board !== 'string' || !ID.test(board)) throw new Error('Not a workspace or board id.');
  const list = Array.isArray(kinds) ? kinds : [kind];
  if (!list.length || list.length > SEND.length || new Set(list).size !== list.length || !list.every((k) => SEND.some((x) => x === k))) throw new Error('Not a kind of share.');
  for (const id of [dashboard, document]) if (id !== undefined && (typeof id !== 'string' || !ID.test(id))) throw new Error('Not a view id.');
  const picked = SEND.filter((k) => list.includes(k));
  const e: Entry = {
    id: newShareId(), key: newKey(), ws, board, kind: picked.length === 1 ? picked[0] : 'bundle',
    options: {
      lang: lang === 'it' ? 'it' : 'en', withBoard: withBoard !== false, ...(dashboard !== undefined && { dashboard: dashboard as string }),
      ...(prices === true && { prices: true }), ...(picked.length > 1 && { kinds: picked }), ...(document !== undefined && { document: document as string }),
      whole: true,
    },
    created: new Date().toISOString(),
  };
  if (!shareOf(e)) throw new Error('Its board was deleted.'); // a missing board or Dashboard view says so now, before anything is kept
  edit((all) => all.push(e));
  // Registered for comments before it goes online, when Supabase answers within 5 s; refused, offline or slower, it goes
  // online now with comments off, and with them on at the round after Supabase said yes.
  if (!talkOff()) await Promise.race([connect([e.id]).catch((err) => console.error('[buildplan comments]', err)), new Promise((r) => setTimeout(r, 5_000).unref())]);
  await enqueue();
  return listShares(ws, board).find((x) => x.id === e.id)!;
}

const entry = (id: string) => {
  const e = SHARE_ID.test(id) ? readAll().find((x) => x.id === id) : undefined;
  if (!e) throw Object.assign(new Error('No online share with that id.'), { status: 404 });
  return e;
};
/** Update now: the clients' comments read and a round, at once. `changed`: whether it sent a new version. */
export async function updateShare(id: string): Promise<OnlineEntry & { changed: boolean }> {
  const before = entry(id).lastPublished;
  await listen();
  await enqueue();
  const e = entry(id);
  return { ...(listShares(e.ws, e.board).find((x) => x.id === id) ?? view(e)), changed: e.lastPublished !== before };
}
/** Stop sharing: the file is left out of the next push and the entry stays as stopped, without its key. Offline, it stays marked and stops once a push works. */
export async function stopShare(id: string): Promise<{ stopped: boolean; error?: string }> {
  entry(id);
  edit((all) => { const e = all.find((x) => x.id === id); if (e) e.stop = true; });
  await enqueue();
  const left = readAll().find((x) => x.id === id && !x.stopped);
  return left ? { stopped: false, error: left.lastError } : { stopped: true };
}

// ---------- The page that opens the links ----------

/** Publish the built viewer (dist-viewer, `vite build --mode viewer`), its page as index.html: a round like any other. */
export const publishViewer = (from = BUILT) => enqueue(resolve(from)); // a full path: git runs in the bare repo, not here

const asked = process.argv[1]?.replace(/\\/g, '/').endsWith('server/shares.ts') ? process.argv[2] : undefined;
if (asked === 'viewer') {
  await publishViewer();
  console.log(`Viewer published: ${SHARE_BASE}`);
}
// npm run shares:enrol, once per install: this publisher's hash into buildplan.publishers, by one INSERT run through the
// Supabase CLI as it is signed in on this computer (the project's owner). The secret stays in its file; no key is used.
if (asked === 'enrol') {
  const hash = createHash('sha256').update(publisher()).digest('hex'), project = new URL(SUPABASE_URL).hostname.split('.')[0];
  const sql = `insert into buildplan.publishers (hash) values ('${hash}') on conflict do nothing;`;
  const dir = mkdtempSync(join(tmpdir(), 'buildplan-enrol-')), file = join(dir, 'enrol.sql');
  writeFileSync(file, sql);
  try {
    execSync(`npx supabase db query --remote=${project} --yes -f "${file}"`, { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true }); // in a folder of its own: the CLI leaves its notes there
    console.log(`Enrolled: this Buildplan is a publisher of ${project} (hash ${hash.slice(0, 8)}…). Its online shares take comments within a minute.`);
  } catch {
    console.error(`Not enrolled. Sign in to the Supabase CLI as the project's owner (npx supabase login) and run this again, or run this line in the project's SQL editor:\n${sql}`);
    process.exitCode = 1;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
