// The page that opens shared links, on GitHub Pages (repo buildplan-shares; built by `vite build --mode viewer`):
// - #s=<id>&k=<key>: an online share (src/online.ts). Its sealed file s/<id>.json is fetched past the CDN's cache, opened
//   here with the key (which never leaves this browser), checked by its kind's sanitizer, and shown with "What changed";
// - #share=, and the older #proposal= and #plan=: a share carried whole in the link (SharePage);
// - a share of several views opens on its first tab, or on the one after &v= (the client's last pick, kept in the address);
// - anything else: a line saying what this page is. Nothing else is read, and nothing is sent anywhere.
import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FileText, RotateCw } from 'lucide-react';
import { SharePage, ShareView, withView } from './Proposal.tsx';
import { isShareLink, shareLang, shareTitle, viewInHash } from './share.ts';
import { ONLINE_TEXT, SHARE_ID, WrongKey, unseal, type Online } from './online.ts';
import { PLAN_TEXT, type Lang } from './plan.ts';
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
  const read = useCallback(() => load(id, key).then((r) => setGot((was) => (typeof r === 'string' && r !== 'stopped' && was && typeof was !== 'string' ? was : r))), [id, key]);
  useEffect(() => {
    read();
    const again = () => { if (document.visibilityState === 'visible') read(); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [read]);
  const s = got && typeof got !== 'string' ? got.share : null;
  useEffect(() => {
    if (!s) return;
    document.documentElement.lang = shareLang(s);
    document.title = shareTitle(s);
  }, [s]);
  if (!got) return null;
  if (typeof got === 'string') {
    const T = ONLINE_TEXT[browserLang()];
    return <Message text={got === 'bad' ? PLAN_TEXT[browserLang()].bad : T[got]} onRetry={got === 'offline' || got === 'stopped' ? read : undefined} retry={T.retry} />;
  }
  const lang = shareLang(got.share), T = ONLINE_TEXT[lang];
  const at = got.history[0]?.at;
  return (
    <div className="pp-page">
      <div className="pp-bar pp-noprint">
        {at && <p className="pp-updated">{T.updated} <time dateTime={at}>{when(at, lang)}</time></p>}
        <button onClick={() => window.print()}><FileText size={15} /> {PLAN_TEXT[lang].print}</button>
      </div>
      <Changes history={got.history} lang={lang} />
      <ShareView s={got.share} open={viewInHash(hash)} onPick={(k) => history.replaceState(null, '', withView(location.hash, k))} />
    </div>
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
