// The Agents panel (docs/plan.md, phase 14), opened from the board menu under New workspace (phase 17): every agent Buildplan knows with its mark, whether it
// has connected to this computer's MCP server (~/.buildplan/agents.json, written by server/mcp.ts as a client connects)
// and the line that connects it, with this computer's real path to server/mcp.ts (GET /api/agents, server/bridge.ts).
// Nothing here changes any agent's settings: the person copies the line and runs it.
import { useEffect, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { asModal } from './Bar.tsx';
import { ago } from './CardWindow.tsx';
import { CopyButton } from './Chat.tsx';
import { AgentMark } from './agentMarks.tsx';
import { AGENTS, connectHow, type AgentId, type AgentSeen } from './agents.ts';
import './agents.css';

/** The order of the rows: the agents most people have, then the one that cannot connect. */
const ROWS: AgentId[] = ['claude', 'codex', 'gemini', 'cursor', 'copilot', 'windsurf', 'chatgpt'];

/** What /api/agents answers; null while it loads, an error when no Buildplan runs on this computer. */
type Known = { agents: AgentSeen[]; mcp: string; home?: string };

export async function readAgentsApi(): Promise<Known> {
  const r = await fetch('/api/agents', { headers: { 'x-buildplan': '1' } });
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error('no server');
  return r.json();
}

function Status({ seen }: { seen: AgentSeen[] }) {
  const last = seen[0];
  if (!last) return <span className="ag-status">Not connected</span>;
  return (
    <span className="ag-status on" title={seen.map((s) => `${s.client}: first seen ${new Date(s.firstSeen).toLocaleString('en-GB')}`).join('\n')}>
      <i aria-hidden="true" />Connected · last seen {ago(last.lastSeen)}
    </span>
  );
}

/** The board menu's way in, under New workspace: the marks of the agents that connected, and how many. */
export function AgentsEntry({ onOpen }: { onOpen: () => void }) {
  const [seen, setSeen] = useState<AgentId[]>([]);
  useEffect(() => { readAgentsApi().then((k) => setSeen([...new Set(k.agents.map((a) => a.agent))]), () => {}); }, []);
  return (
    <button type="button" className="agents-open" aria-haspopup="dialog" onClick={onOpen}>
      Agents
      {seen.length > 0 && <span className="ag-marks" aria-hidden="true">{seen.slice(0, 3).map((a) => <AgentMark key={a} agent={a} size={13} mono />)}{seen.length > 3 && <i>+{seen.length - 3}</i>}</span>}
      <small>{seen.length ? `${seen.length} connected` : 'Connect one'}</small>
    </button>
  );
}

export default function AgentsPanel({ onClose }: { onClose: () => void }) {
  const [known, setKnown] = useState<Known | null | 'off'>(null);
  useEffect(() => { readAgentsApi().then(setKnown, () => setKnown('off')); }, []);
  const seen = known && known !== 'off' ? known.agents : [];
  const mcp = known && known !== 'off' ? known.mcp : '<path to buildplan>/server/mcp.ts';
  const home = known && known !== 'off' ? known.home : undefined; // set only when the app keeps its data elsewhere
  const others = seen.filter((s) => s.agent === 'other');

  return (
    <dialog ref={asModal} className="modal-back" aria-labelledby="agents-title" onClose={onClose} onClick={onClose}>
      <div className="modal agents" onClick={(e) => e.stopPropagation()}>
        <div className="ag-head">
          <h2 id="agents-title">Agents</h2>
          <button type="button" className="ghost icon" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>
        <p>Agents work on your boards through Buildplan's MCP server on this computer. What they change shows in the card's activity with their mark. Connect one with its line below: it shows as connected once it has started the server.</p>
        {known === 'off' && <p className="ag-off">Buildplan on this computer did not answer, so who connected is not known. Start it with npm run dev.</p>}
        <ul className="ag-list" aria-busy={known === null}>
          {ROWS.map((id) => {
            const how = connectHow(id, mcp, home);
            const mine = seen.filter((s) => s.agent === id);
            return (
              <li key={id} className="ag-row" data-agent={id}>
                <span className="ag-mark"><AgentMark agent={id} size={18} /></span>
                <span className="ag-who"><b>{how?.app ?? AGENTS[id].name}</b>{AGENTS[id].maker !== (how?.app ?? AGENTS[id].name) && <small>{AGENTS[id].maker}</small>}</span>
                {id === 'chatgpt' && !mine.length ? <span className="ag-status">Needs a server on the web</span> : <Status seen={mine} />}
                {how ? (
                  <details className="ag-how">
                    <summary><ChevronRight size={14} aria-hidden="true" />How to connect</summary>
                    <p>{how.where}</p>
                    <div className="ag-code"><pre><code>{how.code}</code></pre><CopyButton text={how.code} /></div>
                  </details>
                ) : (
                  <p className="ag-note">ChatGPT connects only to an MCP server on the web (an https address, or OpenAI's tunnel to one). Buildplan's runs on this computer, so ChatGPT cannot reach it. For OpenAI's models here, connect Codex.</p>
                )}
              </li>
            );
          })}
          {others.map((s) => (
            <li key={s.client} className="ag-row" data-agent="other">
              <span className="ag-mark"><AgentMark agent="other" size={18} /></span>
              <span className="ag-who"><b>{s.client}</b><small>Other agent</small></span>
              <Status seen={[s]} />
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
