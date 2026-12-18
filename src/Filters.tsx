// The filter bar: one for the board, the same in the Kanban, the Gantt and the Dashboard, at the right of each view's bar.
// Words (F puts the cursor there), Labels by group, People with Unassigned, Due, Columns, then Clear. What it holds is a
// Search (src/dashboard.ts): App keeps it for the board in this tab, never in the workspace file nor in a share; the Plan
// has none, it always shows the whole project.
import { CalendarClock, Columns3, SearchIcon, Tag, Users, X, type LucideIcon } from 'lucide-react';
import { Popover } from './Bar.tsx';
import { DUES, people, searching, type Due, type Search } from './dashboard.ts';
import type { Board, Label } from './model.ts';
import './filters.css';

/** Each filter's icon, so Labels, People, Due and Columns read at a glance. */
const ICON: Record<string, LucideIcon> = { Labels: Tag, People: Users, Due: CalendarClock, Columns: Columns3 };
const GROUPS: [Label['group'], string][] = [['priority', 'Priority'], ['type', 'Type'], ['phase', 'Phase'], ['other', 'Other']];
type Option = { id: string; name: string; color?: string; group?: string };

/** One filter: a menu of checkboxes, under group headings when its options have them; its button says how many are on. */
export function FilterPick({ name, options, on, onToggle }: { name: string; options: Option[]; on: string[]; onToggle: (id: string) => void }) {
  const I = ICON[name];
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <Popover className={`db-filter${on.length ? ' set' : ''}`} label={<>{I && <I size={13} aria-hidden="true" />}{name}{on.length > 0 && <span className="db-n">{on.length}</span>}</>}>
      {() => (
        <div className="pop-section">
          {!options.length && <p className="map-none">Nothing to pick yet.</p>}
          {groups.map((g) => (
            <div key={g ?? ''} role={g ? 'group' : undefined} aria-label={g}>
              {g && <div className="pop-label">{g}</div>}
              {options.filter((o) => o.group === g).map((o) => (
                <label key={o.id} className="pop-item compact db-check">
                  <input type="checkbox" checked={on.includes(o.id)} onChange={() => onToggle(o.id)} />
                  {o.color && <i style={{ background: o.color }} aria-hidden="true" />}<span>{o.name}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}

/** The bar: `filter` is the board's (App.tsx), `onFilter` sets it whole. `onClear`: also told when Clear is pressed. */
export function FilterBar({ board, filter, onFilter, onClear }: { board: Board; filter: Search; onFilter: (s: Search) => void; onClear?: () => void }) {
  const toggle = (k: 'labelIds' | 'who' | 'due' | 'columnIds', v: string) => {
    const list = (filter[k] ?? []) as string[];
    onFilter({ ...filter, [k]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] });
  };
  return (
    <div className="kb-find db-filters view-tools" role="search" aria-label="Find cards">
      <label className="kb-search">
        <SearchIcon size={14} aria-hidden="true" />
        <input type="search" value={filter.text ?? ''} placeholder="Find cards" aria-label="Find cards: words in a title or description" aria-keyshortcuts="F"
          onChange={(e) => onFilter({ ...filter, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            if (filter.text) onFilter({ ...filter, text: '' }); else e.currentTarget.blur();
          }} />
      </label>
      <FilterPick name="Labels" on={filter.labelIds ?? []} onToggle={(id) => toggle('labelIds', id)}
        options={GROUPS.flatMap(([g, n]) => board.labels.filter((l) => l.group === g).map((l) => ({ id: l.id, name: l.name, color: l.color, group: n })))} />
      <FilterPick name="People" on={filter.who ?? []} onToggle={(id) => toggle('who', id)}
        options={[...new Set([...people(board), ...(filter.who ?? []).filter(Boolean)])].map((p) => ({ id: p, name: p })).concat({ id: '', name: 'Unassigned' })} />
      <FilterPick name="Due" on={filter.due ?? []} onToggle={(id) => toggle('due', id as Due)} options={DUES.map(([id, name]) => ({ id, name }))} />
      <FilterPick name="Columns" on={filter.columnIds ?? []} onToggle={(id) => toggle('columnIds', id)}
        options={board.columns.map((c) => ({ id: c.id, name: c.name, color: c.color }))} />
      {/* always there, hidden when nothing is set: the bar never shifts under the pointer as a filter goes on or off */}
      <button type="button" className="ghost small kb-clear" hidden={!searching(filter)} onClick={() => { onClear?.(); onFilter({}); }}><X size={13} /> Clear</button>
    </div>
  );
}
