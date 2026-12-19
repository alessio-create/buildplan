// Where Buildplan keeps its files on this computer: ~/.buildplan (BUILDPLAN_HOME to use another folder).
// One JSON file per workspace in workspaces/<id>.json, written whole (temp file + rename) under one lock, so the app's
// server and Claude's MCP server (two processes) never lose each other's change.
// A card's attached files are kept beside it, in files/<workspace id>/<attachment id>, never inside the JSON (the app reads
// that every second and every change rewrites it whole); a file goes when no card of its workspace lists it any more.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  FILE_MAX, ID, IMAGE_TYPES, NotFound, allCards, applyLogged, boardCopy, byOk, checkWorkspace, cleanName, fileName, fixBoard, infoOf, mimeOk, newBoard, newId, newWorkspace,
  type Attachment, type Board, type Op, type Workspace, type WorkspaceInfo,
} from '../src/model.ts';
import { agentOf, isAgent, type AgentId, type AgentSeen } from '../src/agents.ts';
import { checkContact } from '../src/contact.ts';

export { NotFound };

export const DIR = process.env.BUILDPLAN_HOME ?? join(homedir(), '.buildplan');
const WS = join(DIR, 'workspaces');
const LOCK = join(DIR, 'workspaces.lock');
const FILES = join(DIR, 'files');

/** The file of a workspace. The id is checked here, where it becomes a path, so no caller can skip the check. */
const fileOf = (id: string) => {
  if (!ID.test(id)) throw new Error('Not a workspace id.');
  return join(WS, `${id}.json`);
};

/**
 * A workspace, or null when there is none under that id. A file that cannot be read, or is not a workspace, throws:
 * read as empty, the next save would write that empty workspace over the person's boards. `asSaved`: its boards' views as
 * the file holds them, before fixViews (server/shares.ts adopt).
 */
