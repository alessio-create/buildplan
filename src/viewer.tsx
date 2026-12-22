// The page that opens shared links, on GitHub Pages (repo buildplan-shares; built by `vite build --mode viewer`):
// - #s=<id>&k=<key>: an online share (src/online.ts). Its sealed file s/<id>.json is fetched past the CDN's cache, opened
//   here with the key (which never leaves this browser), checked by its kind's sanitizer, and shown with "What changed";
// - #share=, and the older #proposal= and #plan=: a share carried whole in the link (SharePage);
// - a share of several views opens on its first tab, or on the one after &v= (the client's last pick, kept in the address);
// - anything else: a line saying what this page is.
// Since phase 19 an online share also reads its comments from Supabase and lets the client comment on an item (src/Talk.tsx),
// and says once a visit that it was opened; all of it sealed here with the link's key (src/supabase.ts). Nothing else is
// sent anywhere, and a snapshot link sends nothing at all.
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FileText, RotateCw } from 'lucide-react';
import { SharePage, Shared, useShareLang, withView } from './Proposal.tsx';
import { isShareLink, shareLang, shareTitle, viewInHash } from './share.ts';
import { ONLINE_TEXT, SHARE_ID, WrongKey, unseal, type Online } from './online.ts';
import { PLAN_TEXT, type Lang } from './plan.ts';
import { TalkTo, readName, type Said } from './Talk.tsx';
import { TooMany, open, read, send } from './supabase.ts';
import './styles.css';

type Problem = 'noKey' | 'wrongKey' | 'stopped' | 'offline' | 'bad';
const browserLang = (): Lang => (navigator.language.startsWith('it') ? 'it' : 'en');
const locale = (lang: Lang) => (lang === 'it' ? 'it-IT' : 'en-GB');
/** "18 Dec 2026, 14:02" in the reader's time zone; `year: false` for the list. */
const when = (iso: string, lang: Lang, year = true) => new Date(iso).toLocaleString(locale(lang), { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), hour: '2-digit', minute: '2-digit' });

/** Its sealed file, opened with the key; a problem in words when it cannot be. */
async function load(id: string, key: string): Promise<Online | Problem> {
  if (!SHARE_ID.test(id)) return 'bad';
  if (!key) return 'noKey';
  let r: Response;
  // GitHub Pages' CDN keeps a file about 10 minutes: a new address each time reads the latest.
  try { r = await fetch(`s/${id}.json?t=${Date.now()}`, { cache: 'no-store' }); } catch { return 'offline'; }
  if (r.status === 404) return 'stopped';
  if (!r.ok) return 'offline';
  try { return await unseal(await r.json(), key); } catch (e) { return e instanceof WrongKey ? 'wrongKey' : 'bad'; }
}

function Message({ text, onRetry, retry }: { text: string; onRetry?: () => void; retry?: string }) {
  return (
    <div className="pp-page">
      <div className="pp-broken" role="alert">
        <p>{text}</p>
        {onRetry && <button className="pp-retry" onClick={onRetry}><RotateCw size={15} /> {retry}</button>}
      </div>
    </div>
  );
}

/** "What changed", newest first: the last three versions, four lines each, the rest behind Show everything. Hidden until there is a change to say. */
function Changes({ history, lang }: { history: Online['history']; lang: Lang }) {
  const [all, setAll] = useState(false);
  const T = ONLINE_TEXT[lang];
  if (!history.some((h) => h.changes.length)) return null;
  const shown = all ? history : history.slice(0, 3);
  const LINES = 4;
  const cut = !all && (history.length > 3 || shown.some((h) => h.changes.length > LINES));
  return (
    <section className="pp-changes pp-noprint" aria-labelledby="pp-changes" lang={lang}>
      <h2 id="pp-changes">{T.changes}</h2>
      <ol>
        {shown.map((h, i) => (
          <li key={i}>
            <time dateTime={h.at}>{when(h.at, lang, false)}</time>
            <ul>
              {(h.changes.length ? (all ? h.changes : h.changes.slice(0, LINES)) : [T.first]).map((c, j) => <li key={j}>{c}</li>)}
            </ul>
          </li>
        ))}
      </ol>
      {cut && <button className="pp-more" onClick={() => setAll(true)}>{T.all}</button>}
    </section>
  );
}

