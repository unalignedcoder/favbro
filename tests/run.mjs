// FavBro logic tests (dev only, no dependencies): node tests/run.mjs
// Loads the real extension scripts into a VM context with an in-memory mock of chrome.*.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------- mock browser ----------------
function makeChrome(treeSpec, { idBase = 100, barTitle = 'Favorites bar' } = {}) {
  let nextId = idBase;
  const nodes = new Map();
  const mk = (spec, parentId) => {
    const id = String(spec.id ?? nextId++);
    const n = { id, parentId, title: spec.title || '' };
    if (spec.url !== undefined) n.url = spec.url;
    else n.children = [];
    if (spec.folderType) n.folderType = spec.folderType;
    nodes.set(id, n);
    if (n.children) for (const c of spec.children || []) n.children.push(mk(c, id));
    return n;
  };
  const root = mk({ id: '0', children: [
    { id: '1', title: barTitle, folderType: 'bookmarks-bar', children: treeSpec },
    { id: '2', title: 'Other favorites', folderType: 'other', children: [] },
  ] });
  const clone = (n) => JSON.parse(JSON.stringify(n));
  const store = {};
  const syncStore = {};
  const bookmarks = {
    getTree: async () => [clone(root)],
    get: async (id) => { const n = nodes.get(String(id)); if (!n) throw new Error("Can't find bookmark"); return [clone(n)]; },
    getChildren: async (id) => { const n = nodes.get(String(id)); if (!n || !n.children) throw new Error("Can't find parent"); return n.children.map(clone); },
    getSubTree: async (id) => [clone(nodes.get(String(id)))],
    // Write API, Chromium semantics. Each change also queues the event the browser would fire.
    create: async ({ parentId, index, title, url }) => {
      const p = nodes.get(String(parentId));
      const n = mk(url !== undefined ? { title, url } : { title, children: [] }, p.id);
      p.children.splice(index == null ? p.children.length : index, 0, n);
      return clone(n);
    },
    update: async (id, ch) => { const n = nodes.get(String(id)); Object.assign(n, ch); return clone(n); },
    move: async (id, { parentId, index }) => {
      const n = nodes.get(String(id));
      const oldParent = nodes.get(n.parentId);
      const oldIndex = oldParent.children.indexOf(n);
      let i = index == null ? nodes.get(parentId).children.length : index;
      if (oldParent.id === parentId && i > oldIndex) i--; // index counted with the node still present
      oldParent.children.splice(oldIndex, 1);
      nodes.get(parentId).children.splice(i, 0, n);
      n.parentId = parentId;
      events.push(['moved', n.id, { parentId, index: i, oldParentId: oldParent.id, oldIndex }]);
      return clone(n);
    },
    remove: async (id) => { const info = ops.remove(String(id)); events.push(['removed', String(id), info]); },
    removeTree: async (id) => { const info = ops.remove(String(id)); events.push(['removed', String(id), info]); },
  };
  const events = [];
  const session = {};
  // test-only mutators that mimic the browser + return the event info chrome would send
  const ops = {
    move(id, parentId, index) {
      const n = nodes.get(id);
      const oldParent = nodes.get(n.parentId);
      const oldIndex = oldParent.children.indexOf(n);
      oldParent.children.splice(oldIndex, 1);
      const p = nodes.get(parentId);
      p.children.splice(index, 0, n);
      n.parentId = parentId;
      return { parentId, index, oldParentId: oldParent.id, oldIndex };
    },
    remove(id) {
      const n = nodes.get(id);
      const p = nodes.get(n.parentId);
      const index = p.children.indexOf(n);
      p.children.splice(index, 1);
      const drop = (x) => { nodes.delete(x.id); (x.children || []).forEach(drop); };
      drop(n);
      return { parentId: p.id, index, node: clone(n) };
    },
    ids: (folderId) => nodes.get(folderId).children.map((c) => c.id),
    byTitle: (t) => [...nodes.values()].find((n) => n.title === t).id,
    title: (id) => nodes.get(id).title,
    url: (id) => nodes.get(id).url,
  };
  const chrome = {
    bookmarks,
    storage: {
      local: {
        get: async (k) => { const keys = k == null ? Object.keys(store) : [].concat(k); const o = {}; for (const x of keys) if (x in store) o[x] = structuredClone(store[x]); return o; },
        set: async (o) => { Object.assign(store, structuredClone(o)); },
        remove: async (k) => { [].concat(k).forEach((x) => delete store[x]); },
      },
      sync: { get: async () => ({ ...syncStore }), set: async (o) => { Object.assign(syncStore, o); } },
      session: {
        get: async (k) => { const o = {}; for (const x of [].concat(k)) if (x in session) o[x] = structuredClone(session[x]); return o; },
        set: async (o) => { Object.assign(session, structuredClone(o)); },
        setAccessLevel: () => {},
      },
    },
    runtime: { id: 'test', sendMessage: async () => ({ ok: true }) },
    i18n: { getMessage: (k) => k },
  };
  /** Delivers queued bookmark events to the service worker's separator handlers. */
  const flush = async (FB) => {
    while (events.length) {
      const [kind, id, info] = events.shift();
      if (kind === 'moved') await FB.sepOnMoved(id, info); else await FB.sepOnRemoved(id, info);
    }
  };
  return { chrome, ops, store, flush, syncStore };
}

