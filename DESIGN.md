---
name: Buildplan
description: A black kanban for client software builds, from the plan to delivery, with Claude beside it.
colors:
  canvas-black: "#0e0e0e"
  panel-black: "#131313"
  card-charcoal: "#161616"
  raised-graphite: "#1b1b1b"
  hover-graphite: "#222222"
  column-edge: "#1c1c1c"
  hairline: "#262626"
  hairline-strong: "#343434"
  dot-grey: "#1b1b1b"
  ink-faint: "#5a5a5a"
  ink-muted: "#8a8a8a"
  chalk: "#ececec"
  focus-white: "#e6e6e6"
  ok-green: "#4ade80"
  switch-green: "#3fbf7f"
  error-red: "#ef6461"
  danger-rose: "#f28b8b"
  mask: "rgba(15, 15, 15, 0.72)"
  column-ricevuto: "#6b7280"
  column-in-coda: "#94a3b8"
  column-in-corso: "#3b82f6"
  column-serve-feedback: "#f59e0b"
  column-staging: "#0ea5e9"
  column-da-rilasciare: "#14b8a6"
  column-in-produzione: "#22c55e"
  column-in-attesa: "#78716c"
  label-bassa: "#3b82f6"
  label-media: "#f59e0b"
  label-alta: "#ef4444"
  label-feature: "#0ea5e9"
  label-modifica: "#d97706"
  label-incidente: "#dc2626"
  label-ricerca: "#6b7280"
  chart-blue: "#338ced"
  chart-orange: "#e76624"
  chart-teal: "#00a888"
  chart-gold: "#d28e05"
  chart-pink: "#e24d8b"
  chart-green: "#0aac23"
  chart-overdue: "#eb6263"
  chart-none: "#5e5e5e"
  proposal-bg: "#0f0f0f"
  proposal-surface: "#171717"
  proposal-muted: "#9a9a9a"
  print-text: "#111111"
  print-muted: "#555555"
