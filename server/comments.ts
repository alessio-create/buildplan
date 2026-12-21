// Client comments, this computer's side (docs/plan.md, phase 19; src/talk.ts). The publisher (server/shares.ts) gives each
// item of an online share that is a card an opaque ref (itemRef) and puts the replies to the client on its cards into
// the sealed file (withTalk): only those that answer a comment the client wrote on THIS share. Every minute it reads its
// shares' new messages from Supabase (pull: through the public key and bp_read, by the share's id, like the
// viewer), opens each with the share's key, and puts a comment on the card whose ref it names, as the client's, once:
// the message's id and its share stay on the comment, and the registry keeps a cursor and the ids of the last messages
// read, so one the owner deleted from the card is not taken again. An opening only moves the share's "Opened by the
// client". Offline, nothing moves: the same messages are read the next minute. A read with nothing new saves nothing.
import { createHash } from 'node:crypto';
import { editBoard } from './store.ts';
import { allCards, newId, type Board } from '../src/model.ts';
import { signsAsAgent } from '../src/agents.ts';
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
 * board's card) with its ref, and the replies to the client of the cards it shows, oldest first: only the replies to a
 * comment the client wrote on this share (`id`), so a reply never shows on another share of the same card.
 * Run on the share as built, while its items still carry their card ids (linkData drops them next).
 */
export function withTalk(s: Share, id: string, key: string, board: Board): Share {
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
    .flatMap((c) => c.comments.filter((m) => m.toClient && m.share === id).map((m) => ({ ref: itemRef(key, c.id), text: m.text, at: m.at, by: m.author })))
    .sort((a, b) => a.at.localeCompare(b.at));
  return replies.length ? { ...out, replies } : out;
}

/**
 * What the registry keeps of a share's messages: the last one read (bp_read's cursor), the ids of the ones the next read
 * gives again (those within OVERLAP of the cursor: at most OVERLAP of them), and when the client last opened it.
 */
export interface Talk { after: number; seen?: string[]; opened?: string; openedBy?: string }
/** What pull needs of a registry entry (server/shares.ts Entry). */
interface Shared { id: string; key: string; ws: string; board: string; talk?: Talk }

/**
 * The name a client typed, as the card keeps it: as typed, but "Client: <name>" when it is one an agent signs with (Claude,
 * Codex…, src/agents.ts) or one somebody already signs with on this board (a comment, a change, a card's Who), any case;
 * and never with the "·" that marks an agent's name (" · agent", agents.ts agentIn).
 * Every display adds the client's mark besides (src/talk.ts authorOf): no name typed on the page passes for anyone here.
 */
function clientName(b: Board, typed: string): string {
  const name = typed.replace(/\s*·\s*/g, ' - ');
  const same = (x?: string) => x !== undefined && x.trim().toLowerCase() === name.toLowerCase();
  const taken = signsAsAgent(name) || allCards(b).some((c) => same(c.who) || c.comments.some((m) => !m.client && same(m.author)) || (c.activity ?? []).some((a) => same(a.by)));
  return taken ? `Client: ${name}` : name;
}

/** How far before its cursor each read starts again: a message is never missed for having been numbered before one already read. */
const OVERLAP = 50;

/**
 * One round over `list`: each share's messages from a little before its cursor; the ones not read before (`seen`) opened
 * with its key, and its comments put onto their cards (one save per board, and only when a message is new), never one
 * whose id a card already holds. What each share's registry entry keeps next, by id, when a message was new; a share
 * left out (offline, nothing new, its board unreadable) keeps what it has and is read from there next
 * time. A message its key does not open, or sealed for another item, share or kind (a row copied onto another ref), is
 * passed over; one on a card that is gone, too.
 * The cursor is the row's arrival number. bp_post numbers a share's rows one at a time, in the order they commit
 * (server/comments.sql); the read still starts OVERLAP numbers back, and `seen` keeps what is read again from being
 * taken again: a comment deleted from its card stays deleted.
 */
export async function pull(list: Shared[], from: typeof read = read): Promise<Record<string, Talk>> {
  const next: Record<string, Talk> = {};
  for (const e of list) {
    // A message is known by its seal (the IV, random at each sealing), not by its row: the same sealed comment stored
    // again by someone without the link is the same message, on the card and among the ones the owner deleted.
    const was = e.talk?.after ?? 0, seen = new Set(e.talk?.seen);
    let rows: Row[];
    try { rows = await from(e.id, e.key, Math.max(0, was - OVERLAP)); } catch { continue; } // offline: the next minute
    const fresh = rows.filter((r) => !seen.has(r.sealed.iv));
    if (!fresh.length) continue; // nothing new: no board saved, the entry as it is
    let opened = e.talk?.opened, openedBy = e.talk?.openedBy;
    const got: { row: Row; said: { name: string; text: string } }[] = [];
    for (const row of fresh) {
      const said = await open(row, e.key, e.id);
      if (!said) continue;
      if (row.kind === 'opened') { const at = new Date(row.at).toISOString(); if (!opened || at > opened) { opened = at; openedBy = said.name || undefined; } }
      else got.push({ row, said });
    }
    if (got.length) {
      try {
        editBoard(e.ws, e.board, (b) => {
          for (const { row, said } of got) {
            const card = allCards(b).find((c) => itemRef(e.key, c.id) === row.item);
            if (!card) console.warn(`[buildplan comments] share ${e.id}: a client's comment names a card that is not on the board any more: dropped.`);
            else if (!card.comments.some((m) => m.client === row.sealed.iv)) {
              card.comments.push({ id: newId(), author: clientName(b, said.name), text: said.text, at: new Date(row.at).toISOString(), client: row.sealed.iv, share: e.id });
            }
          }
        });
      } catch (err) { console.warn(`[buildplan comments] share ${e.id}: not saved, tried again next minute: ${(err as Error).message}`); continue; }
    }
    const after = Math.max(was, rows.at(-1)!.n);
    next[e.id] = { after, seen: rows.filter((r) => r.n > after - OVERLAP).map((r) => r.sealed.iv), ...(opened && { opened }), ...(openedBy && { openedBy }) };
  }
  return next;
}
