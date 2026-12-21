// Share as a proposal (docs/plan.md, phase 8): what a client reads, worked out from a board in one pure function
// (proposal), so the money, the dates and what is left out are tested (proposal.test.ts) and the page (Proposal.tsx)
// only draws it. The schedule and the payments are the ones of progetto-su-misura's gantt.mjs, ported: same input, same
// numbers. Client copy, in Italian.
import { cardsIn, daysOf, hoursADay, isDay, labelsOf, type Board, type Card, type Workspace } from './model.ts';
import { euro } from './dashboard.ts';
import type { ShareContact } from './contact.ts';
import type { Reply } from './talk.ts';

export { euro };

export interface Proposal {
  kind: 'proposal';            // one of the shares (src/share.ts Share)
  v: 1;
  client: string;              // the workspace's name
  board: string;
  date: string;                // YYYY-MM-DD, the day it was made
  rate: number;                // € per hour
  /** The billable cards (hours > 0), in the order the work happens (the timeline's; cards without days after them, in board order): what is paid. */
  phases: { title: string; text: string; hours: number; euro: number }[];
  /** The cards without hours: the client's own tasks, no price. */
  yours: { title: string; text: string }[];
  hours: number;
  total: number;               // € = hours × rate
  /** The workspace's split; none when its shares do not add up to 100. */
  payments: { share: number; when: string; euro: number }[];
  start: string;               // YYYY-MM-DD, the first working day may come later
  end?: string;                // the last working day of the last card with days
  /** The cards with days, by first working day. */
  timeline: { title: string; start: string; last: string; yours: boolean }[];
  /** How the client reaches the workspace's owner: set by src/share.ts buildShare, never by proposal(). */
  contact?: ShareContact;
  /** Since phase 19, on an online share only: the replies to the client (src/talk.ts). */
  replies?: Reply[];
  /** The board: its columns with cards, read-only. None when it is left out. */
  columns?: { name: string; color: string; cards: { title: string; labels: { name: string; color: string }[]; cover?: string }[] }[];
}

export interface ProposalOptions {
  start: string;               // YYYY-MM-DD
  withBoard: boolean;
  today: string;               // YYYY-MM-DD
  /** Card id to an image as a data URL (Proposal.tsx shrinks the covers): shown on the board's cards. */
  covers?: Record<string, string>;
}

/** gantt.mjs MOMENTS: when each of three payments falls. Any other split pays "rata N". */
export const MOMENTS = ["alla firma dell'incarico", 'percorso P1 funzionante in staging, demo approvata', 'verbale di collaudo firmato'];
export const WARRANTY = 'Garanzia: 30 giorni dalla consegna sui difetti rispetto ai criteri di accettazione.';

// ---------- gantt.mjs, ported ----------

const DAY = 86400000;
const isoOf = (d: Date) => d.toISOString().slice(0, 10);
export interface Task { id: string; days: number; deps: string[] }
/**
 * Each task's first and last working day (Mon-Fri, not a holiday), from `startIso`, after the tasks it depends on.
 * Half days round up to a whole one. An unknown dependency or a cycle throws. Same as gantt.mjs schedule.
 */
export function schedule<T extends Task>(tasks: T[], startIso: string, holidays: string[] = []): (T & { start: string; last: string })[] {
  const off = new Set(holidays);
  const working = (d: Date) => d.getUTCDay() % 6 !== 0 && !off.has(isoOf(d));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const t of tasks) for (const d of t.deps) if (!byId.has(d)) throw new Error(`${t.id} depends on unknown task ${d}`);
  const done = new Map<string, { start: Date; endExcl: Date; last: Date }>();
  const visit = (t: T, path: string[] = []): { start: Date; endExcl: Date; last: Date } => {
    const seen = done.get(t.id);
    if (seen) return seen;
    if (path.includes(t.id)) throw new Error(`dependency cycle: ${[...path, t.id].join(' -> ')}`);
    let start = new Date(`${startIso}T00:00:00Z`);
    for (const d of t.deps) { const e = visit(byId.get(d)!, [...path, t.id]).endExcl; if (e > start) start = e; }
    while (!working(start)) start = new Date(start.getTime() + DAY);
    let left = Math.ceil(t.days), cur = start;
    while (left > 0) { if (working(cur)) left--; cur = new Date(cur.getTime() + DAY); }
    let last = cur;
    do last = new Date(last.getTime() - DAY); while (!working(last));
    const r = { start, endExcl: cur, last };
    done.set(t.id, r);
    return r;
  };
  return tasks.map((t) => { const r = visit(t); return { ...t, start: isoOf(r.start), last: isoOf(r.last) }; });
}

