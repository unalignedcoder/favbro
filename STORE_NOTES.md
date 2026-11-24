# Store submission notes

Justifications for the Chrome Web Store and Microsoft Edge Add-ons dashboards.

## Single purpose

FavBro shows a bookmarks folder chosen by the user as a customizable bar, with separators, at the top or bottom of web pages and on its new tab page.

## New tab page

FavBro replaces the new tab page with its own: the user's bookmarks bar and a search box. Searches go only to the engine the user picked (or the browser's default) when the user submits them.

## Permissions

| Permission | Justification |
|---|---|
| `bookmarks` | Needed to read the bookmarks folder the user chooses so it can be shown in the bar, and to change bookmarks when the user explicitly asks from the bar (edit, rename, delete, new folder, drag and drop; can be turned off). |
| `storage` | Needed to save the user's settings and FavBro's own separator positions (stored as bookmark IDs) in the browser's extension storage. |
| `favicon` | Needed to show each bookmark's site icon from the browser's own favicon cache, without any network request. |
| `scripting` | Needed to draw the bar in tabs that were already open when FavBro is installed or updated, so they don't have to be reloaded. |
| `search` | Needed so the search box on FavBro's new tab page can search with the user's default search engine. |
| Optional: `chrome://*/*`, `chrome-extension://*/*` | Requested only if the user ticks "Also show the bar on browser pages" (works only with the browser's experiment flags turned on), to draw the bar on browser pages and other extensions' pages. Never requested by default. |
| Host access to all sites (`<all_urls>`) | Needed to draw the bar on every page the user visits; FavBro does not read or collect page content. |

## Remote code

No. All code is bundled in the package; FavBro makes no network requests.

## Data usage

FavBro does not collect or transmit any user data. See [PRIVACY.md](PRIVACY.md) (use its text as the privacy policy).
