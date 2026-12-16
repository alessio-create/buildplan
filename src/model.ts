// What Buildplan keeps: workspaces, their boards, and the cards on them (docs/plan.md, "Data shape").
// The local server keeps each workspace in a file (server/store.ts) and checks its shape here before writing it.

export type Id = string;

export interface Workspace {
  id: Id;
  name: string;               // the client, or "Alexissolutions"
  color: string;
  rate: number;               // € per hour, e.g. 55
  payments: number[];         // shares of the total, e.g. [30, 40, 30]
  boards: Board[];
}

export interface Board {
  id: Id;
  name: string;               // "Cliente · App prenotazioni"
  columns: Column[];          // order = position
  labels: Label[];
  cards: Card[];
  views: View[];              // at least one Kanban view
  start?: string;             // YYYY-MM-DD, for the Gantt and due dates
  holidays?: string[];
}

export interface Column { id: Id; name: string; color: string }
export interface Label { id: Id; name: string; color: string; group: 'priority' | 'type' | 'other' }

export interface Card {
  id: Id;
  columnId: Id;
  order: number;              // position inside the column
  title: string;
  description: string;        // markdown
  labelIds: Id[];
  due?: string;               // YYYY-MM-DD
  hours?: number;             // billable; undefined = not billed (client's own task)
  days?: number;              // calendar working days
  dependsOn: Id[];
  who?: string;
  checklists: Checklist[];
  comments: Comment[];
  createdAt: string;
}

export interface Checklist { id: Id; title: string; items: ChecklistItem[] }
export interface ChecklistItem { id: Id; text: string; done: boolean; due?: string; who?: string }
export interface Comment { id: Id; author: string; text: string; at: string }

export interface View {
  id: Id;
  name: string;
  type: 'kanban' | 'list' | 'dashboard' | 'gantt';
  filter: { labelIds?: Id[]; who?: string[]; columnIds?: Id[] };
  widgets?: Widget[];         // dashboard only
}

