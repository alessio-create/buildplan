// What Buildplan keeps: workspaces, their boards, and the cards on them (docs/plan.md, "Data shape").
// The local server keeps each workspace in a file (server/store.ts) and checks its shape here before writing it.
import { isAgent, signsAsAgent, type AgentId } from './agents.ts';
import type { Contact } from './contact.ts';

export type Id = string;

export interface Workspace {
  id: Id;
  name: string;               // the client, or "Alexissolutions"
  color: string;
  rate: number;               // € per hour, e.g. 55
  payments: number[];         // shares of the total, e.g. [30, 40, 30]
  hoursADay?: number;         // hours of work in a day, for a card with hours and no days (none: HOURS_A_DAY)
  contact?: Contact;          // since phase 18: how its clients reach its owner, on every shared page (src/contact.ts); none: no button
  boards: Board[];
}

export interface Board {
  id: Id;
  name: string;               // "Cliente · App prenotazioni"
  columns: Column[];          // order = position
  labels: Label[];
  cards: Card[];
  views: View[];              // exactly one of each FIXED_VIEWS type, in the order the person dragged them to (fixViews)
  start?: string;             // YYYY-MM-DD: when the work starts, for the Gantt, the plan and the proposal (none: next Monday)
  holidays?: string[];
  description?: string;       // the project in a few lines, for the client: the plan's description (none: the plan writes one from the board)
  /**
   * Cards archived (phase 17): off the board and every view and share, kept here whole with their columnId, so Restore puts
   * them back. Only the Archived list and the MCP tools read it. None or empty: nothing archived (files from before have none).
   */
  archived?: Card[];
  /**
   * Since phase 21: the key of its cards' numbers (KEY, "APP" in APP-12), from its name on the first read (keyFrom), then
   * kept through renames; the person may set it. And the number its next card takes: numbers are never given twice.
   */
  key?: string;
  nextNum?: number;
}

export interface Column { id: Id; name: string; color: string }
/** `group`: priority (one per card at most), type, phase (one per card at most: the Gantt and the plan group the work by it), other. */
export interface Label { id: Id; name: string; color: string; group: 'priority' | 'type' | 'phase' | 'other' }
/** The label groups a card holds one of at most. */
export const ONE_OF: Label['group'][] = ['priority', 'phase'];

export interface Card {
  id: Id;
  columnId: Id;
  order: number;              // position inside the column
  title: string;
  description: string;        // markdown
  idea?: string;              // the reasoning behind the work: why it is done and what it should prove (plain text, the plan's «The idea behind the work»)
  labelIds: Id[];
  due?: string;               // YYYY-MM-DD
  hours?: number;             // billable; undefined = not billed (client's own task)
  days?: number;              // calendar working days; none: from its hours (daysOf)
  dependsOn: Id[];
  who?: string;
  checklists: Checklist[];
  comments: Comment[];
  createdAt: string;
  activity?: Activity[];      // what was changed on it, oldest first, the last ACTIVITY_MAX (files from before 0.0.2 have none)
  attachments?: Attachment[]; // files on it, oldest first; their bytes live beside the workspace file, never in it (server/store.ts)
  cover?: Id;                 // an image attachment of the card, shown on top of it on the board
  archived?: string;          // when it was archived (ISO), only while it is in Board.archived
  num?: number;               // since phase 21: its number on its board (APP-12 is num 12), given once and kept, archived too (fixNumbers)
}

/** `hideDone`: its ticked items are folded away on the card (files from before 0.0.3 have none: shown). */
export interface Checklist { id: Id; title: string; items: ChecklistItem[]; hideDone?: boolean }
export interface ChecklistItem { id: Id; text: string; done: boolean; due?: string; who?: string }
/**
 * `agent`: the agent that wrote it, set only by the MCP server (applyLogged); none for a person or an older comment. An
 * AgentId when this Buildplan wrote it, any short word when a newer one did: read it through agents.ts agentIn. Only that
 * agent may edit or delete it, never the app.
 * Since phase 19 (src/talk.ts): `client`, a comment the client wrote on the shared page, the id of its message (what
 * keeps it from being taken twice), and `share`, the online share it was written on, put here only by the server
 * (server/comments.ts), never edited by anyone; its author is shown through talk.ts authorOf, never bare. `toClient`, a
 * reply sent to the client, only by an explicit Reply to client on one of those (addComment's replyTo): it goes on that
 * comment's `share`, kept here too, and on no other. Any other comment stays inside Buildplan.
 */
export interface Comment { id: Id; author: string; text: string; at: string; edited?: string; agent?: string; client?: string; share?: string; toClient?: true }
/**
 * A file on a card: its name, its type (mime; an image type only when the bytes are one), its size in bytes, when and by
 * whom, and `agent` when an agent attached it (as Comment.agent): only those may an agent remove (server/tools.ts).
 */
export interface Attachment { id: Id; name: string; type: string; size: number; at: string; by: string; agent?: string }
/**
 * One change to a card in a sentence ("moved from In coda to In corso"), by whom, when (ISO), and by which agent when an
 * agent made it (as Comment.agent). Written by the server (applyLogged).
 */
export interface Activity { id: Id; at: string; by: string; text: string; agent?: string }

export interface View {
  id: Id;
  name: string;
  type: 'kanban' | 'dashboard' | 'gantt' | 'document';
  /**
   * Since phase 16 never set nor shown by the app: the filter bar is the board's, kept in the tab (src/dashboard.ts Search).
   * A Dashboard's from before is read once as the tab's filter (App.tsx) and by its online shares made before (server/shares.ts).
   */
  filter: { labelIds?: Id[]; who?: string[]; columnIds?: Id[] };
  lang?: 'en' | 'it';         // a Document's language (none: English)
  prices?: true;              // a Document's price and payments section is on (none: off)
  widgets?: Widget[];         // dashboard only
}

/** What a tile groups its cards by: the one list the type, the file check and the tile menu read. */
export const TILE_BYS = ['column', 'label-priority', 'label-type', 'label-phase', 'who', 'due-week'] as const;
export interface Widget {
  id: Id;
  kind: 'pie' | 'bar' | 'total' | 'progress';
  by: (typeof TILE_BYS)[number];
  measure: 'cards' | 'hours' | 'euro';
  title?: string;             // the tile's own name; none = its auto title (src/dashboard.ts autoTitle)
}

// ---------- Ids, names, a new workspace and a new board ----------

/** An id: it becomes a file name, so lowercase letters and digits only (and never a name Windows keeps for a device). */
export const ID = /^(?!(?:com|lpt)\d$)[a-z0-9]{4,24}$/;
export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);
export const NAME_MAX = 120;
/** A name as typed, trimmed: null when it is empty or too long. */
export const cleanName = (v: unknown): string | null => {
  const t = typeof v === 'string' ? v.trim() : '';
  return t && t.length <= NAME_MAX ? t : null;
};

/** The ticket flow Alessio chose on 16/12/2026 (docs/plan.md). */
export const DEFAULT_COLUMNS: [string, string][] = [
  ['Ricevuto', '#6b7280'], ['In coda', '#94a3b8'], ['In corso', '#3b82f6'], ['Serve feedback', '#f59e0b'],
  ['Staging', '#0ea5e9'], ['Da rilasciare', '#14b8a6'], ['In produzione', '#22c55e'], ['In attesa', '#78716c'],
];
export const DEFAULT_LABELS: [string, string, Label['group']][] = [
  ['Bassa', '#3b82f6', 'priority'], ['Media', '#f59e0b', 'priority'], ['Alta', '#ef4444', 'priority'],
  ['Feature', '#0ea5e9', 'type'], ['Modifica', '#d97706', 'type'], ['Incidente', '#dc2626', 'type'], ['Ricerca', '#6b7280', 'type'],
];
/**
 * The colours a label can take: the default labels' and the columns', on the black, no purple. As a pill (the colour 20%
 * into the card, its text 55% toward white) each reads at 6.4:1 or more on every surface it sits on.
 */
export const LABEL_COLORS: [hex: string, name: string][] = [
  ['#6b7280', 'Grey'], ['#94a3b8', 'Slate'], ['#78716c', 'Stone'], ['#3b82f6', 'Blue'], ['#0ea5e9', 'Sky'], ['#14b8a6', 'Teal'],
  ['#22c55e', 'Green'], ['#f59e0b', 'Amber'], ['#d97706', 'Orange'], ['#ef4444', 'Red'], ['#dc2626', 'Crimson'], ['#e24d8b', 'Pink'],
];
export const LABEL_MAX = 40;
/** The order a card's labels show in everywhere (the board, the card window, the shared pages): phase, priority, type, other. */
export const LABEL_ORDER: Label['group'][] = ['phase', 'priority', 'type', 'other'];
/** The labels of `ids` on board `b`, in LABEL_ORDER, each group in the board's order. */
export const labelsOf = (b: Board, ids: Id[]) => LABEL_ORDER.flatMap((g) => b.labels.filter((l) => l.group === g && ids.includes(l.id)));
const WORKSPACE_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#d97706'];

export function newBoard(name: string): Board {
  return fixBoard({
    id: newId(), name,
    columns: DEFAULT_COLUMNS.map(([n, color]) => ({ id: newId(), name: n, color })),
    labels: DEFAULT_LABELS.map(([n, color, group]) => ({ id: newId(), name: n, color, group })),
    cards: [],
    views: [],
  });
}

// ---------- The four views of every board (phase 16) ----------

