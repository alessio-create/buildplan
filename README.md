# Buildplan

Boards for building software for a client, from the requirements document to delivery. A workspace for each client, a kanban board for each thing you deliver, cards with checklists, hours and dates, a dashboard, and one Share that sends the client any of its views, together in one page or one link. Claude works beside it. It runs on your computer.

![A board in Buildplan](docs/board.png)

Buildplan is free and open source, a sibling of [Funnelplan](https://github.com/alessio-create/funnelplan) in the same black. It is simple on purpose, like kan.bn: the kanban and the task management, and agents that work on the boards and leave comments the way a person does.

## What it does

- **Workspaces and boards.** One workspace per client (or your own), each with its hourly rate and its payment split; boards inside it, one per deliverable. Make, rename, switch, duplicate and delete them from the menu at the top left.
- **Kanban.** The ticket columns (Ricevuto, In coda, In corso, Serve feedback, Staging, Da rilasciare, In produzione, In attesa), each with its count; cards with their number on the board (AP-12), priority and type labels, due date, cover image and small icons for what they hold: a description, comments, files, checklist items. Drag a card to move it, or use the keys. Change a card's labels, due date and person from the card itself. Select several cards and move, label, give, date or archive them together, with one Undo. A finished card is archived: off the board, kept in the Archived list. Add, rename, move and delete columns.
- **Cards.** A card opens in a window over the board: title, labels, description, attachments with a cover, checklists, comments and the card's activity, and on the side its column, due date, who, hours, days and the cards it waits for.
- **Labels you manage.** Priority, type, phase and other labels: make, rename, recolour, move and delete them from a card's label picker or the board menu. On a card they read phase, priority, type, other, each a chip with a dot of its colour.
- **Gantt.** A view of the cards with days over the working days, by phase, from the board's start date; drag a bar's end to change its days. **Hours a month** splits each bar by month with its hours there, coloured by how many, and totals them per month.
- **The plan document.** A view that writes the board as a plan the client reads, in English or Italian, edited where it stands: a description, the key figures, a timeline by phase, the milestones, the phases with their activities, the idea behind the work, what the client does, the open questions, the next steps, and the price and payments when you switch Prices on.
- **Dashboard.** Another view of the same cards: tiles you choose (cards per column as a donut, hours per person as bars with the hours nobody has under Unassigned, total hours, total euro, checklist progress).
- **Four views, one filter bar.** Every board has a Kanban, a Gantt, a Dashboard and a Plan, in the order you drag them to; the Kanban, the Gantt and the Dashboard share one filter bar (words, labels, people, due dates, columns).
- **Share.** One button for every view: tick the plan, the board, the Gantt or a Dashboard, one or several, and send them as one PDF, one page to attach to an email, one link, or online: a link that follows the board, encrypted on your computer. Several views reach the client as tabs, under a cover with **Request a change**: one tap opens WhatsApp or an email to you, with the item written in. On an online share the client can also **comment** on an item: the comment lands on its card, encrypted all the way, and your **Reply to client** goes back to the page. Nothing internal goes out.
- **Claude and other agents.** A chat in the right panel that works on the board on screen through your own Claude Code, and an MCP server so Claude Code, Codex, Gemini CLI, Cursor, VS Code with Copilot or Windsurf can read and change your boards (**Agents**, in the menu at the top left under New workspace, says how to connect each). Every change an agent makes shows in the card's activity with its name and mark.

## Requirements

- Node 22.18 or newer.
- For Claude (the chat and the MCP server): [Claude Code](https://code.claude.com/docs/en/overview) installed and signed in once with `claude`. Buildplan uses your Claude subscription through it: no API key.

## Run it

```bash
git clone https://github.com/alessio-create/buildplan.git
cd buildplan
npm install
npm run dev        # http://localhost:4327
```

The first screen offers **Open an empty board** (a workspace and a board with the ticket columns) or **Plan it with Claude** (the chat). After that the app opens on the board you had open.

```bash
npx tsc            # type check
npm run check      # tests
npm run build      # type check + static build in dist/
npm run preview    # serve the build on 4327, Claude included
```

Port 4327 sits next to Funnelplan's 4317, so both can run at once.

## The board

- **Views**: the tabs in the middle of the top bar. Every board has four, **Kanban, Gantt, Dashboard and Plan**, with those names; a new board shows them in that order, the Plan last. **Drag a tab** to put it elsewhere (a line shows where it lands), or focus it and press **Alt + left / right**; the order is the board's, kept in its file. Views are not added, renamed or deleted. A board from an older Buildplan gets its four when it is read: the views it had keep their place, tiles, language and prices; a missing one goes right after the view before it in that order (a board with only a Kanban: Kanban, Gantt, Dashboard, Plan; one without a Dashboard: the Dashboard right after its Gantt); a second view of a kind is dropped, the first kept.
- **Each view's bar**: under the top bar, one row in every view: the board's name and a count or the delivery date at the left, then the view's own controls (Start, the cards without days and an (i) on the Gantt; Start, the language and Prices on the Plan), and the filter bar at the right (Kanban, Gantt, Dashboard).
- **The filter bar**, the same in the Kanban, the Gantt and the Dashboard (**F** puts the cursor in it): words typed find cards by their title or description (case and accents ignored); **Labels** (under Priority, Type, Phase and Other), **People** (Unassigned too), **Due** (late, this week, no date) and **Columns** show the cards with any of those picked, and every set must match. The head says "3 of 8 cards"; the Kanban shows only the columns picked and each column counts its matches, the Gantt hides the bars that do not match (their dates stay the whole board's), the Dashboard's tiles count only the matches. **Clear** shows them all again. It is the board's: set in one view, it holds in the other two. It is kept in this tab: a reload keeps it, a new tab or tomorrow starts with every card. It is never written in the workspace file and never goes in a share. The Plan has none: it is the client's document, always the whole project. A Dashboard's filter saved by an older Buildplan becomes the tab's filter the first time this browser opens it, so its tiles show what they showed.
- **Move a card**: drag it, or focus it (Tab) and press Alt + arrow keys (up and down in its column, left and right across columns). A screen reader hears where it went.
- **Enter** opens the focused card, **Shift + F10** opens its menu (Edit title, Comment, Due date…, Who…, labels, Move to, Archive card), **Delete** archives it.
- **Quick edit**: on a card, hovered or focused, three small buttons at its foot: **Labels** (the grouped picker of the card menu: a click puts a label on or takes it off, a priority or a phase replaces the other), **Due date** (a day, then Set or Enter; Clear takes it off) and **Who** (a name typed, then Enter; or one already on the board; or Nobody). The keys **L**, **D** and **W** open them on the focused card. Each change is the card's own, said in its activity; no card window opens. The buttons show only on hover or focus, over the card's foot, so the card keeps its size; on a phone, which has no hover, the card's menu has Due date… and Who… (the labels are already in it).
- **Archive instead of delete**: **Archive card** in the card's menu (or in the open card, or **Delete** on the focused card) takes it off the board and every view (Gantt, Dashboard, Plan) and every share, at once, with "Archived … Undo" at the bottom for 8 seconds. It is kept whole in the file, comments, checklists, activity and files with it. The open board's **"…" > Archived cards** in the menu at the top left lists them, the last archived first: words find them by title; **Restore** puts one back at the end of its column (of the first column when its own was deleted: the list says so); **Delete** deletes it for good, with the Undo below. A card that waits for an archived card keeps the link, but it counts for nothing while that card is archived (an archived card is finished work): the Gantt and the plan schedule the waiting card as if it were done, and the card window shows only the cards on the board it waits for. A Restore brings the wait back; a delete for good removes the link. The activity says "archived the card from In corso" and "restored the card to In corso". A checklist's Delete is as it was.
- **Select several cards**: **Shift + click** or **Ctrl + click** (Cmd on a Mac) a card, or **Space** on the focused card, selects it; on a phone a **long press** starts, then a tap adds or removes one. A chalk ring marks each, and a bar at the foot of the board says "3 selected" with **Move to** (a column), **Labels** (on or off all of them: a label only some have reads as their number), **Who**, **Due**, **Archive** and **×** (or **Escape**) to clear. Each action goes as one change of the board (one request, all or nothing) with "… Undo" for 8 seconds: one **Undo** or **Ctrl + Z** puts every card back, its column, place, labels, person and due date. Only cards on screen stay selected: a filter that hides one, or archiving it, takes it out of the selection for good. A screen reader hears how many are selected; each card says "selected".
- **Undo**: a card deleted for good (from the Archived list) or a checklist goes at once, with "Deleted … Undo" at the bottom for 8 seconds; **Undo** or **Ctrl + Z** brings it back exactly as it was, in its place, with its comments, activity, checklists and files, and anything Claude wrote on it meanwhile. Until then nothing is deleted on the disk: the delete is sent when the 8 seconds are up, at your next change, when you open another board or as the tab closes or reloads.
- **/** opens the chat, **Escape** closes the card, a menu or the chat, or clears the selection. **Display**, at the top right, lists these keys.
- A column's name is renamed where it stands; its menu moves it left or right or deletes it (only when it is empty: a column with cards says so and keeps them). **Add column** is at the end of the board.
- A checklist item past its due date turns the card's checklist count red.

## A card

A click on a card (or Enter) opens it in a window over the board, like a card page in Trello or Kan. The open card is in the address (`#card=<id>`), so a reload opens it again. Escape, a click beside it or the close button closes it.

- **Labels**: the "+" next to the title picks a priority, a phase and any types, in the same picker as the card menu: the card's labels on top, radios for pick one, checkboxes for pick any, a find field when there are more than eight. Each label has a pencil: its name, its group (Priority and Phase: one per card; Type; Other), one of 12 colours, and Delete, which takes it off every card with Undo for 8 seconds. **New label** is at the foot. The same list is in the board menu: the open board's "…" > **Labels**, with how many cards have each. Every change to a label is said in the activity of the cards that have it.
- **Description**: plain text; `**bold**`, lists and short labels read formatted.
- **Checklists**, several per card, each with its progress. Enter adds the next item. Drag an item by its grip inside its checklist or into another (or Alt + up and down); drag a checklist by its grip, or Move up and Move down in its menu. **Hide checked items** folds the ticked ones. An item has a due date and a person (the calendar button); past its date it shows **Late**. An item's menu moves it to another checklist, makes it a card right under this one, or deletes it. **Copy from…** copies a checklist of another card, unticked.
- **Attachments**: **Attach** picks files, or drop files on the open card, or paste an image (a screenshot); up to 10 MB each. Each shows its thumbnail when it is an image, its size, when and by whom; Download, Rename, Remove, and **Make cover** puts a PNG, JPEG, GIF or WebP on top of the card on the board. An SVG, a web page or any other file only downloads: it never opens inside Buildplan.
- **Activity**: one timeline, as in Kan: every change made to the card on a small round with an icon of its kind ("Alessio moved from In coda to In corso · 2 days ago", the full date on hover; an agent's change shows its mark), and the comments in it as boxes with their author and time. **Oldest first** (the comment box at the foot) or **Newest first** (the box on top), kept in this browser; **Comments only** hides the changes. The box says "Add comment…"; **Ctrl + Enter** or the round button sends. You edit and delete your own comments; an agent's stay as it wrote them. Your name on comments and changes is kept in this browser: click it under the comment box to change it.
- **Its number**: every card has a number on its board, shown above its title and in the card window's head: the board's key and a count, like **AP-12**. A new card takes the next number; a number is never given again, even after a delete, and an archived card keeps its own. The key comes from the board's name (the first letters of its words, or the first three of one word: «App prenotazioni» AP, «Buildplan» BUI) and stays when the board is renamed; the open board's "…" > **Card numbers** changes it (2 to 4 letters or digits, a letter first; the numbers stay). **Find cards** finds a card by it ("ap-12"). Cards from before get theirs once, in the order they were made. Shares never show it: the client sees no internal numbers.
- **On the side**: column, due date, who, hours (billable; empty means not billed) and days (working days), the cards it waits for, when it was made, Archive card. **Days empty and hours set**: the card is planned from its hours, at the workspace's hours a day, in whole working days, and says so under Days ("≈ 2 working days from 14 h (7 h a day)"). Days you set always win, 0 too (0 keeps a card off the plan).
- **Dropdowns** are the app's own, in its black (Column, Waits for, Copy from, Move to checklist, a label's group, the Kanban card menu's Move to, a Dashboard tile's By and Measure): a click or Enter opens one under its button (over it when there is more room), arrows and Enter pick, Escape or a click outside closes it; they fit a phone. **Waits for** has a search field (type to filter, case and accents ignored), the cards grouped by column with the column's dot, a long title cut with the whole one on hover, the card itself and the cards it waits for already left out, and a card that waits for this one shown off with why.

On a phone the card's fields come right under its title, before the description, files, checklists and activity.

**Naming a card**, the same on every board, so it reads well in the Kanban, the Gantt (about 30 characters show), the plan and a share: the result first, what exists or is decided when it is done («Landing del corso», «Approvazione LUMSA di nome e logo»), one colon at most for a detail («Guida: contatti più qualificati»). No date, month, quarter, week or sprint (the due date and the Gantt hold them), no phase, board or client in front (the phase label and the board hold them), no status word (the column holds it), no em dash, 70 characters at most. The agent tools (`create_card`, `create_cards`, `update_card`) say the rule in their descriptions and answer with what to change when a name breaks it (`src/names.ts`); they never refuse a name.

## A new board from another

The board's "…" in the board menu > **Duplicate board**: a name (`<board> copy` to start) and **Copy the cards too**. The new board comes right after it in the same workspace and opens. It has the columns, the labels, the views and the start date; with the cards, each card under a new id, in its column and place, with its description, idea, labels, hours, days, due date, person, the cards it waits for, and its checklists unticked (a board made from another is new work, as **Copy from…** copies a checklist). Comments, files, covers and activity stay on the old board; each copied card's activity says where it came from.

## The Gantt

The **Gantt** tab. A bar per card with days (its own, or from its hours: "3 days from 12 h"), over the calendar (weekends shaded, a Today mark), from the board's **Start** in its head (next Monday until you set it; the Document and Share read the same date). The cards are grouped by their **phase** label, the phases in the order the work happens; the client's cards are dashed: no hours, and in Who no one who has hours on the board (the same rule as the plan and the proposal, `src/proposal.ts` clientsOf). The dates are the proposal's: working days, Italy's national holidays and the board's own skipped, each card after the cards it waits for. **Drag a bar's right end** to change its days (the (i) at the end of the bar says so) (the working days to the day you let go); a click on a bar or a title opens the card. The cards with no days are counted in its bar (a calendar icon and their number) and listed there, never drawn. Its head says how many cards it draws and the delivery ("8 cards · delivery Fri 29 Jan"). On a phone the Gantt is a list with each card's dates in words.

**Hours a month**, the switch at the top left of the chart, over the titles: each bar is split by calendar month, each month with the card's hours there ("12 h"). A card's Hours are spread evenly over its working days (weekends, Italy's holidays and the board's skipped), then added up per month. The colour is one blue in five steps, lighter the more hours, over the busiest month of set Hours on screen (the legend under the chart gives the range; an approximation never sets it). A card begun by today (its first day today or before) is never shown without hours: with no Hours it shows ≈ its days × the workspace's hours a day ("≈ 24 h"), drawn as an outline, worked out on screen and never written to the card; set its Hours to replace it. A card not begun with no Hours says "no hours" beside its bar. The row **Hours a month** at the foot totals every bar on screen per month (≈ when an approximation is in it; with a filter on, only the bars shown). On a phone each card's line ends with its hours by month, and the totals are a line at the foot. The switch is kept in this browser, never in the file. Hours never go in a share: the shared Gantt is as it was.

## The plan document

The **Plan** tab: the board written as a plan for the client, in plain words, changing as the board changes (Claude's edits too, within about two seconds). Every section is worked out from the board (`plan` in `src/plan.ts`), in this order, and a section with nothing in it is left out:

1. **The project**: the board's name, for whom, and a short **description**. Until you write one, the plan writes it from the board, the client and the phases ("The App prenotazioni project for Studio Rossi runs in 3 phases: Analisi, Sviluppo and Rilascio."); click it to write your own (a few lines, kept on the board; emptied, the plan writes it again).
2. **Key figures**: start, delivery, phases, activities.
3. **Timeline**: one bar per phase over the weeks, from its first to its last working day, in the phase's colour (printed too).
4. **Milestones**: the end of each phase, and the cards titled or labelled Milestone (or Traguardo), by date; the last one says Delivery.
5. **The work, phase by phase**: the phases in the order the work happens, each activity with what it is (the first paragraph of its description: keep internal notes after it), its steps (its checklist items, without ticks), how long and when, and who if set. The activities are the team's: the team is everyone named in **Who** on a card with hours, so a card with hours is the team's and billed, and a card without hours whose Who is in the team is the team's own unbilled work: it shows here, in its phase, and never counts in the price.
6. **The idea behind the work**: every card with an **Idea** (the field under the description in the card: why it is done and what it should prove), in any column, done or planned, the team's or the client's, grouped by phase as above. Read only here: it is written in the card.
7. **What you will do**: the cards without hours whose Who is empty or someone outside the team: the client's own activities.
8. **Open questions**: a card labelled Ricerca (or Research), said as something whose outcome can change the plan, or a card with no days; never one already done (In produzione, Done).
9. **Price and payments**, only when **Prices** is on (in the plan's bar, or in Share; off until you switch it on): the hours and euro of each phase at the workspace's rate, the total, the payments (the workspace's split, 30 / 40 / 30 with their moments, the last taking the rounding cents) and the VAT and warranty lines.
10. **Next steps**: what is in progress now (the cards in In corso, or In progress), then what starts first from today on.

Why this order: what and when first (a client reads the head and the timeline, and stops there if that is all he needs), then the detail and why it is there, then what is asked of him, then what is still open, the money, and what happens next as the last thing he reads. Never comments, activity, files or a description past its first paragraph; hours and prices only with Prices on. **English** or **Italiano** at the top (kept in the view); every sentence of it lives in `PLAN_TEXT`, `src/plan.ts`. Printed (Download PDF) it is A4, black on white, no heading left alone at the foot of a page.

You plan in it too: the description, an activity's title, its first paragraph, its hours and its days are edited where they stand and written to the board and the card, and **Add activity** under a phase makes a card in that phase that waits for the last activity of it. **Share**, at the top right, opens on the plan from here.

## The Dashboard

The **Dashboard** tab. Each tile is a donut, bars, a total or a progress bar, of cards, hours or euro, by column, priority, type, person or due week; pick them in the tile's menu, rename a tile with a double click, add one with **Add tile**. The filter bar above the tiles scopes every tile. Euro are hours times the workspace's rate.

## Share

**Share**, at the top right, is the one way out, in every view. **What to send** is a list of checkboxes, the view on screen ticked first (the Plan on a Document, the Gantt on a Gantt, the Board on a Kanban, the Dashboard on its tiles); tick more to send them together, one at least:

- **Plan**: the plan document, in its language (English or Italiano, set here or in the Document), with prices only if **Prices and payments in the plan** is on (the same switch as the Document's).
- **Board**: every column with its cards' titles, labels, due dates and checklist counts ("1 of 2 steps done"). No descriptions, hours, people or files.
- **Gantt**: the cards with days as bars, by phase, with their dates. No hours, people or descriptions.
- **Dashboard**: the board's Dashboard tiles as they are now, counting every card (the filter bar on screen never goes out), as numbers of cards and checklist items. A tile of hours or euro stays out. An online Dashboard share made before phase 16 keeps the filter its Dashboard had then; share it again to send every card.

The preview on the right is the page the client gets: with several views, a tab for each across the top, the first open. Every choice goes out the same ways (below, and online after them), never with comments, activity, files, checklist names or a description past its first paragraph. In the code the share is built once (`src/share.ts`: one `Share` with a `kind`, and a `bundle` holding several, each checked by its own kind's sanitizer) and each output reads it.

**Rate and payments** are the workspace's: set them in the board menu, from the workspace's "…" (euro an hour, payment shares that add up to 100, none meaning paid in one go, and the **hours of work a day**, more than 0 and at most 24). A new workspace starts at 55 € an hour, paid 30 / 40 / 30, 8 hours a day; a workspace from before this version has 8 hours a day. A card with hours and no days lasts its hours over the hours a day, rounded up to whole working days, in the Gantt, the Document and every share.

**Contact for clients** is the workspace's too, under Rate and payments in its "…": a name, a **WhatsApp** number in international format (a + and the country code, like +39 333 123 4567) and an **email**, each optional, checked by the app and again by the server (`src/contact.ts`). It is whoever owns the workspace: each client's workspace can have its own. With a number or an email, every page shared from its boards gets:

- **A cover** above the page (and its tabs): the project, the client, "Prepared by" the contact's name when set, and the date (online "Updated" and the time; a snapshot link says it is a copy), with **Request a change**. On paper, black on white, without the buttons. The same in the preview, the downloaded page, the PDF, the snapshot link and online.
- **Request a change** in the cover, and a quiet **Ask for a change** on each item: an activity, a phase and a milestone of the plan, a card of the board (the icon in its corner), a bar and a phase of the Gantt (the icon at the row's end). The Dashboard has only the cover's. It opens `https://wa.me/<number>?text=…` or `mailto:<email>?subject=…&body=…` with a short message, in the plan's language (English or Italian; the board and the Gantt in English): «Hello Alessio, I would like a change to App prenotazioni (Studio Rossi). Plan: Login, from 11 January 2027 to 12 January 2027.» and a blank line for the client's words. With both, a small choice, **WhatsApp · Email**; with neither, no button at all. A tap only opens WhatsApp or the mail program on the client's device: nothing is sent anywhere by Buildplan, and nothing comes back into it.

The contact travels in the share (`contact` on every kind and the bundle: the number as digits only, a valid email, the name cut at 80 characters), checked again when a link or an online file is opened, so a forged link cannot put a `javascript:` address behind the button. Links from before have none and open as they did. An online share takes the new contact at its next update, like any change to its board.

- **Download PDF** opens the print window on the page alone: A4, black on white; with several views, each on its own pages, in order. Pick «Save as PDF».
- **Download page** saves one `.html` file to attach to an email: the page with its styles, its fonts (Inter and JetBrains Mono, about 120 KB) and its covers inside, no script, nothing loaded from the network, so it opens offline, on a phone too, and looks as it does in the app. With several views, the tabs work in it too (CSS only: it runs no script), the first open.
- **Snapshot link** packs the share into the link's address, after `#share=`; nothing is stored anywhere. It is a copy as it is now: it does not follow the board. The link opens on the shares site (`SHARE_BASE` in `src/proposal.ts`, below), the page alone with a button to print it; with several views, the tab the client picks goes into the address (`&v=board`), so a reload or a forwarded link opens on it. Links made before this version (`#proposal=`, `#plan=`, a `#share=` of one view) still open there. «Open it here» opens it in this Buildplan.

**The proposal left Share** (phase 15): the plan with Prices on is the offer now, in English or Italian. Proposals already sent, as a link or online, still open and still follow the board; `proposal` in `src/proposal.ts` keeps their rules (the schedule, the split, the warranty), which the plan's price uses.

### Online: a link that follows the board

**Who can open it**, in the Share dialog: anyone with the link, no accounts. **Share the Plan online** (or "Share the Plan + Board online": what is ticked above, with its options, as one link) makes a link that follows the board, and copies it:

- The share is encrypted **on this computer** (AES-GCM, a 256-bit key, the browser's and Node's Web Crypto), then pushed to the public repo [alessio-create/buildplan-shares](https://github.com/alessio-create/buildplan-shares), which GitHub Pages serves for free at https://alessio-create.github.io/buildplan-shares/.
- **The key is only in the link**, after the `#`: `…/buildplan-shares/#s=<id>&k=<key>`. A browser never sends that part to any server, so GitHub never has it. The page that opens the link (`src/viewer.tsx`, published as the repo's `index.html`) fetches `s/<id>.json`, decrypts it in the reader's browser, checks it as a link is checked, and shows it. Anyone browsing the repo sees files named with random ids holding `{ v, iv, data }`: no title, board or client name in a file name, a file or a commit ("update", by the same noreply author).
- **It follows the board.** While Buildplan runs (`npm run dev` or `npm run preview`), each online share is rebuilt from its board every minute and a few seconds after any save, the app's or Claude's. When what the client sees changed, a new version goes online with a line in **What changed**, by date: «18 Dec, 14:02 · Delivery moved from 29 Jan to 2 Feb · Added Login with Google» (the start and the delivery, activities added, how many were removed (never their titles), an activity's dates or days, a card's column on the Board, the price in a Proposal, the counts on a Dashboard; the Plan and the Proposal in their language, the rest in English; with several views, each line after its view's name: «Plan · Delivery moved…»). The page says "Updated" with the time of the last version and keeps the last 50.
- The dialog lists the board's online shares: what each sends, "Updated 14:02" or why it is not (offline), **Copy link**, **Update now** and **Stop sharing** (asked first). Stopping deletes the file: the link then says sharing was stopped. A share whose board or workspace cannot be read (deleted, a sync placeholder, a restore, an undo) stays online as it was and the dialog says so; it stops by itself only after 24 hours of that, and goes on as before if the board comes back.

### Client comments, back on the card

On an online share (never a snapshot link, a downloaded page or paper), each item that is a card (a plan's activity, a board's card, a Gantt's bar) has **Comment** beside Ask for a change, with the count once there is a thread. It opens the item's thread (the client's comments and your replies, oldest first) and a box; the client's name is asked once and kept in that browser.

- **Encrypted in the client's browser** with the link's own key (the same AES-GCM as the share), then kept in a small table in Supabase. Supabase only ever stores: the share's random id, an opaque **item ref** (sha256 of the link's key and the card's id, cut to 22 characters: no card id, and two shares of one card have different refs), the kind (`comment` or `opened`), the sealed text, and the time it arrived. No name, title or text in clear.
- **Onto the card within a minute.** The same loop that publishes the shares reads each share's new messages every minute (and on **Update now**), opens them with the key in `~/.buildplan/shares.json`, and adds each as a comment on its card: «Mario Rossi · client», marked **Client**. Nobody can edit it (the app refuses, as anyone); you can delete it. Each is taken once: the comment keeps the message's id and the registry a cursor. Offline, the same messages are read the next minute. A message the share's key does not open (anyone who knows a share id can post) is passed over.
- **Reply to client**, on a client's comment, turns the comment box into a reply: «Reply to the client: it goes on the shared page». Only that goes out, marked "Sent to the client" on the card; every other comment, yours or an agent's, stays in Buildplan, and an agent cannot reply to the client. Replies travel inside the share's own sealed file on GitHub Pages, never through Supabase, so only whoever can push the shares repo can write one; a reply adds no line to What changed.
- **Opened by the client · 10:42** under the share in the Share dialog: the page records one sealed "opened" per visit (per browser tab).
- Where it lives: the Supabase project `hjdldzfayzsqqxchnmzm` (eu-central-1), schema `buildplan` (`server/comments.sql`), which its API does not expose. The only way in is two functions: `bp_post` adds one message (a share id of 32 hex characters, a ref of 22, a known kind, a sealed value of exactly `iv` and `data`, at most 6,000 characters), `bp_read` returns one share's messages after a cursor. Nothing can list the shares, read another share's rows, update or delete. The project's address and its publishable key are in `src/supabase.ts`: public by design, in every page the client loads; no secret key is anywhere in this repo.
- **Caps**, so a flood can never fill the free database: 30 comments and 30 openings an hour per share, 600 messages an hour and 10,000 in all for the whole project; past them the page says to try later. Messages are kept 90 days, then deleted (by then they are on their cards): an older comment leaves the page's thread, never the card.

What this costs and where its limits are, said plainly:

- Free: a public repo and GitHub Pages. A private repo would need a paid plan.
- **Updates go out only while Buildplan runs on this computer** and it is online. A push that fails is kept as the share's error and tried again every minute.
- A new version shows about a minute after the change (measured on the real site: 57 to 65 s from the board's change, 39 to 43 s from the push): at most one push a minute, each a Pages build of 30 to 90 seconds on GitHub's side, and the page asks past the CDN's 10-minute cache. A brand-new share takes about the same before its link opens (38 to 53 s), and a stopped one 45 to 80 s before its link says so.
- GitHub Pages has a soft limit of 10 builds an hour for a site built from a branch. A long editing session with a share open can pass it: GitHub may then build less often, and the next build still carries the latest version.
- Anyone who has the link can read the share, as with any link; forwarding it forwards access. To cut everyone off, Stop sharing (and share again for a new link).
- **The repo keeps only the current files.** Each push starts from what is online (the remote's `main`, fetched), changes only this computer's share files (each one written, or removed when stopped here) and goes as a single commit with no parent: there is no history, so a stopped share leaves no older version behind ("What changed" lives inside each file). GitHub may keep objects no commit points to for a while, but no one has their ids. Every commit is "update" by the same noreply author and committer, whatever this computer's git identity.
- **Shares from other computers stay online.** Another computer, or another `BUILDPLAN_HOME`, can publish to the same repo: a push never removes a share file it did not make. It goes with a lease on the `main` it started from: if anyone pushed meanwhile, it is dropped and the next round (a minute later) starts again from theirs.
- The keys are kept in `~/.buildplan/shares.json`, beside the workspaces and never inside them, never online; a bare git repo in `~/.buildplan/shares-repo` (objects only, no working tree) is only a cache: a broken one is made again. Pushes use the git credentials already on this computer.
- A proposal online (one shared before phase 15) has no card covers (as in a link). The repo and its author are Alessio's: a copy of Buildplan used by someone else needs its own repo (`BUILDPLAN_SHARES_REPO`, and `SHARE_BASE` and the author in the code).
- The page that opens the links is published with `npm run shares:viewer` (build, then the same single-commit push; the share files online are left as they are), after a change to how shares look.

The money and the dates follow the same rules as the planning script Buildplan's proposals come from (`gantt.mjs`), tested on its own numbers in `src/proposal.test.ts`.

## Claude in the app

The chat, in the right panel (the **Chat** pill or **/**), talks through a build with Claude: the phases, the tasks, the hours. It works on the board on screen: ask it to add a card, move one, comment or tick a checklist item. It runs through Claude Code on this computer, signed in with your subscription, and gets only Buildplan's board tools: no shell, no files, nothing deleted. If Claude Code is not found, the chat says how to connect it; the switch under the field turns Claude off. Messages written while Claude works wait in a queue and go in order. The chat is kept in this browser.

## Agents: Claude Code, Codex and other MCP clients

**Agents**, in the menu at the top left right below **New workspace**, lists the agents Buildplan knows, each with its mark: Claude Code, Codex CLI, Gemini CLI, Cursor, VS Code with Copilot, Windsurf and ChatGPT. Each says **Connected · last seen …** once it has started Buildplan's MCP server on this computer, or **Not connected**, and **How to connect** gives its line with this computer's real path to `server/mcp.ts`, with Copy; when Buildplan keeps its data elsewhere (`BUILDPLAN_HOME`), the line sets it for the agent too. Nothing there changes any agent's settings: you copy the line and run it. For Claude Code, once, in a terminal:

```bash
claude mcp add buildplan -s user -- node <path to this repo>/server/mcp.ts
```

Codex CLI: `codex mcp add buildplan -- node <path>/server/mcp.ts`. Gemini CLI (`~/.gemini/settings.json`), Cursor (`~/.cursor/mcp.json`), VS Code with Copilot (`~/.copilot/mcp-config.json`) and Windsurf (`~/.codeium/windsurf/mcp_config.json`) take an `mcpServers` entry: `"buildplan": { "command": "node", "args": ["<path>/server/mcp.ts"] }` (the panel writes it whole). **ChatGPT** cannot connect: it reaches only an MCP server on the web (an https address, or OpenAI's tunnel to one), and Buildplan's runs on this computer over stdio. For OpenAI's models here, connect Codex.

The repo's `.mcp.json` does it for Claude Code when Claude Code is opened in the clone. Then any session can read your boards and work on them:

- to read: `list_workspaces`, `find_board`, `get_board`, `find_card`, `get_card`;
- `find_card` takes a card's number too ("AP-12", that card first, then the titles that hold the words); every card line starts with its number, in `get_board` too;
- to change: `create_card`, `update_card` (move, rename, description, idea, labels, due, hours, days, who), `archive_card` and `restore_card` (off the board into its Archived list, and back; `find_card` lists archived cards too, marked so), `add_comment`, `add_checklist`, `add_checklist_item`, `set_item_done`, `move_checklist_item`, `item_to_card`, `create_label` (a priority, type, phase or other label, its colour by name);
- to turn a plan into a board in one call: `create_board` (with the four views) and `create_cards`;
- files: `attach_file` puts a file from this computer on a card (proof of the work: a screenshot, a report), `remove_attachment` takes off one an agent attached.

Columns and labels go by name; a change to a card needs its id (`find_card` gives it). The open app shows each change within about two seconds. Nothing else can be deleted through these tools: an agent archives a card, and only a person deletes one for good, in the app.

**Who wrote it.** An MCP client says its name when it connects (`clientInfo.name`), and Buildplan knows the agent behind it: `claude-code` and `claude-ai` are Claude, `codex-mcp-client` Codex, `gemini-cli-mcp-client` Gemini, `cursor-vscode` Cursor, `Visual Studio Code` and `github-copilot-developer` Copilot, `Windsurf` Windsurf, `ChatGPT` ChatGPT (`src/agents.ts`). Each change and comment it makes is signed with that agent's name (Claude, Codex…) and records the agent; any other client signs with its own name marked "· agent". A `by` (or a comment's `author`) still names it, marked "· agent" when it is not the agent's own name, so no agent signs as a person. The card's activity shows the agent's mark beside its name, and a Kanban card a small stack of the marks of the agents that worked on it (three at most, then +N). The in-app chat's changes are Claude's. A line from before this version signed "Claude" shows as Claude's. The app signs as a person only: a name that is an agent's (Claude, Codex…, or ending in "· agent") is refused there, and an agent's comment is not edited or deleted from the app. Shared pages never show agents.

## Where your boards live

- Each workspace is one JSON file, `~/.buildplan/workspaces/<id>.json`, with its boards and cards (a board's archived cards too, under its `archived`, whole); set `BUILDPLAN_HOME` to keep them somewhere else. Every save writes the whole file atomically, under a lock shared with the MCP server.
- Attached files are kept beside them in `~/.buildplan/files/<workspace id>/`, never inside the JSON, and go from the disk with their attachment, card (deleted for good: an archived card keeps its files), board or workspace.
- `~/.buildplan/agents.json` notes each MCP client that connected: `{ client, agent, firstSeen, lastSeen }`, one per client name, for the Agents panel. The in-app chat is not noted.
- This browser keeps only small things: the board and view on screen, your name on comments, the chat, the Claude switch.
- Online shares: the registry with their keys in `~/.buildplan/shares.json` (never inside a workspace file, never online) and a clone of the shares repo in `~/.buildplan/shares-repo`.
- Nothing is sent anywhere but Claude's requests, through your Claude Code, the online shares you make, encrypted, and the reads of their client comments from Supabase. A share link carries the whole page in its address: anyone who has it can read it.

## Security

The local server answers only this computer, even when started with `--host`: requests must come from the app's own page (same origin plus a custom header that a page elsewhere cannot send without a preflight the server never answers). Ids that become file names are checked before any file is touched. An attachment is served with the type it was kept with, never sniffed; only PNG, JPEG, GIF and WebP show inline, and nothing attached runs on the app's page. A downloaded page has no script and a policy that loads nothing from the network; a link is checked field by field, kind by kind, before anything of it is drawn. An online share is encrypted before it leaves this computer, its key only in the link's fragment; the page that opens it loads only its own files and talks only to the comments' Supabase project (a Content-Security-Policy: no other site, no inline script), sends no referrer and checks what it decrypts like a link. Client comments are encrypted in the client's browser with the same key; Supabase holds ciphertext and opaque ids only.

## Limits, said plainly

- One person per computer: no accounts, no live editing by several people. Clients get read-only pages, not logins; a share can't be limited to some people yet.
- Boards are not synced between computers: copy the `~/.buildplan` folder to move them.
- Four views, Kanban, Gantt, Dashboard and Plan, fixed: no second Kanban or Dashboard, no List. A touch screen may not drag a tab, depending on the browser: the order can always be set on a computer, and it holds everywhere. The Gantt draws no lines between the cards that wait for each other.
- A Document view, a phase label, a Document's Prices or a board's description is read only by the version that brought it and later: a Buildplan from before it (or an MCP server started from an older copy) refuses that workspace's file until it is updated.
- Client comments: only on online shares; a minute or two each way (the reply rides the next push of the share); anyone with the link reads the thread and can comment under any name (the name is what they typed); "Opened by the client" counts any visit, yours too; a comment deleted on the card stays on the page; a comment on a card deleted since is dropped; the caps above apply. They live in a free Supabase project shared with another demo, in a schema of their own.
- A share link (Copy link) is a copy made when it was sent: it does not follow the board. An online share does, but only while Buildplan runs on this computer, a minute or two behind, and anyone with its link can open it (no accounts, no list of people).
- The plan's payment moments and warranty text are fixed (English and Italian); the plan is English or Italian; the Gantt, board and Dashboard pages are in English, like the app.
- An archive or a change to several cards comes back with Undo for 8 seconds, then by hand (Restore, or the change again); a card deleted for good, a checklist or a label comes back with Undo for 8 seconds only; deleting a board, a workspace, a column, a comment or a file cannot be undone (the dialog says so).
- The chat needs Claude Code on this computer; a static copy of the app (no local server) shows the boards' menu but keeps no boards.
- Agents connect over stdio on this computer only: ChatGPT, which needs a server on the web, cannot. An agent is known by the name its client sends, which the client chooses: a client that sends another's name is shown as that agent. "Connected" means it has started the server at least once, not that it is running now.

## Scripts

```bash
npm run dev        # the app with Claude, http://localhost:4327
npm run check      # tests (node --test)
npm run build      # type check + static build in dist/
npm run preview    # serve the build, Claude included
node server/mcp.ts # the MCP server over stdio (Claude Code starts it for you)
```

## Credits

[React](https://react.dev) (MIT), [Vite](https://vite.dev) (MIT), [Lucide](https://lucide.dev) icons (ISC), [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (Apache-2.0), [Zod](https://zod.dev) (MIT), Inter and JetBrains Mono (SIL Open Font License). The agents' marks are paths from [Simple Icons](https://simpleicons.org) (CC0; OpenAI's from simple-icons 15, the last release that had it), shown only to say which agent wrote what; each is its owner's trademark: Claude belongs to Anthropic, OpenAI, Codex and ChatGPT to OpenAI, Gemini to Google, Cursor to Anysphere, GitHub Copilot to GitHub, Windsurf to its owner.

## License

GNU AGPL 3.0: anyone who shares a changed copy, or runs one for others as a website or service, must publish its full source under the same license. Made by Alessio D'Aleo.
