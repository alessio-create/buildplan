// The Gantt view: a bar per card with days over the working days, from the board's start date (set here, in the
// Document or in Share), grouped by phase in the order the work happens (src/plan.ts phasesOf), with a Today line. The
// dates are the proposal's schedule (src/proposal.ts boardSchedule): its working days, its holidays, the cards each waits
// for. Dragging a bar's right end sets the card's days; a click on a bar or a title opens the card. The cards with no
// days are counted and listed above, never drawn. On a phone, a list with the dates in words. The filter bar (Filters.tsx,
// the board's) hides the bars that do not match: the dates stay those of the whole board. Hours (phase 20) splits each bar by
// calendar month with its hours there (src/proposal.ts hoursByMonth), coloured by how many, and totals them per month.
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { CalendarX2 } from 'lucide-react';
import { Popover, StartDate, ViewTip, deliveryMeta, words } from './Bar.tsx';
import { FilterBar } from './Filters.tsx';
import { countText, matches, searching, type Search } from './dashboard.ts';
import { cardsIn, daysOf, today, type Board, type Card, type Op } from './model.ts';
import { phasesOf } from './plan.ts';
import { boardSchedule, clientsOf, holidaysOf, hoursByMonth, monthTotals, startOf, workingDays, type BarHours } from './proposal.ts';
import './gantt.css';

const DAY = 86400000;
const dayN = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const daysText = (n: number) => (n === 1 ? '1 day' : `${n} days`);
/** A bar's length in words: "3 days", or "2 days from 14 h" when the card has hours and no days of its own. */
const lengthText = (c: Card, days: number) => `${daysText(days)}${c.days === undefined ? ` from ${c.hours} h` : ''}`;

// ---------- Hours (phase 20): a switch kept in this browser, never in the file or a share ----------
const HOURS_KEY = 'buildplan:gantt-hours';
/** "12 h", "≈ 24 h": no line break inside (non-breaking spaces). */
const hText = (h: number, approx = false) => `${approx ? '≈ ' : ''}${h.toLocaleString('en-GB', { maximumFractionDigits: 1 })} h`;
const NO_HOURS = 'no hours';
const monthName = (m: string, month: 'long' | 'short' = 'long') => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month, year: month === 'long' ? 'numeric' : undefined, timeZone: 'UTC' });
const nextMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };
/**
 * Five steps of one blue (the dataviz sequential ramp), by a month's hours over the busiest month of set Hours drawn; the
 * darkest 4.7:1 on the canvas (3:1 needed for a shape). An approximation is one fixed tone (gantt.css), never on the scale.
 */
const HEAT = ['#257de0', '#338ced', '#519ced', '#84b9f3', '#cce3fd'];
const stepOf = (h: number, max: number) => Math.max(0, Math.min(4, Math.ceil((h / max) * 5) - 1));
/** "≈ 20 h in January 2027, 20 h in February 2027": a bar's hours for its label. */
const hoursWords = (h: BarHours) => (h.kind === 'none' ? NO_HOURS : h.months.map((m) => `${hText(m.hours, h.kind === 'approx')} in ${monthName(m.month)}`).join(', '));