/** The payments of `total` €, by shares of 100, in cents: the last one takes the rounding rest (gantt.mjs render). */
export function split(total: number, shares: number[]): number[] {
  const cents = Math.round(total * 100);
  let paid = 0;
  return shares.map((p, i) => {
    const c = i === shares.length - 1 ? cents - paid : Math.round((cents * p) / 100);
    paid += c;
    return c / 100;
  });
}

// ---------- A board's schedule: what the proposal, the Gantt view and the plan document all read ----------

/** The days no work is done on a board from `start`: its own holidays and Italy's national ones, four years on. */
export const holidaysOf = (board: Board, start: string) => [...(board.holidays ?? []), ...italianHolidays(+start.slice(0, 4), +start.slice(0, 4) + 3)];

/** Two first days in time order, none after any day. (localeCompare put a stand-in like '~' before the digits.) */
export const byDay = (x?: string, y?: string) => (x === y ? 0 : x === undefined ? 1 : y === undefined ? -1 : x < y ? -1 : 1);

/** When the board's work starts: its own start date, or the Monday after `today` when none is set. */
export const startOf = (board: Board, today: string) => board.start ?? nextMonday(today);

/**
 * The board's cards with days (their own, or from their hours at `perDay` hours a day: model.ts daysOf), each with its
 * first and last working day from `start` (schedule) and its days, in time order (board order on a tie). A card without
 * days has no length: a dependency on it passes through to what it waits for. A dependency cycle (the app refuses one; a
 * hand-edited file could hold it) gives no rows.
 */
export function boardSchedule(board: Board, start: string, perDay: number): { card: Card; start: string; last: string; days: number }[] {
  const cards: Card[] = board.columns.flatMap((col) => cardsIn(board, col.id));
  const timed = cards.filter((c) => daysOf(c, perDay) !== undefined);
  const ids = new Set(timed.map((c) => c.id));
  const byId = new Map(board.cards.map((c) => [c.id, c]));
  const via = (id: string, seen = new Set<string>()): string[] => {
    if (ids.has(id)) return [id];
    if (seen.has(id)) return [];
    seen.add(id);
    return (byId.get(id)?.dependsOn ?? []).flatMap((d) => via(d, seen));
  };
  try {
    return schedule(timed.map((c) => ({ id: c.id, days: daysOf(c, perDay)!, deps: [...new Set(c.dependsOn.flatMap((d) => via(d)))], card: c })), start, holidaysOf(board, start))
      .map((t) => ({ card: t.card, start: t.start, last: t.last, days: t.days }))
      .sort((x, y) => x.start.localeCompare(y.start));
  } catch { return []; }
}

/** How many working days from `from` to `to`, both counted (0 when `to` is before `from`): a Gantt bar dragged to a day. */
export function workingDays(from: string, to: string, holidays: string[]): number {
  const off = new Set(holidays);
  let n = 0;
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DAY) {
    const d = new Date(t);
    if (d.getUTCDay() % 6 !== 0 && !off.has(isoOf(d))) n++;
  }
  return n;
}

// ---------- The Gantt's hours a month (phase 20): internal, never in a share ----------

/** One calendar month of a bar: its working days in that month (holidays skipped), the first and last of them, its hours. */
export interface MonthHours { month: string; first: string; last: string; days: number; hours: number }
/**
 * A bar's hours, month by month. `set`: the card's Hours. `approx`: a card begun by today (its first day today or before)
 * with no Hours, at its days × the hours of work a day, shown with ≈. `none`: a card not begun with no Hours (no months).
 */
export interface BarHours { kind: 'set' | 'approx' | 'none'; total: number; months: MonthHours[] }

/**
 * `card`'s hours spread evenly over the working days of its bar (`row`, from boardSchedule), summed per calendar month.
 * Only works out numbers: it never writes an approximation to the card.
 */
export function hoursByMonth(card: Card, row: { start: string; last: string; days: number }, perDay: number, holidays: string[], today: string): BarHours {
  const set = (card.hours ?? 0) > 0;
  if (!set && row.start > today) return { kind: 'none', total: 0, months: [] };
  const total = set ? card.hours! : row.days * perDay;
  const off = new Set(holidays);
  const months: MonthHours[] = [];
  for (let t = Date.parse(`${row.start}T00:00:00Z`); t <= Date.parse(`${row.last}T00:00:00Z`); t += DAY) {
    const d = new Date(t), iso = isoOf(d);
    if (d.getUTCDay() % 6 === 0 || off.has(iso)) continue;
    const m = months.at(-1);
    if (m?.month === iso.slice(0, 7)) { m.last = iso; m.days++; } else months.push({ month: iso.slice(0, 7), first: iso, last: iso, days: 1, hours: 0 });
  }
  const n = months.reduce((a, m) => a + m.days, 0) || 1;
  for (const m of months) m.hours = (total * m.days) / n;
  return { kind: set ? 'set' : 'approx', total, months };
}

