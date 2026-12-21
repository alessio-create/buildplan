// Local endpoint the app calls: /api/claude/status and /api/claude (streams NDJSON), /api/workspaces and /api/agents.
// Mounted on the Vite dev and preview servers, so it only exists on this machine.
import type { Plugin, Connect } from 'vite';
import type { ServerResponse } from 'node:http';
import { MCP, claudeVersion, runClaude } from './claude.ts';
import {
  DIR, NotFound, attachFile, changeBoard, contactWorkspace, readAgents, createBoard, createWorkspace, deleteBoard, duplicateBoard, deleteWorkspace, listWorkspaces, priceWorkspace, readAttachment, readWorkspace, renameBoard, renameWorkspace, revision,
} from './store.ts';
import { FILE_MAX, ID, ID_OF, ROUTES, allCards, isImage, type Op } from '../src/model.ts';
import { signsAsAgent } from '../src/agents.ts';
import { createShare, listShares, startPublisher, stopShare, stoppedShares, updateShare } from './shares.ts';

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

/** A file's bytes as sent, up to FILE_MAX: past it the answer is 413 and the rest is not read. */
function readBytes(req: Connect.IncomingMessage, res: ServerResponse, done: (bytes: Buffer) => void) {
  const tooBig = () => { res.statusCode = 413; res.end(JSON.stringify({ error: 'A file is up to 10 MB.' })); };
  if (Number(req.headers['content-length']) > FILE_MAX) { tooBig(); req.resume(); return; } // read to its end unkept, so the sender gets the 413
  const parts: Buffer[] = [];
  let size = 0;
  req.on('data', (d: Buffer) => {
    size += d.length;
    if (size > FILE_MAX) { if (!res.writableEnded) tooBig(); req.destroy(); } else parts.push(d);
  });
  req.on('end', () => { if (!res.writableEnded) done(Buffer.concat(parts)); });
}

