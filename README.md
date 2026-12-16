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

Licence: GNU AGPL 3.0.
