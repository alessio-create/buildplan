// The board as a plan the client reads (src/plan.ts). PlanView draws it on the proposal's sheet (proposal.css): read-only
// in Share's preview, the PDF, the downloaded page and the #plan= link page (PlanPage); editable in the Document view,
// where each activity's title, first paragraph, hours and days are written to its card (the same ops and checks as the
// card window), and "Add activity" makes a card in a phase. The view changes as the board does, Claude's edits included.
import { useEffect, useState, type CSSProperties, type KeyboardEvent, type Ref } from 'react';
import { FileText, Link2, Plus } from 'lucide-react';
import { newId, today, type Board, type Op, type View } from './model.ts';
import { PLAN_TEXT, dayText, decodePlan, plan, type Lang, type Plan, type PlanActivity } from './plan.ts';
import { boardSchedule, startOf } from './proposal.ts';
import './proposal.css';
import './plan.css';

/**
 * A text edited where it stands: leaving it or Enter saves (Ctrl + Enter in a text with `newlines`), Escape puts it back.
 * While it has the cursor it shows what is typed and the card's value; otherwise `shown` (the text as the client reads it)
 * or the card's value, which the board may change meanwhile. `area`: a text area that grows with its text, so a long
 * title wraps instead of being cut.
 */
function Edit({ value, shown, onSave, label, area, newlines, className = '', placeholder, type, min }: {
  value: string; shown?: string; onSave: (v: string) => void; label: string; area?: boolean; newlines?: boolean; className?: string; placeholder?: string; type?: string; min?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [focus, setFocus] = useState(false);
  const props = {
    className: `pd-edit ${className}`, 'aria-label': label, placeholder, value: draft ?? (focus ? value : shown ?? value),
    onFocus: () => setFocus(true),
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: () => { if (draft !== null && draft !== value) onSave(draft); setDraft(null); setFocus(false); },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') { e.preventDefault(); setDraft(null); requestAnimationFrame(() => (e.target as HTMLElement).blur()); }
      if (e.key === 'Enter' && (!newlines || e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.blur(); }
    },
  };
  return area ? <textarea rows={1} {...props} /> : <input type={type} min={min} step={type === 'number' ? 0.5 : undefined} {...props} />;
}

/** "Add activity": a title, its hours and days; Enter or Add makes the card in the board's first column, in this phase. */
function AddActivity({ lang, phase, billed, onAdd }: { lang: Lang; phase?: string; billed: boolean; onAdd: (a: { title: string; hours?: number; days?: number }) => void }) {
  const [open, setOpen] = useState(false);
  const [a, setA] = useState({ title: '', hours: '', days: '' });
  const n = (v: string) => (v.trim() === '' ? undefined : Number(v));
  if (!open) return <button type="button" className="pd-add" onClick={() => setOpen(true)}><Plus size={14} /> Add activity</button>;
  const add = () => {
    if (!a.title.trim()) return;
    onAdd({ title: a.title.trim(), hours: n(a.hours), days: n(a.days) });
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
      <small>{billed ? 'With no hours it goes under the client\'s activities.' : 'No hours: the client\'s own activity, with no price.'}</small>
    </form>
  );
}

/** What the app passes to edit the plan where it stands. */
type Editing = { board: Board; onOp: (op: Op) => void; onOpenCard: (id: string) => void };

/** The plan on the proposal's sheet. With `edit`, its activities are edited in place and new ones added. */
export function PlanView({ p, ref, edit }: { p: Plan; ref?: Ref<HTMLElement>; edit?: Editing }) {
  const T = PLAN_TEXT[p.lang];
  const day = (iso: string) => dayText(iso, p.lang);
  const card = (id?: string) => (edit && id ? edit.board.cards.find((c) => c.id === id) : undefined);
  const set = (id: string, fields: Omit<Extract<Op, { kind: 'card' }>, 'kind' | 'cardId'>) => edit!.onOp({ kind: 'card', cardId: id, ...fields });
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  /**
   * A new activity in a phase waits for the one of that phase that ends last (in an empty phase, the last of the phases
   * before it in the labels' order), so it lands at the end of its phase and never moves the phase to day one. One with no
   * phase waits for the last activity with no phase; the client's own activities wait for nothing.
   */
  const add = (phase: string | undefined, a: { title: string; hours?: number; days?: number }, wait = true) => {
    const b = edit!.board;
    const id = newId();
    const phases = b.labels.filter((l) => l.group === 'phase');
    const label = phases.find((l) => l.name === phase);
    const before = label ? phases.slice(0, phases.indexOf(label) + 1) : [];
    const inPhase = (ls: typeof phases) => (c: Board['cards'][number]) => (c.hours ?? 0) > 0 && (label ? c.labelIds.some((x) => ls.some((l) => l.id === x)) : !c.labelIds.some((x) => phases.some((l) => l.id === x)));
    const rows = boardSchedule(b, startOf(b, today()));
    const own = rows.filter((r) => inPhase(label ? [label] : [])(r.card));
    const last = (own.length ? own : label ? rows.filter((r) => inPhase(before)(r.card)) : []).reduce<typeof rows[number] | undefined>((x, r) => (!x || r.last > x.last ? r : x), undefined);
    edit!.onOp({ kind: 'addCard', columnId: b.columns[0].id, title: a.title, id });
    edit!.onOp({
      kind: 'card', cardId: id, ...(label && { labelIds: [label.id] }), ...(a.hours !== undefined && { hours: a.hours }), ...(a.days !== undefined && { days: a.days }),
      ...(wait && last && { dependsOn: [last.card.id] }),
    });
  };
  const activity = (a: PlanActivity, i: number) => {
    const c = card(a.id);
    const rest = c ? c.description.trim().split(/\n\s*\n/).slice(1).join('\n\n') : ''; // the paragraphs after the first, never shown: kept as they are
    return (
      <li key={a.id ?? i} className="pd-act" data-card={edit ? a.id : undefined}>
        {c ? (
          <>
            <div className="pd-act-head">
              <Edit area className="pd-title" value={c.title} label="Activity title" onSave={(t) => { if (t.trim()) set(c.id, { title: t.replace(/\s*\n\s*/g, ' ') }); }} />
              <button type="button" className="ghost small pd-open" onClick={() => edit!.onOpenCard(c.id)}>Open card</button>
            </div>
            <Edit area newlines className="pd-text" value={c.description.trim().split(/\n\s*\n/)[0] ?? ''} shown={a.text} label="What it is" placeholder="What it is, in a sentence the client understands"
              onSave={(t) => set(c.id, { description: [t.trim(), rest].filter(Boolean).join('\n\n') })} />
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
      </li>
    );
  };
  const phaseNames = new Set(p.phases.map((f) => f.name));
  // A phase label with no activity yet still gets its heading in the editor, so "Add activity" can fill it.
  const emptyPhases = edit ? edit.board.labels.filter((l) => l.group === 'phase' && !phaseNames.has(l.name)) : [];
  return (
    <article className={`pp pd${edit ? ' editing' : ''}`} lang={p.lang} ref={ref}>
      <header className="pp-head">
        <p className="pp-eyebrow">{T.eyebrow}</p>
        <h1>{p.board}</h1>
        <p className="pp-meta">{T.for} {p.client}{p.date && <> · {day(p.date)}</>}</p>
        <dl className="pp-figures pd-figures">
          <div><dt>{T.start}</dt><dd>{day(p.start)}</dd></div>
          <div><dt>{T.end}</dt><dd>{p.end ? day(p.end) : T.toSet}</dd></div>
          <div><dt>{T.activities}</dt><dd>{p.phases.reduce((n, f) => n + f.activities.length, 0) + p.yours.length}</dd></div>
        </dl>
        <p className="pp-lead">{T.intro(p.board, day(p.start), p.end && day(p.end))} {T.workdays}</p>
      </header>

      <section className="pp-sec">
        <h2>{T.phases}</h2>
        {!p.phases.length && !emptyPhases.length && <p className="pp-lead">{T.none}</p>}
        {p.phases.map((f, i) => (
          <section key={i} className="pd-phase" style={{ '--a': f.color ?? 'transparent' } as CSSProperties}>
            <h3><span className="pp-n">{String(i + 1).padStart(2, '0')}</span>{f.color && <i aria-hidden="true" />}{f.name}
              {f.start && f.last && <small>{T.when(day(f.start), day(f.last))}</small>}</h3>
            <ol className="pd-acts">{f.activities.map(activity)}</ol>
            {edit && <AddActivity lang={p.lang} phase={f.name === T.other ? undefined : f.name} billed onAdd={(a) => add(f.name === T.other ? undefined : f.name, a)} />}
          </section>
        ))}
        {emptyPhases.map((l) => (
          <section key={l.id} className="pd-phase" style={{ '--a': l.color } as CSSProperties}>
            <h3><span className="pp-n">··</span><i aria-hidden="true" />{l.name}<small>No activity yet</small></h3>
            <AddActivity lang={p.lang} phase={l.name} billed onAdd={(a) => add(l.name, a)} />
          </section>
        ))}
        {edit && !p.phases.some((f) => f.name === T.other) && (
          <section className="pd-phase"><h3><span className="pp-n">··</span>{T.other}</h3><AddActivity lang={p.lang} billed onAdd={(a) => add(undefined, a)} /></section>
        )}
      </section>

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
      <footer className="pp-foot">{T.foot}</footer>
    </article>
  );
}

/** The Document view: the plan, edited where it stands; its start date, its language, and Share with the client. */
export function DocumentView({ board, client, view, onOp, onOpenCard, onShare }: {
  board: Board; client: string; view: View; onOp: (op: Op) => void; onOpenCard: (id: string) => void; onShare: () => void;
}) {
  const lang: Lang = view.lang ?? 'en';
  const p = plan({ name: client }, board, { today: today(), lang });
  return (
    <section className="doc-view" aria-label={`${board.name}, plan document`}>
      <div className="doc-bar">
        <label className="doc-field">Start<input type="date" value={startOf(board, today())} onChange={(e) => onOp({ kind: 'start', start: e.target.value || null })} /></label>
        {!board.start && <span className="doc-hint">Next Monday, until you set it</span>}
        <div className="seg doc-lang" role="group" aria-label="Language of the plan">
          {(['en', 'it'] as const).map((l) => (
            <button key={l} type="button" className={lang === l ? 'on' : ''} aria-pressed={lang === l} onClick={() => onOp({ kind: 'view', viewId: view.id, lang: l })}>{l === 'en' ? 'English' : 'Italiano'}</button>
          ))}
        </div>
        <span className="spacer" />
        <span className="doc-hint">Hours stay here: the client gets the plan as Share shows it, with no prices.</span>
        <button type="button" className="ghost doc-share" onClick={onShare}><Link2 size={15} /> Share with the client</button>
      </div>
      <div className="doc-sheet"><PlanView p={p} edit={{ board, onOp, onOpenCard }} /></div>
    </section>
  );
}

/** The page a #plan= link opens: the plan alone, with a button to print it. Nothing is read from this computer. */
export function PlanPage({ code }: { code: string }) {
  const [p, setP] = useState<Plan | 'bad' | null>(null);
  useEffect(() => { decodePlan(code).then(setP, () => setP('bad')); }, [code]);
  useEffect(() => {
    if (!p || p === 'bad') return;
    document.documentElement.lang = p.lang;
    document.title = `${PLAN_TEXT[p.lang].eyebrow} · ${p.board} · ${p.client}`;
  }, [p]);
  if (p === 'bad') return <div className="pp-page"><p className="pp-broken">{PLAN_TEXT[navigator.language.startsWith('it') ? 'it' : 'en'].bad}</p></div>;
  if (!p) return null;
  return (
    <div className="pp-page">
      <div className="pp-bar pp-noprint"><button onClick={() => window.print()}><FileText size={15} /> {PLAN_TEXT[p.lang].print}</button></div>
      <PlanView p={p} />
    </div>
  );
}
