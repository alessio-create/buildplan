// What a Dashboard tile shows, worked out from the board: one pure function (tileData), so the numbers are tested
// (dashboard.test.ts) and the tiles (Dashboard.tsx) only draw them.
import type { Board, Card, Widget } from './model.ts';

export interface Slice { key: string; name: string; color: string; value: number }
/**
 * A tile's numbers. `slices`: the parts for a pie or bars, empty ones left out, in the group's order (columns and labels
 * as on the board, people largest first, due weeks in time order). `total`: the measure summed over the cards (a card
 * with two type labels counts once here, in both of their slices). `cards`: how many cards pass the filter. `done` of
 * `items`: checklist items ticked, across those cards. `itemCards` and `hourCards`: how many of those cards hold the
 * items, and have hours: what "on 1 card" under a progress or a total counts.
 */
export interface TileData { slices: Slice[]; total: number; cards: number; done: number; items: number; itemCards: number; hourCards: number }

/** Colours for people and due weeks: the dataviz default dark categorical slots, violet and red left out (validated on #131313). */
export const PEOPLE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'];
export const NONE = '#5e5e5e'; // no priority, no type, unassigned, no due date, a seventh person on
const WEEKS: [string, string, string][] = [
  ['overdue', 'Overdue', '#eb6263'], ['this', 'This week', '#338ced'], ['next', 'Next week', '#00a888'], ['later', 'Later', '#d28e05'], ['none', 'No due date', NONE],
];

/** The cards filter `f` lets through on `today` (matches). */
export const filtered = (b: Board, f: Search, today: string): Card[] => b.cards.filter((c) => matches(c, f, today, b.key));

/** Everyone on the board with a card, by name: a person's colour follows their place here, so a filter never repaints them. */
export const people = (b: Board) => [...new Set(b.cards.map((c) => c.who).filter((w): w is string => !!w))].sort((x, y) => x.localeCompare(y));

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A due date's bucket against `today` (YYYY-MM-DD; weeks start on Monday): overdue, this week, next week, later, none. */
export function weekOf(due: string | undefined, today: string): string {
  if (!due) return 'none';
  if (due < today) return 'overdue';
  const t = new Date(`${today}T12:00:00`);
  const sunday = new Date(t);
  sunday.setDate(t.getDate() + ((7 - t.getDay()) % 7));
  const nextSunday = new Date(sunday);
  nextSunday.setDate(sunday.getDate() + 7);
  return due <= iso(sunday) ? 'this' : due <= iso(nextSunday) ? 'next' : 'later';
}

/**
 * A tile's numbers for `board` seen through `filter`: cards, hours (a card without hours counts 0) or euro (hours ×
 * the workspace's `rate`), grouped by `widget.by`. `today` (YYYY-MM-DD) places the due weeks.
 */
export function tileData(board: Board, rate: number, widget: Pick<Widget, 'by' | 'measure'>, filter: Search = {}, today = iso(new Date())): TileData {
  const cards = filtered(board, filter, today);
  const worth = (c: Card) => (widget.measure === 'cards' ? 1 : (c.hours ?? 0) * (widget.measure === 'euro' ? rate : 1));
  const items = cards.flatMap((c) => c.checklists.flatMap((l) => l.items));
  // The groups in their order, then each card's groups.
  let groups: { key: string; name: string; color: string }[];
  let of: (c: Card) => string[];
  if (widget.by === 'column') {
    groups = board.columns.map((c) => ({ key: c.id, name: c.name, color: c.color }));
    of = (c) => [c.columnId];
  } else if (widget.by in LABEL_BYS) {
    const [group, none] = LABEL_BYS[widget.by as keyof typeof LABEL_BYS];
    const labels = board.labels.filter((l) => l.group === group);
    groups = [...labels.map((l) => ({ key: l.id, name: l.name, color: l.color })), { key: 'none', name: none, color: NONE }];
    of = (c) => { const on = labels.filter((l) => c.labelIds.includes(l.id)).map((l) => l.id); return on.length ? on : ['none']; };
  } else if (widget.by === 'who') {
    // ponytail: a seventh person on shares the grey of "Unassigned"; the legend names each, fold into "Other" if teams grow.
    groups = [...people(board).map((p, i) => ({ key: `p:${p}`, name: p, color: PEOPLE[i] ?? NONE })), { key: 'none', name: 'Unassigned', color: NONE }];
    of = (c) => [c.who ? `p:${c.who}` : 'none'];
  } else {
    groups = WEEKS.map(([key, name, color]) => ({ key, name, color }));
    of = (c) => [weekOf(c.due, today)];
  }
  const sum = new Map<string, number>();
  for (const c of cards) for (const k of of(c)) sum.set(k, (sum.get(k) ?? 0) + worth(c));
  let slices = groups.map((g) => ({ ...g, value: round(sum.get(g.key) ?? 0) })).filter((s) => s.value > 0);
  if (widget.by === 'who') slices = slices.sort((x, y) => (x.key === 'none' ? 1 : y.key === 'none' ? -1 : y.value - x.value));
  return {
    slices, total: round(cards.reduce((n, c) => n + worth(c), 0)), cards: cards.length,
    done: items.filter((i) => i.done).length, items: items.length,
    itemCards: cards.filter((c) => c.checklists.some((l) => l.items.length)).length, hourCards: cards.filter((c) => c.hours).length,
  };
}
/** Cents stay cents: 0.1 + 0.2 hours is 0.3. */
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Each value's share of their sum in whole percents that add up to 100: rounded down, then the points left over go to
 * the largest remainders (three equal parts are 34, 33, 33; never 33 three times, nor 103 from rounding each).
 */
