// Which agent wrote it (docs/plan.md, phase 14). An MCP client says who it is when it connects (initialize's
// clientInfo.name); agentOf turns that into one of the agents Buildplan knows, the server records it on every activity
// line and comment it writes (Activity.agent, Comment.agent), and the app draws that agent's mark beside its name.
// The shared pages never carry it (src/share.ts sends no activity or comments). Tested in src/agents.test.ts.

export const AGENT_IDS = ['claude', 'codex', 'chatgpt', 'gemini', 'cursor', 'copilot', 'windsurf', 'other'] as const;
export type AgentId = typeof AGENT_IDS[number];
export const isAgent = (v: unknown): v is AgentId => AGENT_IDS.includes(v as AgentId);

/** Each agent: its name as the activity shows it, and who makes it. */
export const AGENTS: Record<AgentId, { name: string; maker: string }> = {
  claude: { name: 'Claude', maker: 'Anthropic' },
  codex: { name: 'Codex', maker: 'OpenAI' },
  chatgpt: { name: 'ChatGPT', maker: 'OpenAI' },
  gemini: { name: 'Gemini', maker: 'Google' },
  cursor: { name: 'Cursor', maker: 'Anysphere' },
  copilot: { name: 'Copilot', maker: 'GitHub' },
  windsurf: { name: 'Windsurf', maker: 'Windsurf' },
  other: { name: 'Other agent', maker: '' },
};

/**
 * The clientInfo.name each client sends, lowercased with every run of other characters made one "-". Verified by
 * running the client against a logging server: claude-code (Claude Code 2.1), codex-mcp-client (Codex CLI 0.154).
 * From the client's source: gemini-cli-mcp-client (Gemini CLI), "Visual Studio Code" (VS Code, its product name).
 * From the mcp-client-capabilities registry (apify), not run here: claude-ai (Claude.ai and Claude Desktop), ChatGPT,
 * Codex, cursor-vscode, github-copilot-developer (Copilot CLI, VS Code's Copilot harness), Windsurf, windsurf-client.
 */
const CLIENTS: [RegExp, AgentId][] = [
  [/^claude-(code|ai)$/, 'claude'],
  [/^(codex|codex-mcp-client)$/, 'codex'],
  [/^chatgpt$/, 'chatgpt'],
  [/^gemini-cli(-mcp-client)?$/, 'gemini'],
  [/^cursor(-vscode)?$/, 'cursor'],
  [/^(visual-studio-code(-insiders)?|github-copilot-developer)$/, 'copilot'],
  [/^windsurf(-client)?$/, 'windsurf'],
];

