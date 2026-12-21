// The Supabase project that carries client comments (docs/plan.md, phase 19; src/talk.ts, server/comments.sql), and the
// two calls the viewer and the publisher make to it. Nothing else of this repo talks to Supabase.
import { A, O } from './proposal.ts';
import { sealJson, unsealJson } from './online.ts';
import { checkSaid, type Row, type Said } from './talk.ts';

/**
 * The Supabase project and its publishable ("anon") key. PUBLIC BY DESIGN: they are in the page every client loads, and
 * all they allow is what server/comments.sql's two functions allow (add a capped message, read one share's messages).
 * Never put the service role key or the database password here or anywhere in this repo.
 */
export const SUPABASE_URL = 'https://hjdldzfayzsqqxchnmzm.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_jgIHETlRAAk9wuvhKR8GGw_rj-pSALi';

const call = (fn: string, body: unknown) => fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
  method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
});

/** Raised when the page took more messages than it may in an hour (server/comments.sql's caps). */
export class TooMany extends Error {}
/** Raised when the whole project took all it may for now (server/comments.sql's project-wide caps): not this page's doing. */
export class Busy extends Error {}

/** Send a comment on `item` (or an opening, `item` ''), sealed with `key` here: Supabase gets only ciphertext. */
export async function send(share: string, key: string, kind: Row['kind'], item: string, said: Partial<Said>): Promise<void> {
  const r = await call('bp_post', { p_share: share, p_item: item, p_kind: kind, p_sealed: await sealJson(said, key) });
  if (r.ok) return;
  const why = await r.text();
  throw why.includes('too many') ? new TooMany(why) : why.includes('busy') ? new Busy(why) : new Error(`Not sent (${r.status}).`);
}

/** The messages of one share after `after` (the reader's cursor), oldest first, at most 1,000. Throws offline. */
export async function read(share: string, after = 0): Promise<Row[]> {
  const r = await call('bp_read', { p_share: share, p_after: after });
  if (!r.ok) throw new Error(`Comments could not be read (${r.status}).`);
  return A(await r.json()).map((x) => x as Row);
}

/** A row opened with `key` and checked: a comment's name and text; an opening's name or '', its text ''. Null when the key does not open it. */
export async function open(row: Row, key: string): Promise<Said | null> {
  try {
    const raw = await unsealJson(row.sealed, key);
    return row.kind === 'comment' ? checkSaid(raw) : { name: checkSaid({ name: O(raw).name, text: '-' })?.name ?? '', text: '' };
  } catch { return null; } // anyone who knows a share id can post: what its key does not open is dropped
}