export interface Widget {
  id: Id;
  kind: 'pie' | 'bar' | 'total' | 'progress';
  by: 'column' | 'label-priority' | 'label-type' | 'who' | 'due-week';
  measure: 'cards' | 'hours' | 'euro';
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
const WORKSPACE_COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#d97706'];

export function newBoard(name: string): Board {
  return {
    id: newId(), name,
    columns: DEFAULT_COLUMNS.map(([n, color]) => ({ id: newId(), name: n, color })),
    labels: DEFAULT_LABELS.map(([n, color, group]) => ({ id: newId(), name: n, color, group })),
    cards: [],
    views: [{ id: newId(), name: 'Kanban', type: 'kanban', filter: {} }],
  };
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

const checklistOk = (c: unknown) => isObj(c) && isId(c.id) && str(c.title)
  && arr(c.items, (i) => isObj(i) && isId(i.id) && str(i.text) && typeof i.done === 'boolean' && opt(i.due, day) && opt(i.who, str));
const cardOk = (c: unknown) => isObj(c) && isId(c.id) && isId(c.columnId) && num(c.order) && str(c.title) && str(c.description)
  && arr(c.labelIds, isId) && opt(c.due, day) && opt(c.hours, num) && opt(c.days, num) && arr(c.dependsOn, isId) && opt(c.who, str)
  && arr(c.checklists, checklistOk) && arr(c.comments, (m) => isObj(m) && isId(m.id) && str(m.author) && str(m.text) && str(m.at)) && str(c.createdAt);
const widgetOk = (w: unknown) => isObj(w) && isId(w.id) && oneOf(w.kind, ['pie', 'bar', 'total', 'progress'])
  && oneOf(w.by, ['column', 'label-priority', 'label-type', 'who', 'due-week']) && oneOf(w.measure, ['cards', 'hours', 'euro']);
const viewOk = (v: unknown) => isObj(v) && named(v) && oneOf(v.type, ['kanban', 'list', 'dashboard', 'gantt']) && isObj(v.filter)
  && opt(v.widgets, (w) => arr(w, widgetOk));
const boardOk = (b: unknown) => isObj(b) && named(b)
  && arr(b.columns, (c) => isObj(c) && named(c) && str(c.color))
  && arr(b.labels, (l) => isObj(l) && named(l) && str(l.color) && oneOf(l.group, ['priority', 'type', 'other']))
  && arr(b.cards, cardOk) && arr(b.views, viewOk) && (b.views as unknown[]).length > 0
  && opt(b.start, day) && opt(b.holidays, (h) => arr(h, day));

/** The workspace, when it has the shape above; throws otherwise. Everything the server writes or reads goes through here. */
export function checkWorkspace(raw: unknown): Workspace {
  if (!(isObj(raw) && named(raw) && str(raw.color) && num(raw.rate) && (raw.rate as number) >= 0 && arr(raw.payments, num) && arr(raw.boards, boardOk))) {
    throw new Error('Not a Buildplan workspace: its shape does not match docs/plan.md.');
  }
  return raw as unknown as Workspace;
}

/** What the menu needs of a workspace: its name and colour, and its boards' names. */
export type WorkspaceInfo = { id: Id; name: string; color: string; boards: { id: Id; name: string }[] };
export const infoOf = (w: Workspace): WorkspaceInfo => ({ id: w.id, name: w.name, color: w.color, boards: w.boards.map((b) => ({ id: b.id, name: b.name })) });

// ---------- What can be done to a board: the Kanban's changes ----------
// One function, applyOp, run by the app first (the board changes at once) and then by the server under the lock (its
// answer wins). The op comes from a request body on the server: every field is checked here, nothing is trusted.

/** A card, a column or a label that is not on the board: the server answers 404. */
export class NotFound extends Error {}

export type Op =
  | { kind: 'addCard'; columnId: Id; title: string; id?: Id }
  /** Title, labels, or a move: to `columnId` (default: where it is), at `index` among that column's other cards (default: the end). */
  | { kind: 'card'; cardId: Id; title?: string; labelIds?: Id[]; columnId?: Id; index?: number }
  | { kind: 'deleteCard'; cardId: Id }
  | { kind: 'addColumn'; name: string; id?: Id }
  /** Rename, or move to `index` among the columns. */
  | { kind: 'column'; columnId: Id; name?: string; index?: number }
  /** Only an empty column: its cards are never deleted with it, nor moved anywhere unasked. */
  | { kind: 'deleteColumn'; columnId: Id };

export const TITLE_MAX = 500;
const COLUMN_COLORS = ['#6b7280', '#3b82f6', '#f59e0b', '#0ea5e9', '#14b8a6', '#22c55e', '#ef4444'];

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
  const priority = new Set(b.labels.filter((l) => l.group === 'priority').map((l) => l.id));
  return [...card.labelIds.filter((l) => !(label?.group === 'priority' && priority.has(l))), labelId];
}

const find = <T extends { id: Id }>(list: T[], id: unknown, what: string): T => {
  const x = list.find((i) => i.id === id);
  if (!x) throw new NotFound(`No ${what} with that id on this board.`);
  return x;
};
const freshId = (b: Board, id: unknown): Id => {
  if (id === undefined) return newId();
  if (typeof id !== 'string' || !ID.test(id)) throw new Error('Not an id.');
  if ([...b.cards, ...b.columns, ...b.labels].some((x) => x.id === id)) throw new Error('That id is taken.');
  return id;
};
const title = (v: unknown) => {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t || t.length > TITLE_MAX) throw new Error(`A card title is 1 to ${TITLE_MAX} characters.`);
  return t;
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
  if (ids.filter((id) => b.labels.find((l) => l.id === id)!.group === 'priority').length > 1) throw new Error('A card has one priority at most.');
  return ids;
};

/** Change the board as `op` says, in place; throws (NotFound, or Error in plain words) and changes nothing when it cannot. */
export function applyOp(b: Board, op: Op): void {
  switch (op.kind) {
    case 'addCard': {
      const col = find(b.columns, op.columnId, 'column');
      const t = title(op.title);
      b.cards.push({
        id: freshId(b, op.id), columnId: col.id, order: cardsIn(b, col.id).length, title: t, description: '',
        labelIds: [], dependsOn: [], checklists: [], comments: [], createdAt: new Date().toISOString(),
      });
      break;
    }
    case 'card': {
      const card = find(b.cards, op.cardId, 'card');
      // Everything is checked before anything changes.
      const t = op.title === undefined ? undefined : title(op.title);
      const labels = op.labelIds === undefined ? undefined : labelsOk(b, op.labelIds);
      const moving = op.columnId !== undefined || op.index !== undefined;
      const to = op.columnId === undefined ? card.columnId : find(b.columns, op.columnId, 'column').id;
      const rest = cardsIn(b, to).filter((c) => c !== card);
      const at = op.index === undefined ? rest.length : place(op.index, rest.length);
      if (t !== undefined) card.title = t;
      if (labels) card.labelIds = labels;
      if (moving) {
        rest.splice(at, 0, card);
        card.columnId = to;
        rest.forEach((c, i) => { c.order = i; });
      }
      break;
    }
    case 'deleteCard': {
      const card = find(b.cards, op.cardId, 'card');
      b.cards = b.cards.filter((c) => c !== card);
      for (const c of b.cards) c.dependsOn = c.dependsOn.filter((d) => d !== card.id);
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
    default:
      throw new Error('Not a change Buildplan knows.');
  }
  renumber(b);
}
