import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Columns3, Eye, Link2, WandSparkles } from 'lucide-react';
import { Popover } from './Bar.tsx';
import BoardMenu, { ConfirmDelete, type Doomed } from './BoardMenu.tsx';
import { api, pickOpen, readOpen, saveOpen, serial, withPending, type Open, type Pending } from './boards.ts';
import { FILE_MAX, HOURS_A_DAY, applyOp, hoursADay, inBatches, undoOf, undoOps, type Board, type Changed, type Op, type WorkspaceInfo } from './model.ts';
import { liveSearch, searching, type Search } from './dashboard.ts';
import Kanban from './Kanban.tsx';
import Dashboard, { ViewTabs } from './Dashboard.tsx';
import GanttView from './GanttView.tsx';
import { DocumentView } from './Plan.tsx';
import CardWindow from './CardWindow.tsx';
import { ShareDialog } from './Proposal.tsx';
import AgentsPanel from './AgentsPanel.tsx';
import { AskPill, Chat, PanelTabs } from './Chat.tsx';
import { AiConnected } from './claudeMark.tsx';
import { CHAT_KEY, StudioError, capTurns, chat, claudeStatus, readTurns, storedTurns, type ChatTurn } from './studio.ts';

export const REPO_URL = 'https://github.com/alessio-create/buildplan';
const CLAUDE_KEY = 'buildplan:claude';
const STARTERS = [
  'Split a booking app for a dental practice into phases, with hours',
  'Add a card in In coda for the login page, priority Alta',
];
const uid = () => crypto.randomUUID().slice(0, 8);
/** The keys, as the Display menu lists them (README, "Let Claude Code work on your boards"). */
const KEYS: [string, string][] = [
  ['/', 'Open the chat'], ['F', 'Find cards'], ['Enter', 'Open the focused card'], ['Alt + arrows', 'Move the focused card'], ['Shift + F10', 'The card\'s menu'],
  ['L, D, W', 'Labels, due date, who of the focused card'], ['Space', 'Select the focused card (or Shift or Ctrl + click)'],
  ['Delete', 'Archive the focused card'], ['Ctrl + Z', 'Undo an archive, a delete or a change to several cards, while it says Undo'],
  ['Ctrl + Enter', 'Send a comment'], ['Escape', 'Close the card, a menu or the chat; clear the selection'],
];
/** How long a deleted card or checklist can be brought back, in ms: its delete is sent after that. */
const UNDO_MS = 8000;
/** The board changes and uploads sent to the server, one at a time in the order made (a delete before the change after it). */
const inOrder = serial();
/** The open card, kept in the address (#card=<id>) so a reload opens it again. */
const cardInHash = () => /^#card=([a-z0-9]{4,24})$/.exec(location.hash)?.[1] ?? null;
/** The view open on each board, kept in this browser: { <board id>: <view id> }. */
const VIEWS_KEY = 'buildplan:views';
const readViews = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(VIEWS_KEY) ?? '{}') ?? {}; } catch { return {}; } };
/**
 * The filter bar of each board (Filters.tsx), one for its Kanban, Gantt and Dashboard, kept in this tab: a reload keeps it,
 * a new tab or tomorrow opens on every card. Never in the workspace file, never in a share.
 */
