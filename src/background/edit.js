/* FavBro — changing bookmarks on the user's request (service worker only), with Undo.
 *
 * Every change made from FavBro's UI comes here (pages can't use the bookmarks API). The last
 * UNDO_MAX changes are kept in storage.session — memory only, gone when the browser closes —
 * so deleted bookmarks' titles/addresses are never written to disk.
 */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const UNDO_KEY = 'undoStack';
  const UNDO_MAX = 10;
  const SEP_KEY = FB.LOCAL.separators;

  // Let content scripts read the Undo label (they only read; all writes happen here).
  try {
    chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });
  } catch (e) { /* older browsers */ }

  async function stack() {
    const r = await chrome.storage.session.get(UNDO_KEY);
    return Array.isArray(r[UNDO_KEY]) ? r[UNDO_KEY] : [];
  }
  async function push(entry) {
    const s = await stack();
    s.push(entry);
    await chrome.storage.session.set({ [UNDO_KEY]: s.slice(-UNDO_MAX) });
  }

  async function getNode(id) {
    const [n] = await chrome.bookmarks.get(String(id));
    return n;
  }

  /** Roots and managed (policy) bookmarks can't be changed. */
  async function assertEditable(id) {
    const n = await getNode(id);
    if (!n || !n.parentId || n.parentId === '0' || n.id === '0') throw new Error('locked');
    if (n.unmodifiable) throw new Error('locked');
    return n;
  }
  async function assertFolderWritable(id) {
    const n = await getNode(id);
    if (!n || n.url !== undefined || n.id === '0' || n.unmodifiable) throw new Error('locked');
    return n;
  }

  async function settingsAllowEdit() {
    return (await FB.getSettings()).allowEdit;
  }

  /** Index to pass to bookmarks.move/create to land before `beforeId` (or at the end). */
  async function indexBefore(parentId, beforeId) {
    const kids = await chrome.bookmarks.getChildren(parentId);
    if (!beforeId) return kids.length;
    const i = kids.findIndex((k) => k.id === beforeId);
    return i < 0 ? kids.length : i;
  }

  /** Normalizes a user-typed address. Throws on nonsense. */
  function cleanUrl(url) {
    let u = String(url || '').trim();
    if (!u) throw new Error('badUrl');
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    try { new URL(u); } catch (e) { throw new Error('badUrl'); }
    return u;
  }

  // ---------------- operations ----------------
  const ops = {
    async update({ id, title, url }) {
      const n = await assertEditable(id);
      const changes = { title: String(title == null ? n.title : title) };
      if (n.url !== undefined && url != null) changes.url = cleanUrl(url);
      await chrome.bookmarks.update(n.id, changes);
      await push({ kind: 'edit', title: n.title, id: n.id, before: { title: n.title, url: n.url } });
      return { kind: 'edit', title: changes.title };
    },

    async create({ parentId, beforeId, title, url }) {
      await assertFolderWritable(parentId);
      const props = { parentId: String(parentId), index: await indexBefore(String(parentId), beforeId), title: String(title || '') };
      if (url != null) props.url = cleanUrl(url);
      const n = await chrome.bookmarks.create(props);
      await push({ kind: 'create', title: n.title, id: n.id });
      return { kind: 'create', title: n.title, id: n.id };
    },

    async move({ id, parentId, beforeId }) {
      const n = await assertEditable(id);
      await assertFolderWritable(parentId);
      // A folder can't go into itself or below itself.
      let p = await getNode(parentId);
      while (p) {
        if (p.id === n.id) throw new Error('intoItself');
        p = p.parentId ? await getNode(p.parentId).catch(() => null) : null;
      }
      const siblings = await chrome.bookmarks.getChildren(n.parentId);
      const at = siblings.findIndex((k) => k.id === n.id);
      const nextId = siblings[at + 1] ? siblings[at + 1].id : null;
      await chrome.bookmarks.move(n.id, { parentId: String(parentId), index: await indexBefore(String(parentId), beforeId) });
      await push({ kind: 'move', title: n.title, id: n.id, from: { parentId: n.parentId, beforeId: nextId } });
      return { kind: 'move', title: n.title };
    },

    async remove({ id }) {
      const n = await assertEditable(id);
      const [sub] = await chrome.bookmarks.getSubTree(n.id);
      const siblings = await chrome.bookmarks.getChildren(n.parentId);
      const at = siblings.findIndex((k) => k.id === n.id);
      // Keep the separators that belong to this subtree (or sit right after the item) so Undo
      // can put them back with the re-created items' new IDs.
      const inside = new Set();
      (function walk(x) { inside.add(x.id); (x.children || []).forEach(walk); })(sub);
      const r = await chrome.storage.local.get(SEP_KEY);
      const seps = (r[SEP_KEY] || []).filter((s) => inside.has(s.folderId) || inside.has(s.afterId));
      if (n.url === undefined) await chrome.bookmarks.removeTree(n.id);
      else await chrome.bookmarks.remove(n.id);
      await push({
        kind: 'delete', title: n.title, node: strip(sub), parentId: n.parentId,
        beforeId: siblings[at + 1] ? siblings[at + 1].id : null, seps,
      });
      return { kind: 'delete', title: n.title };
    },
  };

  /** Only what's needed to re-create a subtree. */
  function strip(n) {
    const o = { id: n.id, title: n.title || '' };
    if (n.url !== undefined) o.url = n.url;
    else o.children = (n.children || []).map(strip);
    return o;
  }

  async function recreate(node, parentId, index, map) {
    const props = { parentId, title: node.title };
    if (index != null) props.index = index;
    if (node.url !== undefined) props.url = node.url;
    const created = await chrome.bookmarks.create(props);
    map.set(node.id, created.id);
    for (const c of node.children || []) await recreate(c, created.id, null, map);
    return created;
  }

  /** Undoes the most recent change. Returns {kind, title} or null if there is nothing to undo. */
  async function undo() {
    const s = await stack();
    const e = s.pop();
    await chrome.storage.session.set({ [UNDO_KEY]: s });
    if (!e) return null;
    switch (e.kind) {
      case 'edit':
        await chrome.bookmarks.update(e.id, e.before.url !== undefined ? { title: e.before.title, url: e.before.url } : { title: e.before.title });
        break;
      case 'create':
        await chrome.bookmarks.removeTree(e.id).catch(() => chrome.bookmarks.remove(e.id));
        break;
      case 'move':
        await chrome.bookmarks.move(e.id, { parentId: e.from.parentId, index: await indexBefore(e.from.parentId, e.from.beforeId) });
        break;
      case 'delete': {
        const map = new Map();
        await recreate(e.node, e.parentId, await indexBefore(e.parentId, e.beforeId), map);
        const fix = (id) => (id != null && map.has(id) ? map.get(id) : id);
        await FB.sepRestore(e.seps.map((x) => Object.assign({}, x, { folderId: fix(x.folderId), afterId: fix(x.afterId) })));
        break;
      }
      case 'sep':
        await FB.sepReplaceAll(e.before);
        break;
      default:
        break;
    }
    return { kind: e.kind, title: e.title };
  }

  /** Records the separator list before a separator change, so it can be undone too. */
  FB.recordSepUndo = async function () {
    const r = await chrome.storage.local.get(SEP_KEY);
    await push({ kind: 'sep', title: '', before: r[SEP_KEY] || [] });
  };

  FB.bmOp = async function (op, args) {
    if (!(await settingsAllowEdit())) throw new Error('editingOff');
    if (!ops[op]) throw new Error('unknown');
    return ops[op](args || {});
  };
  FB.bmUndo = undo;
  FB.bmCleanUrl = cleanUrl;
})(globalThis);
