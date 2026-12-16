// Where Buildplan keeps its files on this computer: ~/.buildplan (BUILDPLAN_HOME to use another folder).
// One JSON file per workspace in workspaces/<id>.json, written whole (temp file + rename) under one lock, so the app's
// server and Claude's MCP server (two processes) never lose each other's change.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ID, NotFound, applyLogged, byOk, checkWorkspace, cleanName, infoOf, newBoard, newWorkspace, type Board, type Op, type Workspace, type WorkspaceInfo } from '../src/model.ts';

export { NotFound };

export const DIR = process.env.BUILDPLAN_HOME ?? join(homedir(), '.buildplan');
const WS = join(DIR, 'workspaces');
const LOCK = join(DIR, 'workspaces.lock');

/** The file of a workspace. The id is checked here, where it becomes a path, so no caller can skip the check. */
const fileOf = (id: string) => {
  if (!ID.test(id)) throw new Error('Not a workspace id.');
  return join(WS, `${id}.json`);
};

/**
 * A workspace, or null when there is none under that id. A file that cannot be read, or is not a workspace, throws:
 * read as empty, the next save would write that empty workspace over the person's boards.
 */
export function readWorkspace(id: string): Workspace | null {
  const file = fileOf(id);
  if (!existsSync(file)) return null;
  try { return checkWorkspace(JSON.parse(readFileSync(file, 'utf8'))); } catch (e) {
    throw new Error(`The workspace file ${file} cannot be read (${(e as Error).message}). Nothing was saved over it.`);
  }
}

/** Every workspace with its boards' names, by name. A broken file throws (readWorkspace), it is never left out unsaid. */
export function listWorkspaces(): WorkspaceInfo[] {
  if (!existsSync(WS)) return [];
  // ponytail: a listing reads every workspace file; an index file if someone ever has hundreds of clients.
  return readdirSync(WS).flatMap((f) => {
    const id = f.endsWith('.json') ? f.slice(0, -5) : '';
    const w = ID.test(id) ? readWorkspace(id) : null;
    return w ? [infoOf(w)] : [];
  }).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** A lock older than this was left by a process that died mid-save (a save holds it for milliseconds): it is taken. */
const STALE = 10_000;
let held = 0;
/**
 * Run `fn` holding the lock, so a read, a change and a save happen as one: a save made in between by the other process
 * is never written over. The lock is a file created only if absent (one process wins); the holder may take it again.
 * `fn` must be synchronous: the lock is let go when it returns.
 */
export function withLock<T>(fn: () => T): T {
  if (held) { held++; try { return fn(); } finally { held--; } }
  mkdirSync(DIR, { recursive: true });
  for (let i = 0; ; i++) {
    try { closeSync(openSync(LOCK, 'wx')); break; } catch (e) {
      // On Windows a lock being deleted answers EPERM until it is gone: busy too, so wait.
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
    }
    // ponytail: one lock for all workspaces, and two processes finding the same stale lock can both take it once after a crash; per-workspace locks with a pid check if that ever matters.
    try { if (Date.now() - statSync(LOCK).mtimeMs > STALE) { rmSync(LOCK, { force: true }); continue; } } catch { continue; /* let go meanwhile */ }
    if (i >= 2_400) throw new Error('Buildplan is busy: another save did not finish. Try again.');
    sleep(5); // up to 12 s: past STALE, so a lock left behind is taken before this gives up
  }
  held = 1;
  try { return fn(); } finally { held = 0; rmSync(LOCK, { force: true }); }
}

/** Write one file whole: nobody ever reads half of it. The temp file is this process's own; a rename Windows refuses while another process reads is retried. */
function writeWhole(file: string, text: string) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  for (let i = 0; ; i++) {
    try { return renameSync(tmp, file); } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= 200 || !(code === 'EPERM' || code === 'EACCES' || code === 'EBUSY')) { rmSync(tmp, { force: true }); throw e; }
      sleep(5);
    }
  }
}

/** Save a workspace whole, after checking its shape: nothing that is not a workspace reaches the disk. */
export function writeWorkspace(w: Workspace): Workspace {
  const ok = checkWorkspace(w);
  return withLock(() => {
    mkdirSync(WS, { recursive: true });
    writeWhole(fileOf(ok.id), JSON.stringify(ok, null, 1));
    return ok;
  });
}

/** Read, change and save one workspace under the lock. Throws when there is no such workspace. */
function change<T>(id: string, fn: (w: Workspace) => T): T {
  return withLock(() => {
    const w = readWorkspace(id);
    if (!w) throw new NotFound('No workspace with that id.');
    const out = fn(w);
    writeWorkspace(w);
    return out;
  });
}

const name = (v: unknown) => {
  const n = cleanName(v);
  if (!n) throw new Error('A name is 1 to 120 characters.');
  return n;
};
const boardIn = (w: Workspace, boardId: string) => {
  const b = w.boards.find((x) => x.id === boardId);
  if (!b) throw new NotFound('No board with that id in this workspace.');
  return b;
};

export function createWorkspace(raw: unknown): Workspace {
  const n = name(raw);
  return withLock(() => writeWorkspace(newWorkspace(n, listWorkspaces().length)));
}
export const renameWorkspace = (id: string, raw: unknown) => { const n = name(raw); change(id, (w) => { w.name = n; }); };
export function deleteWorkspace(id: string) {
  withLock(() => rmSync(fileOf(id), { force: true }));
}

export function createBoard(workspaceId: string, raw: unknown): Board {
  const n = name(raw);
  return change(workspaceId, (w) => { const b = newBoard(n); w.boards.push(b); return b; });
}
export const renameBoard = (workspaceId: string, boardId: string, raw: unknown) => {
  const n = name(raw);
  change(workspaceId, (w) => { boardIn(w, boardId).name = n; });
};
export const deleteBoard = (workspaceId: string, boardId: string) => {
  change(workspaceId, (w) => { boardIn(w, boardId); w.boards = w.boards.filter((b) => b.id !== boardId); });
};

/**
 * Change one board as `op` says (src/model.ts applyOp), under the lock, and log it in its card's activity as done by `by`
 * (1 to 60 characters, default Alessio): the board as saved, for the app to show.
 */
export const changeBoard = (workspaceId: string, boardId: string, op: Op, by?: unknown): Board => {
  const who = byOk(by);
  return editBoard(workspaceId, boardId, (b) => { applyLogged(b, op, who); return b; });
};

/** Change one board under the lock with `fn` (several applyLogged at once, as Claude's tools do): nothing is saved when it throws. */
export const editBoard = <T>(workspaceId: string, boardId: string, fn: (b: Board) => T): T => change(workspaceId, (w) => fn(boardIn(w, boardId)));

/**
 * A fingerprint of every workspace file (name, time, size): it moves whenever one is saved, by this process or another
 * (Claude's MCP server, a script). The open app reads it every second to show those changes.
 */
export function revision(): string {
  if (!existsSync(WS)) return '';
  return readdirSync(WS).filter((f) => f.endsWith('.json')).map((f) => {
    try { const s = statSync(join(WS, f)); return `${f}:${s.mtimeMs}:${s.size}`; } catch { return ''; } // deleted meanwhile
  }).join('|');
}