function load(chrome, files, extra = {}) {
  const ctx = vm.createContext({ chrome, console, crypto: globalThis.crypto, TextEncoder, URL, setTimeout, clearTimeout, structuredClone, ...extra });
  ctx.globalThis = ctx;
  for (const f of files) vm.runInContext(readFileSync(join(ROOT, f), 'utf8'), ctx, { filename: f });
  return ctx.FavBro;
}

const SW_FILES = ['src/shared/defaults.js', 'src/shared/i18n.js', 'src/shared/msg.js', 'src/shared/vivaldi.js', 'src/shared/tree.js', 'src/background/separators.js'];
const SEPS = async (store) => (store.separators || []).map((s) => `${s.folderId}:${s.afterId}`).sort();

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + (e.message || e).toString().split('\n').slice(0, 8).join('\n       ')); }
}

const ABCD = [{ id: 'a', title: 'A', url: 'https://a/' }, { id: 'b', title: 'B', url: 'https://b/' },
  { id: 'c', title: 'C', url: 'https://c/' }, { id: 'd', title: 'D', url: 'https://d/' }];

console.log('separators');

await test('move anchor down in same folder: separator stays where it was (after predecessor)', async () => {
  const { chrome, ops, store } = makeChrome(structuredClone(ABCD));
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('1', 'b');                       // A B | C D
  const info = ops.move('b', '1', 3);              // A C D B  (B moved after D)
  await FB.sepOnMoved('b', info);
  assert.deepEqual(await SEPS(store), ['1:a']);    // A | C D B
});

await test('move another item up past the anchor: still anchored correctly', async () => {
  const { chrome, ops, store } = makeChrome(structuredClone(ABCD));
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('1', 'c');                       // A B C | D
  const info = ops.move('c', '1', 0);              // C A B D
  await FB.sepOnMoved('c', info);
  assert.deepEqual(await SEPS(store), ['1:b']);    // C A B | D
});

await test('move anchor to another folder: separator stays in the old folder', async () => {
  const { chrome, ops, store } = makeChrome([...structuredClone(ABCD), { id: 'f', title: 'F', children: [] }]);
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('1', 'c');
  const info = ops.move('c', 'f', 0);
  await FB.sepOnMoved('c', info);
  assert.deepEqual(await SEPS(store), ['1:b']);
});

await test('unrelated move leaves separators alone', async () => {
  const { chrome, ops, store } = makeChrome(structuredClone(ABCD));
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('1', 'b');
  await FB.sepOnMoved('d', ops.move('d', '1', 0));
  assert.deepEqual(await SEPS(store), ['1:b']);
});

await test('remove anchor: re-anchors to predecessor; first item -> start of folder', async () => {
  const { chrome, ops, store } = makeChrome(structuredClone(ABCD));
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('1', 'c');
  await FB.sepAdd('1', 'a');
  await FB.sepOnRemoved('c', ops.remove('c'));
  await FB.sepOnRemoved('a', ops.remove('a'));
  assert.deepEqual(await SEPS(store), ['1:b', '1:null']);
});

