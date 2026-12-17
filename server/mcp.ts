// Buildplan for Claude: an MCP server over stdio. Its tools (server/tools.ts) read the boards and add and change cards,
// comments, checklists and attached files, each change logged in the card's activity as Claude's. Nothing is deleted
// through it but a file an agent attached.
// Add it to Claude Code:  claude mcp add buildplan -- node <path to this repo>/server/mcp.ts
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { TOOLS, callTool } from './tools.ts';

const server = new McpServer({ name: 'buildplan', version: '0.1.0' });

for (const [name, t] of Object.entries(TOOLS)) {
  server.registerTool(name, {
    description: t.description,
    ...(t.input ? { inputSchema: t.input } : {}),
    annotations: t.write ? { readOnlyHint: false, destructiveHint: false } : { readOnlyHint: true },
  }, async (args: unknown) => callTool(name, args));
}

await server.connect(new StdioServerTransport());