export function readWorkspace(id: string, asSaved = false): Workspace | null {
  const file = fileOf(id);
  if (!existsSync(file)) return null;
  // Each board with its four views and its card numbers (src/model.ts fixBoard): saved so by the next change, read the same way until then.
  try { const w = checkWorkspace(JSON.parse(readFileSync(file, 'utf8'))); if (!asSaved) w.boards.forEach(fixBoard); return w; } catch (e) {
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
export function writeWhole(file: string, text: string | Uint8Array) {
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

// An archived card keeps its files: they go only when it is deleted for good.
const attachmentIds = (w: Workspace) => new Set(w.boards.flatMap((b) => allCards(b).flatMap((c) => (c.attachments ?? []).map((a) => a.id))));

/**
 * Read, change and save one workspace under the lock. Throws when there is no such workspace. The files of attachments the
 * change took away (the attachment, its card, its board) are deleted once the workspace is saved without them.
 */
function change<T>(id: string, fn: (w: Workspace) => T): T {
  return withLock(() => {
    const w = readWorkspace(id);
    if (!w) throw new NotFound('No workspace with that id.');
    const had = attachmentIds(w);
    const out = fn(w);
    writeWorkspace(w);
    const kept = attachmentIds(w);
    for (const a of had) if (!kept.has(a)) dropFile(fileIn(id, a));
    return out;
  });
}

// ---------- Attached files ----------

/**
 * Delete a file or folder the saved workspace no longer lists. Best effort: on Windows another process holding it (antivirus,
 * the indexer, a download in progress) answers EPERM or EBUSY, and the change it follows is already saved, so it must not fail.
 * ponytail: a file still held after the retries stays on disk unlisted (never served); add a sweep when that ever adds up.
 */
function dropFile(path: string) {
  try { rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* left behind, see above */ }
}

/** Where an attachment's bytes are. Both ids are checked here, where they become a path: nothing typed reaches it. */
export const fileIn = (workspaceId: string, attachmentId: string) => {
  if (!ID.test(workspaceId) || !ID.test(attachmentId)) throw new Error('Not an id.');
  return join(FILES, workspaceId, attachmentId);
};

/**
 * The type a file is kept with: an image type only when its first bytes are that image's (a page called photo.png is no
 * image), else the type it came with when it is a well-formed one, else application/octet-stream.
 */
export function typeOf(bytes: Uint8Array, said: unknown): string {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.length, 16));
  const found = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
    : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg'
      : /^GIF8[79]a/.test(b.toString('latin1', 0, 6)) ? 'image/gif'
        : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : null;
  const t = mimeOk(said);
  return found ?? (IMAGE_TYPES.includes(t) ? 'application/octet-stream' : t);
}

/**
 * Attach a file to a card: its bytes saved whole under a new id, then the card's record through applyLogged, by `by`.
 * Nothing is kept when either step fails. The board as saved, and the new attachment.
 */
export function attachFile(workspaceId: string, boardId: string, cardId: string, bytes: Uint8Array, name: unknown, type: unknown, by?: unknown, agent?: AgentId) {
  if (bytes.length > FILE_MAX) throw new Error('A file is up to 10 MB.');
  const who = byOk(by);
  if (!readWorkspace(workspaceId)) throw new NotFound('No workspace with that id.');
  let id = newId();
  while (existsSync(fileIn(workspaceId, id))) id = newId();
  const file = fileIn(workspaceId, id);
  mkdirSync(join(FILES, workspaceId), { recursive: true });
  writeWhole(file, bytes);
  try {
    const board = changeBoard(workspaceId, boardId, { kind: 'addAttachment', cardId, id, name: fileName(name) || 'file', type: typeOf(bytes, type), size: bytes.length, by: who }, who, agent);
    const attachment = board.cards.find((c) => c.id === cardId)!.attachments!.find((a) => a.id === id)!;
    return { board, attachment };
  } catch (e) { rmSync(file, { force: true }); throw e; }
}

/**
 * An attachment of a card on a board, with its bytes: what a download answers. Throws NotFound when any is missing. An
 * archived card's too: the app may ask for a cover while its Restore is still on its way.
 */
export function readAttachment(workspaceId: string, boardId: string, cardId: string, attachmentId: string): { attachment: Attachment; bytes: Buffer } {
  const file = fileIn(workspaceId, attachmentId);
  const b = readWorkspace(workspaceId)?.boards.find((x) => x.id === boardId);
  const card = b && allCards(b).find((c) => c.id === cardId);
  const attachment = card?.attachments?.find((a) => a.id === attachmentId);
  if (!attachment || !existsSync(file)) throw new NotFound('No attachment with that id on this card.');
  return { attachment, bytes: readFileSync(file) };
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
/**
 * The workspace's price: euro an hour (0 to 10,000) and the payments, shares of the total that add up to 100 (at most 6;
 * none = paid in one go), and the hours of work in a day (more than 0, at most 24; not sent: kept as it is), which a card
 * with hours and no days is planned by. What a shared proposal prices and dates with.
 */
export function priceWorkspace(id: string, rate: unknown, payments: unknown, hoursADay?: unknown) {
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 10_000) throw new Error('The rate is a number of euro an hour, 0 to 10,000.');
  if (!Array.isArray(payments) || payments.length > 6 || !payments.every((p) => typeof p === 'number' && Number.isFinite(p) && p > 0)
    || (payments.length && Math.abs(payments.reduce((a: number, b: number) => a + b, 0) - 100) > 1e-9)) {
    throw new Error('Payments are up to 6 shares of the total that add up to 100, e.g. 30 / 40 / 30.');
  }
  if (hoursADay !== undefined && (typeof hoursADay !== 'number' || !Number.isFinite(hoursADay) || hoursADay <= 0 || hoursADay > 24)) {
    throw new Error('Hours a day are a number of hours, more than 0 and at most 24.');
  }
  change(id, (w) => { w.rate = rate; w.payments = payments as number[]; if (hoursADay !== undefined) w.hoursADay = hoursADay as number; });
}
/** The workspace's contact for its clients (src/contact.ts checkContact): a name, a WhatsApp number, an email; none = no button on shared pages. */
export function contactWorkspace(id: string, raw: unknown) {
  const c = checkContact(raw);
  change(id, (w) => { if (c) w.contact = c; else delete w.contact; });
}
export function deleteWorkspace(id: string) {
  withLock(() => {
    rmSync(fileOf(id), { force: true });
    dropFile(join(FILES, id)); // fileOf checked the id
  });
}

export function createBoard(workspaceId: string, raw: unknown): Board {
  const n = name(raw);
  return change(workspaceId, (w) => { const b = newBoard(n); w.boards.push(b); return b; });
}
/**
 * A new board made from board `fromId` of the same workspace (src/model.ts boardCopy), right after it: its columns, labels
 * and views, and with `cards` (true) its cards. Read and saved under the lock, like every change.
 */
export function duplicateBoard(workspaceId: string, fromId: string, raw: unknown, cards: unknown, by?: unknown): Board {
  const n = name(raw);
  const who = byOk(by);
  return change(workspaceId, (w) => {
    const from = boardIn(w, fromId);
    const b = boardCopy(from, n, cards === true, who);
    w.boards.splice(w.boards.indexOf(from) + 1, 0, b);
    return b;
  });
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
 * (1 to 60 characters, default Alessio), and `agent` when an agent made it (never from the app's requests): the board
 * as saved, for the app to show.
 */
export const changeBoard = (workspaceId: string, boardId: string, op: Op, by?: unknown, agent?: AgentId): Board => {
  const who = byOk(by);
  return editBoard(workspaceId, boardId, (b) => { applyLogged(b, op, who, agent); return b; });
};

// ---------- The agents that connected ----------

const AGENTS_FILE = join(DIR, 'agents.json');
const seenOk = (x: unknown): x is AgentSeen => {
  const s = x as AgentSeen;
  return !!s && typeof s === 'object' && typeof s.client === 'string' && s.client.length > 0 && s.client.length <= 100 && isAgent(s.agent)
    && typeof s.firstSeen === 'string' && typeof s.lastSeen === 'string';
};

/** Every MCP client that has connected (agents.json), the last seen first. A missing or broken file reads as none: it is only a record. */
export function readAgents(): AgentSeen[] {
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(AGENTS_FILE, 'utf8')); } catch { return []; }
  return (Array.isArray(raw) ? raw.filter(seenOk) : []).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

/**
 * Note that MCP client `client` (its clientInfo.name) connected now: one record per client name, its agent from
 * agentOf, when it was first and last seen. Written by the MCP server as a client connects.
 */
export function seeAgent(client: string, now = new Date().toISOString()): AgentSeen {
  const name = client.trim().slice(0, 100) || 'unknown';
  return withLock(() => {
    const all = readAgents();
    const was = all.find((a) => a.client === name);
    const seen: AgentSeen = { client: name, agent: agentOf(name), firstSeen: was?.firstSeen ?? now, lastSeen: now };
    writeWhole(AGENTS_FILE, JSON.stringify([seen, ...all.filter((a) => a !== was)].slice(0, 50), null, 1));
    return seen;
  });
}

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
