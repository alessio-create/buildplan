---
name: Buildplan
description: A dark drafting table for software builds, from the PRD to delivery, with Claude.
colors:
  canvas-black: "#0e0e0e"
  panel-black: "#131313"
  card-charcoal: "#161616"
  raised-graphite: "#1b1b1b"
  hover-graphite: "#222222"
  hairline: "#262626"
  hairline-strong: "#343434"
  dot-grey: "#1b1b1b"
  edge-grey: "#4a4a4a"
  ink-faint: "#5a5a5a"
  ink-muted: "#8a8a8a"
  chalk: "#ececec"
  selection-white: "#d6d6d6"
  written-green: "#4ade80"
  run-green: "#3fbf7f"
  leak-red: "#ef6461"
  danger-rose: "#f28b8b"
  decision-amber: "#e9b949"
  sticky-slate: "#e2e8f0"
  sticky-slate-ink: "#0f172a"
  sticky-red: "#fecaca"
  sticky-red-ink: "#7f1d1d"
  sticky-orange: "#fed7aa"
  sticky-orange-ink: "#7c2d12"
  sticky-amber: "#fde68a"
  sticky-amber-ink: "#78350f"
  sticky-green: "#bbf7d0"
  sticky-green-ink: "#14532d"
  sticky-sky: "#bae6fd"
  sticky-sky-ink: "#0c4a6e"
  sticky-violet: "#ddd6fe"
  sticky-violet-ink: "#4c1d95"
  sticky-pink: "#fbcfe8"
  sticky-pink-ink: "#831843"
  accent-yellow: "#e9b949"
  accent-orange: "#f08a4b"
  accent-pink: "#ec6fb0"
  accent-blue: "#5b9dff"
  accent-green: "#3fbf7f"
  accent-red: "#ef6461"
  accent-gray: "#8b8b8b"
typography:
  display:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  feed-title:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.005em"
  body:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  body-small:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.07em"
  meta:
    fontFamily: "JetBrains Mono Variable, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1
rounded:
  xs: "5px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
  panel: "14px"
  full: "999px"
spacing:
  hair: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  panel: "20px"
components:
  button-primary:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.canvas-black}"
    rounded: "{rounded.md}"
    padding: "0 11px"
    height: "32px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    padding: "0 11px"
    height: "32px"
  button-ghost-hover:
    backgroundColor: "{colors.hover-graphite}"
  segmented-views:
    backgroundColor: "{colors.raised-graphite}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.lg}"
    padding: "3px"
  segmented-views-on:
    backgroundColor: "{colors.hover-graphite}"
    textColor: "{colors.chalk}"
  card-step:
    backgroundColor: "{colors.card-charcoal}"
    textColor: "{colors.chalk}"
    typography: "{typography.title}"
    rounded: "{rounded.xl}"
    padding: "14px 15px 12px"
    width: "264px"
  card-step-mini:
    backgroundColor: "{colors.card-charcoal}"
    rounded: "{rounded.xl}"
    padding: "10px 14px 10px 10px"
  status-chip:
    backgroundColor: "{colors.raised-graphite}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.meta}"
    rounded: "{rounded.sm}"
    padding: "0 8px"
    height: "22px"
  status-chip-written:
    textColor: "{colors.written-green}"
  input-field:
    backgroundColor: "{colors.raised-graphite}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.lg}"
    padding: "9px 11px"
  popover:
    backgroundColor: "{colors.card-charcoal}"
    rounded: "{rounded.panel}"
    padding: "10px"
    width: "360px"
  detail-panel:
    backgroundColor: "{colors.panel-black}"
    textColor: "{colors.chalk}"
    padding: "18px 20px"
    width: "380px"
---

# Design System: Buildplan

