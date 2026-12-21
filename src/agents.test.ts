// Which agent wrote it (src/agents.ts, phase 14): an MCP client's name maps to an agent; a write through the real stdio
// server records that agent on the card's activity and comments; the in-app chat's are Claude's; old "Claude" entries
// read as Claude's; agents.json notes each client; old files load unchanged; no shared page carries an agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGENT_IDS, agentIn, agentOf, agentsOn, connectHow, signsAsAgent } from './agents.ts';
import { applyLogged, checkWorkspace, newBoard, newWorkspace } from './model.ts';
import { buildShare } from './share.ts';

const home = mkdtempSync(join(tmpdir(), 'bp-agents-'));
process.env.BUILDPLAN_HOME = home;
const store = await import('../server/store.ts');
const { callTool } = await import('../server/tools.ts');

test('clientInfo names: the known clients map to their agent, anything else or nothing to "other"', () => {
  const known: [string, string][] = [
    ['claude-code', 'claude'], ['claude-ai', 'claude'], ['Claude-Code', 'claude'],
    ['codex-mcp-client', 'codex'], ['Codex', 'codex'], ['ChatGPT', 'chatgpt'],
    ['gemini-cli-mcp-client', 'gemini'], ['cursor-vscode', 'cursor'],
    ['Visual Studio Code', 'copilot'], ['Visual Studio Code - Insiders', 'copilot'], ['Visual-Studio-Code', 'copilot'], ['github-copilot-developer', 'copilot'],
    ['Windsurf', 'windsurf'], ['windsurf-client', 'windsurf'],
  ];
  for (const [name, agent] of known) assert.equal(agentOf(name), agent, name);
  for (const name of ['my-bot', 'claude-code-fake', 'gemini', 'Zed', 'test', '']) assert.equal(agentOf(name), 'other', name);
  assert.equal(agentOf(undefined), 'other');
});

test('the legacy rule: "Claude" with no agent is Claude, "… · agent" some agent, anyone else a person; an agent field wins', () => {
  assert.equal(agentIn('Claude'), 'claude');
  assert.equal(agentIn('Agent 7 · agent'), 'other');
  assert.equal(agentIn('Alessio'), undefined);
  assert.equal(agentIn('claude'), undefined, 'only the exact name the server wrote');
  assert.equal(agentIn('Claude', 'codex'), 'codex');
  const card = {
    activity: [{ by: 'Claude', at: '2026-12-01T10:00:00Z' }, { by: 'Codex', at: '2026-12-03T10:00:00Z', agent: 'codex' as const }, { by: 'Alessio', at: '2026-12-04T10:00:00Z' }],
    comments: [{ author: 'Gemini', at: '2026-12-02T10:00:00Z', agent: 'gemini' as const }, { author: 'Claude', at: '2026-12-05T10:00:00Z' }],
  };
  assert.deepEqual(agentsOn(card), ['claude', 'codex', 'gemini'], 'each once, the most recent first, people left out');
});

/** The real MCP server over stdio, as client `name` says it is; `env` added to its environment. */
async function client(name: string, env: Record<string, string> = {}) {
  const child = spawn(process.execPath, [new URL('../server/mcp.ts', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')],
    { env: { ...process.env, BUILDPLAN_HOME: home, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '';
  const waiting = new Map<number, (v: any) => void>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d: string) => {
    buf += d;
    for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); }
  });
  let n = 0;
  const rpc = (method: string, params: object) => new Promise<any>((done) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    waiting.set(++n, done);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
  });
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1.0' } });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const call = async (tool: string, args: object) => {
    const r = await rpc('tools/call', { name: tool, arguments: args });
    assert.ok(!r.result.isError, r.result.content[0].text);
    return r.result.content[0].text as string;
  };
  return { call, stop: () => child.kill() };
}
const idIn = (t: string) => t.match(/\[([a-z0-9]{4,24})\]/)![1];
const cardOf = (id: string) => store.listWorkspaces().flatMap((w) => store.readWorkspace(w.id)!.boards.flatMap((b) => b.cards)).find((c) => c.id === id)!;

