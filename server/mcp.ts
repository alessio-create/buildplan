// Buildplan for Claude: an MCP server. For now it reads the workspaces and boards; the tools that change them come in phase 6.
// Add it to Claude Code:  claude mcp add buildplan -- node <path to this repo>/server/mcp.ts
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { DIR, listWorkspaces, readWorkspace } from './store.ts';

const server = new McpServer({ name: 'buildplan', version: '0.0.1' });
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });
const fail = (t: string) => ({ ...text(t), isError: true });

server.registerTool('list_workspaces', {
  description: `List every Buildplan workspace (one per client) with its boards, and their ids in [brackets]. Files in ${DIR}. Read only.`,
  annotations: { readOnlyHint: true },
}, async () => {
  try {
    const all = listWorkspaces();
    if (!all.length) return text('No workspace yet. One is made in the app, from the board menu in the top bar.');
    return text(all.map((w) => `${w.name} [${w.id}]\n${w.boards.map((b) => `  - ${b.name} [${b.id}]`).join('\n') || '  (no boards)'}`).join('\n\n'));
  } catch (e) { return fail((e as Error).message); }
});

server.registerTool('get_board', {
  description: 'Read one board: its columns in order with their cards, its labels and its views. Give the ids list_workspaces shows. Read only.',
  inputSchema: { workspace: z.string().describe('The workspace id'), board: z.string().describe('The board id') },
  annotations: { readOnlyHint: true },
}, async ({ workspace, board }) => {
  try {
    const w = readWorkspace(workspace);
    const b = w?.boards.find((x) => x.id === board);
    if (!w || !b) return fail('No such workspace or board. Call list_workspaces for the ids.');
    const label = new Map(b.labels.map((l) => [l.id, l.name]));
    const cols = b.columns.map((c) => {
      const cards = b.cards.filter((k) => k.columnId === c.id).sort((x, y) => x.order - y.order);
      return `${c.name} [${c.id}] (${cards.length})${cards.map((k) => `\n  - ${k.title} [${k.id}]${k.labelIds.length ? ` (${k.labelIds.map((l) => label.get(l) ?? l).join(', ')})` : ''}${k.hours !== undefined ? `, ${k.hours} h` : ''}${k.due ? `, due ${k.due}` : ''}`).join('')}`;
    });
    return text([
      `Board: ${b.name} [${b.id}] in ${w.name} [${w.id}], ${w.rate} € an hour, paid ${w.payments.join(' / ')}`,
      `Columns:\n${cols.join('\n')}`,
      `Labels: ${b.labels.map((l) => `${l.name} (${l.group}) [${l.id}]`).join(', ') || 'none'}`,
      `Views: ${b.views.map((v) => `${v.name} (${v.type})`).join(', ')}`,
    ].join('\n\n'));
  } catch (e) { return fail((e as Error).message); }
});

await server.connect(new StdioServerTransport());
