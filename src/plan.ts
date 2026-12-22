// The board as a plan a client reads (the Document view, docs/plan.md phases 11 and 15): worked out from the board in one
// pure function (plan), so what goes in and what stays out is tested (plan.test.ts) and the page (Plan.tsx) only draws it.
// Its sections, in the order the page shows them: the description (the board's own, or one written from it), the key
// figures, the timeline by phase, the milestones, the phases with their activities, the idea behind the work, what the
// client does, the open questions, the price and payments (only when the Document's Prices is on) and the next steps.
// Whose work is whose: the team is everyone named in `who` on a card with hours. A card with hours is the team's and
// billed; one without hours is the team's own, unbilled, when its `who` is in the team (in the phases, never in the
// price), and the client's otherwise (no `who`, or someone outside the team). Its dates come from the
// same schedule as the Gantt (proposal.ts boardSchedule); its price from the proposal's rules (split, 30 / 40 / 30).
// Every sentence of it is in PLAN_TEXT, in English and Italian. Never comments, activity, attachments or notes past a
// description's first paragraph; hours and euro only in the price section.
import { applyOp, cardsIn, daysOf, hoursADay, newId, type Board, type Card, type Label, type Op } from './model.ts';
import { A, D, N, O, S, boardSchedule, byDay, clientsOf, isBilled, longDate, noDash, short, split, startOf } from './proposal.ts';
import type { ShareContact } from './contact.ts';
import { refOf, type Reply } from './talk.ts';

export type Lang = 'en' | 'it';

/** One activity: a card. `id` only in the app (to edit it), never in what is shared. */
export interface PlanActivity { id?: string; ref?: string; title: string; text: string; steps: string[]; days?: number; start?: string; last?: string; who?: string }
export interface Plan {
  kind: 'plan';                // one of the shares (src/share.ts Share)
  v: 1;
  lang: Lang;
  client: string;              // the workspace's name
  board: string;
  date: string;                // YYYY-MM-DD, the day it was made
  start: string;               // when the work starts (the board's start, or next Monday)
  end?: string;                // the last working day of the last card with days
  /**
   * The team's cards by phase, the phases in the order the work happens: the billable ones (hours > 0) and the team's own
   * without hours (their `who` is someone on a billable card). `labelId`: its phase label, only in the app.
   */
  phases: { name: string; labelId?: string; color?: string; start?: string; last?: string; activities: PlanActivity[] }[];
  /** The cards without hours whose `who` is empty or outside the team: the client's own tasks, as in the proposal's «A cura vostra». */
  yours: PlanActivity[];
  /** A card labelled Ricerca (or Research), or with no days: what has to be settled before it can be planned. */
  questions: { title: string; why: 'research' | 'days' }[];
  /** The project in a few lines: the board's description, or one written from the board, the client and the phases. */
  about: string;
  /** The end of each phase (`end`), and the cards named or labelled Milestone (Traguardo), by date. */
  milestones: { title: string; date?: string; end?: true }[];
  /**
   * What has not started though its first day has passed (`late`), what is in progress now (`now`: a card in In corso /
   * In progress), then what starts first after today. Only `now` is the board's alone: the rest moves with the date
   * (online.ts leaves it out of what versions are compared by).
   */
  next: { title: string; start?: string; last?: string; now?: true; late?: true }[];
  /** How the client reaches the workspace's owner: set by src/share.ts buildShare, never by plan(). */
  contact?: ShareContact;
  /** Since phase 19, on an online share only: the replies to the client (src/talk.ts). */
  replies?: Reply[];
  /** Every card with an idea, in any column, by phase as `phases` orders them: why each activity is there. None: no section. */
  ideas?: { name: string; color?: string; items: { title: string; idea: string }[] }[];
  /** Only with the Document's Prices on: hours and euro by phase, the total and the payments. */
  price?: { rate: number; hours: number; total: number; phases: { name: string; hours: number; euro: number }[]; payments: { share: number; when: string; euro: number }[] };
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
    questions: 'Open questions', research: 'to be researched: what it finds can change the plan', noDays: 'how long it takes is not set yet',
    snapshot: (d: string) => `A copy as it was on ${d}: it does not update.`,
    foot: 'Plan prepared with Buildplan.', bad: 'This link is not valid or is incomplete: ask whoever sent it to send it again.', print: 'Download PDF',
    about: (board: string, client: string, phases: string[]) => (phases.length
      ? `The ${board} project for ${client} runs in ${phases.length === 1 ? 'one phase' : `${phases.length} phases`}: ${list(phases, 'and')}.`
      : `The ${board} project for ${client}.`),
    phaseCount: 'Phases', timeline: 'Timeline', milestones: 'Milestones', phaseEnd: (name: string) => `End of ${name}`,
    next: 'Next steps', now: 'In progress now', starts: (d: string) => `Starts on ${d}`, late: (d: string) => `Was due to start on ${d}`,
    price: 'Price and payments', total: 'Total', priceLine: (h: string, rate: string) => `${h} hours of work, estimated at ${rate} an hour`,
    moments: ['On signing the engagement', 'The first flow working in staging, demo approved', 'Acceptance report signed'], instalment: (n: number) => `Instalment ${n}`,
    vat: 'Amounts exclude VAT, where due.', warranty: 'Warranty: 30 days from delivery on defects against the acceptance criteria.',
    noHours: 'No activity has its hours yet: the price is set once they do.',
    ideas: 'The idea behind the work', ideasNote: 'Why each activity is there: the reasoning that backs it.',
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
    questions: 'Domande aperte', research: 'da approfondire: quello che emerge può cambiare il piano', noDays: 'la durata non è ancora stabilita',
    snapshot: (d: string) => elide(`Una copia com'era il ${d}: non si aggiorna.`),
    foot: 'Piano preparato con Buildplan.', bad: 'Questo link non è valido o è incompleto: chiedete a chi ve l\'ha mandato di inviarlo di nuovo.', print: 'Scarica PDF',
    about: (board: string, client: string, phases: string[]) => (phases.length
      ? `Il progetto ${board} per ${client} si svolge in ${phases.length === 1 ? 'una fase' : `${phases.length} fasi`}: ${list(phases, 'e')}.`
      : `Il progetto ${board} per ${client}.`),
    phaseCount: 'Fasi', timeline: 'Tempi', milestones: 'Traguardi', phaseEnd: (name: string) => `Fine fase: ${name}`,
    next: 'Prossimi passi', now: 'In corso ora', starts: (d: string) => elide(`Inizia il ${d}`), late: (d: string) => elide(`Doveva iniziare il ${d}`),
    price: 'Prezzo e pagamenti', total: 'Totale', priceLine: (h: string, rate: string) => `${h} ore di lavoro stimate a ${rate} l'ora`,
    moments: ['Alla firma dell\'incarico', 'Percorso P1 funzionante in staging, demo approvata', 'Verbale di collaudo firmato'], instalment: (n: number) => `Rata ${n}`,
    vat: 'Importi al netto di IVA, se dovuta.', warranty: 'Garanzia: 30 giorni dalla consegna sui difetti rispetto ai criteri di accettazione.',
    noHours: 'Nessuna attività ha ancora le sue ore: il prezzo si fissa quando le avranno.',
    ideas: 'Le idee dietro il lavoro', ideasNote: 'Perché ogni attività c\'è: il ragionamento che la sostiene.',
  },
} as const;

