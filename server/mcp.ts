// Buildplan for Claude: an MCP server. For now it only says what it is; the tools that edit boards come in phase 6.
// Add it to Claude Code:  claude mcp add buildplan -- node <path to this repo>/server/mcp.ts
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { DIR } from './store.ts';

const server = new McpServer({ name: 'buildplan', version: '0.0.1' });

server.registerTool('info', {
  description: 'Say which Buildplan this is and the folder where it keeps its files. The tools that read and change boards are not there yet.',
  annotations: { readOnlyHint: true },
}, async () => ({ content: [{ type: 'text' as const, text: `Buildplan 0.0.1. Files in ${DIR}. No board tools yet: they come in a later version.` }] }));

await server.connect(new StdioServerTransport());
