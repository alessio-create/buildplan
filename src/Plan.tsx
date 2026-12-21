// The board as a plan the client reads (src/plan.ts). PlanView draws it on the proposal's sheet (proposal.css): read-only
// in Share's preview, the PDF, the downloaded page and a link's page (Proposal.tsx SharePage); editable in the Document view,
// where the board's description, each activity's title, first paragraph, hours and days are written to the board and its
// cards (the same ops and checks as the card window), and "Add activity" makes a card in a phase. The view changes as the
// board does, Claude's edits included. Its sections, top to bottom: the description and the key figures, the timeline by
// phase, the milestones, the phases with their activities, the idea behind the work (read only here: edited in the card),
// what the client does, the open questions, the price and payments (only with Prices on) and the next steps. A section
// with nothing in it is left out.
import { useState, type CSSProperties, type KeyboardEvent, type Ref } from 'react';
import { Plus } from 'lucide-react';
import { Ask } from './Ask.tsx';
import { Talk } from './Talk.tsx';
import { ASK_TEXT } from './contact.ts';
import { StartDate, ViewTip, deliveryMeta } from './Bar.tsx';
import { ABOUT_MAX, applyOp, today, type Board, type Op, type View, type WorkspaceInfo } from './model.ts';
import { PLAN_TEXT, activityOps, dayText, plan, planEuro, planNum, withFirst, type Lang, type Plan, type PlanActivity } from './plan.ts';
import { firstPara, startOf } from './proposal.ts';
import './proposal.css';
import './plan.css';

const DAY = 86400000;
const dayN = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type Bar = { title: string; start: string; last: string; yours: boolean; done?: boolean; ref?: string }; // done: only a Gantt share's bars say it
/**
 * A timeline: a label and a bar per row on one scale, in groups (a phase's name and dot over its bars; a group with no
 * name: its bars alone, in its colour). The proposal's, the Gantt share's and the plan's (one row per phase).
 */
/** `asks`: the view's name on a shared page, each bar and each phase (a group with its colour) with Ask for a change (src/Ask.tsx). */
export function Gantt({ groups, lang, asks }: { groups: { name?: string; color?: string; bars: Bar[] }[]; lang: Lang; asks?: string }) {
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
  const T = lang === 'it' ? { ours: 'Lavoro nostro', yours: 'A cura vostra', done: 'Fatto', todo: 'Da fare' } : { ours: 'Our work', yours: 'Your activities', done: 'Done', todo: 'To do' };
  const states = rows.some((t) => t.done !== undefined); // a Gantt shared since the bars say what is done: filled done, outlined to do
  return (
    <div className={`pp-gantt${asks ? ' asks' : ''}`}>
      <div className="pp-g-row pp-g-axisrow"><span /><div className="pp-g-axis">
        {ticks.map((n) => <span key={n} style={{ left: at(n) }}>{short(new Date(n * DAY).toISOString())}</span>)}
      </div></div>
      {groups.map((g, i) => (
        <div key={i} className="pp-g-group" style={g.color ? { '--a': g.color } as CSSProperties : undefined}>
          {g.name && (
            <div className="pp-g-phase">{g.color && <i aria-hidden="true" />}{g.name}
              {asks && g.color && g.bars.length > 0 && <Ask icon end about={{
                lang, view: asks, item: ASK_TEXT[lang].phase(g.name),
                start: g.bars.reduce((a, t) => (t.start < a ? t.start : a), g.bars[0].start), last: g.bars.reduce((a, t) => (t.last > a ? t.last : a), g.bars[0].last),
              }} />}
            </div>
          )}
          {g.bars.map((t, j) => (
            <div key={j} className="pp-g-row">
              <span title={t.title}>{t.title}</span>
              <div className="pp-g-track" title={`${dayText(t.start, lang)} - ${dayText(t.last, lang)}${t.done === undefined ? '' : `, ${t.done ? T.done : T.todo}`}`}>
                <i className={`pp-g-bar${t.yours ? ' yours' : ''}${t.done === false ? ' todo' : t.done ? ' done' : ''}`} style={{ left: at(dayN(t.start)), width: `${((dayN(t.last) + 1 - dayN(t.start)) / span) * 100}%` }} />
              </div>
              {asks && <Ask icon end about={{ lang, view: asks, item: t.title, start: t.start, last: t.last }} />}
              {asks && <Talk icon item={t.ref} title={t.title} />}
            </div>
          ))}
        </div>
      ))}
      {states ? (
        <p className="pp-g-legend"><span><i />{T.done}</span><span><i className="todo" />{T.todo}</span>{any(true) && <span><i className="yours" />{T.yours}</span>}</p>
      ) : any(true) && (
        <p className="pp-g-legend">{any(false) && <span><i />{T.ours}</span>}<span><i className="yours" />{T.yours}</span></p>
      )}
    </div>
  );
}

