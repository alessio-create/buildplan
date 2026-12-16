import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Columns3, Eye, Link2, WandSparkles } from 'lucide-react';
import { Popover } from './Bar.tsx';
import BoardMenu, { ConfirmDelete, type Doomed } from './BoardMenu.tsx';
import { api, pickOpen, readOpen, saveOpen, type Open } from './boards.ts';
import { applyOp, type Board, type Op, type WorkspaceInfo } from './model.ts';
import Kanban from './Kanban.tsx';
import CardPanel from './CardPanel.tsx';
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
/** The open card, kept in the address (#card=<id>) so a reload opens it again. */
const cardInHash = () => /^#card=([a-z0-9]{4,24})$/.exec(location.hash)?.[1] ?? null;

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
  // The start screen until a way in is picked or a board opens; then the board.
  const [started, setStarted] = useState(false);
  // The right panel, on its Chat tab or on the open card's.
  const [cardId, setCardId] = useState<string | null>(cardInHash);
  const [side, setSide] = useState(() => !!cardId);
  const [tab, setTab] = useState<'chat' | 'card'>(() => (cardId ? 'card' : 'chat'));
  const [toast, setToast] = useState('');
  const flash = useCallback((msg: string, ms = 3600) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? '' : t)), ms);
  }, []);

  // The workspaces and their boards, kept on this computer (server/store.ts); the board on screen, remembered in this browser.
  const [list, setList] = useState<WorkspaceInfo[] | null>(null);
  const [listError, setListError] = useState('');
  const [open, setOpenRaw] = useState<Open | null>(null);
  const [board, setBoard] = useState<Board | null>(null);
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const setOpen = (o: Open | null) => { setOpenRaw(o); saveOpen(o); if (o) setStarted(true); };
  /** Read the list again; `want`: the board to show, if it is still there (else the remembered one, else the first). */
  const refresh = async (want: Open | null = open ?? readOpen()) => {
    try {
      const all = await api.list();
      setList(all);
      setListError('');
      setOpen(pickOpen(all, want));
      return all;
    } catch (e) { setListError((e as Error).message); return null; }
  };
  useEffect(() => { refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setBoard(null);
    if (!open) return;
    let live = true;
    api.get(open.ws).then((w) => { if (live) setBoard(w.boards.find((b) => b.id === open.board) ?? null); }, (e) => flash((e as Error).message));
    return () => { live = false; };
  }, [open?.ws, open?.board]); // eslint-disable-line react-hooks/exhaustive-deps
  const openWs = list?.find((w) => w.id === open?.ws);
  const openInfo = openWs?.boards.find((b) => b.id === open?.board);
  /** Run a change on the server, then read the list again; a refusal shows in a toast. */
  const act = async (fn: () => Promise<unknown>, want?: Open | null) => {
    try { await fn(); } catch (e) { flash((e as Error).message); }
    await refresh(want);
  };
  const newWorkspace = (name: string) => act(async () => { await api.createWorkspace(name); });
  const newBoard = (ws: string, name: string) => {
    let made: Open | null = null;
    act(async () => { made = { ws, board: (await api.createBoard(ws, name)).id }; }).then(() => { if (made) setOpen(made); });
  };
  const deleteNow = (what: Doomed) => {
    setDoomed(null);
    if (what.kind === 'card') return change({ kind: 'deleteCard', cardId: what.card });
    if (what.kind === 'column') return change({ kind: 'deleteColumn', columnId: what.column });
    if (what.kind === 'checklist') return change({ kind: 'deleteChecklist', cardId: what.card, checklistId: what.checklist });
    if (what.kind === 'comment') return change({ kind: 'deleteComment', cardId: what.card, commentId: what.comment });
    act(() => (what.kind === 'workspace' ? api.deleteWorkspace(what.ws) : api.deleteBoard(what.ws, what.board)));
  };

  // A change on the open board shows at once; the server's answer, once every change sent is answered, wins.
  // A refusal shows in a toast and the board is read again from the disk.
  const boardNow = useRef<Board | null>(null);
  boardNow.current = board;
  const openNow = useRef(open);
  openNow.current = open;
  const sent = useRef(0);
  const change = (op: Op) => {
    const at = openNow.current;
    const b = boardNow.current;
    if (!at || !b) return;
    const next = structuredClone(b);
    try { applyOp(next, op); } catch (e) { return flash((e as Error).message); }
    boardNow.current = next;
    setBoard(next);
    const here = () => openNow.current?.ws === at.ws && openNow.current?.board === at.board;
    sent.current++;
    api.change(at.ws, at.board, op).then((saved) => {
      if (--sent.current === 0 && here()) setBoard(saved);
    }, (e) => {
      sent.current--;
      flash((e as Error).message);
      if (here()) api.get(at.ws).then((w) => { if (here()) setBoard(w.boards.find((x) => x.id === at.board) ?? null); }, () => {});
    });
  };
  /** "Open an empty board": the first board there is, or a workspace and a board made for it. */
  const openEmpty = async () => {
    const all = list ?? await refresh();
    if (!all) return flash(listError || 'Buildplan on this computer did not answer.');
    const first = pickOpen(all, null);
    if (first) return setOpen(first);
    try {
      const w = await api.createWorkspace('My workspace');
      const b = await api.createBoard(w.id, 'First board');
      await refresh({ ws: w.id, board: b.id });
    } catch (e) { flash((e as Error).message); }
  };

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
  const openChat = () => { setSide(true); setTab('chat'); setChatFocus(Date.now()); };
  const openCard = (id: string) => {
    setCardId(id); setTab('card'); setSide(true);
    // The board stays where it is; only a card the panel now covers is brought into view.
    requestAnimationFrame(() => document.querySelector(`[data-card="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  };
  /** Close the panel, and the card with it: the board keeps its place, the card gets the cursor back. */
  const closePanel = () => {
    const was = cardId;
    if (was) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${was}"]`)?.focus({ preventScroll: true }));
    setSide(false);
    setCardId(null);
    setTab('chat');
  };
  useEffect(() => {
    const h = cardId ? `#card=${cardId}` : '';
    if (location.hash !== h) history.replaceState(null, '', h || location.pathname + location.search);
  }, [cardId]);
  const card = board?.cards.find((c) => c.id === cardId);
  // A card that is gone (deleted, or on another board) closes its tab.
  useEffect(() => {
    if (cardId && ((board && !card) || (list && !open))) { setCardId(null); if (tab === 'card') setSide(false); setTab('chat'); }
  }, [board, list]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // Keys: / opens the chat, Escape closes the panel. Typing in a field, or a dialog's Escape, is never a key for the app.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || doomed) return;
    if (e.key === '/') { e.preventDefault(); openChat(); }
    else if (e.key === 'Escape' && side) closePanel();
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
            <Popover className="map-menu" label={<>
              <span className="map-name" title={openInfo ? `${openWs!.name} / ${openInfo.name}` : undefined}>
                {openInfo ? <><span className="ws-crumb">{openWs!.name}</span>{openInfo.name}</> : 'No board yet'}
              </span><ChevronDown size={14} />
            </>}>
              {(close) => (
                <BoardMenu close={close} list={list} error={listError} open={open} onShown={() => { refresh(); }} onOpen={setOpen}
                  onRenameWorkspace={(ws, name) => act(() => api.renameWorkspace(ws, name))}
                  onRenameBoard={(ws, b, name) => act(() => api.renameBoard(ws, b, name))}
                  onNewWorkspace={newWorkspace} onNewBoard={newBoard} onAskDelete={setDoomed} />
              )}
            </Popover>
          </div>
          <span />
          <div className="bar-right">
            <Popover align="right" className="display-menu" label={<><Eye size={15} /> Display <ChevronDown size={13} /></>}>
              {() => (
                <div className="pop-section">
                  <div className="pop-label">On the board</div>
                  <p className="map-none">The board shows as a Kanban. What the cards show, and the List, Dashboard and Gantt views, come in later versions.</p>
                </div>
              )}
            </Popover>
            <button className="ghost" onClick={() => flash('Share as a proposal, a read-only link and a PDF with the price, comes in a later version.')}><Link2 size={15} /> Share</button>
          </div>
        </header>

        <main className={`main${side ? ' has-detail' : ''}`}>
          <div className="canvas board">
            {started && board && openInfo && (
              <Kanban board={board} title={openInfo.name} open={side && tab === 'card' ? cardId : null} onOp={change} onAskDelete={setDoomed} onOpenCard={openCard} />
            )}
            {started && !open && list && (
              <div className="board-empty">
                <Columns3 size={22} aria-hidden="true" />
                <b>No board yet</b>
                <span>Make a workspace and a board from the menu at the top left.</span>
              </div>
            )}
          </div>
          {side && (
            <aside className={`detail ${tab === 'card' ? 'on-card' : 'on-claude'}`} aria-label="Details">
              <PanelTabs tab={tab} card={!!card} onTab={(t) => { setTab(t); if (t === 'chat') setChatFocus(Date.now()); }} onClose={closePanel} />
              {tab === 'card' && card && board && (
                <CardPanel key={card.id} board={board} card={card} onOp={change} onAskDelete={setDoomed} onOpenCard={openCard} />
              )}
              {tab === 'chat' && <Chat turns={turns} text={chatText} onText={setChatText} busy={!!busy} phase={busy?.phase ?? null}
                placeholder="Ask about a build: phases, tasks, hours" intro="Talk through a build with Claude: the phases, the tasks, the hours, what to ask the client. Boards Claude can change come in a later version."
                starters={STARTERS} claude={{ on: claudeOn, state: claude, toggle: setClaudeOn, recheck: recheckClaude }} hostedLink={hosted ? `${REPO_URL}#run-it` : null}
                setupLink={`${REPO_URL}#run-it`} focusAt={chatFocus}
                queue={queue} onQueue={(t) => setQueue((q) => [...q, { id: uid(), text: t }])} onUnqueue={(qid) => setQueue((q) => q.filter((m) => m.id !== qid))} onSendQueued={sendQueued}
                onSend={(t) => { sendChat(t); }} onStop={stop} onRetry={retryTurn} onClear={() => setTurns(() => [])} />}
            </aside>
          )}
          {!side && <AskPill busy={busy ? `${busy.phase}…` : null} keyHint={!hosted} onOpen={openChat} onStop={stop} />}
        </main>

        {!started && !side && (
          <div className="start-screen">
            <h1>Plan a build, board by board</h1>
            <p>A workspace for each client, a board for each thing you deliver, cards with checklists, hours and dates. Claude works beside it.</p>
            <div className="start-choices two">
              <button onClick={openEmpty}>
                <Columns3 size={18} /><b>Open an empty board</b><small>A workspace and a board with the ticket columns, ready for cards</small>
              </button>
              <button onClick={() => { setStarted(true); openChat(); }}>
                <WandSparkles size={18} /><b>Plan it with Claude</b><small>{hosted ? 'Needs Buildplan running on your computer' : 'Talk through the phases, tasks and hours in the chat'}</small>
              </button>
            </div>
          </div>
        )}
        {doomed && <ConfirmDelete what={doomed} onDelete={() => deleteNow(doomed)} onClose={() => setDoomed(null)} />}
        {toast && <div className="toast" role="status">{toast}</div>}
      </div>
    </AiConnected.Provider>
  );
}
