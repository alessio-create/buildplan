# Changelog

## Unreleased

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
