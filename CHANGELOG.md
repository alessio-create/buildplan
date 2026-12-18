# Changelog

## Unreleased

Phase 15 of [docs/plan.md](docs/plan.md), a structured plan, several views in one share, tabs you order and rename:

- **The plan, rebuilt as a client document**, every section worked out from the board, in this order (a section with nothing in it left out): the project with a **description** (the board's own, edited where it stands in the plan; until written, one from the board, the client and the phases), **key figures** (start, delivery, phases, activities), a **timeline** by phase, the **milestones** (each phase's end, the cards titled or labelled Milestone or Traguardo, the delivery), the phases with their activities, what the client does, the open questions, **price and payments** (only with **Prices** on, in the Document's bar or in Share: hours and euro by phase at the workspace's rate, the total, the 30 / 40 / 30 payments, VAT and warranty; off by default), and the **next steps** (in progress now, then what starts first). English or Italian; A4 black on white, no heading left alone at a page's foot. `plan` in `src/plan.ts`, tested in `src/plan.test.ts`. New in the file: a board's `description` (op `about`) and a Document's `prices`.
- **The proposal left Share.** Its job is the plan with Prices on, in English or Italian. Proposal links (`#proposal=`, a `#share=` proposal) and proposal online shares made before still open and still follow the board; a new online proposal is refused. The card covers, which only the proposal drew, left the dialog.
- **Several views in one share**: "What to send" is checkboxes (Plan, Board, Gantt, Dashboard; one at least; the view on screen ticked first). Two or more go as one `bundle` share (`{ kind: 'bundle', views: [...] }`, each view built and checked by its own kind, never a proposal or a bundle inside), with a tab per view: in the preview, the downloaded page (CSS only, no script; the first open), the PDF (each view on its own pages), the snapshot link and online. The viewer keeps the client's tab in the address (`&v=board`). Online, a bundle is one share; "What changed" says each view's lines after its name («Plan · Delivery moved…»), the registry keeps the chosen kinds. One view still goes as before, so its links are the same.
- **View tabs**: drag a tab to another place (a line marks where it lands) or Alt + left / right on a focused tab; double-click to rename it where it stands. Manage views keeps rename and move. Saved with the `view` op's `index`.
- On a phone the Document's bar keeps one row of controls: EN / IT and a € switch.
- Tests: `src/share.test.ts` (no internal data in any bundle, built or through a link, prices only with Prices on; a forged bundle; old single links; titles), `src/plan.test.ts` (the sections on a seeded board, Prices on and off, a forged plan), `src/online.test.ts` (a bundle sealed and opened, What changed by view, a day later the same version), `src/shares.test.ts` (a bundle published, its new version, bad kinds and a new proposal refused), `src/store.test.ts` (tabs moved and renamed read back by a new process).
- **After the merge**: `npm run shares:viewer`, so the live shares site opens bundles.

Phase 14 of [docs/plan.md](docs/plan.md), agents with their marks:

- **Which agent wrote it.** The MCP server reads the client's name as it connects (`clientInfo.name`) and knows the agent behind it (`src/agents.ts`: Claude Code and Claude.ai are Claude, Codex CLI Codex, Gemini CLI Gemini, Cursor, VS Code and Copilot CLI Copilot, Windsurf, ChatGPT; anything else "Other agent"). Every change and comment an agent makes records it (`agent` on the activity line and the comment) and is signed with its name (Claude, Codex…) when no `by` is given; a `by` still works, marked "· agent" when it is not the agent's own name. The in-app chat's changes are Claude's. Lines from before signed "Claude" read as Claude's; old files load unchanged; an agent a newer Buildplan wrote loads and shows as "Other agent". The app's own requests cannot set an agent, nor sign as one: a `by`, comment author or upload's `x-by` that is Claude, another agent's name or ends in "· agent" is refused. An agent's comment is not edited or deleted from the app; an agent removes only files an agent attached, told by the attachment's own `agent`, not its name. Test: `src/agents.test.ts`.
- **Its mark.** The agent's mark beside its name in a card's activity and comments (Claude in its own colour, the others in the text ink: OpenAI's and Gemini's colours are purple, the rest black); on a Kanban card, a small stack of the marks of the agents that worked on it, in the counts row, in Ink Muted, three at most then +N. Paths from Simple Icons (CC0), each mark its owner's trademark. Shared pages never show agents.
- **Display > Agents**: each agent with its mark, "Connected · last seen …" from `~/.buildplan/agents.json` (written by the MCP server as a client connects) or "Not connected", and how to connect it with this computer's real path to `server/mcp.ts` (and the data folder, when `BUILDPLAN_HOME` moves it), with Copy (Claude Code and Codex CLI: their `mcp add`; Gemini CLI, Cursor, VS Code with Copilot, Windsurf: their config file). ChatGPT says plainly it cannot reach a server on this computer, and points to Codex.
- `claude mcp add` in the docs now adds Buildplan for every project (`-s user`).