/** Italian before 8 and 11: «l'8», «dall'11», «all'8». */
export const elide = (t: string) => t.replace(/\b(il|dal|al) (8|11) /g, (_, w: string, n: string) => `${({ il: "l'", dal: "dall'", al: "all'" } as Record<string, string>)[w]}${n} `);
const num = (n: number, lang: Lang) => n.toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB', { maximumFractionDigits: 2 });
/** "A, B and C", "A, B e C". */
const list = (xs: string[], and: string) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs.at(-1)}`);
/** Euro in the plan's language: "1,234.50 €" in English, "1.234,50 €" in Italian (as the proposal writes it). */
export const planEuro = (n: number, lang: Lang) => `${n.toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
export const planNum = num;
/** "21 December 2026", "21 dicembre 2026". */
export const dayText = (iso: string, lang: Lang) => (lang === 'it' ? longDate(iso)
  : new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }));

/** A label of research: Ricerca, the default type, or Research. */
const isResearch = (l: Label | undefined) => !!l && /^(ricerca|research)$/i.test(l.name.trim());
/** A milestone: a card labelled Milestone (Traguardo), or titled so. */
const isMilestone = (c: Card, labelOf: (id: string) => Label | undefined) =>
  /^(milestone|traguardo)\b/i.test(c.title.trim()) || c.labelIds.some((id) => /^(milestones?|traguard[oi])$/i.test(labelOf(id)?.name.trim() ?? ''));
