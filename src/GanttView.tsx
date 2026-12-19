// The Gantt view: a bar per card with days over the working days, from the board's start date (set here, in the
// Document or in Share), grouped by phase in the order the work happens (src/plan.ts phasesOf), with a Today line. The
// dates are the proposal's schedule (src/proposal.ts boardSchedule): its working days, its holidays, the cards each waits
// for. Dragging a bar's right end sets the card's days; a click on a bar or a title opens the card. The cards with no
// days are counted and listed above, never drawn. On a phone, a list with the dates in words. The filter bar (Filters.tsx,
// the board's) hides the bars that do not match: the dates stay those of the whole board.
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { CalendarX2 } from 'lucide-react';
import { Popover, StartDate, ViewTip, deliveryMeta, words } from './Bar.tsx';
import { FilterBar } from './Filters.tsx';
import { countText, matches, searching, type Search } from './dashboard.ts';
import { cardsIn, daysOf, today, type Board, type Card, type Op } from './model.ts';
import { phasesOf } from './plan.ts';
import { boardSchedule, holidaysOf, startOf, workingDays } from './proposal.ts';
import './gantt.css';

const DAY = 86400000;
const dayN = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const daysText = (n: number) => (n === 1 ? '1 day' : `${n} days`);
/** A bar's length in words: "3 days", or "2 days from 14 h" when the card has hours and no days of its own. */
const lengthText = (c: Card, days: number) => `${daysText(days)}${c.days === undefined ? ` from ${c.hours} h` : ''}`;

