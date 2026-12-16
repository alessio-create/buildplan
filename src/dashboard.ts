// What a Dashboard tile shows, worked out from the board: one pure function (tileData), so the numbers are tested
// (dashboard.test.ts) and the tiles (Dashboard.tsx) only draw them.
import type { Board, Card, View, Widget } from './model.ts';

export interface Slice { key: string; name: string; color: string; value: number }
/**
 * A tile's numbers. `slices`: the parts for a pie or bars, empty ones left out, in the group's order (columns and labels
 * as on the board, people largest first, due weeks in time order). `total`: the measure summed over the cards (a card
 * with two type labels counts once here, in both of their slices). `cards`: how many cards pass the filter. `done` of
 * `items`: checklist items ticked, across those cards.
 */
export interface TileData { slices: Slice[]; total: number; cards: number; done: number; items: number }

/** Colours for people and due weeks: the dataviz default dark categorical slots, violet and red left out (validated on #131313). */
export const PEOPLE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'];
export const NONE = '#5e5e5e'; // no priority, no type, nobody, no due date, a seventh person on
const WEEKS: [string, string, string][] = [
  ['overdue', 'Overdue', '#eb6263'], ['this', 'This week', '#338ced'], ['next', 'Next week', '#00a888'], ['later', 'Later', '#d28e05'], ['none', 'No due date', NONE],
];

/** The cards a view's filter lets through: each list set must match (a label of the list, a person of it, a column of it). */
export function filtered(b: Board, f: View['filter']): Card[] {
  return b.cards.filter((c) => (!f.labelIds?.length || c.labelIds.some((l) => f.labelIds!.includes(l)))
    && (!f.who?.length || (!!c.who && f.who.includes(c.who)))
    && (!f.columnIds?.length || f.columnIds.includes(c.columnId)));
}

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
export function tileData(board: Board, rate: number, widget: Pick<Widget, 'by' | 'measure'>, filter: View['filter'] = {}, today = iso(new Date())): TileData {
  const cards = filtered(board, filter);
  const worth = (c: Card) => (widget.measure === 'cards' ? 1 : (c.hours ?? 0) * (widget.measure === 'euro' ? rate : 1));
  const items = cards.flatMap((c) => c.checklists.flatMap((l) => l.items));
  // The groups in their order, then each card's groups.
  let groups: { key: string; name: string; color: string }[];
  let of: (c: Card) => string[];
  if (widget.by === 'column') {
    groups = board.columns.map((c) => ({ key: c.id, name: c.name, color: c.color }));
    of = (c) => [c.columnId];
  } else if (widget.by === 'label-priority' || widget.by === 'label-type') {
    const group = widget.by === 'label-priority' ? 'priority' : 'type';
    const labels = board.labels.filter((l) => l.group === group);
    groups = [...labels.map((l) => ({ key: l.id, name: l.name, color: l.color })), { key: 'none', name: group === 'priority' ? 'No priority' : 'No type', color: NONE }];
    of = (c) => { const on = labels.filter((l) => c.labelIds.includes(l.id)).map((l) => l.id); return on.length ? on : ['none']; };
  } else if (widget.by === 'who') {
    // ponytail: a seventh person on shares the grey of "Nobody"; the legend names each, fold into "Other" if teams grow.
    groups = [...people(board).map((p, i) => ({ key: `p:${p}`, name: p, color: PEOPLE[i] ?? NONE })), { key: 'none', name: 'Nobody', color: NONE }];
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
  };
}
/** Cents stay cents: 0.1 + 0.2 hours is 0.3. */
const round = (n: number) => Math.round(n * 100) / 100;

// ---------- Numbers as Alessio reads them: Italian money and hours, English words ----------

const it = (n: number, min: number, max: number) => n.toLocaleString('it-IT', { useGrouping: 'always', minimumFractionDigits: min, maximumFractionDigits: max } as Intl.NumberFormatOptions);
/** "2.145,00 €" (a thousands dot on 4 digits too). */
export const euro = (n: number) => `${it(n, 2, 2)} €`;
/** "10,5" */
export const hours = (n: number) => it(n, 0, 2);
/** A value as its measure says: "12", "10,5 h", "577,50 €". */
export const measured = (n: number, m: Widget['measure']) => (m === 'euro' ? euro(n) : m === 'hours' ? `${hours(n)} h` : it(n, 0, 0));

export const KINDS: [Widget['kind'], string][] = [['pie', 'Pie'], ['bar', 'Bars'], ['total', 'Total'], ['progress', 'Progress']];
export const BYS: [Widget['by'], string][] = [['column', 'Column'], ['label-priority', 'Priority'], ['label-type', 'Type'], ['who', 'Person'], ['due-week', 'Due week']];
export const MEASURES: [Widget['measure'], string][] = [['cards', 'Cards'], ['hours', 'Hours'], ['euro', 'Euro']];
const name = <T extends string>(list: [T, string][], v: T) => list.find(([k]) => k === v)?.[1] ?? v;

/** A tile's title when it has none of its own: "Cards per column", "Total hours", "Checklist progress". */
export function autoTitle(w: Pick<Widget, 'kind' | 'by' | 'measure'>): string {
  if (w.kind === 'progress') return 'Checklist progress';
  if (w.kind === 'total') return `Total ${name(MEASURES, w.measure).toLowerCase()}`;
  return `${name(MEASURES, w.measure)} per ${name(BYS, w.by).toLowerCase()}`;
}
