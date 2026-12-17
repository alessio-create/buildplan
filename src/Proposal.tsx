// Share as a proposal (docs/plan.md, phase 8). ProposalView draws a proposal (src/proposal.ts) read-only, in Italian:
// the same view is the dialog's preview, the PDF (printed from a page of its own, so nothing of the app comes along),
// the downloaded page (its HTML and CSS, no script, no request) and the page a #proposal= link opens (ProposalPage).
// The same dialog shares the plan (src/plan.ts, Plan.tsx PlanView) from the Document view: the same PDF, page and link.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from 'react';
import { Download, ExternalLink, FileText, Link2, X } from 'lucide-react';
import { asModal } from './Bar.tsx';
import { api, fileUrl } from './boards.ts';
import { isImage, type Attachment, type Board, type Op, type Workspace } from './model.ts';
import {
  PROPOSAL_BASE, WARRANTY, article, decodeProposal, encodeProposal, euro, fileSlug, longDate, num, proposal, startOf, type Proposal,
} from './proposal.ts';
import { PlanView } from './Plan.tsx';
import { PLAN_TEXT, encodePlan, plan, planSlug, type Lang } from './plan.ts';
import './proposal.css';
import css from './proposal.css?inline';
import interUrl from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url';
import monoUrl from '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url';

