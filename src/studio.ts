// Claude in the app: the chat in the right panel. Claude runs on this machine through Claude Code and the person's
// own Claude subscription, via the local endpoint in server/bridge.ts. No API key anywhere.

export class StudioError extends Error {}

const BRIDGE = { 'x-buildplan': '1' }; // the header the local server asks of its own page
type Ask = { system: string; prompt: string; schema?: object };

async function ask(req: Ask, signal: AbortSignal, onText: (chunk: string) => void): Promise<{ text: string; structured?: unknown }> {
  let res: Response;
  try {
    res = await fetch('/api/claude', { method: 'POST', headers: { 'content-type': 'application/json', ...BRIDGE }, body: JSON.stringify(req), signal });
  } catch (e) {
    if (signal.aborted) throw new StudioError('Stopped.');
    // The real reason: the bar may well show Claude as connected, so "not connected" would be a guess.
    throw new StudioError(`The request to Claude did not go through (${e instanceof Error ? e.message : String(e)}). Is Buildplan still running?`);
  }
  if (!res.ok || !res.body) {
    const why = (await res.text().catch(() => '')).trim().slice(0, 200);
    throw new StudioError(`Claude could not answer (${res.status}${why ? `: ${why}` : ''}). Try again.`);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        const ev = JSON.parse(line) as { t?: string; done?: boolean; text?: string; structured?: unknown; error?: string };
        if (ev.t) onText(ev.t);
        if (ev.error) throw new StudioError(ev.error);
        if (ev.done) return { text: ev.text ?? '', structured: ev.structured };
      }
    }
  } catch (e) {
    if (signal.aborted) throw new StudioError('Stopped.');
    throw e instanceof StudioError ? e : new StudioError('The connection to Claude dropped. Try again.');
  }
  if (signal.aborted) throw new StudioError('Stopped.');
  throw new StudioError('Claude ended without an answer. Try again.');
}

/** Whether Claude Code is reachable on this machine. local: false = no bridge answered (a static, hosted copy). */
export async function claudeStatus(): Promise<{ connected: boolean; version?: string; local: boolean }> {
  try {
    const r = await fetch('/api/claude/status', { headers: BRIDGE });
    const type = r.headers.get('content-type') ?? '';
    if (!r.ok || !type.includes('json')) return { connected: false, local: false };
    return { ...(await r.json()), local: true };
  } catch {
    return { connected: false, local: false };
  }
}

// ---------- The chat with Claude, in the right panel ----------

/** One turn of the chat: what the person said, or what Claude answered. */
export type ChatTurn =
  | { id: string; role: 'you'; text: string; at: number }
  | { id: string; role: 'claude'; text: string; at: number; state: 'working' | 'done' | 'stopped' | 'error'; /** How long Claude worked on it, in ms. */ took?: number };

/** Where the chat is kept in this browser. Phase 2 gives each board its own. */
export const CHAT_KEY = 'buildplan:chat';
const CHAT_TURNS = 50;
/** A chat holds its last 50 turns. */
export const capTurns = (turns: ChatTurn[]): ChatTurn[] => turns.slice(-CHAT_TURNS);
/** What is kept across a reload: a turn caught mid-answer reads as stopped. */
export const storedTurns = (turns: ChatTurn[]): ChatTurn[] => capTurns(turns).map((t) => (t.role === 'claude' && t.state === 'working' ? { ...t, state: 'stopped' } : t));
/** The chat kept under a key, or an empty one. */
export function readTurns(key: string): ChatTurn[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(list) ? storedTurns(list.filter((t) => t && typeof t.id === 'string' && typeof t.text === 'string' && (t.role === 'you' || t.role === 'claude'))) : [];
  } catch { return []; }
}

const CHAT_SYSTEM = `You are Claude, working beside Buildplan, a board for building software for a client: from the requirements document (PRD) to delivery, with workspaces per client, kanban boards, cards with checklists, hours and dates. The person talks to you in a chat next to the board.
This version has no boards yet: you cannot see or change any. Help with planning the build in words: phases, tasks, estimates, risks, what to ask the client.
How you answer (the chat shows it formatted):
- The answer comes first, in the first sentence; the reasons after. 120 words at most unless the person asks for more.
- Lists start with "- ", or "1. " for steps in order. A short label ending in ":" on its own line may head a list. No "#" headings, no tables, **bold** only for one key word.
- Never invent a number, a price or a result. Say what is missing instead.
- Write in the language the person uses.`;

/** A turn as Claude reads it back. */
const turnLine = (t: ChatTurn) => `${t.role === 'you' ? 'You' : 'Claude'}: ${t.text}`;

/** The request for a message: the last 6 turns that said something, then the message. */
export function chatRequest(turns: ChatTurn[], message: string): Ask {
  const said = turns.filter((t) => t.text.trim() && (t.role === 'you' || t.state === 'done' || t.state === 'stopped')).slice(-6);
  const parts = [said.length ? `The conversation so far:\n${said.map(turnLine).join('\n')}` : '', `The person now says:\n${message}`].filter(Boolean);
  return { system: CHAT_SYSTEM, prompt: parts.join('\n\n') };
}

/** Send what the person typed. onText: Claude's words so far, as they stream in. */
export async function chat(turns: ChatTurn[], message: string, signal: AbortSignal, onText: (say: string) => void): Promise<string> {
  let raw = '';
  const out = await ask(chatRequest(turns, message), signal, (t) => { raw += t; onText(raw); });
  const text = (out.text || raw).trim();
  if (!text) throw new StudioError('Claude ended without an answer. Try again.');
  return text;
}