/** The hours of every bar given, per calendar month, in month order; `approx` when any ≈ hours are in it. */
export function monthTotals(bars: BarHours[]): { month: string; hours: number; approx: boolean }[] {
  const by = new Map<string, { month: string; hours: number; approx: boolean }>();
  for (const b of bars) for (const m of b.months) {
    const t = by.get(m.month) ?? { month: m.month, hours: 0, approx: false };
    t.hours += m.hours;
    t.approx ||= b.kind === 'approx';
    by.set(m.month, t);
  }
  return [...by.values()].sort((x, y) => x.month.localeCompare(y.month));
}

// ---------- The proposal ----------

/** The Monday after `today` (YYYY-MM-DD): a proposal's default start. */
export function nextMonday(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  return isoOf(new Date(d.getTime() + (((8 - d.getUTCDay()) % 7) || 7) * DAY));
}

/** Client copy never carries an em dash (Alessio's rule): one in a title becomes a comma. */
export const noDash = (s: string) => s.replace(/\s*\u2014\s*/g, ', ');
/**
 * A description's first paragraph, the one the client reads. Blank lines at the start are an empty first paragraph: what
 * follows them stays private, never moved up.
 */
export const firstPara = (md: string) => md.split(/\n\s*\n/)[0].trim();
/** A card's description as one short line: its first paragraph, markdown marks out, cut at a word near `max`. */
export function short(md: string, max = 200): string {
  const first = firstPara(md);
  const t = noDash(first.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(?:[-*+>]|#+|\d+\.)\s+/gm, '').replace(/[*_`~]/g, '').replace(/\s+/g, ' ').trim());
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ') > max * 0.6 ? cut.lastIndexOf(' ') : max).replace(/[\s,.;:]+$/, '')}…`;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Italy's national holidays in the years given (Pasquetta from the Gregorian Easter): a client's timeline never counts them as working days. */
export function italianHolidays(from: number, to: number): string[] {
  const out: string[] = [];
  const pad = (n: number) => String(n).padStart(2, '0');
  for (let y = from; y <= to; y++) {
    for (const md of ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-08', '12-25', '12-26']) out.push(`${y}-${md}`);
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easter = new Date(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1));
    easter.setUTCDate(easter.getUTCDate() + 1);
    out.push(`${y}-${pad(easter.getUTCMonth() + 1)}-${pad(easter.getUTCDate())}`);
  }
  return out;
}

/** A card with hours: billed, in the price. */
export const isBilled = (c: { hours?: number }) => (c.hours ?? 0) > 0;
/**
 * Whose card is whose, the same in the plan, the proposal and the Gantt: the team is everyone named in `who` on a card of
 * `board` with hours; a card without hours is the client's when its `who` is empty or outside the team, and the team's
 * own unbilled work otherwise (never in the price).
 */
export function clientsOf(board: Board): (c: Card) => boolean {
  const cards = board.columns.flatMap((col) => cardsIn(board, col.id));
  const team = new Set(cards.filter(isBilled).flatMap((c) => (c.who ? [c.who] : [])));
  return (c) => !isBilled(c) && !(c.who && team.has(c.who));
}

/**
 * What the client reads, from `board` of `ws`: never its comments, activity, checklists, people or attachments
 * (only a cover, as a data URL from `options.covers`).
 */
export function proposal(ws: Workspace, board: Board, options: ProposalOptions): Proposal {
  const cards: Card[] = board.columns.flatMap((col) => cardsIn(board, col.id));
  const billed = cards.filter(isBilled);
  const isClients = clientsOf(board);
  const hours = cents(billed.reduce((n, c) => n + c.hours!, 0));
  const total = cents(hours * ws.rate);
  const shares = ws.payments;
  const payments = shares.length && Math.abs(shares.reduce((a, b) => a + b, 0) - 100) < 1e-9
    ? split(total, shares).map((e, i) => ({ share: shares[i], when: shares.length === 3 ? MOMENTS[i] : `rata ${i + 1}`, euro: e }))
    : [];
  // The Gantt: the cards with days, in time order, so the bars step down.
  const rows = boardSchedule(board, options.start, hoursADay(ws));
  const startOf = new Map(rows.map((t) => [t.card.id, t.start]));
  const timeline: Proposal['timeline'] = rows.map((t) => ({ title: noDash(t.card.title), start: t.start, last: t.last, yours: isClients(t.card) }));
  const end = timeline.reduce<string | undefined>((a, t) => (!a || t.last > a ? t.last : a), undefined);
  return {
    kind: 'proposal', v: 1, client: noDash(ws.name), board: noDash(board.name), date: options.today, rate: ws.rate,
    phases: [...billed].sort((x, y) => byDay(startOf.get(x.id), startOf.get(y.id))).map((c) => ({ title: noDash(c.title), text: short(c.description), hours: c.hours!, euro: cents(c.hours! * ws.rate) })),
    yours: cards.filter(isClients).map((c) => ({ title: noDash(c.title), text: short(c.description) })),
    hours, total, payments, start: options.start, end, timeline,
    columns: options.withBoard
      ? board.columns.map((col) => ({
        name: noDash(col.name), color: col.color,
        cards: cardsIn(board, col.id).map((c) => {
          const cover = options.covers?.[c.id];
          return {
            title: noDash(c.title),
            labels: labelsOf(board, c.labelIds).map((l) => ({ name: noDash(l.name), color: l.color })),
            ...(cover ? { cover } : {}),
          };
        }),
      })).filter((col) => col.cards.length)
      : undefined,
  };
}

// ---------- Italian words for it ----------

/** "11 gennaio 2027", "1° marzo 2027" */
export const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  .replace(/^1 /, '1° ');
/** The word before a date: "il 21", "l'8", "l'11"; with Dal: "Dal 21", "Dall'8". */
export const article = (iso: string, word: 'il' | 'Dal') => {
  const elided = ['08', '11'].includes(iso.slice(8, 10));
  return word === 'il' ? (elided ? "l'" : 'il ') : (elided ? "Dall'" : 'Dal ');
};
/** "10,5" */
export const num = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 2 });

// ---------- A share in a link: its data packed into the address (src/share.ts encodeShare, decodeShare) ----------

/** Where a share link opens, a #share= one and an online one (#s=): the viewer on GitHub Pages (src/viewer.tsx, repo buildplan-shares). */
export const SHARE_BASE = 'https://alessio-create.github.io/buildplan-shares/';

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
export const toBase64Url = (bytes: Uint8Array) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromBase64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Any page's data as the text after a link's # (#share=, and the older #proposal= and #plan=): JSON, deflated, base64url. */
export const packLink = async (data: unknown) => toBase64Url(await pipe(new TextEncoder().encode(JSON.stringify(data)), new CompressionStream('deflate-raw')));
/** A link's data, unchecked: inflated up to `cap` bytes (a link that inflates past it is refused before it is read). */
export async function unpackLink(code: string, cap = 1 << 20): Promise<unknown> {
  const reader = new Blob([fromBase64Url(code) as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = [];
  for (let n = 0; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > cap) { await reader.cancel(); throw new Error('The link is too long.'); }
    parts.push(value);
  }
  return JSON.parse(await new Blob(parts as BlobPart[]).text());
}

export const O = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});
export const S = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
export const N = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
export const A = (v: unknown) => (Array.isArray(v) ? v.slice(0, 500) : []);
export const D = (v: unknown) => (isDay(v) ? v : '');
/** A colour goes into a style: only #rgb to #rrggbbaa. */
export const C = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#8f8f8f');
const IMG = /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i;

