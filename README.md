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

Files are kept in `~/.buildplan` (or the folder in `BUILDPLAN_HOME`).

## Let Claude Code work on your boards

Give Claude Code the Buildplan MCP server, once, in a terminal:

```bash
claude mcp add buildplan -- node <path to this repo>/server/mcp.ts
```

(The repo's `.mcp.json` does it when Claude Code is opened in the clone.) Then any session can read your boards and work on them: `find_board`, `find_card`, `get_board`, `get_card` to read; `create_card`, `update_card` (move, rename, labels, due, hours, who), `add_comment`, `add_checklist`, `add_checklist_item`, `set_item_done`, `move_checklist_item`, `item_to_card`; `create_board` and `create_cards` to turn a plan into a board in one call; `attach_file` puts a file from this computer on a card (proof of the work: a screenshot, a report), and `remove_attachment` takes off one an agent attached. Columns and labels go by name; a change to a card needs its id (`find_card` gives it). Each change shows in the card's activity as Claude's, and the open app shows it within a couple of seconds. Nothing else can be deleted through these tools.

The chat in the right panel uses the same tools on the board on screen: ask it to add a card, move one, comment, or tick an item. It gets only those tools, without `attach_file` and `remove_attachment`: no shell, no files.

On the Kanban, drag a card to move it, or focus it (Tab) and use the keys: Enter opens it, Alt + arrow keys move it (up and down in its column, left and right across columns), Shift + F10 opens its menu (Edit title, Comment, labels, Move to, Delete), Delete asks to delete it.

A click on a card (or Enter) opens it in a window over the board, like a card page in Kan or Trello. On the left: the title, its labels as tags (the "+" picks a priority and types), a description, checklists (Enter adds the next item; drag an item by its grip inside its checklist or into another, or Alt + up and down; drag a checklist by its grip or Move up and down in its menu; "Hide checked items"; an item's menu moves it to another checklist, makes it a card right under this one, or deletes it; "Copy from…" copies a checklist of another card, unticked; an item past its due date shows Late in red, and the card's checklist count on the board turns red too), and the activity: a comment box (Ctrl + Enter sends), then the comments and every change made to the card ("moved from In coda to In corso", "ticked Slots table"), newest first, with "Comments only" to hide the changes. You edit and delete your own comments. On the right: column, due date, who, hours and days, the cards it waits for, when it was made, Delete. Attachments, like Trello's: "Attach" picks files, or drop files on the open card, or paste an image (a screenshot) while it is open; up to 10 MB each. Each shows its thumbnail when it is an image, its size, when and who; Download, Rename, Remove, and "Make cover" puts a PNG, JPEG, GIF or WebP on top of the card on the board (a paperclip there counts the files). Files are kept beside the boards in `files/<workspace id>/`, never inside them, and go from the disk with their attachment, card, board or workspace; an SVG, a page or any other file only downloads, it never opens in Buildplan. Escape, a click beside it or the close button closes it; the open card is in the address (`#card=<id>`), so a reload opens it again. "Comment" in a card's menu on the board opens it with the comment box ready. The chat stays in the right panel.

Licence: GNU AGPL 3.0.
