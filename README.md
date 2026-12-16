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

On the Kanban, drag a card to move it, or focus it (Tab) and use the keys: Enter opens it, Alt + arrow keys move it (up and down in its column, left and right across columns), Shift + F10 opens its menu (Edit title, labels, Move to, Delete), Delete asks to delete it.

A click on a card (or Enter) opens it in the right panel, on a Card tab next to Chat: title, column, labels, due date, hours and days, who, the cards it waits for, a description, checklists (Enter adds the next item, Alt + up and down move one) and comments. Escape or the close button closes it; the open card is in the address (`#card=<id>`), so a reload opens it again.

Licence: GNU AGPL 3.0.
