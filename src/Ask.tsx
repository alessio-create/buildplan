// Request a change on a shared page (docs/plan.md, phase 18): the button in the page's cover and the quiet one on each item
// (a plan's activity, phase and milestone, a board's card, a timeline's bar and phase). It opens WhatsApp or an email to
// whoever owns the workspace, with the message written (src/contact.ts askHrefs); with both, a small choice "WhatsApp ·
// Email", a <details>, so the downloaded page (no script) opens it too; all of one name, so one is open at a time. No contact on the share, no button. The share's
// project, client and contact come from AskFrom (Proposal.tsx Shared): outside it, as in the Document view, nothing shows.
// Hidden on paper (proposal.css).
import { createContext, useContext } from 'react';
import { MessageSquare } from 'lucide-react';
import { ASK_TEXT, askHrefs, reachable, type AskAbout, type ShareContact } from './contact.ts';

export const AskFrom = createContext<{ board: string; client: string; contact?: ShareContact } | null>(null);

/**
 * `main`: the cover's "Request a change", a button; else the item's "Ask for a change", small and quiet. `icon`: the item's
 * as an icon alone (a board's card, a timeline's row), its words in its label. `end`: its choice opens to the left.
 */
export function Ask({ about, main, icon, end }: { about: Omit<AskAbout, 'board' | 'client' | 'contact'>; main?: boolean; icon?: boolean; end?: boolean }) {
  const from = useContext(AskFrom);
  if (!from || !reachable(from.contact)) return null;
  const T = ASK_TEXT[about.lang];
  const h = askHrefs({ ...from, ...about });
  const words = main ? T.request : T.ask;
  const label = about.item ? `${words}: ${about.item}` : words;
  const cls = `pp-ask${main ? ' main' : ''}${icon ? ' icon' : ''}${end || main ? ' end' : ''}`;
  const face = <><MessageSquare size={main ? 15 : 13} aria-hidden="true" />{!icon && <span>{words}</span>}</>;
  if (h.whatsapp && h.email) {
    return (
      <details className={cls} name="pp-ask">
        <summary aria-label={label} title={icon ? label : undefined}>{face}</summary>
        <span className="pp-ask-menu" role="group" aria-label={label}>
          <a href={h.whatsapp} target="_blank" rel="noopener noreferrer">{T.whatsapp}</a>
          <a href={h.email}>{T.email}</a>
        </span>
      </details>
    );
  }
  return h.whatsapp
    ? <a className={cls} href={h.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`${label} (${T.whatsapp})`} title={icon ? label : undefined}>{face}</a>
    : <a className={cls} href={h.email} aria-label={`${label} (${T.email})`} title={icon ? label : undefined}>{face}</a>;
}
