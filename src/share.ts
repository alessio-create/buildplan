// Share any view (docs/plan.md, phases 12 and 15): what goes to the client, built once from the board as a Share, then
// sent by one of the outputs (Proposal.tsx ShareDialog: PDF, page, link; online, server/shares.ts). A Share is one view
// of a kind (plan, Gantt, board, Dashboard; the proposal only from older links and online shares), or a bundle of
// several views the client switches between by tabs. Each kind is worked out here or beside its view in one pure
// function and checked on the way back in from a link or an online file by its own sanitizer, inside a bundle too:
// anyone can write a link. Never in any kind: comments, activity, attachments (a proposal's covers apart, never in a
// link), notes after a description's first paragraph. Hours and prices only in the proposal, and in the plan when its
// Prices is on. Tested in share.test.ts.
import { cardsIn, daysOf, hoursADay, labelsOf, type Board, type View, type Workspace } from './model.ts';
import { A, C, D, N, O, S, boardSchedule, checkProposal, clientsOf, noDash, packLink, proposal, unpackLink, type Proposal } from './proposal.ts';
import { PLAN_TEXT, checkPlan, phasesOf, plan, planIn, progressOf, type Lang, type Plan } from './plan.ts';
import { autoTitle, tileData } from './dashboard.ts';
import { shareContact, type ShareContact } from './contact.ts';
import { checkReplies, refOf, type Reply } from './talk.ts';

export type ShareKind = Share['kind'];
/** The kind of one view: what a bundle holds. */
export type ViewKind = ViewShare['kind'];
/** What the Share dialog sends, in its order. The proposal left Share (phase 15): its old links and online shares still open. */
export const SEND = ['plan', 'board', 'gantt', 'dashboard'] as const satisfies ViewKind[];

/**
 * What every shared page starts with: whose, what, made when (YYYY-MM-DD); since phase 18 how the client reaches the
 * workspace's owner (src/contact.ts), on every kind and the bundle, none when the workspace has no contact. Since phase
 * 19 an online share's replies to the client (src/talk.ts), on the share itself (a bundle's, not its views').
 */
interface Head { v: 1; client: string; board: string; date: string; contact?: ShareContact; replies?: Reply[] }

/** The Gantt: the cards with days as bars, by phase in the order the work happens. No hours, no people. */
export interface GanttShare extends Head {
  kind: 'gantt';
  start: string;               // when the work starts
  end?: string;                // the last working day of the last bar
  /** `id`: the card's, only while built (linkData drops it); `ref`: an online share's opaque ref for comments (src/talk.ts). */
  phases: { name: string; color?: string; bars: { title: string; start: string; last: string; days: number; yours: boolean; done?: boolean; id?: string; ref?: string }[] }[]; // done: its column is a done one (plan.ts progressOf); none in a link from before
  /** How many cards have no days: not drawn. */
  undated: number;
}

/** The Kanban: columns with their cards' titles, labels, due dates and checklist counts. Nothing else of a card. */
export interface BoardShare extends Head {
  kind: 'board';
  columns: { name: string; color: string; cards: { title: string; labels: { name: string; color: string }[]; due?: string; done?: number; items?: number; id?: string; ref?: string }[] }[];
}

/**
 * A Dashboard view's tiles as they are now, for every card. Only the tiles that count cards or checklist items: a tile
 * of hours or euro stays out (`left` says how many), as hours and prices go only in a proposal.
 */
export interface DashboardShare extends Head {
  kind: 'dashboard';
  view: string;                // the view's name
  cards: number;               // the cards it counts: every card (an online share made before phase 16: its old filter's)
  tiles: { title: string; kind: 'pie' | 'bar' | 'total' | 'progress'; total: number; done: number; items: number; slices: { name: string; color: string; value: number }[] }[];
  left: number;
}

/** One view a share sends: one of these, told apart by `kind`. */
export type ViewShare = Plan | Proposal | GanttShare | BoardShare | DashboardShare;
/** Several views in one share (at most one of each kind, in the Share dialog's order): the client picks one by its tab. */
export interface BundleShare extends Head { kind: 'bundle'; views: ViewShare[] }
/** What a share sends: one view, or a bundle. Built once (buildViews); every output reads the same one. */
export type Share = ViewShare | BundleShare;

