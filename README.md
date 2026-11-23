# FavBro

A custom favorites bar for Microsoft Edge, Google Chrome and Vivaldi.

FavBro draws its own bar at the top of every web page, showing the contents of a
bookmarks folder you choose. Unlike the native favorites bar, its look is fully
customizable (density, sizes, folder icons, theme) and it supports **separators**.
FavBro never creates, modifies or deletes your bookmarks: separators live only in
FavBro's own storage.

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
- Display modes: always visible, show on hover at the top edge, show when heading for the
  address bar, hotkey only. Overlay or push-the-page-down layout.
- Folders open dropdowns with nested submenus; overflow "»" menu; keyboard navigation.
- Native-like clicks: left = current tab, middle / Ctrl = background tab, Shift = new window,
  middle-click on a folder = open all.
- Separators (right-click → Insert separator before / after), kept in place when bookmarks
  are moved or deleted anywhere in the browser.
- Export / import of settings and separators (separators are rebuilt on another device by
  matching one-way hashes).
- Density, sizes, label width, icon/label display, several folder icon styles or your own
  icon, light / dark / system theme, opacity, shadow.

## Known limitations

- No bar on browser pages (`edge://`, `chrome://`, `vivaldi://`), the extension stores, or
  the built-in PDF viewer: extensions can't run there.
- The new tab page is not replaced (by design).
- Separators don't sync automatically between devices (bookmark IDs differ per device). Use
  export / import.
- Bookmark changes made while FavBro is disabled can't be tracked, so separators next to items
  changed in the meantime may be dropped (import a backup to rebuild them).
- "Show when heading for the address bar" is a heuristic: extensions can't detect address-bar
  focus, and Ctrl+L / Alt+D / F6 can't be detected.
- Push mode can overlap or disturb sites with fixed headers.
- `javascript:` bookmarklets can't be run by an extension (Manifest V3); they are shown
  greyed out.
- Tabs that were open before FavBro was installed or updated get the bar injected
  automatically on http(s) pages; other tabs need a reload.

## Possible later features

- Editing / renaming bookmarks from the bar.
- Drag-and-drop reordering.
- Syncing separators through browser sync.

## Privacy

FavBro makes no network requests. See [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE)
