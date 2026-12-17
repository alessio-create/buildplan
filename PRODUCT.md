# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Freelance builders and small studios who build software for clients: an app, a site, an automation. They plan a build from the client's requirements document, estimate it in hours, run it as tickets, and send the client a proposal with the price and the dates. Today they keep the board in a kanban tool, the estimate in a spreadsheet or a script, and the proposal in a document, and they want agents (Claude) to work on the same board they do.

## Product Purpose

Buildplan keeps a client build on one board, from the requirements to delivery: a workspace per client, a board per deliverable, cards with checklists, hours and dates. The same board gives the dashboard and the proposal the client reads, with the price and the timeline worked out from the cards. Success means the board is the one place the build lives: the builder plans it, Claude works on it, and the client gets a proposal from it without anything being copied by hand.

## Positioning

A free, open-source, local kanban for client builds, where Claude works on the board as a collaborator through the person's own Claude subscription: in the chat beside the board and through an MCP server any Claude Code session can use. Every change Claude makes is in the card's activity, as a person's would be. No account and no cloud: it runs on the person's computer. Unlike a generic kanban, the cards carry billable hours and working days, and a share turns the board into a priced, dated proposal.

## Operating Context

- Runs on the person's own computer (`npm run dev`, port 4327, beside Funnelplan's 4317). Each workspace is a JSON file in `~/.buildplan/workspaces/`, attached files beside them in `~/.buildplan/files/`; the MCP server writes the same files under the same lock, and the open app shows its changes within about two seconds.
- Claude runs through Claude Code, signed in with the person's subscription; Claude Code sessions in the repo get the `buildplan` MCP tools.
- The client gets a share (plan, proposal, Gantt, board, Dashboard) as a PDF, a self-contained page, a link that carries it in its address, or an online link that follows the board: encrypted on this computer, served free by GitHub Pages from the public repo buildplan-shares, updated while Buildplan runs.
- Replaced Kan for the author's own boards on 16/12/2026.

## Capabilities and Constraints

- Workspaces (one per client: its name, colour, hourly rate and payment split) holding boards (one per deliverable).
- A board has columns (the ticket flow Ricevuto, In coda, In corso, Serve feedback, Staging, Da rilasciare, In produzione, In attesa by default), priority and type labels, cards, and views: Kanban, Dashboard, Gantt and Document (the board as a plan for the client) today, List in the data model only. Labels are the person's own: priority, type, phase (the Gantt and the plan group the work by it) and other.
- A card: title, description, labels, due date, billable hours (none = not billed, the client's task), working days, who, the cards it waits for, checklists (items with done, due date and person), comments, attachments with an image cover, and its activity (every change in a sentence, by whom, the last 200).
- The Dashboard: tiles chosen per view (donut, bars, total, progress) of cards, hours or euro, by column, label, person or due week, with filters.
- Share as a proposal, in Italian: phases with hours and price, the client's own tasks apart, a timeline over working days (weekends and Italian national holidays skipped), price, payments, warranty, and optionally the board. Never comments, activity, checklists, people or other files.
- Claude: the chat on the board on screen (board tools only, nothing deleted) and the MCP server (read, create and change cards, comments and checklists, a board from a plan in one call, attach a file).
- Interface language: English. The proposal: Italian.
- Not in version 1, on purpose: accounts, several people editing live, client logins (an online share opens for anyone with its link).

## Brand Commitments

- Name: **Buildplan**, sibling of Funnelplan; repository github.com/alessio-create/buildplan.
- Design direction: Funnelplan's look, black only (no theme switch), flat, no purple; cards on the board at a fixed width. Design rules: `DESIGN.md`.
- The client copy (the proposal) uses no em dash.
- License: GNU AGPL 3.0. Made by Alessio D'Aleo.

## Evidence on Hand

- The author's own boards (Funnelplan, vidrev, Buildplan, Vendite, Prodotti e software) moved from Kan and run in Buildplan since 16/12/2026; agents post their progress on them through the MCP server.
- The money and date rules are those of the author's planning script (`gantt.mjs`), tested on its numbers in `src/proposal.test.ts`.
- No outside users, testimonials or usage numbers exist yet: never invent them.

## Product Principles

1. The board is the build: what the builder plans, what Claude does and what the client reads all come from the same cards.
2. Claude works like a person on the board: its changes land on the cards, in the activity, under its name, and it never deletes.
3. Local and owned: no account, no cloud; the boards are files the person keeps.
4. Say what is assumed: a card without hours is the client's task and is shown as such; a link that does not open yet says so.
5. Simple like kan.bn: the kanban and the task management, nothing that sells a paid plan.