/** Every board's views, each with its fixed name, in the order a new board shows them: the Plan last. */
export const FIXED_VIEWS: [View['type'], string][] = [['kanban', 'Kanban'], ['gantt', 'Gantt'], ['dashboard', 'Dashboard'], ['document', 'Plan']];
/**
 * The id of a view fixViews adds: made from the board's, so two reads of the same file give the same id (a read not
 * saved yet and the next one agree, and the view picked in the app stays picked).
 */
export const addedViewId = (b: Pick<Board, 'id'>, type: View['type']) => `${type.slice(0, 4)}${b.id}`.slice(0, 24);
/**
 * Board `b` with exactly one view of each FIXED_VIEWS type, changed in place (every read of a workspace goes through here,
 * server/store.ts). The first view of each type is kept with its id, tiles, language and prices, in the order the person
 * gave them: views are never moved against each other. Each takes its type's name (names are fixed). A second view of a
 * type, or of a type this version does not know, is dropped; a second Dashboard's tiles join the first's (one of two
 * identical tiles, at most TILES_MAX), so none is lost. A missing type is put right after the view of the type before it
 * in FIXED_VIEWS (a missing Kanban: first): [Kanban] becomes Kanban, Gantt, Dashboard, Plan; [Kanban, Plan, Gantt]
 * becomes Kanban, Plan, Gantt, Dashboard. An added Dashboard has the default tiles.
 */
export function fixViews(b: Board): Board {
  const kept: View[] = [];
  for (const v of b.views) {
    const first = kept.find((k) => k.type === v.type);
    if (!first) { if (FIXED_VIEWS.some(([t]) => t === v.type)) kept.push(v); continue; }
    if (v.type !== 'dashboard') continue;
    const tiles = (first.widgets ??= []);
    for (const w of v.widgets ?? []) {
      if (tiles.length < TILES_MAX && !tiles.some((t) => t.id === w.id || (t.kind === w.kind && t.by === w.by && t.measure === w.measure && t.title === w.title))) tiles.push(w);
    }
  }
  FIXED_VIEWS.forEach(([type, name], i) => {
    let v = kept.find((k) => k.type === type);
    if (!v) {
      const taken = (id: Id) => [...b.cards, ...b.columns, ...b.labels, ...kept].some((x) => x.id === id);
      let id = addedViewId(b, type);
      for (let n = 1; taken(id); n++) id = `${type.slice(0, 4)}${n}${b.id}`.slice(0, 24); // the same id on every read
      v = { id, name, type, filter: {}, ...(type === 'dashboard' && { widgets: DEFAULT_TILES.map((w, n) => ({ id: `t${n}${id}`.slice(0, 24), ...w })) }) };
      kept.splice(i ? kept.findIndex((k) => k.type === FIXED_VIEWS[i - 1][0]) + 1 : 0, 0, v);
    }
    v.name = name;
  });
  b.views = kept;
  return b;
}

// ---------- A number per card (phase 21): APP-12 ----------

/** A board's card key: 2 to 4 capital letters and digits, a letter first. */
export const KEY = /^[A-Z][A-Z0-9]{1,3}$/;
/**
 * The key a board gets from its name: the first letters of its first four words ("App prenotazioni": AP), or the
 * first three of its one word ("Buildplan": BUI), accents dropped; "BP" when the name gives no two letters.
 */
export function keyFrom(name: string): string {
  const words = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().match(/[A-Z][A-Z0-9]*/g) ?? [];
  const k = words.length > 1 ? words.slice(0, 4).map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 3);
  return KEY.test(k) ? k : 'BP';
}
/** "APP-12": a card's number with its board's key; '' for a card with none (a board fixNumbers has not read). */
export const cardRef = (b: Pick<Board, 'key' | 'name'>, c: Pick<Card, 'num'>) => (c.num ? `${b.key ?? keyFrom(b.name)}-${c.num}` : '');
/** When a card was made: its createdAt, or its first activity line when that is older. */
const madeAt = (c: Card) => { const a = c.activity?.[0]?.at; return a && a < c.createdAt ? a : c.createdAt; };
/**
 * Board `b` with a key and every card numbered, changed in place (every read goes through here, with fixViews, and is
 * saved so by the next change). The cards with no number (a file from before phase 21) take the next ones in the order they
 * were made (madeAt), cards made at the same time in board order (columns left to right, top to bottom, archived last):
 * the same numbers on every read of the same file. A number given is never changed, and nextNum never goes back.
 */
export function fixNumbers(b: Board): Board {
  b.key ??= keyFrom(b.name);
  const colAt = (c: Card) => { const i = b.columns.findIndex((x) => x.id === c.columnId); return i < 0 ? b.columns.length : i; };
  const placed = [...b.cards].sort((x, y) => colAt(x) - colAt(y) || x.order - y.order).concat(b.archived ?? []);
  let top = Math.max(0, (b.nextNum ?? 1) - 1, ...placed.map((c) => c.num ?? 0));
  const by = (x: Card, y: Card) => (madeAt(x) < madeAt(y) ? -1 : madeAt(x) > madeAt(y) ? 1 : 0);
  // A number held twice (a hand edit, a merged backup): the card made first keeps it, the others take new ones.
  const held = new Set<number>();
  const again = [...placed].sort(by).filter((c) => { if (!c.num) return false; if (held.has(c.num)) return true; held.add(c.num); return false; });
  for (const c of [...placed.filter((x) => !x.num), ...again].sort(by)) c.num = ++top; // sort is stable: ties keep board order
  b.nextNum = top + 1;
  return b;
}
/** The number a new card of `b` takes, counted on: past every number given, even of a card since deleted. */
const takeNum = (b: Board) => {
  const n = Math.max(b.nextNum ?? 1, ...allCards(b).map((c) => (c.num ?? 0) + 1));
  b.nextNum = n + 1;
  return n;
};
/** What every read of a board runs (server/store.ts): its four views and its numbers. */
export const fixBoard = (b: Board) => fixNumbers(fixViews(b));

/** The hours of work in a day when a workspace sets none (files from before 0.1.1 have none). */
export const HOURS_A_DAY = 8;
/** A workspace's hours of work in a day. */
export const hoursADay = (ws?: { hoursADay?: number }) => ws?.hoursADay ?? HOURS_A_DAY;
/**
 * How many working days a card takes, for the schedule (the Gantt, the plan, the proposal): its days when set (they always
 * win, 0 too), else its hours over `perDay` hours a day rounded up to whole days, else none.
 */
export function daysOf(card: { days?: number; hours?: number }, perDay: number): number | undefined {
  if (card.days !== undefined) return card.days > 0 ? card.days : undefined;
  return (card.hours ?? 0) > 0 ? Math.ceil(card.hours! / perDay) : undefined;
}

/** A new workspace: 55 € an hour, paid 30 / 40 / 30. `n`: how many there are already, to pick its colour. */
export function newWorkspace(name: string, n = 0): Workspace {
  return { id: newId(), name, color: WORKSPACE_COLORS[n % WORKSPACE_COLORS.length], rate: 55, payments: [30, 40, 30], boards: [] };
}

// ---------- The shape check, at the server's boundary ----------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => typeof v === 'string';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const opt = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v);
const arr = (v: unknown, ok: (v: unknown) => boolean) => Array.isArray(v) && v.every(ok);
const isId = (v: unknown) => str(v) && ID.test(v as string);
const named = (o: Record<string, unknown>) => isId(o.id) && cleanName(o.name) === o.name;
const day = (v: unknown) => str(v) && /^\d{4}-\d{2}-\d{2}$/.test(v as string);
const oneOf = (v: unknown, list: string[]) => list.includes(v as string);
/** An agent id: any short lowercase word, so a file a newer Buildplan wrote (another agent) still loads; agentIn reads it. */
/** A whole number from 1: a card's number, a board's next one. */
const count = (v: unknown) => Number.isInteger(v) && (v as number) >= 1;
const agentWord = (v: unknown) => str(v) && /^[a-z][a-z0-9-]{0,23}$/.test(v as string);

const checklistOk = (c: unknown) => isObj(c) && isId(c.id) && str(c.title) && opt(c.hideDone, (v) => typeof v === 'boolean')
  && arr(c.items, (i) => isObj(i) && isId(i.id) && str(i.text) && typeof i.done === 'boolean' && opt(i.due, day) && opt(i.who, str));
const cardOk = (c: unknown) => isObj(c) && isId(c.id) && isId(c.columnId) && num(c.order) && str(c.title) && str(c.description) && opt(c.idea, str)
  && arr(c.labelIds, isId) && opt(c.due, day) && opt(c.hours, num) && opt(c.days, num) && arr(c.dependsOn, isId) && opt(c.who, str)
  && arr(c.checklists, checklistOk) && arr(c.comments, (m) => isObj(m) && isId(m.id) && str(m.author) && str(m.text) && str(m.at) && opt(m.edited, str) && opt(m.agent, agentWord) && opt(m.client, str) && opt(m.share, str) && opt(m.toClient, (x) => x === true))
  && str(c.createdAt) && opt(c.activity, (a) => arr(a, (x) => isObj(x) && isId(x.id) && str(x.at) && str(x.by) && str(x.text) && opt(x.agent, agentWord)))
  && opt(c.attachments, (a) => arr(a, (x) => isObj(x) && isId(x.id) && str(x.name) && str(x.type) && num(x.size) && str(x.at) && str(x.by) && opt(x.agent, agentWord)))
  && opt(c.cover, isId) && opt(c.archived, str) && opt(c.num, count);