await test('two separators collapsing onto the same slot are merged', async () => {
  const { chrome, ops, store } = makeChrome(structuredClone(ABCD));
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('1', 'a');
  await FB.sepAdd('1', 'b');                       // A | B | C D
  await FB.sepOnRemoved('b', ops.remove('b'));     // A | C D
  assert.deepEqual(await SEPS(store), ['1:a']);
});

await test('removing a folder deletes separators in it and its subfolders', async () => {
  const { chrome, ops, store } = makeChrome([{ id: 'f', title: 'F', children: [
    { id: 'x', title: 'X', url: 'https://x/' }, { id: 'g', title: 'G', children: [{ id: 'y', title: 'Y', url: 'https://y/' }] }] },
  ...structuredClone(ABCD)]);
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('f', 'x');
  await FB.sepAdd('g', null);
  await FB.sepAdd('1', 'a');
  await FB.sepOnRemoved('f', ops.remove('f'));
  assert.deepEqual(await SEPS(store), ['1:a']);
});

await test('adding the same separator twice stores it once; delete works', async () => {
  const { chrome, store } = makeChrome(structuredClone(ABCD));
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('1', 'a');
  await FB.sepAdd('1', 'a');
  assert.equal(store.separators.length, 1);
  await FB.sepDelete(store.separators[0].id);
  assert.equal(store.separators.length, 0);
});

await test('validation drops separators with missing anchors and counts them', async () => {
  const { chrome, ops, store } = makeChrome(structuredClone(ABCD));
  const FB = load(chrome, SW_FILES);
  await FB.sepAdd('1', 'a');
  await FB.sepAdd('1', 'c');
  ops.remove('c');                                 // changed while "disabled": no event
  FB.scheduleValidate(0);
  await new Promise((r) => setTimeout(r, 20));
  await FB.serial(() => {});
  assert.deepEqual(await SEPS(store), ['1:a']);
  assert.equal(store.separatorsDropped, 1);
});

console.log('settings');

await test('migrate fills defaults, clamps ranges, rejects bad enums/colors', async () => {
  const { chrome } = makeChrome([]);
  const FB = load(chrome, SW_FILES);
  const s = FB.migrate({ barHeight: 999, displayMode: 'nope', flatColor: 'red', show: 'icon', folderId: '5' });
  assert.equal(s.barHeight, 64);
  assert.equal(s.displayMode, 'always');
  assert.equal(s.flatColor, '#4a8fe7');
  assert.equal(s.show, 'icon');
  assert.equal(s.folderId, '5');
});

await test('Vivaldi native separator detection', async () => {
  const { chrome } = makeChrome([]);
  const FB = load(chrome, SW_FILES);
  assert.equal(FB.isNativeSeparator({ title: '---', url: 'http://bookmark.placeholder.url/' }), true);
  assert.equal(FB.isNativeSeparator({ title: '---', url: 'https://example.com/' }), false);
  assert.equal(FB.isNativeSeparator({ title: 'Folder' }), false);
});

await test('click target: own setting, following TabItBro, TabItBro absent', async () => {
  const { chrome } = makeChrome([]);
  const FB = load(chrome, SW_FILES);
  const s = (o) => FB.migrate(o);
  assert.equal(FB.clickTarget(s({}), null), 'current');
  assert.equal(FB.clickTarget(s({ clickTarget: 'newtab' }), null), 'tab');
  assert.equal(FB.clickTarget(s({ clickTarget: 'newtab', newTabBackground: true }), null), 'tab-bg');
  // TabItBro answers and is followed: its values win
  assert.equal(FB.clickTarget(s({ clickTarget: 'newtab' }), { bookmarks: false, openInBackground: true }), 'current');
  assert.equal(FB.clickTarget(s({}), { bookmarks: true, openInBackground: false }), 'tab');
  assert.equal(FB.clickTarget(s({}), { bookmarks: true, openInBackground: true }), 'tab-bg');
  // not followed: own setting
  assert.equal(FB.clickTarget(s({ followTabItBro: false }), { bookmarks: true, openInBackground: true }), 'current');
});
console.log('backup');

