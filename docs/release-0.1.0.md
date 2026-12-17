### The first release

- **Buildplan 0.1.0:** boards for building software for a client, from the requirements document to delivery, with Claude. A workspace for each client, a kanban board for each thing you deliver, cards with checklists, hours and dates, a dashboard, and a share that turns the board into a priced proposal. It runs on your computer, keeps its boards in files you own, and uses your own Claude subscription through Claude Code. A sibling of Funnelplan, in the same black. License: GNU AGPL 3.0.

### Workspaces and boards

- **One workspace per client:** its boards, its colour, its hourly rate and its payment split. Make, rename, switch and delete workspaces and boards from the menu at the top left; the board you had open opens again. (#2)
- **Rate and payments are yours to set:** from the workspace's menu, euro an hour and payment shares that add up to 100 (none = paid in one go). Every price the proposal shows comes from them. (#11)
- **Kept in files:** one JSON file per workspace in `~/.buildplan`, written whole and atomically under a lock the MCP server shares, so nothing is lost when Claude and the app save at once. (#2)

### The Kanban

- **The ticket flow:** Ricevuto, In coda, In corso, Serve feedback, Staging, Da rilasciare, In produzione, In attesa, each with its count; priority (Bassa, Media, Alta) and type (Feature, Modifica, Incidente, Ricerca) labels. Add, rename, move and delete columns; a column with cards is never deleted. (#3)
- **Move a card the way you like:** drag it, or with the keys: Alt + arrows moves the focused card, Enter opens it, Shift + F10 opens its menu, Delete asks to delete it. A screen reader hears where it went, and Display lists the keys. (#3, #11)
- **Cards a fixed width:** title, labels, due date, a cover image, and counts of comments, files and checklist items, red when an item is late. (#3, #8, #9)

### A card

- **A window over the board:** title, labels, description, and on the side column, due date, who, billable hours, working days and the cards it waits for. Its address is in the URL, so a reload opens it again. (#4, #5)
- **Checklists like Trello's:** several per card with their progress; drag items and checklists, hide the checked items, give an item a date and a person (Late past its date), make an item a card, copy a checklist from another card. (#4, #8)
- **Attachments and a cover:** attach, drop or paste files up to 10 MB; thumbnails, rename, download, remove, and an image as the card's cover. Files sit beside the boards, never inside them, and nothing attached runs in the app. (#9)
- **Comments and activity:** comment with Ctrl + Enter, edit and delete your own, and read every change made to the card ("moved from In coda to In corso", "ticked Slots table"), by whom and when. (#4, #7)

### The Dashboard

- **Tiles you choose and keep per view:** cards per column as a donut, hours per person as bars, total hours, total euro, checklist progress; by column, label, person or due week, filtered by label, person or column. (#6)

### Share as a proposal

- **The board as a proposal, in Italian:** the phases with hours and price, the client's own tasks apart with no price, a timeline over working days (weekends and Italian national holidays skipped), the price, the payments and the warranty, and the board if you keep it in. Comments, activity, checklists, people and other files never go in. (#10)
- **Three ways to send it:** a PDF (A4, black on white), a single page to attach to an email that opens offline, and a link that carries the whole proposal in its address. The page and the PDF carry the app's own fonts, so they read as the app does. (#10, #11)
- **Said before it is sent:** the dialog counts the cards without hours (they go under «A cura vostra») and the ones without days, and says that the link opens for others only once the public page is on. (#11)

### Claude

- **A chat beside the board:** talk through the phases, the tasks and the hours, and ask Claude to add a card, move one, comment or tick an item on the board on screen. Board tools only: no shell, no files, nothing deleted. (#1, #7)
- **An MCP server for Claude Code:** read the boards, create and change cards, comments and checklists, turn a plan into a board in one call, attach a file as proof of the work. Every change lands in the card's activity as Claude's, and the open app shows it within about two seconds. (#7, #9)

### Phones

- **On a phone:** the views on their own row under the board's name, the card's fields right under its title, 20px checklist boxes, Dashboard tiles that grow to hold their legend, a swipe that stops at a column. (#11)

### Under the hood

- **Lighter:** what the app never used goes, Funnelplan leftovers: about 1,200 lines of CSS (styles.css from 1,572 lines to 350) and an unused structured-output path for Claude. (#11)
