# Store submission notes

Justifications for the Chrome Web Store and Microsoft Edge Add-ons dashboards.

## Single purpose

FavBro shows a bookmarks folder chosen by the user as a customizable bar, with separators, at the top of web pages.

## Permissions

| Permission | Justification |
|---|---|
| `bookmarks` | Needed to read the bookmarks folder the user chooses so it can be shown in the bar; FavBro never modifies bookmarks. |
| `storage` | Needed to save the user's settings and FavBro's own separator positions (stored as bookmark IDs) in the browser's extension storage. |
| `favicon` | Needed to show each bookmark's site icon from the browser's own favicon cache, without any network request. |
| `scripting` | Needed to draw the bar in tabs that were already open when FavBro is installed or updated, so they don't have to be reloaded. |
| Host access to all sites (`<all_urls>`) | Needed to draw the bar on every page the user visits; FavBro does not read or collect page content. |

## Remote code

No. All code is bundled in the package; FavBro makes no network requests.

## Data usage

FavBro does not collect or transmit any user data. See [PRIVACY.md](PRIVACY.md) (use its text as the privacy policy).
