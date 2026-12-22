// Share any view (docs/plan.md, phases 8, 12 and 15). The Share dialog picks what goes (src/share.ts: the plan, the
// board, the Gantt, a Dashboard, any of them together), builds it once, draws it on the client's sheet (proposal.css) and
// sends it by one of the outputs: the PDF (printed from a page of its own, so nothing of the app comes along), the
// downloaded page (its HTML and CSS, no script, no request), the link (#share=, opened by SharePage; the older #proposal=
// and #plan= too) or an online share that follows the board (OnlineShares, server/shares.ts; the page that opens it is
// src/viewer.tsx). Several views go as one page with a tab per view (BundleView). Every client page (Shared) opens with
// a cover: the project, the client, who prepared it, the date, and Request a change (src/Ask.tsx, phase 18). ProposalView draws a proposal, in
// Italian, for the links and online shares made before the proposal left Share; the plan's PlanView is in Plan.tsx; the
// other kinds are drawn here.
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { Ask, AskFrom } from './Ask.tsx';
import { Talk } from './Talk.tsx';
import { ASK_TEXT } from './contact.ts';
import { ChartGantt, ChartPie, Check, Columns3, Copy, Download, ExternalLink, Eye, FileText, Globe, Link2, LoaderCircle, RefreshCw, X } from 'lucide-react';
import { StartDate, asModal } from './Bar.tsx';
import { api, online } from './boards.ts';
import { mayNotOpenYet, type OnlineEntry } from './online.ts';
import { daysOf, hoursADay, type Board, type Op, type View, type Workspace } from './model.ts';
import { SHARE_BASE, WARRANTY, article, euro, longDate, num, startOf, type Proposal } from './proposal.ts';
import { Gantt, PlanView } from './Plan.tsx';
import { PLAN_TEXT, dayText, type Lang } from './plan.ts';
import { shares } from './dashboard.ts';
import {
  SEND, SHARE_TEXT, buildViews, canSwitch, decodeShare, encodeShare, pickedLang, shareIn, shareLang, shareName, shareSlug, shareTitle, viewInHash,
  type BoardShare, type BundleShare, type DashboardShare, type GanttShare, type Share, type ViewKind, type ViewShare,
} from './share.ts';
import './proposal.css';
import css from './proposal.css?inline';
import interUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import monoUrl from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "20 Jan 2027" */
const dueDay = (iso: string, lang: Lang = 'en') => new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Column = { name: string; color: string; cards: { title: string; labels: { name: string; color: string }[]; due?: string; done?: number; items?: number; ref?: string }[] };
/**
 * A board read-only: its columns side by side, each card with its labels (and in a board share its due date and checklist
 * count, and Ask for a change: `ask`).
 */