const filterKey = (board: string) => `buildplan:filter:${board}`;
const readFilter = (b: Board): Search => {
  try {
    // Before phase 16 the Kanban kept its own, under its view's id: taken over once.
    const kanban = b.views.find((v) => v.type === 'kanban')?.id;
    return JSON.parse(sessionStorage.getItem(filterKey(b.id)) ?? sessionStorage.getItem(`buildplan:find:${kanban}`) ?? '{}') ?? {};
  } catch { return {}; }
};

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
  // The open card, in a window over the board (CardWindow.tsx); `commentAt`: opened from the board's "Comment", the comment box takes the cursor.
  const [cardId, setCardId] = useState<string | null>(cardInHash);
  const [commentAt, setCommentAt] = useState(0);
  // The right panel: the chat.
  const [side, setSide] = useState(false);
  const [toast, setToast] = useState('');
  const flash = useCallback((msg: string, ms = 3600) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? '' : t)), ms);
  }, []);

  // The workspaces and their boards, kept on this computer (server/store.ts); the board on screen, remembered in this browser.
  const [list, setList] = useState<WorkspaceInfo[] | null>(null);
  const [listError, setListError] = useState('');
  const [open, setOpenRaw] = useState<Open | null>(null);
  const [read, setBoard] = useState<Board | null>(null);
  // The board read for what is open: never shown under another board's address while the next one is being read.
  const saved = read && read.id === open?.board ? read : null;
  // A card or checklist deleted with its Undo still showing (src/boards.ts Pending): hidden on screen, whole on the disk.
  const [pending, setPending] = useState<Pending | null>(null);
  const board = useMemo(() => saved && withPending(saved, pending), [saved, pending]);
  const [rate, setRate] = useState(55); // the open workspace's euro an hour, for the Dashboard
  const [perDay, setPerDay] = useState(HOURS_A_DAY); // its hours of work in a day: a card with hours and no days lasts hours / perDay
  const [views, setViews] = useState(readViews);
  const pickView = (id: string) => {
    if (!open) return;
    const next = { ...views, [open.board]: id };
    setViews(next);
    try { localStorage.setItem(VIEWS_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  };
  const [filters, setFilters] = useState<Record<string, Search>>({});
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const [agentsOpen, setAgentsOpen] = useState(false); // the Agents panel, from the board menu (AgentsPanel.tsx)
  const [sharing, setSharing] = useState(false); // the Share dialog: any view, or the proposal (Proposal.tsx)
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
    seen.current = ''; // read anew: the next tick reads it again too, in case it changed meanwhile
    if (!open) return;
    let live = true;
    api.get(open.ws).then((w) => { if (live) { setRate(w.rate); setPerDay(hoursADay(w)); setBoard(w.boards.find((b) => b.id === open.board) ?? null); } }, (e) => flash((e as Error).message));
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
  /** A new board from another of the same workspace, opened. What waits to be sent goes first: the copy is of the board as shown. */
  const duplicateBoard = (ws: string, from: string, name: string, cards: boolean) => {
    commit();
    let made: Open | null = null;
    act(async () => { made = { ws, board: (await inOrder(() => api.copyBoard(ws, from, name, cards))).id }; }).then(() => { if (made) setOpen(made); });
  };
  const deleteNow = (what: Doomed) => {
    setDoomed(null);
    if (what.kind === 'card' || what.kind === 'checklist' || what.kind === 'label') return deleteSoft(what);
    if (what.kind === 'column') return change({ kind: 'deleteColumn', columnId: what.column });
    if (what.kind === 'comment') return change({ kind: 'deleteComment', cardId: what.card, commentId: what.comment });
    if (what.kind === 'attachment') {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.cw-attach')?.focus()); // its row is gone: the cursor goes to Attach
      return change({ kind: 'deleteAttachment', cardId: what.card, attachmentId: what.attachment });
    }
    const p = pendingNow.current; // a delete waiting on that board goes with it: nothing to send
    if (p && p.ws === what.ws && (what.kind === 'workspace' || p.board === what.board)) forget();
    act(() => (what.kind === 'workspace' ? api.deleteWorkspace(what.ws) : api.deleteBoard(what.ws, what.board)));
  };

  // A change on the open board shows at once; the server's answer, once every change sent is answered, wins.
  // A refusal shows in a toast and the board is read again from the disk.
  const boardNow = useRef<Board | null>(null);
  boardNow.current = saved;
  const openNow = useRef(open);
  openNow.current = open;
  const sent = useRef(0);
  /** Every change goes here: the delete waiting for its Undo is sent first, so each change lands on the board as shown. */
  const change = (op: Op) => { commit(); send(op); };
  /** `keepalive`: sent even as the page goes. `gone`: a "not found" answer means it was done elsewhere already, no error. */
  const send = (op: Op, at = openNow.current, keepalive = false, gone = false) => {
    const b = boardNow.current;
    if (!at) return;
    const post = () => inOrder(() => api.change(at.ws, at.board, op, undefined, keepalive));
    const fail = (e: Error & { status?: number }) => { if (!(gone && e.status === 404)) flash(e.message); };
    if (at.ws !== openNow.current?.ws || at.board !== openNow.current.board || !b) { // another board is open now: just send it
      post().catch(fail);
      return;
    }
    const next = structuredClone(b);
    try { applyOp(next, op); } catch (e) { return flash((e as Error).message); }
    boardNow.current = next;
    setBoard(next);
    changes.current++;
    const here = () => openNow.current?.ws === at.ws && openNow.current?.board === at.board;
    sent.current++;
    post().then((saved) => {
      if (--sent.current === 0 && here()) setBoard(saved);
    }, (e) => {
      sent.current--;
      fail(e);
      if (here()) api.get(at.ws).then((w) => { if (here()) setBoard(w.boards.find((x) => x.id === at.board) ?? null); }, () => {});
    });
  };
  // ---------- Undo after a delete: a card or a checklist is hidden for UNDO_MS, then deleted for good ----------
  const pendingNow = useRef<Pending | null>(null);
  const undoTimer = useRef(0);
  const forget = () => { clearTimeout(undoTimer.current); pendingNow.current = null; setPending(null); };
  /** Send the waiting delete: its Undo is over (time up, the next change, another board, the page going or hidden). */
  const commit = (keepalive = false) => {
    const p = pendingNow.current;
    if (!p) return;
    forget();
    const b = boardNow.current;
    if (b?.id === p.board && withPending(b, p) === b) return; // already gone (another tab, Claude): nothing to send
    send(p.op, p, keepalive, true);
  };
  // ---------- Undo after an archive or a change to several cards: sent at once, put back by the changes that undo it ----------
  type Undoable = Open & { said: string; changes: Changed[] };
  const [undoable, setUndoable] = useState<Undoable | null>(null);
  const undoNow = useRef<Undoable | null>(null);
  const undoableTimer = useRef(0);
  const dropUndo = () => { clearTimeout(undoableTimer.current); undoNow.current = null; setUndoable(null); };
  /**
   * Changes to cards as one (the selection bar, an archive): applied and sent in one go (a batch), with "Undo" in the toast
   * for UNDO_MS. It keeps what the batch changed (model.ts undoOf) and reverses only that, on the board as it is when pressed
   * (undoOps): what changed since stays. Sent in one go, or in batches of BATCH_MAX when bigger.
   */
  const changeMany = (ops: Op[], said: string) => {
    commit();
    const at = openNow.current, before = boardNow.current;
    if (!at || !before || !ops.length) return;
    const op: Op = ops.length === 1 ? ops[0] : { kind: 'batch', ops };
    const after = structuredClone(before);
    try { applyOp(after, op); } catch (e) { return flash((e as Error).message); }
    send(op);
    dropUndo();
    const u: Undoable = { ...at, said, changes: undoOf(before, after, ops.map((o) => ('cardId' in o ? o.cardId : ''))) };
    undoNow.current = u;
    setUndoable(u);
    undoableTimer.current = window.setTimeout(dropUndo, UNDO_MS);
  };
  const undoMany = () => {
    const u = undoNow.current;
    if (!u) return;
    dropUndo();
    const b = boardNow.current;
    if (u.ws !== openNow.current?.ws || u.board !== openNow.current.board || !b) return;
    const ops = undoOps(b, u.changes);
    if (!ops.length) flash('Nothing to undo: those cards changed since');
    else inBatches(ops).forEach(change);
  };
  useEffect(() => { if (undoNow.current && (undoNow.current.ws !== open?.ws || undoNow.current.board !== open?.board)) dropUndo(); }, [open?.ws, open?.board]);
  /** Delete a card, a checklist or a label now on screen, with "Undo" in the toast; nothing is asked and nothing is sent yet. */
  const deleteSoft = (what: Extract<Doomed, { kind: 'card' | 'checklist' | 'label' }>) => {
    commit();
    dropUndo(); // one Undo at a time
    const at = openNow.current;
    if (!at) return;
    const p: Pending = {
      ...at, name: what.kind === 'label' ? `label ${what.name}${what.cards ? ` from ${what.cards === 1 ? '1 card' : `${what.cards} cards`}` : ''}` : what.name,
      op: what.kind === 'card' ? { kind: 'deleteCard', cardId: what.card } : what.kind === 'label' ? { kind: 'deleteLabel', labelId: what.label } : { kind: 'deleteChecklist', cardId: what.card, checklistId: what.checklist },
    };
    pendingNow.current = p;
    setPending(p);
    undoTimer.current = window.setTimeout(commit, UNDO_MS);
  };
  const undo = () => {
    const p = pendingNow.current;
    if (!p) return;
    forget();
    if (p.op.kind === 'deleteCard') { const id = p.op.cardId; requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${id}"]`)?.focus()); }
  };
  /** What the board, a card and the menus ask to delete: a card, a checklist or a label goes at once with Undo, the rest is asked first. */
  const askDelete = (what: Doomed) => (what.kind === 'card' || what.kind === 'checklist' || what.kind === 'label' ? deleteSoft(what) : setDoomed(what));
  // Another board opened: its delete is sent. The tab closing, reloading, kept in the back/forward cache or hidden (a phone
  // may freeze or kill a background tab with no pagehide): sent too, on a request that outlives the page, and the toast goes.
  useEffect(() => { if (pendingNow.current && (pendingNow.current.ws !== open?.ws || pendingNow.current.board !== open?.board)) commit(); }, [open?.ws, open?.board]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // ponytail: queued behind a change still on its way, the delete is lost if the page dies first (the card stays, nothing lost).
    const away = (e: Event) => { if (e.type === 'pagehide' || document.visibilityState === 'hidden') commit(true); };
    addEventListener('pagehide', away);
    document.addEventListener('visibilitychange', away);
    return () => { removeEventListener('pagehide', away); document.removeEventListener('visibilitychange', away); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Attach files to a card of the open board, one after the other: the server keeps the bytes and answers the board. */
  const upload = async (cardId: string, files: File[]) => {
    commit();
    const at = openNow.current;
    if (!at) return;
    const here = () => openNow.current?.ws === at.ws && openNow.current?.board === at.board;
    for (const f of files) {
      if (f.size > FILE_MAX) { flash(`${f.name} is ${(f.size / 1024 / 1024).toFixed(1)} MB: a card takes files up to 10 MB.`); continue; }
      sent.current++;
      changes.current++;
      try {
        const saved = await inOrder(() => api.upload(at.ws, at.board, cardId, f));
        if (--sent.current === 0 && here()) setBoard(saved);
      } catch (e) { sent.current--; flash((e as Error).message); }
    }
  };
  // Changes saved by another process (Claude through the MCP server, a script) show within about 2 s: every second the
  // files' fingerprint is read, and when it moved the list and the open board are read again. Never while a change of
  // ours is on its way, nor from a read that a change of ours overtook: the newer state always wins.
  const changes = useRef(0);
  const seen = useRef('');
  useEffect(() => {
    let busy = false;
    const t = setInterval(async () => {
      if (busy || document.hidden || sent.current) return;
      busy = true;
      try {
        const { rev } = await api.rev();
        const at = openNow.current;
        if (rev === seen.current) return;
        if (!at) { // no board open: the list alone can change (an agent made the first workspace or board)
          const all = await api.list();
          if (openNow.current || sent.current) return; // a board opened meanwhile: next tick reads it
          seen.current = rev;
          setList(all);
          return;
        }
        const mine = changes.current;
        const [all, w] = await Promise.all([api.list(), api.get(at.ws)]);
        if (sent.current || mine !== changes.current || openNow.current?.ws !== at.ws || openNow.current?.board !== at.board) return; // overtaken: next tick reads again
        seen.current = rev;
        setList(all);
        setRate(w.rate);
        setPerDay(hoursADay(w));
        const fresh = w.boards.find((b) => b.id === at.board) ?? null;
        if (JSON.stringify(fresh) !== JSON.stringify(boardNow.current)) setBoard(fresh);
      } catch { /* the server is away: the next tick tries again */ } finally { busy = false; }
    }, 1000);
    return () => clearInterval(t);
  }, []);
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
  const openChat = () => { setSide(true); setChatFocus(Date.now()); };
  const openCard = (id: string, comment = false) => { setCardId(id); setCommentAt(comment ? Date.now() : 0); };
  /** Close the card: the board keeps its place, the card on it gets the cursor back. */
  const closeCard = () => {
    const was = cardId;
    if (was) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${was}"]`)?.focus({ preventScroll: true }));
    setCardId(null);
  };
  useEffect(() => {
    const h = cardId ? `#card=${cardId}` : '';
    if (location.hash !== h) history.replaceState(null, '', h || location.pathname + location.search);
  }, [cardId]);
  const card = board?.cards.find((c) => c.id === cardId);
  // The view on screen: the one picked last on this board while it exists, else the board's first Kanban.
  const view = board && (board.views.find((v) => v.id === views[board.id]) ?? board.views.find((v) => v.type === 'kanban') ?? board.views[0]);
  // The board's filter bar, the same in its Kanban, Gantt and Dashboard; a label or column deleted since is dropped from it.
  const filter = board ? liveSearch(board, filters[board.id] ?? readFilter(board)) : {};
  const setFilter = (s: Search) => {
    if (!board) return;
    setFilters((all) => ({ ...all, [board.id]: s }));
    try { if (searching(s)) sessionStorage.setItem(filterKey(board.id), JSON.stringify(s)); else sessionStorage.removeItem(filterKey(board.id)); } catch { /* storage blocked */ }
    try { sessionStorage.removeItem(`buildplan:find:${board.views.find((v) => v.type === 'kanban')?.id}`); } catch { /* storage blocked */ }
  };
  // A card that is gone (deleted, or on another board) closes.
  useEffect(() => {
    if (cardId && ((board && !card) || (list && !open))) setCardId(null);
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
      const on = openNow.current && openWs && openInfo ? { ws: openNow.current.ws, wsName: openWs.name, board: openNow.current.board, boardName: openInfo.name } : null;
      const say = await chat(said, text, on, ctrl.signal, (so: string) => { setBusy({ phase: 'Answering' }); patchTurn(id, { text: so }); });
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

  // Keys: / opens the chat, Escape closes it. Typing in a field, or a key in a dialog (the open card, a delete), is never a key for the app.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    // Ctrl + Z brings back what was just deleted, in the open card too; in a field it stays the field's own undo.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && (pendingNow.current || undoNow.current) && !t.closest('input, textarea, select, [contenteditable="true"]')) {
      e.preventDefault();
      if (pendingNow.current) undo(); else undoMany();
      return;
    }
    if (t.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || doomed || card || sharing) return;
    if (e.key === '/') { e.preventDefault(); openChat(); }
    else if (e.key.toLowerCase() === 'f' && document.querySelector('.kb-search input')) { e.preventDefault(); document.querySelector<HTMLInputElement>('.kb-search input')!.focus(); }
    else if (e.key === 'Escape' && side) setSide(false);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  // The toasts: a message, and Undo after a delete. Inside the open card's window when there is one: a modal dialog
  // leaves everything outside it unclickable.
  const toasts: ReactNode = (pending || undoable || toast) && (
    <div className="toasts">
      {undoable && undoable.board === open?.board && (
        <div className="toast undo" role="status">
          <span className="toast-text">{undoable.said}</span>
          <button type="button" className="toast-undo" aria-keyshortcuts="Control+Z" onClick={undoMany}>Undo</button>
        </div>
      )}
      {pending && pending.board === open?.board && (
        <div className="toast undo" role="status">
          <span className="toast-text">Deleted <b>{pending.name}</b></span>
          <button type="button" className="toast-undo" aria-keyshortcuts="Control+Z" onClick={undo}>Undo</button>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );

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
                  onContactWorkspace={(ws, contact) => act(() => api.contactWorkspace(ws, contact))}
                  onPriceWorkspace={(ws, rate, payments, hours) => act(async () => { await api.priceWorkspace(ws, rate, payments, hours); if (ws === open?.ws) { setRate(rate); setPerDay(hours); } })}
                  onRenameBoard={(ws, b, name) => act(() => api.renameBoard(ws, b, name))}
                  onNewWorkspace={newWorkspace} onNewBoard={newBoard} onAskDelete={askDelete} onDuplicateBoard={duplicateBoard} board={board} onOp={change}
                  onAgents={() => { close(); setAgentsOpen(true); }} />
              )}
            </Popover>
          </div>
          {started && board && view && openInfo ? <ViewTabs board={board} current={view} onPick={pickView} onOp={change} /> : <span />}
          <div className="bar-right">
            <Popover align="right" className="display-menu" label={<><Eye size={15} /> Display <ChevronDown size={13} /></>}>
              {(close) => (<>
                <div className="pop-section">
                  <div className="pop-label">On the board</div>
                  <p className="map-none">Every board has four views: the Kanban, the Gantt, the Dashboard and the Plan for the client. Pick one in the middle of the top bar; drag a tab to change their order. The filter bar is the same in the Kanban, the Gantt and the Dashboard.</p>
                </div>
                <div className="pop-section">
                  <div className="pop-label">Keys</div>
                  <dl className="keys">
                    {KEYS.map(([k, what]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{what}</dd></div>)}
                  </dl>
                </div>
              </>)}
            </Popover>
            <button className="ghost" disabled={!board || !open} title={!board ? 'Open a board first' : 'Send views of this board to the client: a PDF, a page, a link'} onClick={() => setSharing(true)}><Link2 size={15} /> Share</button>
          </div>
        </header>

        <main className={`main${side ? ' has-detail' : ''}`}>
          <div className="canvas board">
            {started && board && openInfo && view?.type === 'dashboard' && <Dashboard board={board} rate={rate} view={view} title={openInfo.name} filter={filter} onFilter={setFilter} onOp={change} />}
            {started && board && openInfo && view?.type === 'gantt' && <GanttView board={board} perDay={perDay} title={openInfo.name} filter={filter} onFilter={setFilter} onOp={change} onOpenCard={openCard} />}
            {started && board && openInfo && view?.type === 'document' && (
              <DocumentView board={board} ws={openWs!} perDay={perDay} view={view} onOp={change} onOpenCard={openCard} />
            )}
            {started && board && openInfo && !['dashboard', 'gantt', 'document'].includes(view?.type ?? '') && (
              <Kanban key={board.id} ws={open!.ws} board={board} title={openInfo.name} open={card ? cardId : null} find={filter} onFind={setFilter} onOp={change} onMany={changeMany} onAskDelete={askDelete} onOpenCard={openCard} />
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
            <aside className="detail on-claude" aria-label="Chat">
              <PanelTabs onClose={() => setSide(false)} />
              <Chat turns={turns} text={chatText} onText={setChatText} busy={!!busy} phase={busy?.phase ?? null}
                placeholder="Ask about a build: phases, tasks, hours" intro="Talk through a build with Claude: the phases, the tasks, the hours. Ask it to add cards, move them, comment or tick a checklist: it works on the board on screen."
                starters={STARTERS} claude={{ on: claudeOn, state: claude, toggle: setClaudeOn, recheck: recheckClaude }} hostedLink={hosted ? `${REPO_URL}#run-it` : null}
                setupLink={`${REPO_URL}#run-it`} focusAt={chatFocus}
                queue={queue} onQueue={(t) => setQueue((q) => [...q, { id: uid(), text: t }])} onUnqueue={(qid) => setQueue((q) => q.filter((m) => m.id !== qid))} onSendQueued={sendQueued}
                onSend={(t) => { sendChat(t); }} onStop={stop} onRetry={retryTurn} onClear={() => setTurns(() => [])} />
            </aside>
          )}
          {!side && <AskPill busy={busy ? `${busy.phase}…` : null} keyHint={!hosted} onOpen={openChat} onStop={stop} />}
        </main>

        {/* Only once the workspaces are read: a board to open replaces it in the same render, so it never flashes before the board. */}
        {!started && list !== null && !side && !cardId && (
          <div className="start-screen">
            <h1>Plan a build, board by board</h1>
            <p>A workspace for each client, a board for each thing you deliver, cards with checklists, hours and dates. Claude works beside it.</p>
            <div className="start-choices">
              <button onClick={openEmpty}>
                <Columns3 size={18} /><b>Open an empty board</b><small>A workspace and a board with the ticket columns, ready for cards</small>
              </button>
              <button onClick={() => { setStarted(true); openChat(); }}>
                <WandSparkles size={18} /><b>Plan it with Claude</b><small>{hosted ? 'Needs Buildplan running on your computer' : 'Talk through the phases, tasks and hours in the chat'}</small>
              </button>
            </div>
          </div>
        )}
        {card && board && (
          <CardWindow key={card.id} ws={open!.ws} board={board} card={card} perDay={perDay} onUpload={(files) => upload(card.id, files)} onFlash={flash} commentAt={commentAt} onOp={change} onAskDelete={askDelete} onArchive={() => changeMany([{ kind: 'archiveCard', cardId: card.id }], `Archived ${card.title}`)}
            onOpenCard={(id) => openCard(id)} onClose={closeCard} toasts={toasts} />
        )}
        {sharing && board && open && (
          <ShareDialog ws={open.ws} board={board} view={view ?? undefined} onOp={change} onClose={() => setSharing(false)} />
        )}
        {agentsOpen && <AgentsPanel onClose={() => setAgentsOpen(false)} />}
        {doomed && <ConfirmDelete what={doomed} onDelete={() => deleteNow(doomed)} onClose={() => setDoomed(null)} />}
        {!(card && board) && toasts}
      </div>
    </AiConnected.Provider>
  );
}