test('a write through the MCP server records the agent; `by` still works; the chat is Claude; agents.json notes each client', async () => {
  callTool('create_board', { workspace: 'Studio Rossi', board: 'App' });
  const codex = await client('codex-mcp-client');
  let id: string;
  try {
    id = idIn(await codex.call('create_card', { board: 'App', column: 'In coda', title: 'By Codex' }));
    await codex.call('add_comment', { card: id, text: 'Done the slots.' });
    await codex.call('update_card', { card: id, hours: 3, by: 'Agent 7' });
    await codex.call('update_card', { card: id, days: 1, by: 'codex' });
  } finally { codex.stop(); }
  let card = cardOf(id);
  assert.deepEqual(card.activity!.map((a) => [a.by, a.agent]), [['Codex', 'codex'], ['Agent 7 · agent', 'codex'], ['Codex', 'codex']]);
  assert.deepEqual(card.comments.map((m) => [m.author, m.agent]), [['Codex', 'codex']]);

  const bot = await client('my-bot');
  try { await bot.call('add_comment', { card: id, text: 'Looked at it.' }); } finally { bot.stop(); }
  const chat = await client('claude-code', { BUILDPLAN_CHAT: '1' });
  try { await chat.call('add_comment', { card: id, text: 'From the chat.' }); } finally { chat.stop(); }
  card = cardOf(id);
  assert.deepEqual(card.comments.slice(1).map((m) => [m.author, m.agent]), [['my-bot · agent', 'other'], ['Claude', 'claude']]);
  assert.deepEqual(agentsOn(card), ['claude', 'other', 'codex']);

  // The clients that connected: one record each, never the in-app chat.
  const seen = store.readAgents();
  assert.deepEqual(seen.map((s) => [s.client, s.agent]).sort(), [['codex-mcp-client', 'codex'], ['my-bot', 'other']]);
  for (const s of seen) assert.ok(s.firstSeen <= s.lastSeen && !Number.isNaN(Date.parse(s.lastSeen)));
});

test('agents.json: one record per client, first seen kept, last seen moved; a broken file or entry reads as none', () => {
  const a = store.seeAgent('gemini-cli-mcp-client', '2026-12-01T10:00:00.000Z');
  assert.deepEqual(a, { client: 'gemini-cli-mcp-client', agent: 'gemini', firstSeen: '2026-12-01T10:00:00.000Z', lastSeen: '2026-12-01T10:00:00.000Z' });
  store.seeAgent('gemini-cli-mcp-client', '2026-12-02T10:00:00.000Z');
  const g = store.readAgents().filter((s) => s.client === 'gemini-cli-mcp-client');
  assert.deepEqual(g.map((s) => [s.firstSeen, s.lastSeen]), [['2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z']]);
  const file = join(home, 'agents.json');
  const kept = readFileSync(file, 'utf8');
  writeFileSync(file, JSON.stringify([{ client: 'x', agent: 'skynet', firstSeen: 'a', lastSeen: 'b' }, ...JSON.parse(kept)]));
  assert.ok(!store.readAgents().some((s) => s.client === 'x'), 'an entry with an agent Buildplan does not know is left out');
  writeFileSync(file, '{ not json');
  assert.deepEqual(store.readAgents(), []);
  writeFileSync(file, kept);
});