export interface ShareOptions {
  today: string;               // YYYY-MM-DD
  start: string;               // the board's start (proposal.ts startOf)
  lang: Lang;                  // the plan's
  withBoard: boolean;          // the proposal's board section
  covers?: Record<string, string>; // the proposal's card covers, as data URLs
  dashboard?: View;            // the Dashboard view whose tiles go
  /** Every card counts: a share is never filtered. Only an online share made before phase 16 passes its Dashboard's old filter (server/shares.ts). */
  dashboardFilter?: View['filter'];
  prices?: boolean;            // the plan's price and payments section
}

/** What a client gets of `kinds`: the one view, or a bundle of them in the Share dialog's order (one of each kind). */
export function buildViews(kinds: readonly ViewKind[], ws: Workspace, board: Board, o: ShareOptions): Share {
  const picked = [...new Set(kinds)].sort((x, y) => ORDER.indexOf(x) - ORDER.indexOf(y));
  if (!picked.length) throw new Error('Pick at least one view to share.');
  if (picked.length === 1) return buildShare(picked[0], ws, board, o);
  const contact = shareContact(ws.contact);
  return { kind: 'bundle', v: 1, client: noDash(ws.name), board: noDash(board.name), date: o.today, ...(contact && { contact }), views: picked.map((k) => buildShare(k, ws, board, o)) };
}
const ORDER: ViewKind[] = [...SEND, 'proposal'];

/** The share of `kind` for `board` of `ws`, with the workspace's contact when it has one. */
export function buildShare(kind: ViewKind, ws: Workspace, board: Board, o: ShareOptions): ViewShare {
  const contact = shareContact(ws.contact);
  const v = viewOf(kind, ws, board, o);
  return contact ? { ...v, contact } : v;
}
function viewOf(kind: ViewKind, ws: Workspace, board: Board, o: ShareOptions): ViewShare {
  const head = { v: 1 as const, client: noDash(ws.name), board: noDash(board.name), date: o.today };
  const cards = board.columns.flatMap((col) => cardsIn(board, col.id));
  switch (kind) {
    case 'plan': return plan(ws, board, { today: o.today, lang: o.lang, prices: o.prices });
    case 'proposal': return proposal(ws, board, { start: o.start, withBoard: o.withBoard, today: o.today, covers: o.covers });
    case 'gantt': {
      const rows = boardSchedule(board, o.start, hoursADay(ws));
      const when = new Map(rows.map((r) => [r.card.id, r]));
      const groups = phasesOf(board, rows.map((r) => r.card), when);
      const isClients = clientsOf(board), progress = progressOf(board);
      return {
        kind, ...head, start: o.start, ...(rows.length > 0 && { end: rows.reduce((a, r) => (r.last > a ? r.last : a), rows[0].last) }),
        phases: groups.map((g) => ({
          name: g.label ? noDash(g.label.name) : groups.length > 1 ? 'No phase' : 'Activities', ...(g.label && { color: g.label.color }),
          bars: g.cards.map((c) => ({ id: c.id, title: noDash(c.title), start: when.get(c.id)!.start, last: when.get(c.id)!.last, days: when.get(c.id)!.days, yours: isClients(c), done: progress(c, when.get(c.id)!, o.today) === 'done' })),
        })),
        undated: cards.filter((c) => daysOf(c, hoursADay(ws)) === undefined).length,
      };
    }
    case 'board': return {
      kind, ...head,
      columns: board.columns.map((col) => ({
        name: noDash(col.name), color: col.color,
        cards: cardsIn(board, col.id).map((c) => {
          const items = c.checklists.flatMap((l) => l.items);
          return {
            id: c.id, title: noDash(c.title), labels: labelsOf(board, c.labelIds).map((l) => ({ name: noDash(l.name), color: l.color })),
            ...(c.due && { due: c.due }), ...(items.length > 0 && { done: items.filter((i) => i.done).length, items: items.length }),
          };
        }),
      })),
    };
    case 'dashboard': {
      const v = o.dashboard;
      if (!v || v.type !== 'dashboard') throw new Error('This board has no Dashboard view.');
      const tiles = v.widgets ?? [];
      const f = o.dashboardFilter ?? {};
      // Never people, never hours or euro: a tile by person is left out; a progress tile sends only its done and items,
      // whatever measure or grouping it kept from before it was switched to Progress.
      const counted = tiles.filter((w) => w.kind === 'progress' || (w.measure === 'cards' && w.by !== 'who'));
      return {
        kind, ...head, view: noDash(v.name), cards: tileData(board, ws.rate, { by: 'column', measure: 'cards' }, f, o.today).cards,
        tiles: counted.map((w) => {
          const title = noDash(w.title ?? autoTitle(w));
          if (w.kind === 'progress') {
            const d = tileData(board, 0, { by: 'column', measure: 'cards' }, f, o.today);
            return { title, kind: w.kind, total: 0, done: d.done, items: d.items, slices: [] };
          }
          const d = tileData(board, 0, w, f, o.today);
          return { title, kind: w.kind, total: d.total, done: d.done, items: d.items, slices: d.slices.map((s) => ({ name: noDash(s.name), color: s.color, value: s.value })) };
        }),
        left: tiles.length - counted.length,
      };
    }
  }
}

