import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Columns3, Eye, Link2, WandSparkles } from 'lucide-react';
import { Popover } from './Bar.tsx';
import { AskPill, Chat, PanelTabs } from './Chat.tsx';
import { AiConnected } from './claudeMark.tsx';
import { CHAT_KEY, StudioError, capTurns, chat, claudeStatus, readTurns, storedTurns, type ChatTurn } from './studio.ts';

export const REPO_URL = 'https://github.com/alessio-create/buildplan';
const CLAUDE_KEY = 'buildplan:claude';
const STARTERS = [
  'Split a booking app for a dental practice into phases, with hours',
  'What should I ask a client before quoting a custom build?',
];
const uid = () => crypto.randomUUID().slice(0, 8);

/** The Buildplan mark: three columns of cards, the board seen from afar. */
function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="3" y="4" width="7" height="9" rx="2.5" fill="#ececec" />
      <rect x="3" y="16" width="7" height="7" rx="2.5" fill="#ececec" />
      <rect x="12.5" y="4" width="7" height="7" rx="2.5" fill="#8a8a8a" />
      <rect x="12.5" y="14" width="7" height="13" rx="2.5" fill="#8a8a8a" />
      <rect x="22" y="4" width="7" height="7" rx="2.5" fill="#5a5a5a" />
    </svg>
  );
}

