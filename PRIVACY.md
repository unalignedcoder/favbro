# FavBro privacy policy

FavBro is a browser extension that shows a bookmarks folder of your choice as a bar at the top of web pages.

**What FavBro reads and changes.** FavBro reads your bookmarks to display them in its bar and menus. It changes
your bookmarks only when you ask it to from the bar (edit, rename, delete, create, move); this can be switched off in
the options. To let you undo your last changes, FavBro keeps a short list of them (up to 10, including the name and
address of deleted bookmarks) in the browser's session memory only: it is never written to disk and is discarded when
the browser closes.

**What FavBro stores.** FavBro stores only its settings and bookmark IDs, in your browser's own extension storage:

- Settings (sizes, colors, display mode and similar preferences) are kept in the browser's extension storage and,
  if you use browser sync, may be synced by your browser to your other devices. They contain no bookmark data.
- The ID of the folder shown on the bar, separator positions (as bookmark IDs) and an optional custom folder icon
  you upload are kept in local extension storage on this device only.

FavBro does not store the addresses or titles of your bookmarks on disk (only the temporary Undo list described above, in session memory).

**Backup files.** When you choose to export a backup, the file you save additionally contains one-way hashes
(SHA-256) of the bookmarks next to your separators (made from each bookmark's address, title and folder path),
so the separators can be rebuilt on another device. These hashes are created only when you export, and only in
the file you save. FavBro does not upload the file anywhere.

**New tab page search.** FavBro's new tab page has a search box. When you submit a search, your browser opens the search engine you chose in FavBro's options (or your browser's default engine) with your text, exactly like visiting that site yourself. FavBro does not see, store or forward your searches.

**What FavBro sends.** Nothing. FavBro makes no network requests of any kind: no analytics, no tracking, no remote
code, no external fonts or icons. Nothing is sent to the developer or to any third party.

**Permissions.** FavBro runs on all websites only so that it can draw its bar on them; it does not read or
collect the content of the pages you visit.

**Third-party links.** The options page and the README include a "Buy me a coffee" button. Its image is part of the
extension, so nothing is loaded from buymeacoffee.com unless you click the button, which opens that site in a new tab.
That site has its own privacy policy.

**Contact.** Questions about this policy can be raised in the project's issue tracker.