export function shares(values: number[]): number[] {
  const sum = values.reduce((a, b) => a + b, 0);
  if (!sum) return values.map(() => 0);
  const exact = values.map((v) => (v / sum) * 100);
  const out = exact.map(Math.floor);
  const left = 100 - out.reduce((a, b) => a + b, 0);
  exact.map((e, i) => [e - out[i], i]).sort((x, y) => y[0] - x[0]).slice(0, left).forEach(([, i]) => { out[i]++; });
  return out;
}

// ---------- The filter bar: one per board, the same in the Kanban, the Gantt and the Dashboard (Filters.tsx) ----------
// Kept in this tab (App.tsx), never in the workspace file nor in a share.

export type Due = 'late' | 'week' | 'none';
/** What the views show: the words typed, and any of the labels, people ('' = unassigned), due dates and columns picked. */
export interface Search { text?: string; labelIds?: string[]; who?: string[]; due?: Due[]; columnIds?: string[] }
export const DUES: [Due, string][] = [['late', 'Late'], ['week', 'This week'], ['none', 'No date']];
/** Lowercase, accents off: "citta" finds «Città». */
/** Words compared with case and accents ignored: the find bar's and the dropdowns' search. */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/**
 * Does card `c` pass search `s` on `today` (YYYY-MM-DD)? Every word typed is in its title or description; each list
 * set (labels, people, due, columns) holds the card's, any of the list. Late: due before today; this week: due today to
 * Sunday.
 */
export function matches(c: Card, s: Search, today: string, key?: string): boolean {
  const all = fold(s.text ?? '').split(/\s+/).filter(Boolean);
  // A word shaped like a card number ("ap-2", phase 21) matches that one card exactly, with the board's key when the
  // caller gives it; every other word is looked for in the title and description only, never in the key or the number.
  const ref = key && c.num ? fold(`${key}-${c.num}`) : '';
  const isRef = (w: string) => /^[a-z][a-z0-9]{1,3}-\d+$/.test(w);
  if (all.some((w) => isRef(w) && w !== ref)) return false;
  const words = all.filter((w) => !isRef(w));
  const text = words.length ? fold(`${c.title}\n${c.description}`) : '';
  const week = weekOf(c.due, today);
  const due = week === 'overdue' ? 'late' : week === 'this' ? 'week' : week === 'none' ? 'none' : null;
  return words.every((w) => text.includes(w))
    && (!s.labelIds?.length || c.labelIds.some((l) => s.labelIds!.includes(l)))
    && (!s.who?.length || s.who.includes(c.who ?? ''))
    && (!s.due?.length || (!!due && s.due.includes(due)))
    && (!s.columnIds?.length || s.columnIds.includes(c.columnId));
}
/** Is anything set? */
export const searching = (s: Search) => !!(s.text?.trim() || s.labelIds?.length || s.who?.length || s.due?.length || s.columnIds?.length);
/** Filter `s` without the labels and columns board `b` no longer has: an id left behind would hide every card. */
export const liveSearch = (b: Board, s: Search): Search => ({
  ...s,
  ...(s.labelIds && { labelIds: s.labelIds.filter((id) => b.labels.some((l) => l.id === id)) }),
  ...(s.columnIds && { columnIds: s.columnIds.filter((id) => b.columns.some((c) => c.id === id)) }),
});
/** What every view's head says of its cards: "8 cards", or "3 of 8 cards" while a filter is on. */
export const countText = (shown: number, total: number, filtering: boolean) =>
  filtering ? `${shown} of ${total} ${total === 1 ? 'card' : 'cards'}` : total === 1 ? '1 card' : `${total} cards`;

// ---------- Numbers as Alessio reads them: Italian money and hours, English words ----------

const it = (n: number, min: number, max: number) => n.toLocaleString('it-IT', { useGrouping: 'always', minimumFractionDigits: min, maximumFractionDigits: max } as Intl.NumberFormatOptions);
/** "2.145,00 €" (a thousands dot on 4 digits too). */
export const euro = (n: number) => `${it(n, 2, 2)} €`;
/** "10,5" */
export const hours = (n: number) => it(n, 0, 2);
/** A value as its measure says: "12", "10,5 h", "577,50 €". */
export const measured = (n: number, m: Widget['measure']) => (m === 'euro' ? euro(n) : m === 'hours' ? `${hours(n)} h` : it(n, 0, 0));

export const KINDS: [Widget['kind'], string][] = [['pie', 'Pie'], ['bar', 'Bars'], ['total', 'Total'], ['progress', 'Progress']];
export const BYS: [Widget['by'], string][] = [['column', 'Column'], ['label-priority', 'Priority'], ['label-type', 'Type'], ['label-phase', 'Phase'], ['who', 'Person'], ['due-week', 'Due week']];
/** The tiles that group by a label group: that group, and the name of the slice for cards with none of its labels. */
const LABEL_BYS = { 'label-priority': ['priority', 'No priority'], 'label-type': ['type', 'No type'], 'label-phase': ['phase', 'No phase'] } as const;
export const MEASURES: [Widget['measure'], string][] = [['cards', 'Cards'], ['hours', 'Hours'], ['euro', 'Euro']];
const name = <T extends string>(list: [T, string][], v: T) => list.find(([k]) => k === v)?.[1] ?? v;

/** A tile's title when it has none of its own: "Cards per column", "Total hours", "Checklist progress". */
export function autoTitle(w: Pick<Widget, 'kind' | 'by' | 'measure'>): string {
  if (w.kind === 'progress') return 'Checklist progress';
  if (w.kind === 'total') return `Total ${name(MEASURES, w.measure).toLowerCase()}`;
  return `${name(MEASURES, w.measure)} per ${name(BYS, w.by).toLowerCase()}`;
}
