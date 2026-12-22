// Online shares (docs/plan.md, phase 13): a share that follows the board, as one file in the public repo buildplan-shares,
// served by GitHub Pages. The file is sealed here, on this computer, with AES-GCM 256 (Web Crypto, the same in Node and in
// the browser): the key is only in the link's fragment (#s=<id>&k=<key>), which a browser never sends to any server.
// Inside: the share (src/share.ts linkData) and "What changed", by date, worked out by diffShare from the last version.
// The publisher is server/shares.ts; the page that opens it is src/viewer.tsx. Tested in online.test.ts.
import { A, O, S, euro, fromBase64Url, toBase64Url } from './proposal.ts';
import { elide, type Lang } from './plan.ts';
import { checkShare, linkData, shareLang, shareName, type Share, type ShareKind, type ViewKind } from './share.ts';

/** What a sealed file holds once its key opens it: the share, and what changed, newest first. */
export interface Online { share: Share; history: { at: string; changes: string[] }[] }
/** The file itself, s/<id>.json: all anyone without the link sees. */
export interface SealedFile { v: 1; iv: string; data: string }

/** An online share as the app sees it (server/shares.ts): its link holds the key; the registry keeps the rest. */
export interface OnlineEntry {
  /** `options.lang` and `prices`: the plan's as it goes now, its Document view's (`document`) when it follows one. */
  id: string; kind: ShareKind; options: { lang: Lang; withBoard: boolean; dashboard?: string; prices?: boolean; kinds?: ViewKind[]; document?: string };
  created: string; lastPublished?: string; lastError?: string; link: string; stopping?: true;
  /** Since phase 19: when the client last opened the page (src/talk.ts), as the publisher last read it. */
  opened?: string;
  /** The name the page knew when it was opened, if any. */
  openedBy?: string;
}

/**
 * Whether a share is young enough that its link may not open yet: GitHub Pages takes about 40 seconds to serve a new file.
 * The dialog then asks the site before it gives the link. Older than this it is taken as online, whatever the site says.
 */
export const mayNotOpenYet = (e: Pick<OnlineEntry, 'created' | 'stopping'>, now: number) => !e.stopping && now - Date.parse(e.created) < 10 * 60_000;

/** How many versions "What changed" keeps, and how many sentences one version says before "and N more". */
export const HISTORY_MAX = 50;
const CHANGES_MAX = 12;

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
/** A new share's file name: 128 random bits, nothing of the board. */
export const newShareId = () => Array.from(random(16), (b) => b.toString(16).padStart(2, '0')).join('');
/** A new AES-GCM 256 key, base64url: what goes after k= in the link. */
export const newKey = () => toBase64Url(random(32));
export const SHARE_ID = /^[0-9a-f]{32}$/;