export default function App() {
  // The start screen until a way in is picked; then the board (empty until phase 3 brings the Kanban).
  const [started, setStarted] = useState(false);
  const [side, setSide] = useState(false); // the right panel, on its Chat tab
  const [toast, setToast] = useState('');
  const flash = useCallback((msg: string, ms = 3600) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? '' : t)), ms);
  }, []);

  // Claude runs through Claude Code on this computer, on the person's own subscription.
  const [claudeOn, setClaudeOn] = useState(() => localStorage.getItem(CLAUDE_KEY) !== 'off');
  const [claude, setClaude] = useState<{ connected: boolean; version?: string; local: boolean } | null>(null);
  const hosted = claude?.local === false;
  useEffect(() => { localStorage.setItem(CLAUDE_KEY, claudeOn ? 'on' : 'off'); }, [claudeOn]);
  useEffect(() => { claudeStatus().then(setClaude); }, []);
  const recheckClaude = () => { setClaude(null); claudeStatus().then(setClaude); };

  // The chat, kept in this browser.
  const [turns, setTurnsRaw] = useState(() => readTurns(CHAT_KEY));
  const setTurns = (fn: (t: ChatTurn[]) => ChatTurn[]) => setTurnsRaw((t) => capTurns(fn(t)));
  useEffect(() => { try { if (turns.length) localStorage.setItem(CHAT_KEY, JSON.stringify(storedTurns(turns))); else localStorage.removeItem(CHAT_KEY); } catch { /* storage full or blocked */ } }, [turns]);
  const [chatText, setChatText] = useState('');
  const [chatFocus, setChatFocus] = useState(0);
  const [queue, setQueue] = useState<{ id: string; text: string }[]>([]);
  const [busy, setBusy] = useState<{ phase: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const stop = () => abort.current?.abort();
  const openChat = () => { setSide(true); setChatFocus(Date.now()); };

  const patchTurn = (id: string, patch: Partial<Extract<ChatTurn, { role: 'claude' }>>) =>
    setTurns((ts) => ts.map((t) => (t.id === id && t.role === 'claude' ? { ...t, ...patch } : t)));
  /** Send a message. `again`: answer that turn anew, from the message before it. */
  const sendChat = async (message: string, again?: string) => {
    const text = message.trim();
    if (!text || busy || hosted || !claudeOn) return;
    const at = Date.now();
    const id = again ?? uid();
    const said = again ? turns.slice(0, Math.max(0, turns.findIndex((t) => t.id === again) - 1)) : turns;
    const blank: ChatTurn = { id, role: 'claude', text: '', at, state: 'working' };
    setTurns((ts) => (again ? ts.map((t) => (t.id === again ? blank : t)) : [...ts, { id: uid(), role: 'you', text, at }, blank]));
    if (claude && !claude.connected) return patchTurn(id, { state: 'error', text: 'Claude Code is not set up on this computer: install it, sign in with "claude", then reload.' });
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy({ phase: 'Thinking' });
    try {
      const say = await chat(said, text, ctrl.signal, (so) => { setBusy({ phase: 'Answering' }); patchTurn(id, { text: so }); });
      patchTurn(id, { text: say, state: 'done', took: Date.now() - at });
    } catch (err) {
      if (ctrl.signal.aborted) patchTurn(id, { state: 'stopped' });
      else patchTurn(id, { state: 'error', text: err instanceof StudioError && err.message ? err.message : 'Something went wrong. Try again.' });
    } finally {
      setBusy(null);
    }
  };
  // The queue: the next message goes once Claude is free; after an error or a Stop it waits for its own Send.
  useEffect(() => {
    if (busy || !queue.length || !claudeOn) return;
    const last = turns[turns.length - 1];
    if (last?.role === 'claude' && (last.state === 'error' || last.state === 'stopped')) return;
    setQueue((q) => q.slice(1));
    sendChat(queue[0].text);
  }, [busy, queue]); // eslint-disable-line react-hooks/exhaustive-deps
  const sendQueued = (qid: string) => {
    const q = queue.find((m) => m.id === qid);
    if (!q || busy) return;
    setQueue((list) => list.filter((m) => m.id !== qid));
    sendChat(q.text);
  };
  const retryTurn = (turnId: string) => {
    const before = turns[turns.findIndex((t) => t.id === turnId) - 1];
    if (before?.role === 'you') sendChat(before.text, turnId);
  };

  // Keys: / opens the chat, Escape closes it. Typing in a field is never a key for the app.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); openChat(); }
    else if (e.key === 'Escape') setSide(false);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  return (
    <AiConnected.Provider value={claudeOn && !!claude?.connected}>
      <div className="app">
        <header className="bar">
          <div className="bar-left">
            <span className="brand" title="Buildplan"><Logo /></span>
            <span className="crumb">/</span>
            <Popover className="map-menu" label={<><span className="map-name">No board yet</span><ChevronDown size={14} /></>}>
              {() => (
                <div className="pop-section">
                  <div className="pop-label">Workspaces<span className="num">0</span></div>
                  <p className="map-none">No workspace yet. Workspaces, one per client, and the boards inside them come in the next version.</p>
                </div>
              )}
            </Popover>
          </div>
          <span />
          <div className="bar-right">
            <Popover align="right" className="display-menu" label={<><Eye size={15} /> Display <ChevronDown size={13} /></>}>
              {() => (
                <div className="pop-section">
                  <div className="pop-label">On the board</div>
                  <p className="map-none">What the cards show, and the Kanban, List, Dashboard and Gantt views, come with the boards.</p>
                </div>
              )}
            </Popover>
            <button className="ghost" onClick={() => flash('Share as a proposal, a read-only link and a PDF with the price, comes in a later version.')}><Link2 size={15} /> Share</button>
          </div>
        </header>

        <main className={`main${side ? ' has-detail' : ''}`}>
          <div className="canvas board">
            {started && (
              <div className="board-empty">
                <Columns3 size={22} aria-hidden="true" />
                <b>No board yet</b>
                <span>The Kanban, its columns and its cards come in the next version.</span>
              </div>
            )}
          </div>
          {side && (
            <aside className="detail on-claude" aria-label="Details">
              <PanelTabs onClose={() => setSide(false)} />
              <Chat turns={turns} text={chatText} onText={setChatText} busy={!!busy} phase={busy?.phase ?? null}
                placeholder="Ask about a build: phases, tasks, hours" intro="Talk through a build with Claude: the phases, the tasks, the hours, what to ask the client. Boards Claude can change come in a later version."
                starters={STARTERS} claude={{ on: claudeOn, state: claude, toggle: setClaudeOn, recheck: recheckClaude }} hostedLink={hosted ? `${REPO_URL}#run-it` : null}
                setupLink={`${REPO_URL}#run-it`} focusAt={chatFocus}
                queue={queue} onQueue={(t) => setQueue((q) => [...q, { id: uid(), text: t }])} onUnqueue={(qid) => setQueue((q) => q.filter((m) => m.id !== qid))} onSendQueued={sendQueued}
                onSend={(t) => { sendChat(t); }} onStop={stop} onRetry={retryTurn} onClear={() => setTurns(() => [])} />
            </aside>
          )}
          {!side && <AskPill busy={busy ? `${busy.phase}…` : null} keyHint={!hosted} onOpen={openChat} onStop={stop} />}
        </main>

        {!started && !side && (
          <div className="start-screen">
            <h1>Plan a build, board by board</h1>
            <p>A workspace for each client, a board for each thing you deliver, cards with checklists, hours and dates. Claude works beside it.</p>
            <div className="start-choices two">
              <button onClick={() => setStarted(true)}>
                <Columns3 size={18} /><b>Open an empty board</b><small>Where the Kanban goes: its columns and cards come next</small>
              </button>
              <button onClick={() => { setStarted(true); openChat(); }}>
                <WandSparkles size={18} /><b>Plan it with Claude</b><small>{hosted ? 'Needs Buildplan running on your computer' : 'Talk through the phases, tasks and hours in the chat'}</small>
              </button>
            </div>
          </div>
        )}
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </AiConnected.Provider>
  );
}