// ---------- The link: #share=<the share, packed>; the older #proposal= and #plan= still open ----------

/** The share as it leaves this computer, in a link or online: a proposal without its covers (images make a link too long), no card ids. */
export function linkData<T extends Share>(s: T): T;
export function linkData(s: Share): Share {
  if (s.kind === 'bundle') return { ...s, views: s.views.map((v) => linkData(v)) };
  if (s.kind === 'proposal') return { ...s, columns: s.columns?.map((c) => ({ ...c, cards: c.cards.map(({ cover: _, ...k }) => k) })) };
  if (s.kind === 'plan') return { ...s, phases: s.phases.map(({ labelId: _, ...f }) => ({ ...f, activities: f.activities.map(({ id: _, ...a }) => a) })), yours: s.yours.map(({ id: _, ...a }) => a) };
  if (s.kind === 'gantt') return { ...s, phases: s.phases.map((f) => ({ ...f, bars: f.bars.map(({ id: _, ...b }) => b) })) };
  if (s.kind === 'board') return { ...s, columns: s.columns.map((c) => ({ ...c, cards: c.cards.map(({ id: _, ...k }) => k) })) };
  return s;
}
/** The share as the text after #share=. */
export const encodeShare = (s: Share): Promise<string> => packLink(linkData(s));

const head = (r: Record<string, unknown>) => ({ v: 1 as const, client: S(r.client, 200), board: S(r.board, 200), date: D(r.date) });
const label = (x: unknown) => { const l = O(x); return { name: S(l.name, 120), color: C(l.color) }; };

export function checkGantt(raw: unknown): GanttShare {
  const r = O(raw);
  if (r.v !== 1 || !D(r.start)) throw new Error('Not a Buildplan timeline.');
  return {
    kind: 'gantt', ...head(r), start: D(r.start), ...(D(r.end) >= D(r.start) && { end: D(r.end) }),
    phases: A(r.phases).map((x) => {
      const o = O(x);
      const color = typeof o.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(o.color) ? o.color : undefined;
      return {
        name: S(o.name, 200), ...(color && { color }),
        bars: A(o.bars).map((y) => { const b = O(y); return { title: S(b.title, 500), start: D(b.start), last: D(b.last), days: N(b.days), yours: b.yours === true, ...(typeof b.done === 'boolean' && { done: b.done }), ...refOf(b) }; })
          .filter((b) => b.start && b.last && b.start <= b.last),
      };
    }),
    undated: N(r.undated),
  };
}

