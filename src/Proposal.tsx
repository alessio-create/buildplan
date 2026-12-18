// Share any view (docs/plan.md, phases 8 and 12). The Share dialog picks what goes (src/share.ts Share: the plan, the
// proposal, the Gantt, the board, a Dashboard), builds it once, draws it on the client's sheet (proposal.css) and sends it
// by one of the outputs: the PDF (printed from a page of its own, so nothing of the app comes along), the downloaded page
// (its HTML and CSS, no script, no request), the link (#share=, opened by SharePage; the older #proposal= and #plan= too)
// or an online share that follows the board (OnlineShares, server/shares.ts; the page that opens it is src/viewer.tsx).
// ProposalView draws a proposal, in Italian; the plan's PlanView is in Plan.tsx; the other kinds are drawn here.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { ChartGantt, ChartPie, Columns3, Copy, Download, ExternalLink, FileText, Globe, Link2, Receipt, RefreshCw, X } from 'lucide-react';
import { StartDate, asModal } from './Bar.tsx';
import { api, fileUrl, online } from './boards.ts';
import type { OnlineEntry } from './online.ts';
import { daysOf, hoursADay, isImage, type Attachment, type Board, type Op, type View, type Workspace } from './model.ts';
import { SHARE_BASE, WARRANTY, article, euro, longDate, num, startOf, type Proposal } from './proposal.ts';
import { PlanView } from './Plan.tsx';
import { PLAN_TEXT, dayText, type Lang } from './plan.ts';
import { shares } from './dashboard.ts';
import {
  buildShare, decodeShare, encodeShare, shareLang, shareSlug, shareTitle, type BoardShare, type DashboardShare, type GanttShare, type Share, type ShareKind,
} from './share.ts';
import './proposal.css';
import css from './proposal.css?inline';
import interUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import monoUrl from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';

