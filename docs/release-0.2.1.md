### What 0.2.1 is

- **Buildplan 0.2.1:** the client reads your shared pages in Italian or English, the Gantt is exact to the day, and the chat no longer loses an answer.

### The client's pages in Italian or English

- **Two flags on the cover** of a shared page switch every view of it: the plan, the board, the Gantt and the Dashboard, with their buttons and comments. A page opens in the language the client picked last, else the one you chose, else the browser's. (#38)
- **What you wrote stays as you wrote it:** only Buildplan's own words change. The lines of "What changed" on an online share stay in English. (#38)
- **The Share dialog** picks the language for every view, and the PDF and the downloaded page follow it. (#38)

### The Gantt

- **It ends where the plan ends:** "no hours" and the dates no longer run past the last bar, and the chart no longer scrolls sideways into empty space. (#39)
- **Exact to the day:** months split on their line, a one-day bar is one day wide, and on plans over ten weeks the dates on top are the first of each month. (#39)
- **Dragging a bar's end** counts from where you grab it: a tiny move no longer adds a day. (#39)

### The chat

- **Claude's last line is never lost:** the chat could say Claude ended without an answer when there was one. (#37)

### Upgrading from 0.2.0

- Pull, `npm install`, `npm run build`. Workspace files do not change.
- If you publish online shares, run `npm run shares:viewer` once: your links open on that page, and the flags are in the new one.

The full list, change by change, is in [CHANGELOG.md](../CHANGELOG.md).