export default function GanttView({ board, perDay, title, filter, onFilter, onOp, onOpenCard }: {
  board: Board; perDay: number; title: string; filter: Search; onFilter: (s: Search) => void; onOp: (op: Op) => void; onOpenCard: (id: string) => void;
}) {
  const now = today();
  const start = startOf(board, now);
  const rows = boardSchedule(board, start, perDay);
  const when = new Map(rows.map((r) => [r.card.id, r]));
  // Every card is scheduled, so a bar keeps its dates; the filter only hides bars, and the phases left with none.
  const finding = searching(filter);
  const shows = (c: Card) => !finding || matches(c, filter, now, board.key);
  const groups = phasesOf(board, rows.map((r) => r.card).filter(shows), when);
  const bars = groups.reduce((n, g) => n + g.cards.length, 0);
  const noDays = board.columns.flatMap((col) => cardsIn(board, col.id)).filter((c) => daysOf(c, perDay) === undefined && shows(c));
  const end = rows.reduce<string | undefined>((a, r) => (!a || r.last > a ? r.last : a), undefined);
  const holidays = holidaysOf(board, start);

  // The span drawn: the start to the delivery, two weeks at least, a few days of air after; calendar days, weekends shaded.
  // A start up to four weeks ahead is drawn from today, so the Today line shows how far off it is.
  const [drag, setDrag] = useState<{ id: string; last: string } | null>(null);
  const todayN = dayN(now);
  const from = dayN(start) > todayN && dayN(start) - todayN <= 28 ? todayN : dayN(start);
  const to = Math.max(dayN(end ?? start) + 3, from + 14, drag ? dayN(drag.last) + 2 : 0);
  const span = to - from;
  const pct = (n: number) => `${((n - from) / span) * 100}%`;
  const weekends: number[] = [];
  const mondays: number[] = [];
  for (let n = from; n < to; n++) {
    const wd = new Date(n * DAY).getUTCDay();
    if (wd % 6 === 0) weekends.push(n);
    if (wd === 1) mondays.push(n);
  }
  const ticks = mondays.filter((_, i) => i % Math.ceil(mondays.length / 9) === 0);

  // ---------- Dragging a bar's right end: the day under the pointer is its new last day, its days the working days to it ----------
  const dragged = useRef(false); // a drag ends with a click on the bar: it must not open the card
  const grab = (e: PointerEvent<HTMLElement>, id: string, first: string) => {
    e.preventDefault();
    e.stopPropagation();
    const track = (e.currentTarget.closest('.gt-track') as HTMLElement).getBoundingClientRect();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    dragged.current = false;
    const at = (x: number) => isoOf(Math.max(dayN(first), from + Math.floor(((x - track.left) / track.width) * span)));
    el.onpointermove = (m) => { dragged.current = true; setDrag({ id, last: at(m.clientX) }); };
    el.onpointerup = (u) => {
      el.onpointermove = el.onpointerup = null;
      setDrag(null);
      if (!dragged.current) return;
      const days = Math.max(1, workingDays(first, at(u.clientX), holidays));
      // compared with its days as planned (from its hours when it has none): letting go where it was changes nothing
      const card = board.cards.find((c) => c.id === id);
      if (card && days !== daysOf(card, perDay)) onOp({ kind: 'card', cardId: id, days });
    };
  };

  return (
    <section className="gantt" aria-label={`${title}, Gantt`}>
      <div className="gt-head view-bar">
        <h1 className="gt-title view-title">{title}</h1>
        {/* the bars it draws, "3 of 8 cards" while a filter is on (as the Kanban and the Dashboard count), then the delivery:
            the same length either way, so the bar never moves as a filter goes on */}
        <span className="gt-meta view-meta" role="status">{rows.length ? `${countText(bars, rows.length, finding)} · ${deliveryMeta(true, end)}` : deliveryMeta(!!board.start, end)}</span>
        <div className="view-tools gt-tools">
          <StartDate label="Start" className="gt-start view-date" start={start} isSet={!!board.start} onOp={onOp} />
          <Popover className={`gt-nodays${noDays.length ? ' some' : ''}`} align="right" label={<span className="gt-nodays-n" title={`${noDays.length} without days: not on the Gantt`}><CalendarX2 size={14} aria-hidden="true" /> {noDays.length}<span className="gt-nodays-words"> without days</span></span>}>
            {() => (
              <div className="pop-section">
                <div className="pop-label">No days: not on the Gantt</div>
                {noDays.length ? (
                  <>
                    <p className="map-none">Open one and set its Days or its Hours to put it on the plan.</p>
                    {noDays.map((c) => <button key={c.id} type="button" className="pop-item compact" onClick={() => onOpenCard(c.id)}><span className="gt-ell">{c.title}</span></button>)}
                  </>
                ) : <p className="map-none">Every card has days.</p>}
              </div>
            )}
          </Popover>
          <ViewTip>Drag a bar's right end to change its days. A click on a bar or a title opens its card. The dates are working days from the start, each card after the cards it waits for.</ViewTip>
        </div>
        {/* the filter bar last, at the bar's right edge as in the Kanban and the Dashboard */}
        <FilterBar board={board} filter={filter} onFilter={onFilter} />
      </div>
      {bars ? (
        <div className="gt-chart">
          <div className="gt-row gt-axisrow" aria-hidden="true">
            <span />
            <div className="gt-axis">
              {ticks.map((n) => <span key={n} style={{ left: pct(n) }}>{new Date(n * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>)}
              {todayN >= from && todayN < to && <b className="gt-now" style={{ left: pct(todayN + 0.5) }}>Today</b>}
            </div>
          </div>
          <div className="gt-body">
            <div className="gt-bg" aria-hidden="true">
              {weekends.map((n) => <i key={n} className="gt-weekend" style={{ left: pct(n), width: `${100 / span}%` }} />)}
              {todayN >= from && todayN < to && <i className="gt-today" style={{ left: pct(todayN + 0.5) }} />}
            </div>
            {groups.map((g) => (
              <div key={g.label?.id ?? 'none'} className="gt-group" role="group" aria-label={g.label?.name ?? 'No phase'}>
                <div className="gt-row gt-phase">
                  <span>{g.label && <i style={{ background: g.label.color }} aria-hidden="true" />}{g.label?.name ?? (groups.length > 1 ? 'No phase' : 'Activities')}</span>
                  {g.start && <small>{words(g.start)} to {words(g.last!)}</small>}
                </div>
                {g.cards.map((c) => {
                  const r = when.get(c.id)!;
                  const last = drag?.id === c.id ? drag.last : r.last;
                  const yours = !((c.hours ?? 0) > 0);
                  return (
                    <div key={c.id} className="gt-row" data-card={c.id}>
                      <button type="button" className="gt-name" title={c.title} onClick={() => onOpenCard(c.id)}>{c.title}</button>
                      <span className="gt-dates">{r.start === r.last ? words(r.start) : `${words(r.start)} to ${words(r.last)}`} · {lengthText(c, r.days)}{yours ? ' · client' : ''}</span>
                      <div className="gt-track">
                        <button type="button" className={`gt-bar${yours ? ' yours' : ''}${drag?.id === c.id ? ' dragging' : ''}`}
                          style={{ left: pct(dayN(r.start)), width: `${((dayN(last) + 1 - dayN(r.start)) / span) * 100}%`, '--a': g.label?.color ?? '#ececec' } as CSSProperties}
                          aria-label={`${c.title}: ${words(r.start)} to ${words(r.last)}, ${lengthText(c, r.days)}. Open the card`}
                          onClick={() => { if (dragged.current) { dragged.current = false; return; } onOpenCard(c.id); }}>
                          {drag?.id === c.id && <span className="gt-readout">{daysText(Math.max(1, workingDays(r.start, last, holidays)))}</span>}
                          <span className="gt-handle" title="Drag to change its days" onPointerDown={(e) => grab(e, c.id, r.start)} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {rows.some((r) => !((r.card.hours ?? 0) > 0)) && <p className="gt-legend"><span><i />Your work, in its phase's colour</span><span><i className="yours" />The client's (no hours)</span></p>}
        </div>
      ) : (
        rows.length
          ? <div className="board-empty"><b>No card matches</b><span>Clear the filter to see every bar.</span></div>
          : <div className="board-empty"><b>Nothing to draw yet</b><span>A card with Days or Hours goes on the Gantt, from the start date, after the cards it waits for.</span></div>
      )}
    </section>
  );
}
