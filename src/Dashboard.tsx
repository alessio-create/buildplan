// The board's views and the Dashboard view.
// ViewTabs, in the middle of the top bar: the board's saved views as tabs, each with a × to delete it, dragged (or Alt + arrows)
// to another place, renamed with a double click; "…" renames, moves or deletes any of them; "+ View" adds a Kanban, a
// Dashboard, a Gantt or a Plan (never deleting the board's last Kanban view, src/model.ts).
// Dashboard: tiles over the dot grid, like an Airtable interface. Each tile's numbers come from tileData (src/dashboard.ts);
// here they are only drawn, in plain SVG and CSS. The filter row above the tiles scopes every tile; it is saved in the view.
// Every change is an Op ({ kind: 'view' }), applied at once by App and saved by the server.
import { useState, type ReactNode } from 'react';
import { CalendarClock, ChartBar, ChartGantt, ChartPie, Check, ChevronDown, ChevronUp, Columns3, Ellipsis, FileText, ListChecks, Pencil, Plus, Sigma, Tag, Trash2, Users, X, type LucideIcon } from 'lucide-react';
import { Popover } from './Bar.tsx';
import { NameField, type Doomed } from './BoardMenu.tsx';
import { Pick } from './Pick.tsx';
import { BYS, KINDS, MEASURES, autoTitle, euro, measured, people, shares, tileData, type TileData } from './dashboard.ts';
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

/** Each kind of view: its icon, the name a new one gets, what it is in a line ("+ View" lists them). */
const VIEW_KINDS: [Exclude<View['type'], 'list'>, string, string][] = [
  ['kanban', 'Kanban', 'cards in columns'], ['dashboard', 'Dashboard', 'tiles of numbers'],
  ['gantt', 'Gantt', 'cards over working days'], ['document', 'Plan', 'the document for the client'],
];
const viewIcon = (type: View['type'], size = 14) => (type === 'dashboard' ? <ChartPie size={size} /> : type === 'gantt' ? <ChartGantt size={size} /> : type === 'document' ? <FileText size={size} /> : <ColumnsIcon />);

/**
 * The board's views as tabs. A tab shows a × on hover or keyboard focus to delete it (asked first); drag a tab to move it
 * (a line shows where it lands), or Alt + left and right on a focused tab; double-click it to rename it where it stands.
 * "…" lists every view to rename, move or delete, the way on a phone; "+ View" adds one of the four kinds, opens it and
 * puts its name in a field. The board's last Kanban stays (src/model.ts): it has no ×, and its Delete is off. The order
 * is the board's (the view op's index), saved like any change.
 */