export function checkBoard(raw: unknown): BoardShare {
  const r = O(raw);
  if (r.v !== 1) throw new Error('Not a Buildplan board.');
  return {
    kind: 'board', ...head(r),
    columns: A(r.columns).map((x) => {
      const o = O(x);
      return {
        name: S(o.name, 200), color: C(o.color),
        cards: A(o.cards).map((y) => {
          const k = O(y);
          const items = N(k.items), done = Math.min(N(k.done), items);
          return { title: S(k.title, 500), labels: A(k.labels).map(label), ...(D(k.due) && { due: D(k.due) }), ...(items > 0 && { done, items }), ...refOf(k) };
        }),
      };
    }),
  };
}

export function checkDashboard(raw: unknown): DashboardShare {
  const r = O(raw);
  if (r.v !== 1) throw new Error('Not a Buildplan dashboard.');
  const kinds = ['pie', 'bar', 'total', 'progress'] as const;
  return {
    kind: 'dashboard', ...head(r), view: S(r.view, 200), cards: N(r.cards),
    tiles: A(r.tiles).map((x) => {
      const t = O(x);
      const items = Math.max(0, N(t.items));
      return {
        title: S(t.title, 200), kind: kinds.find((k) => k === t.kind) ?? 'total', total: Math.max(0, N(t.total)), done: Math.min(Math.max(0, N(t.done)), items), items,
        slices: A(t.slices).map((y) => { const s = O(y); return { name: S(s.name, 200), color: C(s.color), value: Math.max(0, N(s.value)) }; }).filter((s) => s.value > 0),
      };
    }),
    left: N(r.left),
  };
}

/**
 * A bundle: its views each checked by its own kind's sanitizer (a plan, a Gantt, a board, a Dashboard: never a proposal
 * or a bundle inside one), one of each kind, at most four; a view that fails its check is left out; none left, refused.
 */
export function checkBundle(raw: unknown): BundleShare {
  const r = O(raw);
  if (r.v !== 1) throw new Error('Not a Buildplan share.');
  const views: ViewShare[] = [];
  for (const x of A(r.views).slice(0, SEND.length)) {
    const kind = O(x).kind;
    if (!SEND.some((k) => k === kind) || views.some((v) => v.kind === kind)) continue;
    try { views.push(CHECK[kind as ViewKind](x) as ViewShare); } catch { /* a view that is not one: left out */ }
  }
  if (!views.length) throw new Error('Not a Buildplan share.');
  return { kind: 'bundle', ...head(r), views };
}

/** One sanitizer per kind: only its fields, of the right type, come through; then the contact and the replies, checked again. */
const KIND: Record<ShareKind, (raw: unknown) => Share> = { plan: checkPlan, proposal: checkProposal, gantt: checkGantt, board: checkBoard, dashboard: checkDashboard, bundle: checkBundle };
const CHECK = Object.fromEntries(Object.entries(KIND).map(([k, check]) => [k, (raw: unknown) => {
  const s = check(raw), contact = shareContact(O(raw).contact), replies = checkReplies(O(raw).replies);
  return { ...s, ...(contact && { contact }), ...(replies.length > 0 && { replies }) };
}])) as typeof KIND;
/** A share from an online file (src/online.ts), checked by the sanitizer of the kind it says. */
export function checkShare(raw: unknown): Share {
  const kind = O(raw).kind;
  if (typeof kind !== 'string' || !Object.hasOwn(CHECK, kind)) throw new Error('Not a Buildplan share.');
  return CHECK[kind as ShareKind](raw);
}

/** Is this address's hash a share link: #share=, or an older #proposal= or #plan=? */
export const isShareLink = (hash: string) => /^#(share|proposal|plan)=/.test(hash);