const widgetOk = (w: unknown) => isObj(w) && isId(w.id) && oneOf(w.kind, ['pie', 'bar', 'total', 'progress'])
  && oneOf(w.by, [...TILE_BYS]) && oneOf(w.measure, ['cards', 'hours', 'euro']) && opt(w.title, str);
// Any kind of view in lowercase letters: one a newer Buildplan made still loads (and is kept on save); the app shows it as a Kanban.
const viewOk = (v: unknown) => isObj(v) && named(v) && str(v.type) && /^[a-z]{1,24}$/.test(v.type as string) && isObj(v.filter) && opt(v.lang, (x) => oneOf(x, ['en', 'it']))
  && opt(v.prices, (x) => x === true) && opt(v.widgets, (w) => arr(w, widgetOk));
const boardOk = (b: unknown) => isObj(b) && named(b)
  && arr(b.columns, (c) => isObj(c) && named(c) && str(c.color))
  && arr(b.labels, (l) => isObj(l) && named(l) && str(l.color) && str(l.group) && /^[a-z]{1,24}$/.test(l.group as string)) // a group a newer Buildplan made loads too
  && arr(b.cards, cardOk) && arr(b.views, viewOk) // none, or two of a type: fixViews makes them the four
  && opt(b.start, day) && opt(b.holidays, (h) => arr(h, day)) && opt(b.description, str) && opt(b.archived, (a) => arr(a, cardOk))
  && opt(b.key, (k) => str(k) && KEY.test(k as string)) && opt(b.nextNum, count);

/** The workspace, when it has the shape above; throws otherwise. Everything the server writes or reads goes through here. */
export function checkWorkspace(raw: unknown): Workspace {
  if (!(isObj(raw) && named(raw) && str(raw.color) && num(raw.rate) && (raw.rate as number) >= 0 && arr(raw.payments, num)
    && opt(raw.hoursADay, (v) => num(v) && (v as number) > 0 && (v as number) <= 24) && arr(raw.boards, boardOk)
    // Its contact: text fields only here (checked whole when saved, src/contact.ts checkContact; again when shared).
    && opt(raw.contact, (c) => isObj(c) && opt(c.name, str) && opt(c.whatsapp, str) && opt(c.email, str)))) {
    throw new Error('Not a Buildplan workspace: its shape does not match docs/plan.md.');
  }
  return raw as unknown as Workspace;
}

/** What the menu needs of a workspace: its name and colour, and its boards' names. */
export type WorkspaceInfo = { id: Id; name: string; color: string; rate: number; payments: number[]; hoursADay: number; contact?: Contact; boards: { id: Id; name: string }[] };
export const infoOf = (w: Workspace): WorkspaceInfo => ({ id: w.id, name: w.name, color: w.color, rate: w.rate, payments: w.payments, hoursADay: hoursADay(w), ...(w.contact && { contact: w.contact }), boards: w.boards.map((b) => ({ id: b.id, name: b.name })) });

// ---------- What can be done to a board: the Kanban's changes, and its views ----------
// One function, applyOp, run by the app first (the board changes at once) and then by the server under the lock (its
// answer wins). The op comes from a request body on the server: every field is checked here, nothing is trusted.

/** A card, a column or a label that is not on the board: the server answers 404. */
export class NotFound extends Error {}

export type Op =
  | { kind: 'addCard'; columnId: Id; title: string; id?: Id }
  /**
   * Title, labels, a move (to `columnId`, default where it is, at `index` among that column's other cards, default the end),
   * and the card's fields. null clears due, hours, days and who; an empty who or idea clears it too.
   */
  | {
    kind: 'card'; cardId: Id; title?: string; labelIds?: Id[]; columnId?: Id; index?: number;
    description?: string; idea?: string; due?: string | null; hours?: number | null; days?: number | null; who?: string | null; dependsOn?: Id[];
    /** An image attachment of the card to show on top of it on the board; null removes the cover. */
    cover?: Id | null;
  }
  /** For good, a card on the board or an archived one: the cards that wait for it no longer do. */
  | { kind: 'deleteCard'; cardId: Id }
  /** Off the board into Board.archived, kept whole; the cards that wait for it keep the link, which counts for nothing while it is archived. */
  | { kind: 'archiveCard'; cardId: Id }
  /** Back from Board.archived to its column (the first when its own is gone), at `index` among its cards, default the end. */
  | { kind: 'restoreCard'; cardId: Id; index?: number }
  /** Several card changes (BATCH_KINDS only) in one go, all or none: the selection bar's, and its Undo. */
  | { kind: 'batch'; ops: Op[] }
  /** A new checklist; with `from`, a copy of that checklist of a card of this board: its title (unless `title` is given) and its items, unticked. */
  | { kind: 'addChecklist'; cardId: Id; title?: string; id?: Id; from?: { cardId: Id; checklistId: Id } }
  /** Rename, fold its ticked items away (`hideDone`) or show them, or move it to `index` among the card's checklists. */
  | { kind: 'checklist'; cardId: Id; checklistId: Id; title?: string; hideDone?: boolean; index?: number }
  | { kind: 'deleteChecklist'; cardId: Id; checklistId: Id }
  | { kind: 'addItem'; cardId: Id; checklistId: Id; text: string; id?: Id }
  /**
   * Text, ticked or not, due, who (null clears them), or a move: to `index` in its checklist, or to another checklist of
   * the same card (`toChecklistId`) at `index` (default its end).
   */
  | {
    kind: 'item'; cardId: Id; checklistId: Id; itemId: Id; text?: string; done?: boolean; due?: string | null; who?: string | null; index?: number;
    toChecklistId?: Id;
  }
  | { kind: 'deleteItem'; cardId: Id; checklistId: Id; itemId: Id }
  /** The item becomes a card (`id`) in the same column, right under its card, with its text, who and due; it leaves the checklist. */
  | { kind: 'itemToCard'; cardId: Id; checklistId: Id; itemId: Id; id?: Id }
  /** `replyTo`: Reply to client (phase 19), the id of the client's comment it answers; it goes on the share that one was written on. */
  | { kind: 'addComment'; cardId: Id; author: string; text: string; id?: Id; replyTo?: Id }
  /** A comment's new text: only its author edits it. */
  | { kind: 'comment'; cardId: Id; commentId: Id; author: string; text: string }
  | { kind: 'deleteComment'; cardId: Id; commentId: Id }
  /** A file the server has just saved under `id` (server/store.ts attachFile); the app sends the bytes, never this as JSON. */
  | { kind: 'addAttachment'; cardId: Id; id: Id; name: string; type: string; size: number; by: string }
  | { kind: 'attachment'; cardId: Id; attachmentId: Id; name: string }
  /** The cover goes with it; the server deletes its file once no card lists it. */
  | { kind: 'deleteAttachment'; cardId: Id; attachmentId: Id }
  | { kind: 'addColumn'; name: string; id?: Id }
  /** Rename, or move to `index` among the columns. */
  | { kind: 'column'; columnId: Id; name?: string; index?: number }
  /** Only an empty column: its cards are never deleted with it, nor moved anywhere unasked. */
  | { kind: 'deleteColumn'; columnId: Id }
  /** Refused since phase 16 (FIXED_SAID): kept so an older app, file or agent that sends it hears why. */
  | { kind: 'addView'; name: string; type: View['type']; id?: Id }
  /**
   * The tiles (the whole list, a Dashboard's only), a Document's language and prices, the place among the tabs (`index`).
   * A `name` other than the view's own is refused (FIXED_SAID), and so is a `filter` (NO_FILTER_SAID). Never a card
   * change: nothing is logged.
   */
  | { kind: 'view'; viewId: Id; name?: string; filter?: unknown; widgets?: Widget[]; lang?: 'en' | 'it'; prices?: boolean; index?: number }
  /** When the work starts (YYYY-MM-DD, a day that exists); null: next Monday, as before it was set. Never logged on a card. */
  | { kind: 'start'; start: string | null }
  /** The board's description for the client (the plan's), up to ABOUT_MAX characters; empty: none, the plan writes one. Never logged on a card. */
  | { kind: 'about'; description: string }
  /** The board's card key (KEY; lower case is made upper): the numbers keep, they read with the new key. Never logged on a card. */
  | { kind: 'key'; key: string }
  /** Refused since phase 16, as addView. */
  | { kind: 'deleteView'; viewId: Id }
  /** A label of the board: a name no other label has (1 to LABEL_MAX characters), a colour of LABEL_COLORS, its group. */
  | { kind: 'addLabel'; name: string; color: string; group: Label['group']; id?: Id }
  /** Rename, recolour, or move to another group (to Priority only when no card would then hold two priorities). */
  | { kind: 'label'; labelId: Id; name?: string; color?: string; group?: Label['group'] }
  /** It leaves every card and every view's filter with it. */
  | { kind: 'deleteLabel'; labelId: Id };

/**
 * Where each change is sent, under /api/workspaces/<ws>/boards/<board>/ (server/bridge.ts and src/boards.ts both read this
 * table). A ":" is an id: the op's field that ID_OF names after the word before it. The rest of the op is the request body.
 */