export function ViewTabs({ board, current, onPick, onOp, onAskDelete }: {
  board: Board; current: View; onPick: (id: string) => void; onOp: (op: Op) => void; onAskDelete: (what: Doomed) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null); // the tab whose name is in a field
  const [listRenaming, setListRenaming] = useState<string | null>(null); // the row of "…" whose name is in a field
  const kept = (v: View) => v.type === 'kanban' && board.views.filter((x) => x.type === 'kanban').length === 1;
  const add = (type: Exclude<View['type'], 'list'>) => {
    const id = newId();
    const name = VIEW_KINDS.find(([t]) => t === type)![1];
    const n = board.views.filter((v) => v.type === type).length;
    onOp({ kind: 'addView', name: n ? `${name} ${n + 1}` : name, type, id });
    onPick(id);
    setRenaming(id);
  };
  const ask = (v: View) => onAskDelete({ kind: 'view', view: v.id, name: v.name });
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
        {board.views.map((v) => (v.id === renaming
          ? <NameField key={v.id} value={v.name} label="View name" className="view-name-field" autoFocus
            onSave={(name) => onOp({ kind: 'view', viewId: v.id, name })} onDone={() => setRenaming(null)} />
          : (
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
                title={`${v.name}: double-click to rename, drag or Alt + arrows to move`} onClick={() => onPick(v.id)} onDoubleClick={() => { onPick(v.id); setRenaming(v.id); }}
                onKeyDown={(e) => { if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); move(v, board.views.indexOf(v) + (e.key === 'ArrowLeft' ? -1 : 1)); } }}>
                {viewIcon(v.type)}<span>{v.name}</span>
              </button>
              {!kept(v) && <button type="button" className="view-x" aria-label={`Delete view ${v.name}`} title={`Delete ${v.name}`} onClick={() => ask(v)}><X size={12} /></button>}
            </div>
          )))}
      </div>
      <Popover className="view-menu" align="right" label={<Ellipsis size={15} aria-label="Manage views" />}>
        {() => (
          <div className="pop-section">
            <div className="pop-label">Manage views</div>
            <ul className="vm-list">
              {board.views.map((v, i) => (
                <li key={v.id} className={`vm-row${v.id === current.id ? ' on' : ''}`}>
                  {viewIcon(v.type)}
                  {listRenaming === v.id
                    ? <NameField value={v.name} label="View name" className="vm-field" autoFocus onSave={(name) => onOp({ kind: 'view', viewId: v.id, name })} onDone={() => setListRenaming(null)} />
                    : <button type="button" className="vm-name" title={`Open ${v.name}`} onClick={() => onPick(v.id)}>{v.name}</button>}
                  <button type="button" className="ghost icon small" aria-label={`Rename ${v.name}`} title="Rename" onClick={() => setListRenaming(v.id)}><Pencil size={13} /></button>
                  <button type="button" className="ghost icon small" aria-label={`Move ${v.name} left`} title="Move left" disabled={i === 0} onClick={() => onOp({ kind: 'view', viewId: v.id, index: i - 1 })}><ChevronUp size={14} /></button>
                  <button type="button" className="ghost icon small" aria-label={`Move ${v.name} right`} title="Move right" disabled={i === board.views.length - 1} onClick={() => onOp({ kind: 'view', viewId: v.id, index: i + 1 })}><ChevronDown size={14} /></button>
                  <button type="button" className="ghost icon small danger" aria-label={`Delete ${v.name}`} disabled={kept(v)}
                    title={kept(v) ? 'A board keeps one Kanban view at least' : 'Delete'} onClick={() => ask(v)}><Trash2 size={13} /></button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Popover>
      <Popover className="view-add" align="right" label={<><Plus size={14} /> View</>}>
        {(close) => (
          <div className="pop-section">
            <div className="pop-label">Add a view of this board</div>
            {VIEW_KINDS.map(([type, name, what]) => (
              <button key={type} type="button" className="pop-item compact" onClick={() => { close(); add(type); }}>{viewIcon(type, 15)} {name}<small>{what}</small></button>
            ))}
          </div>
        )}
      </Popover>
    </nav>
  );
}
const ColumnsIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="10" y="4" width="5" height="10" rx="1.5" /><rect x="17" y="4" width="4" height="7" rx="1.5" />
  </svg>
);

// ---------- The Dashboard ----------

export default function Dashboard({ board, rate, view, title, onOp }: { board: Board; rate: number; view: View; title: string; onOp: (op: Op) => void }) {
  const tiles = view.widgets ?? [];
  const setTiles = (widgets: Widget[]) => onOp({ kind: 'view', viewId: view.id, widgets });
  const setFilter = (filter: View['filter']) => onOp({ kind: 'view', viewId: view.id, filter });
  const f = view.filter;
  const shown = tileData(board, rate, { by: 'column', measure: 'cards' }, f).cards;
  const filtering = !!(f.labelIds?.length || f.who?.length || f.columnIds?.length);
  const toggle = (k: keyof View['filter'], v: string) => {
    const list = f[k] ?? [];
    setFilter({ ...f, [k]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] });
  };
  return (
    <section className="dashboard" aria-label={`${title}, ${view.name}`}>
      <div className="db-head view-bar">
        <h1 className="db-title view-title">{title}</h1>
        <span className="db-total view-meta">{shown === 1 ? '1 card' : `${shown} cards`}{filtering && ` of ${board.cards.length}`}</span>
        <div className="db-filters view-tools" role="toolbar" aria-label="Filter the tiles">
          <FilterPick name="Labels" on={f.labelIds ?? []} onToggle={(id) => toggle('labelIds', id)}
            options={board.labels.map((l) => ({ id: l.id, name: l.name, color: l.color }))} />
          <FilterPick name="People" on={f.who ?? []} onToggle={(id) => toggle('who', id)}
            options={[...new Set([...people(board), ...(f.who ?? [])])].map((p) => ({ id: p, name: p }))} />
          <FilterPick name="Columns" on={f.columnIds ?? []} onToggle={(id) => toggle('columnIds', id)}
            options={board.columns.map((c) => ({ id: c.id, name: c.name, color: c.color }))} />
          {filtering && <button type="button" className="ghost small" onClick={() => setFilter({})}><X size={13} /> Clear filters</button>}
        </div>
      </div>
      <div className="db-grid">
        {tiles.map((w) => (
          <Tile key={w.id} w={w} data={tileData(board, rate, w, f)} rate={rate}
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

/** One filter: a menu of checkboxes; its button says how many are on. The Kanban's search uses it too. */
/** Each filter's icon, so Labels, People, Due and Columns read at a glance. */
const FILTER_ICON: Record<string, LucideIcon> = { Labels: Tag, People: Users, Due: CalendarClock, Columns: Columns3 };

export function FilterPick({ name, options, on, onToggle }: { name: string; options: { id: string; name: string; color?: string }[]; on: string[]; onToggle: (id: string) => void }) {
  return (
    <Popover className={`db-filter${on.length ? ' set' : ''}`} label={<>{(() => { const I = FILTER_ICON[name]; return I && <I size={13} aria-hidden="true" />; })()}{name}{on.length > 0 && <span className="db-n">{on.length}</span>}</>}>
      {() => (
        <div className="pop-section">
          {!options.length && <p className="map-none">Nothing to pick yet.</p>}
          {options.map((o) => (
            <label key={o.id} className="pop-item compact db-check">
              <input type="checkbox" checked={on.includes(o.id)} onChange={() => onToggle(o.id)} />
              {o.color && <i style={{ background: o.color }} aria-hidden="true" />}<span>{o.name}</span>
            </label>
          ))}
        </div>
      )}
    </Popover>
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