Phase 13 of [docs/plan.md](docs/plan.md), online shares:

- **Share online**, in the Share dialog's "Who can open it": a link that follows the board, for any kind (Plan, Proposal, Gantt, Board, Dashboard). Anyone with the link can open it; no accounts.
- **Encrypted on this computer**: AES-GCM 256 (Web Crypto), the key only in the link's fragment (`#s=<id>&k=<key>`), never sent to a server. The file goes to the public repo [buildplan-shares](https://github.com/alessio-create/buildplan-shares), served free by GitHub Pages: random file names, nothing readable. **No history**: each push is the whole repo in one commit with no parent ("update", the noreply author and committer), force-pushed, so a stopped share leaves no older version. `src/online.ts`, `server/shares.ts`.
- **It follows the board**: while Buildplan runs, every minute and a few seconds after any save (the app's or Claude's), a share whose content changed gets a new version and a dated line in **What changed** («Delivery moved from 29 Jan to 2 Feb», «Added Login with Google», a card's column, the price), in the share's language; the page says when it was updated. Offline: the error shows on the share and it is tried again.
- The dialog lists the board's online shares with Copy link, Update now and Stop sharing (asked first); stopping deletes the file and the link says so. A share whose board or workspace cannot be read stays online as it was and stops by itself after 24 hours of that. Each push starts from the remote's tree and changes only this registry's files, with a lease on the tip it started from: shares from another computer or `BUILDPLAN_HOME` stay, the viewer publish never removes a share, an empty repo gets its first push. "What changed" counts removed activities, never naming them.
- **The page that opens links** (`src/viewer.tsx`, `npm run shares:viewer`) is live at alessio-create.github.io/buildplan-shares, with a strict Content-Security-Policy; it opens `#share=`, `#proposal=` and `#plan=` links too, so **Copy link** now works for anyone (`SHARE_BASE` points there).
- Tests: `src/online.test.ts` (round trip, a wrong key, no board word in the file, what changed per kind), `src/shares.test.ts` (the publisher against a local repo: sealed, "update", a new version, offline then sent, stopped, one commit and no blob of a stopped file, the noreply identity under any global one, a lock that is not ours kept, a broken clone made again, a missing board kept 24 hours then stopped, two registries on one remote, a viewer publish with an empty registry, a push between our fetch and our push, a lock lost before the push, an empty remote, no credentials in an error, the registry never in a workspace file).

In-app dropdowns, and planning by hours:

- **Plan by hours alone**: a card with hours and no days is planned from its hours, at the workspace's new **hours of work a day** (Rate and payments in the workspace's "…"; 8 until set, more than 0 and at most 24, checked by the server; a file from before has 8). Days = hours over hours a day, rounded up to whole working days, holidays still skipped. Days you set always win, 0 too. One rule (`daysOf` in `src/model.ts`) read by the schedule (`boardSchedule`), so the Gantt, the Document, the proposal, every share and the Share dialog's notes agree. The card says it under Days ("≈ 2 working days from 14 h (7 h a day)"), the Gantt beside the bar ("2 days from 14 h"). Dragging a bar still writes days. **Dates move**: a card that had hours and no days used to be left off the timeline; it now takes its days, so the plan's and the proposal's dates after it move. Tests: `src/plan.test.ts`, `src/store.test.ts`.
- **The app's own dropdowns** (`src/Pick.tsx`, one component) in place of the browser's `<select>`: the card's Column (each column's dot), Waits for (a search field, the cards by column with their dots, long titles cut with the whole one on hover, the card itself and those it waits for left out), Copy from (searchable), Move to checklist, a label's group, the Kanban card menu's Move to, a Dashboard tile's By and Measure. A listbox: arrows, Home, End, Enter, a letter jumps, Escape and a click outside close; it floats over the card window and the menus (the top layer), placed by its button, and fits a phone. The Share dialog's Dashboard choice is still the browser's (next).

Phase 12 of [docs/plan.md](docs/plan.md), part A: one Share, any view, the same bar in every view:

- **One Share** for every view: the top bar's (the Document's own "Share with the client" is gone). It opens on the view on screen's share: Document the plan, Gantt the Gantt, Kanban the board, Dashboard its tiles; the proposal from any view.
- **The Share dialog picks what to send**: Plan, Proposal, Gantt, Board or Dashboard, with the page the client gets beside it and the same PDF, page and link for each. One `Share` with a `kind` (`src/share.ts`), built once; one encoder and decoder; a sanitizer per kind. New links are `#share=`; `#proposal=` and `#plan=` links still open. Hours and prices only in the proposal (a Dashboard's tiles of hours or euro stay out); never comments, activity, files or notes past a description's first paragraph. Test: `src/share.test.ts`.
- **Who can open it**, in the dialog: anyone with the link, said plainly; choosing people waits for the online sharing.
- **The same bar in every view**: one row under the top bar, same height and padding: the board's name and a count or the delivery at the left, the view's controls at the right (the Dashboard's filters move up into it). The hint sentences went behind an (i).
- **Views**: a × on a tab (hover or keyboard) deletes it, asked first; "…" is Manage views (rename, move, delete; the way on a phone); "+ View" is a box as tall as the tabs and adds a Kanban too; a new tab opens with its name in a field. The `view` change takes an `index`.
- **Labels**: one chip everywhere (a dot of its colour, the name in the text ink, AA on every tint), in the order phase, priority, type, other.
- A board printed from Share no longer leaves its first page empty.

Phase 11 of [docs/plan.md](docs/plan.md), the plan and the labels:

- **Labels you manage**: from a card's label picker or the board menu (Labels), make, rename, recolour (12 colours, no purple) and move a label between groups; delete it off every card with Undo for 8 seconds. A new **Phase** group (one per card, like Priority). Each change is said in the activity of the cards that have the label. MCP: `create_label`.
- **Gantt view**: the cards with days over the working days, by phase, from the board's start date (a new board-level value the proposal reads too); drag a bar's end to change its days; the cards without days counted; a list on a phone.
- **Document view**: the board as a plan for the client, in English or Italian, live, edited in place (title, first paragraph, hours, days, Add activity), shared as the proposal is (PDF, one-page `.html`, `#plan=` link). No prices, hours, comments, activity or files.
- **Duplicate board**: a new board from another, with or without its cards (checklists unticked; no comments, files or activity).
- "Make it a card" no longer writes an English line into the new card's description: its activity says where it came from.
- The proposal's phases put the cards without days after the others, as it always said (a sort put them first).
- A file with a view or a label group of a kind a newer Buildplan made still loads, and keeps it.

Phase 10 of [docs/plan.md](docs/plan.md), daily use:

- **Find cards on the Kanban**: a bar at the right of the board's name (F): words in a title or description, Labels, People (Unassigned too) and Due (late, this week, no date); the count and each column's count are of the matches; Clear. Kept for the view in this tab, never in the workspace file. Moves by drag or keys land where they look with cards hidden.
- **Undo after a delete**: a card or a checklist goes at once with "Deleted … Undo" for 8 seconds (or Ctrl + Z), no dialog; it comes back whole. Nothing is deleted on the disk until the time is up, the next change, another board, or the tab closing (sent with keepalive). Test: `src/undo.test.ts`.
- The toasts show inside the open card's window, where they can be clicked (a message used to sit under it).
- **Dashboard**: hours per person puts the hours of cards nobody has under Unassigned, with a note, and says how to get hours when no card has any; donut percentages add up to 100; "on N cards" under the checklist and hours totals counts only the cards that hold items or hours.

## 0.1.0 (17/12/2026, not tagged yet)

The first release: workspaces and boards, the Kanban, cards with checklists, attachments, comments and activity, the Dashboard, Share as a proposal (PDF, page, link), the chat with Claude and the MCP server. Release notes: [docs/release-0.1.0.md](docs/release-0.1.0.md).

- Phases 1 to 8 of [docs/plan.md](docs/plan.md): #1 to #10.
- Quality pass (#11):
  - rate and payments of a workspace set from the board menu;
  - phone layout of the top bar, the card window and the Dashboard;
  - the Share dialog names the cards without hours and says the link opens for others only once the public page is on;
  - the downloaded proposal page and the PDF embed Inter and JetBrains Mono;
  - the keys listed in Display, keyboard moves announced, readable contrast for hints and placeholders;
  - image object URLs revoked when no image shows them;
  - unused CSS and code removed;
  - README, PRODUCT.md and DESIGN.md brought up to date.
