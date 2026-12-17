// The board as a plan a client reads (the Document view, docs/plan.md phase 11): worked out from the board in one pure
// function (plan), so what goes in and what stays out is tested (plan.test.ts) and the page (Plan.tsx) only draws it.
// Its dates come from the same schedule as the proposal and the Gantt (proposal.ts boardSchedule). Every sentence of it
// is in PLAN_TEXT, in English and Italian. No prices, comments, activity, attachments or notes past a description's
// first paragraph: the proposal's rule.
import { applyOp, cardsIn, newId, type Board, type Card, type Label, type Op } from './model.ts';
import { A, D, N, O, S, boardSchedule, byDay, longDate, noDash, packLink, short, startOf, unpackLink } from './proposal.ts';

export type Lang = 'en' | 'it';

/** One activity: a card. `id` only in the app (to edit it), never in what is shared. */
export interface PlanActivity { id?: string; title: string; text: string; steps: string[]; days?: number; start?: string; last?: string; who?: string }
export interface Plan {
  v: 1;
  lang: Lang;
  client: string;              // the workspace's name
  board: string;
  date: string;                // YYYY-MM-DD, the day it was made
  start: string;               // when the work starts (the board's start, or next Monday)
  end?: string;                // the last working day of the last card with days
  /** The billable cards (hours > 0) by phase, the phases in the order the work happens. `labelId`: its phase label, only in the app. */
  phases: { name: string; labelId?: string; color?: string; start?: string; last?: string; activities: PlanActivity[] }[];
  /** The cards without hours: the client's own tasks, as in the proposal's «A cura vostra». */
  yours: PlanActivity[];
  /** A card labelled Ricerca (or Research), or with no days: what has to be settled before it can be planned. */
  questions: { title: string; why: 'research' | 'days' }[];
}

/** Every sentence the plan says, in one place: English and Italian. No em dash in either. */
export const PLAN_TEXT = {
  en: {
    eyebrow: 'Plan', for: 'For', start: 'Start', end: 'Delivery', toSet: 'To be set', activities: 'Activities',
    intro: (board: string, start: string, end?: string) => end
      ? `${board} starts on ${start} and is planned to be delivered on ${end}.`
      : `${board} starts on ${start}. The delivery date is set once every activity has its length.`,
    workdays: 'Days are working days, Monday to Friday, public holidays excluded.',
    phases: 'The work, phase by phase', other: 'Other activities', none: 'Nothing is planned yet.',
    steps: 'Steps', who: 'Who', days: (n: number) => (n === 1 ? '1 working day' : `${num(n, 'en')} working days`),
    when: (s: string, l: string) => (s === l ? `on ${s}` : `from ${s} to ${l}`), noDates: 'Dates to be set',
    yours: 'What you will do', yoursNote: 'These activities are in your hands: the work waits for them where the plan needs them.',
    questions: 'Open questions', research: 'to be researched before it can be planned', noDays: 'how long it takes is not set yet',
    foot: 'Plan prepared with Buildplan.', bad: 'This link is not valid or is incomplete: ask whoever sent it to send it again.', print: 'Download PDF',
  },
  it: {
    eyebrow: 'Piano di lavoro', for: 'Per', start: 'Inizio', end: 'Consegna', toSet: 'Da definire', activities: 'Attività',
    intro: (board: string, start: string, end?: string) => end
      ? elide(`${board} parte il ${start}, con la consegna prevista il ${end}.`)
      : elide(`${board} parte il ${start}.`) + ` La data di consegna si fissa quando ogni attività ha la sua durata.`,
    workdays: 'I giorni sono lavorativi, dal lunedì al venerdì, festivi esclusi.',
    phases: 'Il lavoro, fase per fase', other: 'Altre attività', none: 'Non c\'è ancora niente in programma.',
    steps: 'Passaggi', who: 'Chi', days: (n: number) => (n === 1 ? '1 giorno lavorativo' : `${num(n, 'it')} giorni lavorativi`),
    when: (s: string, l: string) => elide(s === l ? `il ${s}` : `dal ${s} al ${l}`), noDates: 'Date da definire',
    yours: 'A cura vostra', yoursNote: 'Attività che restano a voi: il lavoro le attende dove il piano ne ha bisogno.',
    questions: 'Domande aperte', research: 'da approfondire prima di poterla pianificare', noDays: 'la durata non è ancora stabilita',
    foot: 'Piano preparato con Buildplan.', bad: 'Questo link non è valido o è incompleto: chiedete a chi ve l\'ha mandato di inviarlo di nuovo.', print: 'Scarica PDF',
  },
} as const;

