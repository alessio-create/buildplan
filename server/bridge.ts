// Local endpoint the app calls: /api/claude/status and /api/claude (streams NDJSON), and /api/workspaces.
// Mounted on the Vite dev and preview servers, so it only exists on this machine.
import type { Plugin, Connect } from 'vite';
import type { ServerResponse } from 'node:http';
import { claudeVersion, runClaude } from './claude.ts';
import {
  NotFound, changeBoard, createBoard, createWorkspace, deleteBoard, deleteWorkspace, listWorkspaces, readWorkspace, renameBoard, renameWorkspace,
} from './store.ts';
import { ID, type Op } from '../src/model.ts';

const MAX_BODY = 1_000_000;

function readBody(req: Connect.IncomingMessage, res: ServerResponse, done: (body: string) => void) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (d: string) => {
    body += d;
    if (body.length > MAX_BODY) { res.statusCode = 413; res.end('Too large'); req.destroy(); }
  });
  req.on('end', () => { if (!res.writableEnded) done(body); });
}

// Only the app itself may use your subscription: same origin plus a header a web page
// elsewhere cannot send without a CORS preflight, which this server never answers.
export const HEADER = 'x-buildplan';
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
function trusted(req: Connect.IncomingMessage) {
  if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) return false; // started with --host: other machines still get nothing
  const origin = req.headers.origin;
  const host = req.headers.host;
  return req.headers[HEADER] === '1' && (!origin || origin === `http://${host}` || origin === `https://${host}`);
}

/**
 * The workspaces, on this computer's disk (server/store.ts):
 *   GET  /api/workspaces                  every workspace with its boards' names
 *   POST /api/workspaces { name }         a new workspace           GET /api/workspaces/<id>   one, whole
 *   PATCH /api/workspaces/<id> { name }   rename                    DELETE /api/workspaces/<id>
 *   POST /api/workspaces/<id>/boards { name }   a new board, with the default columns, labels and a Kanban view
 *   PATCH, DELETE /api/workspaces/<id>/boards/<boardId>
 * The Kanban (src/model.ts applyOp), each answering the board as saved:
 *   POST   .../boards/<boardId>/cards { columnId, title, id? }          a card at the end of its column
 *   PATCH  .../boards/<boardId>/cards/<cardId> { title?, labelIds?, columnId?, index? }   change or move it
 *   DELETE .../boards/<boardId>/cards/<cardId>
 *   POST   .../boards/<boardId>/columns { name, id? }                   a column at the end
 *   PATCH  .../boards/<boardId>/columns/<columnId> { name?, index? }    rename or move it
 *   DELETE .../boards/<boardId>/columns/<columnId>                      only when it holds no card
 * Errors answer { error } in plain words: 400 for a bad name or id, 404 for none, 500 for a file that cannot be read.
 */