/** A card's title as the plan shows it: no em dash, and a "Milestone:" / "Traguardo:" in front dropped (the word alone kept). */
const titleOf = (c: Card) => {
  const t = c.title.trim(), rest = t.replace(/^(milestone|traguardo)\b\s*[:.,-]?\s*(?=\S)/i, '');
  return noDash(rest === t ? c.title : rest.replace(/^./, (x) => x.toUpperCase()));
};
/**
 * The columns of work under way, and of work done for the plan: built, waiting for release or released (left out of the
 * next steps and the open questions). The board's own names: the defaults, or English ones.
 * ponytail: by column name; a "done" flag on the column is cleaner, a data-model change for later.
 */
const NOW = /^(in corso|in progress|doing|wip)$/i;
const DONE = /^(staging|da rilasciare|to release|in produzione|done|fatto|completat[oa]|released|rilasciato|closed|chiuso)$/i;
/** Work handed over and waiting for an answer: still in progress for the Gantt (progressOf), not one of the plan's NOW (its next steps are as they were). */
const FEEDBACK = /^(serve feedback|needs feedback|feedback|review)$/i;
/**
 * Where a bar's "no hours" goes on a chart from `from` to `to`: after the bar; before it when the bar ends in the last
 * fifth, where the words would run past the chart; inside it when it fills most of the chart. A fifth of the narrowest
 * chart drawn (about 320 px: under 641 px it is a list) holds the words.
 */
export function labelSide(b0: number, b1: number, from: number, to: number): 'after' | 'before' | 'inside' {
  const fifth = (to - from) / 5;
  return to - b1 >= fifth ? 'after' : b0 - from >= fifth ? 'before' : 'inside';
}
/**
 * How far a card is, for the Gantt and its share, from the one rule above. `done`: its column is one of DONE. `doing`:
 * not done, and its column is one of NOW or FEEDBACK, or `today` is within its dates (`row`, from boardSchedule). `todo`: the rest,
 * a card whose dates are past and that is not done too.
 */
export type Progress = 'done' | 'doing' | 'todo';
export function progressOf(board: Board): (c: Card, row: { start: string; last: string }, today: string) => Progress {
  const name = new Map(board.columns.map((col) => [col.id, col.name.trim()]));
  return (c, row, today) => {
    const col = name.get(c.columnId) ?? '';
    return DONE.test(col) ? 'done' : NOW.test(col) || FEEDBACK.test(col) || (row.start <= today && today <= row.last) ? 'doing' : 'todo';
  };
}
const cents = (n: number) => Math.round(n * 100) / 100;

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

/**
 * The plan of `board` in `ws`, in `lang`, made on `today` (YYYY-MM-DD): what the Document view and its share show.
 * `prices`: the price and payments section (the workspace's rate and payment split); off, no hours or euro at all.
 */
