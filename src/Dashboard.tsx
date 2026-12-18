// The board's views and the Dashboard view.
// ViewTabs, in the middle of the top bar: the board's four views (Kanban, Gantt, Dashboard, Plan: src/model.ts
// FIXED_VIEWS) as tabs with fixed names, dragged (or Alt + left and right) to another place; never added, renamed or deleted.
// Dashboard: tiles over the dot grid, like an Airtable interface. Each tile's numbers come from tileData (src/dashboard.ts);
// here they are only drawn, in plain SVG and CSS. The filter bar (Filters.tsx), the board's, scopes every tile.
// Every change is an Op ({ kind: 'view' }), applied at once by App and saved by the server.
import { useState, type ReactNode } from 'react';
import { ChartBar, ChartGantt, ChartPie, Check, Ellipsis, FileText, ListChecks, Pencil, Plus, Sigma, Trash2 } from 'lucide-react';
import { Popover } from './Bar.tsx';
import { NameField } from './BoardMenu.tsx';
import { FilterBar } from './Filters.tsx';
import { Pick } from './Pick.tsx';
import { BYS, KINDS, MEASURES, autoTitle, countText, euro, measured, searching, shares, tileData, type Search, type TileData } from './dashboard.ts';
import { newId, type Board, type Op, type View, type Widget } from './model.ts';
import './dashboard.css';

const KIND_ICON: Record<Widget['kind'], ReactNode> = {
  pie: <ChartPie size={15} />, bar: <ChartBar size={15} />, total: <Sigma size={15} />, progress: <ListChecks size={15} />,
};
/** What "+ Add tile" adds for each kind: changed afterwards from the tile's menu. */
const NEW_TILE: Record<Widget['kind'], Omit<Widget, 'id' | 'kind'>> = {
  pie: { by: 'column', measure: 'cards' }, bar: { by: 'who', measure: 'hours' }, total: { by: 'column', measure: 'hours' }, progress: { by: 'column', measure: 'cards' },
};

// ---------- The views, in the top bar ----------

const viewIcon = (type: View['type'], size = 14) => (type === 'dashboard' ? <ChartPie size={size} /> : type === 'gantt' ? <ChartGantt size={size} /> : type === 'document' ? <FileText size={size} /> : <ColumnsIcon />);

/**
 * The board's four views as tabs. Drag a tab to move it (a line shows where it lands), or Alt + left and right on a
 * focused tab. The order is the board's (the view op's index), saved like any change.
 */
