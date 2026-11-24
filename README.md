# FavBro

A custom favorites bar for Microsoft Edge, Google Chrome and Vivaldi.

FavBro draws its own bar at the top of every web page, showing the contents of a
bookmarks folder you choose. Unlike the native favorites bar, its look is fully
customizable (density, sizes, folder icons, theme) and it supports **separators**.
Separators live only in FavBro's own storage, never in your bookmarks. FavBro changes your bookmarks only when you
edit them from the bar (edit, rename, delete, new folder, add this page, drag and drop), and every change can be undone;
editing can be switched off in the options.

## Install (unpacked)

1. Download or clone this repository.
2. Open the extensions page:
   - Edge: `edge://extensions`
   - Chrome: `chrome://extensions`
   - Vivaldi: `vivaldi://extensions`
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select the repository folder (the one containing `manifest.json`).
5. Open FavBro's options (right-click the toolbar icon → *Extension options*) and pick a folder.
6. Optionally hide the native bar (Ctrl+Shift+B) and assign a key to "Toggle FavBro bar" on
   the extensions shortcuts page.

## Features

- Any bookmarks folder as the source of the bar.
- Display modes: always visible, show on hover at the top edge, show when clicking the
  address bar or another toolbar, hotkey only. Overlay or push-the-page-down layout.
- Folders open dropdowns with nested submenus; overflow "»" menu; keyboard navigation.
- Items on the left or centered.
- Its own new tab page: the bar plus a search box (browser default engine, Google, Bing, Qwant, Yandex, Claude, ChatGPT or Grok), following the system theme.
- Edit bookmarks from the bar: right-click › Edit / Rename / Delete / New folder / Add this page here;
  drag and drop to reorder or move into folders (separators too). Undo for the last 10 changes per browser session
  (right-click › Undo, the Undo button in the message, or Ctrl+Z while the bar has focus).
- A click opens a bookmark in the same tab or in a new tab (in front or in the background), your choice;
  with [TabItBro](https://github.com/unalignedcoder/tabitbro) installed, FavBro can follow its "Bookmarks" setting.
- Native-like clicks: left = current tab, middle / Ctrl = background tab, Shift = new window,
  middle-click on a folder = open all.
- Separators (right-click → Insert separator before / after), kept in place when bookmarks
  are moved or deleted anywhere in the browser.
- Export / import of settings and separators (separators are rebuilt on another device by
  matching one-way hashes).
- Density, sizes, label width, icon/label display, several folder icon styles or your own
  icon, light / dark / system theme, opacity, shadow.

## Known limitations

- No bar on browser pages (`edge://`, `chrome://`, `vivaldi://`), other extensions' pages or the built-in
  PDF viewer, unless you turn on the browser's experiment flags *Extensions on chrome:// URLs* and *Extensions on
  chrome-extension:// URLs* and then the option *Also show the bar on browser pages* (Options › Display). FavBro asks
  for that access only when you tick the option. Extension store pages never get the bar.
- FavBro's new tab page replaces the browser's while FavBro is enabled; it can't be switched off from the options (disable FavBro to get the browser's page back). The browser keeps the cursor in the address bar there, so the search box isn't focused automatically.
- Separators don't sync automatically between devices (bookmark IDs differ per device). Use
  export / import.
- Bookmark changes made while FavBro is disabled can't be tracked, so separators next to items
  changed in the meantime may be dropped (import a backup to rebuild them).
- "Show when clicking the address bar or another toolbar" is a heuristic: extensions can't detect address-bar
  focus, and Ctrl+L / Alt+D / F6 can't be detected.
- Push mode can overlap or disturb sites with fixed headers.
- `javascript:` bookmarklets can't be run by an extension (Manifest V3); they are shown
  greyed out.
- Tabs that were open before FavBro was installed or updated get the bar injected
  automatically on http(s) pages; other tabs need a reload.
- The bar follows the page zoom level (it's part of the page, not of the browser UI).
- Local `file://` pages only get the bar if "Allow access to file URLs" is enabled for FavBro.

## Notes

- **Vivaldi**: Vivaldi's own bookmark separators (stored as bookmarks named `---` with a placeholder
  address) are shown as separators too, read-only. FavBro's own separators are separate and stored by FavBro.
- **Settings sync**: settings are kept in `storage.sync`, so they follow your browser sync. The chosen
  folder and the separators are per device (bookmark IDs differ between devices).
- **Options › Diagnostics** can dump the raw bookmarks tree as the browser exposes it to extensions.

## Working with TabItBro

Extensions can't read each other's settings, and messaging between them needs extension IDs that
change with every install. FavBro and TabItBro both run a script in web pages, so they talk through
the page with two DOM events: FavBro dispatches `tabitbro:query` on `document` and TabItBro answers,
in the same call, with `tabitbro:settings` whose `detail` is a JSON string
`{"v":1,"bookmarks":true,"openInBackground":false}`. FavBro asks at click time, so changes in TabItBro
apply at once. A web page can send the query too (and learn those two settings) or fake an answer;
the worst it can do is make a bookmark open in a new tab instead of the same one, or the reverse.

## Development

Plain JavaScript, HTML and CSS — no build step. Layout:

```
manifest.json
src/shared/      settings, messages, icons, tree reading (loaded everywhere)
src/background/  service worker: tree cache, separator store + re-anchoring, opening tabs
src/ui/          the bar and menus (shared by the content script and the options preview)
src/content/     content script bootstrap and display modes
src/options/     options page, folder picker, export/import
tests/run.mjs    logic tests with a mocked chrome API
tools/           icon generator (PowerShell)
```

### Translations

All user-facing text is in `_locales/en/messages.json` (each entry has a description for translators).
To add a language, copy the `en` folder to e.g. `_locales/de/` and translate the `message` values;
the browser picks the user's language and falls back to English. `$1`, `$2` are placeholders filled in by
the code; entries ending in `_one` / `_other` are the singular / plural forms; words in `[square brackets]` become a link (keep the brackets). After editing a messages
file, reload FavBro on the extensions page (the browser reads translations only when the extension loads).

Run the logic tests (Node 18+), in PowerShell:

```powershell
node tests/run.mjs
```

Regenerate the toolbar icons:

```powershell
.\tools\make-icons.ps1
```

## Possible later features

- Syncing separators through browser sync.

## Privacy

FavBro makes no network requests. See [PRIVACY.md](PRIVACY.md).

## Support

FavBro is free. If you find it useful, you can support its development:

<a href="https://buymeacoffee.com/unalignedcoder" target="_blank"><img src="icons/buymeacoffee.png" alt="Buy me a coffee" width="218" height="61"></a>

## License

[MIT](LICENSE)