/** Italian before 8 and 11: «l'8», «dall'11», «all'8». */
const elide = (t: string) => t.replace(/\b(il|dal|al) (8|11) /g, (_, w: string, n: string) => `${({ il: "l'", dal: "dall'", al: "all'" } as Record<string, string>)[w]}${n} `);
const num = (n: number, lang: Lang) => n.toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB', { maximumFractionDigits: 2 });
/** "21 December 2026", "21 dicembre 2026". */
export const dayText = (iso: string, lang: Lang) => (lang === 'it' ? longDate(iso)
  : new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }));

/** A label of research: Ricerca, the default type, or Research. */
const isResearch = (l: Label | undefined) => !!l && /^(ricerca|research)$/i.test(l.name.trim());

/**
 * The work in groups: one per phase label of the board, then the cards with no phase; the groups in the order the work
 * happens (by their first day; groups with no dates after, in the labels' order), each group's cards by their first day,
 * those with no dates after in board order. `when`: the cards' days, from boardSchedule. What the Gantt and the plan show.
 */
export function phasesOf(board: Board, cards: Card[], when: Map<string, { start: string; last: string }>) {
  const phases = board.labels.filter((l) => l.group === 'phase');
  const groups = [...phases.map((label) => ({ label, cards: cards.filter((c) => c.labelIds.includes(label.id)) })),
    { label: undefined as Label | undefined, cards: cards.filter((c) => !phases.some((p) => c.labelIds.includes(p.id))) }]
    .filter((g) => g.cards.length)
    .map((g, i) => {
      const at = g.cards.flatMap((c) => (when.has(c.id) ? [when.get(c.id)!] : []));
      const sorted = g.cards.map((c, j) => ({ c, j })).sort((x, y) => byDay(when.get(x.c.id)?.start, when.get(y.c.id)?.start) || x.j - y.j).map((x) => x.c);
      return {
        label: g.label, cards: sorted, i,
        start: at.reduce<string | undefined>((a, t) => (!a || t.start < a ? t.start : a), undefined),
        last: at.reduce<string | undefined>((a, t) => (!a || t.last > a ? t.last : a), undefined),
      };
    });
  return groups.sort((x, y) => byDay(x.start, y.start) || x.i - y.i).map(({ i: _, ...g }) => g);
}

/** The plan of `board` in `ws`, in `lang`, made on `today` (YYYY-MM-DD): what the Document view and its share show. */
export function plan(ws: { name: string }, board: Board, options: { today: string; lang: Lang }): Plan {
  const T = PLAN_TEXT[options.lang];
  const start = startOf(board, options.today);
  const rows = boardSchedule(board, start);
  const when = new Map(rows.map((r) => [r.card.id, r]));
  const cards = board.columns.flatMap((col) => cardsIn(board, col.id));
  const labelOf = (id: string) => board.labels.find((l) => l.id === id);
  const activity = (c: Card): PlanActivity => ({
    id: c.id, title: noDash(c.title), text: short(c.description, 600), steps: c.checklists.flatMap((l) => l.items.map((i) => noDash(i.text))),
    ...((c.days ?? 0) > 0 && { days: c.days }), ...(when.has(c.id) && { start: when.get(c.id)!.start, last: when.get(c.id)!.last }), ...(c.who && { who: noDash(c.who) }),
  });
  const billed = cards.filter((c) => (c.hours ?? 0) > 0);
  return {
    v: 1, lang: options.lang, client: noDash(ws.name), board: noDash(board.name), date: options.today, start,
    end: rows.reduce<string | undefined>((a, t) => (!a || t.last > a ? t.last : a), undefined),
    phases: phasesOf(board, billed, when).map((g) => ({
      name: g.label ? noDash(g.label.name) : T.other, ...(g.label && { labelId: g.label.id, color: g.label.color }), ...(g.start && { start: g.start, last: g.last }), activities: g.cards.map(activity),
    })),
    yours: phasesOf(board, cards.filter((c) => !((c.hours ?? 0) > 0)), when).flatMap((g) => g.cards.map(activity)),
    questions: cards.flatMap((c): Plan['questions'] => (c.labelIds.some((id) => isResearch(labelOf(id))) ? [{ title: noDash(c.title), why: 'research' as const }]
      : (c.days ?? 0) > 0 ? [] : [{ title: noDash(c.title), why: 'days' as const }])),
  };
}

// ---------- The link: the plan packed into the address (#plan=...), as the proposal's ----------