function Columns({ cols, ask, lang = 'en' }: { cols: Column[]; ask?: boolean; lang?: Lang }) {
  const T = SHARE_TEXT[lang];
  return (
    <div className="pp-board">
      {cols.map((c, i) => (
        <div key={i} className="pp-col" style={{ '--a': c.color } as CSSProperties}>
          <h3><i />{c.name}<small>{c.cards.length}</small></h3>
          {c.cards.map((k, j) => (
            <div key={j} className="pp-card">
              <span>{k.title}</span>
              {k.labels.length > 0 && (
                <div className="pp-tags">{k.labels.map((l, n) => <span key={n} className="pp-tag" style={{ '--a': l.color } as CSSProperties}>{l.name}</span>)}</div>
              )}
              {(k.due || k.items) && (
                <p className="pp-card-meta">{k.due && <span>{T.due(dueDay(k.due, lang))}</span>}{k.items ? <span>{T.cardSteps(k.done ?? 0, k.items)}</span> : null}</p>
              )}
              {ask && <Ask icon end about={{ lang, view: 'Board', item: k.title, due: k.due }} />}
              {ask && <Talk icon item={k.ref} title={k.title} />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A proposal, read-only: from a link or an online share made before the proposal left Share. Nothing in it can be edited or clicked. */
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

/** The head a Gantt, a board and a Dashboard start with: what it is, the board, for whom and when, and its figures. */
function Head({ eyebrow, s, figures, children, lang }: { eyebrow: string; s: Share; figures: [string, ReactNode][]; children?: ReactNode; lang: Lang }) {
  return (
    <header className="pp-head">
      <p className="pp-eyebrow">{eyebrow}</p>
      <h1>{s.board}</h1>
      <p className="pp-meta">{SHARE_TEXT[lang].for} {s.client}{s.date && <> · {dayText(s.date, lang)}</>}</p>
      <dl className="pp-figures" style={{ '--n': figures.length } as CSSProperties}>
        {figures.map(([dt, dd]) => <div key={dt}><dt>{dt}</dt><dd>{dd}</dd></div>)}
      </dl>
      {children}
    </header>
  );
}

/** The Gantt, read-only: the bars by phase over the working days. */
function TimelineView({ s, ref, lang = 'en' }: { s: GanttShare; ref?: Ref<HTMLElement>; lang?: Lang }) {
  const T = PLAN_TEXT[lang], W = SHARE_TEXT[lang], name = shareName(s, lang);
  const bars = s.phases.reduce((n, p) => n + p.bars.length, 0);
  return (
    <article className="pp" lang={lang} ref={ref}>
      <Head lang={lang} eyebrow={name} s={s} figures={[[W.start, dayText(s.start, lang)], [W.delivery, s.end ? dayText(s.end, lang) : T.toSet], [W.activities, bars + s.undated]]}>
        <p className="pp-lead">{T.intro(s.board, dayText(s.start, lang), s.end && dayText(s.end, lang))} {T.workdays}</p>
      </Head>
      <section className="pp-sec">
        <h2>{W.overTime}</h2>
        {bars ? <Gantt groups={s.phases} lang={lang} asks={name} /> : <p className="pp-lead">{W.noLength}</p>}
        {s.undated > 0 && <p className="pp-note">{W.undated(s.undated)}</p>}
      </section>
      <footer className="pp-foot">{W.timelineFoot}</footer>
    </article>
  );
}

/** The Kanban, read-only. */
function BoardShareView({ s, ref, lang = 'en' }: { s: BoardShare; ref?: Ref<HTMLElement>; lang?: Lang }) {
  const W = SHARE_TEXT[lang];
  const cards = s.columns.flatMap((c) => c.cards);
  const items = cards.reduce((n, k) => n + (k.items ?? 0), 0), done = cards.reduce((n, k) => n + (k.done ?? 0), 0);
  return (
    <article className="pp" lang={lang} ref={ref}>
      <Head lang={lang} eyebrow="Board" s={s} figures={[[W.cards, cards.length], [W.columns, s.columns.length], [W.stepsDone, items ? W.of(done, items) : W.noneYet]]}>
        <p className="pp-lead">{W.boardLead}</p>
      </Head>
      <section className="pp-sec pp-sec-cols"><Columns cols={s.columns} ask lang={lang} /></section>
      <footer className="pp-foot">{W.boardFoot}</footer>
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
function DashboardShareView({ s, ref, lang = 'en' }: { s: DashboardShare; ref?: Ref<HTMLElement>; lang?: Lang }) {
  const W = SHARE_TEXT[lang];
  const steps = s.tiles.find((t) => t.kind === 'progress');
  return (
    <article className="pp" lang={lang} ref={ref}>
      <Head lang={lang} eyebrow="Dashboard" s={s} figures={[[W.cards, s.cards], [W.stepsDone, steps?.items ? W.of(steps.done, steps.items) : W.noneYet], [W.view, s.view]]} />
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
                      <small>{W.tileSteps(t.done, t.items)}</small>
                    </div>
                  ) : <p className="pp-note">{W.noItems}</p>)
                    : t.kind === 'total' ? <div className="ps-figure"><b>{t.total}</b><small>{W.card(t.total)}</small></div>
                    : !t.slices.length ? <p className="pp-note">{W.noCards}</p>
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
        ) : <p className="pp-lead">{W.noTiles}</p>}
      </section>
      <footer className="pp-foot">{W.dashboardFoot}</footer>
    </article>
  );
}

/**
 * Several views as one page: a tab per view across the top, `open`'s first (else the first). Each tab is a radio and CSS
 * shows its view (proposal.css .pb), so the downloaded page, which runs no script, switches too. Printed, every view
 * comes on its own pages, in order. `onPick`: the client picked a tab (the viewer keeps it in the address).
 */
function BundleView({ s, ref, open, onPick, lang }: { s: BundleShare; ref?: Ref<HTMLElement>; open?: string; onPick?: (kind: ViewKind) => void; lang?: Lang }) {
  const [at, setAt] = useState(() => Math.max(0, s.views.findIndex((v) => v.kind === open)));
  const name = `pb${useId().replace(/[^\w]/g, '')}`;
  const shown = Math.min(at, s.views.length - 1);
  return (
    <section className="pb" lang={lang ?? shareLang(s)} ref={ref} aria-label={`${s.board}: ${shareName(s, lang)}`}>
      {s.views.map((v, i) => (
        <input key={v.kind} type="radio" className="pb-pick" name={name} id={`${name}-${i}`} checked={i === shown} onChange={() => { setAt(i); onPick?.(v.kind); }} />
      ))}
      <div className="pb-tabs"><div className="pb-track">
        {s.views.map((v, i) => <label key={v.kind} htmlFor={`${name}-${i}`}>{shareName(v, lang)}</label>)}
      </div></div>
      <div className="pb-views">{s.views.map((v) => <ShareView key={v.kind} s={v} lang={lang} />)}</div>
    </section>
  );
}

/** The flags of the two languages, drawn (an emoji flag shows as two letters on Windows). */
const FLAGS: Record<Lang, ReactNode> = {
  en: (
    <svg viewBox="0 0 60 40" width="18" height="12" aria-hidden="true">
      <rect width="60" height="40" fill="#012169" />
      <path d="M0 0 60 40M60 0 0 40" stroke="#fff" strokeWidth="8" />
      <path d="M0 0 60 40M60 0 0 40" stroke="#c8102e" strokeWidth="3" />
      <path d="M30 0v40M0 20h60" stroke="#fff" strokeWidth="13" />
      <path d="M30 0v40M0 20h60" stroke="#c8102e" strokeWidth="7" />
    </svg>
  ),
  it: (
    <svg viewBox="0 0 60 40" width="18" height="12" aria-hidden="true">
      <rect width="20" height="40" fill="#009246" /><rect x="20" width="20" height="40" fill="#fff" /><rect x="40" width="20" height="40" fill="#ce2b37" />
    </svg>
  ),
};
/** The client's language switch: two flags, the one in use pressed. Never printed, never in a downloaded page. */
export function LangSwitch({ lang, onLang }: { lang: Lang; onLang: (lang: Lang) => void }) {
  return (
    <div className="pp-lang pp-noprint" role="group" aria-label={SHARE_TEXT[lang].language}>
      {(['it', 'en'] as const).map((l) => (
        <button key={l} type="button" lang={l} className={lang === l ? 'on' : ''} aria-pressed={lang === l} aria-label={l === 'it' ? 'Italiano' : 'English'} title={l === 'it' ? 'Italiano' : 'English'} onClick={() => onLang(l)}>
          {FLAGS[l]}<span>{l.toUpperCase()}</span>
        </button>
      ))}
    </div>
  );
}

/** The language a client's page opens in: what they picked last on this browser, else the share's owner's pick, else the browser's. */
const LANG_KEY = 'buildplan:lang';
export function useShareLang(s: Share | null): [Lang | undefined, (lang: Lang) => void] {
  const [picked, setPicked] = useState<Lang | undefined>(() => { try { const v = localStorage.getItem(LANG_KEY); return v === 'it' || v === 'en' ? v : undefined; } catch { return undefined; } });
  if (!s || !canSwitch(s)) return [undefined, () => {}];
  const lang = picked ?? pickedLang(s) ?? (navigator.language.startsWith('it') ? 'it' : 'en');
  return [lang, (l) => { setPicked(l); try { localStorage.setItem(LANG_KEY, l); } catch { /* private mode: for this visit only */ } }];
}

/**
 * The client's page: the cover (the project, the client, "Prepared by" the workspace's contact, `stamp` or the share's
 * date, `actions` and Request a change), `children` (an online share's What changed), then the share. What the Share
 * dialog previews, the downloaded page and the PDF hold, and the viewer shows. Inside it every item can Ask for a change.
 * `lang`: the language the whole page is said in (src/share.ts shareIn); none, each view in its own, as before the
 * switch. `onLang`: the client can switch it, by the two flags on the cover (a share link and an online share).
 */
export function Shared({ s: own, ref, open, onPick, stamp, actions, children, lang: said, onLang }: {
  s: Share; ref?: Ref<HTMLDivElement>; open?: string; onPick?: (kind: ViewKind) => void; stamp?: ReactNode; actions?: ReactNode; children?: ReactNode;
  lang?: Lang; onLang?: (lang: Lang) => void;
}) {
  const s = useMemo(() => (said ? shareIn(own, said) : own), [own, said]);
  const lang = said ?? shareLang(s), T = ASK_TEXT[lang];
  return (
    <AskFrom value={{ board: s.board, client: s.client, contact: s.contact }}>
      <div className="pp-shared" ref={ref}>
        <header className="pp-cover" lang={lang}>
          <div className="pp-cover-text">
            <p className="pp-cover-title">{s.board}</p>
            <p className="pp-cover-meta">
              <span>{s.client}</span>
              {s.contact?.name && <span>{T.by(s.contact.name)}</span>}
              {stamp ? <span className="pp-updated">{stamp}</span> : s.date && <span>{dayText(s.date, lang)}</span>}
            </p>
          </div>
          <div className="pp-cover-acts">{onLang && canSwitch(s) && <LangSwitch lang={lang} onLang={onLang} />}{actions}<Ask main about={{ lang, view: shareName(s, said) }} /></div>
        </header>
        {children}
        <ShareView s={s} open={open} onPick={onPick} lang={said} />
      </div>
    </AskFrom>
  );
}

/** Any share, read-only, on the client's sheet; a bundle with its tabs, on `open` if it has that view. */
export function ShareView({ s, ref, open, onPick, lang }: { s: Share; ref?: Ref<HTMLElement>; open?: string; onPick?: (kind: ViewKind) => void; lang?: Lang }) {
  switch (s.kind) {
    case 'plan': return <PlanView p={s} ref={ref} />;
    case 'proposal': return <ProposalView p={s} ref={ref} />;
    case 'gantt': return <TimelineView s={s} ref={ref} lang={lang} />;
    case 'board': return <BoardShareView s={s} ref={ref} lang={lang} />;
    case 'dashboard': return <DashboardShareView s={s} ref={ref} lang={lang} />;
    case 'bundle': return <BundleView s={s} ref={ref} open={open} onPick={onPick} lang={lang} />;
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

const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** What Share can send, in the dialog's order: each with its line and icon. */
const KINDS: Record<(typeof SEND)[number], [string, string, ReactNode]> = {
  plan: ['Plan', 'The plan document, sections and dates', <FileText size={15} />],
  board: ['Board', 'Columns and cards', <Columns3 size={15} />],
  gantt: ['Gantt', 'The timeline, bars and dates', <ChartGantt size={15} />],
  dashboard: ['Dashboard', 'Its tiles as they are now', <ChartPie size={15} />],
};
/** A kind's name in the dialog; a proposal only in the list of online shares made before it left Share. */
const NAME: Record<ViewKind, string> = { plan: 'Plan', board: 'Board', gantt: 'Gantt', dashboard: 'Dashboard', proposal: 'Proposal' };
/** Each view's own share: what Share picks first there. */
export const naturalShare = (type?: View['type']): (typeof SEND)[number] => (type === 'document' ? 'plan' : type === 'gantt' ? 'gantt' : type === 'dashboard' ? 'dashboard' : 'board');

/** "17 Dec, 14:02", in this computer's time. */
const stamp = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const sameDay = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
/** The views an online share sends. */
const kindsOf = (e: OnlineEntry): ViewKind[] => (e.kind === 'bundle' ? e.options.kinds ?? [] : [e.kind as ViewKind]);

/** Whether the shares site serves this share's file yet. Only its random id is asked for. */
const opensNow = (id: string) => fetch(`${SHARE_BASE}s/${id}.json?t=${Date.now()}`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false);
/** The shares seen online since the app opened: not asked again when the dialog is. */
const seenOnline = new Set<string>();
/** A new link's wait, before the dialog gives it anyway: the page it opens waits by itself (src/viewer.tsx). */
const LATE = 3 * 60_000;

/**
 * The live link: one that follows the board, sealed on this computer and put on GitHub Pages by server/shares.ts, and this
 * board's live links, each with its state, Copy link, Update now and Stop sharing. A new one gives its link only once it
 * opens: sent before, the client would find nothing there.
 */
function OnlineShares({ ws, board, kinds, lang, prices, dashboard, doc, ready, hush }: {
  ws: string; board: string; kinds: ViewKind[]; lang: Lang; prices: boolean; dashboard?: string; ready: boolean;
  /** The Document view the plan's language and prices are read from: an online plan keeps following it. */
  doc?: string;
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
  // The ones GitHub may not serve yet: the site is asked every 3 seconds until each opens.
  const [, look] = useState(0); // drawn again after each look
  const waits = (e: OnlineEntry) => mayNotOpenYet(e, Date.now()) && !seenOnline.has(e.id);
  const late = (e: OnlineEntry) => Date.now() - Date.parse(e.created) > LATE;
  const waiting = list.filter(waits).map((e) => e.id).join();
  useEffect(() => {
    if (!waiting) return;
    let on = true;
    const ask = async () => {
      await Promise.all(waiting.split(',').map(async (id) => { if (await opensNow(id)) seenOnline.add(id); }));
      if (on) look((n) => n + 1);
    };
    ask();
    const t = setInterval(ask, 3000);
    return () => { on = false; clearInterval(t); };
  }, [waiting]);
  // The one just made: scrolled into view (on a phone the sticky buttons cover the bottom); once it opens, its Copy link
  // is focused, unless the person has gone on to something else meanwhile.
  const made = list.find((e) => e.id === fresh);
  const madeOpens = !!made && !waits(made);
  useEffect(() => {
    if (!made) return;
    const row = document.getElementById(`share-${fresh}`);
    row?.scrollIntoView({ block: 'nearest' });
    if (madeOpens && (document.activeElement === document.body || document.activeElement?.tagName === 'DIALOG')) row?.querySelector<HTMLButtonElement>('.share-row-actions button')?.focus({ preventScroll: true });
  }, [fresh, !!made, madeOpens]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (id: string, fn: () => Promise<void>) => {
    setBusy(id); setSaid(null);
    try { await fn(); } catch (e) { setSaid({ id, text: (e as Error).message, bad: true }); }
    setBusy(''); load();
  };
  const copy = async (e: OnlineEntry) => {
    try { await navigator.clipboard.writeText(e.link); setSaid({ id: e.id, text: 'Link copied.' }); } catch { prompt('Copy this link', e.link); }
  };
  const create = () => act('new', async () => {
    const e = await online.create({ ws, board, kinds, lang, prices, ...(kinds.includes('dashboard') && dashboard && { dashboard }), ...(kinds.includes('plan') && doc && { document: doc }) });
    setFresh(e.id);
  });
  const names = (ks: ViewKind[]) => ks.map((k) => NAME[k]).join(' + ');
  /** "Plan · English", "Plan + Board · Italiano · with prices": a plan says its language and its prices, what two plans of a board can differ by. */
  const title = (e: OnlineEntry) => {
    const ks = kindsOf(e);
    return `${names(ks)}${ks.includes('plan') ? ` · ${e.options.lang === 'it' ? 'Italiano' : 'English'}${e.options.prices ? ' · with prices' : ''}` : ''}`;
  };
  // The same share online already (same views and options): one link each, so it is clear which one Stop sharing stops.
  const twin = list.some((e) => {
    const ks = kindsOf(e);
    return !e.stopping && ks.length === kinds.length && kinds.every((k) => ks.includes(k))
      && (!kinds.includes('plan') || (e.options.lang === lang && !!e.options.prices === prices)) && (!kinds.includes('dashboard') || e.options.dashboard === dashboard);
  });
  return (
    <>
      <button className="ghost share-online" disabled={!ready || !!busy || twin} onClick={create}>
        <Globe size={15} /> {busy === 'new' ? 'Creating it…' : twin ? 'Created: it is below' : 'Create a live link'}
      </button>
      {said?.id === '' && <p className={`share-said${said.bad ? ' bad' : ''}`} role="status">{said.text}</p>}
      {list.length > 0 && (
        <ul className="share-list" aria-label="Live links of this board">
          {list.map((e) => (
            <li key={e.id} id={`share-${e.id}`}>
              <div className="share-row">
                <b>{title(e)}</b>
                <small className={e.lastError && !e.stopping ? 'bad' : ''}>
                  {e.stopping ? 'Stopping: the link goes as soon as GitHub can be reached'
                    : e.lastError ? `${e.lastPublished ? 'Not updated' : 'Not online yet'}: ${e.lastError} Tried again every minute.`
                    : waits(e) ? (late(e) ? 'GitHub is slower than usual. You can send the link now: the page opens by itself once it is online.' : <span className="share-wait" role="status"><LoaderCircle size={13} className="spin" aria-hidden="true" /> Going online… about a minute</span>)
                      : e.lastPublished ? `Updated ${sameDay(e.lastPublished) ? new Date(e.lastPublished).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : stamp(e.lastPublished)}` : 'Not online yet'}
                  {!(waits(e) && !e.lastError) && <>{' · '}shared {stamp(e.created)}</>}
                </small>
                {e.opened && (
                  <small className="share-opened">
                    <Eye size={13} aria-hidden="true" /> Opened by {e.openedBy ?? 'the client'} · {sameDay(e.opened) ? new Date(e.opened).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : stamp(e.opened)}
                  </small>
                )}
              </div>
              {e.id === fresh && !waits(e) && <input className="share-link" readOnly value={e.link} aria-label="The link" onFocus={(x) => x.currentTarget.select()} />}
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
                  {(!waits(e) || late(e)) && <button className="ghost small" onClick={() => copy(e)}><Copy size={13} /> Copy link</button>}
                  {!waits(e) && <button className="ghost small" disabled={!!busy} onClick={() => act(e.id, async () => {
                    const r = await online.update(e.id);
                    setSaid(r.lastError ? { id: e.id, text: `Not updated: ${r.lastError}`, bad: true } : { id: e.id, text: r.changed ? 'Updated: the new version is online in a minute or two.' : 'Nothing changed since the last update.' });
                  })}><RefreshCw size={13} className={busy === e.id ? 'spin' : ''} /> {busy === e.id ? 'Updating…' : 'Update now'}</button>}
                  <button className="ghost small danger" disabled={!!busy} onClick={() => setAsking(e.id)}>Stop sharing</button>
                </div>
              )}
              {said?.id === e.id ? <p className={`share-said${said.bad ? ' bad' : ''}`} role="status">{said.text}</p>
                : e.id === fresh && !waits(e) && !e.lastError && <p className="share-said" role="status">It is online: copy the link and send it.</p>}
            </li>
          ))}
        </ul>
      )}
      {said?.id === '' || !said || list.some((e) => e.id === said.id) ? null : <p className={`share-said${said.bad ? ' bad' : ''}`} role="status">{said.text}</p>}
    </>
  );
}

/** What the dialog says of one view before it goes: what is in it, what stays out, what is missing. */
function notesOf(v: ViewShare, board: Board, w: Workspace): ReactNode[] {
  const noDays = board.cards.filter((c) => daysOf(c, hoursADay(w)) === undefined).length;
  switch (v.kind) {
    case 'plan': return [
      `The description, the timeline, the milestones, the phases with each activity and its steps, the client's own activities, the open questions and the next steps.${v.price ? '' : ' No hours or prices: switch Prices on to add them.'}`,
      v.price && `With the price: the hours by phase at ${euro(w.rate)} an hour, paid ${w.payments.join(' / ') || 'in one go'} (the workspace's Rate and payments, in the board menu).`,
      v.price && w.payments.length > 0 && Math.abs(w.payments.reduce((a, b) => a + b, 0) - 100) > 1e-9 && `This workspace's payments do not add up to 100: no payment rows.`,
      v.yours.length > 0 && `${count(v.yours.length, 'card has', 'cards have')} no hours and no one of the team in Who: listed as the client's own activities.`,
      noDays > 0 && `${count(noDays, 'card has', 'cards have')} no days: no dates, and listed under the open questions.`,
      'Only the first paragraph of a description goes in: keep internal notes after it. Never comments, activity or files.',
    ];
    case 'gantt': return [
      'The cards with days as bars, by phase, over the working days. No hours, prices, people, comments or files.',
      v.undated > 0 && `${count(v.undated, 'card has', 'cards have')} no days: not on the timeline.`,
    ];
    case 'board': return ['Every column with its cards\' titles, labels, due dates and checklist counts. No descriptions, hours, people, comments or files.'];
    case 'dashboard': return [
      `The tiles of the ${v.view} as they are now, counting every card: the filter bar on screen never goes out.`,
      v.left > 0 && `${count(v.left, 'tile')} of hours or euro ${v.left === 1 ? 'stays' : 'stay'} out: a shared Dashboard counts cards and steps only.`,
    ];
    default: return [];
  }
}

/**
 * The Share dialog, the top bar's: what to send (any of the views, the view on screen's ticked first), their options, who
 * can open it, and the outputs. The share is built once (buildViews); the PDF, the page and the link all read it.
 */
export function ShareDialog({ ws, board, view, onOp, onClose }: { ws: string; board: Board; view?: View; onOp: (op: Op) => void; onClose: () => void }) {
  const [w, setW] = useState<Workspace | null>(null);
  // What the dialog says back (the app's toast sits under a modal dialog).
  const [said, setSaid] = useState('');
  useEffect(() => { api.get(ws).then(setW, (e) => setSaid((e as Error).message)); }, [ws]);
  const today = useMemo(localDay, []);
  const start = startOf(board, today);
  const [picked, setPicked] = useState<ViewKind[]>(() => [naturalShare(view?.type)]);
  const kinds = SEND.filter((k) => picked.includes(k)); // in the dialog's order
  const toggle = (k: ViewKind, on: boolean) => setPicked((was) => (on ? [...was, k] : was.length > 1 ? was.filter((x) => x !== k) : was));
  // The board's Dashboard and Plan (every board has one of each, src/model.ts fixViews). The plan's language and prices
  // are the Plan view's: changed here, changed there, and an online plan keeps following it.
  const dashboard = board.views.find((v) => v.type === 'dashboard');
  const doc = board.views.find((v) => v.type === 'document');
  const lang: Lang = doc?.lang ?? 'en';
  const prices = doc?.prices === true;
  const setLang = (l: Lang) => doc && onOp({ kind: 'view', viewId: doc.id, lang: l });
  const setPrices = (on: boolean) => doc && onOp({ kind: 'view', viewId: doc.id, prices: on });

  // The share, built once from the board as it is: every output below reads this one. An online share is built the same
  // way by the server (server/shares.ts), from the options picked here, every time its board changes.
  const s = useMemo(() => (w && kinds.length ? buildViews(kinds, w, board, { today, start, lang, withBoard: false, dashboard, prices }) : null),
    [w, kinds.join(), board, today, start, lang, dashboard, prices]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(''); // the last link, to open it here
  const [snapped, setSnapped] = useState(0); // Snapshot links copied: says so where the button is
  useEffect(() => { setOpened(''); setSaid(''); setSnapped(0); }, [s]);
  const [fonts, setFonts] = useState<string | null>(null);
  useEffect(() => { fontFaces().then(setFonts); }, []);
  const ready = !!s && fonts !== null;

  // ---------- The outputs ----------
  /** The page as the client opens it: a bundle on its first tab, whichever is open in the preview. */
  const page = () => {
    const el = preview.current!.cloneNode(true) as HTMLElement;
    el.querySelectorAll('input.pb-pick').forEach((r, i) => r.toggleAttribute('checked', i === 0));
    el.querySelectorAll('details').forEach((d) => d.removeAttribute('open'));
    return pageHtml(shareTitle(s!, lang), lang, el.outerHTML, fonts!);
  };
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

  const views = !s ? [] : s.kind === 'bundle' ? s.views : [s];
  const notes = !w ? [] : views.flatMap((v) => notesOf(v, board, w).filter(Boolean).map((n, i) => (views.length > 1 && i === 0 ? <><b>{NAME[v.kind as ViewKind]}:</b> {n}</> : n)));
  // Request a change (phase 18): where it goes, or how to add it.
  const via = [w?.contact?.whatsapp && `WhatsApp ${w.contact.whatsapp}`, w?.contact?.email].filter(Boolean).join(' or ');
  if (w) notes.push(via ? `Request a change opens ${via}, with the item written in: the workspace's Contact for clients, in the menu.`
    : 'No Request a change on the page: add a WhatsApp number or an email in the workspace\'s Contact for clients, in the menu.');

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
              <p className="share-sub">One or more: the client gets a tab for each.</p>
              {SEND.map((k) => {
                const [name, sub, icon] = KINDS[k];
                const on = kinds.includes(k), last = on && kinds.length === 1;
                return (
                  <label key={k} className={`share-kind${on ? ' on' : ''}`} title={last ? 'At least one view goes' : undefined}>
                    <input type="checkbox" name="share-kind" value={k} checked={on} disabled={last} onChange={(e) => toggle(k, e.target.checked)} />
                    {icon}<span><b>{name}</b><small>{sub}</small></span>
                    <i className="share-box" aria-hidden="true">{on && <Check size={12} strokeWidth={3} />}</i>
                  </label>
                );
              })}
            </fieldset>
            {(kinds.includes('plan') || kinds.includes('gantt')) && <StartDate label="Start date" className="share-field" start={start} isSet={!!board.start} onOp={onOp} />}
            <div className="share-plan" role="group" aria-label="Language and prices">
              <div className="seg share-lang" role="group" aria-label="Language of the page">
                {(['en', 'it'] as const).map((l) => <button key={l} type="button" className={lang === l ? 'on' : ''} aria-pressed={lang === l} onClick={() => setLang(l)}>{l === 'en' ? 'English' : 'Italiano'}</button>)}
              </div>
              {kinds.includes('plan') && <label className="share-check share-prices"><input type="checkbox" className="switch" checked={prices} onChange={(e) => setPrices(e.target.checked)} /> Prices and payments in the plan</label>}
            </div>
            <section className="share-who" aria-labelledby="share-live">
              <h3 className="share-label" id="share-live">Live link</h3>
              <p className="share-sub">Follows the board while Buildplan runs. The client can comment, and you can switch it off.</p>
              <OnlineShares ws={ws} board={board.id} kinds={kinds} lang={lang} prices={prices} dashboard={dashboard?.id} doc={doc?.id} ready={ready} hush={snapped} />
            </section>
            <section className="share-who" aria-labelledby="share-snapshot">
              <h3 className="share-label" id="share-snapshot">Snapshot</h3>
              <p className="share-sub">A frozen copy inside the link. It opens at once, never changes, and cannot be switched off.</p>
              <button className="ghost share-online share-snapshot" disabled={!ready} onClick={copyLink}><Link2 size={15} /> Copy a snapshot link</button>
              {snapped > 0 && (
                <p className="share-said" role="status">
                  Snapshot link copied.
                  {opened && <> <a href={opened} target="_blank" rel="noopener">Open it here <ExternalLink size={12} /></a></>}
                </p>
              )}
            </section>
            <p className="share-hint">Anyone who has a link can open it, no account needed.</p>
            {notes.length > 0 && <ul className="share-notes">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            <p className="share-hint">The PDF: pick "Save as PDF" in the print window{views.length > 1 ? ', each view on its own pages' : ''}. The page: one .html file to attach to an email, it opens offline, on a phone too{views.length > 1 ? ', with a tab for each view' : ''}.</p>
            {said && <p className="share-said bad" role="status">{said}</p>}
          </div>
          <div className="share-actions">
            <button className="primary" disabled={!ready} onClick={() => printPage(page())}><FileText size={15} /> Download PDF</button>
            <button className="ghost" disabled={!ready} onClick={download}><Download size={15} /> Download page</button>
          </div>
        </div>
        <div className="share-preview" aria-label="Preview">
          {s ? <Shared key={kinds.join()} s={s} ref={preview} lang={lang} /> : <p className="share-hint">Reading the workspace…</p>}
        </div>
      </div>
    </dialog>
  );
}

/** The address with the bundle's tab `kind` after &v=, the rest of it as it was: kept without a reload. */
export const withView = (hash: string, kind: string) => `${hash.replace(/&v=[a-z]*/, '')}&v=${kind}`;

/** The page a share link opens: the share alone, with a button to print it. Nothing is read from this computer. */
export function SharePage({ hash }: { hash: string }) {
  const [s, setS] = useState<Share | 'bad' | null>(null);
  useEffect(() => { decodeShare(hash).then(setS, () => setS('bad')); }, [hash]);
  useEffect(() => {
    if (!s || s === 'bad') return;
    document.documentElement.lang = shareLang(s);
    document.title = shareTitle(s);
  }, [s]);
  const [said, setSaid] = useShareLang(s && s !== 'bad' ? s : null);
  useEffect(() => { if (said && s && s !== 'bad') { document.documentElement.lang = said; document.title = shareTitle(s, said); } }, [s, said]);
  const it = hash.startsWith('#proposal=') || navigator.language.startsWith('it');
  if (s === 'bad') return <div className="pp-page"><p className="pp-broken">{PLAN_TEXT[it ? 'it' : 'en'].bad}</p></div>;
  if (!s) return null;
  const lang = said ?? shareLang(s);
  return (
    <div className="pp-page">
      <Shared s={s} lang={said} onLang={setSaid} open={viewInHash(hash)} onPick={(k) => history.replaceState(null, '', withView(location.hash, k))}
        stamp={s.date && PLAN_TEXT[lang].snapshot(dayText(s.date, lang))}
        actions={<button className="pp-print" onClick={() => window.print()}><FileText size={15} /> {PLAN_TEXT[lang].print}</button>} />
    </div>
  );
}