/** An online share: the latest version, read again whenever the tab comes back to the front. */
function OnlinePage({ hash }: { hash: string }) {
  const q = new URLSearchParams(hash.slice(1));
  const id = q.get('s') ?? '', key = q.get('k') ?? '';
  const [got, setGot] = useState<Online | Problem | null>(null);
  // Once shown, a share stays on screen when a later read fails (offline for a moment); only a stop takes it away.
  const reread = useCallback(() => load(id, key).then((r) => setGot((was) => (typeof r === 'string' && r !== 'stopped' && was && typeof was !== 'string' ? was : r))), [id, key]);
  // The clients' comments on this share, opened here; one its key does not open is left out. Offline: as they were.
  const [talk, setTalk] = useState<{ ref: string; said: Said }[]>([]);
  const reads = useRef(0);
  const readTalk = useCallback(async () => {
    const mine = ++reads.current;
    try {
      const out: { ref: string; said: Said }[] = [];
      for (const row of await read(id, key, 0, 'comment')) { // every comment, page after page; the openings are not the page's to read
        const said = await open(row, key, id);
        if (said) out.push({ ref: row.item, said: { at: row.at, by: said.name, text: said.text, team: false } });
      }
      if (mine === reads.current) setTalk(out); // an older read finishing late never replaces a newer one
    } catch { /* offline */ }
  }, [id, key]);
  const s = got && typeof got !== 'string' ? got.share : null;
  useEffect(() => {
    reread();
    const again = () => { if (document.visibilityState === 'visible') { reread(); if (s) readTalk(); } };
    document.addEventListener('visibilitychange', again);
    // A reply or a new comment shows within a minute while the page is open.
    const t = setInterval(again, 60_000);
    return () => { document.removeEventListener('visibilitychange', again); clearInterval(t); };
  }, [reread, readTalk, !!s]); // eslint-disable-line react-hooks/exhaustive-deps
  // Opened before GitHub serves it (a new link takes about a minute): asked again every 5 seconds, for 5 minutes, so it
  // loads by itself; after that the minute above goes on.
  const nothing = got === 'stopped';
  useEffect(() => {
    if (!nothing) return;
    let left = 60;
    const t = setInterval(() => { if (document.visibilityState !== 'visible') return; if (left-- > 0) reread(); else clearInterval(t); }, 5000);
    return () => clearInterval(t);
  }, [nothing, reread]);
  // Once the share opens: its comments, and "opened" once a visit (this tab), sealed.
  useEffect(() => {
    if (!s) return;
    readTalk();
    const seen = `buildplan:opened:${id}`;
    try { if (sessionStorage.getItem(seen)) return; sessionStorage.setItem(seen, '1'); } catch { return; }
    const name = readName();
    send(id, key, 'opened', '', name ? { name } : {}).catch(() => { /* only a record: never in the client's way */ });
  }, [!!s]); // eslint-disable-line react-hooks/exhaustive-deps
  // The language the page is said in: the client's switch, else the owner's pick, else the browser's (useShareLang).
  const [said, setSaid] = useShareLang(s);
  useEffect(() => {
    if (!s) return;
    document.documentElement.lang = said ?? shareLang(s);
    document.title = shareTitle(s, said);
  }, [s, said]);
  if (!got) return null;
  if (typeof got === 'string') {
    const T = ONLINE_TEXT[browserLang()];
    return <Message text={got === 'bad' ? PLAN_TEXT[browserLang()].bad : T[got]} onRetry={got === 'offline' || got === 'stopped' ? reread : undefined} retry={T.retry} />;
  }
  const lang = said ?? shareLang(got.share), T = ONLINE_TEXT[lang];
  const at = got.history[0]?.at;
  const replies = got.share.replies ?? [];
  const thread = (ref: string): Said[] => [
    ...talk.filter((x) => x.ref === ref).map((x) => x.said),
    ...replies.filter((r) => r.ref === ref).map((r) => ({ at: r.at, by: r.by, text: r.text, team: true })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const post = async (ref: string, name: string, text: string) => {
    try { await send(id, key, 'comment', ref, { name, text }); await readTalk(); return '' as const; } catch (e) { return e instanceof TooMany ? 'tooMany' as const : 'failed' as const; }
  };
  return (
    <TalkTo value={{ lang, thread, post }}>
    <div className="pp-page">
      <Shared s={got.share} lang={said} onLang={setSaid} open={viewInHash(hash)} onPick={(k) => history.replaceState(null, '', withView(location.hash, k))}
        stamp={at && <>{T.updated} <time dateTime={at}>{when(at, lang)}</time></>}
        actions={<button className="pp-print" onClick={() => window.print()}><FileText size={15} /> {PLAN_TEXT[lang].print}</button>}>
        <Changes history={got.history} lang={lang} />
      </Shared>
    </div>
    </TalkTo>
  );
}

const hash = location.hash;
// A different link pasted into this tab: read from the start.
addEventListener('hashchange', () => location.reload());
createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    {/^#s=/.test(hash) ? <OnlinePage hash={hash} />
      : isShareLink(hash) ? <SharePage hash={hash} />
        : <Message text={ONLINE_TEXT[browserLang()].none} />}
  </StrictMode>,
);
