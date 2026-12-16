// Local endpoint the app calls: /api/claude/status and /api/claude (streams NDJSON).
// Mounted on the Vite dev and preview servers, so it only exists on this machine.
import type { Plugin, Connect } from 'vite';
import type { ServerResponse } from 'node:http';
import { claudeVersion, runClaude } from './claude.ts';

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

export const handler: Connect.NextHandleFunction = (req, res: ServerResponse, next) => {
  if (!req.url?.startsWith('/api/claude')) return next();
  if (!trusted(req)) { res.statusCode = 403; return res.end('Forbidden'); }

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