const TREE_SPEC = () => [
  { title: 'Work', children: [
    { title: 'Mail', url: 'https://mail.example/' },
    { title: 'Docs', url: 'https://docs.example/' },
    { title: 'Docs', url: 'https://docs.example/' },   // exact duplicate sibling
    { title: 'Dev', children: [{ title: 'Repo', url: 'https://git.example/' }] },
  ] },
  { title: 'News', url: 'https://news.example/' },
];

await test('export on device A, import on device B (different IDs, Chrome root title)', async () => {
  // Device A (Edge)
  const A = makeChrome(TREE_SPEC(), { idBase: 100, barTitle: 'Favorites bar' });
  let written = null;
  const domStub = {
    document: { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } },
    URL: { createObjectURL: (b) => { written = b; return 'blob:x'; }, revokeObjectURL() {} },
    Blob,
  };
  const FBa = load(A.chrome, [...SW_FILES, 'src/options/backup.js'], domStub);
  const work = A.ops.byTitle('Work');
  const ids = A.ops.ids(work);                       // Mail, Docs, Docs, Dev
  await FBa.sepAdd(work, null);                      // start of Work
  await FBa.sepAdd(work, ids[2]);                    // after the 2nd "Docs"
  await FBa.sepAdd(work, ids[3]);                    // after folder Dev
  await FBa.sepAdd(A.ops.byTitle('Dev'), A.ops.ids(A.ops.byTitle('Dev'))[0]);
  await FBa.sepAdd('1', work);                       // on the bar, after Work
  A.store.folderId = work;
  const r = await FBa.backup.exportFile({ settings: true, separators: true });
  assert.equal(r.separators, 5);
  const json = await written.text();
  assert.ok(!/example|Work|Docs|Mail/.test(json), 'no urls or titles in the file');

  // Device B (Chrome): same structure, different ids and root title
  const B = makeChrome(TREE_SPEC(), { idBase: 900, barTitle: 'Bookmarks bar' });
  let sent = null;
  B.chrome.runtime.sendMessage = async (m) => { sent = m; return { ok: true }; };
  const FBb = load(B.chrome, [...SW_FILES, 'src/options/backup.js'], domStub);
  let synced = {};
  B.chrome.storage.sync.set = async (o) => { Object.assign(synced, o); };
  const data = JSON.parse(json);
  const res = await FBb.backup.importData(data, { settings: true, separators: true, mode: 'replace' });
  assert.equal(res.placed, 5);
  assert.equal(res.notFound, 0);
  assert.equal(res.folderFound, true);
  const workB = B.ops.byTitle('Work');
  const idsB = B.ops.ids(workB);
  const got = Array.from(sent.items, (i) => `${i.folderId}:${i.afterId}`).sort(); // (VM-realm array -> local)
  const want = [`${workB}:null`, `${workB}:${idsB[2]}`, `${workB}:${idsB[3]}`,
    `${B.ops.byTitle('Dev')}:${B.ops.ids(B.ops.byTitle('Dev'))[0]}`, `1:${workB}`].sort();
  assert.deepEqual(got, want);
  assert.equal(B.store.folderId, workB);
  assert.equal(sent.mode, 'replace');
});

await test('import reports separators whose anchors are missing', async () => {
  const A = makeChrome(TREE_SPEC());
  let written = null;
  const domStub = {
    document: { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } },
    URL: { createObjectURL: (b) => { written = b; return 'blob:x'; }, revokeObjectURL() {} }, Blob,
  };
  const FBa = load(A.chrome, [...SW_FILES, 'src/options/backup.js'], domStub);
  await FBa.sepAdd('1', A.ops.byTitle('News'));
  await FBa.sepAdd('1', A.ops.byTitle('Work'));
  await FBa.backup.exportFile({ settings: false, separators: true });
  const spec = TREE_SPEC(); spec[1].title = 'Headlines';            // renamed on device B
  const B = makeChrome(spec, { idBase: 500 });
  const FBb = load(B.chrome, [...SW_FILES, 'src/options/backup.js'], domStub);
  const res = await FBb.backup.importData(JSON.parse(await written.text()), { settings: false, separators: true, mode: 'merge' });
  assert.equal(res.placed, 1);
  assert.equal(res.notFound, 1);
});