test('old files load unchanged; a malformed agent is refused at the boundary; an app request cannot set one', () => {
  const ws = newWorkspace('Old');
  const b = newBoard('Old board');
  ws.boards.push(b);
  applyLogged(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Old card', id: 'oldc0001' }, 'Claude');
  applyLogged(b, { kind: 'addComment', cardId: 'oldc0001', author: 'Claude', text: 'Before phase 14', id: 'oldm0001' }, 'Claude');
  const text = JSON.stringify(ws, null, 1);
  assert.ok(!text.includes('"agent"'), 'a change with no agent writes none');
  mkdirSync(join(home, 'workspaces'), { recursive: true });
  writeFileSync(join(home, 'workspaces', `${ws.id}.json`), text);
  const back = store.readWorkspace(ws.id)!;
  assert.equal(JSON.stringify(back, null, 1), text, 'read as it was written');
  assert.deepEqual(agentsOn(back.boards[0].cards[0]), ['claude'], 'and its "Claude" reads as Claude');

  const bad = structuredClone(ws);
  (bad.boards[0].cards[0].activity![0] as { agent?: string }).agent = 'Sky net';
  assert.throws(() => checkWorkspace(bad), /Not a Buildplan workspace/, 'an agent is a short lowercase word (an unknown one loads: below)');
  // Read any agent, write only a known one.
  assert.throws(() => applyLogged(b, { kind: 'card', cardId: 'oldc0001', hours: 1 }, 'X', 'skynet' as never), /Not an agent/);

  // The app's requests reach changeBoard with no agent: one put in the op itself is not read.
  const saved = store.changeBoard(ws.id, b.id, { kind: 'addComment', cardId: 'oldc0001', author: 'Alessio', text: 'Mine', agent: 'codex' } as never, 'Alessio');
  const mine = saved.cards[0].comments.at(-1)!;
  assert.equal(mine.agent, undefined);
  assert.equal(saved.cards[0].activity!.at(-1)?.agent, undefined);
});

test('no shared page carries an agent: every kind built from a board that agents worked on', () => {
  const ws = newWorkspace('Studio Rossi');
  const b = newBoard('Sito');
  ws.boards.push(b);
  applyLogged(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'Slots', id: 'slot0001' }, 'Codex', 'codex');
  applyLogged(b, { kind: 'card', cardId: 'slot0001', hours: 4, days: 1 }, 'Gemini', 'gemini');
  applyLogged(b, { kind: 'addComment', cardId: 'slot0001', author: 'Claude', text: 'Checked', id: 'cmt00001' }, 'Claude', 'claude');
  const opts = { today: '2026-12-18', start: '2027-01-11', lang: 'en' as const, withBoard: true, dashboard: b.views.find((v) => v.type === 'dashboard') };
  for (const kind of ['plan', 'proposal', 'gantt', 'board', 'dashboard'] as const) {
    const json = JSON.stringify(buildShare(kind, ws, b, opts));
    assert.ok(!json.includes('"agent"'), `${kind} has an agent field`);
    for (const id of AGENT_IDS) assert.ok(!json.includes(`"${id}"`), `${kind} names ${id}`);
    assert.ok(!/Codex|Gemini|Checked/.test(json), `${kind} names an agent or holds a comment`);
  }
});

test('connect lines carry this computer\'s path; ChatGPT has none', () => {
  const p = 'C:/Users/me/buildplan/server/mcp.ts';
  assert.equal(connectHow('claude', p)!.code, `claude mcp add buildplan -s user -- node "${p}"`);
  assert.equal(connectHow('codex', p)!.code, `codex mcp add buildplan -- node "${p}"`);
  for (const a of ['gemini', 'cursor', 'copilot', 'windsurf'] as const) assert.deepEqual(JSON.parse(connectHow(a, p)!.code).mcpServers.buildplan.args, [p], a);
  assert.equal(connectHow('chatgpt', p), null);
  assert.equal(connectHow('other', p), null);
});

// ---------- Review fixes (PR #18) ----------