function workspaces(req: Connect.IncomingMessage, res: ServerResponse) {
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  const end = (status: number, body: unknown = {}) => { res.statusCode = status; res.end(JSON.stringify(body ?? {})); };
  // The ids become file names: anything but ids stops here ("../x", an encoded slash, a longer path).
  const path = req.url!.split('?')[0].slice('/api/workspaces'.length);
  const [ws, boards, board, part, partId, ...rest] = path.split('/').filter(Boolean);
  if ((path && path[0] !== '/') || rest.length || (ws && !ID.test(ws)) || (boards && boards !== 'boards') || (board && !ID.test(board))
    || (part && part !== 'cards' && part !== 'columns') || (partId && !ID.test(partId))) return end(400, { error: 'Not a workspace or board address.' });
  const run = (fn: (body: Record<string, unknown>) => unknown, status = 200) => readBody(req, res, (text) => {
    let body: Record<string, unknown> = {};
    try { if (text) body = JSON.parse(text); } catch { return end(400, { error: 'Not JSON.' }); }
    try { end(status, fn(body && typeof body === 'object' ? body : {})); } catch (e) {
      end(e instanceof NotFound ? 404 : /cannot be read/.test((e as Error).message) ? 500 : 400, { error: (e as Error).message });
    }
  });
  const m = req.method;
  if (!ws) return m === 'GET' ? run(() => listWorkspaces()) : m === 'POST' ? run((b) => createWorkspace(b.name), 201) : end(405);
  if (!boards) {
    if (m === 'GET') return run(() => { const w = readWorkspace(ws); if (!w) throw new NotFound('No workspace with that id.'); return w; });
    if (m === 'PATCH') return run((b) => renameWorkspace(ws, b.name));
    if (m === 'DELETE') return run(() => deleteWorkspace(ws));
    return end(405);
  }
  if (!board) return m === 'POST' ? run((b) => createBoard(ws, b.name), 201) : end(405);
  if (part) {
    // Only the fields an op has are taken from the body; applyOp checks each of them.
    const op = (b: Record<string, unknown>): Op | null => {
      if (part === 'cards') {
        if (!partId) return m === 'POST' ? { kind: 'addCard', columnId: b.columnId as string, title: b.title as string, id: b.id as string | undefined } : null;
        if (m === 'PATCH') return { kind: 'card', cardId: partId, title: b.title as string | undefined, labelIds: b.labelIds as string[] | undefined, columnId: b.columnId as string | undefined, index: b.index as number | undefined };
        return m === 'DELETE' ? { kind: 'deleteCard', cardId: partId } : null;
      }
      if (!partId) return m === 'POST' ? { kind: 'addColumn', name: b.name as string, id: b.id as string | undefined } : null;
      if (m === 'PATCH') return { kind: 'column', columnId: partId, name: b.name as string | undefined, index: b.index as number | undefined };
      return m === 'DELETE' ? { kind: 'deleteColumn', columnId: partId } : null;
    };
    if (!op({})) return end(405);
    return run((b) => changeBoard(ws, board, op(b)!), m === 'POST' ? 201 : 200);
  }
  if (m === 'PATCH') return run((b) => renameBoard(ws, board, b.name));
  if (m === 'DELETE') return run(() => deleteBoard(ws, board));
  end(405);
}

export const handler: Connect.NextHandleFunction = (req, res: ServerResponse, next) => {
  if (!req.url?.startsWith('/api/claude') && !req.url?.startsWith('/api/workspaces')) return next();
  if (!trusted(req)) { res.statusCode = 403; return res.end('Forbidden'); }
  if (req.url.startsWith('/api/workspaces')) return workspaces(req, res);

  if (req.method === 'GET' && req.url.startsWith('/api/claude/status')) {
    claudeVersion().then((version) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ connected: !!version, version }));
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/claude') {
    return readBody(req, res, async (body) => {
      let input: { system?: unknown; prompt?: unknown; schema?: unknown };
      try { input = JSON.parse(body); } catch { res.statusCode = 400; return res.end('Bad request'); }
      if (!input || typeof input !== 'object' || typeof input.system !== 'string' || typeof input.prompt !== 'string') { res.statusCode = 400; return res.end('Bad request'); }
      res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
      const stop = new AbortController();
      res.on('close', () => { if (!res.writableEnded) stop.abort(); });
      try {
        const out = await runClaude(
          { system: input.system, prompt: input.prompt, schema: input.schema && typeof input.schema === 'object' ? input.schema : undefined },
          (t) => res.write(JSON.stringify({ t }) + '\n'),
          stop.signal,
        );
        res.end(JSON.stringify({ done: true, text: out.text, structured: out.structured }) + '\n');
      } catch (e) {
        if (!res.writableEnded) res.end(JSON.stringify({ error: e instanceof Error ? e.message : 'Claude failed' }) + '\n');
      }
    });
  }
  next();
};

export function claudeBridge(): Plugin {
  return {
    name: 'buildplan-claude-bridge',
    configureServer(server) { server.middlewares.use(handler); },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}