export const ROUTES: Record<Op['kind'], [method: 'POST' | 'PATCH' | 'DELETE', path: string]> = {
  addCard: ['POST', 'cards'], card: ['PATCH', 'cards/:'], deleteCard: ['DELETE', 'cards/:'],
  archiveCard: ['POST', 'cards/:/archive'], restoreCard: ['POST', 'cards/:/restore'], batch: ['POST', 'batch'],
  addChecklist: ['POST', 'cards/:/checklists'], checklist: ['PATCH', 'cards/:/checklists/:'], deleteChecklist: ['DELETE', 'cards/:/checklists/:'],
  addItem: ['POST', 'cards/:/checklists/:/items'], item: ['PATCH', 'cards/:/checklists/:/items/:'], deleteItem: ['DELETE', 'cards/:/checklists/:/items/:'],
  itemToCard: ['POST', 'cards/:/checklists/:/items/:/card'],
  addComment: ['POST', 'cards/:/comments'], comment: ['PATCH', 'cards/:/comments/:'], deleteComment: ['DELETE', 'cards/:/comments/:'],
  // The POST's body is the file's bytes, not JSON (server/bridge.ts); a GET on an attachment's address answers its file.
  addAttachment: ['POST', 'cards/:/attachments'], attachment: ['PATCH', 'cards/:/attachments/:'], deleteAttachment: ['DELETE', 'cards/:/attachments/:'],
  addColumn: ['POST', 'columns'], column: ['PATCH', 'columns/:'], deleteColumn: ['DELETE', 'columns/:'],
  addView: ['POST', 'views'], view: ['PATCH', 'views/:'], deleteView: ['DELETE', 'views/:'],
  start: ['PATCH', 'start'], about: ['PATCH', 'about'], key: ['PATCH', 'key'],
  addLabel: ['POST', 'labels'], label: ['PATCH', 'labels/:'], deleteLabel: ['DELETE', 'labels/:'],
};
export const ID_OF: Record<string, string> = { cards: 'cardId', columns: 'columnId', checklists: 'checklistId', items: 'itemId', comments: 'commentId', views: 'viewId', attachments: 'attachmentId', labels: 'labelId' };

export const TITLE_MAX = 500;
export const DESC_MAX = 20_000;
/** A board's description for the client: a few lines. */
export const ABOUT_MAX = 1_200;
export const COMMENT_MAX = 5_000;
/** The biggest file a card takes: 10 MB. */
export const FILE_MAX = 10 * 1024 * 1024;
/** The only types shown as images (thumbnail, cover, opened in a tab). Anything else, SVG and HTML included, is only downloaded. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
export const isImage = (a: { type: string }) => IMAGE_TYPES.includes(a.type);
/**
 * A file name as shown and as sent with a download: no folder part, no control characters nor any Windows refuses, no
 * leading dots, at most NAME_MAX characters; '' when nothing is left. It never becomes a path: the file is kept under its id.
 */
export const fileName = (v: unknown) => (typeof v === 'string' ? v : '').split(/[\\/]/).pop()!
  .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim().replace(/^\.+/, '').slice(0, NAME_MAX).trim(); // eslint-disable-line no-control-regex
/** A mime type as a browser or a file sends it, lowercase, without parameters; anything else is application/octet-stream. */
export const mimeOk = (v: unknown) => {
  const t = typeof v === 'string' ? v.split(';')[0].trim().toLowerCase() : '';
  return /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/.test(t) ? t : 'application/octet-stream';
};
const COLUMN_COLORS = ['#6b7280', '#3b82f6', '#f59e0b', '#0ea5e9', '#14b8a6', '#22c55e', '#ef4444'];

/** Every card of the board, the archived ones too: what ids, labels and waits are checked against. */
export const allCards = (b: Board) => (b.archived?.length ? [...b.cards, ...b.archived] : b.cards);
/** The changes a batch takes: the card's own fields, archive and restore. */
export const BATCH_KINDS: Op['kind'][] = ['card', 'archiveCard', 'restoreCard'];
export const BATCH_MAX = 500;
/** A batch's ops, checked: 1 to BATCH_MAX, each of BATCH_KINDS. */
const batchOps = (op: { ops?: unknown }): Op[] => {
  if (!Array.isArray(op.ops) || !op.ops.length || op.ops.length > BATCH_MAX || !op.ops.every((o) => isObj(o) && BATCH_KINDS.includes(o.kind as Op['kind']))) {
    throw new Error(`A batch is 1 to ${BATCH_MAX} changes of cards: ${BATCH_KINDS.join(', ')}.`);
  }
  return op.ops as Op[];
};
/** A board changed as `run` says on a copy, then taken whole: all or nothing (the board object stays the same). */
const allOrNothing = (b: Board, run: (copy: Board) => void) => {
  const copy = structuredClone(b);
  run(copy);
  for (const k of Object.keys(b) as (keyof Board)[]) if (!(k in copy)) delete b[k];
  Object.assign(b, copy);
};
/**
 * What a batch changed on one card, old and new, and nothing else: what its Undo reverses (undoOps). `place`: where it was
 * (its column, its index among that column's cards) when the batch moved it (`to` its new column) or archived it (`to` null).
 */
export type Changed = {
  cardId: Id;
  place?: { columnId: Id; index: number; to: Id | null };
  added?: Id[]; removed?: Id[];
  who?: [was: string | null, now: string | null];
  due?: [was: string | null, now: string | null];
};
/** What a batch (or an archive) changed on cards `ids`, `before` to `after`: the record its Undo is made from, later. */
export function undoOf(before: Board, after: Board, ids: Id[]): Changed[] {
  return [...new Set(ids)].flatMap((id) => {
    const was = before.cards.find((c) => c.id === id), now = allCards(after).find((c) => c.id === id);
    if (!was || !now) return [];
    const ch: Changed = { cardId: id };
    const index = cardsIn(before, was.columnId).indexOf(was), gone = !after.cards.includes(now);
    if (gone || now.columnId !== was.columnId || cardsIn(after, now.columnId).indexOf(now) !== index) ch.place = { columnId: was.columnId, index, to: gone ? null : now.columnId };
    const added = now.labelIds.filter((l) => !was.labelIds.includes(l)), removed = was.labelIds.filter((l) => !now.labelIds.includes(l));
    if (added.length) ch.added = added;
    if (removed.length) ch.removed = removed;
    if ((was.who ?? null) !== (now.who ?? null)) ch.who = [was.who ?? null, now.who ?? null];
    if ((was.due ?? null) !== (now.due ?? null)) ch.due = [was.due ?? null, now.due ?? null];
    return Object.keys(ch).length > 1 ? [ch] : [];
  });
}
/**
 * The Undo of `changes` on the board as it is NOW: each field put back only while it still holds what the batch set (one
 * changed since is left alone), a label deleted since skipped, a card gone skipped, an archived card restored to its old
 * place (one op). In the order of those places, so each lands where it was among the others. [] when nothing is left to undo.
 */
export function undoOps(b: Board, changes: Changed[]): Op[] {
  const group = (id: Id) => b.labels.find((l) => l.id === id)?.group;
  return changes.flatMap((ch) => {
    const p = ch.place, ops: Op[] = [];
    let c = b.cards.find((x) => x.id === ch.cardId);
    const shelved = b.archived?.find((x) => x.id === ch.cardId);
    if (p && p.to === null && shelved) { ops.push({ kind: 'restoreCard', cardId: ch.cardId, index: p.index }); c = shelved; }
    if (!c) return [];
    const f: Extract<Op, { kind: 'card' }> = { kind: 'card', cardId: ch.cardId };
    if (p?.to && c.columnId === p.to && b.columns.some((x) => x.id === p.columnId)) { f.columnId = p.columnId; f.index = p.index; }
    if (ch.added || ch.removed) {
      const ls = c.labelIds.filter((l) => !ch.added?.includes(l));
      for (const l of ch.removed ?? []) {
        const g = group(l);
        if (g && !ls.includes(l) && !(ONE_OF.includes(g) && ls.some((x) => group(x) === g))) ls.push(l);
      }
      if (ls.length !== c.labelIds.length || ls.some((l) => !c.labelIds.includes(l))) f.labelIds = ls;
    }
    if (ch.who && (c.who ?? null) === ch.who[1]) f.who = ch.who[0];
    if (ch.due && (c.due ?? null) === ch.due[1]) f.due = ch.due[0];
    if (Object.keys(f).length > 2) ops.push(f);
    return ops.length ? [{ at: p?.index ?? -1, ops }] : [];
  }).sort((x, y) => x.at - y.at).flatMap((x) => x.ops);
}
/** Ops sent as batches of BATCH_MAX at most, in order (a big Undo); a lone op goes as itself. */
export const inBatches = (ops: Op[]): Op[] => Array.from({ length: Math.ceil(ops.length / BATCH_MAX) }, (_, i) => ops.slice(i * BATCH_MAX, (i + 1) * BATCH_MAX))
  .map((o): Op => (o.length === 1 ? o[0] : { kind: 'batch', ops: o }));

/** A column's cards, top to bottom. */
export const cardsIn = (b: Board, columnId: Id) => b.cards.filter((c) => c.columnId === columnId).sort((x, y) => x.order - y.order);

/** Every column's cards numbered 0..n-1 again, keeping their order. Run after every change. */
export function renumber(b: Board) {
  for (const col of b.columns) cardsIn(b, col.id).forEach((c, i) => { c.order = i; });
}

/** A card's labels after a click on `labelId`: on becomes off, off becomes on, and a priority replaces the other priority. */
export function toggledLabels(b: Board, card: Card, labelId: Id): Id[] {
  if (card.labelIds.includes(labelId)) return card.labelIds.filter((l) => l !== labelId);
  const label = b.labels.find((l) => l.id === labelId);
  // a priority replaces the other priority, a phase the other phase
  const same = new Set(b.labels.filter((l) => label && ONE_OF.includes(label.group) && l.group === label.group).map((l) => l.id));
  return [...card.labelIds.filter((l) => !same.has(l)), labelId];
}