/** The view a bundle's link opens on, after &v= (the client's last tab): "plan", "board", "gantt" or "dashboard". */
export const viewInHash = (hash: string) => /[#&]v=([a-z]{1,24})(?:&|$)/.exec(hash)?.[1];

/** The share in a link's hash, checked. An older #proposal= or #plan= link carries no kind: its name says it. A &v= after it is the tab. */
export async function decodeShare(hash: string, cap = 1 << 20): Promise<Share> {
  const m = /^#(share|proposal|plan)=([A-Za-z0-9_-]*)(?:&v=[a-z]{1,24})?$/.exec(hash);
  if (!m) throw new Error('Not a Buildplan link.');
  const raw = await unpackLink(m[2], cap);
  const kind = m[1] === 'share' ? O(raw).kind : m[1];
  if (typeof kind !== 'string' || !Object.hasOwn(CHECK, kind)) throw new Error('Not a Buildplan link.');
  return CHECK[kind as ShareKind](raw);
}

// ---------- The client's language switch: every share in English or Italian ----------

const steps = (done: number, items: number, lang: Lang) => (lang === 'it' ? `${done} di ${items}` : `${done} of ${items}`);
/** Every sentence the Gantt, the board and the Dashboard say on the client's page, English and Italian. No em dash. */
export const SHARE_TEXT = {
  en: {
    for: 'For', start: 'Start', delivery: 'Delivery', activities: 'Activities', cards: 'Cards', columns: 'Columns', view: 'View',
    stepsDone: 'Steps done', noneYet: 'None yet', of: (d: number, n: number) => steps(d, n, 'en'),
    overTime: 'The work over time', noLength: 'No activity has its length yet.',
    undated: (n: number) => (n === 1 ? '1 activity has no dates yet: it is not on the timeline.' : `${n} activities have no dates yet: they are not on the timeline.`),
    timelineFoot: 'Timeline prepared with Buildplan.', boardLead: 'The work as it is organised today, column by column.', boardFoot: 'Board shared from Buildplan.',
    due: (d: string) => `Due ${d}`, cardSteps: (d: number, n: number) => `${d} of ${n} steps done`,
    tileSteps: (d: number, n: number) => `${d} of ${n === 1 ? '1 step' : `${n} steps`} done`, noItems: 'No checklist items yet.',
    card: (n: number) => (n === 1 ? 'card' : 'cards'), noCards: 'No cards here yet.', noTiles: 'This view has no tile of cards or checklist items to share.',
    dashboardFoot: 'Dashboard shared from Buildplan.', language: 'Language',
  },
  it: {
    for: 'Per', start: 'Inizio', delivery: 'Consegna', activities: 'Attività', cards: 'Card', columns: 'Colonne', view: 'Vista',
    stepsDone: 'Passaggi fatti', noneYet: 'Ancora nessuno', of: (d: number, n: number) => steps(d, n, 'it'),
    overTime: 'Il lavoro nel tempo', noLength: 'Nessuna attività ha ancora la sua durata.',
    undated: (n: number) => (n === 1 ? '1 attività non ha ancora le date: non è nei tempi.' : `${n} attività non hanno ancora le date: non sono nei tempi.`),
    timelineFoot: 'Tempi preparati con Buildplan.', boardLead: 'Il lavoro com\'è organizzato oggi, colonna per colonna.', boardFoot: 'Board condivisa da Buildplan.',
    due: (d: string) => `Scadenza ${d}`, cardSteps: (d: number, n: number) => (n === 1 ? `${d} di 1 passaggio fatto` : `${d} di ${n} passaggi fatti`),
    tileSteps: (d: number, n: number) => (n === 1 ? `${d} di 1 passaggio fatto` : `${d} di ${n} passaggi fatti`), noItems: 'Ancora nessuna voce nelle checklist.',
    card: (_n: number) => 'card', noCards: 'Ancora nessuna card qui.', noTiles: 'Questa vista non ha riquadri di card o di checklist da condividere.',
    dashboardFoot: 'Dashboard condivisa da Buildplan.', language: 'Lingua',
  },
} as const;

/**
 * The words Buildplan itself writes into a Gantt or a Dashboard share (never a person's): the group of cards with no
 * phase, a tile with no title of its own, the slices of cards with no label, no person or no due date. English as built,
 * and their Italian. A person's own title that happens to be one of these is said in Italian too: a risk taken knowingly.
 */
const BUILT: [string, string][] = [
  ['No phase', 'Senza fase'], ['Activities', 'Attività'], ['Checklist progress', 'Avanzamento delle checklist'], ['Total cards', 'Totale card'],
  ['Cards per column', 'Card per colonna'], ['Cards per priority', 'Card per priorità'], ['Cards per type', 'Card per tipo'], ['Cards per phase', 'Card per fase'],
  ['Cards per due week', 'Card per settimana di scadenza'], ['No priority', 'Senza priorità'], ['No type', 'Senza tipo'], ['Unassigned', 'Non assegnate'],
  ['Overdue', 'Scadute'], ['This week', 'Questa settimana'], ['Next week', 'Settimana prossima'], ['Later', 'Più avanti'], ['No due date', 'Senza scadenza'],
];
const built = (t: string, lang: Lang) => (lang === 'it' ? BUILT.find(([en]) => en === t)?.[1] ?? t : BUILT.find(([, it]) => it === t)?.[0] ?? t);

/**
 * A share said in `lang`: what the page shows when the client switches language. Only the words Buildplan wrote change
 * (planIn, BUILT); what a person wrote (titles, column and label names, descriptions) stays as written. A proposal is
 * Italian only, as it always was.
 */
export function shareIn<T extends Share>(s: T, lang: Lang): T;
export function shareIn(s: Share, lang: Lang): Share {
  switch (s.kind) {
    case 'bundle': return { ...s, views: s.views.map((v) => shareIn(v, lang)) };
    case 'plan': return planIn(s, lang);
    case 'gantt': return { ...s, phases: s.phases.map((f) => ({ ...f, name: built(f.name, lang) })) };
    case 'dashboard': return { ...s, tiles: s.tiles.map((t) => ({ ...t, title: built(t.title, lang), slices: t.slices.map((x) => ({ ...x, name: built(x.name, lang) })) })) };
    default: return s;
  }
}
/** Can the client switch this share's language: every kind but the old proposal, which is Italian only. */
export const canSwitch = (s: Share): boolean => (s.kind === 'bundle' ? s.views.every(canSwitch) : s.kind !== 'proposal');
/** The language its owner picked, when the share says one: a plan's (a bundle: its plan's). The other kinds say none. */
export const pickedLang = (s: Share): Lang | undefined => (s.kind === 'bundle' ? s.views.map(pickedLang).find(Boolean) : s.kind === 'plan' ? s.lang : s.kind === 'proposal' ? 'it' : undefined);

// ---------- Its page: language, title, file name ----------

/** The page's language: the proposal is Italian, the plan its own, the rest English; a bundle its plan's, if it has one. */
export const shareLang = (s: Share): Lang => (s.kind === 'bundle' ? shareLang(s.views.find((v) => v.kind === 'plan') ?? s.views[0])
  : s.kind === 'proposal' ? 'it' : s.kind === 'plan' ? s.lang : 'en');
/**
 * What the page is called, as its eyebrow (and a bundle's tab) says it; a bundle: its views' names, "Plan + Board".
 * In `lang` when the client switched language; else each view in its own (a plan's, English for the rest).
 */
export const shareName = (s: Share, lang?: Lang): string => {
  if (s.kind === 'bundle') return s.views.map((v) => shareName(v, lang)).join(' + ');
  if (s.kind === 'proposal') return 'Proposta';
  const l = lang ?? (s.kind === 'plan' ? s.lang : 'en');
  return s.kind === 'plan' ? PLAN_TEXT[l].eyebrow : ({ gantt: l === 'it' ? 'Tempi' : 'Timeline', board: 'Board', dashboard: 'Dashboard' })[s.kind];
};
/** The page's title: "Timeline · App prenotazioni · Studio Rossi". */
export const shareTitle = (s: Share, lang?: Lang) => `${shareName(s, lang)} · ${s.board} · ${s.client}`;
const slugWord = (s: Share): string => (s.kind === 'bundle' ? s.views.map(slugWord).join('-')
  : s.kind === 'proposal' ? 'proposta' : s.kind === 'plan' ? (s.lang === 'it' ? 'piano' : 'plan') : s.kind === 'gantt' ? 'timeline' : s.kind);
/** The page's file name: "proposta-<board>", "plan-<board>" or "piano-<board>", "timeline-", "board-", "dashboard-"; a bundle "plan-board-<board>". */
export const shareSlug = (s: Share) => `${slugWord(s)}-${(s.board || 'buildplan').normalize('NFD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s_-]+/g, '-').slice(0, 60) || 'buildplan'}`;