const DAY = 86400000;
const dayN = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "20 Jan 2027" */
const dueDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Bar = { title: string; start: string; last: string; yours: boolean };
/** A timeline: a label and a bar per card on one scale, in groups (a phase's name over its bars; none for the proposal's one). */
function Gantt({ groups, lang }: { groups: { name?: string; color?: string; bars: Bar[] }[]; lang: Lang }) {
  const rows = groups.flatMap((g) => g.bars);
  const from = Math.min(...rows.map((t) => dayN(t.start)));
  const span = Math.max(...rows.map((t) => dayN(t.last))) + 1 - from;
  const at = (n: number) => `${((n - from) / span) * 100}%`;
  // The Mondays on the way, at most seven named.
  const mondays: number[] = [];
  for (let n = from; n < from + span; n++) if (new Date(n * DAY).getUTCDay() === 1) mondays.push(n);
  const step = Math.ceil(mondays.length / 7);
  const ticks = mondays.filter((_, i) => i % step === 0).filter((n) => (n - from) / span < 0.92);
  const any = (yours: boolean) => rows.some((t) => t.yours === yours);
  const T = lang === 'it' ? { ours: 'Lavoro nostro', yours: 'A cura vostra' } : { ours: 'Our work', yours: 'Your activities' };
  return (
    <div className="pp-gantt">
      <div className="pp-g-row pp-g-axisrow"><span /><div className="pp-g-axis">
        {ticks.map((n) => <span key={n} style={{ left: at(n) }}>{short(new Date(n * DAY).toISOString())}</span>)}
      </div></div>
      {groups.map((g, i) => (
        <div key={i} className="pp-g-group" style={g.color ? { '--a': g.color } as CSSProperties : undefined}>
          {g.name && <p className="pp-g-phase">{g.color && <i aria-hidden="true" />}{g.name}</p>}
          {g.bars.map((t, j) => (
            <div key={j} className="pp-g-row">
              <span title={t.title}>{t.title}</span>
              <div className="pp-g-track" title={`${dayText(t.start, lang)} - ${dayText(t.last, lang)}`}>
                <i className={`pp-g-bar${t.yours ? ' yours' : ''}`} style={{ left: at(dayN(t.start)), width: `${((dayN(t.last) + 1 - dayN(t.start)) / span) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      ))}
      {any(true) && (
        <p className="pp-g-legend">{any(false) && <span><i />{T.ours}</span>}<span><i className="yours" />{T.yours}</span></p>
      )}
    </div>
  );
}

type Column = { name: string; color: string; cards: { title: string; labels: { name: string; color: string }[]; cover?: string; due?: string; done?: number; items?: number }[] };
/** A board read-only: its columns side by side, each card with its labels (and in a board share its due date and checklist count). */
function Columns({ cols }: { cols: Column[] }) {
  return (
    <div className="pp-board">
      {cols.map((c, i) => (
        <div key={i} className="pp-col" style={{ '--a': c.color } as CSSProperties}>
          <h3><i />{c.name}<small>{c.cards.length}</small></h3>
          {c.cards.map((k, j) => (
            <div key={j} className="pp-card">
              {k.cover && <img src={k.cover} alt="" />}
              <span>{k.title}</span>
              {k.labels.length > 0 && (
                <div className="pp-tags">{k.labels.map((l, n) => <span key={n} className="pp-tag" style={{ '--a': l.color } as CSSProperties}>{l.name}</span>)}</div>
              )}
              {(k.due || k.items) && (
                <p className="pp-card-meta">{k.due && <span>Due {dueDay(k.due)}</span>}{k.items ? <span>{k.done} of {k.items} steps done</span> : null}</p>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A proposal, read-only. Nothing in it can be edited or clicked. */
export function ProposalView({ p, ref }: { p: Proposal; ref?: Ref<HTMLElement> }) {
  const first = p.timeline.reduce((a, t) => (t.start < a ? t.start : a), p.timeline[0]?.start ?? p.start);
  return (
    <article className="pp" lang="it" ref={ref}>
      <header className="pp-head">
        <p className="pp-eyebrow">Proposta</p>
        <h1>{p.board}</h1>
        <p className="pp-meta">Per {p.client}{p.date && <> · {longDate(p.date)}</>}</p>
        <dl className="pp-figures">
          <div><dt>Prezzo</dt><dd>{euro(p.total)}</dd></div>
          <div><dt>Ore di lavoro</dt><dd>{num(p.hours)}</dd></div>
          <div><dt>Inizio</dt><dd>{longDate(first)}</dd></div>
          <div><dt>Consegna</dt><dd>{p.end ? longDate(p.end) : 'Da definire'}</dd></div>
        </dl>
      </header>

      <section className="pp-sec">
        <h2>Le fasi</h2>
        {p.phases.length ? (
          <ol className="pp-rows">
            {p.phases.map((f, i) => (
              <li key={i} className="pp-row">
                <span className="pp-n">{String(i + 1).padStart(2, '0')}</span>
                <div><b>{f.title}</b>{f.text && <p>{f.text}</p>}</div>
                <span className="pp-h">{num(f.hours)} h</span>
                <span className="pp-e">{euro(f.euro)}</span>
              </li>
            ))}
            <li className="pp-row pp-total"><span className="pp-n" /><div>Totale</div><span className="pp-h">{num(p.hours)} h</span><span className="pp-e">{euro(p.total)}</span></li>
          </ol>
        ) : <p className="pp-lead">Le fasi e le ore sono ancora da stimare.</p>}
        {p.yours.length > 0 && (
          <div className="pp-yours-block">
            <h3>A cura vostra</h3>
            <ul className="pp-yours">
              {p.yours.map((y, i) => <li key={i}><b>{y.title}</b>{y.text && <p>{y.text}</p>}</li>)}
            </ul>
            <p className="pp-note">Attività che restano a voi: non sono nel prezzo.</p>
          </div>
        )}
      </section>

      {p.timeline.length > 0 && (
        <section className="pp-sec">
          <h2>Tempi</h2>
          <p className="pp-lead">
            {article(first, 'Dal')}<b>{longDate(first)}</b>{p.end && <>, con la consegna prevista {article(p.end, 'il')}<b>{longDate(p.end)}</b></>}.
            I giorni sono lavorativi, dal lunedì al venerdì, festivi esclusi.
          </p>
          <Gantt groups={[{ bars: p.timeline }]} lang="it" />
        </section>
      )}

      <section className="pp-sec pp-sec-price">
        <h2>Prezzo e pagamenti</h2>
        <p className="pp-price"><b>{euro(p.total)}</b><span>{num(p.hours)} ore di lavoro stimate a {euro(p.rate)} l'ora</span></p>
        {p.payments.length > 0 && (
          <ol>
            {p.payments.map((x, i) => (
              <li key={i} className="pp-pay"><span className="pp-n">{num(x.share)}%</span><span>{cap(x.when)}</span><span className="pp-e">{euro(x.euro)}</span></li>
            ))}
          </ol>
        )}
        <ul className="pp-terms">
          <li>Importi al netto di IVA, se dovuta.</li>
          <li>{WARRANTY}</li>
        </ul>
      </section>

      {p.columns && p.columns.length > 0 && (
        <section className="pp-sec pp-sec-board">
          <h2>La board</h2>
          <p className="pp-lead">Il lavoro com'è organizzato oggi, colonna per colonna.</p>
          <Columns cols={p.columns} />
        </section>
      )}
      <footer className="pp-foot">Proposta preparata con Buildplan.</footer>
    </article>
  );
}

/** The head every English share starts with: what it is, the board, for whom and when, and its figures. */
function Head({ eyebrow, s, figures, children }: { eyebrow: string; s: Share; figures: [string, ReactNode][]; children?: ReactNode }) {
  return (
    <header className="pp-head">
      <p className="pp-eyebrow">{eyebrow}</p>
      <h1>{s.board}</h1>
      <p className="pp-meta">For {s.client}{s.date && <> · {dayText(s.date, 'en')}</>}</p>
      <dl className="pp-figures" style={{ '--n': figures.length } as CSSProperties}>
        {figures.map(([dt, dd]) => <div key={dt}><dt>{dt}</dt><dd>{dd}</dd></div>)}
      </dl>
      {children}
    </header>
  );
}

/** The Gantt, read-only: the bars by phase over the working days. */
function TimelineView({ s, ref }: { s: GanttShare; ref?: Ref<HTMLElement> }) {
  const T = PLAN_TEXT.en;
  const bars = s.phases.reduce((n, p) => n + p.bars.length, 0);
  return (
    <article className="pp" lang="en" ref={ref}>
      <Head eyebrow="Timeline" s={s} figures={[['Start', dayText(s.start, 'en')], ['Delivery', s.end ? dayText(s.end, 'en') : T.toSet], ['Activities', bars + s.undated]]}>
        <p className="pp-lead">{T.intro(s.board, dayText(s.start, 'en'), s.end && dayText(s.end, 'en'))} {T.workdays}</p>
      </Head>
      <section className="pp-sec">
        <h2>The work over time</h2>
        {bars ? <Gantt groups={s.phases} lang="en" /> : <p className="pp-lead">No activity has its length yet.</p>}
        {s.undated > 0 && <p className="pp-note">{count(s.undated, 'activity has', 'activities have')} no dates yet: {s.undated === 1 ? 'it is' : 'they are'} not on the timeline.</p>}
      </section>
      <footer className="pp-foot">Timeline prepared with Buildplan.</footer>
    </article>
  );
}

/** The Kanban, read-only. */
function BoardShareView({ s, ref }: { s: BoardShare; ref?: Ref<HTMLElement> }) {
  const cards = s.columns.flatMap((c) => c.cards);
  const items = cards.reduce((n, k) => n + (k.items ?? 0), 0), done = cards.reduce((n, k) => n + (k.done ?? 0), 0);
  return (
    <article className="pp" lang="en" ref={ref}>
      <Head eyebrow="Board" s={s} figures={[['Cards', cards.length], ['Columns', s.columns.length], ['Steps done', items ? `${done} of ${items}` : 'None yet']]}>
        <p className="pp-lead">The work as it is organised today, column by column.</p>
      </Head>
      <section className="pp-sec pp-sec-cols"><Columns cols={s.columns} /></section>
      <footer className="pp-foot">Board shared from Buildplan.</footer>
    </article>
  );
}

/** A tile's donut, drawn once: a ring with a slice per part, the total in the middle. */
function Donut({ slices, total }: { slices: DashboardShare['tiles'][number]['slices']; total: number }) {
  const R = 52, W = 20, C = 2 * Math.PI * R, gap = slices.length > 1 ? 2 : 0;
  const sum = slices.reduce((n, x) => n + x.value, 0);
  let at = 0;
  return (
    <svg viewBox="0 0 136 136" width="120" height="120" role="img" aria-label={slices.map((x) => `${x.name} ${x.value}`).join(', ')}>
      <g transform="rotate(-90 68 68)">
        {slices.map((x, i) => {
          const len = (x.value / sum) * C, dash = Math.max(len - gap, 0.5);
          const el = <circle key={i} cx="68" cy="68" r={R} fill="none" stroke={x.color} strokeWidth={W} strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={-at} />;
          at += len;
          return el;
        })}
      </g>
      <text x="68" y="68" textAnchor="middle" dominantBaseline="central" className="ps-donut-n">{total}</text>
    </svg>
  );
}

/** A Dashboard's tiles as they were when shared: counts of cards and checklist items. */
function DashboardShareView({ s, ref }: { s: DashboardShare; ref?: Ref<HTMLElement> }) {
  const steps = s.tiles.find((t) => t.kind === 'progress');
  return (
    <article className="pp" lang="en" ref={ref}>
      <Head eyebrow="Dashboard" s={s} figures={[['Cards', s.cards], ['Steps done', steps?.items ? `${steps.done} of ${steps.items}` : 'None yet'], ['View', s.view]]} />
      <section className="pp-sec">
        {s.tiles.length ? (
          <div className="ps-tiles">
            {s.tiles.map((t, i) => {
              const pct = shares(t.slices.map((x) => x.value));
              return (
                <article key={i} className={`ps-tile is-${t.kind}`}>
                  <h3>{t.title}</h3>
                  {t.kind === 'progress' ? (t.items ? (
                    <div className="ps-figure">
                      <b>{Math.round((t.done / t.items) * 100)}%</b>
                      <span className="ps-meter"><i style={{ width: `${(t.done / t.items) * 100}%` }} /></span>
                      <small>{t.done} of {count(t.items, 'step')} done</small>
                    </div>
                  ) : <p className="pp-note">No checklist items yet.</p>)
                    : t.kind === 'total' ? <div className="ps-figure"><b>{t.total}</b><small>{t.total === 1 ? 'card' : 'cards'}</small></div>
                    : !t.slices.length ? <p className="pp-note">No cards here yet.</p>
                    : (
                      <div className={t.kind === 'pie' ? 'ps-pie' : ''}>
                        {t.kind === 'pie' && <Donut slices={t.slices} total={t.total} />}
                        <ul className={t.kind === 'pie' ? 'ps-legend' : 'ps-bars'}>
                          {t.slices.map((x, j) => (
                            <li key={j} style={{ '--a': x.color, '--w': `${(x.value / Math.max(...t.slices.map((y) => y.value))) * 100}%` } as CSSProperties}>
                              <i aria-hidden="true" /><span>{x.name}</span><b>{x.value}</b>{t.kind === 'pie' && <small>{pct[j]}%</small>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                </article>
              );
            })}
          </div>
        ) : <p className="pp-lead">This view has no tile of cards or checklist items to share.</p>}
      </section>
      <footer className="pp-foot">Dashboard shared from Buildplan.</footer>
    </article>
  );
}

/** Any share, read-only, on the client's sheet. */
export function ShareView({ s, ref }: { s: Share; ref?: Ref<HTMLElement> }) {
  switch (s.kind) {
    case 'plan': return <PlanView p={s} ref={ref} />;
    case 'proposal': return <ProposalView p={s} ref={ref} />;
    case 'gantt': return <TimelineView s={s} ref={ref} />;
    case 'board': return <BoardShareView s={s} ref={ref} />;
    case 'dashboard': return <DashboardShareView s={s} ref={ref} />;
  }
}

/**
 * The app's two fonts, their Latin part (Inter 48 KB, JetBrains Mono 40 KB), as @font-face rules with data URLs: the
 * downloaded page and the PDF read in the same type as the app and the link. Read once, when Share opens; '' when they
 * cannot be read, and the page falls back to the system's sans.
 */
const asData = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(blob); });
};
const fontFaces = () => Promise.all([asData(interUrl), asData(monoUrl)]).then(([inter, mono]) =>
  `@font-face{font-family:'Inter Variable';font-weight:100 900;src:url(${inter}) format('woff2')}`
  + `@font-face{font-family:'JetBrains Mono Variable';font-weight:100 800;src:url(${mono}) format('woff2')}`, () => '');

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** A page of its own: the view's HTML and its CSS, no script; its policy lets nothing load from the network. */
const pageHtml = (title: string, lang: string, body: string, fonts: string) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>${fonts}html,body{margin:0;background:#0f0f0f}@media print{html,body{background:#fff}}${css}</style>
</head><body>${body}</body></html>`;

/** Print a page from a hidden frame: the print dialog shows the share alone, whatever is on screen. */
function printPage(html: string) {
  document.querySelectorAll('iframe.pp-print').forEach((old) => old.remove()); // one whose afterprint never came
  const f = document.createElement('iframe');
  f.className = 'pp-print';
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  f.srcdoc = html;
  f.onload = () => { const w = f.contentWindow!; w.onafterprint = () => f.remove(); w.print(); };
  document.body.append(f);
}

/** A cover at most 640 px a side, as a data URL: the page and the PDF carry it without growing past a few hundred kB. */
async function shrink(url: string): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const k = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.82); // a browser without WebP gives PNG: also an image the page accepts
}

const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** What Share can send, in the dialog's order. */
const KINDS: [ShareKind, string, string, ReactNode][] = [
  ['plan', 'Plan', 'Activities and dates, no prices', <FileText size={15} />],
  ['proposal', 'Proposal', 'With prices and payments, in Italian', <Receipt size={15} />],
  ['gantt', 'Gantt', 'The timeline, bars and dates', <ChartGantt size={15} />],
  ['board', 'Board', 'Columns and cards', <Columns3 size={15} />],
  ['dashboard', 'Dashboard', 'Its tiles as they are now', <ChartPie size={15} />],
];
/** Each view's own share: what Share picks first there. */
export const naturalShare = (type?: View['type']): ShareKind => (type === 'document' ? 'plan' : type === 'gantt' ? 'gantt' : type === 'dashboard' ? 'dashboard' : 'board');

/** "17 Dec, 14:02", in this computer's time. */
const stamp = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

/**
 * Who can open it: Share online (a link that follows the board, sealed on this computer and put on GitHub Pages by
 * server/shares.ts), and this board's online shares, each with its state, Copy link, Update now and Stop sharing.
 */
function OnlineShares({ ws, board, kind, lang, withBoard, dashboard, ready, hush }: {
  ws: string; board: string; kind: ShareKind; lang: Lang; withBoard: boolean; dashboard?: string; ready: boolean;
  /** Moves when the Snapshot link is copied: what this section said is no longer the clipboard's, so it goes. */
  hush: number;
}) {
  const [list, setList] = useState<OnlineEntry[]>([]);
  const [busy, setBusy] = useState(''); // 'new', or the id at work
  const [fresh, setFresh] = useState(''); // the one just made: its link shown in full
  const [asking, setAsking] = useState(''); // the one whose Stop sharing waits for a yes
  const [said, setSaid] = useState<{ id: string; text: string; bad?: boolean } | null>(null);
  const load = () => online.list(ws, board).then(setList, (e) => setSaid({ id: '', text: (e as Error).message, bad: true }));
  // Read again every few seconds: the publisher updates them while the dialog is open.
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [ws, board]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSaid(null); setFresh(''); }, [hush]);
  // The one just made: scrolled into view (on a phone the sticky buttons cover the bottom) and its Copy link focused.
  const shown = useRef('');
  useEffect(() => {
    const row = fresh && shown.current !== fresh ? document.getElementById(`share-${fresh}`) : null;
    if (!row) return;
    shown.current = fresh;
    row.scrollIntoView({ block: 'nearest' });
    row.querySelector<HTMLButtonElement>('.share-row-actions button')?.focus({ preventScroll: true });
  }, [fresh, list]);
  const act = async (id: string, fn: () => Promise<void>) => {
    setBusy(id); setSaid(null);
    try { await fn(); } catch (e) { setSaid({ id, text: (e as Error).message, bad: true }); }
    setBusy(''); load();
  };
  const copy = async (e: OnlineEntry) => {
    try { await navigator.clipboard.writeText(e.link); setSaid({ id: e.id, text: 'Link copied.' }); } catch { prompt('Copy this link', e.link); }
  };
  const create = () => act('new', async () => {
    const e = await online.create({ ws, board, kind, lang, withBoard, ...(kind === 'dashboard' && dashboard && { dashboard }) });
    setFresh(e.id);
    await navigator.clipboard.writeText(e.link).catch(() => {});
    setSaid({ id: e.id, text: e.lastError ? `Made, not online yet: ${e.lastError}` : 'Online, and the link is copied. GitHub takes a minute or two to serve it the first time.', bad: !!e.lastError });
  });
  const name = (k: ShareKind) => KINDS.find(([x]) => x === k)![1];
  /** "Plan · English": a plan says its language, the one thing two plans of a board can differ by. */
  const title = (e: OnlineEntry) => (e.kind === 'plan' ? `Plan · ${e.options.lang === 'it' ? 'Italiano' : 'English'}` : name(e.kind));
  // The same share online already (same kind and options): one link each, so it is clear which one Stop sharing stops.
  const twin = list.some((e) => !e.stopping && e.kind === kind && (kind !== 'plan' || e.options.lang === lang)
    && (kind !== 'proposal' || e.options.withBoard === withBoard) && (kind !== 'dashboard' || e.options.dashboard === dashboard));
  return (
    <>
      <p className="share-access"><Globe size={15} aria-hidden="true" /><span>Anyone with the link can open it. It follows the board while Buildplan is running on this computer.</span></p>
      <button className="ghost share-online" disabled={!ready || !!busy || twin} onClick={create}>
        <Globe size={15} /> {busy === 'new' ? 'Putting it online…' : twin ? `This ${name(kind)} is online: see below` : `Share the ${name(kind)} online`}
      </button>
      {said?.id === '' && <p className={`share-said${said.bad ? ' bad' : ''}`} role="status">{said.text}</p>}
      {list.length > 0 && (
        <ul className="share-list" aria-label="Online shares of this board">
          {list.map((e) => (
            <li key={e.id} id={`share-${e.id}`}>
              <div className="share-row">
                <b>{title(e)}</b>
                <small className={e.lastError && !e.stopping ? 'bad' : ''}>
                  {e.stopping ? 'Stopping: the link goes as soon as GitHub can be reached'
                    : e.lastError ? `Not updated: ${e.lastError} Tried again every minute.`
                      : e.lastPublished ? `Updated ${sameDay(e.lastPublished) ? new Date(e.lastPublished).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : stamp(e.lastPublished)}` : 'Not online yet'}
                  {' · '}shared {stamp(e.created)}
                </small>
              </div>
              {e.id === fresh && <input className="share-link" readOnly value={e.link} aria-label="The link" onFocus={(x) => x.currentTarget.select()} />}
              {asking === e.id ? (
                <div className="share-confirm" role="group" aria-label="Stop sharing?">
                  <span>Stop sharing? The link stops working for everyone who has it.</span>
                  <button className="ghost danger" disabled={!!busy} onClick={() => act(e.id, async () => {
                    setAsking('');
                    const r = await online.stop(e.id);
                    setSaid(r.stopped ? { id: '', text: 'Stopped. Within a couple of minutes the link no longer opens.' } : { id: e.id, text: `Not stopped yet: ${r.error ?? 'GitHub could not be reached.'} It goes as soon as it can.`, bad: true });
                  })}>Stop sharing</button>
                  <button className="ghost" autoFocus onClick={() => setAsking('')}>Keep it</button>
                </div>
              ) : !e.stopping && (
                <div className="share-row-actions">
                  <button className="ghost small" onClick={() => copy(e)}><Copy size={13} /> Copy link</button>
                  <button className="ghost small" disabled={!!busy} onClick={() => act(e.id, async () => {
                    const r = await online.update(e.id);
                    setSaid(r.lastError ? { id: e.id, text: `Not updated: ${r.lastError}`, bad: true } : { id: e.id, text: r.changed ? 'Updated: the new version is online in a minute or two.' : 'Nothing changed since the last update.' });
                  })}><RefreshCw size={13} className={busy === e.id ? 'spin' : ''} /> {busy === e.id ? 'Updating…' : 'Update now'}</button>
                  <button className="ghost small danger" disabled={!!busy} onClick={() => setAsking(e.id)}>Stop sharing</button>
                </div>
              )}
              {said?.id === e.id && <p className={`share-said${said.bad ? ' bad' : ''}`} role="status">{said.text}</p>}
            </li>
          ))}
        </ul>
      )}
      {said?.id === '' || !said || list.some((e) => e.id === said.id) ? null : <p className={`share-said${said.bad ? ' bad' : ''}`} role="status">{said.text}</p>}
    </>
  );
}

/**
 * The Share dialog, the top bar's: what to send (preselected on the view on screen), its options, who can open it, and
 * the outputs. The share is built once (buildShare); the PDF, the page and the link all read it.
 */
export function ShareDialog({ ws, board, view, onOp, onClose }: { ws: string; board: Board; view?: View; onOp: (op: Op) => void; onClose: () => void }) {
  const [w, setW] = useState<Workspace | null>(null);
  // What the dialog says back (the app's toast sits under a modal dialog).
  const [said, setSaid] = useState('');
  useEffect(() => { api.get(ws).then(setW, (e) => setSaid((e as Error).message)); }, [ws]);
  const today = useMemo(localDay, []);
  const start = startOf(board, today);
  const [kind, setKind] = useState<ShareKind>(() => naturalShare(view?.type));
  // The Dashboard whose tiles go: the one on screen, else the board's first. The plan's language: the Document's on screen
  // (changed here, changed there), else the board's first Document's, else English.
  const dashboards = board.views.filter((v) => v.type === 'dashboard');
  const [dashId, setDashId] = useState(view?.type === 'dashboard' ? view.id : dashboards[0]?.id);
  const dashboard = dashboards.find((v) => v.id === dashId) ?? dashboards[0];
  const [ownLang, setOwnLang] = useState<Lang>(board.views.find((v) => v.type === 'document')?.lang ?? 'en');
  const lang = view?.type === 'document' ? view.lang ?? 'en' : ownLang;
  const setLang = (l: Lang) => (view?.type === 'document' ? onOp({ kind: 'view', viewId: view.id, lang: l }) : setOwnLang(l));
  const [withBoard, setWithBoard] = useState(true);
  const [withCovers, setWithCovers] = useState(true);
  const withCover = board.cards.flatMap((c) => { const a = c.attachments?.find((x) => x.id === c.cover); return a && isImage(a) ? [{ c, a }] : []; });
  const [covers, setCovers] = useState<Record<string, string> | null>(withCover.length ? null : {});
  useEffect(() => {
    if (!withCover.length) return;
    const small = async (c: Board['cards'][number], a: Attachment) => { const u = await fileUrl(ws, board.id, c.id, a); try { return await shrink(u); } finally { URL.revokeObjectURL(u); } };
    Promise.all(withCover.map(async ({ c, a }) => [c.id, await small(c, a).catch(() => '')] as const))
      .then((all) => setCovers(Object.fromEntries(all.filter(([, u]) => u))), () => setCovers({}));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The share, built once from the board as it is: every output below reads this one. An online share is built the same
  // way by the server (server/shares.ts), from the options picked here, every time its board changes.
  const s = useMemo(() => (w && (kind !== 'dashboard' || dashboard)
    ? buildShare(kind, w, board, { today, start, lang, withBoard, covers: withCovers && covers ? covers : undefined, dashboard })
    : null), [w, kind, board, today, start, lang, withBoard, withCovers, covers, dashboard]);
  const preview = useRef<HTMLElement>(null);
  const [opened, setOpened] = useState(''); // the last link, to open it here
  const [snapped, setSnapped] = useState(0); // Snapshot links copied: says so where the button is
  useEffect(() => { setOpened(''); setSaid(''); setSnapped(0); }, [s]);
  const [fonts, setFonts] = useState<string | null>(null);
  useEffect(() => { fontFaces().then(setFonts); }, []);
  const ready = !!s && fonts !== null && (kind !== 'proposal' || covers !== null);

  // ---------- The outputs ----------
  const page = () => pageHtml(shareTitle(s!), shareLang(s!), preview.current!.outerHTML, fonts!);
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([page()], { type: 'text/html' }));
    a.download = `${shareSlug(s!)}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copyLink = async () => {
    const code = await encodeShare(s!);
    setOpened(`${location.origin}${location.pathname}#share=${code}`);
    const url = `${SHARE_BASE}#share=${code}`;
    try { await navigator.clipboard.writeText(url); setSnapped((n) => n + 1); } catch { prompt('Copy this link', url); }
  };

  const noDays = board.cards.filter((c) => daysOf(c, hoursADay(w ?? undefined)) === undefined).length;
  const sum = w?.payments.reduce((a, b) => a + b, 0) ?? 100;
  const notes: ReactNode[] = !w || !s ? [] : s.kind === 'plan' ? [
    'The phases in time order, each activity with what it is, its steps, how long and when; the client\'s own activities apart; the open questions. Never prices, hours, comments, activity or files.',
    s.yours.length > 0 && `${count(s.yours.length, 'card has', 'cards have')} no hours: listed as the client's own activities.`,
    noDays > 0 && `${count(noDays, 'card has', 'cards have')} no days: no dates, and listed under the open questions.`,
    'Only the first paragraph of a description goes in: keep internal notes after it.',
  ] : s.kind === 'proposal' ? [
    'The phases with hours and price, the timeline, the payments and the board, in Italian. Never comments, activity, checklists or files.',
    !s.phases.length && 'No card has hours yet: the price is 0 €.',
    s.yours.length > 0 && `${count(s.yours.length, 'card has', 'cards have')} no hours: listed as «A cura vostra», the client's own tasks, with no price.`,
    noDays > 0 && `${count(noDays, 'card has', 'cards have')} no days: not on the timeline.`,
    w.payments.length > 0 && Math.abs(sum - 100) > 1e-9 && `This workspace's payments add up to ${sum}, not 100: no payment rows.`,
    `Price at ${euro(w.rate)} an hour, paid ${w.payments.join(' / ') || 'in one go'}: set in the board menu, the workspace's Rate and payments.`,
  ] : s.kind === 'gantt' ? [
    'The cards with days as bars, by phase, over the working days. No hours, prices, people, comments or files.',
    s.undated > 0 && `${count(s.undated, 'card has', 'cards have')} no days: not on the timeline.`,
  ] : s.kind === 'board' ? [
    'Every column with its cards\' titles, labels, due dates and checklist counts. No descriptions, hours, people, comments or files.',
  ] : [
    `The tiles of ${s.view} as they are now, its filters on.`,
    s.left > 0 && `${count(s.left, 'tile')} of hours or euro ${s.left === 1 ? 'stays' : 'stay'} out: hours and prices go only in the Proposal.`,
  ];

  return (
    <dialog ref={asModal} className="modal-back share-back" aria-label="Share" onClose={onClose} onClick={onClose}>
      <div className="share" onClick={(e) => e.stopPropagation()}>
        <div className="share-side">
          <div className="share-scroll">
            <div className="share-head">
              <h2>Share</h2>
              <button className="ghost icon" aria-label="Close" onClick={onClose}><X size={16} /></button>
            </div>
            <fieldset className="share-kinds">
              <legend className="share-label">What to send</legend>
              {KINDS.map(([k, name, sub, icon]) => {
                const off = k === 'dashboard' && !dashboards.length;
                return (
                  <label key={k} className={`share-kind${kind === k ? ' on' : ''}${off ? ' off' : ''}`} title={off ? 'This board has no Dashboard view: add one with + View' : undefined}>
                    <input type="radio" name="share-kind" value={k} checked={kind === k} disabled={off} onChange={() => setKind(k)} />
                    {icon}<span><b>{name}</b><small>{off ? 'No Dashboard view on this board' : sub}</small></span>
                  </label>
                );
              })}
            </fieldset>
            {(kind === 'plan' || kind === 'proposal' || kind === 'gantt') && <StartDate label="Start date" className="share-field" start={start} isSet={!!board.start} onOp={onOp} />}
            {kind === 'plan' && (
              <div className="seg share-lang" role="group" aria-label="Language of the plan">
                {(['en', 'it'] as const).map((l) => <button key={l} type="button" className={lang === l ? 'on' : ''} aria-pressed={lang === l} onClick={() => setLang(l)}>{l === 'en' ? 'English' : 'Italiano'}</button>)}
              </div>
            )}
            {kind === 'proposal' && <label className="share-check"><input type="checkbox" checked={withBoard} onChange={(e) => setWithBoard(e.target.checked)} /> Include the board</label>}
            {kind === 'proposal' && withCover.length > 0 && (
              <label className="share-check"><input type="checkbox" checked={withCovers} disabled={!withBoard} onChange={(e) => setWithCovers(e.target.checked)} /> Card covers</label>
            )}
            {kind === 'dashboard' && dashboards.length > 1 && (
              <label className="share-field">Dashboard view
                <select value={dashboard?.id} onChange={(e) => setDashId(e.target.value)}>{dashboards.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
              </label>
            )}
            <section className="share-who" aria-labelledby="share-who">
              <h3 className="share-label" id="share-who">Who can open it</h3>
              <OnlineShares ws={ws} board={board.id} kind={kind} lang={lang} withBoard={withBoard} dashboard={dashboard?.id} ready={ready} hush={snapped} />
            </section>
            {notes.some(Boolean) && <ul className="share-notes">{notes.filter(Boolean).map((n, i) => <li key={i}>{n}</li>)}</ul>}
            <p className="share-hint">The PDF: pick "Save as PDF" in the print window. The page: one .html file to attach to an email, it opens offline, on a phone too.</p>
            {said && <p className="share-said bad" role="status">{said}</p>}
          </div>
          <div className="share-actions">
            <button className="primary" disabled={!ready} onClick={() => printPage(page())}><FileText size={15} /> Download PDF</button>
            <button className="ghost" disabled={!ready} onClick={download}><Download size={15} /> Download page</button>
            <button className="ghost" disabled={!ready} onClick={copyLink} title="The share as it is now, inside the link: it does not follow the board"><Link2 size={15} /> Snapshot link</button>
            {snapped ? (
              <p className="share-offline share-said" role="status">
                Snapshot link copied: a frozen copy of it as it is now, inside the link. It does not follow the board.
                {opened && <> <a href={opened} target="_blank" rel="noopener">Open it here <ExternalLink size={12} /></a></>}
              </p>
            ) : <p className="share-offline">Snapshot link: a copy as it is now, inside the link. For a link that follows the board, Share online above.</p>}
          </div>
        </div>
        <div className="share-preview" aria-label="Preview">
          {s ? <ShareView s={s} ref={preview} /> : <p className="share-hint">Reading the workspace…</p>}
        </div>
      </div>
    </dialog>
  );
}

/** The page a share link opens: the share alone, with a button to print it. Nothing is read from this computer. */
export function SharePage({ hash }: { hash: string }) {
  const [s, setS] = useState<Share | 'bad' | null>(null);
  useEffect(() => { decodeShare(hash).then(setS, () => setS('bad')); }, [hash]);
  useEffect(() => {
    if (!s || s === 'bad') return;
    document.documentElement.lang = shareLang(s);
    document.title = shareTitle(s);
  }, [s]);
  const it = hash.startsWith('#proposal=') || navigator.language.startsWith('it');
  if (s === 'bad') return <div className="pp-page"><p className="pp-broken">{PLAN_TEXT[it ? 'it' : 'en'].bad}</p></div>;
  if (!s) return null;
  const lang = shareLang(s);
  return (
    <div className="pp-page">
      <div className="pp-bar pp-noprint"><button onClick={() => window.print()}><FileText size={15} /> {PLAN_TEXT[lang].print}</button></div>
      <ShareView s={s} />
    </div>
  );
}