const aes = (key: string) => crypto.subtle.importKey('raw', fromBase64Url(key) as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
const utf8 = (s: string) => new TextEncoder().encode(s);
/** AES-GCM with `bound` as its additional data: what is sealed opens only where the same words are given again. */
const gcm = (iv: Uint8Array, bound?: string) => ({ name: 'AES-GCM', iv: iv as BufferSource, ...(bound !== undefined && { additionalData: utf8(bound) as BufferSource }) });
/** sha256 of a text, in hex. */
export const sha256 = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(s) as BufferSource)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Seal anything as JSON with `key`, a new random IV each time: a share's file, and since phase 19 a client's message
 * (src/talk.ts). `bound`: words the seal is tied to (a message's share, item and kind): moved anywhere else, it does not open.
 */
export async function sealJson(o: unknown, key: string, bound?: string): Promise<{ iv: string; data: string }> {
  const iv = random(12);
  const data = await crypto.subtle.encrypt(gcm(iv, bound), await aes(key), utf8(JSON.stringify(o)) as BufferSource);
  return { iv: toBase64Url(iv), data: toBase64Url(new Uint8Array(data)) };
}

/** Seal what goes online with `key`. */
export const seal = async (o: Online, key: string): Promise<SealedFile> => ({ v: 1, ...await sealJson(o, key) });

/** A key that does not open the file (or is not a key): the page says so, apart from a file that is not there. */
export class WrongKey extends Error {}

/** Open what sealJson sealed, as JSON, unchecked. A key that does not open it (or is not a key), or other `bound` words, throws WrongKey. */
export async function unsealJson(raw: unknown, key: string, bound?: string): Promise<unknown> {
  const f = O(raw);
  if (typeof f.iv !== 'string' || typeof f.data !== 'string') throw new Error('Not a Buildplan share.');
  let plain: ArrayBuffer;
  try { plain = await crypto.subtle.decrypt(gcm(fromBase64Url(f.iv), bound), await aes(key), fromBase64Url(f.data) as BufferSource); } catch {
    throw new WrongKey('This link\'s key does not open this share.');
  }
  return JSON.parse(new TextDecoder().decode(plain));
}

/** Open a sealed file with `key`, then check it as a link is checked: anyone can put a file where a link points. */
export async function unseal(raw: unknown, key: string): Promise<Online> {
  if (O(raw).v !== 1) throw new Error('Not a Buildplan share.');
  const o = O(await unsealJson(raw, key));
  return {
    share: checkShare(o.share),
    history: A(o.history).slice(0, HISTORY_MAX).map((x) => { const h = O(x); return { at: S(h.at, 40), changes: A(h.changes).slice(0, CHANGES_MAX + 1).map((c) => S(c, 300)) }; }),
  };
}

/**
 * A view without what moves with the date alone: its day, and a plan's next steps but those under way (what is late and
 * what starts first change as days pass, not as the board does). They are worked out again when a real change publishes.
 * ponytail: so the online next steps can be a few days behind on a board left as it is; computing them in the viewer needs the columns in the share.
 */
const dayless = (v: Share): Share => (v.kind === 'plan' ? { ...linkData(v), date: '', next: v.next.filter((n) => n.now) } : { ...linkData(v), date: '' });
/**
 * A share as it goes online without what moves with the date alone, a bundle's views too: what versions are compared by.
 * `talk: false`: without the item refs and the replies to the client too (phase 19, src/talk.ts), which change what is
 * sent but are no change of the work to tell in "What changed".
 */
const undated = (s: Share, talk = true) => JSON.stringify(s.kind === 'bundle' ? { ...dayless(s), views: s.views.map(dayless) } : dayless(s),
  talk ? undefined : (k, v) => (k === 'ref' || k === 'replies' ? undefined : v));

/** What a version is compared by: the share as it goes online, without its day. */
export async function shareHash(s: Share): Promise<string> {
  return sha256(undated(s));
}

// ---------- What changed: plain sentences, in the share's language ----------

/** Every sentence the online page says, English and Italian. No em dash. */
export const ONLINE_TEXT = {
  en: {
    updated: 'Updated', changes: 'What changed', first: 'First shared', all: 'Show everything',
    noKey: 'This link is missing its key, the part after k=. Ask whoever sent it to send the whole link again.',
    wrongKey: 'This link\'s key does not open this page. Ask whoever sent it to send the whole link again.',
    stopped: 'There is nothing to open here right now. A new link takes about a minute to go online: leave this page open, it loads by itself. If it stays like this, sharing was stopped.',
    offline: 'The page could not be reached. Check the connection and try again.',
    none: 'This is where Buildplan shares open. Open the link you were sent.', retry: 'Try again',
  },
  it: {
    updated: 'Aggiornato', changes: 'Cosa è cambiato', first: 'Prima condivisione', all: 'Mostra tutto',
    noKey: 'Al link manca la chiave, la parte dopo k=. Chiedete a chi ve l\'ha mandato di inviarlo di nuovo per intero.',
    wrongKey: 'La chiave di questo link non apre questa pagina. Chiedete a chi ve l\'ha mandato di inviarlo di nuovo per intero.',
    stopped: 'Per ora qui non c\'è niente da aprire. Un link nuovo va online in circa un minuto: lasciate aperta questa pagina, si carica da sola. Se resta così, la condivisione è stata interrotta.',
    offline: 'Non è stato possibile raggiungere la pagina. Controllate la connessione e riprovate.',
    none: 'Qui si aprono le condivisioni di Buildplan. Aprite il link che avete ricevuto.', retry: 'Riprova',
  },
} as const;

const SAY = {
  en: {
    startMoved: (a: string, b: string) => `Start moved from ${a} to ${b}`, endMoved: (a: string, b: string) => `Delivery moved from ${a} to ${b}`,
    endSet: (b: string) => `Delivery set to ${b}`, toSet: 'Delivery date to be set',
    added: (t: string) => `Added ${t}`, removed: (n: number) => (n === 1 ? '1 activity removed' : `${n} activities removed`),
    span: (a: string, b: string) => (a === b ? a : `${a} to ${b}`), dates: (t: string, now: string, was: string) => `${t}: ${now}, was ${was}`,
    days: (t: string, now: number, was: number) => `${t}: ${now === 1 ? '1 working day' : `${now} working days`}, was ${was}`,
    more: (n: number) => `And ${n === 1 ? '1 more change' : `${n} more changes`}`, details: 'Other details updated', done: (t: string) => `${t} is done`,
  },
  it: {
    startMoved: (a: string, b: string) => elide(`Inizio spostato dal ${a} al ${b}`), endMoved: (a: string, b: string) => elide(`Consegna spostata dal ${a} al ${b}`),
    endSet: (b: string) => elide(`Consegna fissata al ${b}`), toSet: 'Data di consegna da definire',
    added: (t: string) => `Aggiunto: ${t}`, removed: (n: number) => (n === 1 ? '1 attività tolta' : `${n} attività tolte`),
    span: (a: string, b: string) => elide(a === b ? `il ${a}` : `dal ${a} al ${b}`), dates: (t: string, now: string, was: string) => `${t}: ${now}, prima ${was}`,
    days: (t: string, now: number, was: number) => `${t}: ${now === 1 ? '1 giorno lavorativo' : `${now} giorni lavorativi`}, prima ${was}`,
    more: (n: number) => (n === 1 ? 'E un\'altra modifica' : `E altre ${n} modifiche`), details: 'Altri dettagli aggiornati', done: (t: string) => `Fatto: ${t}`,
  },
};

/** "29 Jan", "29 gen". */
const day = (iso: string, lang: Lang) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');

type Item = { start?: string; last?: string; days?: number; done?: boolean };
/** The share's dated parts: its start, its delivery, and its activities by title (each title once: a second one with the same title is the first's). */
function parts(s: Share): { start?: string; end?: string; items: Map<string, Item> } {
  const items = new Map<string, Item>();
  const put = (t: string, x: Item) => { if (!items.has(t)) items.set(t, x); };
  switch (s.kind) {
    case 'plan': for (const a of [...s.phases.flatMap((f) => f.activities), ...s.yours]) put(a.title, a); return { start: s.start, end: s.end, items };
    case 'proposal': {
      const when = new Map(s.timeline.map((t) => [t.title, t]));
      for (const a of [...s.phases, ...s.yours]) put(a.title, when.get(a.title) ?? {});
      return { start: s.start, end: s.end, items };
    }
    case 'gantt': for (const b of s.phases.flatMap((f) => f.bars)) put(b.title, b); return { start: s.start, end: s.end, items };
    default: return { items };
  }
}

/**
 * `now` as `was` can be compared with it: a Gantt published before its bars carried `done` (none has the field) is not
 * changed by the field coming, so `now` goes without it; a bundle's Gantt too.
 */
function comparable(was: Share, now: Share): Share {
  if (was.kind === 'bundle' && now.kind === 'bundle') return { ...now, views: now.views.map((v) => { const w = was.views.find((x) => x.kind === v.kind); return w ? comparable(w, v) as typeof v : v; }) };
  if (was.kind !== 'gantt' || now.kind !== 'gantt' || was.phases.some((f) => f.bars.some((b) => b.done !== undefined))) return now;
  return { ...now, phases: now.phases.map((f) => ({ ...f, bars: f.bars.map(({ done: _, ...b }) => b) })) };
}
/** Whether the two differ in what goes online, the day and a `done` that only came with a newer Buildplan apart. */
const differ = (was: Share, now: Share) => undated(was, false) !== undated(comparable(was, now), false); // replies and refs aside (phase 19)

/**
 * What changed from `was` to `now`, the same share later, in plain sentences in `now`'s language: the start and the
 * delivery, activities added and how many removed (never their titles), an activity's dates or days, a Gantt activity that is now done, a card's column (Board), the price (Proposal),
 * the counts (Dashboard). At most a dozen, then "and N more"; never empty when the two differ, but for a Gantt from before `done` (comparable, above).
 */
export function diffShare(was: Share, now: Share): string[] {
  const lang = shareLang(now), T = SAY[lang], d = (iso: string) => day(iso, lang);
  const out: string[] = [];
  // A bundle: each view against the same view before, its lines after its name ("Plan · Delivery moved from …"); a line
  // two views say alike (the plan's and the timeline's dates) once, after both names ("Plan + Timeline · …").
  if (was.kind === 'bundle' && now.kind === 'bundle') {
    const said = new Map<string, string[]>();
    for (const v of now.views) {
      const w = was.views.find((x) => x.kind === v.kind);
      if (w) for (const line of diffShare(w, v)) said.set(line, [...(said.get(line) ?? []), shareName(v)]);
    }
    for (const [line, names] of said) out.push(`${names.join(' + ')} · ${line}`);
    if (!out.length && differ(was, now)) out.push(T.details);
    return out.length > CHANGES_MAX ? [...out.slice(0, CHANGES_MAX - 1), T.more(out.length - CHANGES_MAX + 1)] : out;
  }
  const a = parts(was), b = parts(now);
  if (a.start && b.start && a.start !== b.start) out.push(T.startMoved(d(a.start), d(b.start)));
  if (a.end && b.end && a.end !== b.end) out.push(T.endMoved(d(a.end), d(b.end)));
  else if (!a.end && b.end && a.start) out.push(T.endSet(d(b.end)));
  else if (a.end && !b.end) out.push(T.toSet);
  for (const t of b.items.keys()) if (!a.items.has(t)) out.push(T.added(t));
  // Removed: only how many. A title the client no longer sees must not stay online in "What changed".
  const removed = [...a.items.keys()].filter((t) => !b.items.has(t)).length;
  if (removed) out.push(T.removed(removed));
  for (const [t, x] of b.items) {
    const y = a.items.get(t);
    if (!y) continue;
    if (x.start && x.last && y.start && y.last && (x.start !== y.start || x.last !== y.last)) out.push(T.dates(t, T.span(d(x.start), d(x.last)), T.span(d(y.start), d(y.last))));
    else if (x.days && y.days && x.days !== y.days) out.push(T.days(t, x.days, y.days));
    if (x.done === true && y.done === false) out.push(T.done(t)); // false, not missing: a share from before `done` says nothing
  }
  if (was.kind === 'proposal' && now.kind === 'proposal' && was.total !== now.total) out.push(`Prezzo: ${euro(now.total)}, prima ${euro(was.total)}`);
  if (was.kind === 'board' && now.kind === 'board') {
    const where = (s: typeof now) => new Map(s.columns.flatMap((c) => c.cards.map((k) => [k.title, c.name] as const)).reverse());
    const x = where(was), y = where(now);
    for (const [t, col] of y) {
      if (!x.has(t)) out.push(`Added ${t} to ${col}`);
      else if (x.get(t) !== col) out.push(`${t} moved from ${x.get(t)} to ${col}`);
    }
    const removed = [...x.keys()].filter((t) => !y.has(t)).length;
    if (removed) out.push(removed === 1 ? '1 card removed' : `${removed} cards removed`);
  }
  if (was.kind === 'dashboard' && now.kind === 'dashboard') {
    if (was.cards !== now.cards) out.push(`Cards: ${now.cards}, was ${was.cards}`);
    const steps = (s: typeof now) => s.tiles.find((t) => t.kind === 'progress');
    const p = steps(was), q = steps(now);
    if (p && q && (p.done !== q.done || p.items !== q.items)) out.push(`Steps done: ${q.done} of ${q.items}, was ${p.done} of ${p.items}`);
  }
  if (!out.length && differ(was, now)) out.push(T.details);
  return out.length > CHANGES_MAX ? [...out.slice(0, CHANGES_MAX - 1), T.more(out.length - CHANGES_MAX + 1)] : out;
}
