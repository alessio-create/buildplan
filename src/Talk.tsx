// Comment on a shared item (docs/plan.md, phase 19; src/talk.ts): on an online share (#s=) only, beside Ask for a change on
// each item that is a card (a plan's activity, a timeline's bar, a board's card). The button says how many comments the
// item has; it opens a dialog with the item's thread (the client's comments and the team's replies, oldest first) and a
// box to write one. The name is asked once and kept in this browser. Everything is sealed in the browser before it goes
// (src/supabase.ts send). Outside an online share (the app's preview, a snapshot link, a downloaded page, paper) the
// context is empty and nothing shows.
import { createContext, useContext, useId, useRef, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { TEXT_MAX } from './talk.ts';
import type { Lang } from './plan.ts';

/** One line of a thread: the client's comment or the team's reply. */
export interface Said { at: string; by: string; text: string; team: boolean }

export const TALK_TEXT = {
  en: {
    comment: 'Comment', count: (n: number) => (n === 1 ? '1 comment' : `${n} comments`), on: (t: string) => `Comments on ${t}`,
    none: 'No comments yet. Ask a question or leave a note on this item.', name: 'Your name', write: 'Your comment', send: 'Send', sending: 'Sending',
    as: (n: string) => `As ${n}`, change: 'Change', team: 'Team', close: 'Close',
    sent: 'Sent. It reaches the team within a minute; their reply appears here.',
    tooMany: 'Too many comments on this page in the last hour. Try again later.', busy: 'Comments are not open on this page right now. Try again later.', failed: 'Not sent: check the connection and try again.',
    sealed: 'Encrypted with this link\'s key: only people with the link and the team can read it.',
  },
  it: {
    comment: 'Commenta', count: (n: number) => (n === 1 ? '1 commento' : `${n} commenti`), on: (t: string) => `Commenti su ${t}`,
    none: 'Ancora nessun commento. Fate una domanda o lasciate una nota su questa voce.', name: 'Il vostro nome', write: 'Il vostro commento', send: 'Invia', sending: 'Invio',
    as: (n: string) => `Come ${n}`, change: 'Cambia', team: 'Team', close: 'Chiudi',
    sent: 'Inviato. Arriva al team entro un minuto; la risposta compare qui.',
    tooMany: 'Troppi commenti su questa pagina nell\'ultima ora. Riprovate più tardi.', busy: 'I commenti non sono attivi su questa pagina in questo momento. Riprovate più tardi.', failed: 'Non inviato: controllate la connessione e riprovate.',
    sealed: 'Cifrato con la chiave di questo link: lo leggono solo chi ha il link e il team.',
  },
} as const;

/** What an online share's page gives its items: each ref's thread, and how to post on one. None elsewhere. */
export const TalkTo = createContext<{
  lang: Lang; thread: (ref: string) => Said[];
  /** Resolves with '' when sent, else the words to show. */
  post: (ref: string, name: string, text: string) => Promise<'' | 'tooMany' | 'busy' | 'failed'>;
} | null>(null);

const NAME_KEY = 'buildplan:client-name';
export const readName = () => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } };
const keepName = (n: string) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* private mode: asked again next visit */ } };
const when = (iso: string, lang: Lang) => new Date(iso).toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** `item`: the item's ref; `title`: its name as the client reads it; `icon`: a board's card or a timeline's row, the count alone. */
export function Talk({ item, title, icon }: { item?: string; title: string; icon?: boolean }) {
  const to = useContext(TalkTo);
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [name, setName] = useState(readName);
  const [known, setKnown] = useState(() => !!readName()); // a name kept from before: "As …" instead of the field
  const [naming, setNaming] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<'' | 'sent' | 'tooMany' | 'busy' | 'failed'>('');
  if (!to || !item) return null;
  const T = TALK_TEXT[to.lang];
  const thread = to.thread(item);
  const label = thread.length ? T.count(thread.length) : T.comment;
  const asking = naming || !known;
  const send = async () => {
    const n = name.trim(), t = text.trim();
    if (!n || !t || busy) return;
    setBusy(true); setSaid('');
    const r = await to.post(item, n, t);
    setBusy(false);
    if (r) { setSaid(r); return; }
    keepName(n); setKnown(true); setNaming(false); setText(''); setSaid('sent');
  };
  return (
    <>
      <button type="button" className={`pp-talk${icon ? ' icon' : ''}${thread.length ? ' has' : ''}`} aria-label={`${label}: ${title}`} title={icon ? `${label}: ${title}` : undefined}
        onClick={() => { setSaid(''); box.current?.showModal(); }}>
        <MessageCircle size={13} aria-hidden="true" />{icon ? thread.length > 0 && <span>{thread.length}</span> : <span>{label}</span>}
      </button>
      <dialog ref={box} className="pp-talk-box" lang={to.lang} aria-labelledby={`${id}-h`} onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }}>
        <div className="pp-talk-in">
          <header>
            <h2 id={`${id}-h`}>{T.on(title)}</h2>
            <button type="button" className="pp-talk-x" aria-label={T.close} onClick={() => box.current?.close()}><X size={16} /></button>
          </header>
          {thread.length ? (
            <ol className="pp-thread">
              {thread.map((m, i) => (
                <li key={i} className={m.team ? 'team' : ''}>
                  <p className="pp-said-head"><b>{m.by}</b>{m.team && <span className="pp-team">{T.team}</span>}<time dateTime={m.at}>{when(m.at, to.lang)}</time></p>
                  <p className="pp-said-text">{m.text}</p>
                </li>
              ))}
            </ol>
          ) : <p className="pp-thread-none">{T.none}</p>}
          <form className="pp-talk-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
            {asking
              ? <label className="pp-field"><span>{T.name}</span><input value={name} maxLength={80} autoComplete="name" required onChange={(e) => setName(e.target.value)} /></label>
              : <p className="pp-as">{T.as(name)} <button type="button" onClick={() => setNaming(true)}>{T.change}</button></p>}
            <label className="pp-field"><span>{T.write}</span>
              <textarea rows={3} value={text} maxLength={TEXT_MAX} required onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }} />
            </label>
            <div className="pp-talk-foot">
              <small>{T.sealed}</small>
              <button type="submit" className="pp-talk-send" disabled={busy || !text.trim() || !name.trim()}>{busy ? `${T.sending}…` : T.send}</button>
            </div>
            {said && <p className={`pp-talk-said${said === 'sent' ? '' : ' bad'}`} role="status">{T[said]}</p>}
          </form>
        </div>
      </dialog>
    </>
  );
}