console.log('editing');

const EDIT_FILES = [...SW_FILES, 'src/background/edit.js'];
const titles = (A, folderId) => A.ops.ids(folderId).map((id) => A.ops.title(id));

await test('delete + undo: bookmark comes back in place, separator re-anchored to the new copy', async () => {
  const A = makeChrome(structuredClone(ABCD));
  const FB = load(A.chrome, EDIT_FILES);
  await FB.sepAdd('1', 'b');                                   // A B | C D
  await FB.bmOp('remove', { id: 'b' });
  await A.flush(FB);                                           // browser event -> separator moves to after A
  assert.deepEqual(await SEPS(A.store), ['1:a']);
  const u = await FB.bmUndo();
  assert.equal(u.kind, 'delete');
  assert.deepEqual(titles(A, '1'), ['A', 'B', 'C', 'D']);
  const newB = A.ops.ids('1')[1];
  assert.notEqual(newB, 'b');
  assert.deepEqual(await SEPS(A.store), ['1:' + newB]);       // A B | C D again
});

await test('delete folder + undo: whole subtree and its separators restored with new IDs', async () => {
  const A = makeChrome([{ id: 'f', title: 'F', children: [
    { id: 'x', title: 'X', url: 'https://x/' }, { id: 'g', title: 'G', children: [{ id: 'y', title: 'Y', url: 'https://y/' }] }] },
  ...structuredClone(ABCD)]);
  const FB = load(A.chrome, EDIT_FILES);
  await FB.sepAdd('f', 'x');
  await FB.sepAdd('g', null);
  await FB.bmOp('remove', { id: 'f' });
  await A.flush(FB);
  assert.deepEqual(await SEPS(A.store), []);
  await FB.bmUndo();
  const f2 = A.ops.byTitle('F');
  const g2 = A.ops.byTitle('G');
  assert.deepEqual(titles(A, '1'), ['F', 'A', 'B', 'C', 'D']);
  assert.deepEqual(titles(A, f2), ['X', 'G']);
  assert.deepEqual(titles(A, g2), ['Y']);
  assert.deepEqual(await SEPS(A.store), [`${f2}:${A.ops.byTitle('X')}`, `${g2}:null`].sort());
});

await test('move within a folder (down and up) and undo', async () => {
  const A = makeChrome(structuredClone(ABCD));
  const FB = load(A.chrome, EDIT_FILES);
  await FB.bmOp('move', { id: 'a', parentId: '1', beforeId: 'd' });   // B C A D
  assert.deepEqual(titles(A, '1'), ['B', 'C', 'A', 'D']);
  await FB.bmOp('move', { id: 'd', parentId: '1', beforeId: 'b' });   // D B C A
  assert.deepEqual(titles(A, '1'), ['D', 'B', 'C', 'A']);
  await FB.bmOp('move', { id: 'b', parentId: '1', beforeId: null });  // D C A B (to the end)
  assert.deepEqual(titles(A, '1'), ['D', 'C', 'A', 'B']);
  await FB.bmUndo(); await FB.bmUndo(); await FB.bmUndo();
  assert.deepEqual(titles(A, '1'), ['A', 'B', 'C', 'D']);
});

await test('a folder cannot be moved into itself or a subfolder', async () => {
  const A = makeChrome([{ id: 'f', title: 'F', children: [{ id: 'g', title: 'G', children: [] }] }]);
  const FB = load(A.chrome, EDIT_FILES);
  await assert.rejects(FB.bmOp('move', { id: 'f', parentId: 'g', beforeId: null }), /intoItself/);
  await assert.rejects(FB.bmOp('move', { id: 'f', parentId: 'f', beforeId: null }), /intoItself/);
});

