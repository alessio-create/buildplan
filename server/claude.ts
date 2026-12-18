// Runs Claude through the Claude Code CLI on this machine, so Buildplan uses the
// person's own Claude subscription: no API key, nothing leaves except the Claude request.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIR } from './store.ts';
import { CHAT_TOOLS } from './tools.ts';

// The npm install puts a .cmd shim on PATH on Windows; launch the real executable instead,
// never through a shell, so nothing in a prompt can be read as a command.
export function claudeBin(): string {
  const candidates = [
    process.env.CLAUDE_BIN,
    process.env.APPDATA && join(process.env.APPDATA, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'),
    join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude'),
    join(homedir(), '.claude', 'local', process.platform === 'win32' ? 'claude.exe' : 'claude'),
  ].filter((p): p is string => !!p);
  return candidates.find((p) => existsSync(p)) ?? 'claude';
}

/**
 * "claude --version", without blocking the server: a cold start can take seconds, and a synchronous call
 * held every other request (the page's own fonts included) until it finished.
 */
export function claudeVersion(): Promise<string | null> {
  return new Promise((done) => {
    execFile(claudeBin(), ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 15000 }, (err, stdout) => done(err ? null : stdout.trim()));
  });
}

/** The longest one Claude request may run: then Claude Code is stopped and the request fails, said why. */
const LIMIT_MIN = 10;

/**
 * Claude Code's flags for a turn that may work on the boards: Buildplan's own MCP server (server/mcp.ts, on the same
 * folder as this server) and nothing else, its tools allowed by name, anything else refused without asking. BUILDPLAN_CHAT
 * tells that server its changes are Claude's (whatever Claude Code calls itself) and that it is no connected client.
 * Built-in tools stay off (--tools ""), so no shell and no files.
 */
export const boardFlags = () => [
  '--mcp-config', JSON.stringify({ mcpServers: { buildplan: { command: process.execPath, args: [MCP], env: { BUILDPLAN_HOME: DIR, BUILDPLAN_CHAT: '1' } } } }),
  '--allowedTools', CHAT_TOOLS.join(','), '--permission-mode', 'dontAsk',
];
export const MCP = fileURLToPath(new URL('./mcp.ts', import.meta.url));

/**
 * One Claude turn: our own system prompt, no built-in tools, no project files, no saved session; with `board`, the
 * Buildplan tools (boardFlags). onText receives the text as it streams in. Stopped after LIMIT_MIN minutes, as when the tab closes.
 */
export function runClaude(
  { system, prompt, board }: { system: string; prompt: string; board?: boolean },
  onText: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const args = [
    '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--tools', '', '--system-prompt', system, '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence',
  ];
  if (board) args.push(...boardFlags());
  return new Promise((resolve, reject) => {
    const child = spawn(claudeBin(), args, { cwd: tmpdir(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    signal?.addEventListener('abort', () => child.kill());
    let late = false;
    const timer = setTimeout(() => { late = true; child.kill(); }, LIMIT_MIN * 60_000);
    let buf = '';
    let err = '';
    let result: string | null = null;
    let failure: string | null = null;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d: string) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let ev: Record<string, any>;
        try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === 'stream_event' && ev.event?.delta?.type === 'text_delta') onText(ev.event.delta.text);
        if (ev.type === 'result') {
          if (ev.is_error) failure = String(ev.result ?? ev.subtype ?? 'Claude returned an error');
          else result = String(ev.result ?? '');
        }
      }
    });
    child.stderr.on('data', (d) => { err += String(d); });
    child.on('error', (e) => reject(new Error(`Could not start Claude Code (${e.message}). Install it and sign in with "claude".`)));
    child.on('close', () => {
      clearTimeout(timer);
      if (signal?.aborted) return reject(new Error('Stopped.'));
      if (late) return reject(new Error(`Claude took longer than ${LIMIT_MIN} minutes, so it was stopped. Try again, or ask for less at once.`));
      if (result !== null) return resolve(result);
      reject(new Error(failure ?? (err.trim().split('\n').pop() || 'Claude Code ended without an answer.')));
    });
    child.stdin.on('error', () => {}); // Claude Code that quits before reading the prompt: 'close' above says why, the server stays up
    child.stdin.end(prompt);
  });
}
