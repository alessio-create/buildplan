### What 0.2.2 is

- **Buildplan 0.2.2:** a live link opens every time you send it. The Share dialog gives it only once the page is online.

### Sharing with the client

- **The link comes when it works:** GitHub takes about 40 seconds to serve a new share, and the link used to be copied before that. Share now says "Going online…" and shows Copy link once the page opens; after 3 minutes it gives the link anyway. (#41)
- **A link opened too early loads by itself:** the client leaves the page open, and it asks again every 5 seconds. (#41)
- **Two clear choices:** Live link follows the board, takes comments and can be switched off. Snapshot is a frozen copy inside the link. (#41)

### Upgrading from 0.2.1

- Pull, `npm install`, `npm run build`. Workspace files do not change, and links already sent keep working.
- If you publish live links, run `npm run shares:viewer` once: the page that loads by itself is in the new one.

The full list, change by change, is in [CHANGELOG.md](../CHANGELOG.md).
