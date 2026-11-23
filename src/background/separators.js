/* FavBro — separator store and re-anchoring (service worker only; the single writer).
 *
 * A separator is {id, folderId, afterId|null}: "in folder F, directly after bookmark X"
 * (null = start of folder). Only bookmark IDs are stored, in storage.local.
 */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const KEY = FB.LOCAL.separators;
  const DROPPED = FB.LOCAL.dropped;

  // All writes go through one promise queue so concurrent events can't lose updates.
  let queue = Promise.resolve();
  FB.serial = function (fn) {
    const p = queue.then(fn, fn);
    queue = p.catch((e) => console.warn('[FavBro]', e));
    return p;
  };

  async function load() {
    const r = await chrome.storage.local.get(KEY);
    return Array.isArray(r[KEY]) ? r[KEY] : [];
  }

  const keyOf = (s) => s.folderId + '|' + (s.afterId == null ? '' : s.afterId);

  function dedupe(list) {
    const seen = new Set();
    return list.filter((s) => (seen.has(keyOf(s)) ? false : (seen.add(keyOf(s)), true)));
  }

  async function save(list, before) {
    const next = dedupe(list);
    if (before && JSON.stringify(before) === JSON.stringify(next)) return;
    await chrome.storage.local.set({ [KEY]: next });
  }

  async function addDropped(n) {
    if (!n) return;
    const r = await chrome.storage.local.get(DROPPED);
    await chrome.storage.local.set({ [DROPPED]: (r[DROPPED] || 0) + n });
  }

  async function childIds(folderId) {
    try { return (await chrome.bookmarks.getChildren(folderId)).map((c) => c.id); }
    catch (e) { return null; }
  }

  FB.sepNewId = () => crypto.randomUUID();

  FB.sepAdd = (folderId, afterId) => FB.serial(async () => {
    if (!folderId) return;
    const list = await load();
    list.push({ id: FB.sepNewId(), folderId: String(folderId), afterId: afterId == null ? null : String(afterId) });
    await save(list);
  });

  FB.sepDelete = (id) => FB.serial(async () => {
    const list = await load();
    await save(list.filter((s) => s.id !== id), list);
  });

  /** Moves a FavBro separator to another slot. */
  FB.sepMove = (id, folderId, afterId) => FB.serial(async () => {
    const list = await load();
    const s = list.find((x) => x.id === id);
    if (!s) return;
    // The moved one wins over a separator already sitting in the target slot.
    const next = list
      .filter((x) => x.id === id || !(x.folderId === String(folderId) && (x.afterId || null) === (afterId || null)))
      .map((x) => (x.id === id ? Object.assign({}, x, { folderId: String(folderId), afterId: afterId == null ? null : String(afterId) }) : x));
    await save(next, list);
  });

  /** Undo: put separators back (by id: existing ones are updated, missing ones re-added). */
  FB.sepRestore = (items) => FB.serial(async () => {
    const list = await load();
    for (const it of items) {
      const i = list.findIndex((x) => x.id === it.id);
      if (i >= 0) list[i] = Object.assign({}, it);
      else list.push(Object.assign({}, it));
    }
    await save(list);
  });

  /** Undo of a separator change: restore the whole previous list. */
  FB.sepReplaceAll = (items) => FB.serial(async () => {
    await chrome.storage.local.set({ [KEY]: dedupe(Array.isArray(items) ? items : []) });
  });

  /** Replace or merge a list of {folderId, afterId} (from import). */
  FB.sepImport = (items, mode) => FB.serial(async () => {
    const base = mode === 'replace' ? [] : await load();
    for (const it of items) base.push({ id: FB.sepNewId(), folderId: it.folderId, afterId: it.afterId });
    await save(base);
    if (mode === 'replace') await chrome.storage.local.set({ [DROPPED]: 0 });
  });

  /**
   * The item that preceded `movedId` at `oldIndex` in `parentId`, using the folder's current
   * children with the moved item taken out (valid for moves inside the same folder in either
   * direction, moves to another folder, and removals).
   */
  async function predecessor(parentId, oldIndex, movedId) {
    if (!(oldIndex > 0)) return null;
    const ids = await childIds(parentId);
    if (!ids) return null;
    const rest = ids.filter((id) => id !== movedId);
    return rest[oldIndex - 1] || null;
  }

  FB.sepOnMoved = (id, info) => FB.serial(async () => {
    const list = await load();
    const hit = list.filter((s) => s.afterId === id && s.folderId === info.oldParentId);
    if (!hit.length) return;
    const pred = await predecessor(info.oldParentId, info.oldIndex, id);
    const next = list.map((s) => (hit.includes(s) ? Object.assign({}, s, { afterId: pred }) : s));
    await save(next, list);
  });

  FB.sepOnRemoved = (id, info) => FB.serial(async () => {
    const list = await load();
    // Folders removed (the node and all folders below it): their separators go.
    const gone = new Set();
    (function walk(n) {
      if (!n || n.url !== undefined) return;
      gone.add(n.id);
      (n.children || []).forEach(walk);
    })(info.node);
    let next = list.filter((s) => !gone.has(s.folderId));
    const hit = next.filter((s) => s.afterId === id && s.folderId === info.parentId);
    if (hit.length) {
      const pred = await predecessor(info.parentId, info.index, id);
      next = next.map((s) => (hit.includes(s) ? Object.assign({}, s, { afterId: pred }) : s));
    }
    await save(next, list);
  });

  /**
   * Drops separators whose folder or anchor no longer exists (or whose anchor left the folder,
   * e.g. while FavBro was disabled), and counts them. Scheduled with a delay so bookmark events
   * already in flight are re-anchored first.
   */
  let validateTimer = null;
  FB.scheduleValidate = function (delay = 1500) {
    clearTimeout(validateTimer);
    validateTimer = setTimeout(() => FB.serial(validateNow), delay);
  };

  async function validateNow() {
    const list = await load();
    if (!list.length) return;
    const cache = new Map();
    const keep = [];
    for (const s of list) {
      if (!cache.has(s.folderId)) cache.set(s.folderId, await childIds(s.folderId));
      const ids = cache.get(s.folderId);
      if (ids && (s.afterId === null || ids.includes(s.afterId))) keep.push(s);
    }
    if (keep.length !== list.length) {
      await save(keep, list);
      await addDropped(list.length - keep.length);
    }
  }
})(globalThis);
