// Client comments (docs/plan.md, phase 19). On an online share (#s=) the client comments on an item; the comment is
// sealed in the browser with the link's key (src/online.ts sealJson) and kept in a small Supabase table (server/
// comments.sql), with the share's random id and the item's opaque ref, nothing else in clear. The Buildplan that shared it
// reads its shares' messages every minute (server/comments.ts), opens them with the keys in its registry and puts each
// on its card as the client's. Supabase takes and gives a share's messages only with its write token, which the link
// gives (src/online.ts writeToken) and its Buildplan registered; each message is sealed to its share, item and kind. Its replies go back inside the share's own sealed file, never through Supabase: only
// whoever can push the shares repo can write one. "Opened" is a message too: once a visit, sealed, shown in the Share
// dialog. Here: the messages' shapes and their checks; the calls to Supabase are in src/supabase.ts.
import { A, O, S } from './proposal.ts';

/** A client's name, at most this long (as a contact's, src/contact.ts). */
const NAME_MAX = 80;

/** An item's ref: 22 base64url characters (server/comments.ts itemRef), the same in every view of a share. */
export const REF = /^[A-Za-z0-9_-]{22}$/;
/** A client's comment, at most this long: what server/comments.sql's size cap takes, sealed, with room to spare. */
export const TEXT_MAX = 1_000;

/** A message as Supabase keeps it (bp_read): `item` '' for an opening. */
export interface Row { n: number; id: string; item: string; kind: 'comment' | 'opened'; sealed: { iv: string; data: string }; at: string }
/** What a client's comment holds once the key opens it. An opening holds the name when the browser has one. */
export interface Said { name: string; text: string }
/** What follows a client's name wherever a card's comment is shown or read out: the app's words, never the client's. */
export const CLIENT_MARK = ' (client of the shared page)';
/** A comment's author as shown: a client's (Comment.client) always with the mark, so no name typed on the page passes for anyone here. */
export const authorOf = (m: { author: string; client?: string }) => (m.client ? `${m.author}${CLIENT_MARK}` : m.author);
/** What a client's message is sealed to (src/online.ts sealJson's `bound`): its share, its item and its kind. */
export const boundTo = (share: string, item: string, kind: Row['kind']) => `${share}|${item}|${kind}`;

/** A reply to the client, inside the share's sealed file (src/share.ts Head): on the item `ref`, by `by`, at `at`. */
export interface Reply { ref: string; text: string; at: string; by: string }

const plain = (v: unknown, max: number) => S(v, max).replace(/\p{Cf}/gu, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, (c) => (c === '\n' ? c : ' ')).trim(); // eslint-disable-line no-control-regex

/** A comment as typed or as opened: a name (one line, at most 80) and a text (lines kept, at most 1,000); null when either is empty. */
export function checkSaid(raw: unknown): Said | null {
  const o = O(raw);
  const name = plain(o.name, NAME_MAX).replace(/\s+/g, ' ').replace(/\s*\u2014\s*/g, ', ');
  const text = plain(o.text, TEXT_MAX).replace(/\u2014/g, ',');
  return name && text ? { name, text } : null;
}

/** The replies a share carries, checked as everything from a file is: a ref, a text, a time, a name. */
export const checkReplies = (raw: unknown): Reply[] => A(raw).map((x) => {
  const o = O(x);
  return { ref: S(o.ref, 22), text: S(o.text, 5_000), at: S(o.at, 40), by: S(o.by, NAME_MAX) };
}).filter((r) => REF.test(r.ref) && r.text && !Number.isNaN(Date.parse(r.at)));

/** An item's comment ref from a file, when it has a well-formed one. */
export const refOf = (o: Record<string, unknown>) => (typeof o.ref === 'string' && REF.test(o.ref) ? { ref: o.ref } : {});