typography:
  proposal-title: { fontFamily: "Inter Variable, system-ui, sans-serif", fontSize: "36px", fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.03em" }
  figure: { fontFamily: "Inter Variable, system-ui, sans-serif", fontSize: "34px", fontWeight: 650, lineHeight: 1.1, letterSpacing: "-0.02em" }
  headline: { fontFamily: "Inter Variable, system-ui, sans-serif", fontSize: "22px", fontWeight: 700, lineHeight: 1.25, letterSpacing: "-0.015em" }
  board-title: { fontFamily: "Inter Variable, system-ui, sans-serif", fontSize: "18px", fontWeight: 650, letterSpacing: "-0.01em" }
  card-title: { fontFamily: "Inter Variable, system-ui, sans-serif", fontSize: "13.5px", fontWeight: 600, lineHeight: 1.4 }
  body: { fontFamily: "Inter Variable, system-ui, sans-serif", fontSize: "14px", fontWeight: 400, lineHeight: 1.45 }
  body-small: { fontFamily: "Inter Variable, system-ui, sans-serif", fontSize: "12.5px", fontWeight: 400, lineHeight: 1.45 }
  column-label: { fontFamily: "JetBrains Mono Variable, ui-monospace, monospace", fontSize: "11.5px", fontWeight: 600, letterSpacing: "0.07em" }
  label: { fontFamily: "JetBrains Mono Variable, ui-monospace, monospace", fontSize: "11px", fontWeight: 500, letterSpacing: "0.07em" }
  menu-label: { fontFamily: "JetBrains Mono Variable, ui-monospace, monospace", fontSize: "10.5px", fontWeight: 500, letterSpacing: "0.08em" }
  meta: { fontFamily: "JetBrains Mono Variable, ui-monospace, monospace", fontSize: "11.5px", fontWeight: 500 }
rounded: { xs: "6px", sm: "8px", md: "10px", lg: "12px", xl: "14px", window: "16px", full: "999px" }
spacing: { hair: "2px", xs: "4px", sm: "6px", md: "8px", lg: "12px", xl: "16px", board: "24px" }
components:
  button-primary: { backgroundColor: "{colors.chalk}", textColor: "{colors.canvas-black}", rounded: "{rounded.sm}", padding: "0 11px", height: "32px" }
  button-ghost: { backgroundColor: "transparent", textColor: "{colors.chalk}", rounded: "{rounded.sm}", padding: "0 11px", height: "32px" }
  button-ghost-hover: { backgroundColor: "{colors.hover-graphite}" }
  segmented-views: { backgroundColor: "{colors.raised-graphite}", textColor: "{colors.ink-muted}", rounded: "{rounded.md}", padding: "3px" }
  segmented-views-on: { backgroundColor: "{colors.hover-graphite}", textColor: "{colors.chalk}" }
  kanban-column: { backgroundColor: "{colors.panel-black}", rounded: "{rounded.xl}", padding: "4px 6px 8px", width: "280px" }
  kanban-card: { backgroundColor: "{colors.card-charcoal}", textColor: "{colors.chalk}", typography: "{typography.card-title}", rounded: "{rounded.lg}", padding: "12px 12px 12px 13px" }
  label-chip: { rounded: "6px", padding: "0 8px 0 7px", height: "22px" }
  count-pill: { backgroundColor: "{colors.hover-graphite}", textColor: "{colors.ink-muted}", rounded: "{rounded.full}", height: "20px" }
  input-field: { backgroundColor: "{colors.raised-graphite}", textColor: "{colors.chalk}", rounded: "{rounded.sm}", height: "34px", padding: "0 10px" }
  popover: { backgroundColor: "{colors.card-charcoal}", rounded: "{rounded.xl}", padding: "10px", width: "360px" }
  card-window: { backgroundColor: "{colors.card-charcoal}", rounded: "{rounded.window}", width: "1000px" }
  dashboard-tile: { backgroundColor: "{colors.panel-black}", rounded: "{rounded.xl}", padding: "12px 14px 16px 16px" }
  chat-panel: { backgroundColor: "{colors.panel-black}", textColor: "{colors.chalk}", width: "380px" }
  toast: { backgroundColor: "{colors.chalk}", textColor: "{colors.canvas-black}", rounded: "{rounded.md}", padding: "9px 16px" }
---

# Design System: Buildplan

## Overview

**Creative North Star: "The Night Workbench"**

Buildplan is a local kanban for client software builds, Funnelplan's sibling in the same black. The board is near-black paper ruled with a faint dot grid; columns are calm surfaces one shade up, cards one shade up again, all flat and split by hairlines. The chrome exists to frame the cards: white type, one bright thing at a time, colour only where it says something (a column, a label, a chart series, done, late).

It keeps Funnelplan's look whole: same tokens, same Inter and JetBrains Mono, same buttons, menus and focus ring. It rejects the same things: no purple, no theme toggle (black only), no glossy gradients or glows, no boxes inside boxes, no default browser scrollbars.

**Key Characteristics:**
- Black only. The one light surface is the client proposal, and only when printed.
- Depth by shade (#0e0e0e, #131313, #161616, #1b1b1b, #222222) and 1px hairlines; shadows only on what floats.
- Cards on the board are a fixed width: the column is 280px and a card fills it; a title wraps to three lines at most and never widens the card.
- Mono for counts, keys, column names and section labels; Inter for everything people read and write.
- Readable text is Ink Muted (#8a8a8a) or brighter; Ink Faint (#5a5a5a) is decoration only.

## Colors

### Neutral
- **Canvas Black** (#0e0e0e): the page, the top bar, the board under the dot grid.
- **Panel Black** (#131313): Kanban columns, Dashboard tiles, the card window's properties column, the chat thread. Columns and tiles take a **Column Edge** (#1c1c1c) border, quieter than a hairline.
- **Card Charcoal** (#161616): cards, popovers, menus, dialogs, the card window, the Share dialog, the Chat pill.
- **Raised Graphite** (#1b1b1b): inputs, the description and comment fields, segmented tracks, keys, an open card on the board.
- **Hover Graphite** (#222222): hover on ghost buttons and menu rows, the active segment, count pills, the checklist bar track.
- **Hairline** (#262626) and **Hairline Strong** (#343434): every border and divider; strong for hover, focus, floating panels and dashed "add" outlines.
- **Dot Grey** (#1b1b1b): the board's dots, 1px every 24px.
- **Ink Muted** (#8a8a8a, about 5:1 on cards): meta, counts, hints, placeholders, section labels. **Ink Faint** (#5a5a5a): the breadcrumb slash, a drag grip at rest, a disabled menu row, strikethrough lines. Never text someone has to read.
- **Chalk** (#ececec): all primary text, the primary button, the send button, the toast. **Focus White** (#e6e6e6): the 2px focus ring, 2px out.
- **Mask** (rgba(15,15,15,0.72)): behind the card menu button on a cover, and the "Drop to attach" overlay.

### Status
- **OK Green** (#4ade80): done. A finished checklist count and its progress bar, a ticked box, "Copied", the connected-to-Claude dot, "sent" in Share.
- **Switch Green** (#3fbf7f): a switch that is on.
- **Danger Rose** (#f28b8b): delete actions, a late checklist item and its date, the late count on a card, errors in the board menu.
- **Error Red** (#ef6461): a chat error, Claude not reachable.

### Columns and labels (src/model.ts)
Colour here is data the person picks, shown as an 8px dot or a tinted pill, never as a fill behind text.
- **Default columns** (`DEFAULT_COLUMNS`): Ricevuto #6b7280, In coda #94a3b8, In corso #3b82f6, Serve feedback #f59e0b, Staging #0ea5e9, Da rilasciare #14b8a6, In produzione #22c55e, In attesa #78716c. New columns cycle `COLUMN_COLORS`.
- **Default labels** (`DEFAULT_LABELS`): priority Bassa #3b82f6, Media #f59e0b, Alta #ef4444; type Feature #0ea5e9, Modifica #d97706, Incidente #dc2626, Ricerca #6b7280.
- **Workspaces** cycle `WORKSPACE_COLORS` (the same blues, greens, ambers, teals and reds).
- **Label colours** (`LABEL_COLORS`), the only ones a label takes: Grey #6b7280, Slate #94a3b8, Stone #78716c, Blue #3b82f6, Sky #0ea5e9, Teal #14b8a6, Green #22c55e, Amber #f59e0b, Orange #d97706, Red #ef4444, Crimson #dc2626, Pink #e24d8b. As a pill each reads at 6.4:1 or more on every surface. A colour from an older file is kept until changed.
- A label pill is the colour mixed 20% into Card Charcoal with text at 55% colour toward white (`color-mix(in oklab, …)`), so any picked hue stays readable.

### Charts (src/dashboard.ts)
People and due weeks use the dataviz dark categorical slots, violet and red left out: #338ced, #e76624, #00a888, #d28e05, #e24d8b, #0aac23. Due weeks: Overdue #eb6263, This week #338ced, Next week #00a888, Later #d28e05. Nothing (no priority, nobody, no due date) is #5e5e5e. The progress meter is #338ced on a 22% tint of it.

### Proposal
On screen the proposal keeps Buildplan's black on its own scale: background #0f0f0f, surface #171717, raised #1f1f1f, line #2b2b2b, strong line #3a3a3a, text #ececec, muted #9a9a9a, Gantt bars #ececec. Printed it turns black on white: text #111, muted #555, surface #f4f4f4, line #d9d9d9, bars #222, tags at 45% colour toward the text (4.5:1 on light tints).

### Named Rules
**The No Purple Rule.** Purple is banned everywhere: no column, label, workspace or chart colour is violet. The one foreign hue is Claude's own mark (#D97757), drawn as the brand's logo.

**The Colour Is Data Rule.** Green means done or on, rose means late or destructive, red means broken. Every other colour belongs to a column, a label, a workspace or a chart series the person can read in words beside it. If it carries none of these, it is grey.

**The Black Only Rule.** No light theme and no theme switch. The proposal is the one surface that prints light, because paper is white.

## Typography

**Body Font:** Inter Variable (fallback system-ui, sans-serif): every name, title, description and comment.
**Label / Mono Font:** JetBrains Mono Variable (fallback ui-monospace, monospace): counts, totals, keys, column names, section headings, dates in the Gantt axis.

### Hierarchy
- **Proposal Title** (700, 36px, 1.1, -0.03em; 28px on a phone): the proposal's h1.
- **Figure** (650, 34px, -0.02em): a Dashboard total or progress share.
- **Headline** (700, 22px, 1.25, -0.015em): the open card's title in its window; proposal section titles.
- **Start title** (700, 24px, -0.02em): the start screen's one line.
- **Board Title** (650, 18px, -0.01em): the board's name above the Kanban and the Dashboard. Dialog titles are 17 to 18px.
- **Card Title** (600, 13.5px, 1.4): a card on the board, three lines at most.
- **Body** (400, 14px, 1.45): base text. Fields, comments and chat text are 13.5px at 1.55.
- **Body Small** (12.5px): hints, menu descriptions, activity lines.
- **Column Label** (mono 600, 11.5px, uppercase, 0.07em): column names, Dashboard tile titles.
- **Label** (mono 500, 11px, uppercase, 0.07em): section headings in the card window (Description, Checklists, Activity), the card window's column crumb.
- **Menu Label** (mono 500, 10.5px, uppercase, 0.08em): group labels in popovers and pickers.
- **Meta** (mono 500, 11 to 11.5px): counts, totals, the board total, chat timing.

## Layout

A full-height shell: a 54px top bar on a three-column grid (board menu left, view tabs centred, Display and Share right; the views give way to the sides), the board filling the rest, and the 380px chat panel docked right when open. Under 720px the bar wraps to two rows (views full width below); under 640px the chat is a sheet over the board and every small control gets an invisible 40px hit box.

- **Kanban:** a head (board title and mono total, 18px 24px 2px), then columns side by side, 16px apart, 24px from the edges, scrolling sideways; each column scrolls its own cards, 8px apart. On a phone columns snap.
- **Dashboard:** the head with the filter bar, then a grid of tiles at least 340px wide, 236px tall, 16px apart, with 96px clear at the foot for the Chat pill. Under 520px, one column.
- **Card window:** up to 1000px wide, 48px off the window edges; a main column (padding 20px 28px 32px 24px, sections 24px apart) and a 272px properties column on Panel Black. Under 760px the properties come right under the title.
- **Share:** up to 1240px, full height less 32px; a 320px column (what to send, its options, who can open it, the outputs pinned at its foot), then the page as the client sees it. Under 760px, stacked, the outputs sticky at the bottom.
- **A view's bar:** one row under the top bar in every view, at least 56px, 10px 24px, a hairline under it: the board's name (18px 650) and a mono count or delivery at the left, the view's controls (28px) at the right, an (i) for how the view works. Under 720px the controls take their own row.

Spacing runs on small steps: 2px inside segmented tracks, 6 to 8px between chips and buttons, 10 to 12px inside cards and lists, 14 to 16px between columns, tiles and panel sections, 24px at the board's sides.

## Elevation & Depth

Flat and tonal. Surfaces step up by shade and are separated by hairlines. Columns, cards and tiles carry no shadow.

**Shadow Vocabulary**
- **Menu** (`0 24px 60px rgba(0,0,0,0.55)`): popovers, the card and column menu, the tag picker, the card window, the Share dialog.
- **Dialog** (`0 24px 60px rgba(0,0,0,0.45)`): confirm and delete dialogs.
- **Pill** (`0 12px 40px rgba(0,0,0,0.35)`): the Chat pill.
- **Toast** (`0 1px 0 rgba(255,255,255,0.03) inset, 0 8px 24px rgba(0,0,0,0.35)`).
- Backdrops: black at 50% for dialogs, 62% for the card window and Share.

**The Flat Card Rule.** A card, column or tile never gets a drop shadow, gradient or glow. An open card is told apart by a Raised Graphite fill and an Ink Muted border; a dragged one fades to 35%.

## Shapes

Softly rounded rectangles, tighter as things get smaller: 6px on keys, tiny badges and label chips, 7px on segments and small icon buttons, 8px on buttons, inputs and menu rows, 10px on segmented tracks, text fields, comments and the toast, 12px on cards, checklists, menus and the proposal's boxes, 14px on columns, tiles and popovers, 16px on the card window, dialogs and Share. Count pills, the Chat pill, avatars and switches are fully round. Column and label dots are 8px circles; a workspace dot is a 9px square with 3px corners.

Borders are 1px hairlines. Dashed means "not yet" or "add here": the new column button, the add-tile tile, the tag "+", the add-item field, an empty column a card is dragged over, a queued chat message, the person's own phases in the proposal's Gantt.

## Components

### Buttons
- **Primary:** Chalk fill, Canvas Black text, 8px radius, 32px high (28px small), weight 550; hover drops to 88% opacity. In a delete dialog it is Danger Rose.
- **Ghost:** transparent, Chalk text, 32px; hover fills Hover Graphite. Small ghost is 26px with Ink Muted text that brightens on hover; icon ghost is a 32px square (24px small). Danger ghost is Danger Rose.
- **Send:** 36px Chalk square, 11px radius; round at 34px in the Chat pill and at 30px in the card's comment box.
- Disabled: 45% opacity. Focus: 2px #e6e6e6 outline, 2px offset, on every control.

### Segmented controls
A Raised Graphite track with a hairline and a 3px inset; the active segment fills Hover Graphite with an inset Hairline Strong ring and Chalk text, the rest Ink Muted. Used for the view tabs (the four views, Kanban, Gantt, Dashboard and Plan, 30px), and the chat panel's tab.

### Switch
34 x 20px, Hairline Strong track, a 14px Chalk knob; on, the track is Switch Green and the knob Canvas Black.

### Top bar
Left: the 32px brand mark, then the board menu trigger reading "workspace / board" (workspace in Ink Muted, the slash Ink Faint), ellipsed when long. Centre: the four view tabs, nothing beside them: dragged to another place (the tab fades, a 2px Chalk line marks where it lands) or moved with Alt + arrows. The track is never narrower than the four; under 340px they show their names without icons. Right: **Display** (a popover holding the keys as `kbd` chips beside their action in Ink Muted) and **Share** (a ghost button with a link icon, disabled until a board is open).

### Board menu
A 360px popover. Workspaces as groups: a 9px colour square and the name in mono caps Ink Muted, its boards indented 17px under it, then "New board" in Ink Muted. A row is 13.5px 600; the open board's row is Hover Graphite with an inset Hairline Strong ring and a mono "OPEN" tag. Each row ends in a 28px "more" button whose menu opens inside the row under a hairline (rename, price, delete in Danger Rose). A workspace's price opens the same way: two 32px fields, what the payments make, Cancel and Save. Names edit where they stand. The list scrolls inside the menu with a soft fade at the edge that has more.

### Kanban column
280px, Panel Black, a Column Edge border, 14px radius. Head 34px: an 8px colour dot, the name in Column Label caps (edited in place), a mono count pill (Hover Graphite, 20px), and a 26px "more" button at the right. At the foot, "Add card" as a quiet 34px row; at the end of the board, "Add column" with a dashed Hairline Strong border.

### Kanban card (signature component)
Card Charcoal, 1px Hairline (Hairline Strong on hover), 12px radius, padding 12px 12px 12px 13px, rows 8px apart, fills its fixed column width. Top to bottom, a row with nothing to say is not drawn:
1. **Cover:** the card's chosen image across the top, 132px high, cropped to fit, rounded 11px at the top.
2. **Number:** the card's number on its board ("AP-2"), mono 500 11px Ink Muted, 4px over the title (phase 21).
3. **Title:** Card Title, three lines at most, 24px clear on the right for the "more" button, which shows on hover or focus (always on touch).
4. **Labels:** 22px chips (24px in the card window), 6px radius, 12px 550 in Chalk (AA on every tint), a 6px dot of the colour, the colour at 14% for the fill and 32% for a hairline; phase, priority, type, other; 5px apart. The shared pages draw the same chip on their sheet.
5. **Due:** 12px Ink Muted.
6. **Counts**, what the card holds: mono 11.5px Ink Muted, icon and figure, 12px apart, each with a tooltip and a label for a screen reader: a lines icon alone when it has a description, comments, attachments, checklist done / total (OK Green when all done, Danger Rose when an item is late); at the right end, the agents that worked on the card: up to three 11px marks in 18px Hover Graphite rounds, overlapping 4px, all Ink Muted (Claude too), then a mono "+N"; named once for a screen reader ("Agents: Codex, Claude").

Dragging: the card fades to 35%; a 3px Chalk line drawn outside the cards marks where it lands; an empty column shows a dashed Ink Muted outline. The card and column menu is a 232px popover with 32px rows, colour dots for columns, a Move select, and Delete in Danger Rose.

### Card window
A browser dialog over the dimmed board. Head: the card's number (mono 11.5px Ink Muted, a hairline after it), the column crumb (dot and name in mono caps) and close. Main column:
- **Title:** Headline, borderless, grows with its text. **Tags** right under it: 24px pills, with a dashed round "+" that opens the label picker (below).
- **Description:** read as formatted text; a click edits it in a Raised Graphite field (10px radius, min 96px).
- **Attachments:** a row per file: a 64 x 48 thumbnail (the image, or its extension in mono caps), the name (13px 600), size, when and who in 12px Ink Muted, and its actions; the cover is marked with a mono "COVER" pill. A file dragged over the window shows a dashed "Drop to attach" frame.
- **Checklists:** each a Card Charcoal box with a hairline, 12px radius: a grip, the title (13.5px 600, edited in place), done / total in mono, hide checked, then a 4px progress bar (OK Green on Hover Graphite). Items are rows with a grip (Ink Faint, shown on hover), a 15px tick, the text (13px; done is Ink Muted and struck through), an optional date and person. Late items turn their date Danger Rose with a mono "LATE" tag. Rows and lists drag, a 2px Chalk line marking where they land. "Add an item" is a dashed 32px field.
- **Activity** (phase 21, on Kan's model): the heading, then at its right two small ghost toggles, **Comments only** (pressed: Hover Graphite and a Hairline Strong ring) and the order (**Oldest first** / **Newest first**, kept in the browser). One timeline: each change a 24px Raised Graphite round with a Hairline Strong border and a 12px Ink Muted icon of its kind (plus made, pencil title or description, arrows a move, tag labels, clock hours, calendar due date, person who, list checklist, paperclip files, archive, link waits), «who what · when» in 12.5px Ink Muted with the name in Chalk and the full date on hover; each comment a Raised Graphite box (12px radius, hairline) beside its author's 28px round initial, «name · when», edited, and Edit and Delete for your own at the head's right (the head wraps before it shortens the name). A 1px Hairline Strong line joins the rounds, 4px short of each. An agent's change or comment shows its 13 to 15px mark in the round, in Chalk (Claude in #D97757), the agent and its maker on hover. The comment box: a 14px-radius Raised Graphite box, the field borderless inside it («Add comment…»), its foot «As» and the name underlined, the key hint, and the round 30px Chalk send at the right; the focus ring goes on the box. Oldest first puts it under the timeline, newest first above.

Properties column (272px, Panel Black): labelled 34px fields stacked 14px apart (Column, Due date, Who, Hours and Days side by side, Waits for as chips that open the card), then at the foot the created line and Delete in Danger Rose.

### Labels (Labels.tsx)
The label picker (`LabelList`, 256px, the same in the card menu, quick edit, the selection bar and the card window) and the board menu's Labels list. On top, "On this card" in Menu Label caps and the picked labels as the card's chips. With more than eight labels, a 32px find field. Each group's head in Menu Label caps in Chalk, sticky while its labels scroll, with "pick one" or "pick any" in Ink Muted at the right. 34px rows: a 16px radio (pick one) or checkbox (pick any), outlined in Ink Muted, filled Chalk when picked; then the name with a 7px dot of its colour, one line with an ellipsis. A picked name is a chip at 24% of its colour with a 55% hairline, bold. A count ("2/3") for a label only some of the cards have. In the card menu, at the screen's edge, the list scrolls on its own and shrinks first, so Move to and Archive stay in view; New label is sticky at the card window picker's foot. On a phone the picker is up to 360px wide. The board menu's rows show the card count, the card window's a 24px pencil on hover or focus (always on touch). The pencil opens a form in place on Raised Graphite: name and group on one row (32px), the twelve colours as 26px round swatches (the picked one ringed in Chalk), a preview pill as the card shows it with "On N cards", then Delete (Danger Rose ghost), Cancel and Save. The form scrolls itself into view when it opens. "New label" is a quiet row at the foot.

### Gantt (GanttView.tsx)
A head (board title, Start date field, the delivery in mono Ink Muted, the drag hint, the "N without days" chip), then a sticky mono date axis (Mondays) and rows: a 260px title column and the track. Phase headers in Column Label caps with their dot and dates. Bars are 18px, in parts of 4px radius, one per calendar month, 2px apart, in the phase colour mixed 15% toward white (Chalk with no phase; 5.2:1 at least on Canvas Black). **Colour means done**: a done card's parts are filled with it; a card to do is a 1.5px solid outline of it, empty inside; a card in progress is filled up to the Today line, the rest outlined (half filled when it is in the column of work under way with dates that do not hold today). The client's cards (no hours) are a 1.5px dashed Ink Muted outline, done or not; done, filled with Ink Muted at 70% on Canvas Black (3.1:1). Weekends are a 2.5% white wash; Today is a dashed Ink Muted line with a Chalk "Today" pill in the axis. Dragging a bar's right end (12px grip, ew-resize) shows a Chalk readout pill "7 days". Under 640px: no chart, a list of titles with their dates in mono. **Hours, always on**: each part holds a mono 600 11px figure ("7.7 h"), Chalk on an outline and Canvas Black on a fill (Chalk on the client's grey fill, 5.3:1), drawn in both so it reads across the edge of a bar in progress, hidden when the month is under 30px; each month over its calendar days within the bar; an approximation says ≈ in its figure and has no tone of its own; "no hours" in mono Ink Muted beside a bar not begun with none; a Hairline Strong line where each month starts; a totals row at the foot (Column Label caps, each month's total in mono 600 12px Chalk with its month in Ink Muted, a Hairline Strong rule at its left). The legend under the chart, 12.5px Ink Muted with 18 x 10px swatches in Ink Muted: Done (filled), To do (outline), In progress (half filled), The client's (dashed), then what ≈ means. Under 640px each line starts with the state in mono 600: "done" with a tick and "in progress" in Chalk, "to do" in Ink Muted. No blue scale: the hours are never a colour.

### Document (Plan.tsx)
The plan is drawn on the proposal's sheet (`.pp`, proposal.css) as `.pd`: head with the description at 17px in the text ink and four figures (Start, Delivery, Phases, Activities); a timeline of one bar per phase in its colour on the proposal's Gantt track; milestones as hairline rows (the date in mono muted at 180px, the title 600, a mono DELIVERY tag on the last); phases as numbered 17px headings with their dot and dates; activities as rows (title 600, the description's first paragraph in muted, "N working days, from … to …", steps under a mono STEPS label); the client's activities and the open questions after; the price and payments as the proposal's (numbered rows, the boxed total, payment rows, terms) only with Prices on; next steps last, each with a 2px rule at its left, Chalk when in progress. In the app the view's bar above it holds Start, English / Italiano (segmented; EN / IT on a phone) and the Prices switch (€ on a phone); the description, titles, texts, hours and days are quiet fields that show a box on hover and the focus ring on focus; "Add activity" is a dashed 30px button opening a row of fields. Printed and downloaded, it is the proposal's black on white, with no field, in block flow so no heading ends a page.

### Dashboard
- **Filter chips:** 28px popover triggers on Panel Black with a Column Edge border, Ink Muted; set, Chalk with a Hairline Strong border and a mono count badge. Their 240px panel lists checkboxes with colour dots (Labels under Priority, Type, Phase, Other headings).
- **The filter bar** (the Kanban, the Gantt and the Dashboard, the same everywhere, at the right edge of the view's bar): a 28px search field, the Labels, People, Due and Columns chips each with its icon, then Clear, which keeps its place while hidden. Under 720px it takes its own rows: the field and Clear, then the four chips (8px padding); each menu opens under the bar, as wide as it.
- **Tiles:** Panel Black, Column Edge border, 14px radius. Head: the title in Column Label caps, a 28px menu (kind as a 4-way picker: donut, bars, total, progress; the field to group by). "Add tile" is a dashed tile at the end of the grid.
- **Donut:** thin ring, 2px of tile between slices, the total in its centre (650 15px), the legend beside it: an 8px swatch, the name in Chalk, the value in mono, the share in mono Ink Muted, 24px rows; the hovered slice's row fills Hover Graphite.
- **Bars:** a label column (34%), a 10px bar with a 4px round end, the value at the right in mono.
- **Total and progress:** the Figure, a 13px Ink Muted caption, and for progress an 8px round meter.
Text is always in the text inks, never in the series colour.

### Share and the proposal
A browser dialog: a 320px side (title, "What to send" as four 44px rows with an 18px tick box at the right, Chalk when ticked; the start date, the plan's language and Prices switch, notes in a Raised Graphite box, then the actions as 36px buttons: Download PDF, Download page, Snapshot link) beside the preview on #0f0f0f. Several views (`.pb`, proposal.css): a sticky row of 36px tabs over the sheets on #0f0f0f with a hairline under it, the open tab #1f1f1f with a #3a3a3a border and Chalk text, the others #9a9a9a; radios and CSS only, so the downloaded page switches too; printed, no tabs and each view from a new page. The proposal below is drawn only for links and online shares made before it left Share (phase 15). The proposal (Proposal.tsx, proposal.css) is one sheet under `.pp`, 880px max, used whole in the preview, the downloaded page and the `#proposal=` link page (with a sticky bar and a 40px Chalk print button).
- **Head:** the title (Proposal Title), meta in muted, then four figures in a hairline grid (Prezzo, Ore di lavoro, Inizio, Consegna).
- **Sections** 36px apart: Le fasi (numbered rows, hours and euro right-aligned, a total row), Tempi (a Gantt: a label and a Chalk bar per card on a 22px track, the client's own phases dashed, a mono date axis; in a Gantt share a bar not done is a 1.5px solid outline of its colour, the client's own done dashed with a muted fill, and the legend says Done and To do), Prezzo e pagamenti (the price at 26px in a boxed strip, payment rows, terms), La board (columns read-only with tinted tags).
- **Print:** A4, 16mm by 15mm margins, black on white, the board section from a new page, rows never split, nothing of the app.
The Italian client copy uses no em dash.

### Chat panel and pill
The Chat pill: 46px, round, Card Charcoal, Hairline Strong border, the Pill shadow, 20px from the bottom right; Claude's mark, "Chat" and the `/` key. While Claude works with the panel closed it shows what it is doing in Ink Muted and a round Stop. The panel: a 380px column, Panel Black thread, a Card Charcoal tab row and foot. Your messages right-aligned in a Raised Graphite box (12px radius, 4px on the speaking corner); Claude's as formatted text beside its 16px mark, a caret while it streams, a mono timing line with Copy under a finished answer. Starters are full-width Raised Graphite buttons. The foot: the message field (grows to about six lines), the Claude switch (32px, a 7px status dot: OK Green connected, Error Red unreachable, Ink Faint off) and Send. New turns slide in 6px over 200ms.

### Agents panel (AgentsPanel.tsx)
From Display's "Agents" row (the connected agents' marks and "N connected"). A 620px dialog: a row per agent, 12px apart by hairlines: the mark in a 32px Raised Graphite square, the app (13.5px 600) over its maker (12px Ink Muted), and at the right the status in mono 11.5px: "Connected · last seen …" in Chalk after a 7px OK Green dot, or "Not connected" in Ink Muted. "How to connect" is a native disclosure; its line sits in a Raised Graphite box in mono with Copy, scrolling inside itself. ChatGPT has a sentence in its place. Under 600px the status goes under the name.

The marks (src/agentMarks.tsx, Simple Icons paths) are the text ink: OpenAI's brand colour is purple and Gemini's violet (The No Purple Rule), Cursor's, Copilot's and Windsurf's black on black. Claude keeps #D97757, the one foreign hue, except in the Kanban stack. An unknown agent is a Lucide bot. Never on a shared page.

### Dialogs and toast
Delete and confirm dialogs: 440px max, Card Charcoal, Hairline Strong, 16px radius, padding 22px; a Danger Rose icon in the title, the name in Chalk, the action button in Danger Rose. The toast: Chalk on Canvas Black, 13px, 10px radius, centred 96px above the foot (200px from the top on a phone).

### Start screen
Centred on the dot grid: the 24px title, one Ink Muted line, then two choices side by side (one column under 720px): Card Charcoal, hairline, 12px radius, padding 16px, an 18px Ink Muted icon, a 14px 600 name, a 12.5px Ink Muted line. Hover: Raised Graphite with a strong hairline.

## Do's and Don'ts

### Do:
- **Do** separate layers by shade (#0e0e0e, #131313, #161616, #1b1b1b, #222222) and 1px hairlines (#262626, #343434).
- **Do** keep every card on the board the column's fixed width, its title to three lines.
- **Do** show column, label and workspace colour as a dot or a tinted pill with its name in words.
- **Do** put counts, totals, keys and section labels in JetBrains Mono.
- **Do** keep readable text and placeholders at Ink Muted (#8a8a8a) or brighter.
- **Do** use the thin dark scrollbar (8px, #2e2e2e thumb, no arrows) everywhere.
- **Do** ask in an in-app dialog before deleting, never a browser box.
- **Do** honour reduced motion: every animation and transition switches off.
- **Do** print the proposal black on white, A4, and write its Italian copy without em dashes.

### Don't:
- **Don't** use purple anywhere: columns, labels, workspaces, charts or controls.
- **Don't** add a light theme or a theme toggle; Buildplan is black only, as Funnelplan is.
- **Don't** give cards, columns or tiles shadows, gradients or glows.
- **Don't** let a card grow wider than its column, or a long title or label push past the card.
- **Don't** use Ink Faint (#5a5a5a) for text someone has to read.
- **Don't** colour chart text in its series colour; text stays in the text inks.
- **Don't** nest boxes inside boxes in the card window or tiles.