/** The app's local API on a free port, over the same handler Vite mounts (server/bridge.ts). */
async function bridge() {
  const { createServer } = await import('node:http');
  const { handler } = await import('../server/bridge.ts');
  const server = createServer((req, res) => handler(req as never, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const api = (method: string, path: string, body?: object, headers: Record<string, string> = {}) =>
    fetch(base + path, { method, headers: { 'x-buildplan': '1', 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  return { api, stop: () => new Promise((ok) => server.close(ok)) };
}

test('an agent this Buildplan does not know (a newer one wrote it) loads as "other", and the list still answers', async (t) => {
  const ws = newWorkspace('Newer');
  const b = newBoard('Board');
  ws.boards.push(b);
  applyLogged(b, { kind: 'addCard', columnId: b.columns[0].id, title: 'By Kiro', id: 'kiro0001' }, 'Kiro', 'other');
  applyLogged(b, { kind: 'addComment', cardId: 'kiro0001', author: 'Kiro', text: 'Hi', id: 'kirom001' }, 'Kiro', 'other');
  const raw = JSON.parse(JSON.stringify(ws));
  raw.boards[0].cards[0].activity[0].agent = 'kiro';
  raw.boards[0].cards[0].comments[0].agent = 'kiro';
  mkdirSync(join(home, 'workspaces'), { recursive: true });
  const file = join(home, 'workspaces', `${ws.id}.json`);
  writeFileSync(file, JSON.stringify(raw, null, 1));
  t.after(() => rmSync(file)); // the other tests list every workspace: none is left broken for them
  const back = store.readWorkspace(ws.id)!;
  assert.equal(back.boards[0].cards[0].comments[0].agent, 'kiro', 'kept as written, for the Buildplan that knows it');
  assert.deepEqual(agentsOn(back.boards[0].cards[0]), ['other']);
  assert.equal(agentIn('Kiro', 'kiro'), 'other');
  assert.ok(store.listWorkspaces().some((w) => w.id === ws.id));
  const s = await bridge();
  try { assert.equal((await s.api('GET', '/api/workspaces')).status, 200); } finally { await s.stop(); }
  const bad = structuredClone(raw);
  bad.boards[0].cards[0].activity[0].agent = 'Sky Net <b>';
  assert.throws(() => checkWorkspace(bad), /Not a Buildplan workspace/, 'still a short lowercase word');
});

test('the app\'s requests cannot sign as an agent: Claude, an agent\'s name, "… · agent", in by, author or x-by', async () => {
  const w = store.createWorkspace('Signing');
  const b = store.createBoard(w.id, 'Board');
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: 'Card', id: 'sign0001' });
  const at = `/api/workspaces/${w.id}/boards/${b.id}`;
  const s = await bridge();
  try {
    for (const name of ['Claude', 'claude', 'Copilot', 'Other agent', 'Agent 7 · agent']) {
      const r1 = await s.api('POST', `${at}/cards/sign0001/comments`, { author: name, text: 'x', by: 'Alessio' });
      assert.equal(r1.status, 400, `author ${name}`);
      assert.match(((await r1.json()) as { error: string }).error, /agent/);
      assert.equal((await s.api('PATCH', `${at}/cards/sign0001`, { hours: 2, by: name })).status, 400, `by ${name}`);
      assert.equal((await s.api('POST', `${at}/cards/sign0001/attachments`, undefined, { 'content-type': 'text/plain', 'x-file-name': 'a.txt', 'x-by': encodeURIComponent(name) })).status, 400, `x-by ${name}`);
      assert.equal((await s.api('POST', `/api/workspaces/${w.id}/boards`, { from: b.id, name: `Copy ${name.length}`, by: name })).status, 400, `duplicate by ${name}`);
    }
    assert.equal((await s.api('POST', `${at}/cards/sign0001/comments`, { author: 'Alessio', text: 'Mine', by: 'Alessio' })).status, 201);
    assert.equal((await s.api('PATCH', `${at}/cards/sign0001`, { hours: 2, by: 'Claudia' })).status, 200, 'a name that only starts like one is a person\'s');
  } finally { await s.stop(); }
  assert.ok(!store.readWorkspace(w.id)!.boards[0].cards[0].comments.some((m) => m.author !== 'Alessio'));
});

test('remove_attachment goes by the attachment\'s agent field, not its name', () => {
  const w = store.createWorkspace('Files');
  const b = store.createBoard(w.id, 'Board');
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: 'Card', id: 'file0001' });
  const codex = { agent: 'codex' as const, client: 'codex-mcp-client' };
  // A person attached it in the app under the name "Copilot" (before people were refused agents' names).
  const person = store.attachFile(w.id, b.id, 'file0001', Buffer.from('hi'), 'person.txt', 'text/plain', 'Copilot').attachment;
  assert.equal(person.agent, undefined);
  const r = callTool('remove_attachment', { card: 'file0001', attachment: person.id }, codex);
  assert.equal(r.isError, true, r.content[0].text);
  // An agent's own file: its field set from the caller, and it may remove it.
  const path = join(home, 'notes.txt');
  writeFileSync(path, 'notes');
  assert.ok(!callTool('attach_file', { card: 'file0001', path }, codex).isError);
  const mine = store.readWorkspace(w.id)!.boards[0].cards[0].attachments!.find((a) => a.name === 'notes.txt')!;
  assert.deepEqual([mine.by, mine.agent], ['Codex', 'codex']);
  const gone = callTool('remove_attachment', { card: 'file0001', attachment: mine.id }, { agent: 'gemini', client: 'gemini-cli-mcp-client' });
  assert.ok(!gone.isError, gone.content[0].text);
  // An old one signed "Claude", with no field: an agent's, as before phase 14.
  const old = store.attachFile(w.id, b.id, 'file0001', Buffer.from('old'), 'old.txt', 'text/plain', 'Claude').attachment;
  assert.ok(!callTool('remove_attachment', { card: 'file0001', attachment: old.id }, codex).isError);
  assert.deepEqual(store.readWorkspace(w.id)!.boards[0].cards[0].attachments!.map((a) => a.name), ['person.txt']);
});

test('connect lines carry the data folder when BUILDPLAN_HOME is set, and nothing more otherwise', async () => {
  const p = 'C:/Users/me/buildplan/server/mcp.ts';
  const h = 'D:/Work data/buildplan';
  assert.equal(connectHow('claude', p, h)!.code, `claude mcp add buildplan -s user -e "BUILDPLAN_HOME=${h}" -- node "${p}"`);
  assert.equal(connectHow('codex', p, h)!.code, `codex mcp add buildplan --env "BUILDPLAN_HOME=${h}" -- node "${p}"`);
  for (const a of ['gemini', 'cursor', 'copilot', 'windsurf'] as const) {
    assert.deepEqual(JSON.parse(connectHow(a, p, h)!.code).mcpServers.buildplan.env, { BUILDPLAN_HOME: h }, a);
    assert.equal(JSON.parse(connectHow(a, p)!.code).mcpServers.buildplan.env, undefined, a);
  }
  assert.ok(!connectHow('claude', p)!.code.includes('BUILDPLAN_HOME'));
  assert.ok(!connectHow('codex', p)!.code.includes('BUILDPLAN_HOME'));
  // This test runs with BUILDPLAN_HOME set: the API says where the data is.
  const s = await bridge();
  try {
    const k = (await (await s.api('GET', '/api/agents')).json()) as { home?: string };
    assert.equal(k.home, home.split('\\').join('/'));
  } finally { await s.stop(); }
});

test('the app cannot edit or delete an agent\'s comment; a person\'s own stays theirs to edit', () => {
  const w = store.createWorkspace('Comments');
  const b = store.createBoard(w.id, 'Board');
  store.changeBoard(w.id, b.id, { kind: 'addCard', columnId: b.columns[0].id, title: 'Card', id: 'cmts0001' });
  callTool('add_comment', { card: 'cmts0001', text: 'Codex was here.' }, { agent: 'codex', client: 'codex-mcp-client' });
  const theirs = store.readWorkspace(w.id)!.boards[0].cards[0].comments[0];
  assert.deepEqual([theirs.author, theirs.agent], ['Codex', 'codex']);
  // The app's request reaches changeBoard with no agent, whatever author it says.
  assert.throws(() => store.changeBoard(w.id, b.id, { kind: 'comment', cardId: 'cmts0001', commentId: theirs.id, author: 'Codex', text: 'Edited' }, 'Codex'), /agent/);
  assert.throws(() => store.changeBoard(w.id, b.id, { kind: 'deleteComment', cardId: 'cmts0001', commentId: theirs.id }, 'Alessio'), /agent/);
  assert.equal(store.readWorkspace(w.id)!.boards[0].cards[0].comments[0].text, 'Codex was here.');
  const saved = store.changeBoard(w.id, b.id, { kind: 'addComment', cardId: 'cmts0001', author: 'Alessio', text: 'Mine', id: 'cmtm0001' }, 'Alessio');
  assert.ok(saved);
  store.changeBoard(w.id, b.id, { kind: 'comment', cardId: 'cmts0001', commentId: 'cmtm0001', author: 'Alessio', text: 'Mine, edited' }, 'Alessio');
  store.changeBoard(w.id, b.id, { kind: 'deleteComment', cardId: 'cmts0001', commentId: 'cmtm0001' }, 'Alessio');
  assert.deepEqual(store.readWorkspace(w.id)!.boards[0].cards[0].comments.map((m) => m.text), ['Codex was here.']);
});

test('an agent name with something tacked on is still an agent signing: «Codex (ChatGPT)» goes through MCP, people pass', () => {
  for (const n of ['Codex (ChatGPT)', 'claude - bot', 'Gemini: cli', 'Codex · OpenAI']) assert.equal(signsAsAgent(n), true, n);
  for (const n of ['Claudia', 'Claude Rossi', 'Alessio', 'Codexa']) assert.equal(signsAsAgent(n), false, n);
});