export function plan(ws: { name: string; hoursADay?: number; rate?: number; payments?: number[] }, board: Board, options: { today: string; lang: Lang; prices?: boolean }): Plan {
  const T = PLAN_TEXT[options.lang];
  const start = startOf(board, options.today);
  const rows = boardSchedule(board, start, hoursADay(ws));
  const when = new Map(rows.map((r) => [r.card.id, r]));
  const cards = board.columns.flatMap((col) => cardsIn(board, col.id));
  const labelOf = (id: string) => board.labels.find((l) => l.id === id);
  const activity = (c: Card): PlanActivity => ({
    id: c.id, title: titleOf(c), text: short(c.description, 600), steps: c.checklists.flatMap((l) => l.items.map((i) => noDash(i.text))),
    ...(when.has(c.id) && { days: when.get(c.id)!.days, start: when.get(c.id)!.start, last: when.get(c.id)!.last }), ...(c.who && { who: noDash(c.who) }),
  });
  const billed = cards.filter(isBilled);
  // Whose card is whose: proposal.ts clientsOf, the same rule as the proposal and the Gantt.
  const isClients = clientsOf(board);
  const ours = (c: Card) => !isClients(c);
  const groups = phasesOf(board, cards.filter(ours), when);
  const nameOf = (g: { label?: Label }) => (g.label ? noDash(g.label.name) : T.other);
  const phases: Plan['phases'] = groups.map((g) => ({
    name: nameOf(g), ...(g.label && { labelId: g.label.id, color: g.label.color }), ...(g.start && { start: g.start, last: g.last }), activities: g.cards.map(activity),
  }));
  const ideas: NonNullable<Plan['ideas']> = phasesOf(board, cards.filter((c) => c.idea?.trim()), when).map((g) => ({
    name: nameOf(g), ...(g.label && { color: g.label.color }), items: g.cards.map((c) => ({ title: titleOf(c), idea: noDash(c.idea!.trim()).slice(0, 1000) })),
  }));
  const named = groups.filter((g) => g.label).map((g) => noDash(g.label!.name));
  // Milestones: each phase's last day, then the cards named or labelled so, all by date (undated last).
  const milestones: Plan['milestones'] = [
    ...phases.flatMap((f) => (f.labelId && f.last ? [{ title: f.name, date: f.last, end: true as const }] : [])),
    ...cards.filter((c) => isMilestone(c, labelOf)).map((c) => ({ title: titleOf(c), ...((when.get(c.id)?.last ?? c.due) && { date: when.get(c.id)?.last ?? c.due }) })),
  ].sort((x, y) => byDay(x.date, y.date));
  // Next steps: what should have started and has not (late), what is under way now, then what starts first from today on.
  const column = (c: Card) => board.columns.find((col) => col.id === c.columnId)?.name.trim() ?? '';
  const step = (c: Card, mark: { now?: true; late?: true } = {}) => ({ title: titleOf(c), ...(when.has(c.id) && { start: when.get(c.id)!.start, last: when.get(c.id)!.last }), ...mark });
  const doing = cards.filter((c) => NOW.test(column(c)));
  const waiting = rows.filter((r) => !NOW.test(column(r.card)) && !DONE.test(column(r.card)));
  const late = waiting.filter((r) => r.start < options.today), ahead = waiting.filter((r) => r.start >= options.today);
  const first = ahead.reduce<string | undefined>((a, r) => (!a || r.start < a ? r.start : a), undefined);
  // At most 8 lines; late work takes at most 4 of them, so what is under way always shows too.
  const next = [...late.slice(0, 4).map((r) => step(r.card, { late: true })), ...doing.map((c) => step(c, { now: true })), ...ahead.filter((r) => r.start === first).map((r) => step(r.card))].slice(0, 8);
  const rate = ws.rate ?? 0, shares = ws.payments ?? [];
  const hours = cents(billed.reduce((n, c) => n + c.hours!, 0)), total = cents(hours * rate);
  return {
    kind: 'plan', v: 1, lang: options.lang, client: noDash(ws.name), board: noDash(board.name), date: options.today, start,
    end: rows.reduce<string | undefined>((a, t) => (!a || t.last > a ? t.last : a), undefined),
    phases,
    yours: phasesOf(board, cards.filter((c) => !ours(c)), when).flatMap((g) => g.cards.map(activity)),
    ...(ideas.length > 0 && { ideas }),
    questions: cards.filter((c) => !DONE.test(column(c))).flatMap((c): Plan['questions'] => (c.labelIds.some((id) => isResearch(labelOf(id))) ? [{ title: titleOf(c), why: 'research' as const }]
      : daysOf(c, hoursADay(ws)) !== undefined ? [] : [{ title: titleOf(c), why: 'days' as const }])),
    about: noDash(board.description?.trim() || T.about(noDash(board.name), noDash(ws.name), named)),
    milestones, next,
    ...(options.prices && {
      price: {
        rate, hours, total,
        phases: phasesOf(board, billed, when).map((g) => { const h = cents(g.cards.reduce((n, c) => n + c.hours!, 0)); return { name: nameOf(g), hours: h, euro: cents(h * rate) }; }),
        payments: shares.length && Math.abs(shares.reduce((a, b) => a + b, 0) - 100) < 1e-9
          ? split(total, shares).map((e, i) => ({ share: shares[i], when: shares.length === 3 ? T.moments[i] : T.instalment(i + 1), euro: e }))
          : [],
      },
    }),
  };
}

/**
 * A plan said in `lang`: what the client's language switch shows (src/share.ts shareIn). Everything a plan says is
 * written when it is drawn (PLAN_TEXT, by its `lang`), but for the four sentences plan() writes into it: the group of
 * cards with no phase, the lines of the payments, and the description it writes when the board has none. Those are
 * said again in `lang`; what a person wrote (titles, descriptions, steps, phase names) stays as written.
 */