/**
 * The labels of `cards` after a click on `labelId` in a picker for all of them (one card, or the selection): off every card
 * when each one has it, else on each that lacks it, a priority or a phase replacing the one it had. Only the cards that change.
 */
export function pickLabel(b: Board, cards: Card[], labelId: Id): { cardId: Id; labelIds: Id[] }[] {
  const all = cards.every((c) => c.labelIds.includes(labelId));
  return cards.flatMap((c) => (all ? [{ cardId: c.id, labelIds: c.labelIds.filter((l) => l !== labelId) }]
    : c.labelIds.includes(labelId) ? [] : [{ cardId: c.id, labelIds: toggledLabels(b, c, labelId) }]));
}

const find = <T extends { id: Id }>(list: T[], id: unknown, what: string): T => {
  const x = list.find((i) => i.id === id);
  if (!x) throw new NotFound(`No ${what} with that id on this board.`);
  return x;
};
const freshId = (b: Board, id: unknown): Id => {
  if (id === undefined) return newId();
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('Not an id.');
  const all = [...allCards(b), ...b.columns, ...b.labels, ...b.views, ...allCards(b).flatMap((c) => [...c.checklists, ...c.comments, ...(c.attachments ?? []), ...c.checklists.flatMap((l) => l.items)])];
  if (all.some((x) => x.id === id)) throw new Error('That id is taken.');
  return id;
};
/** Text as typed, trimmed: 1 to `max` characters. */
const words = (v: unknown, max: number, what: string) => {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t || t.length > max) throw new Error(`${what} is 1 to ${max} characters.`);
  return t;
};
const title = (v: unknown) => words(v, TITLE_MAX, 'A card title');
/** A day that exists, YYYY-MM-DD: 2026-02-30 and 2026-99-99 are not. */
export const isDay = (v: unknown): v is string => {
  const t = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};
/** A day that exists, YYYY-MM-DD. null clears it, undefined leaves it. */
const dayOk = (v: unknown) => {
  if (v === undefined || v === null) return v;
  if (!isDay(v)) throw new Error('A date is YYYY-MM-DD, a day that exists.');
  return v;
};
/** Hours or days: a number from 0. null clears it. */
const amount = (v: unknown, what: string) => {
  if (v === undefined || v === null) return v;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100_000) throw new Error(`${what} are a number from 0.`);
  return v;
};
/** A person's name: empty or null clears it. */
const whoOk = (v: unknown) => {
  if (v === undefined || v === null) return v;
  if (typeof v !== 'string' || v.trim().length > NAME_MAX) throw new Error(`A name is up to ${NAME_MAX} characters.`);
  return v.trim() || null;
};
/** An optional field: undefined leaves it, null deletes it. */
const setOpt = <T extends object, K extends keyof T>(o: T, k: K, v: T[K] | null | undefined) => {
  if (v === null) delete o[k]; else if (v !== undefined) o[k] = v;
};

/** Does card `from` wait for card `to`, directly or through other cards? A card reaches itself. */
export function waitsFor(b: Board, from: Id, to: Id): boolean {
  const seen = new Set<Id>();
  const next = [from];
  while (next.length) {
    const id = next.pop()!;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(...(allCards(b).find((c) => c.id === id)?.dependsOn ?? []));
  }
  return false;
}
/**
 * The cards `card` waits for: cards of this board, never itself, never one that already waits for it. An archived card it
 * waits for already is kept (the link comes back with a Restore); a new one must be on the board.
 */
const depsOk = (b: Board, card: Card, v: unknown): Id[] => {
  if (!Array.isArray(v)) throw new Error('Dependencies are a list of card ids.');
  const ids = [...new Set(v)].map((id) => (card.dependsOn.includes(id) && b.archived?.some((c) => c.id === id) ? id : find(b.cards, id, 'card').id));
  for (const id of ids) {
    if (id === card.id) throw new Error('A card cannot wait for itself.');
    if (waitsFor(b, id, card.id)) throw new Error(`"${allCards(b).find((c) => c.id === id)!.title.slice(0, 60)}" already waits for this card: that would make a loop.`);
  }
  return ids;
};
const colName = (v: unknown) => {
  const n = cleanName(v);
  if (!n) throw new Error(`A column name is 1 to ${NAME_MAX} characters.`);
  return n;
};
/** A place in a list of `n`: a whole number from 0, past the end means the end. */
const place = (v: unknown, n: number) => {
  if (!Number.isInteger(v) || (v as number) < 0) throw new Error('A position is a whole number from 0.');
  return Math.min(v as number, n);
};
const labelsOk = (b: Board, v: unknown): Id[] => {
  if (!Array.isArray(v)) throw new Error('Labels are a list of label ids.');
  const ids = [...new Set(v)].map((id) => find(b.labels, id, 'label').id);
  for (const g of ONE_OF) if (ids.filter((id) => b.labels.find((l) => l.id === id)!.group === g).length > 1) throw new Error(`A card has one ${g} at most.`);
  return ids;
};

/** A new Dashboard's tiles: cards per column, hours per person, total hours and euro, checklist progress. */
export const DEFAULT_TILES: Omit<Widget, 'id'>[] = [
  { kind: 'pie', by: 'column', measure: 'cards' }, { kind: 'bar', by: 'who', measure: 'hours' },
  { kind: 'total', by: 'column', measure: 'hours' }, { kind: 'total', by: 'column', measure: 'euro' }, { kind: 'progress', by: 'column', measure: 'cards' },
];
export const TILES_MAX = 24;
/** What an older app or agent hears when it adds, renames or deletes a view. */
export const FIXED_SAID = 'A board has four views, Kanban, Gantt, Dashboard and Plan, with those names: a view is not added, renamed or deleted. Drag a tab to change their order.';
/** What an older app or agent hears when it saves a view's filter: the filter bar is the browser tab's, never the file's. */
export const NO_FILTER_SAID = 'A view keeps no filter: the filter bar is the same in the Kanban, the Gantt and the Dashboard, and it is kept in the browser tab, never in the board.';
/** A Dashboard's tiles as sent, each rebuilt from its checked fields: ids unique, at most TILES_MAX; an empty title is none. */
const tilesOk = (v: unknown): Widget[] => {
  if (!Array.isArray(v) || v.length > TILES_MAX) throw new Error(`Tiles are a list of at most ${TILES_MAX}.`);
  const seen = new Set<Id>();
  return v.map((w) => {
    if (!widgetOk({ ...(isObj(w) ? w : {}), title: undefined }) || seen.has((w as Widget).id)) throw new Error('A tile is { id, kind, by, measure, title? } with an id of its own.');
    const { id, kind, by, measure, title: t } = w as Widget;
    seen.add(id);
    if (t !== undefined && typeof t !== 'string') throw new Error('A tile title is text.');
    const n = t?.trim();
    if (n && n.length > NAME_MAX) throw new Error(`A tile title is up to ${NAME_MAX} characters.`);
    return n ? { id, kind, by, measure, title: n } : { id, kind, by, measure };
  });
};

const labelName = (b: Board, v: unknown, self?: Label) => {
  const n = words(v, LABEL_MAX, 'A label name');
  const twin = b.labels.find((l) => l !== self && l.name.toLowerCase() === n.toLowerCase());
  if (twin) throw new Error(`There is a label «${twin.name}» already.`);
  return n;
};
const labelColor = (v: unknown) => {
  if (!LABEL_COLORS.some(([hex]) => hex === v)) throw new Error(`A label's colour is one of ${LABEL_COLORS.map(([, n]) => n).join(', ')}.`);
  return v as string;
};
const labelGroup = (v: unknown) => {
  if (!oneOf(v, ['priority', 'type', 'phase', 'other'])) throw new Error('A label is a priority, a type, a phase or other.');
  return v as Label['group'];
};

const checklistOf = (b: Board, op: { cardId: Id; checklistId: Id }) => find(find(b.cards, op.cardId, 'card').checklists, op.checklistId, 'checklist');
const nameOfFile = (v: unknown) => {
  const n = fileName(v);
  if (!n) throw new Error(`A file name is 1 to ${NAME_MAX} characters.`);
  return n;
};
/** The cover asked for: null, or an image attachment of the card. */
const coverOk = (card: Card, v: unknown) => {
  if (v === undefined || v === null) return v;
  const a = find(card.attachments ?? [], v, 'attachment');
  if (!isImage(a)) throw new Error('Only a PNG, JPEG, GIF or WebP image can be the cover.');
  return a.id;
};