// Only the app itself may use your subscription: same origin plus a header a web page
// elsewhere cannot send without a CORS preflight, which this server never answers.
const HEADER = 'x-buildplan';
/** What the card's Reply to client adds to its request (src/boards.ts): the one way a comment goes to a shared page. */
const REPLY = 'x-buildplan-reply';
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
 *   GET  /api/workspaces?rev              { rev }: a fingerprint of the files that any save moves (the app reads it every second)
 *   POST /api/workspaces { name }         a new workspace           GET /api/workspaces/<id>   one, whole
 *   PATCH /api/workspaces/<id> { name }   rename                    DELETE /api/workspaces/<id>
 *   PATCH /api/workspaces/<id> { rate, payments, hoursADay? }   its price: € an hour and the payment shares (adding up to 100); hours a day
 *   PATCH /api/workspaces/<id> { contact: { name?, whatsapp?, email? } | null }   how its clients reach its owner (src/contact.ts)
 *   POST /api/workspaces/<id>/boards { name }   a new board, with the default columns, labels and its four views
 *   POST /api/workspaces/<id>/boards { name, from: <boardId>, cards?: true, by? }   a new board made from that one: its
 *          columns, labels and views, and with cards its cards (checklists unticked; no comments, files or activity)
 *   PATCH, DELETE /api/workspaces/<id>/boards/<boardId>
 * A board's changes (src/model.ts applyOp, addresses in ROUTES there), each answering the board as saved. Any of their
 * bodies may carry { by }: who made the change (1 to 60 characters, default Alessio), logged with it in the card's activity.
 *   POST   .../boards/<boardId>/cards { columnId, title, id? }          a card at the end of its column
 *   PATCH  .../cards/<cardId> { title?, labelIds?, columnId?, index?, description?, idea?, due?, hours?, days?, who?, dependsOn? }
 *          change or move it; null clears due, hours, days, who; an empty idea clears it
 *   DELETE .../cards/<cardId>                                for good: a card on the board or an archived one
 *   POST   .../cards/<cardId>/archive   POST .../cards/<cardId>/restore   off the board into its Archived list, and back
 *   POST   .../boards/<boardId>/batch { ops }               card changes, archive and restore, all or nothing (the selection bar)
 *   POST   .../cards/<cardId>/checklists { title, id? } or { from: { cardId, checklistId }, title?, id? } (a copy, unticked)
 *   PATCH  .../checklists/<checklistId> { title?, hideDone?, index? }   DELETE .../checklists/<checklistId>
 *   POST   .../checklists/<checklistId>/items { text, id? }
 *   PATCH  .../items/<itemId> { text?, done?, due?, who?, index?, toChecklistId? }   DELETE .../items/<itemId>
 *   POST   .../items/<itemId>/card { id? }                   the item becomes a card right under its own
 *   POST   .../cards/<cardId>/comments { author, text, id? } PATCH .../comments/<commentId> { author, text } (its author's only)
 *   DELETE .../comments/<commentId>
 *   POST   .../boards/<boardId>/columns { name, id? }                   a column at the end
 *   PATCH  .../columns/<columnId> { name?, index? }          rename or move it
 *   DELETE .../columns/<columnId>                            only when it holds no card
 *   PATCH  .../boards/<boardId>/start { start }              when the work starts (YYYY-MM-DD; null: next Monday)
 *   PATCH  .../views/<viewId> { widgets?, lang?, prices?, index? }   its tiles (a Dashboard's), its language and prices (the
 *          Plan's), its place among the tabs; never logged on a card. Every board has its four views: POST .../views,
 *          DELETE .../views/<viewId> a new name and a filter answer 400 with why (src/model.ts FIXED_SAID, NO_FILTER_SAID)
 *   POST   .../boards/<boardId>/labels { name, color, group, id? }   a label: a new name, a colour of LABEL_COLORS
 *   PATCH  .../labels/<labelId> { name?, color?, group? }    said on every card that holds it
 *   DELETE .../labels/<labelId>                              it leaves every card and filter, said on each card
 *   POST   .../cards/<cardId>/attachments   the file's bytes as the body (10 MB at most, else 413), its name in the
 *          x-file-name header and who in x-by (both URI-encoded), its type in content-type. The id is made here. 201 and the board.
 *   GET    .../attachments/<attachmentId>   the file, with the type it was kept with, never sniffed; only a PNG, JPEG, GIF
 *          or WebP is shown inline, anything else (SVG, HTML) only downloads, and none runs any script on this origin.
 *   PATCH  .../attachments/<attachmentId> { name }   DELETE .../attachments/<attachmentId>   its file goes with it
 * Errors answer { error } in plain words: 400 for a bad name or id, 404 for none, 500 for a file that cannot be read.
 */
/** The app's requests are a person's: a `by`, author or x-by only an agent signs with is refused (agents.ts signsAsAgent). */
function person<T>(name: T): T {
  if (signsAsAgent(name)) throw new Error(`«${String(name).trim()}» is an agent's name: a change made in the app is signed by a person. Use your own name; an agent writes through Buildplan's MCP server, which gives it its mark.`);
  return name;
}

function workspaces(req: Connect.IncomingMessage, res: ServerResponse) {
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  const end = (status: number, body: unknown = {}) => { res.statusCode = status; res.end(JSON.stringify(body ?? {})); };
  // The ids become file names: anything but ids stops here ("../x", an encoded slash, a longer path).
  const path = req.url!.split('?')[0].slice('/api/workspaces'.length);
  const [ws, boards, board, ...part] = path.split('/').filter(Boolean);
  // What follows the board: words and ids in turn ("cards/<id>/checklists"), its shape with ":" for each id, as in ROUTES.
  const shape = part.map((s, i) => (i % 2 ? ':' : s)).join('/');
  if ((path && path[0] !== '/') || (ws && !ID.test(ws)) || (boards && boards !== 'boards') || (board && !ID.test(board))
    || part.some((s, i) => i % 2 && !ID.test(s)) || (part.length && !Object.values(ROUTES).some(([, p]) => p === shape))) {
    return end(400, { error: 'Not a workspace or board address.' });
  }
  const run = (fn: (body: Record<string, unknown>) => unknown, status = 200) => readBody(req, res, (text) => {
    let body: Record<string, unknown> = {};
    try { if (text) body = JSON.parse(text); } catch { return end(400, { error: 'Not JSON.' }); }
    try { end(status, fn(body && typeof body === 'object' ? body : {})); } catch (e) {
      end(e instanceof NotFound ? 404 : /cannot be read/.test((e as Error).message) ? 500 : 400, { error: (e as Error).message });
    }
  });
  const m = req.method;
  if (req.url === '/api/workspaces?rev' && m === 'GET') return run(() => ({ rev: revision() }));
  if (!ws) return m === 'GET' ? run(() => listWorkspaces()) : m === 'POST' ? run((b) => createWorkspace(b.name), 201) : end(405);
  if (!boards) {
    if (m === 'GET') return run(() => { const w = readWorkspace(ws); if (!w) throw new NotFound('No workspace with that id.'); return w; });
    if (m === 'PATCH') return run((b) => ('contact' in b ? contactWorkspace(ws, b.contact) : 'rate' in b ? priceWorkspace(ws, b.rate, b.payments, b.hoursADay) : renameWorkspace(ws, b.name)));
    if (m === 'DELETE') return run(() => deleteWorkspace(ws));
    return end(405);
  }
  if (!board) return m === 'POST' ? run((b) => (b.from === undefined ? createBoard(ws, b.name) : duplicateBoard(ws, String(b.from), b.name, b.cards, person(b.by))), 201) : end(405);
  if (part.length && part[2] === 'attachments' && (m === 'GET' || m === 'POST')) {
    if (m === 'POST' && part.length === 3) {
      return readBytes(req, res, (bytes) => {
        // Headers carry Latin-1 only: the name and who come URI-encoded.
        const header = (h: string) => { try { return req.headers[h] === undefined ? undefined : decodeURIComponent(String(req.headers[h])); } catch { return ''; } };
        try { end(201, attachFile(ws, board, part[1], bytes, header('x-file-name'), req.headers['content-type'], person(header('x-by'))).board); } catch (e) {
          end(e instanceof NotFound ? 404 : 400, { error: (e as Error).message });
        }
      });
    }
    if (m === 'GET' && part.length === 4) {
      let got;
      try { got = readAttachment(ws, board, part[1], part[3]); } catch (e) { return end(e instanceof NotFound ? 404 : 400, { error: (e as Error).message }); }
      const { attachment: a, bytes } = got;
      const ascii = a.name.replace(/[^\x20-\x7e]|["\\]/g, '_');
      res.writeHead(200, {
        'content-type': a.type, 'content-length': bytes.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox", 'cross-origin-resource-policy': 'same-origin',
        'content-disposition': `${isImage(a) ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      });
      return res.end(bytes);
    }
    return end(405);
  }
  if (part.length) {
    const kind = (Object.keys(ROUTES) as Op['kind'][]).find((k) => ROUTES[k][0] === m && ROUTES[k][1] === shape);
    if (!kind) return end(405);
    // The ids from the address win over the body; applyOp reads only its op's fields and checks each of them.
    const ids = Object.fromEntries(part.flatMap((s, i) => (i % 2 ? [[ID_OF[part[i - 1]], s]] : [])));
    return run(({ by, ...b }) => {
      person(b.author);
      // A reply to the client goes on a public page: taken only with the header the card's Reply to client sends. A comment
      // sent with "replyTo" (or the older "toClient") and without it is refused, not kept as internal. The header is a
      // constant: it guards against accidents (a script that posts "replyTo" without meaning a public reply), not against
      // a program on this computer, which can send it as it can edit the files. Local programs own the machine.
      if (kind === 'addComment' && ('replyTo' in b || 'toClient' in b)) {
        if (req.headers[REPLY] !== '1') throw new Error('A reply to the client is sent from the card, with Reply to client.');
        // Its page must still be online: a reply to a comment written on a share stopped here would reach nobody. A share
        // this computer's registry does not hold is another computer's: its Buildplan sends the reply.
        const on = readWorkspace(ws)?.boards.find((x) => x.id === board);
        const from = on && allCards(on).find((c) => c.id === ids.cardId)?.comments.find((c) => c.id === b.replyTo)?.share;
        if (from && stoppedShares(ws, board).includes(from)) throw new Error('That shared page is no longer online: a reply would reach nobody.');
      }
      return changeBoard(ws, board, { ...b, kind, ...ids } as Op, person(by));
    }, m === 'POST' ? 201 : 200);
  }
  if (m === 'PATCH') return run((b) => renameBoard(ws, board, b.name));
  if (m === 'DELETE') return run(() => deleteBoard(ws, board));
  end(405);
}

/**
 * Online shares (server/shares.ts), this board's in the Share dialog:
 *   GET    /api/shares?ws=<id>&board=<id>   the board's online shares, each with its link; with &stopped, the ids of the ones stopped here
 *   POST   /api/shares { ws, board, kinds (or kind), lang, prices?, dashboard?, document? }   a new one, published at once
 *   POST   /api/shares/<id>                 Update now      DELETE /api/shares/<id>   Stop sharing
 * The ones that push answer once the push is done or has failed (the error is in the answer, and it is tried again).
 */
function shares(req: Connect.IncomingMessage, res: ServerResponse) {
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  const end = (status: number, body: unknown) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  const fail = (e: unknown) => end((e as { status?: number }).status ?? 400, { error: (e as Error).message });
  const [path, query] = req.url!.slice('/api/shares'.length).split('?');
  const id = path.replace(/^\//, '');
  if (!id && req.method === 'GET') {
    const q = new URLSearchParams(query);
    const ws = q.get('ws') ?? '', board = q.get('board') ?? '';
    return ID.test(ws) && ID.test(board) ? end(200, q.has('stopped') ? stoppedShares(ws, board) : listShares(ws, board)) : end(400, { error: 'Not a workspace or board id.' });
  }
  if (!id && req.method === 'POST') {
    return readBody(req, res, (text) => {
      let body: unknown;
      try { body = JSON.parse(text); } catch { return end(400, { error: 'Not JSON.' }); }
      createShare(body && typeof body === 'object' ? body as Record<string, unknown> : {}).then((v) => end(201, v), fail);
    });
  }
  if (id && req.method === 'POST') return void updateShare(id).then((v) => end(200, v), fail);
  if (id && req.method === 'DELETE') return void stopShare(id).then((v) => end(200, v), fail);
  end(405, { error: 'Not allowed.' });
}

export const handler: Connect.NextHandleFunction = (req, res: ServerResponse, next) => {
  if (!req.url?.startsWith('/api/claude') && !req.url?.startsWith('/api/workspaces') && !req.url?.startsWith('/api/shares') && req.url !== '/api/agents') return next();
  if (!trusted(req)) { res.statusCode = 403; return res.end('Forbidden'); }
  if (req.url.startsWith('/api/workspaces')) return workspaces(req, res);
  if (req.url.startsWith('/api/shares')) return shares(req, res);
  // The Agents panel: the MCP clients that connected (~/.buildplan/agents.json) and this computer's path to the MCP server.
  if (req.url === '/api/agents') {
    if (req.method !== 'GET') { res.statusCode = 405; return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    // With a data folder that is not the default (BUILDPLAN_HOME), its path too: every connect line then carries it.
    const home = process.env.BUILDPLAN_HOME ? DIR.split('\\').join('/') : undefined;
    return res.end(JSON.stringify({ agents: readAgents(), mcp: MCP.split('\\').join('/'), home }));
  }

  if (req.method === 'GET' && req.url.startsWith('/api/claude/status')) {
    claudeVersion().then((version) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ connected: !!version, version }));
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/claude') {
    return readBody(req, res, async (body) => {
      let input: { system?: unknown; prompt?: unknown; board?: unknown };
      try { input = JSON.parse(body); } catch { res.statusCode = 400; return res.end('Bad request'); }
      if (!input || typeof input !== 'object' || typeof input.system !== 'string' || typeof input.prompt !== 'string') { res.statusCode = 400; return res.end('Bad request'); }
      res.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' });
      const stop = new AbortController();
      res.on('close', () => { if (!res.writableEnded) stop.abort(); });
      try {
        const text = await runClaude(
          { system: input.system, prompt: input.prompt, board: input.board === true },
          (t) => res.write(JSON.stringify({ t }) + '\n'),
          stop.signal,
        );
        res.end(JSON.stringify({ done: true, text }) + '\n');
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
    // The publisher of online shares runs with either server: it does nothing until a share is made.
    configureServer(server) { server.middlewares.use(handler); startPublisher(); },
    configurePreviewServer(server) { server.middlewares.use(handler); startPublisher(); },
  };
}
