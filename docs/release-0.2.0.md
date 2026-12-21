### What 0.2.0 is

- **Buildplan 0.2.0:** the board now plans, shares and listens. Every board has four views (Kanban, Gantt, Dashboard, Plan), a client gets a link that follows the board, and what the client writes on that link comes back onto the card. Coding agents that work on a board sign what they do. Files from 0.1.0 open as they are.

### Four views on every board

- **Kanban, Gantt, Dashboard and Plan** on every board, with those names; drag the tabs into the order you want. Boards from 0.1.0 get them when opened. (#13, #21)
- **One filter bar** in the Kanban, the Gantt and the Dashboard: words, labels, people, due dates, columns. (#12, #21)
- **The Gantt** plans by hours or by days, skips weekends and holidays, shows each bar's hours month by month with a total per month, and fills a bar when its card is done. (#13, #17, #25, #35)
- **The Plan** is a document written from the board in plain English or Italian: a description, phases, activities with the idea behind each one, milestones and next steps. Prices show or hide with one switch. (#13, #19, #30)
- **The Dashboard** counts cards and steps, with tiles by phase and hours per person. (#12, #23)

### The Kanban, day to day

- **Find and filter** cards, **undo** a delete, **archive** a card, **select several** and move them at once. (#12, #22)
- **Quick edit** on the card for labels, due date and who, with the mouse or the keys L, D and W. (#22)
- **Your own labels**, with one picker everywhere that shows what is picked at a glance. (#13, #27)
- **A number per card** on its board, icons for what a card holds, and an activity list with comments in one place. (#26)
- **A new board from another one**, with its columns and labels. (#13)
- **Edges fade** where more columns or cards lie past the screen; new-card and new-column boxes fit their text; the mouse wheel scrolls a column, Shift + wheel or the trackpad scrolls the board. (#15, #17, #34)
- **The app's own dropdowns** in place of the browser's, and no flash of the start screen while the boards load. (#17, #29)

### Share with the client

- **One Share button** for every view. Pick the views to send, one or several in a single link, with a cover that names who prepared it. (#14, #19, #28)
- **Online links that follow the board:** the page is sealed on your computer (AES-GCM 256, the key only in the link) and published to a GitHub Pages repo of yours, free. It updates when the board changes and says what changed and when. Stop sharing and the link stops opening. (#16, #20)
- **Request a change** on the shared page opens WhatsApp or an email to you, already written with the item's name. (#28)
- **Client comments come back to the card:** the client writes on an item of the shared page, sealed in the browser with the link's key; within a minute it is on the card, marked Client. Reply to client sends your answer to that page and nothing else. Needs a free Supabase project; the README says how to use your own and what the design leaves open. (#33)
- **One rule for whose card it is,** the team's or the client's, in the Gantt, the plan and the proposal. (#31)

### Agents

- **Who wrote it:** an agent that works through the MCP server (Claude Code, Codex and others) leaves its logo on the cards and comments it wrote. An Agents panel in the menu shows which are connected and how to connect one. (#18, #22, #34)
- **Cards agents write read like yours:** a naming rule (a card is named by its result) and a writing rule (a plain first paragraph, a "Done when" line, working notes after), told to every agent and checked when it writes. (#24, #32)

### Upgrading from 0.1.0

- Pull, `npm install`, `npm run build`. Workspace files are read as they are and brought to the new shape when opened; back up `~/.buildplan` first if you want a copy of the old one.
- Online shares and client comments are off until you make a share. To publish the page that opens the links on your own Pages repo: `npm run shares:viewer`.

The full list, change by change, is in [CHANGELOG.md](../CHANGELOG.md).