const DAY = 86400000;
const dayN = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Gantt({ rows }: { rows: Proposal['timeline'] }) {
  const from = Math.min(...rows.map((t) => dayN(t.start)));
  const span = Math.max(...rows.map((t) => dayN(t.last))) + 1 - from;
  const at = (n: number) => `${((n - from) / span) * 100}%`;
  // The Mondays on the way, at most seven named.
  const mondays: number[] = [];
  for (let n = from; n < from + span; n++) if (new Date(n * DAY).getUTCDay() === 1) mondays.push(n);
  const step = Math.ceil(mondays.length / 7);
  const ticks = mondays.filter((_, i) => i % step === 0).filter((n) => (n - from) / span < 0.92);
  const any = (yours: boolean) => rows.some((t) => t.yours === yours);
  return (
    <div className="pp-gantt">
      <div className="pp-g-row pp-g-axisrow"><span /><div className="pp-g-axis">
        {ticks.map((n) => <span key={n} style={{ left: at(n) }}>{short(new Date(n * DAY).toISOString())}</span>)}
      </div></div>
      {rows.map((t, i) => (
        <div key={i} className="pp-g-row">
          <span title={t.title}>{t.title}</span>
          <div className="pp-g-track" title={`${longDate(t.start)} - ${longDate(t.last)}`}>
            <i className={`pp-g-bar${t.yours ? ' yours' : ''}`} style={{ left: at(dayN(t.start)), width: `${((dayN(t.last) + 1 - dayN(t.start)) / span) * 100}%` }} />
          </div>
        </div>
      ))}
      {any(true) && (
        <p className="pp-g-legend">{any(false) && <span><i />Lavoro nostro</span>}<span><i className="yours" />A cura vostra</span></p>
      )}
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
          <Gantt rows={p.timeline} />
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
          <div className="pp-board">
            {p.columns.map((c, i) => (
              <div key={i} className="pp-col" style={{ '--a': c.color } as CSSProperties}>
                <h3><i />{c.name}<small>{c.cards.length}</small></h3>
                {c.cards.map((k, j) => (
                  <div key={j} className="pp-card">
                    {k.cover && <img src={k.cover} alt="" />}
                    <span>{k.title}</span>
                    {k.labels.length > 0 && (
                      <div className="pp-tags">{k.labels.map((l, n) => <span key={n} className="pp-tag" style={{ '--a': l.color } as CSSProperties}>{l.name}</span>)}</div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </section>
      )}
      <footer className="pp-foot">Proposta preparata con Buildplan.</footer>
    </article>
  );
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

/** Print a page from a hidden frame: the print dialog shows the proposal alone, whatever is on screen. */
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

/**
 * The Share button's dialog: the start date (the board's own, set here, in the Gantt or in the Document), the board in or
 * out, a preview, and the three ways to send it. With `plan` (from the Document view), the plan in its language instead of
 * the proposal: no price, no board.
 */
export function ShareDialog({ ws, board, plan: planLang, onLang, onOp, onClose }: {
  ws: string; board: Board; plan?: Lang; onLang?: (l: Lang) => void; onOp: (op: Op) => void; onClose: () => void;
}) {
  const [w, setW] = useState<Workspace | null>(null);
  // What the dialog says back (the app's toast sits under a modal dialog).
  const [said, setSaid] = useState('');
  useEffect(() => { api.get(ws).then(setW, (e) => setSaid((e as Error).message)); }, [ws]);
  const today = useMemo(localDay, []);
  const start = startOf(board, today);
  const setStart = (iso: string) => onOp({ kind: 'start', start: iso });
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
  const p = useMemo(() => (w ? proposal(w, board, { start, withBoard, today, covers: withCovers && covers ? covers : undefined }) : null), [w, board, start, withBoard, withCovers, covers, today]);
  const pl = useMemo(() => (w && planLang ? plan(w, board, { today, lang: planLang }) : null), [w, board, planLang, today]);
  const view = useRef<HTMLElement>(null);
  const [link, setLink] = useState('');
  useEffect(() => { setLink(''); setSaid(''); }, [p, pl]);
  const [fonts, setFonts] = useState<string | null>(null);
  useEffect(() => { fontFaces().then(setFonts); }, []);
  const ready = !!p && (!planLang || !!pl) && covers !== null && fonts !== null;
  const hash = planLang ? 'plan' : 'proposal';

  const html = () => (pl
    ? pageHtml(`${PLAN_TEXT[pl.lang].eyebrow} · ${pl.board} · ${pl.client}`, pl.lang, view.current!.outerHTML, fonts!)
    : pageHtml(`Proposta · ${p!.board} · ${p!.client}`, 'it', view.current!.outerHTML, fonts!));
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html()], { type: 'text/html' }));
    a.download = `${pl ? planSlug(pl) : fileSlug(p!)}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copyLink = async () => {
    const code = pl ? await encodePlan(pl) : await encodeProposal(p!);
    setLink(code);
    const url = `${PROPOSAL_BASE}#${hash}=${code}`;
    try { await navigator.clipboard.writeText(url); setSaid('Link copied. It opens for others only once the public page is on: until then, send the page or the PDF.'); } catch { prompt('Copy this link', url); }
  };
  const noDays = board.cards.filter((c) => !((c.days ?? 0) > 0)).length;
  const sum = w?.payments.reduce((a, b) => a + b, 0) ?? 100;

  return (
    <dialog ref={asModal} className="modal-back share-back" aria-label={planLang ? 'Share the plan' : 'Share as a proposal'} onClose={onClose} onClick={onClose}>
      <div className="share" onClick={(e) => e.stopPropagation()}>
        <div className="share-side">
          <div className="share-head">
            <h2>{planLang ? 'Share the plan' : 'Share as a proposal'}</h2>
            <button className="ghost icon" aria-label="Close" onClick={onClose}><X size={16} /></button>
          </div>
          <p className="share-hint">{planLang
            ? 'What the client reads: the phases in time order, each activity with what it is, its steps, how long and when; their own activities apart; the open questions. Never prices, hours, comments, activity or files.'
            : 'What the client reads, in Italian: the phases with hours and price, the timeline, the payments and the board. Never comments, activity, checklists or files.'}</p>
          <label className="share-field">Start date<input type="date" value={start} onChange={(e) => { if (e.target.value) setStart(e.target.value); }} /></label>
          {planLang && onLang && (
            <div className="seg share-lang" role="group" aria-label="Language of the plan">
              {(['en', 'it'] as const).map((l) => <button key={l} type="button" className={planLang === l ? 'on' : ''} aria-pressed={planLang === l} onClick={() => onLang(l)}>{l === 'en' ? 'English' : 'Italiano'}</button>)}
            </div>
          )}
          {!planLang && <label className="share-check"><input type="checkbox" checked={withBoard} onChange={(e) => setWithBoard(e.target.checked)} /> Include the board</label>}
          {!planLang && withCover.length > 0 && (
            <label className="share-check"><input type="checkbox" checked={withCovers} disabled={!withBoard} onChange={(e) => setWithCovers(e.target.checked)} /> Card covers</label>
          )}
          {w && planLang && pl && (
            <ul className="share-notes">
              {pl.yours.length > 0 && <li>{pl.yours.length === 1 ? '1 card has' : `${pl.yours.length} cards have`} no hours: listed as the client's own activities.</li>}
              {noDays > 0 && <li>{noDays === 1 ? '1 card has' : `${noDays} cards have`} no days: no dates, and listed under the open questions.</li>}
              <li>Only the first paragraph of a description goes in: keep internal notes after it.</li>
            </ul>
          )}
          {w && !planLang && (
            <ul className="share-notes">
              {!p?.phases.length && <li>No card has hours yet: the price is 0 €.</li>}
              {p && p.yours.length > 0 && <li>{p.yours.length === 1 ? '1 card has' : `${p.yours.length} cards have`} no hours: listed as «A cura vostra», the client's own tasks, with no price.</li>}
              {noDays > 0 && <li>{noDays === 1 ? '1 card has' : `${noDays} cards have`} no days: not on the timeline.</li>}
              {w.payments.length > 0 && Math.abs(sum - 100) > 1e-9 && <li>This workspace's payments add up to {sum}, not 100: no payment rows.</li>}
              <li>Price at {euro(w.rate)} an hour, paid {w.payments.join(' / ') || 'in one go'}: set in the board menu, the workspace's Rate and payments.</li>
            </ul>
          )}
          <div className="share-actions">
            <button className="primary" disabled={!ready} onClick={() => printPage(html())}><FileText size={15} /> Download PDF</button>
            <button className="ghost" disabled={!ready} onClick={download}><Download size={15} /> Download page</button>
            <button className="ghost" disabled={!ready} onClick={copyLink}><Link2 size={15} /> Copy link</button>
          </div>
          <p className="share-warn">
            The link opens for others only once the public page is on (a copy of Buildplan on GitHub Pages, not turned on yet). Until then, send the page or the PDF.
            {link && <> <a href={`${location.origin}${location.pathname}#${hash}=${link}`} target="_blank" rel="noopener">Open it here <ExternalLink size={12} /></a></>}
          </p>
          {said && <p className="share-said" role="status">{said}</p>}
          <p className="share-hint">
            PDF: pick "Save as PDF" in the print window. The page is one .html file to attach to an email: it opens offline, on a phone too.
          </p>
        </div>
        <div className="share-preview" aria-label="Preview">
          {pl ? <PlanView p={pl} ref={view} /> : p && !planLang ? <ProposalView p={p} ref={view} /> : <p className="share-hint">Reading the workspace…</p>}
        </div>
      </div>
    </dialog>
  );
}

/** The page a #proposal= link opens: the proposal alone, with a button to print it. Nothing is read from this computer. */
export function ProposalPage({ code }: { code: string }) {
  const [p, setP] = useState<Proposal | 'bad' | null>(null);
  useEffect(() => { decodeProposal(code).then(setP, () => setP('bad')); }, [code]);
  useEffect(() => {
    document.documentElement.lang = 'it';
    if (p && p !== 'bad') document.title = `Proposta · ${p.board} · ${p.client}`;
  }, [p]);
  if (p === 'bad') return <div className="pp-page"><p className="pp-broken">Questo link non è valido o è incompleto: chiedete a chi ve l'ha mandato di inviarlo di nuovo.</p></div>;
  if (!p) return null;
  return (
    <div className="pp-page">
      <div className="pp-bar pp-noprint"><button onClick={() => window.print()}><FileText size={15} /> Scarica PDF</button></div>
      <ProposalView p={p} />
    </div>
  );
}
