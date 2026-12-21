// Client comments, this computer's side (docs/plan.md, phase 19; src/talk.ts). The publisher (server/shares.ts) gives each
// item of an online share that is a card an opaque ref (itemRef) and puts the replies to the client on its cards into
// the sealed file (withTalk). Every minute it reads its shares' new messages from Supabase (pull: through the public
// key and bp_read, like the viewer, no secret), opens each with the share's key, and puts a comment on the card whose ref
// it names, as the client's, once: the message's id stays on the comment and the registry keeps a cursor. An opening
// only moves the share's "Opened by the client". Offline, nothing moves: the same messages are read the next minute.
import { createHash } from 'node:crypto';
import { editBoard } from './store.ts';
import { allCards, newId, type Board } from '../src/model.ts';
import { open, read } from '../src/supabase.ts';
import type { Share, ViewShare } from '../src/share.ts';
import type { Reply, Row } from '../src/talk.ts';

/**
 * An item's ref on the share whose key is `key`: sha256 of the key and the card's id, 22 base64url characters. Without
 * the key nobody can tell which card it is, nor that two shares show the same card.
 */
export const itemRef = (key: string, cardId: string) => createHash('sha256').update(`${key}:${cardId}`).digest('base64url').slice(0, 22);

/**
 * The share as it goes online with what comments need: each item that is a card (a plan's activity, a Gantt's bar, a
 * board's card) with its ref, and the replies to the client (comments made with Reply to client) of the cards it shows,
 * oldest first. Run on the share as built, while its items still carry their card ids (linkData drops them next).
 */
export function withTalk(s: Share, key: string, board: Board): Share {
  const shown = new Set<string>();
  const ref = <T extends { id?: string }>(x: T): T => { if (!x.id) return x; shown.add(x.id); return { ...x, ref: itemRef(key, x.id) }; };
  const one = (v: ViewShare): ViewShare => {
    switch (v.kind) {
      case 'plan': return { ...v, phases: v.phases.map((f) => ({ ...f, activities: f.activities.map(ref) })), yours: v.yours.map(ref) };
      case 'gantt': return { ...v, phases: v.phases.map((f) => ({ ...f, bars: f.bars.map(ref) })) };
      case 'board': return { ...v, columns: v.columns.map((c) => ({ ...c, cards: c.cards.map(ref) })) };
      default: return v;
    }
  };
  const out: Share = s.kind === 'bundle' ? { ...s, views: s.views.map(one) } : one(s);
  const replies: Reply[] = board.cards.filter((c) => shown.has(c.id))
    .flatMap((c) => c.comments.filter((m) => m.toClient).map((m) => ({ ref: itemRef(key, c.id), text: m.text, at: m.at, by: m.author })))
    .sort((a, b) => a.at.localeCompare(b.at));
  return replies.length ? { ...out, replies } : out;
}

/** What the registry keeps of a share's messages: the last one read (bp_read's cursor) and when the client last opened it. */
export interface Talk { after: number; opened?: string; openedBy?: string }
/** What pull needs of a registry entry (server/shares.ts Entry). */
interface Shared { id: string; key: string; ws: string; board: string; talk?: Talk }

/** A client's comment as it goes on the card: by its name, marked as the client's, at the time Supabase took it. */
const comment = (row: Row, said: { name: string; text: string }) => ({ id: newId(), author: said.name, text: said.text, at: new Date(row.at).toISOString(), client: row.id });

/**
 * One round over `list`: each share's messages after its cursor, opened with its key; its comments onto their cards
 * (one save per board), never one whose id a card already holds. What each share's registry entry keeps next, by id;
 * a share left out (offline, nothing new, its board unreadable) keeps what it has and is read from there next time.
 * A message its key does not open (anyone who knows a share's id can post) is passed over; one on a card that is gone, too.
 * ponytail: a cursor by arrival number: a message whose insert commits after a later one's read is missed; the id check stops doubles, not that.
 */
export async function pull(list: Shared[], from: typeof read = read): Promise<Record<string, Talk>> {
  const next: Record<string, Talk> = {};
  for (const e of list) {
    let rows: Row[];
    try { rows = await from(e.id, e.talk?.after ?? 0); } catch { continue; } // offline: the next minute
    if (!rows.length) continue;
    let opened = e.talk?.opened, openedBy = e.talk?.openedBy;
    const got: { row: Row; said: { name: string; text: string } }[] = [];
    for (const row of rows) {
      const said = await open(row, e.key);
      if (!said) continue;
      if (row.kind === 'opened') { const at = new Date(row.at).toISOString(); if (!opened || at > opened) { opened = at; openedBy = said.name || undefined; } }
      else got.push({ row, said });
    }
    if (got.length) {
      try {
        editBoard(e.ws, e.board, (b) => {
          for (const { row, said } of got) {
            const card = allCards(b).find((c) => itemRef(e.key, c.id) === row.item);
            if (card && !card.comments.some((m) => m.client === row.id)) card.comments.push(comment(row, said));
          }
        });
      } catch (err) { console.warn(`[buildplan comments] share ${e.id}: not saved, tried again next minute: ${(err as Error).message}`); continue; }
    }
    next[e.id] = { after: rows.at(-1)!.n, ...(opened && { opened }), ...(openedBy && { openedBy }) };
  }
  return next;
}