/** Change the board as `op` says, in place; throws (NotFound, or Error in plain words) and changes nothing when it cannot. */
export function applyOp(b: Board, op: Op): void {
  switch (op.kind) {
    case 'addCard': {
      const col = find(b.columns, op.columnId, 'column');
      const t = title(op.title);
      const id = freshId(b, op.id);
      b.cards.push({
        id, columnId: col.id, order: cardsIn(b, col.id).length, title: t, description: '',
        labelIds: [], dependsOn: [], checklists: [], comments: [], createdAt: new Date().toISOString(), num: takeNum(b),
      });
      break;
    }
    case 'card': {
      const card = find(b.cards, op.cardId, 'card');
      // Everything is checked before anything changes.
      const t = op.title === undefined ? undefined : title(op.title);
      const labels = op.labelIds === undefined ? undefined : labelsOk(b, op.labelIds);
      if (op.description !== undefined && (typeof op.description !== 'string' || op.description.length > DESC_MAX)) {
        throw new Error(`A description is up to ${DESC_MAX} characters.`);
      }
      if (op.idea !== undefined && (typeof op.idea !== 'string' || op.idea.length > DESC_MAX)) throw new Error(`An idea is up to ${DESC_MAX} characters.`);
      const due = dayOk(op.due), hours = amount(op.hours, 'Hours'), days = amount(op.days, 'Days'), who = whoOk(op.who);
      const deps = op.dependsOn === undefined ? undefined : depsOk(b, card, op.dependsOn);
      const cover = coverOk(card, op.cover);
      const moving = op.columnId !== undefined || op.index !== undefined;
      const to = op.columnId === undefined ? card.columnId : find(b.columns, op.columnId, 'column').id;
      const rest = cardsIn(b, to).filter((c) => c !== card);
      const at = op.index === undefined ? rest.length : place(op.index, rest.length);
      if (t !== undefined) card.title = t;
      if (labels) card.labelIds = labels;
      if (op.description !== undefined) card.description = op.description;
      setOpt(card, 'idea', op.idea === undefined ? undefined : op.idea.trim() ? op.idea : null);
      setOpt(card, 'due', due);
      setOpt(card, 'hours', hours);
      setOpt(card, 'days', days);
      setOpt(card, 'who', who);
      if (deps) card.dependsOn = deps;
      setOpt(card, 'cover', cover);
      if (moving) {
        rest.splice(at, 0, card);
        card.columnId = to;
        rest.forEach((c, i) => { c.order = i; });
      }
      break;
    }
    case 'deleteCard': {
      const card = find(allCards(b), op.cardId, 'card');
      b.cards = b.cards.filter((c) => c !== card);
      if (b.archived) { b.archived = b.archived.filter((c) => c !== card); if (!b.archived.length) delete b.archived; }
      for (const c of allCards(b)) c.dependsOn = c.dependsOn.filter((d) => d !== card.id);
      break;
    }
    case 'archiveCard': {
      const card = find(b.cards, op.cardId, 'card');
      b.cards = b.cards.filter((c) => c !== card);
      card.archived = new Date().toISOString();
      b.archived = [...(b.archived ?? []), card];
      break;
    }
    case 'restoreCard': {
      const card = find(b.archived ?? [], op.cardId, 'archived card');
      const col = b.columns.find((c) => c.id === card.columnId) ?? b.columns[0];
      if (!col) throw new Error('This board has no column to put it back in: add a column first.');
      const rest = cardsIn(b, col.id);
      const at = op.index === undefined ? rest.length : place(op.index, rest.length);
      b.archived = b.archived!.filter((c) => c !== card);
      if (!b.archived.length) delete b.archived;
      delete card.archived;
      card.columnId = col.id;
      rest.splice(at, 0, card);
      rest.forEach((c, i) => { c.order = i; });
      b.cards.push(card);
      break;
    }
    case 'batch': {
      const ops = batchOps(op);
      allOrNothing(b, (copy) => { for (const o of ops) applyOp(copy, o); });
      break;
    }
    case 'addChecklist': {
      const card = find(b.cards, op.cardId, 'card');
      const from = op.from === undefined ? undefined : checklistOf(b, isObj(op.from) ? op.from : { cardId: '', checklistId: '' });
      const t = words(op.title ?? from?.title, NAME_MAX, 'A checklist title');
      const id = freshId(b, op.id);
      card.checklists.push({ id, title: t, items: (from?.items ?? []).map((i) => ({ id: newId(), text: i.text, done: false })) });
      break;
    }
    case 'checklist': {
      const card = find(b.cards, op.cardId, 'card');
      const list = find(card.checklists, op.checklistId, 'checklist');
      const t = op.title === undefined ? undefined : words(op.title, NAME_MAX, 'A checklist title');
      if (op.hideDone !== undefined && typeof op.hideDone !== 'boolean') throw new Error('Hide checked items is true or false.');
      const at = op.index === undefined ? undefined : place(op.index, card.checklists.length - 1);
      if (t !== undefined) list.title = t;
      if (op.hideDone) list.hideDone = true; else if (op.hideDone === false) delete list.hideDone;
      if (at !== undefined) { card.checklists = card.checklists.filter((l) => l !== list); card.checklists.splice(at, 0, list); }
      break;
    }
    case 'deleteChecklist': {
      const card = find(b.cards, op.cardId, 'card');
      const list = find(card.checklists, op.checklistId, 'checklist');
      card.checklists = card.checklists.filter((l) => l !== list);
      break;
    }
    case 'addItem': {
      const list = checklistOf(b, op);
      list.items.push({ id: freshId(b, op.id), text: words(op.text, TITLE_MAX, 'An item'), done: false });
      break;
    }
    case 'item': {
      const list = checklistOf(b, op);
      const item = find(list.items, op.itemId, 'item');
      const text = op.text === undefined ? undefined : words(op.text, TITLE_MAX, 'An item');
      if (op.done !== undefined && typeof op.done !== 'boolean') throw new Error('Done is true or false.');
      const due = dayOk(op.due), who = whoOk(op.who);
      const to = op.toChecklistId === undefined ? list : checklistOf(b, { cardId: op.cardId, checklistId: op.toChecklistId });
      const rest = to.items.filter((i) => i !== item);
      const at = op.index === undefined ? (to === list ? undefined : rest.length) : place(op.index, rest.length);
      if (text !== undefined) item.text = text;
      if (op.done !== undefined) item.done = op.done;
      setOpt(item, 'due', due);
      setOpt(item, 'who', who);
      if (at !== undefined) {
        list.items = list.items.filter((i) => i !== item);
        rest.splice(at, 0, item);
        to.items = rest;
      }
      break;
    }
    case 'deleteItem': {
      const list = checklistOf(b, op);
      const item = find(list.items, op.itemId, 'item');
      list.items = list.items.filter((i) => i !== item);
      break;
    }
    case 'itemToCard': {
      const card = find(b.cards, op.cardId, 'card');
      const list = find(card.checklists, op.checklistId, 'checklist');
      const item = find(list.items, op.itemId, 'item');
      // order +0.5 puts it right under its card; renumber below makes it whole again. Where it came from is said in its
      // activity (applyLogged), never in its description: the client's proposal shows descriptions.
      const made: Card = {
        id: freshId(b, op.id), columnId: card.columnId, order: card.order + 0.5, title: item.text,
        description: '', labelIds: [], dependsOn: [], checklists: [], comments: [],
        createdAt: new Date().toISOString(), num: takeNum(b),
      };
      if (item.due) made.due = item.due;
      if (item.who) made.who = item.who;
      list.items = list.items.filter((i) => i !== item);
      b.cards.push(made);
      break;
    }
    case 'addComment': {
      const card = find(b.cards, op.cardId, 'card');
      const author = words(op.author, NAME_MAX, 'A name');
      // A reply to the client: only to a comment the client wrote (its share is where the reply goes), never under an agent's name.
      const asked = op.replyTo === undefined ? undefined : card.comments.find((m) => m.id === op.replyTo && m.client && m.share);
      if (op.replyTo !== undefined && !asked) throw new Error('A reply to the client answers a comment the client wrote on a shared page.');
      if (asked && signsAsAgent(author)) throw new Error('Only a person replies to the client: an agent\'s comment stays inside Buildplan.');
      card.comments.push({ id: freshId(b, op.id), author, text: words(op.text, COMMENT_MAX, 'A comment'), at: new Date().toISOString(), ...(asked && { toClient: true as const, share: asked.share }) });
      break;
    }
    case 'comment': {
      const comment = find(find(b.cards, op.cardId, 'card').comments, op.commentId, 'comment');
      const text = words(op.text, COMMENT_MAX, 'A comment');
      if (comment.client) throw new Error('The client wrote this comment: it stays as the client wrote it.');
      if (op.author !== comment.author) throw new Error('Only its author can edit a comment.');
      if (text !== comment.text) { comment.text = text; comment.edited = new Date().toISOString(); }
      break;
    }
    case 'deleteComment': {
      const card = find(b.cards, op.cardId, 'card');
      const comment = find(card.comments, op.commentId, 'comment');
      card.comments = card.comments.filter((m) => m !== comment);
      break;
    }
    case 'addAttachment': {
      const card = find(b.cards, op.cardId, 'card');
      if (op.id === undefined) throw new Error('Not an id.'); // made by the server with the file, never picked by freshId
      if (!Number.isInteger(op.size) || op.size < 0 || op.size > FILE_MAX) throw new Error('A file is up to 10 MB.');
      const a: Attachment = { id: freshId(b, op.id), name: nameOfFile(op.name), type: mimeOk(op.type), size: op.size, at: new Date().toISOString(), by: byOk(op.by) };
      card.attachments = [...(card.attachments ?? []), a];
      break;
    }
    case 'attachment': {
      const a = find(find(b.cards, op.cardId, 'card').attachments ?? [], op.attachmentId, 'attachment');
      a.name = nameOfFile(op.name);
      break;
    }
    case 'deleteAttachment': {
      const card = find(b.cards, op.cardId, 'card');
      const a = find(card.attachments ?? [], op.attachmentId, 'attachment');
      card.attachments = card.attachments!.filter((x) => x !== a);
      if (!card.attachments.length) delete card.attachments;
      if (card.cover === a.id) delete card.cover;
      break;
    }
    case 'addColumn':
      b.columns.push({ id: freshId(b, op.id), name: colName(op.name), color: COLUMN_COLORS[b.columns.length % COLUMN_COLORS.length] });
      break;
    case 'column': {
      const col = find(b.columns, op.columnId, 'column');
      const n = op.name === undefined ? undefined : colName(op.name);
      const at = op.index === undefined ? undefined : place(op.index, b.columns.length - 1);
      if (n !== undefined) col.name = n;
      if (at !== undefined) { b.columns = b.columns.filter((c) => c !== col); b.columns.splice(at, 0, col); }
      break;
    }
    case 'deleteColumn': {
      const col = find(b.columns, op.columnId, 'column');
      const n = cardsIn(b, col.id).length;
      if (n) throw new Error(`${col.name} still holds ${n === 1 ? 'a card' : `${n} cards`}: move ${n === 1 ? 'it' : 'them'} to another column first.`);
      b.columns = b.columns.filter((c) => c !== col);
      for (const v of b.views) if (v.filter.columnIds) v.filter.columnIds = v.filter.columnIds.filter((id) => id !== col.id);
      break;
    }
    case 'addView':
    case 'deleteView':
      throw new Error(FIXED_SAID);
    case 'view': {
      const view = find(b.views, op.viewId, 'view');
      if (op.name !== undefined && op.name !== view.name) throw new Error(FIXED_SAID);
      if (op.filter !== undefined) throw new Error(NO_FILTER_SAID);
      if (op.widgets !== undefined && view.type !== 'dashboard') throw new Error('Only a Dashboard view has tiles.');
      const tiles = op.widgets === undefined ? undefined : tilesOk(op.widgets);
      if (op.lang !== undefined && (view.type !== 'document' || !oneOf(op.lang, ['en', 'it']))) throw new Error('Only a Document has a language: en or it.');
      if (op.prices !== undefined && (view.type !== 'document' || typeof op.prices !== 'boolean')) throw new Error('Only a Document has prices: on or off.');
      if (op.prices === true) view.prices = true; else if (op.prices === false) delete view.prices;
      if (tiles) view.widgets = tiles;
      if (op.lang === 'it') view.lang = 'it'; else if (op.lang === 'en') delete view.lang;
      const at = op.index === undefined ? undefined : place(op.index, b.views.length - 1);
      if (at !== undefined) { b.views = b.views.filter((v) => v !== view); b.views.splice(at, 0, view); }
      break;
    }
    case 'addLabel': {
      const label: Label = { id: freshId(b, op.id), name: labelName(b, op.name), color: labelColor(op.color), group: labelGroup(op.group) };
      b.labels.push(label);
      break;
    }
    case 'label': {
      const label = find(b.labels, op.labelId, 'label');
      const n = op.name === undefined ? undefined : labelName(b, op.name, label);
      const color = op.color === undefined ? undefined : labelColor(op.color);
      const group = op.group === undefined ? undefined : labelGroup(op.group);
      if (group && ONE_OF.includes(group) && label.group !== group) {
        const two = allCards(b).filter((c) => c.labelIds.includes(label.id) && c.labelIds.some((id) => b.labels.find((l) => l.id === id)?.group === group));
        if (two.length) throw new Error(`${two.length === 1 ? `«${short(two[0].title)}» has` : `${two.length} cards have`} a ${group} already: a card has one ${group} at most.`);
      }
      if (n !== undefined) label.name = n;
      if (color !== undefined) label.color = color;
      if (group !== undefined) label.group = group;
      break;
    }
    case 'start':
      b.start = dayOk(op.start) ?? undefined;
      if (!b.start) delete b.start;
      break;
    case 'about': {
      // Measured after trimming: the spaces and blank lines around it are not kept, so they do not count.
      const t = typeof op.description === 'string' ? op.description.trim() : undefined;
      if (t === undefined || t.length > ABOUT_MAX) throw new Error(`A board's description is up to ${ABOUT_MAX} characters.`);
      if (t) b.description = t; else delete b.description;
      break;
    }
    case 'key': {
      const k = typeof op.key === 'string' ? op.key.trim().toUpperCase() : '';
      if (!KEY.test(k)) throw new Error('A card key is 2 to 4 letters or digits, a letter first, like APP.');
      b.key = k;
      break;
    }
    case 'deleteLabel': {
      const label = find(b.labels, op.labelId, 'label');
      b.labels = b.labels.filter((l) => l !== label);
      for (const c of allCards(b)) c.labelIds = c.labelIds.filter((id) => id !== label.id);
      for (const v of b.views) {
        if (!v.filter.labelIds) continue;
        v.filter.labelIds = v.filter.labelIds.filter((id) => id !== label.id);
        if (!v.filter.labelIds.length) delete v.filter.labelIds;
      }
      break;
    }
    default:
      throw new Error('Not a change Buildplan knows.');
  }
  renumber(b);
}