/** The agent behind an MCP client's name; "other" for a client Buildplan does not know, or none said. */
export function agentOf(client?: string): AgentId {
  const n = (client ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return CLIENTS.find(([re]) => re.test(n))?.[1] ?? 'other';
}

/**
 * The agent of an activity line, a comment or an attachment, the one place the app reads it: its own `agent` (one this
 * Buildplan does not know, written by a newer one, reads as "other"), else the one legacy rule. Entries from before phase
 * 14 carry none: "Claude" was Claude (the only agent then), a name ending in " · agent" was some other agent; anyone else
 * is a person. No cutoff date is needed: since phase 14 every write through the MCP server carries `agent` (server/mcp.ts
 * always passes its caller), and the app's requests can no longer sign with those names (signsAsAgent, server/bridge.ts),
 * so a new entry with no `agent` never matches the rule.
 */
export function agentIn(name: string, agent?: string): AgentId | undefined {
  if (agent) return isAgent(agent) ? agent : 'other';
  if (name === 'Claude') return 'claude';
  if (name.endsWith(' · agent')) return 'other';
  return undefined;
}

/** The agents that worked on a card, from its activity and comments, the most recent first. A client's comment (phase 19) is never an agent's. */
export function agentsOn(card: { activity?: { by: string; at: string; agent?: string }[]; comments: { author: string; at: string; agent?: string; client?: string }[] }): AgentId[] {
  const all = [...(card.activity ?? []).map((a) => ({ at: a.at, id: agentIn(a.by, a.agent) })), ...card.comments.map((m) => ({ at: m.at, id: m.client ? undefined : agentIn(m.author, m.agent) }))];
  return [...new Set(all.sort((x, y) => y.at.localeCompare(x.at)).flatMap((x) => (x.id ? [x.id] : [])))];
}

/**
 * Whether a name is one only an agent signs with: Claude, any agent's name (AGENTS, any case), or one marked " · agent".
 * The app's requests are a person's, so server/bridge.ts refuses these in `by`, a comment's author and x-by.
 */
export function signsAsAgent(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  const n = name.trim().replace(/\s+/g, ' ').toLowerCase();
  // An agent's name alone, or with something tacked on ("Codex (ChatGPT)", "Claude - bot"): an agent signs through the MCP
  // server, which knows it and gives its mark; a name typed into the app's API would show no mark at all.
  const tail = /^\s*[([{·:|/-]/;
  return Object.values(AGENTS).some((a) => { const k = a.name.toLowerCase(); return n === k || (n.startsWith(k) && tail.test(n.slice(k.length))); }) || /·\s*agent$/.test(n);
}

/** One MCP client that connected to this computer's Buildplan, kept in ~/.buildplan/agents.json (server/store.ts seeAgent). */
export interface AgentSeen { client: string; agent: AgentId; firstSeen: string; lastSeen: string }

/** How a person connects an agent to Buildplan: the app it runs in, where the line goes, and the line. */
export interface ConnectHow { app: string; where: string; code: string }
const json = (servers: object) => JSON.stringify({ mcpServers: { buildplan: servers } }, null, 2);
/**
 * Each agent's way to connect to the MCP server at `mcp` (this computer's path to server/mcp.ts), as its own docs say
 * (December 2026): Claude Code's and Codex CLI's from their `mcp add --help`; Gemini CLI geminicli.com/docs/tools/mcp-server;
 * Cursor cursor.com/docs/mcp; VS Code with Copilot code.visualstudio.com (MCP configuration reference, the portable
 * Copilot file); Windsurf docs.windsurf.com/windsurf/cascade/mcp. ChatGPT has none: it reaches only an MCP server on the
 * web (a URL or OpenAI's tunnel), and this one runs on this computer over stdio (the Agents panel says so).
 * `home`: the app's data folder when it is not the default (BUILDPLAN_HOME), so the agent writes to the same boards:
 * `-e` for Claude Code and `--env` for Codex (their `mcp add --help`), an `env` key in the JSON forms.
 */
export function connectHow(agent: AgentId, mcp: string, home?: string): ConnectHow | null {
  const node = { command: 'node', args: [mcp], ...(home ? { env: { BUILDPLAN_HOME: home } } : {}) };
  const set = (flag: string) => (home ? ` ${flag} "BUILDPLAN_HOME=${home}"` : '');
  switch (agent) {
    case 'claude': return { app: 'Claude Code', where: 'Run once in a terminal: every Claude Code session gets it.', code: `claude mcp add buildplan -s user${set('-e')} -- node "${mcp}"` };
    case 'codex': return { app: 'Codex CLI', where: 'Run once in a terminal: it goes in ~/.codex/config.toml.', code: `codex mcp add buildplan${set('--env')} -- node "${mcp}"` };
    case 'gemini': return { app: 'Gemini CLI', where: 'Add to ~/.gemini/settings.json, keeping what is there.', code: json(node) };
    case 'cursor': return { app: 'Cursor', where: 'Add to ~/.cursor/mcp.json, keeping what is there.', code: json({ type: 'stdio', ...node }) };
    case 'copilot': return { app: 'VS Code with Copilot', where: 'Add to ~/.copilot/mcp-config.json (Copilot Global), keeping what is there.', code: json({ type: 'stdio', ...node, tools: ['*'] }) };
    case 'windsurf': return { app: 'Windsurf', where: 'Add to ~/.codeium/windsurf/mcp_config.json, keeping what is there.', code: json(node) };
    default: return null;
  }
}
