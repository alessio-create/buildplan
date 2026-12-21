// The Supabase project that carries client comments (docs/plan.md, phase 19; src/talk.ts, server/comments.sql), and the
// calls the viewer and the publisher make to it. Nothing else of this repo talks to Supabase.
import { O } from './proposal.ts';
import { sealJson, unsealJson } from './online.ts';
import { boundTo, checkSaid, type Row, type Said } from './talk.ts';

/**
 * The Supabase project and its publishable ("anon") key. PUBLIC BY DESIGN: they are in the page every client loads, and
 * all they allow is what server/comments.sql's functions allow: add a capped, sealed message under a share id and
 * read the sealed messages of one: what they say is open only to whoever has the link. Never put the service role key or the database password here or
 * anywhere in this repo.
 */
export const SUPABASE_URL = 'https://hjdldzfayzsqqxchnmzm.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_jgIHETlRAAk9wuvhKR8GGw_rj-pSALi';

const call = (fn: string, body: unknown) => fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
  method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(20_000),
});

/** Raised when no more messages are taken for now (server/comments.sql's caps). */
export class TooMany extends Error {}

/** Send a comment on `item` (or an opening, `item` ''), sealed here with `key` to this share, item and kind: Supabase gets only ciphertext. */
export async function send(share: string, key: string, kind: Row['kind'], item: string, said: Partial<Said>): Promise<void> {
  const r = await call('bp_post', { p_share: share, p_item: item, p_kind: kind, p_sealed: await sealJson(said, key, boundTo(share, item, kind)) });
  if (r.ok) return;
  const why = await r.text();
  throw why.includes('too many') ? new TooMany(why) : new Error(`Not sent (${r.status}).`);
}

/** What bp_read gives at most in one answer (server/comments.sql). */
const PAGE = 1000;
/**
 * The messages of one share after `after` (the reader's cursor), oldest first, all of them: page after page until a
 * short one. `kind`: only comments, or only openings. Throws offline.
 */
export async function read(share: string, key: string, after = 0, kind?: Row['kind']): Promise<Row[]> {
  const out: Row[] = [];
  for (;;) {
    const r = await call('bp_read', { p_share: share, p_after: after, p_kind: kind ?? null, p_limit: PAGE });
    if (!r.ok) throw new Error(`Comments could not be read (${r.status}).`);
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
