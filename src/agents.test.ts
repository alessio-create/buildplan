// Which agent wrote it (src/agents.ts, phase 14): an MCP client's name maps to an agent; a write through the real stdio
// server records that agent on the card's activity and comments; the in-app chat's are Claude's; old "Claude" entries
// read as Claude's; agents.json notes each client; old files load unchanged; no shared page carries an agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGENT_IDS, agentIn, agentOf, agentsOn, connectHow } from './agents.ts';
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

test('old files load unchanged; an unknown agent is refused at the boundary; an app request cannot set one', () => {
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
  (bad.boards[0].cards[0].activity![0] as { agent?: string }).agent = 'skynet';
  assert.throws(() => checkWorkspace(bad), /Not a Buildplan workspace/);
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
  applyLogged(b, { kind: 'addView', name: 'Numbers', type: 'dashboard', id: 'dash0001' }, 'Claude', 'claude');
  const opts = { today: '2026-12-18', start: '2027-01-11', lang: 'en' as const, withBoard: true, dashboard: b.views.find((v) => v.id === 'dash0001') };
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