export function planIn(p: Plan, lang: Lang): Plan {
  if (p.lang === lang) return p;
  const F = PLAN_TEXT[p.lang], T = PLAN_TEXT[lang];
  const phase = (n: string) => (n === F.other ? T.other : n);
  const named = p.phases.map((f) => f.name).filter((n) => n !== F.other);
  const moment = (w: string) => {
    const i = (F.moments as readonly string[]).indexOf(w);
    if (i >= 0) return T.moments[i];
    for (let n = 1; n <= 12; n++) if (w === F.instalment(n)) return T.instalment(n);
    return w;
  };
  return {
    ...p, lang,
    phases: p.phases.map((f) => ({ ...f, name: phase(f.name) })),
    ...(p.ideas && { ideas: p.ideas.map((g) => ({ ...g, name: phase(g.name) })) }),
    about: p.about === noDash(F.about(p.board, p.client, named)) ? noDash(T.about(p.board, p.client, named)) : p.about,
    ...(p.price && { price: { ...p.price, phases: p.price.phases.map((f) => ({ ...f, name: phase(f.name) })), payments: p.price.payments.map((x) => ({ ...x, when: moment(x.when) })) } }),
  };
}

// ---------- The plan from a link (src/share.ts decodeShare) ----------

const C = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined);
const act = (x: unknown): PlanActivity => {
  const o = O(x);
  const start = D(o.start), last = D(o.last), days = N(o.days);
  return {
    title: S(o.title, 500), text: S(o.text, 2000), steps: A(o.steps).map((t) => S(t, 500)),
    ...(days > 0 && { days }), ...(start && last && start <= last && { start, last }), ...(S(o.who, 120) && { who: S(o.who, 120) }), ...refOf(o),
  };
};
/** A plan from a link, checked: anyone can write a link, so only the fields above, of the right kind, come through. */
export function checkPlan(raw: unknown): Plan {
  const r = O(raw);
  if (r.v !== 1 || !D(r.start)) throw new Error('Not a Buildplan plan.');
  const p = O(r.price);
  const day = (o: Record<string, unknown>) => (D(o.date) ? { date: D(o.date) } : {});
  return {
    kind: 'plan', v: 1, lang: r.lang === 'it' ? 'it' : 'en', client: S(r.client, 200), board: S(r.board, 200), date: D(r.date), start: D(r.start), ...(D(r.end) >= D(r.start) && { end: D(r.end) }),
    phases: A(r.phases).map((x) => {
      const o = O(x);
      const color = C(o.color), start = D(o.start), last = D(o.last);
      return { name: S(o.name, 200), ...(color && { color }), ...(start && last && start <= last && { start, last }), activities: A(o.activities).map(act) };
    }),
    yours: A(r.yours).map(act),
    ...(A(r.ideas).length > 0 && {
      ideas: A(r.ideas).map((x) => {
        const o = O(x), color = C(o.color);
        return { name: S(o.name, 200), ...(color && { color }), items: A(o.items).map((y) => { const i = O(y); return { title: S(i.title, 500), idea: S(i.idea, 1000) }; }) };
      }),
    }),
    questions: A(r.questions).map((x) => { const o = O(x); return { title: S(o.title, 500), why: o.why === 'research' ? 'research' as const : 'days' as const }; }),
    about: S(r.about, 1200),
    milestones: A(r.milestones).map((x) => { const o = O(x); return { title: S(o.title, 500), ...day(o), ...(o.end === true && { end: true as const }) }; }),
    next: A(r.next).map((x) => {
      const o = O(x), start = D(o.start), last = D(o.last);
      return { title: S(o.title, 500), ...(start && last && start <= last && { start, last }), ...(o.now === true && { now: true as const }), ...(o.late === true && o.now !== true && { late: true as const }) };
    }),
    ...(O(r.price) === r.price && {
      price: {
        rate: N(p.rate), hours: N(p.hours), total: N(p.total),
        phases: A(p.phases).map((x) => { const o = O(x); return { name: S(o.name, 200), hours: N(o.hours), euro: N(o.euro) }; }),
        payments: A(p.payments).map((x) => { const o = O(x); return { share: N(o.share), when: S(o.when, 200), euro: N(o.euro) }; }),
      },
    }),
  };
}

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
export function activityOps(b: Board, labelId: string | undefined, a: { title: string; hours?: number; days?: number }, today: string, perDay: number, wait = true): Op[] {
  if (!b.columns.length) throw new Error('This board has no column: add one in the Kanban, then the activity.');
  const id = newId();
  const phases = b.labels.filter((l) => l.group === 'phase');
  const label = phases.find((l) => l.id === labelId);
  const before = label ? phases.slice(0, phases.indexOf(label) + 1) : [];
  const isClients = clientsOf(b);
  const inPhase = (ls: typeof phases) => (c: Card) => !isClients(c) && (label ? c.labelIds.some((x) => ls.some((l) => l.id === x)) : !c.labelIds.some((x) => phases.some((l) => l.id === x)));
  const rows = boardSchedule(b, startOf(b, today), perDay);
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
