/* FavBro — reading bookmark folders (SW and options page; content scripts can't use the API).
 * Read-only: FavBro never calls create/update/move/remove on bookmarks. */
(function (g) {
  'use strict';
  const FB = (g.FavBro = g.FavBro || {});

  /** Id of the native bookmarks/favorites bar root. */
  FB.findBarRootId = async function () {
    const [root] = await chrome.bookmarks.getTree();
    const kids = root.children || [];
    const bar = kids.find((c) => c.folderType === 'bookmarks-bar') || kids[0];
    return bar ? bar.id : '1';
  };

  /** Resolves the configured folder; falls back to the bar root if it no longer exists. */
  FB.resolveFolder = async function (folderId) {
    if (folderId) {
      try {
        const [n] = await chrome.bookmarks.get(folderId);
        if (n && n.url === undefined && n.id !== '0') return { id: n.id, fallback: false };
      } catch (e) { /* missing */ }
    }
    return { id: await FB.findBarRootId(), fallback: !!folderId };
  };

  /** Compact tree: {id, title, url?, children?, nativeSep?} */
  FB.simplifyNode = function (n) {
    if (FB.isNativeSeparator && FB.isNativeSeparator(n)) return { id: n.id, title: '', nativeSep: true };
    const o = { id: n.id, title: n.title || '' };
    if (n.url !== undefined) o.url = n.url;
    else o.children = (n.children || []).map(FB.simplifyNode);
    return o;
  };

  FB.buildSubtree = async function (id) {
    const [n] = await chrome.bookmarks.getSubTree(id);
    return FB.simplifyNode(n);
  };

  /** Map of folderId -> array of child ids, for a simplified tree. */
  FB.indexFolders = function (tree) {
    const map = new Map();
    (function walk(n) {
      if (!n.children) return;
      map.set(n.id, n.children.map((c) => c.id));
      n.children.forEach(walk);
    })(tree);
    return map;
  };

  /** Canonical token for a top-level root, stable across browsers ("Favorites bar" vs "Bookmarks bar"). */
  FB.rootToken = function (rootChild, index) {
    if (rootChild.folderType) return '#' + rootChild.folderType;
    // Older Chromium without folderType: roots always come in this order.
    return '#' + (['bookmarks-bar', 'other', 'mobile'][index] || 'root' + index);
  };
})(globalThis);