/** The plan as the text after #plan=: no card or label ids. */
export const encodePlan = (p: Plan) => packLink({ ...p, phases: p.phases.map(({ labelId: _, ...f }) => ({ ...f, activities: f.activities.map(({ id: _, ...a }) => a) })), yours: p.yours.map(({ id: _, ...a }) => a) });
const C = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined);
const act = (x: unknown): PlanActivity => {
  const o = O(x);
  const start = D(o.start), last = D(o.last), days = N(o.days);
  return {
    title: S(o.title, 500), text: S(o.text, 2000), steps: A(o.steps).map((t) => S(t, 500)),
    ...(days > 0 && { days }), ...(start && last && start <= last && { start, last }), ...(S(o.who, 120) && { who: S(o.who, 120) }),
  };
};
/** A plan from a link, checked: anyone can write a link, so only the fields above, of the right kind, come through. */
export function checkPlan(raw: unknown): Plan {
  const r = O(raw);
  if (r.v !== 1 || !D(r.start)) throw new Error('Not a Buildplan plan.');
  return {
    v: 1, lang: r.lang === 'it' ? 'it' : 'en', client: S(r.client, 200), board: S(r.board, 200), date: D(r.date), start: D(r.start), ...(D(r.end) >= D(r.start) && { end: D(r.end) }),
    phases: A(r.phases).map((x) => {
      const o = O(x);
      const color = C(o.color), start = D(o.start), last = D(o.last);
      return { name: S(o.name, 200), ...(color && { color }), ...(start && last && start <= last && { start, last }), activities: A(o.activities).map(act) };
    }),
    yours: A(r.yours).map(act),
    questions: A(r.questions).map((x) => { const o = O(x); return { title: S(o.title, 500), why: o.why === 'research' ? 'research' as const : 'days' as const }; }),
  };
}
export const decodePlan = async (code: string, cap = 1 << 20) => checkPlan(await unpackLink(code, cap));
/** The page's file name: "plan-<board>.html", "piano-<board>.html". */
export const planSlug = (p: Plan) => `${p.lang === 'it' ? 'piano' : 'plan'}-${(p.board || 'buildplan').normalize('NFD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s_-]+/g, '-').slice(0, 60) || 'buildplan'}`;

// ---------- Editing the plan in the Document view (Plan.tsx) ----------

/**
 * A card's description with its first paragraph (what the client reads) made `typed`, kept one paragraph: a blank line
 * typed in it is closed up. The paragraphs after it (notes the client never sees) stay as they are, after it, even when
 * `typed` is empty: they never move up into the plan.
 */
export function withFirst(description: string, typed: string) {
  const rest = description.split(/\n\s*\n/).slice(1).join('\n\n').trim();
  const first = typed.trim().replace(/\n\s*\n/g, '\n');
  return rest ? `${first}\n\n${rest}` : first;
}

/**
 * What "Add activity" sends: a card in the board's first column, then its phase (`labelId`, a phase label's id), hours,
 * days, and the card it waits for. A new activity in a phase waits for the one of that phase that ends last (in an empty
 * phase, the last of the phases before it in the labels' order), so it lands at the end of its phase and never moves the
 * phase to day one. One with no phase waits for the last activity with no phase; `wait` false (the client's own
 * activities): for nothing. Tried on a copy of the board first: anything refused throws and nothing is sent.
 */
export function activityOps(b: Board, labelId: string | undefined, a: { title: string; hours?: number; days?: number }, today: string, wait = true): Op[] {
  if (!b.columns.length) throw new Error('This board has no column: add one in the Kanban, then the activity.');
  const id = newId();
  const phases = b.labels.filter((l) => l.group === 'phase');
  const label = phases.find((l) => l.id === labelId);
  const before = label ? phases.slice(0, phases.indexOf(label) + 1) : [];
  const inPhase = (ls: typeof phases) => (c: Card) => (c.hours ?? 0) > 0 && (label ? c.labelIds.some((x) => ls.some((l) => l.id === x)) : !c.labelIds.some((x) => phases.some((l) => l.id === x)));
  const rows = boardSchedule(b, startOf(b, today));
  const own = rows.filter((r) => inPhase(label ? [label] : [])(r.card));
  const last = (own.length ? own : label ? rows.filter((r) => inPhase(before)(r.card)) : []).reduce<typeof rows[number] | undefined>((x, r) => (!x || r.last > x.last ? r : x), undefined);
  const ops: Op[] = [
    { kind: 'addCard', columnId: b.columns[0].id, title: a.title, id },
    {
      kind: 'card', cardId: id, ...(label && { labelIds: [label.id] }), ...(a.hours !== undefined && { hours: a.hours }), ...(a.days !== undefined && { days: a.days }),
      ...(wait && last && { dependsOn: [last.card.id] }),
    },
  ];
  const copy = structuredClone(b);
  for (const op of ops) applyOp(copy, op);
  return ops;
}
