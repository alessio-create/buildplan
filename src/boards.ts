// The app's side of /api/workspaces (server/bridge.ts): the workspaces and boards kept on this computer.
import { signsAsAgent } from './agents.ts';
import { BY_MAX, ID_OF, ROUTES, applyOp, isImage, type Attachment, type Board, type Op, type Workspace, type WorkspaceInfo } from './model.ts';
import type { OnlineEntry } from './online.ts';
import type { ViewKind } from './share.ts';
import type { Lang } from './plan.ts';
import type { Contact } from './contact.ts';

/** `keepalive`: the request goes on after the page is gone (a delete sent as the tab closes). */
async function call<T>(path: string, method = 'GET', body?: unknown, keepalive = false, base = '/api/workspaces', more: Record<string, string> = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${base}${path}`, {
      method, keepalive, headers: { 'x-buildplan': '1', ...more, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error('Buildplan on this computer did not answer. Is it still running?'); }
  // A static copy of the app (no local server) answers with its page, not JSON.
  if (!(r.headers.get('content-type') ?? '').includes('json')) throw new Error('Boards are kept by Buildplan running on your computer: start it with npm run dev.');
  const out = await r.json();
  if (!r.ok) throw Object.assign(new Error(out?.error ?? `The server answered ${r.status}.`), { status: r.status });
  return out as T;
}

/** Requests one at a time, in the order asked: each starts once the one before has answered (App's board changes). */
export function serial() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const p = last.then(fn);
    last = p.catch(() => {});
    return p;
  };
}

export const api = {
  list: () => call<WorkspaceInfo[]>(''),
  /** A fingerprint of the files: it moves when anything is saved, here or by another process (Claude's MCP server). */
  rev: () => call<{ rev: string }>('?rev'),
  get: (ws: string) => call<Workspace>(`/${ws}`),
  createWorkspace: (name: string) => call<Workspace>('', 'POST', { name }),
  renameWorkspace: (ws: string, name: string) => call<object>(`/${ws}`, 'PATCH', { name }),
  priceWorkspace: (ws: string, rate: number, payments: number[], hoursADay: number) => call<object>(`/${ws}`, 'PATCH', { rate, payments, hoursADay }),
  contactWorkspace: (ws: string, contact: Contact | null) => call<object>(`/${ws}`, 'PATCH', { contact }),
  deleteWorkspace: (ws: string) => call<object>(`/${ws}`, 'DELETE'),
  createBoard: (ws: string, name: string) => call<Board>(`/${ws}/boards`, 'POST', { name }),
  /** A new board from `from`: its columns, labels and views, and with `cards` its cards (server/store.ts duplicateBoard). */
  copyBoard: (ws: string, from: string, name: string, cards: boolean) => call<Board>(`/${ws}/boards`, 'POST', { name, from, cards, by: readMe() }),
  renameBoard: (ws: string, board: string, name: string) => call<object>(`/${ws}/boards/${board}`, 'PATCH', { name }),
  deleteBoard: (ws: string, board: string) => call<object>(`/${ws}/boards/${board}`, 'DELETE'),
  /**
   * A board change (src/model.ts applyOp), on its route (ROUTES): the ids go in the address, the rest in the body with
   * who makes it (`by`, logged in the card's activity). The board as saved. `keepalive`: sent even as the page goes.
   */
  change: (ws: string, board: string, op: Op, by = readMe(), keepalive = false) => {
    const [method, shape] = ROUTES[op.kind];
    const { kind: _, ...fields } = op as Op & Record<string, unknown>;
    const body: Record<string, unknown> = { ...fields, by };
    const parts = shape.split('/');
    const path = parts.map((p, i) => {
      if (p !== ':') return p;
      const id = body[ID_OF[parts[i - 1]]];
      delete body[ID_OF[parts[i - 1]]];
      return id;
    }).join('/');
    // Reply to client says so in a header of its own: the server takes a reply to a shared page from nothing else (server/bridge.ts).
    return call<Board>(`/${ws}/boards/${board}/${path}`, method, body, keepalive, undefined, op.kind === 'addComment' && op.replyTo ? { 'x-buildplan-reply': '1' } : {});
  },
  /** Attach a file to a card: its bytes as the body (server/bridge.ts). The board as saved. */
  upload: async (ws: string, board: string, card: string, file: File, by = readMe()) => {
    let r: Response;
    try {
      r = await fetch(`/api/workspaces/${ws}/boards/${board}/cards/${card}/attachments`, {
        method: 'POST', body: file,
        headers: { 'x-buildplan': '1', 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name), 'x-by': encodeURIComponent(by) },
      });
    } catch { throw new Error('Buildplan on this computer did not answer. Is it still running?'); }
    const out = await r.json().catch(() => null);
    if (!r.ok) throw new Error(out?.error ?? `The server answered ${r.status}.`);
    return out as Board;
  },
};

/** The board's online shares (server/shares.ts, /api/shares): made, updated and stopped from the Share dialog. */
export const online = {
  list: (ws: string, board: string) => call<OnlineEntry[]>(`?ws=${ws}&board=${board}`, 'GET', undefined, false, '/api/shares'),
  /** The ids of the board's shares stopped on this computer. */
  stopped: (ws: string, board: string) => call<string[]>(`?ws=${ws}&board=${board}&stopped`, 'GET', undefined, false, '/api/shares'),
  create: (body: { ws: string; board: string; kinds: ViewKind[]; lang: Lang; prices: boolean; dashboard?: string; document?: string }) => call<OnlineEntry>('', 'POST', body, false, '/api/shares'),
  update: (id: string) => call<OnlineEntry & { changed: boolean }>(`/${id}`, 'POST', undefined, false, '/api/shares'),
  stop: (id: string) => call<{ stopped: boolean; error?: string }>(`/${id}`, 'DELETE', undefined, false, '/api/shares'),
};

// An <img> cannot send the x-buildplan header, so a file is fetched with it and shown from an object URL.
/**
 * An attachment as a new object URL of this page, for a moment's use (a download, a cover for the proposal): the caller
 * revokes it. Only PNG, JPEG, GIF and WebP keep their type; anything else becomes application/octet-stream, so an SVG or
 * a page opened from it downloads and never runs here.
 */
export function fileUrl(ws: string, board: string, card: string, a: Attachment): Promise<string> {
  return fetch(`/api/workspaces/${ws}/boards/${board}/cards/${card}/attachments/${a.id}`, { headers: { 'x-buildplan': '1' } })
    .then(async (r) => {
      if (!r.ok) throw new Error(`The file ${a.name} could not be read (${r.status}).`);
      return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: isImage(a) ? a.type : 'application/octet-stream' }));
    });
}

/**
 * The images on screen: one object URL per file, shared by every <img> that shows it, revoked when the last one goes.
 * hide releases the entry this call took, never a newer one under the same id (after a failed fetch, say).
 */
type Shown = { url: Promise<string>; users: number };
const shown = new Map<string, Shown>();
export function showFile(ws: string, board: string, card: string, a: Attachment): { url: Promise<string>; hide: () => void } {
  const drop = (e: Shown) => { if (shown.get(a.id) === e) shown.delete(a.id); };
  let e = shown.get(a.id);
  if (!e) {
    const n: Shown = { url: fileUrl(ws, board, card, a), users: 0 };
    n.url.catch(() => drop(n));
    shown.set(a.id, (e = n));
  }
  const mine = e;
  mine.users++;
  return { url: mine.url, hide: () => { if (--mine.users > 0) return; drop(mine); mine.url.then(URL.revokeObjectURL, () => {}); } };
}

/**
 * A delete with its Undo still on screen (App): a card, a checklist or a label (off every card with it), on the board it was on, and its name for the toast.
 * Nothing is sent while it waits: the card stays whole on the disk, its files too, and Claude may still write on it. It is
 * sent when the toast's time is up, at the next change, or as the page goes or hides (keepalive); Undo just forgets it.
 */
export type Pending = { ws: string; board: string; op: Extract<Op, { kind: 'deleteCard' | 'deleteChecklist' | 'deleteLabel' }>; name: string };

/** The board as shown while `p` waits: its delete done on a copy. The board given is never changed. */
export function withPending(b: Board, p: Pending | null): Board {
  if (!p || p.board !== b.id) return b;
  const shown = structuredClone(b);
  try { applyOp(shown, p.op); } catch { return b; } // gone meanwhile (another tab sent it): nothing left to hide
  return shown;
}

/**
 * Your name on comments and in a card's activity, kept in this browser: 1 to 60 characters (BY_MAX), Alessio until changed.
 * Never an agent's name (the server refuses it from the app, agents.ts signsAsAgent): one saved reads as Alessio.
 */
const ME_KEY = 'buildplan:author';
export function readMe() {
  try { const n = (localStorage.getItem(ME_KEY) ?? '').trim().slice(0, BY_MAX); return n && !signsAsAgent(n) ? n : 'Alessio'; } catch { return 'Alessio'; }
}
export const saveMe = (name: string) => { try { localStorage.setItem(ME_KEY, name.trim().slice(0, BY_MAX)); } catch { /* storage blocked */ } };

/** The board on screen, remembered in this browser across reloads. */
export type Open = { ws: string; board: string };
const OPEN_KEY = 'buildplan:open';
export function readOpen(): Open | null {
  try {
    const o = JSON.parse(localStorage.getItem(OPEN_KEY) ?? 'null');
    return o && typeof o.ws === 'string' && typeof o.board === 'string' ? o : null;
  } catch { return null; }
}
export const saveOpen = (o: Open | null) => { try { if (o) localStorage.setItem(OPEN_KEY, JSON.stringify(o)); else localStorage.removeItem(OPEN_KEY); } catch { /* storage blocked */ } };

/** The board to show: the one remembered when it still exists, else the first board there is. */
export function pickOpen(list: WorkspaceInfo[], want: Open | null): Open | null {
  if (want && list.some((w) => w.id === want.ws && w.boards.some((b) => b.id === want.board))) return want;
  const w = list.find((x) => x.boards.length);
  return w ? { ws: w.id, board: w.boards[0].id } : null;
}
