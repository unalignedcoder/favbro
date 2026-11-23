/* FavBro — export / import.
 *
 * File format (version 1):
 * {
 *   "format": "favbro-backup", "version": 1, "exportedAt": ISO date,
 *   "settings"?: { ...settings without device-specific ids..., "folder": {hash, occ} | null },
 *   "separators"?: [ {folderHash, folderOcc, afterHash|null, afterOcc} ]
 * }
 * Hashes are SHA-256 hex, computed only at export time:
 *   folder  = H("F" ␞ folderPath)
 *   anchor  = H("B" ␞ url ␞ title ␞ parentFolderPath)        (url is "" for a folder anchor)
 * folderPath = canonical root token (same in Edge/Chrome/Vivaldi) ␟ ancestor titles ␟ own title.
 * *Occ disambiguates identical siblings (nth occurrence). Nothing else about bookmarks is written.
 */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const FORMAT = 'favbro-backup';
  const VERSION = 1;
  const US = '\u001f'; // unit separator (path parts)
  const RS = '\u001e'; // record separator (fields)

  async function sha256(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** One walk of the whole tree: per id, the strings that get hashed (never stored). */
  async function indexTree() {
    const [root] = await chrome.bookmarks.getTree();
    const info = new Map();
    const rec = (id) => { if (!info.has(id)) info.set(id, {}); return info.get(id); };
    const pathSeen = new Map();
    function walkFolder(folder, parts) {
      const path = parts.join(US);
      const fOcc = pathSeen.get(path) || 0;
      pathSeen.set(path, fOcc + 1);
      Object.assign(rec(folder.id), { path, fOcc });
      const seen = new Map();
      for (const c of folder.children || []) {
        const key = (c.url || '') + RS + (c.title || '') + RS + path;
        const occ = seen.get(key) || 0;
        seen.set(key, occ + 1);
        Object.assign(rec(c.id), { key, occ, parentId: folder.id });
        if (c.url === undefined) walkFolder(c, parts.concat(c.title || ''));
      }
    }
    (root.children || []).forEach((top, i) => walkFolder(top, [FB.rootToken(top, i)]));
    return info;
  }

  const folderHash = (path) => sha256('F' + RS + path);
  const anchorHash = (key) => sha256('B' + RS + key);

  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function exportFile({ settings: withSettings, separators: withSeps }) {
    const info = await indexTree();
    const out = { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString() };
    let skipped = 0;
    if (withSettings) {
      const s = await FB.getSettings();
      const resolved = await FB.resolveFolder(s.folderId);
      const f = info.get(resolved.id);
      const copy = Object.assign({}, s);
      delete copy.folderId;
      copy.folder = f && f.path !== undefined ? { hash: await folderHash(f.path), occ: f.fOcc } : null;
      out.settings = copy;
    }
    if (withSeps) {
      const r = await chrome.storage.local.get(FB.LOCAL.separators);
      const list = r[FB.LOCAL.separators] || [];
      out.separators = [];
      for (const s of list) {
        const f = info.get(s.folderId);
        if (!f || f.path === undefined) { skipped++; continue; }
        const item = { folderHash: await folderHash(f.path), folderOcc: f.fOcc, afterHash: null, afterOcc: 0 };
        if (s.afterId) {
          const a = info.get(s.afterId);
          if (!a || a.key === undefined || a.parentId !== s.folderId) { skipped++; continue; }
          item.afterHash = await anchorHash(a.key);
          item.afterOcc = a.occ;
        }
        out.separators.push(item);
      }
    }
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    download(`favbro-backup-${stamp}.json`, JSON.stringify(out, null, 2));
    return { separators: out.separators ? out.separators.length : 0, skipped };
  }

  /** Parses and checks a backup file. Throws with a readable message. */
  async function readFile(file) {
    if (file.size > 5 * 1024 * 1024) throw new Error('This file is too large to be a FavBro backup.');
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { throw new Error('This file is not valid JSON.'); }
    if (!data || data.format !== FORMAT) throw new Error('This is not a FavBro backup file.');
    if (typeof data.version !== 'number' || data.version > VERSION) {
      throw new Error(`This backup was made by a newer FavBro (format ${data.version}). Please update FavBro.`);
    }
    return data;
  }

  async function importData(data, { settings: doSettings, separators: doSeps, mode }) {
    const result = { settings: false, folderFound: null, placed: 0, notFound: 0 };
    const needIndex = (doSeps && Array.isArray(data.separators)) || (doSettings && data.settings && data.settings.folder);
    let folders = new Map();
    let anchors = new Map();
    if (needIndex) {
      const info = await indexTree();
      for (const [id, r] of info) {
        if (r.path !== undefined) folders.set((await folderHash(r.path)) + '|' + r.fOcc, id);
        if (r.key !== undefined) anchors.set((await anchorHash(r.key)) + '|' + r.occ, { id, parentId: r.parentId });
      }
    }

    if (doSettings && data.settings && typeof data.settings === 'object') {
      const s = Object.assign({}, data.settings);
      const folder = s.folder;
      delete s.folder;
      delete s.folderId;
      const clean = FB.migrate(s);
      const partial = {};
      for (const k of Object.keys(s)) if (k in FB.DEFAULTS && k !== 'folderId') partial[k] = clean[k];
      if (folder && folder.hash) {
        const id = folders.get(folder.hash + '|' + (folder.occ || 0));
        result.folderFound = !!id;
        if (id) partial.folderId = id;
      }
      await FB.setSettings(partial);
      result.settings = true;
    }

    if (doSeps && Array.isArray(data.separators)) {
      const items = [];
      for (const s of data.separators) {
        const folderId = s && folders.get(s.folderHash + '|' + (s.folderOcc || 0));
        if (!folderId) { result.notFound++; continue; }
        if (!s.afterHash) { items.push({ folderId, afterId: null }); continue; }
        const a = anchors.get(s.afterHash + '|' + (s.afterOcc || 0));
        if (!a || a.parentId !== folderId) { result.notFound++; continue; }
        items.push({ folderId, afterId: a.id });
      }
      const r = await chrome.runtime.sendMessage({ type: 'fb:sepImport', items, mode });
      if (!r || !r.ok) throw new Error((r && r.error) || 'Could not save separators.');
      result.placed = items.length;
    }
    return result;
  }

  FB.backup = { exportFile, readFile, importData, sha256 };
})(globalThis);