await test('edit + create (with address cleanup) and undo', async () => {
  const A = makeChrome(structuredClone(ABCD));
  const FB = load(A.chrome, EDIT_FILES);
  await FB.bmOp('update', { id: 'a', title: 'Alpha', url: 'example.com' });
  assert.equal(A.ops.title('a'), 'Alpha');
  assert.equal(A.ops.url('a'), 'https://example.com');
  await assert.rejects(FB.bmOp('update', { id: 'a', url: 'http://' }), /badUrl/);
  const c = await FB.bmOp('create', { parentId: '1', beforeId: 'c', title: 'New' });
  assert.deepEqual(titles(A, '1'), ['Alpha', 'B', 'New', 'C', 'D']);
  await FB.bmUndo();                                           // undo create
  assert.deepEqual(titles(A, '1'), ['Alpha', 'B', 'C', 'D']);
  await FB.bmUndo();                                           // undo edit
  assert.equal(A.ops.title('a'), 'A');
  assert.equal(A.ops.url('a'), 'https://a/');
  assert.equal(await FB.bmUndo(), null);                       // nothing left
  assert.ok(c.id);
});

await test('roots are locked; editing can be switched off', async () => {
  const A = makeChrome(structuredClone(ABCD));
  const FB = load(A.chrome, EDIT_FILES);
  await assert.rejects(FB.bmOp('remove', { id: '1' }), /locked/);
  A.syncStore.allowEdit = false;
  await assert.rejects(FB.bmOp('remove', { id: 'a' }), /editingOff/);
});

await test('separator changes can be undone; separators can be moved', async () => {
  const A = makeChrome(structuredClone(ABCD));
  const FB = load(A.chrome, EDIT_FILES);
  await FB.recordSepUndo(); await FB.sepAdd('1', 'a');
  const id = A.store.separators[0].id;
  await FB.recordSepUndo(); await FB.sepMove(id, '1', 'c');
  assert.deepEqual(await SEPS(A.store), ['1:c']);
  await FB.bmUndo();
  assert.deepEqual(await SEPS(A.store), ['1:a']);
  await FB.bmUndo();
  assert.deepEqual(await SEPS(A.store), []);
});
console.log('translations');

await test('every message key used in the code exists in _locales/en/messages.json (and none is unused)', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const messages = JSON.parse(readFileSync(join(ROOT, '_locales/en/messages.json'), 'utf8'));
  for (const [k, v] of Object.entries(messages)) {
    assert.ok(/^[A-Za-z0-9_]+$/.test(k), 'bad key name ' + k);
    assert.equal(typeof v.message, 'string', 'no message for ' + k);
  }
  const files = [];
  (function walk(dir) {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|html)$/.test(f)) files.push(p);
    }
  })(join(ROOT, 'src'));
  files.push(join(ROOT, 'manifest.json'));
  const used = new Set();
  const patterns = [
    [/\bt\('([A-Za-z0-9_]+)'/g, (k) => [k]],                       // FB.t('k') / t('k')
    [/\btn\('([A-Za-z0-9_]+)'/g, (k) => [k + '_one', k + '_other']], // plural pair
    [/data-i18n(?:-title|-placeholder|-aria|-alt)?="([A-Za-z0-9_]+)"/g, (k) => [k]],
    [/__MSG_([A-Za-z0-9_]+)__/g, (k) => [k]],
    [/(?:bar|note): '([A-Za-z0-9_]+)'/g, (k) => [k]],               // keys stored in BROWSER_INFO
  ];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const [re, keys] of patterns) for (const m of src.matchAll(re)) keys(m[1]).forEach((k) => used.add(k));
    // Keys chosen at run time (lookup tables, a ? 'x' : 'y'): any quoted string equal to a key.
    if (f.endsWith('.js')) for (const m of src.matchAll(/'([A-Za-z0-9_]+)'/g)) if (m[1] in messages) used.add(m[1]);
  }
  const missing = [...used].filter((k) => !(k in messages));
  assert.equal(missing.join(', '), '', 'keys used but not defined');
  const unused = Object.keys(messages).filter((k) => !used.has(k));
  assert.equal(unused.join(', '), '', 'keys defined but never used');
});
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