export default function GanttView({ board, perDay, title, filter, onFilter, onOp, onOpenCard }: {
  board: Board; perDay: number; title: string; filter: Search; onFilter: (s: Search) => void; onOp: (op: Op) => void; onOpenCard: (id: string) => void;
}) {
  const now = today();
  const start = startOf(board, now);
  const rows = boardSchedule(board, start, perDay);
  const isClients = clientsOf(board);
  const when = new Map(rows.map((r) => [r.card.id, r]));
  // Every card is scheduled, so a bar keeps its dates; the filter only hides bars, and the phases left with none.
  const finding = searching(filter);
  const shows = (c: Card) => !finding || matches(c, filter, now, board.key);
  const groups = phasesOf(board, rows.map((r) => r.card).filter(shows), when);
  const bars = groups.reduce((n, g) => n + g.cards.length, 0);
  const noDays = board.columns.flatMap((col) => cardsIn(board, col.id)).filter((c) => daysOf(c, perDay) === undefined && shows(c));
  const end = rows.reduce<string | undefined>((a, r) => (!a || r.last > a ? r.last : a), undefined);
  const holidays = holidaysOf(board, start);
  const [hoursOn, setHoursOn] = useState(() => { try { return localStorage.getItem(HOURS_KEY) === 'on'; } catch { return false; } });
  const showHours = (on: boolean) => { setHoursOn(on); try { localStorage.setItem(HOURS_KEY, on ? 'on' : 'off'); } catch { /* storage blocked */ } };
  const hoursOf = new Map(rows.map((r) => [r.card.id, hoursByMonth(r.card, r, perDay, holidays, now)]));
  const shown = groups.flatMap((g) => g.cards.map((c) => hoursOf.get(c.id)!)); // the totals count the bars on screen
  const totals = monthTotals(shown);
  const maxMonth = Math.max(0, ...shown.filter((h) => h.kind === 'set').flatMap((h) => h.months.map((m) => m.hours))); // a guess never sets the scale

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
  // with Hours on: a line where each month starts, and each month's span on the track (clipped to what is drawn)
  const monthStart = (m: string) => dayN(`${m}-01`);
  const monthLines: number[] = [];
  for (let m = isoOf(from).slice(0, 7); monthStart(m) < to; m = nextMonth(m)) if (monthStart(m) > from) monthLines.push(monthStart(m));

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
          <ViewTip>Drag a bar's right end to change its days. A click on a bar or a title opens its card. The dates are working days from the start, each card after the cards it waits for. Hours splits each bar by month, its hours spread evenly over its working days, brighter the more hours, with the total per month at the foot; a card begun with no Hours shows ≈ its days × {perDay} h, never written to the card.</ViewTip>
        </div>
        {/* the filter bar last, at the bar's right edge as in the Kanban and the Dashboard */}
        <FilterBar board={board} filter={filter} onFilter={onFilter} />
      </div>
      {bars ? (
        <div className="gt-chart">
          <div className="gt-row gt-axisrow">
            {/* Hours sits in the chart's corner, over the titles: the view's bar is full at 1366 (one row in every view) */}
            <label className="gt-hours-on" title="Each bar split by month, with its hours there, coloured by how many">
              <input type="checkbox" className="switch" checked={hoursOn} onChange={(e) => showHours(e.target.checked)} />
              <span>Hours a month</span>
            </label>
            <div className="gt-axis" aria-hidden="true">
              {ticks.map((n) => <span key={n} style={{ left: pct(n) }}>{new Date(n * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>)}
              {todayN >= from && todayN < to && <b className="gt-now" style={{ left: pct(todayN + 0.5) }}>Today</b>}
            </div>
          </div>
          <div className="gt-body">
            <div className="gt-bg" aria-hidden="true">
              {weekends.map((n) => <i key={n} className="gt-weekend" style={{ left: pct(n), width: `${100 / span}%` }} />)}
              {hoursOn && monthLines.map((n) => <i key={`m${n}`} className="gt-month" style={{ left: pct(n) }} />)}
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
                  const yours = isClients(c);
                  const h = hoursOf.get(c.id)!;
                  const split = hoursOn && h.kind !== 'none' && drag?.id !== c.id; // while its end is dragged, the plain bar
                  const barDays = dayN(r.last) + 1 - dayN(r.start);
                  // a month's part of the bar: its calendar days within the bar, so a holiday at a month's edge leaves no gap
                  const segFrom = (m: { month: string }) => Math.max(dayN(r.start), monthStart(m.month));
                  const segTo = (m: { month: string }) => Math.min(dayN(r.last) + 1, monthStart(nextMonth(m.month)));
                  return (
                    <div key={c.id} className="gt-row" data-card={c.id}>
                      <button type="button" className="gt-name" title={c.title} onClick={() => onOpenCard(c.id)}>{c.title}</button>
                      <span className="gt-dates">{r.start === r.last ? words(r.start) : `${words(r.start)} to ${words(r.last)}`} · {lengthText(c, r.days)}{yours ? ' · client' : ''}{hoursOn ? ` · ${h.kind === 'none' ? NO_HOURS : h.months.map((m) => `${monthName(m.month, 'short')} ${hText(m.hours, h.kind === 'approx')}`).join(', ')}` : ''}</span>
                      <div className="gt-track">
                        <button type="button" className={`gt-bar${(hoursOn ? h.kind === 'none' : yours) ? ' yours' : ''}${split ? ' split' : ''}${drag?.id === c.id ? ' dragging' : ''}`}
                          style={{ left: pct(dayN(r.start)), width: `${((dayN(last) + 1 - dayN(r.start)) / span) * 100}%`, '--a': g.label?.color ?? '#ececec' } as CSSProperties}
                          aria-label={`${c.title}: ${words(r.start)} to ${words(r.last)}, ${lengthText(c, r.days)}${hoursOn ? `, ${hoursWords(h)}` : ''}. Open the card`}
                          onClick={() => { if (dragged.current) { dragged.current = false; return; } onOpenCard(c.id); }}>
                          {split && h.months.map((m, i) => (
                            <span key={m.month} className={`gt-seg${h.kind === 'approx' ? ' approx' : ''}`}
                              title={`${monthName(m.month)}: ${hText(m.hours, h.kind === 'approx')}, ${daysText(m.days)}${h.kind === 'approx' ? `, its days × ${perDay} h (no Hours set)` : ''}`}
                              style={{ left: `${((segFrom(m) - dayN(r.start)) / barDays) * 100}%`, width: `calc(${((segTo(m) - segFrom(m)) / barDays) * 100}%${i < h.months.length - 1 ? ' - 2px' : ''})`, '--h': HEAT[stepOf(m.hours, maxMonth)] } as CSSProperties}>
                              <b>{hText(m.hours, h.kind === 'approx')}</b>
                            </span>
                          ))}
                          {hoursOn && h.kind === 'none' && drag?.id !== c.id && <span className="gt-nohours">{NO_HOURS}</span>}
                          {drag?.id === c.id && <span className="gt-readout">{daysText(Math.max(1, workingDays(r.start, last, holidays)))}</span>}
                          <span className="gt-handle" title="Drag to change its days" onPointerDown={(e) => grab(e, c.id, r.start)} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
            {hoursOn && totals.length > 0 && (
              <div className="gt-row gt-totals" role="group" aria-label="Hours a month">
                <span className="gt-totals-name">Hours a month</span>
                <span className="gt-dates">{totals.map((t) => `${monthName(t.month, 'short')} ${hText(t.hours, t.approx)}`).join(' · ')}</span>
                <div className="gt-track">
                  {totals.map((t) => {
                    const a = Math.max(from, monthStart(t.month)), b = Math.min(to, monthStart(nextMonth(t.month)));
                    return b > a && (
                      <span key={t.month} className="gt-total" style={{ left: pct(a), width: `${((b - a) / span) * 100}%` }}
                        title={`${monthName(t.month)}: ${hText(t.hours, t.approx)}${t.approx ? `, some of it ≈ days × ${perDay} h` : ''}`}>
                        <b>{hText(t.hours, t.approx)}</b> <small>{monthName(t.month, 'short')}</small>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          {hoursOn ? (
            <p className="gt-legend gt-heat">
              <span>Hours in the month</span>
              <span className="gt-steps"><small>{hText(0)}</small>{HEAT.map((col) => <i key={col} style={{ background: col }} />)}<small>{hText(Math.round(maxMonth))}</small></span>
              <span><i className="approx" />≈ no Hours: days × {perDay} h</span>
              <span><i className="yours" />Not begun, no Hours</span>
            </p>
          ) : rows.some((r) => isClients(r.card)) && <p className="gt-legend"><span><i />Your work, in its phase's colour</span><span><i className="yours" />The client's</span></p>}
        </div>
      ) : (
        rows.length
          ? <div className="board-empty"><b>No card matches</b><span>Clear the filter to see every bar.</span></div>
          : <div className="board-empty"><b>Nothing to draw yet</b><span>A card with Days or Hours goes on the Gantt, from the start date, after the cards it waits for.</span></div>
      )}
    </section>
  );
}