/** A proposal from a link, checked: anyone can write a link, so only the fields above, of the right kind, come through. */
export function checkProposal(raw: unknown): Proposal {
  const r = O(raw);
  if (r.v !== 1 || !D(r.start)) throw new Error('Not a Buildplan proposal.');
  return {
    kind: 'proposal', v: 1, client: S(r.client, 200), board: S(r.board, 200), date: D(r.date), rate: N(r.rate),
    phases: A(r.phases).map((x) => { const o = O(x); return { title: S(o.title, 500), text: S(o.text, 400), hours: N(o.hours), euro: N(o.euro) }; }),
    yours: A(r.yours).map((x) => { const o = O(x); return { title: S(o.title, 500), text: S(o.text, 400) }; }),
    hours: N(r.hours), total: N(r.total),
    payments: A(r.payments).map((x) => { const o = O(x); return { share: N(o.share), when: S(o.when, 200), euro: N(o.euro) }; }),
    start: D(r.start), ...(D(r.end) ? { end: D(r.end) } : {}),
    timeline: A(r.timeline).map((x) => { const o = O(x); return { title: S(o.title, 500), start: D(o.start), last: D(o.last), yours: o.yours === true }; })
      .filter((t) => t.start && t.last && t.start <= t.last),
    ...(Array.isArray(r.columns) ? {
      columns: A(r.columns).map((x) => {
        const o = O(x);
        return {
          name: S(o.name, 200), color: C(o.color),
          cards: A(o.cards).map((y) => {
            const k = O(y);
            const cover = typeof k.cover === 'string' && IMG.test(k.cover) ? k.cover : undefined;
            return { title: S(k.title, 500), labels: A(k.labels).map((z) => { const l = O(z); return { name: S(l.name, 120), color: C(l.color) }; }), ...(cover ? { cover } : {}) };
          }),
        };
      }),
    } : {}),
  };
}