/**
 * A text edited where it stands: leaving it or Enter saves (Ctrl + Enter in a text with `newlines`), Escape puts it back.
 * While it has the cursor it shows what is typed and the card's value; otherwise `shown` (the text as the client reads it)
 * or the card's value, which the board may change meanwhile. `area`: a text area that grows with its text, so a long
 * title wraps instead of being cut. An `onSave` that throws keeps what was typed, and says why under the field until
 * it is changed or put back.
 */
function Edit({ value, shown, onSave, label, area, newlines, className = '', placeholder, type, min, title, maxLength }: {
  value: string; shown?: string; onSave: (v: string) => void; label: string; area?: boolean; newlines?: boolean; className?: string; placeholder?: string; type?: string; min?: number; title?: string; maxLength?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const [said, setSaid] = useState(''); // why the last save was refused
  const props = {
    className: `pd-edit ${className}`, 'aria-label': label, placeholder, title, maxLength, value: draft ?? (focus ? value : shown ?? value),
    'aria-invalid': said ? true : undefined,
    onFocus: () => setFocus(true),
    onChange: (e: { target: { value: string } }) => { setSaid(''); setDraft(e.target.value); },
    onBlur: () => {
      setFocus(false);
      if (draft !== null && draft !== value) {
        try { onSave(draft); } catch (err) { setSaid((err as Error).message); return; } // refused: what was typed stays
      }
      setDraft(null);
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') { e.preventDefault(); setDraft(null); setSaid(''); requestAnimationFrame(() => (e.target as HTMLElement).blur()); }
      if (e.key === 'Enter' && (!newlines || e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.blur(); }
    },
  };
  const field = area ? <textarea rows={1} {...props} /> : <input type={type} min={min} step={type === 'number' ? 0.5 : undefined} {...props} />;
  return said ? <>{field}<small className="pd-said" role="alert">{said}</small></> : field;
}

/** "Add activity": a title, its hours and days; Enter or Add makes the card in the board's first column, in this phase. What is refused is said here. */
function AddActivity({ lang, phase, billed, onAdd }: { lang: Lang; phase?: string; billed: boolean; onAdd: (a: { title: string; hours?: number; days?: number }) => void }) {
  const [open, setOpen] = useState(false);
  const [a, setA] = useState({ title: '', hours: '', days: '' });
  const [said, setSaid] = useState('');
  const n = (v: string) => (v.trim() === '' ? undefined : Number(v));
  if (!open) return <button type="button" className="pd-add" onClick={() => setOpen(true)}><Plus size={14} /> Add activity</button>;
  const add = () => {
    if (!a.title.trim()) return;
    try { onAdd({ title: a.title.trim(), hours: n(a.hours), days: n(a.days) }); } catch (e) { setSaid((e as Error).message); return; }
    setSaid('');
    setA({ title: '', hours: '', days: '' });
  };
  return (
    <form className="pd-new" aria-label={`New activity${phase ? ` in ${phase}` : ''}`} onSubmit={(e) => { e.preventDefault(); add(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } }}>
      <input autoFocus value={a.title} maxLength={500} placeholder={lang === 'it' ? 'Titolo dell\'attività' : 'Activity title'} aria-label="Activity title" onChange={(e) => setA({ ...a, title: e.target.value })} />
      <label>Hours<input type="number" min={0} step={0.5} value={a.hours} placeholder="None" aria-label="Hours" onChange={(e) => setA({ ...a, hours: e.target.value })} /></label>
      <label>Days<input type="number" min={0} step={0.5} value={a.days} placeholder="None" aria-label="Working days" onChange={(e) => setA({ ...a, days: e.target.value })} /></label>
      <button type="submit" className="primary small" disabled={!a.title.trim()}>Add</button>
      <button type="button" className="ghost small" onClick={() => setOpen(false)}>Done</button>
      {said && <small className="pd-said" role="alert">{said}</small>}
      <small>{billed ? 'With no hours it goes under the client\'s activities.' : 'No hours: the client\'s own activity, with no price.'}</small>
    </form>
  );
}

/** What the app passes to edit the plan where it stands. */
type Editing = { board: Board; perDay: number; onOp: (op: Op) => void; onOpenCard: (id: string) => void };

/** The plan on the proposal's sheet. With `edit`, its description and activities are edited in place and new ones added. */
export function PlanView({ p, ref, edit }: { p: Plan; ref?: Ref<HTMLElement>; edit?: Editing }) {
  const T = PLAN_TEXT[p.lang];
  const day = (iso: string) => dayText(iso, p.lang);
  const card = (id?: string) => (edit && id ? edit.board.cards.find((c) => c.id === id) : undefined);
  const set = (id: string, fields: Omit<Extract<Op, { kind: 'card' }>, 'kind' | 'cardId'>) => edit!.onOp({ kind: 'card', cardId: id, ...fields });
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  /** Add an activity in the phase of label `labelId` (none: no phase): plan.ts activityOps, which throws what is refused. */
  const add = (labelId: string | undefined, a: { title: string; hours?: number; days?: number }, wait = true) => {
    for (const op of activityOps(edit!.board, labelId, a, today(), edit!.perDay, wait)) edit!.onOp(op);
  };
  const activity = (a: PlanActivity, i: number) => {
    const c = card(a.id);
    return (
      <li key={a.id ?? i} className="pd-act" data-card={edit ? a.id : undefined}>
        {c ? (
          <>
            <div className="pd-act-head">
              <Edit area className="pd-title" value={c.title} shown={a.title} label="Activity title" onSave={(t) => { if (t.trim()) set(c.id, { title: t.replace(/\s*\n\s*/g, ' ') }); }} />
              <button type="button" className="ghost small pd-open" onClick={() => edit!.onOpenCard(c.id)}>Open card</button>
            </div>
            <Edit area newlines className="pd-text" value={firstPara(c.description)} shown={a.text} label="What it is" placeholder="What it is, in a sentence the client understands"
              onSave={(t) => set(c.id, { description: withFirst(c.description, t) })} />
            <div className="pd-nums">
              <label>Hours<Edit type="number" min={0} value={c.hours === undefined ? '' : String(c.hours)} label="Hours" placeholder="None" onSave={(v) => set(c.id, { hours: num(v) })} /></label>
              <label>Days<Edit type="number" min={0} value={c.days === undefined ? '' : String(c.days)} label="Working days" placeholder="None" onSave={(v) => set(c.id, { days: num(v) })} /></label>
            </div>
          </>
        ) : (
          <>
            <b className="pd-title">{a.title}</b>
            {a.text && <p className="pd-text">{a.text}</p>}
          </>
        )}
        <p className="pd-when">
          {a.days ? T.days(a.days) : T.noDates}{a.start && a.last && <>, {T.when(day(a.start), day(a.last))}</>}
          {a.who && <> · {T.who}: {a.who}</>}
        </p>
        {a.steps.length > 0 && (
          <div className="pd-steps"><span>{T.steps}</span><ul>{a.steps.map((s, j) => <li key={j}>{s}</li>)}</ul></div>
        )}
        {!edit && (
          <div className="pp-item-acts">
            <Ask about={{ lang: p.lang, view: T.eyebrow, item: a.title, start: a.start, last: a.last }} />
            <Talk item={a.ref} title={a.title} />
          </div>
        )}
      </li>
    );
  };
  // A phase label with no activity yet still gets its heading in the editor, so "Add activity" can fill it.
  const emptyPhases = edit ? edit.board.labels.filter((l) => l.group === 'phase' && !p.phases.some((f) => f.labelId === l.id)) : [];
  const dated = p.phases.filter((f) => f.start && f.last);
  const count = p.phases.reduce((n, f) => n + f.activities.length, 0) + p.yours.length;
  const named = p.phases.filter((f) => f.labelId || f.color).map((f) => f.name);
  const euro = (n: number) => planEuro(n, p.lang);
  return (
    <article className={`pp pd${edit ? ' editing' : ''}`} lang={p.lang} ref={ref}>
      <header className="pp-head">
        <p className="pp-eyebrow">{T.eyebrow}</p>
        <h1>{p.board}</h1>
        <p className="pp-meta">{T.for} {p.client}{p.date && <> · {day(p.date)}</>}</p>
        {edit ? (
          <Edit area newlines className="pd-about" value={edit.board.description ?? ''} shown={p.about} label="Project description" maxLength={ABOUT_MAX}
            placeholder={T.about(p.board, p.client, named)} title="A few lines on the project, for the client. Empty: the plan writes them from the board."
            onSave={(t) => { const op: Op = { kind: 'about', description: t }; applyOp(structuredClone(edit.board), op); edit.onOp(op); }} />
        ) : p.about && <p className="pd-about">{p.about}</p>}
        <dl className="pp-figures">
          <div><dt>{T.start}</dt><dd>{day(p.start)}</dd></div>
          <div><dt>{T.end}</dt><dd>{p.end ? day(p.end) : T.toSet}</dd></div>
          <div><dt>{T.phaseCount}</dt><dd>{p.phases.length}</dd></div>
          <div><dt>{T.activities}</dt><dd>{count}</dd></div>
        </dl>
      </header>

      {dated.length > 0 && (
        <section className="pp-sec pd-timeline">
          <h2>{T.timeline}</h2>
          <Gantt groups={dated.map((f) => ({ color: f.color, bars: [{ title: f.name, start: f.start!, last: f.last!, yours: false }] }))} lang={p.lang} />
          <p className="pp-note">{T.intro(p.board, day(p.start), p.end && day(p.end))} {T.workdays}</p>
        </section>
      )}

      {p.milestones.length > 0 && (
        <section className="pp-sec">
          <h2>{T.milestones}</h2>
          <ol className="pd-miles">
            {p.milestones.map((m, i) => (
              <li key={i}>
                <span className="pd-miles-day">{m.date ? day(m.date) : T.noDates}</span>
                <b>{m.end ? T.phaseEnd(m.title) : m.title}</b>
                {m.end && m.date === p.end && i === p.milestones.length - 1 && <small>{T.end}</small>}
                {!edit && <Ask end about={{ lang: p.lang, view: T.eyebrow, item: ASK_TEXT[p.lang].milestone(m.end ? T.phaseEnd(m.title) : m.title), ...(m.date && { start: m.date, last: m.date }) }} />}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="pp-sec">
        <h2>{T.phases}</h2>
        {!p.phases.length && !emptyPhases.length && <p className="pp-lead">{T.none}</p>}
        {p.phases.map((f, i) => (
          <section key={i} className="pd-phase" style={{ '--a': f.color ?? 'transparent' } as CSSProperties}>
            <div className="pd-phase-head">
              <h3><span className="pp-n">{String(i + 1).padStart(2, '0')}</span>{f.color && <i aria-hidden="true" />}{f.name}
                {f.start && f.last && <small>{T.when(day(f.start), day(f.last))}</small>}</h3>
              {!edit && <Ask end about={{ lang: p.lang, view: T.eyebrow, item: ASK_TEXT[p.lang].phase(f.name), start: f.start, last: f.last }} />}
            </div>
            <ol className="pd-acts">{f.activities.map(activity)}</ol>
            {edit && <AddActivity lang={p.lang} phase={f.labelId && f.name} billed onAdd={(a) => add(f.labelId, a)} />}
          </section>
        ))}
        {emptyPhases.map((l) => (
          <section key={l.id} className="pd-phase" style={{ '--a': l.color } as CSSProperties}>
            <h3><span className="pp-n">··</span><i aria-hidden="true" />{l.name}<small>No activity yet</small></h3>
            <AddActivity lang={p.lang} phase={l.name} billed onAdd={(a) => add(l.id, a)} />
          </section>
        ))}
        {edit && !p.phases.some((f) => !f.labelId) && (
          <section className="pd-phase"><h3><span className="pp-n">··</span>{T.other}</h3><AddActivity lang={p.lang} billed onAdd={(a) => add(undefined, a)} /></section>
        )}
      </section>

      {p.ideas && p.ideas.length > 0 && (
        <section className="pp-sec">
          <h2>{T.ideas}</h2>
          <p className="pp-lead">{T.ideasNote}</p>
          {p.ideas.map((g, i) => (
            <section key={i} className="pd-phase" style={{ '--a': g.color ?? 'transparent' } as CSSProperties}>
              <h3>{g.color && <i aria-hidden="true" />}{g.name}</h3>
              <ol className="pd-acts">
                {g.items.map((x, j) => <li key={j} className="pd-act"><b className="pd-title">{x.title}</b><p className="pd-text">{x.idea}</p></li>)}
              </ol>
            </section>
          ))}
        </section>
      )}

      {(p.yours.length > 0 || edit) && (
        <section className="pp-sec">
          <h2>{T.yours}</h2>
          <p className="pp-lead">{T.yoursNote}</p>
          {p.yours.length > 0 && <ol className="pd-acts">{p.yours.map(activity)}</ol>}
          {edit && <AddActivity lang={p.lang} billed={false} onAdd={(a) => add(undefined, { ...a, hours: undefined }, false)} />}
        </section>
      )}

      {p.questions.length > 0 && (
        <section className="pp-sec">
          <h2>{T.questions}</h2>
          <ul className="pd-questions">{p.questions.map((q, i) => <li key={i}><b>{q.title}</b>: {q.why === 'research' ? T.research : T.noDays}.</li>)}</ul>
        </section>
      )}

      {p.price && (
        <section className="pp-sec pp-sec-price">
          <h2>{T.price}</h2>
          {p.price.hours > 0 ? (
            <>
              <ol className="pp-rows">
                {p.price.phases.map((f, i) => (
                  <li key={i} className="pp-row"><span className="pp-n">{String(i + 1).padStart(2, '0')}</span><div><b>{f.name}</b></div>
                    <span className="pp-h">{planNum(f.hours, p.lang)} h</span><span className="pp-e">{euro(f.euro)}</span></li>
                ))}
                <li className="pp-row pp-total"><span className="pp-n" /><div>{T.total}</div><span className="pp-h">{planNum(p.price.hours, p.lang)} h</span><span className="pp-e">{euro(p.price.total)}</span></li>
              </ol>
              <p className="pp-price"><b>{euro(p.price.total)}</b><span>{T.priceLine(planNum(p.price.hours, p.lang), euro(p.price.rate))}</span></p>
              {p.price.payments.length > 0 && (
                <ol>
                  {p.price.payments.map((x, i) => (
                    <li key={i} className="pp-pay"><span className="pp-n">{planNum(x.share, p.lang)}%</span><span>{x.when}</span><span className="pp-e">{euro(x.euro)}</span></li>
                  ))}
                </ol>
              )}
              <ul className="pp-terms"><li>{T.vat}</li><li>{T.warranty}</li></ul>
            </>
          ) : <p className="pp-lead">{T.noHours}</p>}
        </section>
      )}

      {p.next.length > 0 && (
        <section className="pp-sec">
          <h2>{T.next}</h2>
          <ul className="pd-next">
            {p.next.map((n, i) => (
              <li key={i} className={n.now ? 'now' : n.late ? 'late' : undefined}>
                <b>{n.title}</b>
                <span>{n.now ? T.now : n.late && n.start ? T.late(day(n.start)) : n.start ? T.starts(day(n.start)) : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer className="pp-foot">{T.foot}</footer>
    </article>
  );
}

/**
 * The Document view: the plan, edited where it stands, under its bar: start date, language and Prices (the price and
 * payments section, off until switched on). Share is the top bar's.
 */
export function DocumentView({ board, ws, perDay, view, onOp, onOpenCard }: {
  board: Board; ws: WorkspaceInfo; perDay: number; view: View; onOp: (op: Op) => void; onOpenCard: (id: string) => void;
}) {
  const lang: Lang = view.lang ?? 'en';
  const p = plan({ name: ws.name, hoursADay: perDay, rate: ws.rate, payments: ws.payments }, board, { today: today(), lang, prices: view.prices === true });
  return (
    <section className="doc-view" aria-label={`${board.name}, plan document`}>
      <div className="doc-bar view-bar">
        <h1 className="view-title">{board.name}</h1>
        <span className="view-meta">{deliveryMeta(!!board.start, p.end)}</span>
        <div className="view-tools">
          <StartDate label="Start" className="doc-field view-date" start={startOf(board, today())} isSet={!!board.start} onOp={onOp} />
          <div className="seg doc-lang" role="group" aria-label="Language of the plan">
            {(['en', 'it'] as const).map((l) => (
              <button key={l} type="button" className={lang === l ? 'on' : ''} aria-pressed={lang === l} aria-label={l === 'en' ? 'English' : 'Italiano'} onClick={() => onOp({ kind: 'view', viewId: view.id, lang: l })}>
                <span className="doc-long">{l === 'en' ? 'English' : 'Italiano'}</span><span className="doc-short">{l.toUpperCase()}</span>
              </button>
            ))}
          </div>
          <label className="doc-prices" title="The price and payments section: the hours by phase at the workspace's rate, the total and the payments">
            <input type="checkbox" className="switch" aria-label="Prices" checked={view.prices === true} onChange={(e) => onOp({ kind: 'view', viewId: view.id, prices: e.target.checked })} />
            <span className="doc-long">Prices</span><span className="doc-short" aria-hidden="true">€</span>
          </label>
          <ViewTip>The plan the client reads, written from the board. The description, titles, texts, hours and days are edited where they stand. Prices adds the price and payments (the workspace's rate and split); off, Share sends no hours or prices.</ViewTip>
        </div>
      </div>
      <div className="doc-sheet"><PlanView p={p} edit={{ board, perDay, onOp, onOpenCard }} /></div>
    </section>
  );
}
