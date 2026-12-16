// The app's side of /api/workspaces (server/bridge.ts): the workspaces and boards kept on this computer.
import { BY_MAX, ID_OF, ROUTES, type Board, type Op, type Workspace, type WorkspaceInfo } from './model.ts';

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/workspaces${path}`, {
      method, headers: { 'x-buildplan': '1', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error('Buildplan on this computer did not answer. Is it still running?'); }
  // A static copy of the app (no local server) answers with its page, not JSON.
  if (!(r.headers.get('content-type') ?? '').includes('json')) throw new Error('Boards are kept by Buildplan running on your computer: start it with npm run dev.');
  const out = await r.json();
  if (!r.ok) throw new Error(out?.error ?? `The server answered ${r.status}.`);
  return out as T;
}

export const api = {
  list: () => call<WorkspaceInfo[]>(''),
  /** A fingerprint of the files: it moves when anything is saved, here or by another process (Claude's MCP server). */
  rev: () => call<{ rev: string }>('?rev'),
  get: (ws: string) => call<Workspace>(`/${ws}`),
  createWorkspace: (name: string) => call<Workspace>('', 'POST', { name }),
  renameWorkspace: (ws: string, name: string) => call<object>(`/${ws}`, 'PATCH', { name }),
  deleteWorkspace: (ws: string) => call<object>(`/${ws}`, 'DELETE'),
  createBoard: (ws: string, name: string) => call<Board>(`/${ws}/boards`, 'POST', { name }),
  renameBoard: (ws: string, board: string, name: string) => call<object>(`/${ws}/boards/${board}`, 'PATCH', { name }),
  deleteBoard: (ws: string, board: string) => call<object>(`/${ws}/boards/${board}`, 'DELETE'),
  /**
   * A board change (src/model.ts applyOp), on its route (ROUTES): the ids go in the address, the rest in the body with
   * who makes it (`by`, logged in the card's activity). The board as saved.
   */
  change: (ws: string, board: string, op: Op, by = readMe()) => {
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
    return call<Board>(`/${ws}/boards/${board}/${path}`, method, body);
  },
};

/** Your name on comments and in a card's activity, kept in this browser: 1 to 60 characters (BY_MAX), Alessio until changed. */
const ME_KEY = 'buildplan:author';
export function readMe() {
  try { return (localStorage.getItem(ME_KEY) ?? '').trim().slice(0, BY_MAX) || 'Alessio'; } catch { return 'Alessio'; }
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
