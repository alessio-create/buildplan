import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Copy, CornerDownLeft, PenLine, RotateCcw, Square, SquareKanban, X } from 'lucide-react';
import { ChatIcon, ClaudeMark } from './claudeMark.tsx';
import type { ChatTurn } from './studio.ts';
import { blocksOf, spansOf, tookText } from './chatText.ts';

/** The tabs at the top of the right panel: Chat, and Card while a card is open. The close button closes the panel. */
export function PanelTabs({ tab, card, onTab, onClose }: { tab: 'chat' | 'card'; card: boolean; onTab: (t: 'chat' | 'card') => void; onClose: () => void }) {
  const t = (id: 'chat' | 'card', label: ReactNode) => (
    <button role="tab" id={`tab-${id}`} aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => onTab(id)}>{label}</button>
  );
  return (
    <div className="d-tabs">
      <div className="tabs" role="tablist" aria-label="Panel">
        {t('chat', <><ChatIcon size={13} /> Chat</>)}
        {card && t('card', <><SquareKanban size={13} /> Card</>)}
      </div>
      <span className="spacer" />
      <button className="ghost icon" onClick={onClose} aria-label={card ? 'Close the card' : 'Close the chat'} aria-keyshortcuts="Escape"><X size={16} /></button>
    </div>
  );
}

/** The "Chat" pill at the bottom right of the board: it opens the chat. While Claude works with the panel closed it says so, with Stop. */
export function AskPill({ busy, keyHint, onOpen, onStop }: { busy: string | null; keyHint: boolean; onOpen: () => void; onStop: () => void }) {
  if (busy) {
    return (
      <div className="studio docked busy" role="status">
        <ChatIcon size={17} className="studio-icon" />
        <button type="button" className="ask-status" onClick={onOpen} title="Open the chat">{busy}</button>
        <button type="button" className="send" onClick={onStop} aria-label="Stop"><Square size={14} /></button>
      </div>
    );
  }
  return (
    <button type="button" className="studio docked folded" onClick={onOpen} aria-keyshortcuts="/">
      <ChatIcon size={17} className="studio-icon" /><span className="ask-label">Chat</span>{keyHint && <kbd>/</kbd>}
    </button>
  );
}

type Props = {
  turns: ChatTurn[];
  /** What is typed and not sent yet. */
  text: string; onText: (t: string) => void;
  /** Claude is at work: what is sent now waits in the queue. */
  busy: boolean;
  /** Claude is answering: what it is doing. */
  phase: string | null;
  placeholder: string; intro: string; starters: string[];
  claude: { on: boolean; state: { connected: boolean; version?: string } | null; toggle: (on: boolean) => void; recheck: () => void };
  /** A hosted copy has no Claude: where its page says how to run the app. */
  hostedLink: string | null;
  /** Where the docs say how to connect Claude Code, for the card shown while it is not found. */
  setupLink: string;
  /** Changes when the message field should take the cursor. */
  focusAt: number;
  /** Messages written while Claude works: each goes, in order, once it is free. They wait after an error or a Stop. */
  queue: { id: string; text: string }[]; onQueue: (text: string) => void; onUnqueue: (id: string) => void; onSendQueued: (id: string) => void;
  onSend: (text: string) => void; onStop: () => void; onRetry: (turn: string) => void; onClear: () => void;
};

/** A Copy button that says Copied for a moment. */
function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1400); return () => clearTimeout(t); }, [done]);
  return (
    <button type="button" className={`ghost small chat-copy${done ? ' done' : ''}`} aria-label={done ? 'Copied' : label}
      onClick={() => { navigator.clipboard?.writeText(text).then(() => setDone(true), () => {}); }}>
      {done ? <Check size={13} /> : <Copy size={13} />}{done ? 'Copied' : label}
    </button>
  );
}