// ---------- A card's activity: each change said in a sentence, kept on the card ----------

export const ACTIVITY_MAX = 200;
export const BY_MAX = 60;
/** Who made a change, as the request says it: 1 to 60 characters; "Alessio" when it says nobody. */
export const byOk = (v: unknown): string => (v === undefined ? 'Alessio' : words(v, BY_MAX, 'A name'));

const short = (t: string) => (t.length > 60 ? `${t.slice(0, 60)}…` : t);
const dayWords = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * What `op` did to its card, in a short English sentence, read against the board as it was before it (`before`); null
 * when there is nothing to say (a comment shows itself, a column is no card's, a deleted card has nowhere to keep it,
 * a field set to what it already was). Run only on an op applyOp accepted.
 */
export function describe(op: Op, before: Board): string | null {
  const card = 'cardId' in op ? before.cards.find((c) => c.id === op.cardId) : undefined;
  const col = (id: Id) => before.columns.find((c) => c.id === id)?.name ?? 'a column';
  const list = (id: Id) => card?.checklists.find((l) => l.id === id);
  const said: string[] = [];
  switch (op.kind) {
    case 'addCard': return `added this card to ${col(op.columnId)}`;
    case 'card': {
      if (!card) return null;
      if (op.title !== undefined && op.title.trim() !== card.title) said.push('renamed the card');
      if (op.columnId !== undefined && op.columnId !== card.columnId) said.push(`moved from ${col(card.columnId)} to ${col(op.columnId)}`);
      else if (op.index !== undefined && Math.min(op.index, cardsIn(before, card.columnId).length - 1) !== cardsIn(before, card.columnId).indexOf(card)) {
        said.push(`moved within ${col(card.columnId)}`);
      }
      if (op.labelIds) {
        const label = (id: Id) => before.labels.find((l) => l.id === id);
        const added = [...new Set(op.labelIds)].filter((id) => !card.labelIds.includes(id)).map(label).filter((l) => !!l);
        const gone = card.labelIds.filter((id) => !op.labelIds!.includes(id)).map(label).filter((l) => !!l);
        const replaced = new Set(added.filter((l) => ONE_OF.includes(l.group)).map((l) => l.group));
        for (const l of added) said.push(ONE_OF.includes(l.group) ? `set ${l.group} ${l.name}` : `added label ${l.name}`);
        for (const l of gone) if (!replaced.has(l.group)) said.push(`removed ${ONE_OF.includes(l.group) ? l.group : 'label'} ${l.name}`);
      }
      if (op.description !== undefined && op.description !== card.description) {
        said.push(!op.description.trim() ? 'cleared the description' : card.description.trim() ? 'changed the description' : 'added a description');
      }
      if (op.idea !== undefined && (op.idea.trim() ? op.idea : undefined) !== card.idea) said.push(!op.idea.trim() ? 'cleared the idea' : card.idea ? 'changed the idea' : 'added an idea');
      if (op.due !== undefined && op.due !== (card.due ?? null)) said.push(op.due === null ? 'removed the due date' : `${card.due ? 'changed' : 'set'} the due date to ${dayWords(op.due)}`);
      if (op.hours !== undefined && op.hours !== (card.hours ?? null)) said.push(op.hours === null ? 'cleared the hours' : `set the hours to ${plural(op.hours, 'hour')}`);
      if (op.days !== undefined && op.days !== (card.days ?? null)) said.push(op.days === null ? 'cleared the days' : `set the days to ${plural(op.days, 'day')}`);
      if (op.who !== undefined) {
        const who = op.who?.trim() || null;
        if (who !== (card.who ?? null)) said.push(who ? `gave it to ${who}` : `took it off ${card.who}`);
      }
      if (op.cover !== undefined && op.cover !== (card.cover ?? null)) {
        said.push(op.cover === null ? 'removed the cover' : `made ${short(card.attachments?.find((a) => a.id === op.cover)?.name ?? 'an image')} the cover`);
      }
      if (op.dependsOn) {
        const title = (id: Id) => short(before.cards.find((c) => c.id === id)?.title ?? 'a card');
        for (const id of new Set(op.dependsOn)) if (!card.dependsOn.includes(id)) said.push(`now waits for ${title(id)}`);
        for (const id of card.dependsOn) if (!op.dependsOn.includes(id)) said.push(`no longer waits for ${title(id)}`);
      }
      break;
    }
    case 'addChecklist': {
      if (!op.from) return `added checklist ${op.title!.trim()}`;
      const src = before.cards.find((c) => c.id === op.from!.cardId);
      return `copied checklist ${op.title?.trim() || src?.checklists.find((l) => l.id === op.from!.checklistId)?.title} from «${short(src?.title ?? 'a card')}»`;
    }
    case 'checklist': {
      const l = list(op.checklistId);
      if (!l || !card) return null;
      const t = op.title?.trim() || l.title;
      if (t !== l.title) said.push(`renamed checklist ${l.title} to ${t}`);
      if (op.hideDone !== undefined && op.hideDone !== !!l.hideDone) said.push(`${op.hideDone ? 'hid' : 'showed'} checked items of ${t}`);
      if (op.index !== undefined && Math.min(op.index, card.checklists.length - 1) !== card.checklists.indexOf(l)) said.push(`moved checklist ${t}`);
      break;
    }
    case 'deleteChecklist': return `deleted checklist ${list(op.checklistId)?.title ?? ''}`.trim();
    case 'addItem': return `added ${short(op.text.trim())} to ${list(op.checklistId)?.title ?? 'a checklist'}`;
    case 'item': {
      const l = list(op.checklistId);
      const item = l?.items.find((i) => i.id === op.itemId);
      if (!l || !item) return null;
      const name = short(item.text);
      if (op.text !== undefined && op.text.trim() !== item.text) said.push(`renamed ${name} to ${short(op.text.trim())}`);
      if (op.done !== undefined && op.done !== item.done) said.push(`${op.done ? 'ticked' : 'unticked'} ${name}`);
      if (op.due !== undefined && op.due !== (item.due ?? null)) said.push(op.due === null ? `removed the due date of ${name}` : `set the due date of ${name} to ${dayWords(op.due)}`);
      if (op.who !== undefined) {
        const who = op.who?.trim() || null;
        if (who !== (item.who ?? null)) said.push(who ? `gave ${name} to ${who}` : `took ${name} off ${item.who}`);
      }
      const to = op.toChecklistId === undefined ? l : list(op.toChecklistId);
      if (to && to !== l) said.push(`moved «${name}» to ${to.title}`);
      else if (op.index !== undefined && Math.min(op.index, l.items.length - 1) !== l.items.indexOf(item)) said.push(`moved ${name} in ${l.title}`);
      break;
    }
    case 'deleteItem': {
      const l = list(op.checklistId);
      return `removed ${short(l?.items.find((i) => i.id === op.itemId)?.text ?? 'an item')} from ${l?.title ?? 'a checklist'}`;
    }
    case 'itemToCard': return `turned «${short(list(op.checklistId)?.items.find((i) => i.id === op.itemId)?.text ?? 'an item')}» into a card`;
    case 'deleteComment': return 'deleted a comment';
    case 'archiveCard': return card ? `archived the card from ${col(card.columnId)}` : null;
    case 'restoreCard': {
      const was = before.archived?.find((c) => c.id === op.cardId);
      return was ? `restored the card to ${before.columns.some((c) => c.id === was.columnId) ? col(was.columnId) : `${before.columns[0]?.name ?? 'a column'}, its column gone`}` : null;
    }
    case 'addAttachment': return `attached ${short(fileName(op.name))}`;
    case 'attachment': {
      const was = card?.attachments?.find((a) => a.id === op.attachmentId)?.name;
      return was === undefined || was === fileName(op.name) ? null : `renamed attachment ${short(was)} to ${short(fileName(op.name))}`;
    }
    case 'label': {
      const l = before.labels.find((x) => x.id === op.labelId);
      if (!l) return null;
      const n = op.name?.trim() || l.name;
      if (n !== l.name) said.push(`renamed label ${l.name} to ${n}`);
      if (op.color !== undefined && op.color !== l.color) said.push(`made label ${n} ${(LABEL_COLORS.find(([hex]) => hex === op.color)?.[1] ?? 'another colour').toLowerCase()}`);
      if (op.group !== undefined && op.group !== l.group) said.push(`moved label ${n} to ${op.group.charAt(0).toUpperCase()}${op.group.slice(1)}`);
      break;
    }
    case 'deleteLabel': return `removed label ${before.labels.find((l) => l.id === op.labelId)?.name ?? ''}: deleted from the board`;
    case 'deleteAttachment': return `removed attachment ${short(card?.attachments?.find((a) => a.id === op.attachmentId)?.name ?? '')}`.trim();
    default: return null;
  }
  return said.length ? said.join(', ') : null;
}

