/* FavBro — the bar: rendering, overflow "»", clicks, keyboard, separators, context menu.
 * Used by the content script (inside a closed shadow root) and by the options live preview. */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const UI = (FB.ui = FB.ui || {});
  const el = UI.el;

  const isSepKind = (k) => k === 'sep' || k === 'nsep';

  function hostOf(url) {
    try { return new URL(url).hostname || url; } catch (e) { return url || ''; }
  }
  UI.label = (n) => (n.title && n.title.trim()) || (n.url ? hostOf(n.url) : FB.t('untitled'));

  /** Decodes {png: base64} into an ImageBitmap without any URL load (immune to page CSP). */
  UI.decodeCustomIcon = async function (ci) {
    if (!ci || !ci.png) return null;
    try {
      const bin = atob(ci.png);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    } catch (e) { return null; }
  };

  /**
   * cfg: {
   *   root: ShadowRoot | Element, host: Element (for outside-click detection), preview: bool,
   *   faviconUrl(url) -> string,
   *   actions: { open(url, where), openAll(folderId), sepAdd(folderId, afterId), sepDelete(id), sepMove(id, folderId, afterId),
 *              openOptions(), bm(op, args) -> Promise<{ok, data, error}>, undo() -> Promise<{ok, data}> },
 *   pageInfo() -> {title, url} | null   (the page the bar is on, for "Add this page here")
   *   onMenuChange(open: bool), onEscape()
   * }
   */
  UI.createBar = function (cfg) {
    const root = cfg.root;
    const S = {
      settings: FB.migrate({}), tree: null, seps: [], bitmap: null,
      sepIndex: new Map(), folders: new Map(),
    };
    const rowEntry = new WeakMap();

    const style = el('style');
    style.textContent = UI.CSS;
    const wrap = el('div', 'wrap');
    const bar = el('div', 'bar hidden'); // shown by the display logic once settings are known
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', FB.t('barLabel'));
    const items = el('div', 'items');
    const more = el('div', 'item more hide');
    more.tabIndex = -1;
    more.title = FB.t('barMore');
    more.setAttribute('aria-haspopup', 'menu');
    const moreIc = el('span', 'ic');
    moreIc.appendChild(FB.icons.make('more'));
    more.appendChild(moreIc);
    const layer = el('div', 'layer');
    bar.append(items, more);
    wrap.append(bar, layer);
    root.append(style, wrap);

    let barEntries = [];
    let barEls = [];
    let cut = 0;
    let savedFocus = null;
    let kbMode = false;
    let hoverTimer = null;
    let hoverClose = null;
    let openedByHover = false;
    let destroyed = false;
    let lastOpener = null;

    // ---------- data ----------
    function indexData() {
      S.folders = new Map();
      (function walk(n) {
        if (!n || !n.children) return;
        S.folders.set(n.id, n);
        n.children.forEach(walk);
      })(S.tree);
      S.sepIndex = new Map();
      for (const s of S.seps) {
        if (!s || !S.folders.has(s.folderId)) continue;
        if (!S.sepIndex.has(s.folderId)) S.sepIndex.set(s.folderId, new Map());
        S.sepIndex.get(s.folderId).set(s.afterId == null ? '' : s.afterId, s);
      }
    }

    /** Bookmarks of a folder interleaved with FavBro separators (resolved by ID only). */
    function entriesFor(folder) {
      const slots = S.sepIndex.get(folder.id);
      const out = [];
      const sepAt = (key) => {
        const s = slots && slots.get(key);
        if (s) out.push({ kind: 'sep', sep: s, folderId: folder.id });
      };
      sepAt('');
      (folder.children || []).forEach((c, i) => {
        const kind = c.nativeSep ? 'nsep' : c.children ? 'folder' : 'link';
        out.push({ kind, node: c, folderId: folder.id, index: i, disabled: kind === 'link' && FB.isScriptUrl(c.url) });
        sepAt(c.id);
      });
      return out;
    }

    // ---------- elements ----------
    function folderIcon() {
      const s = S.settings;
      if (s.folderIcon === 'custom' && S.bitmap) {
        const c = el('canvas');
        const px = Math.min(64, Math.ceil(16 * (devicePixelRatio || 1)));
        c.width = px; c.height = px;
        const cx = c.getContext('2d');
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(S.bitmap, 0, 0, px, px);
        return c;
      }
      const name = s.folderIcon === 'custom' ? 'folder-yellow' : 'folder-' + s.folderIcon;
      return FB.icons.make(name, s.flatColor);
    }

    function linkIcon(n) {
      if (FB.isScriptUrl(n.url)) return FB.icons.make('globe');
      const img = el('img');
      img.alt = '';
      img.width = 16; img.height = 16;
      img.decoding = 'async';
      img.draggable = false;
      img.addEventListener('error', () => img.replaceWith(FB.icons.make('globe')), { once: true });
      img.src = cfg.faviconUrl(n.url);
      return img;
    }

    function build(e, inMenu) {
      if (isSepKind(e.kind)) {
        const s = el('div', inMenu ? 'hsep' : 'sep');
        s.setAttribute('role', 'separator');
        rowEntry.set(s, e);
        return s;
      }
      if (e.kind === 'empty') {
        const r = el('div', 'row empty');
        r.textContent = FB.t('menuEmpty');
        rowEntry.set(r, e);
        return r;
      }
      const n = e.node;
      const folder = e.kind === 'folder';
      const r = el('div', inMenu ? 'row' : 'item');
      r.tabIndex = -1;
      r.setAttribute('role', inMenu ? 'menuitem' : 'button');
      if (folder) r.setAttribute('aria-haspopup', 'menu');
      const ic = el('span', 'ic');
      ic.appendChild(folder ? folderIcon() : linkIcon(n));
      const lb = el('span', 'lb');
      lb.textContent = UI.label(n);
      r.append(ic, lb);
      if (inMenu && folder) {
        const ch = el('span', 'chev');
        ch.appendChild(FB.icons.make('chevron'));
        r.appendChild(ch);
      }
      if (e.disabled) {
        r.classList.add('disabled');
        r.title = UI.label(n) + '\n' + FB.t('bookmarkletDisabled');
      } else {
        r.title = folder ? UI.label(n) : (n.title ? n.title + '\n' : '') + n.url;
      }
      rowEntry.set(r, e);
      return r;
    }

    // ---------- render & overflow ----------
    function applyVars() {
      const s = S.settings;
      wrap.className = ['wrap', 'align-' + s.align, 'theme-' + s.theme, 'show-' + s.show, s.shadow ? 'shadow' : '', cfg.preview ? 'preview' : '']
        .filter(Boolean).join(' ');
      const v = wrap.style;
      v.setProperty('--fb-h', s.barHeight + 'px');
      v.setProperty('--fb-gap', s.spacing + 'px');
      v.setProperty('--fb-row-h', s.menuItemHeight + 'px');
      v.setProperty('--fb-font', s.fontSize + 'px');
      v.setProperty('--fb-maxw', s.maxLabelWidth + 'px');
      v.setProperty('--fb-a', String(s.bgOpacity / 100));
    }

    /** keepMenus: rebuild open menus in place instead of closing them (data-only changes). */
    function render(keepMenus) {
      if (destroyed) return;
      const refreshMenus = keepMenus && menus.isOpen();
      if (!refreshMenus) closeMenus();
      applyVars();
      items.textContent = '';
      barEntries = S.tree ? entriesFor(S.tree) : [];
      barEls = barEntries.map((e) => build(e, false));
      if (!barEls.length) {
        const ph = el('span', 'placeholder');
        ph.textContent = S.tree ? FB.t('barEmptyFolder') : '';
        rowEntry.set(ph, { kind: 'empty', folderId: S.tree && S.tree.id });
        items.appendChild(ph);
      } else {
        items.append(...barEls);
      }
      layout();
      if (refreshMenus) {
        menus.refresh(menuEntries, (source) => {
          if (source === MORE) return more.classList.contains('hide') ? null : more;
          const i = barEntries.findIndex((e, k) => k < cut && e.kind === 'folder' && e.node.id === source);
          return i >= 0 ? barEls[i] : null;
        });
        lastOpener = menus.opener() || lastOpener;
      }
    }

    const MORE = '»more';
    /** Entries of an open menu by its source (a folder id, or the overflow menu). */
    function menuEntries(source) {
      if (source === MORE) return barEntries.slice(cut);
      const f = S.folders.get(source);
      if (!f) return null;
      const list = entriesFor(f);
      return list.length ? list : [{ kind: 'empty', folderId: f.id }];
    }

    function layout() {
      if (destroyed) return;
      for (const x of barEls) x.classList.remove('hide');
      more.classList.add('hide');
      cut = barEls.length;
      if (items.scrollWidth <= items.clientWidth + 1) return;
      more.classList.remove('hide');
      const limit = items.clientWidth;
      for (let i = 0; i < barEls.length; i++) {
        const x = barEls[i];
        if (x.offsetLeft + x.offsetWidth > limit) { cut = i; break; }
      }
      while (cut > 0 && isSepKind(barEntries[cut - 1].kind)) cut--;
      for (let i = cut; i < barEls.length; i++) barEls[i].classList.add('hide');
    }

    let rafId = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(layout);
    });
    ro.observe(bar);

    // ---------- actions ----------
    async function openAllOf(folder) {
      const urls = (folder.children || []).filter((c) => !c.children && !c.nativeSep && !FB.isScriptUrl(c.url));
      if (!urls.length) return;
      if (urls.length > S.settings.openAllConfirm) {
        closeMenus();
        const ok = await UI.confirm(layer, FB.t('openAllConfirm', urls.length, UI.label(folder)), FB.t('openAllButton'));
        if (!ok) return;
      }
      cfg.actions.openAll(folder.id);
    }

    function activate(e, ev) {
      if (e.kind === 'link') {
        if (e.disabled) return 'keep';
        const bg = ev.button === 1 || ev.ctrlKey || ev.metaKey;
        const where = bg ? 'background' : ev.shiftKey ? 'window' : 'current';
        cfg.actions.open(e.node.url, where);
        if (bg) pin(); // opened in the background: the menu stays for more
        return bg ? 'keep' : 'close';
      }
      if (e.kind === 'folder' && (ev.button === 1 || ev.ctrlKey || ev.shiftKey || ev.metaKey)) {
        openAllOf(e.node);
        return 'close';
      }
      return undefined;
    }

    // ---------- menus ----------
    const menus = UI.createMenus({
      root, layer, rowEntry,
      buildRow: (e) => build(e, true),
      // Empty folders get an "(empty)" row that knows its folder (for "Insert separator").
      entriesOf: (node) => {
        const list = entriesFor(node);
        return list.length ? list : [{ kind: 'empty', folderId: node.id }];
      },
      activate,
      hoverDelay: () => S.settings.folderHoverDelay,
      onChange: menuChanged,
      onTopLeftRight: (dir) => {
        const targets = openableBarEls();
        const i = targets.indexOf(menus.opener());
        if (i < 0 || !targets.length) return;
        openBarMenu(targets[(i + dir + targets.length) % targets.length], true);
      },
      onEscapeTop: () => {},
    });
    const ctxm = UI.createContextMenu({ layer, onChange: menuChanged });

    function menuChanged() {
      const open = menus.isOpen();
      const opener = menus.opener();
      for (const x of barEls.concat(more)) x.classList.toggle('open', open && x === opener);
      if (!open) {
        openedByHover = false;
        if (!ctxm.isOpen()) restoreFocus();
      }
      cfg.onMenuChange && cfg.onMenuChange(open || ctxm.isOpen());
    }

    function restoreFocus() {
      const active = root.activeElement;
      if (!active || !active.classList || !active.classList.contains('menu')) return;
      if (kbMode) {
        const op = lastOpener;
        if (op && op.isConnected && !op.classList.contains('hide')) { op.focus({ preventScroll: true }); return; }
      }
      active.blur();
      if (savedFocus && savedFocus.isConnected && savedFocus.focus) {
        try { savedFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }
      savedFocus = null;
    }

    function openBarMenu(t, focusFirst) {
      clearTimeout(hoverTimer);
      if (!root.activeElement) savedFocus = document.activeElement;
      let source;
      if (t === more) source = MORE;
      else {
        const e = rowEntry.get(t);
        if (!e || e.kind !== 'folder') return;
        source = e.node.id;
      }
      lastOpener = t;
      menus.open(menuEntries(source) || [], t.getBoundingClientRect(), t, focusFirst, source);
    }

    function closeMenus() {
      ctxm.close();
      menus.closeAll();
    }

    const openableBarEls = () =>
      barEls.filter((x, i) => i < cut && barEntries[i].kind === 'folder').concat(more.classList.contains('hide') ? [] : [more]);
    const focusableBarEls = () =>
      barEls.filter((x, i) => i < cut && !isSepKind(barEntries[i].kind)).concat(more.classList.contains('hide') ? [] : [more]);

    // ---------- bar events ----------
    wrap.addEventListener('mousedown', (ev) => {
      // Keep page focus/selection intact and suppress middle-click autoscroll — inside FavBro only.
      if (!ev.target.closest('.dialog')) ev.preventDefault();
    });
    wrap.addEventListener('pointerdown', (ev) => {
      if (!ev.target.closest('.ctx')) ctxm.close();
      if (!ev.target.closest('.menu, .item, .dialog, .toast, .sep, .placeholder')) menus.closeAll();
      kbMode = false;
    });

    bar.addEventListener('click', (ev) => {
      const t = ev.target.closest('.item');
      if (!t) return;
      if (t === more) { if (menus.opener() === more) menus.closeAll(); else openBarMenu(more, false); return; }
      const e = rowEntry.get(t);
      if (!e) return;
      if (e.kind === 'folder' && !(ev.ctrlKey || ev.shiftKey || ev.metaKey)) {
        if (menus.opener() === t) {
          if (openedByHover) openedByHover = false; // a click "pins" a hover-opened menu
          else menus.closeAll();
        } else { openBarMenu(t, false); openedByHover = false; }
        return;
      }
      if (activate(e, ev) === 'close') closeMenus();
    });

    bar.addEventListener('auxclick', (ev) => {
      if (ev.button !== 1) return;
      const t = ev.target.closest('.item');
      const e = t && rowEntry.get(t);
      if (e) activate(e, ev);
    });

    bar.addEventListener('mouseover', (ev) => {
      const t = ev.target.closest('.item');
      clearTimeout(hoverTimer);
      if (!t) return;
      const openable = t === more || (rowEntry.get(t) || {}).kind === 'folder';
      if (!openable) return;
      if (menus.isOpen()) { if (menus.opener() !== t) { openBarMenu(t, false); } return; }
      if (S.settings.folderOpen === 'hover') {
        hoverTimer = setTimeout(() => { openBarMenu(t, false); openedByHover = true; }, S.settings.folderHoverDelay);
      }
    });
    bar.addEventListener('mouseout', (ev) => {
      if (!ev.relatedTarget || !bar.contains(ev.relatedTarget)) clearTimeout(hoverTimer);
    });

    // Hover-opened menus close when the pointer leaves FavBro for a moment.
    wrap.addEventListener('mouseleave', () => {
      if (!openedByHover) return;
      clearTimeout(hoverClose);
      hoverClose = setTimeout(() => { if (openedByHover) menus.closeAll(); }, S.settings.folderHoverDelay + 400);
    });
    wrap.addEventListener('mouseenter', () => clearTimeout(hoverClose));

    bar.addEventListener('keydown', (ev) => {
      const list = focusableBarEls();
      const t = ev.target.closest('.item');
      const i = list.indexOf(t);
      if (i < 0) return;
      kbMode = true;
      const e = rowEntry.get(t);
      let handled = true;
      switch (ev.key) {
        case 'ArrowRight': list[(i + 1) % list.length].focus(); break;
        case 'ArrowLeft': list[(i - 1 + list.length) % list.length].focus(); break;
        case 'Home': list[0].focus(); break;
        case 'End': list[list.length - 1].focus(); break;
        case 'ArrowDown': case 'Enter': case ' ':
          if (t === more || (e && e.kind === 'folder' && !(ev.ctrlKey || ev.shiftKey))) openBarMenu(t, true);
          else if (e && ev.key !== 'ArrowDown') { if (activate(e, ev) === 'close') cfg.onEscape && cfg.onEscape(); }
          break;
        case 'Escape': case 'Tab': cfg.onEscape && cfg.onEscape(); break;
        default: handled = false;
      }
      if (handled) ev.preventDefault();
    });
    bar.addEventListener('focusin', (ev) => {
      const t = ev.target.closest('.item');
      for (const x of barEls.concat(more)) x.classList.toggle('kb', x === t && kbMode);
    });
    bar.addEventListener('focusout', () => { for (const x of barEls.concat(more)) x.classList.remove('kb'); });

    // Keys pressed inside FavBro are ours: don't let page shortcuts see them.
    for (const type of ['keydown', 'keyup', 'keypress']) wrap.addEventListener(type, (ev) => ev.stopPropagation());

    // ---------- editing bookmarks (all changes go through the background worker) ----------
    let undoTop = null; // {kind, title} of the most recent change, for the "Undo …" menu item
    const canEdit = () => !!(S.settings.allowEdit && cfg.actions.bm);
    const onSession = (changes, area) => {
      if (area === 'session' && changes.undoStack) {
        const s = changes.undoStack.newValue || [];
        undoTop = s[s.length - 1] || null;
      }
    };
    try {
      chrome.storage.onChanged.addListener(onSession);
      chrome.storage.session.get('undoStack').then((r) => {
        const s = r.undoStack || [];
        undoTop = s[s.length - 1] || null;
      }).catch(() => {});
    } catch (e) { /* no access */ }

    const UNDO_TEXT = { delete: 'undoDelete', edit: 'undoEdit', move: 'undoMove', create: 'undoCreate', sep: 'undoSep' };
    const DONE_TEXT = { delete: 'toastDeleted', edit: 'toastEdited', move: 'toastMoved', create: 'toastCreated' };
    const ERR_TEXT = { locked: 'errLocked', badUrl: 'errBadUrl', editingOff: 'errEditingOff', intoItself: 'errIntoItself' };
    const undoLabel = (u) => FB.t('ctxUndo', FB.t(UNDO_TEXT[u.kind] || 'undoSep', u.title || FB.t('untitled')));

    async function bmCall(op, args) {
      pin();
      const r = await cfg.actions.bm(op, args);
      if (!r || !r.ok) {
        UI.toast(layer, FB.t('toastFailed', FB.t(ERR_TEXT[r && r.error] || 'errUnknown')));
        return null;
      }
      const d = r.data || {};
      if (DONE_TEXT[d.kind]) UI.toast(layer, FB.t(DONE_TEXT[d.kind], d.title || FB.t('untitled')), { label: FB.t('toastUndo'), run: doUndo });
      return d;
    }

    async function doUndo() {
      pin();
      const r = await cfg.actions.undo();
      if (!r || !r.ok) UI.toast(layer, FB.t('toastFailed', FB.t('errUnknown')), null, 4000);
      else UI.toast(layer, r.data ? FB.t('toastUndone') : FB.t('toastNothingToUndo'), null, 3000);
    }

    function urlOk(u) {
      let s = String(u || '').trim();
      if (!s) return false;
      if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
      try { new URL(s); return true; } catch (e) { return false; }
    }

    async function editEntry(e) {
      const n = e.node;
      const folder = e.kind === 'folder';
      const fields = [{ name: 'title', label: FB.t('dlgName'), value: n.title || '' }];
      if (!folder) fields.push({ name: 'url', label: FB.t('dlgUrl'), value: n.url || '' });
      const v = await UI.prompt(layer, {
        title: FB.t(folder ? 'dlgRenameTitle' : 'dlgEditTitle'), fields, ok: FB.t('btnSave'),
        validate: (x) => (!folder && !urlOk(x.url) ? FB.t('errBadUrl') : ''),
      });
      if (v) bmCall('update', { id: n.id, title: v.title, url: folder ? undefined : v.url });
    }

    function countItems(n) {
      let c = 0;
      (function walk(x) { for (const k of x.children || []) { c++; walk(k); } })(n);
      return c;
    }

    async function deleteEntry(e) {
      if (e.kind === 'folder') {
        const c = countItems(e.node);
        if (c > 0 && !(await UI.confirm(layer, FB.t('confirmDeleteFolder', UI.label(e.node), c), FB.t('btnDelete')))) return;
      }
      bmCall('remove', { id: e.node.id });
    }

    async function newFolder(slot) {
      const v = await UI.prompt(layer, {
        title: FB.t('dlgNewFolderTitle'), ok: FB.t('btnCreate'),
        fields: [{ name: 'title', label: FB.t('dlgName'), value: FB.t('newFolderDefault') }],
      });
      if (v) bmCall('create', { parentId: slot.folderId, beforeId: slot.beforeId, title: v.title });
    }

    function addPage(slot) {
      const p = cfg.pageInfo && cfg.pageInfo();
      if (p) bmCall('create', { parentId: slot.folderId, beforeId: slot.beforeId, title: p.title, url: p.url });
    }

    /** Where something lands relative to an entry: {folderId, beforeId, afterId}. */
    function slotOf(e, where) {
      if (e.kind === 'empty') return { folderId: e.folderId, beforeId: null, afterId: null };
      if (where === 'into') {
        const kids = e.node.children || [];
        return { folderId: e.node.id, beforeId: null, afterId: kids.length ? kids[kids.length - 1].id : null };
      }
      const f = S.folders.get(e.folderId);
      if (!f) return null;
      const kids = f.children || [];
      if (e.kind === 'sep') {
        const i = e.sep.afterId ? kids.findIndex((k) => k.id === e.sep.afterId) : -1;
        return { folderId: f.id, beforeId: kids[i + 1] ? kids[i + 1].id : null, afterId: e.sep.afterId };
      }
      const i = e.index;
      if (where === 'before') return { folderId: f.id, beforeId: e.node.id, afterId: i > 0 ? kids[i - 1].id : null };
      return { folderId: f.id, beforeId: kids[i + 1] ? kids[i + 1].id : null, afterId: e.node.id };
    }

    function isInside(targetId, node) {
      let found = false;
      (function walk(x) { for (const k of x.children || []) { if (k.id === targetId) found = true; walk(k); } })(node);
      return found;
    }

    // ---------- drag and drop ----------
    UI.createDnd({
      root, wrap, layer, rowEntry,
      canDrag: (e) => {
        const ok = e.kind === 'sep' || (canEdit() && !!e.node && ['link', 'folder', 'nsep'].includes(e.kind));
        if (ok) pin();
        return ok;
      },
      label: (e) => (e.kind === 'sep' || e.kind === 'nsep' ? '—' : UI.label(e.node)),
      canDropInto: (d, target) => target.kind === 'folder' && !(d.node && (d.node.id === target.node.id || isInside(target.node.id, d.node))),
      openFolder: (x) => { if (x === more || x.classList.contains('item')) openBarMenu(x, false); },
      drop: (d, hit) => {
        const slot = slotOf(hit.entry, hit.where);
        if (!slot) return;
        if (d.kind === 'sep') {
          pin();
          cfg.actions.sepMove(d.sep.id, slot.folderId, slot.afterId);
          return;
        }
        if (slot.beforeId === d.node.id || (slot.afterId === d.node.id && hit.where !== 'into')) return; // no change
        if (d.kind === 'folder' && (slot.folderId === d.node.id || isInside(slot.folderId, d.node))) return;
        bmCall('move', { id: d.node.id, parentId: slot.folderId, beforeId: slot.beforeId });
      },
    });

    // Ctrl+Z while FavBro has focus (not inside a dialog's text field).
    wrap.addEventListener('keydown', (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === 'z' && canEdit() && ev.target.tagName !== 'INPUT') {
        ev.preventDefault();
        doUndo();
      }
    });

    // ---------- context menu ----------
    wrap.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.target.closest('.dialog, .toast')) return;
      const t = ev.target.closest('.item, .row, .sep, .hsep, .placeholder');
      const e = t && t !== more ? rowEntry.get(t) : null;
      const edit = canEdit();
      const groups = [];

      // 1. the item itself
      if (edit && e && e.node && (e.kind === 'link' || e.kind === 'folder')) {
        const folder = e.kind === 'folder';
        groups.push([
          { label: FB.t(folder ? 'ctxRename' : 'ctxEdit'), run: () => { pin(); editEntry(e); } },
          { label: FB.t(folder ? 'ctxDeleteFolder' : 'ctxDelete'), run: () => { pin(); deleteEntry(e); } },
        ]);
      } else if (edit && e && e.kind === 'nsep') {
        groups.push([{ label: FB.t('ctxDelete'), run: () => { pin(); deleteEntry(e); } }]);
      }

      // 2. adding things next to it (or at the end of the bar)
      if (edit) {
        const slot = e ? slotOf(e, 'after') : (S.tree ? { folderId: S.tree.id, beforeId: null } : null);
        if (slot) {
          const add = [{ label: FB.t('ctxNewFolder'), run: () => { pin(); newFolder(slot); } }];
          if (cfg.pageInfo && cfg.pageInfo()) add.push({ label: FB.t('ctxAddPage'), run: () => addPage(slot) });
          groups.push(add);
        }
      }

      // 3. separators
      if (e && e.kind === 'sep') {
        groups.push([{ label: FB.t('ctxDeleteSeparator'), run: () => { pin(); cfg.actions.sepDelete(e.sep.id); } }]);
      } else if (e && e.node && e.folderId) {
        const folder = S.folders.get(e.folderId);
        const prev = folder && e.index > 0 ? folder.children[e.index - 1].id : null;
        groups.push([
          { label: FB.t('ctxInsertSepBefore'), run: () => { pin(); cfg.actions.sepAdd(e.folderId, prev); } },
          { label: FB.t('ctxInsertSepAfter'), run: () => { pin(); cfg.actions.sepAdd(e.folderId, e.node.id); } },
        ]);
      } else if (e && e.kind === 'empty' && e.folderId) {
        groups.push([{ label: FB.t('ctxInsertSep'), run: () => { pin(); cfg.actions.sepAdd(e.folderId, null); } }]);
      }

      // 4. undo, settings
      const last = [];
      if (edit && undoTop) last.push({ label: undoLabel(undoTop), run: () => doUndo() });
      last.push({ label: FB.t('ctxSettings'), run: () => cfg.actions.openOptions() });
      groups.push(last);

      const list = [];
      groups.forEach((gr, i) => { if (i) list.push({ sep: true }); list.push(...gr); });
      ctxm.open(ev.clientX, ev.clientY, list, root.activeElement && root.activeElement.classList.contains('menu') ? root.activeElement : null);
    });
    // ---------- outside interactions ----------
    const onDocDown = (ev) => {
      if (cfg.host && ev.composedPath().includes(cfg.host)) return;
      closeMenus();
    };
    // Menus deliberately stay open when the page loses focus (e.g. while the user edits bookmarks
    // in the browser's favorites manager, the open menu updates live). A click in the page, Esc or
    // a window resize closes them.
    const onResize = () => closeMenus();
    document.addEventListener('pointerdown', onDocDown, { capture: true, passive: true });
    window.addEventListener('resize', onResize, { passive: true });

    /** After an action from a menu, keep it open: a hover-opened menu no longer auto-closes. */
    function pin() {
      openedByHover = false;
      clearTimeout(hoverClose);
    }

    // ---------- public API ----------
    return {
      async update(p) {
        if ('settings' in p) S.settings = p.settings;
        if ('tree' in p) S.tree = p.tree;
        if ('separators' in p) S.seps = Array.isArray(p.separators) ? p.separators : [];
        if ('customIcon' in p) S.bitmap = await UI.decodeCustomIcon(p.customIcon);
        indexData();
        render(!('settings' in p) && !('customIcon' in p));
      },
      setVisible(v) {
        bar.classList.toggle('hidden', !v);
        bar.setAttribute('aria-hidden', String(!v));
        if (!v) closeMenus();
      },
      focusFirst() {
        const list = focusableBarEls();
        if (!list.length) return false;
        if (!root.activeElement) savedFocus = document.activeElement;
        kbMode = true;
        list[0].focus({ preventScroll: true });
        return true;
      },
      releaseFocus() {
        const a = root.activeElement;
        if (a && a.blur) a.blur();
        if (savedFocus && savedFocus.isConnected && savedFocus.focus) {
          try { savedFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        }
        savedFocus = null;
      },
      hasFocus: () => !!root.activeElement,
      hasOpenMenu: () => menus.isOpen() || ctxm.isOpen(),
      closeMenus,
      height: () => S.settings.barHeight,
      destroy() {
        destroyed = true;
        ro.disconnect();
        clearTimeout(hoverTimer); clearTimeout(hoverClose);
        document.removeEventListener('pointerdown', onDocDown, { capture: true });
        try { chrome.storage.onChanged.removeListener(onSession); } catch (e) { /* gone */ }
        window.removeEventListener('resize', onResize);
        style.remove();
        wrap.remove();
      },
    };
  };
})(globalThis);
