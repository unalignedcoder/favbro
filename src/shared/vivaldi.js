/* FavBro — Vivaldi native separators.
 *
 * Vivaldi has no separator node type in chrome.bookmarks. Its Bookmarks file stores a
 * separator as an ordinary URL bookmark named "---" whose url is a placeholder
 * ("http://bookmark.placeholder.url"), with meta_info.Description = "separator"
 * (meta_info is not exposed to extensions). Through the API, therefore, a separator is a
 * bookmark with that exact title and placeholder url. FavBro renders such nodes as
 * read-only separators; it never modifies them.
 * Verified/updated via the options page's "Dump bookmarks tree" debug button.
 */
(function (g) {
  'use strict';
  const FB = (g.FavBro = g.FavBro || {});

  const PLACEHOLDER = /^https?:\/\/bookmark\.placeholder\.url\/?$/i;

  FB.isNativeSeparator = function (node) {
    if (!node) return false;
    if (node.type === 'separator') return true; // Firefox-style / future-proof
    if (typeof node.url !== 'string') return false;
    return PLACEHOLDER.test(node.url) && /^\s*-{3,}\s*$/.test(node.title || '---');
  };
})(globalThis);