/**
 * applyOp, then one line in the card's activity for what it did (describe), by `by`: what the server runs. A refused op
 * throws and logs nothing. A label renamed, recoloured, moved or deleted is said on every card that held it; a new label
 * is on no card yet, so it is said nowhere. `agent`: the agent that made it (the MCP server's caller), kept on each line
 * and on a comment or attachment it adds; a person's change has none. An agent's comment is edited or deleted only by
 * that agent: never by the app, whose changes have no agent (the MCP tools have no way to edit one today either).
 */
export function applyLogged(b: Board, op: Op, by: string, agent?: AgentId): void {
  if (agent !== undefined && !isAgent(agent)) throw new Error('Not an agent Buildplan knows.');
  if (op.kind === 'batch') { const ops = batchOps(op); allOrNothing(b, (copy) => { for (const o of ops) applyLogged(copy, o, by, agent); }); return; }
  if (op.kind === 'addComment' && op.replyTo !== undefined && agent) throw new Error('Only a person replies to the client: an agent\'s comment stays inside Buildplan.');
  if (op.kind === 'comment' || op.kind === 'deleteComment') {
    const m = b.cards.find((c) => c.id === op.cardId)?.comments.find((x) => x.id === op.commentId);
    if (m?.agent && m.agent !== agent) throw new Error(`${m.author} wrote this comment: an agent's comment stays as the agent wrote it.`);
  }
  const before = structuredClone(b);
  applyOp(b, op);
  const tag = agent ? { agent } : {};
  if (op.kind === 'addComment' && agent) b.cards.find((c) => c.id === op.cardId)!.comments.at(-1)!.agent = agent;
  if (op.kind === 'addAttachment' && agent) b.cards.find((c) => c.id === op.cardId)!.attachments!.at(-1)!.agent = agent;
  const text = describe(op, before);
  const card = op.kind === 'addCard' ? b.cards.at(-1) : 'cardId' in op ? allCards(b).find((c) => c.id === op.cardId) : undefined;
  const log = (c: Card, t: string) => { c.activity = [...(c.activity ?? []), { id: newId(), at: new Date().toISOString(), by, text: t, ...tag }].slice(-ACTIVITY_MAX); };
  if (op.kind === 'itemToCard' && card) { // the new card says where it came from
    const made = b.cards.find((c) => !before.cards.some((x) => x.id === c.id));
    if (made) log(made, `made from a checklist item of «${short(card.title)}»`);
  }
  if (!text) return;
  if (op.kind === 'label' || op.kind === 'deleteLabel') {
    for (const c of b.cards) if (before.cards.find((x) => x.id === c.id)?.labelIds.includes(op.labelId)) log(c, text);
  } else if (card) log(card, text);
}

/**
 * A new board named `name` from board `from`: its columns, labels and views (with their filters and tiles) under new ids.
 * With `cards`, its cards too, under new ids, in their columns and order, with their fields, labels and the cards they
 * wait for; their checklists unticked (a board made from another is new work, as "Copy from…" copies a checklist);
 * no comments, files, cover or activity: one line saying where each came from, by `by`. Its key from its own name, its
 * cards numbered from 1 in the order of their numbers on `from`. `from` is never changed.
 */
export function boardCopy(from: Board, name: string, cards: boolean, by: string): Board {
  const ids = new Map<Id, Id>();
  const re = (id: Id) => { if (!ids.has(id)) ids.set(id, newId()); return ids.get(id)!; };
  const has = (list: { id: Id }[]) => (id: Id) => list.some((x) => x.id === id);
  const at = new Date().toISOString();
  const b: Board = {
    id: newId(), name,
    columns: from.columns.map((c) => ({ ...c, id: re(c.id) })),
    labels: from.labels.map((l) => ({ ...l, id: re(l.id) })),
    cards: [],
    views: from.views.map((v) => ({ ...structuredClone(v), id: newId(), filter: {}, ...(v.widgets && { widgets: v.widgets.map((w) => ({ ...w, id: newId() })) }) })),
    ...(from.start && { start: from.start }),
    ...(from.holidays && { holidays: [...from.holidays] }),
    ...(from.description && { description: from.description }),
    key: keyFrom(name),
  };
  if (cards) {
    b.cards = [...from.cards].sort((x, y) => (x.num ?? Infinity) - (y.num ?? Infinity) || 0).map((c, n) => {
      const card: Card = {
        num: n + 1,
        id: re(c.id), columnId: re(c.columnId), order: c.order, title: c.title, description: c.description,
        labelIds: c.labelIds.filter(has(from.labels)).map(re), dependsOn: c.dependsOn.filter(has(from.cards)).map(re),
        checklists: c.checklists.map((l) => ({
          id: newId(), title: l.title,
          items: l.items.map((i) => ({ id: newId(), text: i.text, done: false, ...(i.due && { due: i.due }), ...(i.who && { who: i.who }) })),
        })),
        comments: [], createdAt: at, activity: [{ id: newId(), at, by, text: `copied from «${short(from.name)}»` }],
      };
      for (const k of ['idea', 'due', 'hours', 'days', 'who'] as const) if (c[k] !== undefined) (card as unknown as Record<string, unknown>)[k] = c[k];
      return card;
    });
    renumber(b);
  }
  return fixNumbers(b);
}

/** Today on this computer, YYYY-MM-DD: what an item's due date is compared with. */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** An item past its due date and not done: the warning colour, on the card and on its face on the board. */
export const isLate = (i: ChecklistItem, day: string) => !i.done && !!i.due && i.due < day;