> Inherited whole from [Funnelplan](https://github.com/alessio-create/funnelplan): the same tokens, type, chrome and rules. The parts about maps, cards on a canvas and arrows describe Funnelplan; they give way to the boards section by section as the phases in [docs/plan.md](docs/plan.md) land.

## Overview

**Creative North Star: "The Night Blueprint"**

Funnelplan is a dark drafting table. The canvas is a sheet of near-black paper ruled with a fine dot grid, the cards are cut from one shade lighter, and the lines between them are drawn like a metro map, each in the colour of the card it leaves. The strategy is the drawing: every pixel of chrome exists to frame the map and then get out of its way. Color is not decoration here, it is information. A card's accent says what kind of touchpoint it is; green says something is written, running, or connected; red says a person leaks out or a link is broken.

The look borrows its restraint from floorplan, Figma and Higgsfield: flat surfaces separated by shade, hairline borders, white type, one bright thing at a time. The tool must stay fast to read at a glance and calm to work in for an hour. What it rejects is equally deliberate: no purple, no theme toggle (black only), no glossy gradients or glows on cards, no boxes nested inside boxes, no default grey browser scrollbars.

**Key Characteristics:**
- Near-black canvas with a fine dot grid; cards one tone lighter, flat, with a single hairline border.
- White is the selection and action color; a card's accent lives in its small icon chip and on the lines that leave it.
- Mono type for numbers, counts and labels; Inter for everything people read and write.
- Depth by shade, not shadow; shadows only on things that float above the canvas.
- Fixed cards: a card is the same at every zoom; it only gets smaller. Below 50% zoom, lane names and frame names float over the canvas at a fixed size (like frame names in Figma: 11px mono caps in Ink Muted, on the canvas colour, just above the top edge of what they name and never over a card) and arrow labels step aside. Text never leaves its card: titles wrap to three lines at most, a decision question to two, arrow labels to 24 characters; the full text lives in the panel and the hover preview.
- Every number says where it comes from: yours, a published source (a small tag that opens the figure) or an example in amber.
- A steady camera: the side panel never changes your zoom. Opened for a card or an arrow, the map stays where it is and slides only as far as it takes to bring that piece clear of the panel (24px of margin); closing the panel puts the view back, unless you moved it meanwhile. Opened for the chat or the overview, the view slides by half the panel, and only a map shown whole is fitted again, the way it was fitted. A card under a pointer that has not moved since the camera did opens no peek.

## Colors

A grey-scale studio lit by small, purposeful accents: seven card hues, one green for "done or live", one red for "lost or broken", amber for choices.

### Primary
- **Chalk** (#ececec): all primary text, the primary button fill, the send button, the toast. The one "bright" in the interface.
- **Selection White** (#d6d6d6): the border of a selected card or decision, with a faint white ring (3px at 7% white). Selection is never colored.

### Secondary
- **Written Green** (#4ade80): status only. A card's "N words" chip, the connected-to-Claude dot.
- **Run Green** (#3fbf7f): the simulation. Switches when on, the goal badge, the conversion number, the progress line.
- **Leak Red** (#ef6461): people dropping out in the simulation, high-severity health issues, disconnected Claude.
- **Decision Amber** (#e9b949): decisions (Yes/No diamonds), medium-severity issues, a number that is an example or carries a caution, and a forecast short of its target.
- **Danger Rose** (#f28b8b): destructive ghost buttons (delete).

### Tertiary
The card accents, one per kind of touchpoint, applied only as a 16% tint behind the icon chip (`color-mix(in oklab, accent 16%, card-charcoal)`) with the icon at 85% accent mixed toward white:
- **Accent Blue** (#5b9dff): ads, email, tasks.
- **Accent Pink** (#ec6fb0): social, community.
- **Accent Yellow** (#e9b949): pages, forms.
- **Accent Green** (#3fbf7f): start, booking, payment, the goal.
- **Accent Red** (#ef6461): calls.
- **Accent Orange** (#f08a4b): messages (DMs, WhatsApp, chat).
- **Accent Gray** (#8b8b8b): content, data, systems.

### Neutral
- **Canvas Black** (#0e0e0e): the page and canvas background, edge-label backgrounds.
- **Panel Black** (#131313): the detail panel body, a half step below cards so cards read as objects.
- **Card Charcoal** (#161616): cards, popovers, panel headers and footers, the Claude bar.
- **Raised Graphite** (#1b1b1b): inputs, status chips, segmented controls, comment boxes.
- **Hover Graphite** (#222222): hover fill on ghost buttons and menu rows, the active view.
- **Hairline** (#262626) and **Hairline Strong** (#343434): every border and divider; strong for hover, focus and floating panels.
- **Dot Grey** (#1b1b1b): canvas dots, 1px, 24px apart: barely there, so the columns read as calm surfaces over them. **Edge Grey** (#4a4a4a): the tree lines of the site board (an arrow takes the colour of its card, see Lines).
- **Ink Muted** (#8a8a8a, 5.2:1 on cards): descriptions, card meta, secondary labels, counters and placeholders. **Ink Faint** (#5a5a5a): decoration only (the breadcrumb slash, disabled hints), never text someone has to read.
- **Sticky pastels** (fill / ink): Slate #e2e8f0 / #0f172a, Red #fecaca / #7f1d1d, Orange #fed7aa / #7c2d12, Amber #fde68a / #78350f (the default), Green #bbf7d0 / #14532d, Sky #bae6fd / #0c4a6e, Violet #ddd6fe / #4c1d95, Pink #fbcfe8 / #831843. Free notes on the canvas, taken from Snail. They are the one light thing on the dark board, on purpose: a note is a thought stuck on the drawing, not part of it. Violet appears here only, as a note colour; the No Purple Rule still holds for every accent, card and control.

### Named Rules
**The No Purple Rule.** Purple is banned everywhere, accents included. Maps saved with a purple accent load as gray.

**The White Is Selection Rule.** A selected card, decision, edge or streaming field turns white-bordered, never accent-colored. Accent color never signals state: the hue of a line only says which card it leaves (or its answer, Yes or No), as the chip says a card's kind. What changes with state is the line's strength, muted at rest and full when its card is selected or it is pointed at, and a selected line is white like everything else that is selected.

**The Color Is Information Rule.** Green means written, running or connected; red means lost or broken; amber means a choice or an assumption to check. If a color does not carry one of those meanings or a card's kind, it is grey.

## Typography

**Body Font:** Inter Variable (fallback system-ui, sans-serif). Neutral and dense, it carries every name, description and piece of written content.
**Label / Mono Font:** JetBrains Mono Variable (fallback ui-monospace, monospace). Numbers, counts, step tags, keyboard keys, section labels and edge labels: anything that is a value rather than prose.

### Hierarchy
- **Display** (700, 34px, line-height 1, -0.03em): the health score number only.
- **Headline** (700, 22px, 1.25, -0.015em): the selected piece's title in the detail panel; map name in the overview.
- **Feed Title** (700, 22px, 1.25, -0.015em): the open step's title in the Feed, at the Headline's size, as the same step's title is in the panel.
- **Title** (600, 15px, 1.25): card titles, three lines at most, whole words (a word longer than the line breaks).
- **Body** (400, 14px, 1.45): base text, inputs, descriptions in panels.
- **Body Small** (400, 12.5px, 1.5): a card's hook (Chalk, 2 lines at most) and its description (Ink Muted, 1 line under a hook, 3 alone), comments, peek text.
- **Label** (mono 500, 11px, uppercase, 0.07em; 11px is the floor for any label or number): section headings in panels (Content, Comments); popover group labels at 10.5px, 0.08em.
- **Meta** (mono 500, 11px): status chips, step tags (`01`), comment counts, rates.

## Layout

A full-height app shell: a 54px top bar on a three-column grid (map menu left, views centered, output right; the right side keeps the width it needs and the views give way to it), the canvas filling the rest, a 380px right panel with two tabs, Step and Claude: it opens on Step when a step or an arrow is selected (decisions, lanes and notes never open it) and on Claude from the "Ask Claude" pill. The floating bar sits 20px above the bottom, centered on the visible canvas; nothing floats on the left, so no card is ever covered there. On the map, on the site board and in the Feed the pill sits 20px from the bottom right and steps aside while the panel shows the chat; in the Feed the panel holds the chat alone, since the step is already open in the middle. Under 640px the chat is a sheet over the whole board. Fits measure the floating bar and keep every card above it. The minimap hides below 720px window height; on it a lane is a 1px outline, as on the map, and a card a muted tint of its accent (42% into Raised Graphite), so it is never the brightest thing on the board.

Spacing runs on small steps: 2px between bar tools, 6 to 8px between chips and buttons, 10px inside cards and lists, 14px between panel sections, 20px panel side padding. The Feed is two panes: a 300px outline, then the open step as a centered reading column (max 760px). The Plan is a centered column too (max 840px), laid over the canvas so the map keeps its zoom behind it.

Cards are a fixed 264px wide (decisions 132px square); the layout engine lays them out left-to-right or top-to-bottom and pushes overlaps apart, so every card stays fully visible.

## Elevation & Depth

Flat and tonal. Surfaces step up by shade (Canvas Black, Panel Black, Card Charcoal, Raised Graphite, Hover Graphite) and are separated by hairline borders. Cards on the canvas carry no shadow at all.

Shadows exist only for things that float over the canvas:

**Shadow Vocabulary**
- **Menu** (`0 24px 60px rgba(0,0,0,0.55)`): popovers (map menu, Display, Export, the source of a number).
- **Peek** (`0 18px 44px rgba(0,0,0,0.55)`): the hover description and the touchpoints flyout.
- **Item bar** (`0 12px 32px rgba(0,0,0,0.45)`): the small bar over a picked decision, lane or note.
- **Bar** (`0 12px 40px rgba(0,0,0,0.35)`): the floating bar, the Claude bar and pill, the simulation bar.
- **Sticky** (`0 1px 2px rgba(0,0,0,.25), 0 6px 14px -8px rgba(0,0,0,.45)`): a sticky note, nearly flat, as in Snail.
- **Selection ring** (`0 0 0 3px rgba(255,255,255,0.07)`): a selected card or decision.

**The Flat Card Rule.** A card on the canvas never gets a drop shadow, gradient fill or glow. If it needs to stand out, it is selected (white border) or the path through it is lit. Sticky notes are not cards: they keep Snail's nearly flat Sticky shadow.

## Shapes

Softly rounded rectangles throughout, tighter as things get smaller: 5px on the channel logo badge, 6px on status chips, step tags and keys, 8px on buttons and icon chips (9px on the 32px card chip), 10px on inputs, tabs and comments, 12px on cards and the item bar, 14px on popovers, the floating bar and the hover peek, 3px on sticky notes (Snail's square, nearly sharp). Switches, avatars, the Ask Claude pill and the phone's folded tools button are fully round. Decisions are the one exception to the rectangle: a 45-degree rotated square with 12px corners.

Borders are always 1px hairlines; dashed borders mean "not yet": a "To write" chip, a lane, the empty preview in a peek.

## Components

### Buttons
Quiet by default, one loud action at most.
- **Primary:** Chalk fill, Canvas Black text, 8px radius, 32px high (28px small), weight 550. Hover drops to 88% opacity.
- **Ghost:** transparent, Chalk text, 32px; hover fills Hover Graphite. Small ghost is 26px with Ink Muted text that brightens on hover. Icon ghost is a 32px square.
- **Send:** 36px Chalk square, 11px radius, dark icon; hover goes pure white.
- Disabled: 45% opacity. Focus: 2px #e6e6e6 outline, 2px offset.

### Segmented controls (views, tabs)
A Raised Graphite track with a 3px inset; the active segment fills Hover Graphite with an inset Hairline Strong ring and Chalk text, the rest Ink Muted. Plan / Map / Feed / Simulate in the top bar; Step / Claude at the top of the right panel; Content / Flow / Numbers / Style under the step panel's header (the left and right arrows move between them); None / Yes / No on an arrow.

### Cards (signature component)
The step card is the product. 264px wide, Card Charcoal, 1px Hairline, 12px radius, padding 14px 15px 12px. Anatomy, top to bottom:
1. **Head row:** a 32px icon chip (accent tint), then the name block (Title, and a 12px Ink Muted kind line "Type · Platform"), then a mono step tag (`01`) with a hairline border. A channel (an ad, social or content card) is the channel itself: its Title is the channel's name, taken from its platform ("Instagram", "Meta"), and its kind line puts the traffic first, "Organic · Social" or "Paid · Ad".
2. **The hook and the description.** The hook is the step's real words, once they exist: Body Small in Chalk, two lines at most, cut with an ellipsis. An ad's headline; an email's subject; a page's or a form's first section headline; an organic channel's next post, its day in mono Ink Muted ("Tue 15") and then its title, from its calendar; for any other step, and where those are still empty, the first line of what is written (`cardHook` in `src/model.ts`). The description, the person's own line, follows on one Ink Muted line; with nothing written yet it stands alone, on three lines at most. On a channel the person's own label leads the description where it says more than the channel's name ("Instagram reels · Three reels a week"); it is never thrown away. A card shows only what the person typed or what is worked out from it: never a made-up word or figure.
3. **Structure** (a page or form): its section names on one mono line, cut with an ellipsis (the whole list is its tooltip). On a site's home that line ends with one quiet underlined link, "+4 standard", which opens the site board on the standard pages. Every site has the four (404, privacy, cookies, terms); the link shows once the site has a second page, or one of them was edited, so a page on its own stays clean.
4. **Budget line** (a paid channel, once a budget is typed): one 22px mono chip with a banknote icon, "€1,500 over 30 days" (the typed number, the plan's currency and window); with no budget typed there is no chip, never a made-up figure. The chip, a double-click and Enter open the Plan on that channel's row. A paid channel has no posts and no calendar; posts a map saved on a paid card stay in the file and are shown nowhere.
5. **Footer:** one line, never two. First where the step stands, as a 22px mono chip: "To write" (dashed: not yet), "40 words" (Written Green tint), "Done" for a ticked task. An organic channel stands by its posts, and its chip is the way into its calendar (so are a double-click and Enter on the card): "7 posts in plan" or "5 of 12 in plan" in Written Green as soon as a post goes out inside the plan's window, "0 of 3 in plan" or "No posts yet" dashed. Then, at the right, the facts as quiet marks, a 12px icon and a mono figure in Ink Muted with no box, each with a tooltip and a name: a person-plus and "Leads" where people leave their contact (the word gives way when the line is full), a bolt and how many things fire here (the list is the tooltip), a bubble and the comment count, and the rate once typed ("2% on"). They are notes, not states: grey. A press on a mark never drags the card.
6. **Latest comment:** only when there is one, as the last row: a Raised Graphite strip with an 18px avatar (Y for you, C for Claude), 2 lines max.

A row with nothing to say is not drawn: a goal is its head alone, an unwritten email its head and its footer. Every row has one height and every text is clamped, so a card is exactly as tall as `estimateHeight` (`src/flow.ts`) says before the browser measures it.

States: hover brightens the border to #3a3a3a; selected is a Selection White border plus the selection ring; done shows a filled check chip and a struck-through title. Pointed at or selected, a card shows its four dots and its "+" (Adding and connecting by hand, below). The **Start** card is a mini card: chip and title only. A **decision** is its number, its question and, once the person typed one, its Yes share in mono Ink Muted ("60% yes"): nothing else.

### Lines (the arrows)
A line is drawn like a line on a metro map: thick, flat, in the colour of the card it leaves, so a glance says where it comes from. An answer takes its own colour instead: Run Green for Yes, Leak Red for No.
- **At rest and lit.** At rest the colour is muted (62% of the accent mixed into #1a1a1a). It comes to full strength when its card is selected (the lines of the other cards drop to 25%) or when the line is pointed at. A selected line is white (#e6e6e6).
- **Weight.** 3px by default, 1 to 6px in Display, Lines. Everything on a line follows its weight, so nothing collides at 6px and nothing vanishes at 1px: the arrowhead (twice the weight plus 6 long and as wide: 12px at 3px), the ring, the dashes, the halo, the distance between two lines that run side by side (the weight plus 3) and between two arrows on one side of a card (one arrowhead). A lit, pointed-at or selected line is a fifth thicker.
- **Corners.** Right angles cut at 45 degrees, 10px before and after the corner. Never rounded.
- **Ring.** Where a line leaves its card: a small ring in the line's colour, filled with Canvas Black. The line starts from the middle of its ring.
- **Arrowhead.** A solid triangle where the line arrives, always attached: it sits on the last straight stretch, the line runs into its base, and the stretch into the card is long enough to hold it with at least 3px of straight line behind it. On a stretch too short for that the head shrinks; it never sits past a corner. Under 50% zoom heads grow 1.7 times and lines gain 1px, so direction still reads.
- **Gap from the card.** 0 to 10px (Display, Lines; 0 by default) between a card's edge and where the line starts and where its arrowhead ends.
- **Halo.** Under each line, a stroke in Canvas Black 3px wider than the line: at a crossing the upper line reads as passing over the other. Hidden in Simulate, where the dots travel on the lines.
- **Pointed at.** The line takes its full colour, rises above the others and shows its whole label, and the two cards it joins get a 1px Hairline Strong ring: far quieter than a selection, which is white with a 3px halo.
- **Loop back.** Dashed: square dashes (8 with 6 between at 3px), fitted to the line's length so it leaves its ring and runs into its arrowhead on a dash, never on a space.
- **Labels.** Mono, 10.5px, on a Card Charcoal tag in the middle of the longest straight stretch that holds it; 24 characters at most, the rest when the line is pointed at.
- **Where a line runs.** Never across a card, a decision or a sticky note: it passes 8px clear. Across a lane only if one of its two cards is in that lane (the card's middle is inside it), and not through the lane's title strip; any other lane it goes around. A frame (a site's, the organic or the paid channels') is no obstacle: a line crosses its outline and passes behind its tab. Where no such way exists, the line first crosses the title of its own lane, then a lane that is not its own, then takes the plain route. Lines that would share a stretch run side by side.
- **A site's tree lines** (below) are not arrows: no ring, no arrowhead, never thicker than they are at 3px. Under a weight of 3px they thin with it, down to 1px, so they stay quieter than the arrows.

### Sites on the map (one map)
Every page of a site is a step card on the journey map, joined to the ads and emails around it by ordinary arrows. Nothing about a site lives in a second place: the site board is a view of these same cards.
- **Outline.** A site of more than one page gets a frame: a quiet box behind its cards, 14px out at the sides and the bottom and 26px above: a solid 1px Hairline Strong border, 18px radius, a 2% white fill. Solid on purpose: a lane is dashed because it is drawn by hand; a site is structure. It is never picked, dragged or stored: it is drawn from where the cards are, and it catches no click. Arrange lays each site out in a box of its own, so the outline holds its pages and nothing else.
- **Folding a site.** A big site need not flood the journey: folded, it shows its main pages only, which are its entry page, every page an arrow touches (solid or dashed, in or out) and every page marked to stay. The other pages are not drawn on the map, nor the dotted lines to them, and nothing else changes: they stay on the site board, in the Feed ("Other pages of …"), in the Plan, in the file and in what Claude is told, and the step numbers still count them. The frame shrinks around the pages that show; a page that shows under a hidden one hangs, by its dotted line, from the nearest page above it that shows. A hidden page is out of the way: no line goes around it, no new card makes room for it, it is not on the minimap or in an exported image, and the keyboard never lands on it. Folding moves no card (Arrange then closes the gaps, laying out what shows and leaving each hidden page where it was from its entry page). When pages come back and a card was put where one sat, the page takes the nearest free place; the card never moves. Whatever leads to a hidden page (the Feed's "Show on the map", the overview, the panel's previous and next, the chat) selects it, and a selected page always shows: it is there while it is the one looked at, and the fold stays as it was. The fold is saved in the map, on the site's entry card, and the mark to stay on the page, so both travel in files and share links.
- **Name tab.** On the frame's top edge, 14px in from its left: Raised Graphite, Hairline Strong border, 8px radius, 24px high, with the site's name (its home's title, cut with an ellipsis), the page count in mono, and a small "Open site" button. A site with pages to fold has one more button before it, the same size: "Main pages" (a filter icon) folds it, the count then reads "3 of 9 pages", and the button becomes "All pages" (a list icon), the one way back. On a frame one card wide the tab drops the name (it is the title of the entry card right under it) and reads "1 of 9", "All pages", "Open site". It lies over the lines and under the cards: a line that passes it goes behind it, and since it stands 14px clear of the cards, an arrow that comes into a card from above still shows its whole arrowhead. Below 50% zoom the tab hides and the name floats at a fixed size, as lane names do; a folded site's reads "Workshop site · 3 of 9".
- **Organic and Paid frames.** The channels get the same frame, one component with the site's: the organic channels (social, content) in one, the paid ones (ads) in another, each with its tab: "ORGANIC", "2 channels" and an "Open calendar" button (the calendar on every organic channel), or "PAID", "1 channel" and "Open budget" (the Plan, on those rows). They read apart from a site's frame by two quiet things and no new colour: no fill, and the traffic in the mono caps of a card's kind line where a site has its name in Inter. The buttons are reachable with Tab and named "Open the calendar of the organic channels" and "Open the budget of the paid channels". Below 50% zoom "Organic" and "Paid" float at a fixed size above their frame's top edge, as a site's name does.
- **Frames keep apart.** Where two frames would touch (channels stacked 40px apart, a channel beside a site), each pulls back the edge that faces the other, so at least 4px of canvas shows between them and the tab of the lower one stands 4px clear of the line of the upper one. An edge stays 2px off its cards at least, and a top edge 14px above them, since its tab hangs 12px under it. Where the cards leave a tab no room (less than 32px between them, down to the 20px that cards pushed off each other keep), the lower frame shows a **legend** in place of its tab: its name alone in 11px mono caps, Ink Muted on the canvas colour, 14px high on its top edge; its calendar or budget stays one press away on its cards. A frame inside another (channels placed in a site's frame) is left as it is (`frames` in `src/flow.ts`).
- **Which cards share a frame.** A frame is the box around channel cards where they already are: no card is ever moved for one. Cards of the same traffic share a frame when they are neighbours (no further apart than a card is wide) and the box around them, tab included, holds nothing else: no other step or decision, no channel of the other traffic, no edge of a site's frame. Lanes and sticky notes may lie under it. So Instagram, Meta and LinkedIn stacked in one column make three frames, and a channel alone still gets its own. Arrange, and a map Claude draws, lay the channels of the same traffic that feed the same step side by side, so they come out as one frame.
- **Tree lines.** A dotted connector (round 2.4px dots, 6px apart, #6a6a6a, no arrowhead) from a page to the page it hangs from, hidden where an arrow already joins the two. Dots mean "belongs to"; an arrow means "goes to"; long dashes still mean a loop back. Never picked, never part of the simulation.
- **Standard pages** (404, privacy, cookies, terms) are not stages of a journey: every site has the four, they show on the home as one link ("+4 standard") and never become cards of the map. Each starts from a short outline; only the ones the person edited are stored.

### Site board
The pages of one site as a tree, top to bottom, on the same dotted board as the map. Nothing but the head (top left), the floating bar and the Ask Claude pill floats over it.
- **Page card.** 264px wide, Card Charcoal, as tall as its sections: a 40px head (chip, title, "kind · N sections"), then one 52px row per section, then a full-width 28px "+ Add section" button with a dashed Hairline Strong border (dashed means not yet), which opens the section picker for that page. A row, left to right: a grip (Ink Faint, Chalk on hover), the 60 x 38 mockup, the type in mono caps over the name, and an expand icon that opens that section in the panel. A row is moved by its grip, inside its card: it follows the pointer with a Selection White border while the rows it passes step aside, and lands where it is dropped. The card and the board do not move. The panel's Move up and Move down do the same from the keyboard.
- **Standard pages.** Under the lowest page, 40px down: a dashed Hairline Strong line as wide as the tree with "Standard pages · on every site" under it in mono caps (11px, Ink Muted), then the four standard pages in a centred row, 24px apart: small cards of 140 x 84 (Card Charcoal, hairline, 12px radius) with three 4px dots, the short name (13px, 600) and "site-wide" in mono. They are part of the board: they pan and zoom with it and count in a fit. A click selects one (Selection White border and ring, its dots turn Chalk) and opens it in the panel; it has no delete, and nothing adds one: all four are always there.
- **Fit.** A fit shows the whole height of the board, from the head to the standard pages, above the floating bar, measured: no card is ever under the bar. Sideways it shows everything while that keeps the cards readable; a site wider than that keeps the page being edited, or the entry page, in the middle.
- **Keep on the map.** A page's panel, here and in the step panel of the map, has one switch row: "Keep on the map when the site is folded", with a line under it that says what a folded site shows. On the entry page and on a page an arrow touches the switch is on and locked (45% opacity), and the line says why.

### Editorial calendar
An organic channel card (social, content) opens its calendar: a board over the view it was opened from (the Map, the Plan, the Feed), so Back returns there. It reads and writes the posts on the channel's own card, so undo, redo and the shared map cover it. Posts belong to organic channels only: a paid channel is never in the calendar, it has a budget in the Plan.
- **Head.** Card Charcoal with a hairline under it, two rows that wrap. First: Back ("Back to the Map"), the channel's chip and name at Title size, its kind line ("Organic · Social"), then one mono line, "11 posts in the window · forecast 35,475 views, 710 clicks" (the forecast only where the Plan has numbers). Second: the month (arrows, its name, Today), the switch This channel / All organic (a segmented control; the head then reads "All organic channels", and an Organic frame on the map opens the calendar this way), and the plan's window: its first day as a date field, its last day and length, and "Use today" once a first day is set.
- **Month.** Weeks as rows, Monday first, mono weekday caps above. Every day is a cell with a 1px Hairline; the days inside the plan's window sit one shade lighter (4% white), and its first and last day say "Plan starts" and "Plan ends" in mono. Today's number is a Chalk pill. The day the keyboard is on has a Hairline Strong border; a day being dragged over a dashed Selection White one. A "+" appears in a day on hover and on the focused day. The month ends above the floating bar: a day never slides under it.
- **Post chip.** 18px, Card Charcoal, 1px hairline, 5px radius: the format icon (12px, Ink Muted), the title cut with an ellipsis, a 7px status dot. Status follows the Color Is Information Rule: an idea is a hollow grey ring, a draft a grey dot, ready a Written Green ring, out a Written Green dot. Selected, it takes the Selection White border and the selection ring. A day shows three chips at most: with more, two and a mono "+N" that opens the day as a list. In All channels the chip starts with its channel's 6px colour dot and its name in mono, in place of the format icon.
- **Ghost chip.** A post Claude proposes and the person has not kept: a dashed border, no fill, Ink Muted text. While a plan waits, its question takes the floating bar's place in one pill (the Bar shadow): what Claude proposes, then Keep all (primary), Discard, Try again.
- **Post panel.** The detail panel's shell (380px, fixed header and footer): the channel and its traffic in the header; the title at Headline size; day and format side by side; status as a segmented control with its dots; the caption or script with its word and character count; Claude's draft in the preview a step uses (Keep, Discard, Try again) and the same Claude row ("Write it", then "Improve"); the live address. Delete (Danger Rose) in the footer asks in an in-app dialog, never a browser one.
- **Floating bar.** The shared pill: "+ Post" (on the focused day; with every organic channel on screen its tip names the channel the post goes on), "Plan posts with Claude", Undo, Redo, Shortcuts.
- **Narrow** (a phone, or a small window with the panel open, under 720px of board): the month becomes a list of the days that have posts, each a 10px-radius block with its weekday and number and its posts at 32px; the head scrolls away with them and the bar becomes a foot under the list, so nothing floats over a post. On a phone the post panel takes the whole board.

### Feed
Two panes: the journey as an outline, and the step picked there open beside it. Nothing floats over the text but the Chat pill.
- **Outline** (left, 300px, Panel Black, a hairline on its right). Head: the map's name (15px, 650, edited in place) with "Write all" as a small ghost button beside it; the goal as one Ink Muted line that opens the Plan (goal and topic are written there, not here); a mono line, "3 of 12 written · 15 steps · 1 decision"; a segmented filter, All / To write / Written, with counts. "Write all" asks in the head itself, with the chat's confirm row, never in a browser dialog.
- **Rows.** 30px, one per step and decision: a grip (Ink Faint, brighter on hover), the step number in mono, the kind chip at 20px (a 10px amber diamond for a decision), how it is reached, the title on one line with an ellipsis, and at the right the card's own mark at row size: the Written Green pen of "N words", the dashed ring of "To write", a white dot that pulses while Claude writes it. The numbers keep one column; under a step that forks the chip and title step in 12px a level (four at most) and step back out where the ways meet. How it is reached: "Yes" in Written Green or "No" in Leak Red after a decision only; after a plain step the arrow's own label in Ink Muted; a small arrow and "03" where the row above is not what leads here. The open row is filled Hover Graphite with an inset Hairline Strong ring and its number turns Chalk.
- **Group lines.** A lane's name in mono caps, tinted with the lane's own colour, where the lane changes. "3 ways in" (or "4 ways to Landing page") in 12px Ink Muted over steps that leave the same step for the same step, with a 2px Hairline Strong bracket beside them: alternatives, not a sequence. After the journey, "Other pages of <site>" over the pages of a site no arrow reaches, then "Not connected".
- **Order.** Depth-first: one way to its end before the next; after a decision the whole Yes way, then the No way; a step several ways reach is read once, after the last of them. The numbers on the map's cards are these same numbers.
- **Dragging.** A row is dragged by its grip or by itself. Where it was it dims to 40%; a 2px Selection White line with a small ring at its left shows where it will land; its name follows the pointer on a Card Charcoal tag with a Selection White border and the Item bar shadow; near the top or the bottom edge the outline scrolls. A drop changes the map: siblings trade places, anything else is taken out of its chain and put in front of the row it was dropped on (`moveStep` in `src/flow.ts`). What cannot be done is said in a toast, in words. Alt with the up or down arrow, and Move up / Move down in the open step, do the same one place at a time; with a filter on, rows are not dragged. One drop is one undo step.
- **Open step** (right): a centred reading column, 760px at most. Head: chip, the kind line as on the card ("Paid · Ad · Meta"), the card's status chip ("40 words" or "To write"; for an organic channel its posts, "7 posts in plan" or "No posts yet"), then Move up / Move down, and previous / next around "4 of 11". The title at Feed Title size and the one-line description, both borderless. Then the content on a **sheet** (Card Charcoal, hairline, 12px radius, no shadow; its border turns Hairline Strong on focus and white while Claude streams into it) that reads as the thing itself. An email: From and To (the map's name; the steps that lead to it, or "A list you own"; never a made-up name, address or time), the subject in 15.5px 600 and the preview line as ruled rows with their counts, then the letter. An ad: its primary text, then the headline at 17px 650 with its button, drawn as a button, beside it. A post and every other written step: its text. A page or a form: its sections stacked in page order, each with its mockup, its type in mono caps, its headline, its subhead and its button, and "Open the site board" under them. Under the sheet come the word count (nothing at 0 words), Claude's draft with Keep / Discard / Try again, the Claude row, How to do it, What fires here, comments. A decision is its question at Feed Title size and its two ways side by side: "If yes" in Written Green, "If no" in Leak Red, each a 10px-radius box with a 6% tint and its destinations as numbered buttons; a missing way says so ("No arrow yet"). Only a decision gets the two ways: a plain step's arrows keep their own labels.
- **Where it leads.** Under a hairline: "Leads to" and "Comes from", each step a numbered 30px button (dashed for a loop back, "If yes" / "If no" in colour when it comes from a decision) that opens that step, then "Show on the map".
- **Empty.** A map with no steps shows one centred block, "Nothing to read yet", with the ways to make the first steps; the outline and "Write all" are not drawn, and the map's first-run block stays on the other views.
- **Narrow** (under 720px): the outline is the screen, rows are 40px and have no grip; a row opens its step over the outline with "Outline" to go back, and Move up / Move down as worded buttons. Every button there is at least 40px high.

### Plan
One column, four parts under mono caps headings, no boxes around the parts: the project as labelled fields on a 12-column grid (the name large and borderless above them); the channels as Card Charcoal cards with a hairline and a 14px radius, one per step that brings people in, the title (a channel's name, an organic channel's posts line beside it, and "Organic · Social" or "Paid · Ad" at the right) opening that step on the Map; a row opened from the Map (a paid card, its budget line, or a Paid frame's "Open budget") comes into view with the cursor in its budget and wears a card's selection (Selection White border, the 3px 7% white ring) for a moment; the rest of the journey as a hairline-ruled list, the name left and its two numbers right, with a small mono "leads in" mark (the person-plus icon, Ink Muted) after the kind of a step where people leave their contact; the strategy as a writing field with Claude's draft in the same preview a step uses. Under the channels sit the totals, then one line for the target ("Target N · forecast N · short by N", the shortfall in Decision Amber, "on track" in Run Green), then the sentence that says it is a forecast and not a promise. The bar that asks Claude to draw the map is not shown here: the Plan has its own Claude button, and nothing floats over a number.

### Reach fields and the source of a number
The numbers a person types sit in a grid of labelled 34px inputs (columns of 124px at least). An empty input shows the number in use as its placeholder, and an 11px mono line under it says where that number comes from: "yours" in Ink Muted, "example" in Decision Amber, "from the calendar" (underlined: it opens the channel's calendar) for the posts of a channel counted inside the plan's window, or a source tag, a 20px Raised Graphite chip with the source and its year (an amber "!" when the figure carries a caution, "all industries" beside it when the source has nothing for the niche). Where nothing is published the line says so and the field stays empty. The tag opens a popover (Card Charcoal, Hairline Strong, 14px radius, the Menu shadow, 360px wide): the figure at Headline size, what it measures, then niche, region, period and date as a mono-labelled list, any caution in amber, the researcher's note in Ink Muted, the link to the source page, and the other published figures, each with "Use this". The numbers the app works out sit under a hairline as a strip of label and mono value pairs (Views, Clicks, Leads, Reach the goal, Cost per result). The same fields are the Numbers tab of the detail panel. In Simulate, when the plan has a budget or posts, the People field becomes a read-only Raised Graphite button, "From the plan: N views, N clicks", that opens the Plan. The simulation bar's reading (the day, the people in, the leads, the converted) is never cut: when it does not fit beside the controls it drops under them, and the close button keeps its corner.

### Chips and status
Icon chips are accent-tinted squares (22 to 32px). Status chips are mono 11px in Raised Graphite with a hairline; semantic variants recolor text and border only. In the top bar's health pill the score takes the tone of its grade; the written count beside it ("3/12") is Chalk, Ink Muted at 0 and Written Green only when every step is written.

### Inputs
Raised Graphite fill, 1px Hairline, 9 to 10px radius, padding 9px 11px, 13.5px text. Focus brightens the border to Hairline Strong; no glow. Titles in the panel are borderless and grow with their content (`field-sizing: content`).

### Navigation and menus
The top bar groups by what things are: the map (its name, which opens the map menu) left, the views center, output (Display, Export, Share) right. Popovers are Card Charcoal panels with a Hairline Strong border, 14px radius, the Menu shadow, sections divided by hairlines and labeled in mono caps. Rows are 8px-padded with a 34px icon box and a two-line description. Display is always in the top bar. Its "On the map" section holds two switches, shown only when the map has something for them: "Site pages", saved in the map, shown when a site has pages to fold; off, every site shows its main pages only (each site's own switch is on its frame's tab). "Organic contents", kept per browser and off by default, shown when an organic channel has posts planned: each such channel's posts sit under it as cards, two to a line within the channel's width, hung from it by a dashed line: date and format in mono, then the title on two lines; past four, three posts and a "+N more" card. Every card opens the channel's calendar. The map makes room in the view only (what is below moves down, a lane grows) and cards cannot be dragged while it is on. Lanes, notes, step numbers, descriptions, the status row, arrow labels and the minimap always show. Display ends with the Lines section: Weight (1 to 6px in half steps) and Gap from the card (0 to 10px), each a white slider with its value in mono, and Reset; kept per browser. The side panel's top bar carries the step's own board as its one filled button (white, 28px): Site board on a page (and on a form that is one page of a bigger site), Calendar on an organic channel, Budget on a paid one. While Claude draws a new map, a card sits under the top bar over whatever is open: six small cards lighting up in turn, the map's name once written, the steps by name as they arrive, then the arrows, with the time and Stop; the tab's title says "Drawing your map (N steps)…", then "Map ready" if the tab was away.

### The map menu
Under the map's name, 360px wide, three sections top to bottom. Every map is kept, so the menu is where maps are switched; nothing in it replaces a map.

- **This map.** The name (15px, 600) and under it the description (13px, Ink Muted), each edited where it stands: it reads as text, a quiet pencil marks the name, and the field shows on hover and on focus (Raised Graphite fill, Hairline border, Hairline Strong when focused). Enter or leaving the field saves; Escape puts back what was there and keeps the menu open; an emptied name keeps the old one. Then the counts in mono ("17 pieces · 1 decision · 3 written", singular where it is one). Goal and topic live in Plan, never here.
- **Your maps.** A mono label with the number of maps at its right, then one row per map, the most recently edited first: the name (13.5px, 600, one line with an ellipsis) over a mono line, "7 pieces · edited 2 days ago". The open map's row is filled Hover Graphite with an inset Hairline Strong ring and carries a mono "OPEN" tag. A click opens the map (the open one's row just closes the menu). Each row ends in a 28px "more" button; its menu opens inside the row, under a hairline: Rename (the name becomes the same field, in the row), Duplicate, Download as .json (with the save key on the open map), Delete in Danger Rose. Delete asks in the row itself, never in a browser dialog: the row takes a Danger Rose ring and reads "Delete <name>?" with the whole name, then Delete and Keep; Keep has the focus. The only map cannot be deleted: Delete is disabled and says "your only map stays". With more than 8 maps a search field (34px, Raised Graphite) appears above the list and filters by name. The list is the part of the menu that gives way on a short window: it scrolls inside the menu, with a soft edge at the top or bottom while there are more rows that way, so the name above and "New map" below stay in view.
- **New map.** One row with a plus and a chevron. It opens the ways to start a map as a second level of the same menu: a Back row, then Blank map, Describe it to Claude, Start from a website, the templates, and Open a .json. Each of them opens a map of its own.

A double-click on the name in the top bar turns it into the same field, in place of the menu's button. Below 720px the menu takes the width of the screen, under the first row of the bar. A map that arrives through a share link opens as a new map with one toast, "Opened as a new map: <name>"; nothing is asked.

### Start from a website
A browser dialog (asModal), 640px, the modal's surface: a globe and "Start from a website", one muted line on what it does, then a 36px address field (Raised Graphite, Hairline Strong) beside a two-way segmented switch, Yours or A competitor. Read site (Chalk) reads it; while it does, a mono line counts the seconds ("Reading basecamp.com: home page, sitemap, the pages that matter · 4 s"). Then, in a part that scrolls on its own while the head and the buttons stay: the limits in a Raised Graphite box (what was read, what a tag does not prove, a page built in the browser); the findings in groups under mono caps labels, Channels, Capture, Shop, Measured on the site, each a row with a checkbox, its label (13.5px, 600), its proof as found, in mono (11.5px, Ink Muted, broken anywhere), and "seen on N pages · first on <page>". Channels, capture and shop start ticked; what is measured is ticked by hand. Last, "What the site cannot show": the questions as a list, and that each becomes a sticky note. Build the map makes a new map and opens it; Cancel and Esc close. An error from the server shows in place in Danger Rose with Try again. On a copy with no local server the field and Read site are disabled and one line in Ink says it needs Funnelplan running on your computer; the start screen's choice says the same. The start screen holds four choices in a row (two on a row under 1100px).

The map it builds (src/fromSite.ts): Start, the ticked channels, a "Home page" card with the site's first 12 pages in a column under it, the ticked capture steps, a Goal; every card's description says where its proof is. Measurement is a line in the fires of the page it was found on, else in the map description. The questions are sky sticky notes in a column right of the map. A competitor's map is named "Competitor: <domain>".

### Floating bar
One pill at the bottom centre of the board (the live Funnelplan's pattern): Card Charcoal, a Hairline Strong border, 14px radius, 46px high, the Bar shadow. Left to right on the map: Select (V) and Hand (H), "+ Step", Decision (D), Note (N), Lane (L); a hairline divider; Undo and Redo; a divider; zoom out, the zoom in mono (a click goes back to 100%), zoom in, Fit, Arrange (a menu: left to right, top to bottom); a divider; Help (a menu: Shortcuts, "How a map works" in five lines, the README on GitHub; `?` still opens the shortcuts). When the opening fit shows only the first cards of a big map, a quiet tag above the zoom figure says so until the view moves. Buttons are 34px squares; hover fills them with white at 12%; the active tool fills Hover Graphite with an inset Hairline Strong ring. A tooltip rises above each with its name and key. "+ Step" (A) opens the insert menu above the bar (below): on its own, or after the selected card. Hand (the default) drags the map; Select drags a box around pieces. The site board uses the same bar with its own tools: + Page, + Section, Undo, Redo, zoom, Fit, Shortcuts. In Simulate the bar rises above the simulation bar. Below 640px it folds to one 48px round button that opens it (wrapping to two rows, above the Ask Claude pill).

### Simulate bar
One line, the floating bar's look, up to 1120px wide (it wraps only on a narrow screen). Left to right: Play (the Chalk square), Restart (hidden once the run has ended), People and Days as 30px chips (Raised Graphite, hairline, 8px radius: the name in Ink Muted, the number bold; Decision Amber while it is the example in use, Chalk once it is yours; no spinner arrows), the speed, then the reading as hairline chips with no fill: "Day 16/30", "5,596 in", "1 leads", "0 converted · 0.00%" (the converted number in Run Green). When the run ends the reading becomes the result: "0/10,000 converted · 0.00% · ~9 days", "Most leave at <step>" (a chip that shows that step, its name in Leak Red), Run again. Then zoom, Fit, the info note and close. The progress line runs along the bottom edge.

### Simulate: runs and what-if
A run that plays to its last day is kept with the map (the last 12): its people, days, what-if and result. "Runs N" (a chip with the History icon, right of the reading) opens a 440px panel above the bar, newest first: the time in mono, the settings, the result with the change from the run before (Run Green up, Leak Red down), Replay and Forget. "What if" (a chip with the flask, after the speed) opens a 320px panel: the step, its new share in a 30px field with no spinner, a line with the share now and where it comes from, Try it. Once set, the chip is outlined in Decision Amber with the step and the share, and an x goes back to the map's own numbers; the result reads "± N vs map". At the end of a run Play turns into Run again, and the speed steps aside. Panels close on Esc or a press outside.

### Automatic steps
An email, a message, a page, a list, a system or a task can happen by itself after the step before (a confirmation, results, a reminder, a proposal sent after a call). Its card says so in the kind line ("Email · Sent automatically", "Page · Automatic"); the Numbers tab has the switch under the share, with a mono line saying what it does. In Simulate everyone who gets it goes on, unless a share was typed. Tracking, scoring and saving a contact are never a card: they are lines in "What fires here" of the step where they happen. A run that converts no one says how far people got ("Got as far as <step> · N"), in the place of "Most leave at".

### Placing by hand
Note, Decision and Lane (the bar's buttons, or N, D, L) never drop a piece in the middle of the view: its ghost follows the pointer at 50% opacity and at the size it will have (a note in its yellow, a decision's diamond in Decision Amber, a lane as a dashed outline), the board shows a crosshair, and a click puts the piece centred on the pointer. A 12px label above the ghost says what a click does; for a note over a card, "Sticks on <card>". Esc or a right click cancels; the wheel still zooms. N with a card selected skips the ghost: the note goes on that card's top right corner.

### Notes
A step's Notes (once Comments) list the sticky notes that sit on its card first (a note belongs to the card it overlaps most, else the nearest within 40px: read from where it sits, never stored), each with a dot of its colour and "On the map", then the step's own notes with "Add note". The card's footer counts both under a sticky-note mark.

### Adding and connecting by hand
- **Dots.** A card, the start card and a decision carry four dots, one in the middle of each side, shown when the card is pointed at or selected: 10px, Card Charcoal with a 1.5px Ink Muted ring, inside a 24px area that takes the press. Pointed at, a dot grows to 14px and turns #ececec. An arrow is dragged from any of them. Dots and "+" keep their size on screen down to 50% zoom.
- **The "+".** The dot on the side the card's arrows leave by (right on a map that runs left to right, bottom on one that runs top to bottom) is a 22px "+": Raised Graphite, a #5a5a5a border; #ececec with a #111 "+" when pointed at and while its menu is open. A click (or A with the card selected) opens the insert menu beside it; a drag draws an arrow, as from the other dots. The new card lands in the same row, 66px along, when it is the first one out; 40px under the last card its source already leads to when there is one; it steps past any card, sticky note or lane title in its way, and a lane grows to hold it. It arrives selected with its title selected in the panel (a decision opens its question), so typing names it; until a letter is typed, Ctrl Z there takes it back.
- **While an arrow is dragged.** A dashed #e6e6e6 line (2.5px, dashes of 6 with 5 between) follows the pointer. Every other card shows its four dots and a #5a5a5a border; the card under the pointer gets a 2px #e6e6e6 ring with a 6px halo of white at 8%, and the arrow joins it wherever it is let go on it, by the two sides that face each other. A card never joins itself, and two cards get one arrow each way (a toast: "These two are already connected."). Let go on the empty canvas, the line stays drawn to that point and the insert menu opens there.
- **On an arrow.** Pointed at or selected, an arrow shows a 24px "+" at its middle, moved along the line when its label is there, the same size at every zoom (down to 16px on a line that is short on screen). It puts a step between the two ends: the label and a decision's answer stay on the half that leaves the source, a loop back stays dashed on the half that goes back, a decision put there answers Yes towards the target, and when the gap is too small everything from the target on moves along by what is missing. A selected arrow also shows a grip at each end (a 9px ring, #e6e6e6 on Canvas Black): drag it onto another card to move that end; let go on nothing, it goes back.
- **Insert menu.** One menu for "+ Step", the "+" on a card, an arrow let go on the canvas and the "+" on an arrow: 520px on the popover surface (Card Charcoal, Hairline Strong border, 14px radius), beside what opened it and inside the window, above the bar for "+ Step". Top to bottom: where the step goes ("After Landing page", "Between Landing page and Intake form"; from the bar with a card selected, a two-way switch, "After Landing page" or "On its own"); a 38px search field that has the cursor; "Usually next", one row with the two or three kinds that commonly follow the source's kind (src/flow.ts, USUALLY_NEXT) and Decision, and for an email "Next email in the sequence" first and marked, so Enter adds it; the six groups in three columns, each kind with its accent chip and its number key; a Decision line when there is no first row. Typing filters by name and by group; up and down move the mark (Hover Graphite), Enter adds the marked one, 1 to 0 add their kind, Esc closes it and gives the focus back. Under 640px it is a sheet from the bottom, two columns, 40px rows.

### Item bar
A picked decision, lane or note never opens the side panel: a small bar floats 12px above it (Card Charcoal, Hairline Strong border, 12px radius, 4px inset) with what its panel had. Every one: Edit (as a double-click or Enter), Duplicate, Delete. A decision adds Arrows (a menu with where it comes from and leads to, each arrow's answer, Loop, remove, and "Add an arrow to"), its Yes share for the simulation (mono input, the example number as placeholder) and previous / next in reading order. A lane adds its seven accent swatches; a note its eight pastel swatches. The bar hides while the text is being written. Text is edited where it stands: the question in the diamond, the title in the lane's label, the words on the note; Enter ends it (Shift+Enter for a new line; a note takes Enter as a new line), so do Escape and a click on the board. A new decision, lane or note opens its text at once.

### Sticky notes
Snail's StickyItem: a square, 180x180 when added, 3px radius, the Sticky shadow, padding 16px with 32px at the bottom, a pastel fill with its dark ink (13.5px text), and the author at the foot left in 11px at 55% opacity: "You", or "Claude" when the MCP server left it. Empty, it says "Type anything" at half strength. It grows to show every word; it never cuts text. Picked, it gets a 1.5px Selection White outline 3px out.

### Chat pill
On the map, the site board and the Feed a round pill at the bottom right: the mark of the connected AI (a plain chat bubble when none is connected), "Chat" and the `/` key (Snail's pattern). A click or `/` opens the right panel on its Claude tab, and the pill is hidden while the chat shows; closing the panel brings it back. While Claude works with the panel closed (a step being written, a map being drawn) the pill says so in Ink Muted, with a round Stop.

### Right panel tabs
One panel, two tabs, in a 53px row on Card Charcoal above everything else in the panel: a segmented control (**Step**, **Chat** with the mark of the AI that is connected: the Claude mark, or a chat bubble when none is) on the left, the close button on the right. A selection opens the panel on Step; the pill, `/` and "Describe it to Claude" open it on Claude. A card clicked while the chat shows does not change the tab: it becomes what the chat is about. Step with nothing selected says "Select a card to edit it." On the site board the first tab is **Page**. In the Feed the panel has the Chat tab alone, and the chat is about the open step.

### Chat
The Chat tab, top to bottom. The connection shows once, on the switch at the foot, with "Clear chat" beside it once there is a thread (it asks in the panel, never in a browser box). The thread on Panel Black: your messages right-aligned in a Raised Graphite box with a hairline (12px radius, 4px on the corner it speaks from), Claude's as formatted Body text under its 14px mark, no box: paragraphs, a short label ending in a colon (12px, 600, Ink Muted), lists, bold. A bold name that is a card of the map is a link (underlined in the strong hairline, Chalk on hover) that shows the card. Under a finished answer a mono 11px line gives the time and how long Claude worked, with Copy (shown on hover or focus; it turns Written Green and says Copied for 1.4 s). New turns slide in 6px over 200ms; nothing moves with reduced motion. Every button that asks Claude carries the same mark (AiIcon: Claude's once it is connected, a sparkle before). While Claude works, a 12px line says what it is doing, read from its answer as it streams (Reading the map, Answering, Drawing the map, Writing the piece, Planning the pages), with the seconds ticking and Stop; its words show as they stream, a caret after the last one, and a bold half written shows plain until it closes. A change to the map is a one-line card (Card Charcoal, hairline, 10px radius): what changed in words and counts, then **Undo** while that change is still the last thing that happened to the map, else "Changed since: use Ctrl Z", else "Undone"; after a reload, when the undo history starts again, "Part of the map now". A step Claude wrote is a card shaped like the thing itself, under the name of the step it is for, its word count and the guide it was written to ("Guide: one reader, one idea, one ask…", the same line Claude is given): an email as it sits in an inbox (subject, preview line, the body under a hairline), an ad with its text over the strip that holds its headline and its button; each field carries its length against what a reader takes in (amber past it). Then Copy, Keep, Discard, and the reworks Shorter, Another angle and 3 variants, each sent as a plain message about that step, beside Try again. Nothing is written until Keep. An error is its real message in Leak Red with "Try again". Before the first message: one Ink Muted sentence and three or four starters as full-width Raised Graphite buttons. The foot on Card Charcoal: the card in context as a 26px chip ("About: Landing page", with a close), the message field (Raised Graphite, grows to six lines, Enter sends, Shift+Enter breaks the line), then the Claude switch and the Send square, which is Stop while Claude works. A message sent while Claude works waits above the field in a dashed row (Edit, Remove) and goes by itself once Claude is done; after an error or a Stop it waits for its own Send.

### Page preview
A page's live address shows as a miniature: the page laid out at 1280 x 800 and scaled to the width it has, in a 16:10 frame with a hairline and a 10px radius. It is a picture: no scrollbars, no clicks into the page. A click on it, or "Bigger", opens the page at real size in a dialog (92vw x 88vh, Card Charcoal, 14px radius, the Menu shadow) with a Desktop / Phone switch (Phone is a centred 390px column) and "Open in a new tab".

### Detail panel
380px, docked right, for a step or an arrow: the Step tab. Fixed header (chip, kind, prev/next), then for a step its four parts as one segmented control that stays put, Content / Flow / Numbers / Style (the part you were on stays for the next card of the same kind), a scrolling body, a fixed footer. An arrow's panel names its two cards (From, To: each selects that card), then its label, the answer it stands for (None, Yes, No) and a Loop back switch. Content is the step editor the Feed's open step uses too: title, a one-line description, the brief (on every piece with words: a hairline box headed "Brief" with its count, four one-line rows with a 12px Ink Muted label on the left, Its job, Their moment, What stops them, The one action; Enter goes to the next row, then to the content; Claude reads it before it writes the step or answers about it, and the chat reads every brief on the map), the content first (an email's subject and preview line, an ad's headline and button, a page's sections inline, else the body) with a mono "N words · Saved" line (nothing at 0 words), Claude's draft in a preview (Keep / Discard / Try again; never written over the person's text), the Claude row, How to do it (folded, with its count once it has lines), What fires here (a folding list of up to 8 short lines, with one-tap suggestions for a thank-you page, a form, a payment and a booking), comments. Numbers holds the reach fields of a step that can bring people in, then the share that moves on and the days spent there, each with its source line. A page, a form, a booking, a payment and a community end with one switch under a hairline, "People leave their contact here", and an 11px mono line that says where its state comes from: "on: the default for a form", or "yours" with the default beside it. In Flow, each arrow a piece leads to carries its own controls: the answer (none, Yes, No), Loop, and remove; a decision's first two arrows are Yes and No by themselves. Header and footer sit on Card Charcoal, the body on Panel Black.

### Claude switch
A 32px pill with a status dot and a small switch: green dot and Chalk text when connected through Claude Code on this computer, red dot when it cannot be reached, grey when off. It sits beside Send, in the chat.

## Do's and Don'ts

### Do:
- **Do** separate layers by shade (#0e0e0e, #131313, #161616, #1b1b1b) and 1px hairlines (#262626, #343434).
- **Do** mark selection with a white border (#d6d6d6) and a 3px ring at 7% white.
- **Do** keep a card's accent to its icon chip (a 16% tint with an 85% icon) and the lines that leave it (muted at rest).
- **Do** put numbers, counts, step tags and keys in JetBrains Mono.
- **Do** keep readable text and placeholders at Ink Muted (#8a8a8a) or brighter; Ink Faint (#5a5a5a) is decoration only.
- **Do** use the thin dark scrollbar (8px, #2e2e2e thumb, no arrows) everywhere.
- **Do** honor reduced motion: every animation and transition switches off.
- **Do** say where a default number comes from, next to the number: yours, a source tag, or "example".

### Don't:
- **Don't** use purple anywhere, including card accents.
- **Don't** add a light theme or a theme toggle; Funnelplan is black only.
- **Don't** give canvas cards shadows, gradients or glows (sticky notes keep their Sticky shadow).
- **Don't** let an arrowhead leave its line, round a line's corners or run a line across a card, a note or a lane that is not its own.
- **Don't** open the side panel for a decision, lane or note, or put anything on the left edge of the board.
- **Don't** nest boxes inside boxes in panels (the overview is a score line, a fact list and an issue list, not cards in a card).
- **Don't** color a selected state with the card's accent.
- **Don't** put brand logos on cards or in the calendar; the platform is named in words: as the title of a channel card ("Google Ads", with "Paid · Ad" under it), in the kind line of every other step ("Form · Typeform").
- **Don't** add text fields to the Start card.
- **Don't** present an example as a benchmark, or a forecast as a promise.
