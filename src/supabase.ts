// The Supabase project that carries client comments (docs/plan.md, phase 19; src/talk.ts, server/comments.sql), and the
// calls the viewer and the publisher make to it. Nothing else of this repo talks to Supabase.
import { O } from './proposal.ts';
import { sealJson, sha256, unsealJson, writeToken } from './online.ts';
import { boundTo, checkSaid, type Row, type Said } from './talk.ts';

/**
 * The Supabase project and its publishable ("anon") key. PUBLIC BY DESIGN: they are in the page every client loads, and
 * all they allow is what server/comments.sql's functions allow: with a share's write token (which only its link gives),
 * add a capped message to it and read its messages. Never put the service role key or the database password here or
 * anywhere in this repo.
 */
export const SUPABASE_URL = 'https://hjdldzfayzsqqxchnmzm.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_jgIHETlRAAk9wuvhKR8GGw_rj-pSALi';

const call = (fn: string, body: unknown) => fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
  method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(20_000),
});

/** Raised when the share took more messages than it may (server/comments.sql's caps, per share). */
export class TooMany extends Error {}
/** Raised when the share takes no comments: its Buildplan has not registered it, or stopped sharing it. */
export class Busy extends Error {}

/** Send a comment on `item` (or an opening, `item` ''), sealed here with `key` to this share, item and kind: Supabase gets only ciphertext. */
export async function send(share: string, key: string, kind: Row['kind'], item: string, said: Partial<Said>): Promise<void> {
  const r = await call('bp_post', { p_share: share, p_token: await writeToken(key), p_item: item, p_kind: kind, p_sealed: await sealJson(said, key, boundTo(share, item, kind)) });
  if (r.ok) return;
  const why = await r.text();
  throw why.includes('too many') ? new TooMany(why) : why.includes('not registered') ? new Busy(why) : new Error(`Not sent (${r.status}).`);
}

/** What bp_read gives at most in one answer (server/comments.sql). */
const PAGE = 1000;
/**
 * The messages of one share after `after` (the reader's cursor), oldest first, all of them: page after page until a
 * short one. `kind`: only comments, or only openings. Throws offline, and for a share that is not registered.
 */
export async function read(share: string, key: string, after = 0, kind?: Row['kind']): Promise<Row[]> {
  const token = await writeToken(key), out: Row[] = [];
  for (;;) {
    const r = await call('bp_read', { p_share: share, p_token: token, p_after: after, p_kind: kind ?? null, p_limit: PAGE });
    if (!r.ok) throw (await r.text()).includes('not registered') ? new Busy('not registered') : new Error(`Comments could not be read (${r.status}).`);
    const page: unknown = await r.json();
    if (!Array.isArray(page)) throw new Error('Comments could not be read.');
    out.push(...page as Row[]);
    if (page.length < PAGE) return out;
    after = out.at(-1)!.n;
  }
}

/**
 * A row of `share` opened with `key` and checked: a comment's name and text; an opening's name or '', its text ''. Null
 * when the key does not open it, or it was sealed for another share, item or kind (a row copied from elsewhere).
 */
export async function open(row: Row, key: string, share: string): Promise<Said | null> {
  try {
    const raw = await unsealJson(row.sealed, key, boundTo(share, row.item, row.kind));
    return row.kind === 'comment' ? checkSaid(raw) : { name: checkSaid({ name: O(raw).name, text: '-' })?.name ?? '', text: '' };
  } catch { return null; }
}

/** A publisher's call: its answer, true only when Supabase did it. Throws when Supabase cannot be reached or refuses the call. */
async function asPublisher(fn: string, body: unknown): Promise<boolean> {
  const r = await call(fn, body).catch(() => { throw new Error('Supabase could not be reached.'); });
  if (!r.ok) throw new Error(`Supabase answered ${r.status}.`);
  return (await r.json()) === true;
}

/**
 * The publisher's: tell Supabase which write token `share` takes (its hash), with this install's publisher secret
 * (server/shares.ts publisher). True: registered, whatever was there before. False: this install is not enrolled as a
 * publisher (server/comments.sql buildplan.publishers; npm run shares:enrol), nothing was stored. Throws offline.
 */
export const register = async (share: string, key: string, publisher: string): Promise<boolean> =>
  asPublisher('bp_register', { p_publisher: publisher, p_share: share, p_token_hash: await sha256(await writeToken(key)) });

/** The publisher's, when sharing stops: the share's registration and its messages go. True only when Supabase did it; false for an install that is not enrolled. Throws offline. */
export const unregister = (share: string, publisher: string): Promise<boolean> => asPublisher('bp_unregister', { p_publisher: publisher, p_share: share });