export function ViewTabs({ board, current, onPick, onOp }: { board: Board; current: View; onPick: (id: string) => void; onOp: (op: Op) => void }) {
  /** The tab being dragged, and where it would land: before or after the tab under the pointer. */
  const [drag, setDrag] = useState<{ id: string; over?: string; after?: boolean } | null>(null);
  /** Move view `v` to `to` among the views, its tab keeping the focus. */
  const move = (v: View, to: number) => {
    if (to < 0 || to >= board.views.length || board.views[to] === v) return;
    onOp({ kind: 'view', viewId: v.id, index: to });
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.view-tab[data-view="${v.id}"] [role=tab]`)?.focus());
  };
  const drop = (target: View, after: boolean) => {
    const v = board.views.find((x) => x.id === drag?.id);
    setDrag(null);
    if (!v || v === target) return;
    const from = board.views.indexOf(v);
    let to = board.views.indexOf(target) + (after ? 1 : 0);
    if (from < to) to--;
    move(v, to);
  };
  return (
    <nav className="view-tabs" aria-label="Views">
      <div className="seg views" role="tablist">
        {board.views.map((v) => (
          <div key={v.id} data-view={v.id} draggable
            className={`view-tab${v.id === current.id ? ' on' : ''}${drag?.id === v.id ? ' dragging' : ''}${drag?.over === v.id && drag.id !== v.id ? (drag.after ? ' drop-after' : ' drop-before') : ''}`}
            onDragStart={(e) => { e.dataTransfer.setData('text/plain', v.name); e.dataTransfer.effectAllowed = 'move'; setDrag({ id: v.id }); }}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
              if (drag.over !== v.id || drag.after !== after) setDrag({ ...drag, over: v.id, after });
            }}
            onDrop={(e) => { e.preventDefault(); if (drag) drop(v, e.clientX > e.currentTarget.getBoundingClientRect().left + e.currentTarget.getBoundingClientRect().width / 2); }}
            onDragEnd={() => setDrag(null)}>
            <button type="button" role="tab" aria-selected={v.id === current.id} className={v.id === current.id ? 'on' : ''} aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
              title={`${v.name}: drag, or Alt + left and right, to change the order`} onClick={() => onPick(v.id)}
              onKeyDown={(e) => { if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); move(v, board.views.indexOf(v) + (e.key === 'ArrowLeft' ? -1 : 1)); } }}>
              {viewIcon(v.type)}<span>{v.name}</span>
            </button>
          </div>
        ))}
      </div>
    </nav>
  );
}
const ColumnsIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="10" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" />
  </svg>
);

// ---------- The Dashboard ----------

/** `filter`: the board's filter bar (App.tsx), on every tile; `onFilter` sets it. */
export default function Dashboard({ board, rate, view, title, filter, onFilter, onOp }: {
  board: Board; rate: number; view: View; title: string; filter: Search; onFilter: (s: Search) => void; onOp: (op: Op) => void;
}) {
  const tiles = view.widgets ?? [];
  const setTiles = (widgets: Widget[]) => onOp({ kind: 'view', viewId: view.id, widgets });
  const shown = tileData(board, rate, { by: 'column', measure: 'cards' }, filter).cards;
  return (
    <section className="dashboard" aria-label={`${title}, ${view.name}`}>
      <div className="db-head view-bar">
        <h1 className="db-title view-title">{title}</h1>
        <span className="db-total view-meta" role="status">{countText(shown, board.cards.length, searching(filter))}</span>
        <FilterBar board={board} filter={filter} onFilter={onFilter} />
      </div>
      <div className="db-grid">
        {tiles.map((w) => (
          <Tile key={w.id} w={w} data={tileData(board, rate, w, filter)} rate={rate}
            onChange={(next) => setTiles(tiles.map((t) => (t.id === w.id ? next : t)))}
            onRemove={() => setTiles(tiles.filter((t) => t.id !== w.id))} />
        ))}
        <Popover className="db-add" label={<><Plus size={15} /> Add tile</>}>
          {(close) => (
            <div className="pop-section">
              <div className="pop-label">Add a tile</div>
              {KINDS.map(([kind, name]) => (
                <button key={kind} type="button" className="pop-item compact" onClick={() => { close(); setTiles([...tiles, { id: newId(), kind, ...NEW_TILE[kind] }]); }}>
                  {KIND_ICON[kind]} {name}<small>{autoTitle({ kind, ...NEW_TILE[kind] })}</small>
                </button>
              ))}
            </div>
          )}
        </Popover>
      </div>
    </section>
  );
}

function Tile({ w, data, rate, onChange, onRemove }: { w: Widget; data: TileData; rate: number; onChange: (w: Widget) => void; onRemove: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const name = w.title ?? autoTitle(w);
  // A title of its own stays; none means the auto title, which follows the new kind, grouping or measure.
  const set = (patch: Partial<Widget>) => onChange({ ...w, ...patch });
  return (
    <article className={`db-tile is-${w.kind}`} aria-label={name}>
      <header className="db-tile-head">
        {renaming
          ? <NameField value={name} label="Tile title" className="db-tile-field" autoFocus onSave={(t) => set({ title: t === autoTitle(w) ? undefined : t })} onDone={() => setRenaming(false)} />
          : <h2 className="db-tile-title" title={name} onDoubleClick={() => setRenaming(true)}>{name}</h2>}
        <Popover className="db-tile-menu" align="right" label={<Ellipsis size={15} aria-label={`${name} tile menu`} />}>
          {(close) => (
            <>
              <div className="pop-section">
                <div className="pop-label">Chart</div>
                <div className="seg db-kinds">
                  {KINDS.map(([k, n]) => (
                    <button key={k} type="button" className={w.kind === k ? 'on' : ''} aria-pressed={w.kind === k} title={n} onClick={() => set({ kind: k })}>{KIND_ICON[k]}<span>{n}</span></button>
                  ))}
                </div>
                {(w.kind === 'pie' || w.kind === 'bar') && (
                  <div className="db-field">By
                    <Pick label="By" value={w.by} groups={[{ options: BYS.map(([k, n]) => ({ value: k, label: n })) }]} onPick={(v) => set({ by: v as Widget['by'] })} />
                  </div>
                )}
                {w.kind !== 'progress' && (
                  <div className="db-field">Measure
                    <Pick label="Measure" value={w.measure} groups={[{ options: MEASURES.map(([k, n]) => ({ value: k, label: n })) }]} onPick={(v) => set({ measure: v as Widget['measure'] })} />
                  </div>
                )}
              </div>
              <div className="pop-section">
                <button type="button" className="pop-item compact" onClick={() => { close(); setRenaming(true); }}><Pencil size={14} /> Rename</button>
                {w.title && <button type="button" className="pop-item compact" onClick={() => { close(); set({ title: undefined }); }}><Check size={14} /> Use the auto title</button>}
                <button type="button" className="pop-item compact danger" onClick={() => { close(); onRemove(); }}><Trash2 size={14} /> Remove tile</button>
              </div>
            </>
          )}
        </Popover>
      </header>
      <div className="db-tile-body">{body(w, data, rate)}</div>
    </article>
  );
}

const cards = (n: number) => (n === 1 ? '1 card' : `${n} cards`);
const empty = (text: string) => <p className="db-empty">{text}</p>;

function body(w: Widget, d: TileData, rate: number) {
  if (w.kind === 'progress') {
    if (!d.items) return empty(d.cards ? 'No checklist items on these cards yet.' : 'No cards here yet.');
    const pct = Math.round((d.done / d.items) * 100);
    return (
      <div className="db-figure">
        <b className="db-big">{pct}%</b>
        <div className="db-meter" role="meter" aria-valuemin={0} aria-valuemax={d.items} aria-valuenow={d.done} aria-label="Checklist items done">
          <i style={{ width: `${(d.done / d.items) * 100}%` }} />
        </div>
        <span className="db-caption">{d.done} of {d.items} items done, on {cards(d.itemCards)}</span>
      </div>
    );
  }
  if (w.kind === 'total') {
    const hrs = w.measure === 'euro' ? d.total / (rate || 1) : d.total;
    return (
      <div className="db-figure">
        <b className="db-big">{measured(d.total, w.measure)}</b>
        <span className="db-caption">
          {w.measure === 'cards' ? (d.cards === 1 ? 'card' : 'cards') : w.measure === 'hours' ? `on ${cards(d.hourCards)}` : `${measured(rate ? hrs : 0, 'hours')} at ${euro(rate)} an hour`}
        </span>
      </div>
    );
  }
  if (!d.slices.length) return empty(!d.cards ? 'No cards here yet.' : w.measure === 'cards' ? 'Nothing to count here.' : 'No card has hours yet. Open a card and set its Hours: they add up here.');
  const chart = w.kind === 'pie' ? <Donut d={d} measure={w.measure} /> : <Bars d={d} measure={w.measure} />;
  // Hours on cards nobody has yet are all under Unassigned: say how to split them.
  if (w.by !== 'who' || d.slices.some((s) => s.key !== 'none')) return chart;
  return <>{chart}<p className="db-note">No card has a person yet. Set Who on a card to see its hours under that name.</p></>;
}

/** The donut: one ring, a slice per part in its own colour, 2px of tile between slices; the legend gives every value and share. */
function Donut({ d, measure }: { d: TileData; measure: Widget['measure'] }) {
  const [hot, setHot] = useState<string | null>(null);
  const R = 52, W = 20, C = 2 * Math.PI * R;
  const sum = d.slices.reduce((n, s) => n + s.value, 0);
  const gap = d.slices.length > 1 ? 2 : 0;
  let at = 0;
  const big = measured(d.total, measure);
  const pct = shares(d.slices.map((s) => s.value));
  return (
    <div className="db-donut">
      <svg viewBox="0 0 136 136" width="136" height="136" role="img" aria-label={d.slices.map((s) => `${s.name} ${measured(s.value, measure)}`).join(', ')}>
        <g transform="rotate(-90 68 68)">
          {d.slices.map((s, i) => {
            const len = (s.value / sum) * C;
            const dash = Math.max(len - gap, 0.5);
            const el = (
              <circle key={s.key} cx="68" cy="68" r={R} fill="none" stroke={s.color} strokeWidth={W}
                strokeDasharray={`${dash} ${C - dash}`} strokeDashoffset={-at} opacity={hot && hot !== s.key ? 0.3 : 1}
                onPointerEnter={() => setHot(s.key)} onPointerLeave={() => setHot(null)}>
                <title>{`${s.name}: ${measured(s.value, measure)} (${pct[i]}%)`}</title>
              </circle>
            );
            at += len;
            return el;
          })}
        </g>
        <text x="68" y="68" textAnchor="middle" dominantBaseline="central" className={`db-donut-total${big.length > 10 ? ' long' : ''}`}>{big}</text>
      </svg>
      <ul className="db-legend">
        {d.slices.map((s, i) => (
          <li key={s.key} className={hot === s.key ? 'hot' : ''} onPointerEnter={() => setHot(s.key)} onPointerLeave={() => setHot(null)}>
            <i style={{ background: s.color }} aria-hidden="true" /><span className="db-name" title={s.name}>{s.name}</span>
            <span className="db-val">{measured(s.value, measure)}</span><span className="db-share">{pct[i]}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal bars from one baseline, longest = the tile's width, the value at the tip. */
function Bars({ d, measure }: { d: TileData; measure: Widget['measure'] }) {
  const max = Math.max(...d.slices.map((s) => s.value));
  return (
    <ul className="db-bars">
      {d.slices.map((s) => (
        <li key={s.key} title={`${s.name}: ${measured(s.value, measure)}`}>
          <span className="db-name">{s.name}</span>
          <span className="db-track"><i style={{ width: `${(s.value / max) * 100}%`, background: s.color }} /></span>
          <span className="db-val">{measured(s.value, measure)}</span>
        </li>
      ))}
    </ul>
  );
}
