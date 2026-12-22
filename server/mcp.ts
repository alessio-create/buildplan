// Buildplan for agents: an MCP server over stdio. Its tools (server/tools.ts) read the boards and add and change cards,
// comments, checklists and attached files, each change logged in the card's activity as the agent's that called: the
// client says who it is when it connects (initialize's clientInfo), src/agents.ts agentOf maps it (Claude Code: Claude,
// Codex CLI: Codex…), and the client is noted in ~/.buildplan/agents.json for the app's Agents panel. Nothing is deleted
// through it but a file an agent attached.
// Add it to Claude Code:  claude mcp add buildplan -s user -- node <path to this repo>/server/mcp.ts  (others: README)
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { TOOLS, callTool, type Caller } from './tools.ts';
import { seeAgent } from './store.ts';
import { agentOf } from '../src/agents.ts';

const server = new McpServer({ name: 'buildplan', version: '0.2.1' });
// The in-app chat (server/claude.ts) starts this server through Claude Code with BUILDPLAN_CHAT=1: its changes are
// Claude's, and it is no client the person connected, so it is not noted in agents.json.
const chat = process.env.BUILDPLAN_CHAT === '1';
const caller = (): Caller => {
  const client = server.server.getClientVersion()?.name;
  return chat ? { agent: 'claude', client } : { agent: agentOf(client), client };
};

server.server.oninitialized = () => {
  if (chat) return;
  try { seeAgent(server.server.getClientVersion()?.name ?? ''); } catch { /* only a record: the tools work without it */ }
};

for (const [name, t] of Object.entries(TOOLS)) {
  server.registerTool(name, {
    description: t.description,
    ...(t.input ? { inputSchema: t.input } : {}),
    annotations: t.write ? { readOnlyHint: false, destructiveHint: false } : { readOnlyHint: true },
  }, async (args: unknown) => callTool(name, args, caller()));
}

await server.connect(new StdioServerTransport());
