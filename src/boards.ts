// The app's side of /api/workspaces (server/bridge.ts): the workspaces and boards kept on this computer.
import type { Board, Op, Workspace, WorkspaceInfo } from './model.ts';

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
  get: (ws: string) => call<Workspace>(`/${ws}`),
  createWorkspace: (name: string) => call<Workspace>('', 'POST', { name }),
  renameWorkspace: (ws: string, name: string) => call<object>(`/${ws}`, 'PATCH', { name }),
  deleteWorkspace: (ws: string) => call<object>(`/${ws}`, 'DELETE'),
  createBoard: (ws: string, name: string) => call<Board>(`/${ws}/boards`, 'POST', { name }),
  renameBoard: (ws: string, board: string, name: string) => call<object>(`/${ws}/boards/${board}`, 'PATCH', { name }),
  deleteBoard: (ws: string, board: string) => call<object>(`/${ws}/boards/${board}`, 'DELETE'),
  /** A Kanban change (src/model.ts applyOp), on its route in server/bridge.ts: the board as saved. */
  change: (ws: string, board: string, op: Op) => {
    const at = `/${ws}/boards/${board}`;
    switch (op.kind) {
      case 'addCard': return call<Board>(`${at}/cards`, 'POST', { columnId: op.columnId, title: op.title, id: op.id });
      case 'card': return call<Board>(`${at}/cards/${op.cardId}`, 'PATCH', { title: op.title, labelIds: op.labelIds, columnId: op.columnId, index: op.index });
      case 'deleteCard': return call<Board>(`${at}/cards/${op.cardId}`, 'DELETE');
      case 'addColumn': return call<Board>(`${at}/columns`, 'POST', { name: op.name, id: op.id });
      case 'column': return call<Board>(`${at}/columns/${op.columnId}`, 'PATCH', { name: op.name, index: op.index });
      case 'deleteColumn': return call<Board>(`${at}/columns/${op.columnId}`, 'DELETE');
    }
  },
};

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
