# Buildplan

The board for building software for a client, from the requirements document to delivery. Workspaces per client, kanban boards with checklists, a dashboard view, Claude in the side panel, and a share link that works as a proposal with the price. Runs on your computer.

A sibling of [Funnelplan](https://github.com/alessio-create/funnelplan). Work in progress: see [docs/plan.md](docs/plan.md).

## Run it

Needs Node 22.18 or newer. For the chat, [Claude Code](https://code.claude.com/docs/en/overview) installed and signed in once with `claude`.

```bash
npm install
npm run dev        # http://localhost:4327
```

```bash
npx tsc            # type check
npm run check      # tests
npm run build      # type check + static build in dist/
npm run preview    # serve the build on 4327, Claude included
```

Files are kept in `~/.buildplan` (or the folder in `BUILDPLAN_HOME`). To give Claude Code the Buildplan MCP server: `claude mcp add buildplan -- node <path to this repo>/server/mcp.ts` (the repo's `.mcp.json` does it when Claude Code is opened in the clone).

On the Kanban, drag a card to move it, or focus it (Tab) and use the keys: Enter opens it, Alt + arrow keys move it (up and down in its column, left and right across columns), Shift + F10 opens its menu (Edit title, Comment, labels, Move to, Delete), Delete asks to delete it.

A click on a card (or Enter) opens it in a window over the board, like a card page in Kan or Trello. On the left: the title, its labels as tags (the "+" picks a priority and types), a description, checklists (Enter adds the next item, Alt + up and down move one), and the activity: a comment box (Ctrl + Enter sends), then the comments and every change made to the card ("moved from In coda to In corso", "ticked Slots table"), newest first, with "Comments only" to hide the changes. You edit and delete your own comments. On the right: column, due date, who, hours and days, the cards it waits for, when it was made, Delete. Escape, a click beside it or the close button closes it; the open card is in the address (`#card=<id>`), so a reload opens it again. "Comment" in a card's menu on the board opens it with the comment box ready. The chat stays in the right panel.

Licence: GNU AGPL 3.0.