/** Claude's words as they read: paragraphs, short labels, lists, bold. A card's description reads the same way. */
export function Rich({ text }: { text: string }) {
  const line = (l: string, key: number) => <span key={key}>{spansOf(l).map((s, i) => (i % 2 === 0 ? s : <b key={i}>{s}</b>))}</span>;
  return (
    <>
      {blocksOf(text).map((b, i): ReactNode => {
        if (b.kind === 'label') return <p key={i} className="chat-label">{line(b.lines[0], 0)}</p>;
        if (b.kind === 'p') return <p key={i}>{b.lines.map((l, j) => [j > 0 && <br key={`b${j}`} />, line(l, j)])}</p>;
        const List = b.kind === 'ol' ? 'ol' : 'ul';
        return <List key={i}>{b.lines.map((l, j) => <li key={j}>{line(l, j)}</li>)}</List>;
      })}
    </>
  );
}

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Seconds since a moment, ticking while it is shown. */
function Elapsed({ from }: { from: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return <span className="chat-elapsed">{tookText(Math.max(0, now - from))}</span>;
}

/** The chat with Claude, in the right panel: the thread (your messages in a tonal box, Claude's as formatted text under its mark), then the message field. */
export function Chat(p: Props) {
  const thread = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // Asked inside the app, never with the browser's own box.
  const [confirm, setConfirm] = useState<{ text: string; yes: string; run: () => void } | null>(null);
  const { busy } = p;
  const { on, state } = p.claude;
  const tone = on && state?.connected ? ' on' : on && state ? ' off' : '';
  // Claude Code was not found: the chat shows how to connect it instead of prompts that can only fail.
  const missing = on && !!state && !state.connected && !p.hostedLink;

  useEffect(() => { const el = thread.current; if (el) el.scrollTop = el.scrollHeight; }, [p.turns, p.queue.length]);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, [p.focusAt]);

  // Sent while Claude works, a message waits its turn instead of being refused.
  const send = () => { const t = p.text.trim(); if (!t || !on || missing) return; if (busy) p.onQueue(t); else p.onSend(t); p.onText(''); };
  const last = p.turns[p.turns.length - 1];
  const stalled = !busy && p.queue.length > 0 && last?.role === 'claude' && (last.state === 'error' || last.state === 'stopped');

  return (
    <div className="chat">
      <div className="chat-thread" ref={thread} role="log" aria-label="Chat with Claude">
        {p.hostedLink ? (
          <div className="chat-empty">
            <p>Claude works when Buildplan runs on your computer.</p>
            <a className="ghost small" href={p.hostedLink} target="_blank" rel="noreferrer">How to run it</a>
          </div>
        ) : !p.turns.length && !missing && (
          <div className="chat-empty">
            <p>{p.intro}</p>
            {p.starters.map((s) => <button key={s} className="chat-starter" disabled={!on} onClick={() => { p.onText(s); field.current?.focus(); }}>{s}</button>)}
          </div>
        )}
        {p.turns.map((t) => (t.role === 'you' ? (
          <div key={t.id} className="chat-you" title={clock(t.at)}>{t.text}</div>
        ) : (
          <div key={t.id} className="chat-claude">
            <ChatIcon size={14} className={`chat-mark${t.state === 'working' ? ' pulse' : ''}`} />
            <div className="chat-body">
              {t.text && (t.state === 'error'
                ? <p className="chat-text err">{t.text}</p>
                : <div className={`chat-text chat-rich${t.state === 'working' ? ' live' : ''}`}><Rich text={t.text} /></div>)}
              {t.state === 'working' && (
                <div className="chat-progress" role="status">
                  <span className="chat-phase">{p.phase ?? 'Working'}<span className="chat-dots" aria-hidden="true" /></span>
                  <Elapsed from={t.at} />
                  <button className="ghost small" onClick={p.onStop}><Square size={12} /> Stop</button>
                </div>
              )}
              {t.state === 'stopped' && <span className="chat-note">Stopped.</span>}
              {t.state === 'error' && <button className="ghost small chat-retry" disabled={busy} onClick={() => p.onRetry(t.id)}><RotateCcw size={13} /> Try again</button>}
              {t.state === 'done' && t.text && (
                <div className="chat-meta">
                  <span>{clock(t.at)}{t.took ? ` · worked ${tookText(t.took)}` : ''}</span>
                  <CopyButton text={t.text} />
                </div>
              )}
            </div>
          </div>
        )))}
        {missing && (
          <div className="chat-connect" role="note" aria-label="Connect Claude Code">
            <b>Connect Claude Code</b>
            <p>The chat runs on Claude Code on this computer, with your Claude subscription. It was not found.</p>
            <ol>
              <li>Install <a href="https://code.claude.com/docs/en/overview" target="_blank" rel="noreferrer">Claude Code</a>.</li>
              <li>Sign in once, in a terminal: <code>claude</code> <CopyButton text="claude" /></li>
              <li>Check again here.</li>
            </ol>
            <div className="chat-connect-row">
              <button type="button" className="primary small" onClick={p.claude.recheck}><RotateCcw size={13} /> Check again</button>
              <a className="ghost small" href={p.setupLink} target="_blank" rel="noreferrer">Run it</a>
            </div>
          </div>
        )}
      </div>

      {!p.hostedLink && (
        <form className="chat-foot" onSubmit={(e) => { e.preventDefault(); send(); }}>
          {confirm && (
            <div className="chat-confirm" role="alertdialog" aria-label={confirm.text}>
              <span>{confirm.text}</span>
              <button type="button" className="primary small" autoFocus onClick={() => { setConfirm(null); confirm.run(); }}>{confirm.yes}</button>
              <button type="button" className="ghost small" onClick={() => setConfirm(null)}>Cancel</button>
            </div>
          )}
          {p.queue.length > 0 && (
            <div className="chat-queue" aria-label="Waiting to be sent">
              <span className="chat-queue-head">{stalled ? 'Waiting: the last answer did not finish' : 'Next, once Claude is done'}</span>
              {p.queue.map((q) => (
                <div key={q.id} className="chat-queued">
                  <CornerDownLeft size={13} aria-hidden="true" />
                  <span>{q.text}</span>
                  {stalled && <button type="button" className="ghost small" onClick={() => p.onSendQueued(q.id)}>Send</button>}
                  <button type="button" className="ghost icon small" aria-label="Edit it" title="Edit it" onClick={() => { p.onUnqueue(q.id); p.onText(q.text); field.current?.focus(); }}><PenLine size={13} /></button>
                  <button type="button" className="ghost icon small" aria-label="Remove it" title="Remove it" onClick={() => p.onUnqueue(q.id)}><X size={13} /></button>
                </div>
              ))}
            </div>
          )}
          <textarea ref={field} rows={1} value={p.text} disabled={!on || missing} aria-label="Message to Claude"
            placeholder={!on ? 'Claude is off: turn it on to chat' : missing ? 'Connect Claude Code to chat' : busy ? 'Write the next one: it goes when Claude is done' : p.placeholder}
            onChange={(e) => p.onText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
          <div className="chat-row">
            <label className={`claude-toggle${tone}`}
              title={state?.connected ? `Connected to Claude through Claude Code ${state.version ?? ''} on this computer, using your subscription` : 'Claude Code was not found on this computer'}>
              <span className="dot" aria-hidden="true" />
              {on && state?.connected && <ClaudeMark size={13} />}
              <span>{!on ? 'Claude off' : !state ? 'Checking…' : state.connected ? 'Claude' : 'Not connected'}</span>
              <input type="checkbox" className="switch" checked={on} onChange={(e) => p.claude.toggle(e.target.checked)} aria-label="Use Claude" />
            </label>
            {p.turns.length > 0 && <button type="button" className="ghost small" disabled={busy} onClick={() => setConfirm({ text: 'Clear this chat?', yes: 'Clear', run: p.onClear })}>Clear chat</button>}
            <span className="spacer" />
            {busy && p.text.trim()
              ? <button type="submit" className="send" aria-label="Send when Claude is done" title="Send when Claude is done"><CornerDownLeft size={15} /></button>
              : busy
                ? <button type="button" className="send" onClick={p.onStop} aria-label="Stop"><Square size={14} /></button>
                : <button type="submit" className="send" disabled={!p.text.trim() || !on || missing} aria-label="Send"><ArrowRight size={16} /></button>}
          </div>
        </form>
      )}
    </div>
  );
}
