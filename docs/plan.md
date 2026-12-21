# Buildplan · plan

Buildplan is the board for building software for a client, from the requirements document (PRD) to delivery. It is a sibling of [Funnelplan](https://github.com/alessio-create/funnelplan): same black drafting-table look, same top bar, Display menu, Share button, right panel with a chat to Claude, MCP server, and it runs on your computer. Where Funnelplan draws a funnel, Buildplan shows boards.

Decided by Alessio on 16/12/2026: black like Funnelplan, the name Buildplan, a public repository. Licence AGPL-3.0, like Funnelplan.

## What it does

- **Workspaces**: one per client, plus your own. Each keeps its hourly rate and its payment split.
- **Boards** inside a workspace, one per deliverable or product, each with four **views** of the same cards: Kanban, Gantt, Dashboard and Plan (since phase 16, fixed, in the order dragged).
- **Kanban** that reads like a ticket board: columns with a count, cards with coloured priority and type labels, due date, comments count; drag to move.
- **Cards** with a title, a description, the idea behind them, labels, due date, hours, days, dependencies, who, comments, and **checklists** (several per card, items with done / not done, due date, person: the sub-tasks).
- **Dashboard view**, like an Airtable interface: tiles you choose and save per view (cards per column as a pie, hours per person as bars, hours and € totals, checklist progress).
- **Claude** in the right panel (local Claude Code, like Funnelplan) and through the MCP server: create and move cards, tick checklists, build a board from a plan.
- **Share as a proposal**: a read-only link with the project, phases, timeline, the price and the payments, and the board; plus a PDF to attach to an email.

Not in version 1, on purpose: client logins, several people editing live. Clients get read-only links.

## Data shape

```ts
type Id = string;

interface Workspace {
  id: Id;
  name: string;               // the client, or "Alexissolutions"
  color: string;
  rate: number;               // € per hour, e.g. 55
  payments: number[];         // shares of the total, e.g. [30, 40, 30]
  hoursADay?: number;         // hours of work in a day, more than 0 and at most 24 (none: 8): a card with hours and no days lasts ceil(hours / hoursADay)
  contact?: Contact;          // since phase 18: how this workspace's clients reach its owner; none: no Request a change on its shares
  boards: Board[];
}

// src/contact.ts. Saved through checkContact (PATCH /api/workspaces/<id> { contact }): each optional, all empty = none.
interface Contact {
  name?: string;              // at most 80 characters: "Prepared by" on the cover
  whatsapp?: string;          // "+393331234567": a + and 8 to 15 digits (E.164), spaces and dashes typed are dropped
  email?: string;             // an address with no space, quote, bracket, colon or slash; at most 254 characters
}

interface Board {
  id: Id;
  name: string;               // "Cliente · App prenotazioni"
  columns: Column[];          // order = position
  labels: Label[];
  cards: Card[];
  views: View[];              // exactly one each of Kanban, Gantt, Dashboard, Plan (FIXED_VIEWS), in the order dragged; fixViews on every read
  start?: string;             // YYYY-MM-DD: when the work starts, for the Gantt, the plan and the proposal (none: next Monday)
  holidays?: string[];
  description?: string;       // the project in a few lines for the client (the plan's); none: the plan writes one from the board
  archived?: Card[];          // since phase 17: archived cards, whole, off the board and every view and share; Restore puts one back
  key?: string;               // since phase 21: the cards' key, "AP" in AP-12: 2 to 4 capitals and digits, a letter first (KEY); from the name on the first read (keyFrom), then kept; op key sets it
  nextNum?: number;           // since phase 21: the number the next card takes; never goes back
}

interface Column { id: Id; name: string; color: string }
interface Label { id: Id; name: string; color: string; group: "priority" | "type" | "phase" | "other" }  // priority and phase: one per card; colour from LABEL_COLORS

interface Card {
  id: Id;
  columnId: Id;
  order: number;              // position inside the column
  title: string;
  description: string;        // markdown
  idea?: string;              // the reasoning behind the work: why it is done, what it should prove; plain text, up to 20,000 characters, "" clears it; the plan's «The idea behind the work»
  labelIds: Id[];
  due?: string;               // YYYY-MM-DD
  hours?: number;             // billable; undefined = not billed (the client's task, or the team's own when its who has billed hours elsewhere)
  days?: number;              // calendar working days; none: from its hours (daysOf)
  dependsOn: Id[];
  who?: string;
  checklists: Checklist[];
  comments: Comment[];
  createdAt: string;
  activity?: Activity[];      // each change in a sentence, written by the server; the last 200
  attachments?: Attachment[]; // files on it; their bytes in ~/.buildplan/files/<workspace id>/<attachment id>, never in the JSON
  cover?: Id;                 // an image attachment of the card, shown on top of it on the board
  archived?: string;          // since phase 17: when it was archived (ISO), only while it is in Board.archived
  num?: number;               // since phase 21: its number on its board, given once (addCard, itemToCard), kept when archived; cards from before get theirs on read (fixNumbers)
}

interface Checklist { id: Id; title: string; items: ChecklistItem[]; hideDone?: boolean }   // hideDone: ticked items folded away
interface ChecklistItem { id: Id; text: string; done: boolean; due?: string; who?: string }
interface Comment { id: Id; author: string; text: string; at: string; edited?: string; agent?: AgentId; client?: string; share?: string; toClient?: true }
// since phase 19: client = the Supabase message id of a comment the client wrote on the shared page, share = the online
// share it was written on (put there only by the server, never edited; shown as "<author> (client of the shared page)");
// toClient = a Reply to client (addComment { replyTo: <that comment's id> }), the only comments that go out, each only
// on its `share`
interface Activity { id: Id; at: string; by: string; text: string; agent?: AgentId }   // "moved from In coda to In corso", by whom, when
// agent: the agent that made it, set only by the MCP server from the client's clientInfo.name (src/agents.ts agentOf);
// none for a person. An older entry with none, signed "Claude", reads as Claude's (agentIn).
type AgentId = "claude" | "codex" | "chatgpt" | "gemini" | "cursor" | "copilot" | "windsurf" | "other";
// ~/.buildplan/agents.json: the MCP clients that connected, one per client name, written by server/mcp.ts on initialize
interface AgentSeen { client: string; agent: AgentId; firstSeen: string; lastSeen: string }
interface Attachment { id: Id; name: string; type: string; size: number; at: string; by: string }  // type: an image type only when the bytes are one

interface View {
  id: Id;
  name: string;               // fixed since phase 16: Kanban, Gantt, Dashboard, Plan
  type: "kanban" | "dashboard" | "gantt" | "document";   // any lowercase kind loads; since phase 16 one this version has not is dropped, as is a second of a kind
  filter: { labelIds?: Id[]; who?: string[]; columnIds?: Id[] };   // since phase 16 never set nor read by the app: a Dashboard's from before is taken once into its old online shares
  widgets?: Widget[];         // dashboard only
  lang?: "en" | "it";         // document only; none = English
  prices?: true;              // document only: the plan's price and payments section is on; none = off
}

// Phase 17 ops (src/model.ts Op): archiveCard { cardId } and restoreCard { cardId } (POST cards/<id>/archive | restore),
// batch { ops } (POST batch: card, archiveCard and restoreCard only, 1 to 500, all or nothing, each logged on its card).
// deleteCard takes a card on the board or an archived one. A card waiting for an archived card keeps the id in dependsOn;
// the schedule ignores it while that card is archived (proposal.ts boardSchedule finds no card), Restore brings it back,
// a delete for good removes it everywhere.

interface Widget {
  id: Id;
  kind: "pie" | "bar" | "total" | "progress";
  by: "column" | "label-priority" | "label-type" | "who" | "due-week";
  measure: "cards" | "hours" | "euro";
  title?: string;             // the tile's own name; none = its auto title ("Cards per column")
}
```

Online shares (phase 13): a share that follows the board, encrypted on this computer and served by GitHub Pages from the public repo `alessio-create/buildplan-shares`.

```ts
// ~/.buildplan/shares.json: the local registry. It holds the keys: never online, never in a workspace file.
interface OnlineShare {
  id: string;                 // 32 random hex characters: the file s/<id>.json
  key: string;                // AES-GCM 256 key, base64url: only here and in the link's fragment (#s=<id>&k=<key>)
  ws: Id; board: Id;
  kind: ShareKind;            // plan | gantt | board | dashboard, or bundle (several, options.kinds); proposal only from before phase 15
  options: { lang: "en" | "it"; withBoard: boolean; dashboard?: Id; prices?: boolean; kinds?: ("plan" | "board" | "gantt" | "dashboard")[] };   // what the Share dialog had chosen
  created: string;            // ISO time
  lastHash?: string;          // sha256 of the share as last published, its date left out
  lastPublished?: string;     // ISO time of the last push that went through
  lastError?: string;         // why the last try failed (offline, the board is gone); retried every minute
  stop?: true;                // Stop sharing asked: the file is left out of the next push, then the entry stays as `stopped`, its key emptied
  stopped?: string; note?: string;   // stopped, when: by Stop sharing, or by itself (its board or workspace deleted; `note` says why); never online again, and no Reply to client on its comments
}

// s/<id>.json in the shares repo, all anyone can see:
interface SealedFile { v: 1; iv: string; data: string }   // base64url; data = AES-GCM(JSON of Online)

// Since phase 18 every share (each kind and the bundle, src/share.ts Head) may carry the workspace's contact, checked
// again by shareContact whatever kind's sanitizer reads it: { name?: string (≤ 80, no control characters); whatsapp?:
// string (digits only, 8 to 15, what wa.me takes); email?: string }. None: the page has no Request a change.

// Since phase 19 an online share's items that are cards carry `ref` (22 base64url: sha256(key + ":" + card id), cut), and
// the share (a bundle: the bundle) `replies?: { ref, text, at, by }[]`, the comments made with Reply to client.
// The registry entry keeps `talk?: { after: number; seen?: string[]; opened?: string }`: the comments' cursor, the ids of the
// last messages read (at most 50: one deleted on the card stays deleted) and the client's last opening. Nothing else is
// kept for comments: no registration, no secret, no list (22/12: the simpler design, after four reviews of the first).

// Client comments, Supabase project hjdldzfayzsqqxchnmzm, schema buildplan (server/comments.sql), all anyone sees:
interface Message { n: number; id: string /* uuid */; share_id: string; item_ref: string /* '' for an opening */; kind: "comment" | "opened"; sealed: { iv: string; data: string }; at: string }
// sealed opens (link's key, bound to "share_id|item_ref|kind") to { name, text } for a comment, { name? } for an opening.
// Two functions, bp_post and bp_read, by share id alone: the seal is what protects a message. Capped per share and in all.

// What is inside, once the link's key opens it:
interface Online {
  share: Share;                                // src/share.ts, checked by its kind's sanitizer when read
  history: { at: string; changes: string[] }[];   // newest first, at most 50; the first share has no changes
}
```

Storage: one JSON file per workspace in `~/.buildplan/workspaces/<id>.json`, written by the local server like Funnelplan's map library. Claude edits the same files through the MCP server. Every write is whole-file and atomic.

Default columns of a new software board (the ticket flow Alessio chose on 16/12): Ricevuto, In coda, In corso, Serve feedback, Staging, Da rilasciare, In produzione, In attesa. Default labels: priority Bassa / Media / Alta, type Feature / Modifica / Incidente / Ricerca.

## Phases

Each phase is one pull request into `main`, with typecheck, tests and a look in a real browser. Alessio merges. Phases 1 to 9 are 0.1.0 (17/12/2026, [CHANGELOG.md](../CHANGELOG.md)); phases 10 to 22 are 0.2.0 (21/12/2026); phase 10 is for daily use, after it; phase 11 adds the plan (Gantt and Document views) and labels you manage; phase 12 shares any view; phase 13 puts a share online, following the board; phase 15 structures the plan and sends several views in one share; phase 16 fixes the four views and gives them one filter bar; phase 17 makes the Kanban faster (quick edit, archive, several cards at once) and moves the Agents panel into the menu; phase 20 puts the hours a month on the Gantt (since phase 22 always, with colour saying what is done); phase 21 numbers the cards, shows what a card holds and rebuilds its activity on Kan's model; phase 18 lets a client ask for a change in one tap and gives the shared page a cover; phase 19 brings the client's comments back onto the cards, encrypted.

| # | Phase | Done when | Status |
|---|---|---|---|
| 1 | **Shell** from Funnelplan under the new name: top bar, menu, Display, Share, right panel, start screen, local server, MCP stub; funnel-only code removed | the app opens with an empty board, typecheck and tests green | done, #1 |
| 2 | **Model and storage**: workspaces and boards in the menu (create, rename, delete, switch) | survives a restart; store tests | done, #2 |
| 3 | **Kanban**: columns, cards, drag and drop, labels, add card / column, column count | drag and reorder checked in a browser | done, #3 |
| 4 | **Card detail**: description, checklists with progress, sub-tasks, due, hours, who, comments | a full card made and reopened in a browser | done, #4 and #5 |
| 5 | **Dashboard view**: choose tiles, saved per view | tile numbers equal a board with known answers (test) | done, #6 |
| 6 | **Agents work inside Buildplan**: MCP write tools (create, move and change cards, comment, checklists, a board from a plan in one call; nothing deleted), each change in the card's activity as Claude's; the open app shows them live; the chat panel works on the board on screen | an agent's card, comment and ticked item show in the open app within 2 s; the chat adds a card and comments | done, #7 |
| 7 | **Card features like Trello**, the main ones only: checklist upgrades first, then media and attachments with a card cover | a full card with checklists and an image cover made and reopened in a browser | done, #8 and #9 |
| 8 | **Share as a proposal**: read-only link + PDF with project, phases, timeline, price, payments, board | opens on a phone, PDF prints clean, design review passes | done, #10 |
| 9 | **Quality pass**: impeccable critique, simplicity review, docs, release 0.1.0 | same bar as Funnelplan 0.4.0 | done, #11; 0.1.0 released |
| 10 | **Daily use**: find and filter on the Kanban (words, labels, people, due; kept in the tab, not the file), Undo after deleting a card or a checklist (hidden until the toast goes, then sent: files kept until then), hours per person never a blank tile (Unassigned), donut shares adding to 100, checklist "on N cards" right | a filter, an Undo after a reload and with Claude writing meanwhile, the tiles, all in a browser at 1366x650 and 390; `src/undo.test.ts` fails on main | done, #12 |
| 11 | **The plan and the labels**: labels you manage (add, rename, recolour from 12 colours, move between Priority / Type / Phase / Other, delete with Undo; MCP `create_label`), a Gantt view (by phase, from the board's `start`, drag a bar's end for its days), a Document view (the board as a plan for the client, English or Italian, edited in place, shared as the proposal is: PDF, page, `#plan=` link), Duplicate board (cards optional), "Make it a card" with no English line | the ops and the old-file load in `npm run check` (labels, copy, plan tests); 70 browser checks at 1366x650 and 390 plus phase 10's 47; design review | done, #13 |
| 12 | **Share any view** (part A): one Share in the top bar for every view, opening on the view's own share; the dialog picks Plan, Proposal, Gantt, Board or Dashboard (one `Share` with a `kind` in `src/share.ts`, built once, one encoder and decoder, a sanitizer per kind, `#share=` links, `#proposal=` and `#plan=` still open); "Who can open it" says anyone with the link; the same bar in every view; view tabs with ×, Manage views and + View; one label chip. Part B, choosing who opens a share, waits on where shared pages live | nothing internal in any kind and the old links in `npm run check` (`src/share.test.ts`); 87 browser checks at 1366x650 and 390 plus phases 10 and 11; design review | done, #14 |
| 13 | **Online shares**: Share online in the dialog, for any kind; the share sealed on this computer (AES-GCM 256, the key only in the link's fragment) and pushed to the public repo `buildplan-shares`, served free by GitHub Pages; it follows the board while Buildplan runs (every minute and after any save, the app's or Claude's), each new version with "What changed" by date; Copy link, Update now, Stop sharing (the file deleted; the repo keeps no history: one commit, pushed with a lease on the tip it started from, changing only this registry's files; a board missing for 24 hours stops its shares); the viewer opens `#s=`, `#share=`, `#proposal=`, `#plan=` links | round trip, a wrong key, no board word in the file or the repo, what changed per kind, the publisher against a local repo, in `npm run check`; on the real Pages site: share, change, see What changed, stop, grep the repo | in review |
| 14 | **Agents with their marks**: the MCP server knows which agent calls (clientInfo.name: Claude Code, Codex, Gemini CLI, Cursor, VS Code / Copilot, Windsurf, ChatGPT, else "Other agent") and records it on each activity line and comment (`agent`), `by` defaulting to its name; the agent's mark beside its name in a card's activity and comments, a quiet stack on Kanban cards; Display > Agents: each agent with "Connected · last seen" (`~/.buildplan/agents.json`) or "Not connected" and its connect line with this computer's path; ChatGPT said plainly (it needs a server on the web, not built) | mapping, an MCP write with its agent, the legacy "Claude", agents.json, old files and no agent in any share in `npm run check` (`src/agents.test.ts`); browser checks at 1366x650 and 390, seeded through the real MCP server, plus phases 10, 11 and 12; design review | in review |
| 15 | **A structured plan, several views in one share, tabs you order and rename**: the plan's sections from the board (a description, the board's own or written from it; key figures; a timeline by phase; milestones; the phases with their activities; what the client does; open questions; price and payments only with the Document's Prices on, the proposal's rate, 30 / 40 / 30 split and warranty; next steps), English or Italian, A4 black on white; the proposal out of Share (its links and online shares still open); "What to send" as checkboxes, several views as one `bundle` share (each view checked by its kind's sanitizer) with a tab per view in the preview, the downloaded page (CSS only), the PDF (each view on its own pages), the snapshot link and online (What changed by view, the tab in the address `&v=`); view tabs dragged or moved with Alt + arrows, renamed with a double click | no internal data in any bundle, prices only with Prices on, the old links, the plan's sections, tab order kept, a bundle sealed, diffed and published (`npm run check`); a p15 browser suite at 1366 and 390 plus phases 10 to 13 (13 against a local repo); design review. After the merge: `npm run shares:enrol`, then `npm run shares:viewer` | in review |
| 16 | **Four fixed views, one filter bar**: every board has exactly a Kanban, a Gantt, a Dashboard and a Plan (Kanban, Gantt, Dashboard, Plan on a new board, MCP `create_board` and a duplicate), named by their kind, ordered by dragging a tab or Alt + arrows; + View, Manage views, the tab's × and renaming removed, the old add / rename / delete requests refused with why; a board from before gets the missing ones on read (`fixViews`: kept views keep id, settings and order; a missing one after its default neighbour; a second of a kind dropped); one filter bar (`src/Filters.tsx`: words, Labels by group, People with Unassigned, Due, Columns, Clear) in the Kanban, the Gantt (bars hidden, "N of M") and the Dashboard, the board's, kept in the tab, never in the file or a share; the Plan without one; a view's saved filter no longer read (refused when sent), taken once into the old online Dashboard shares; a second Dashboard's tiles join the first's | his four board shapes, duplicates, reads, new boards (app, duplicate, MCP), old ops refused, the shared filter, a second Dashboard's tiles merged, old shares adopting their filter and Plan, shares unaffected (`src/views.test.ts`, `npm run check`); a p16 browser suite at 1366 and 390 plus phases 10 to 15; design review | in review |
| 21 | **Card numbers, what's inside, Kan's activity** (Alessio, 18/12, from four Kan screenshots): a number per card on its board (`Board.key` from the name, editable in the board's "…" > Card numbers, `Board.nextNum`, `Card.num`; never given twice; cards from before by when they were made, `fixNumbers` on read; a duplicate from 1; never in a share; MCP `find_card` by «AP-12», every card line numbered; Find cards by number); a description icon beside comments, files and checklist on the card, each with a tooltip and a label; the card's activity as one timeline of rounds and icons joined by a line, comments as boxes in it, Oldest / Newest first and Comments only, a rounded comment box with a round send | numbering (new, from before, stable reads, archived, duplicate, the key and its check), MCP by number, no number in shares, old files (`src/numbers.test.ts`, `npm run check`); browser checks at 1366, 390 and 320 plus the p10 and p17 suites; design review | in review |
| 17 | **A faster Kanban, Agents in the menu** (Alessio, 18/12: his top three from the Kanban list): quick edit on the card (labels, due date, who; buttons on hover or focus, L / D / W, the card menu on a phone; the card op, in the activity); Archive instead of Delete (`Board.archived`, the Archived list in the board menu with find, Restore, Delete for good with Undo; off every view and share; waits on an archived card kept and ignored); several cards selected (Shift / Ctrl + click, Space, long press) and moved, labelled, given, dated or archived as one `batch` with one Undo; MCP `archive_card` / `restore_card`; the Agents panel under New workspace, out of Display | archive, restore, delete for good, the waits, views and shares without archived cards, old files, a batch with its Undo, quick-edit ops, the MCP pair (`src/archive.test.ts`, `npm run check`); a p17 browser suite at 1366 and 390 plus phases 10 to 16 (13 against a local repo); design review | in review |
| 18 | **Request a change, a cover for the shared page** (Alessio, 18/12: «both, with the request-a-change button opening WhatsApp or Email based on the user who owns the workspace»): Contact for clients per workspace (name, WhatsApp in international format, email; validated in the app and on the server; old files none); the contact in every share kind and the bundle (digits only, a valid email, capped; old links none); a cover above the page and its tabs (project, client, Prepared by, the date or Updated, Request a change), black on white on paper; Ask for a change on a plan's activity, phase and milestone, a board's card, a Gantt's bar and phase, opening wa.me or mailto with a short message in the share's language, "WhatsApp · Email" when both, no button with neither, hidden on paper; online shares republish on a contact change. Client comments coming back into Buildplan: phase 19 | contact validation, old files, sanitizers on forged links, the message per item kind in English and Italian with its encoding, no contact no button, an online share republished on a contact change (`src/contact.test.ts`, `src/shares.test.ts`, `npm run check`); a p18 browser suite at 1366 and 390 plus phases 10 to 17 (13 against a local repo); design review. After the merge: `npm run shares:viewer` | in review |
| 19 | **Client comments back to the card** (Alessio, 18/12: «both»; 19/12: «Do A», a schema of its own in the free Supabase project academy-demo): Comment on an online share's items that are cards, a thread and a box, the name kept in the browser; sealed in the browser with the link's key, kept in Supabase schema `buildplan` (two functions only, by share id; a message is protected by its seal; capped per share and in all; ciphertext and opaque refs only); on the card within a minute as «Name · client», never twice, never editable; Reply to client the only comment that goes out, inside the sealed file of the share the client wrote on; "Opened by the client" in the Share dialog | seal and open, refs, import once, only explicit replies, client comments not editable, old files (`src/talk.test.ts`, `src/shares.test.ts`, `npm run check`); a p19 run against the real schema with test data and a local shares repo at 1366 and 390, anon's limits checked directly, plus the p13 and p18 suites; design review. After the merge: `npm run shares:viewer` | done, #33 |
| 20 | **Hours a month on the Gantt** (Alessio, 18/12): a switch, Hours a month, at the top left of the chart; each bar split by calendar month with its hours there (the card's Hours spread evenly over its working days, holidays skipped: `hoursByMonth`), one blue in five steps by how many; a card begun by today with no Hours shows ≈ its days × hours a day (never written to the card), one not begun "no hours"; a row of totals per month over the bars on screen (`monthTotals`); on a phone the hours in words; kept in the browser, never in the file or a share | two months, holidays, ≈ for begun work, none for future work, the totals, an old file (`src/hours.test.ts`, `npm run check`); a p20 browser suite at 1366 and 390 plus phases 11 and 16; design review | in review |
| 22 | **Hours always, a filled bar means done** (Alessio, 21/12): the Hours a month switch and its browser key removed, the hours on every bar and the totals row always; the blue scale removed, hours as text (≈ kept); colour says done by the plan's one rule (`progressOf` on `DONE` / `NOW` in `src/plan.ts`): done filled in the phase's colour, to do a solid outline of it, in progress filled up to today (the column In corso, or today within its dates and not done; half when In corso with other dates); the client's cards dashed, a grey fill when done; a legend; on a phone the state in words; a Gantt share's bars carry `done` (old links none, drawn as before), never hours or in progress | done, in progress, to do and the English names, the share flag and an old link, hours for every state (`src/progress.test.ts`, `npm run check`); the p20 browser suite at 1366 and 390 without the switch and scale checks, with states, fill, contrast, legend; phases 11 and 16; design review | done, #35 |

Direction from Alessio on 16/12/2026: simple like kan.bn, only the kanban and task management; agents work on the boards and leave comments as they do today through the script.

Phases 1 to 3 already replace Kan for Alessio's boards; then a script moves the Kan boards (Funnelplan, vidrev, Vendite, Prodotti e software) into Buildplan.
