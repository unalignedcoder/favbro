/* FavBro — options page. */
(async function () {
  'use strict';
  const FB = globalThis.FavBro;
  const L = FB.LOCAL;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const t = FB.t, tn = FB.tn;
  FB.i18n.apply(document);

  let settings = await FB.getSettings();
  const browser = await FB.detectBrowser();
  const binfo = FB.BROWSER_INFO[browser] || FB.BROWSER_INFO.chrome;
  $('#browser-name').textContent = binfo.name;
  const barName = t(binfo.bar);
  $('#newtab-how').textContent = t(binfo.newtab || 'newtabHowOther');

  // ---------------- live preview (same renderer as the real bar) ----------------
  const phost = $('#preview-host');
  const proot = phost.attachShadow({ mode: 'open' });
  const favBase = chrome.runtime.getURL('/_favicon/');
  const favSize = (devicePixelRatio || 1) > 1 ? 32 : 16;
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);
  const preview = FB.ui.createBar({
    root: proot, host: phost, preview: true,
    faviconUrl: (url) => favBase + '?pageUrl=' + encodeURIComponent(url) + '&size=' + favSize,
    actions: {
      // In the preview, "current tab" would replace this page: open in a background tab instead.
      open: (url, where) => (where === 'window' ? chrome.windows.create({ url }) : chrome.tabs.create({ url, active: false })),
      openAll: (folderId) => send({ type: FB.MSG.OPEN_ALL, folderId }),
      sepAdd: (folderId, afterId) => send({ type: FB.MSG.SEP_ADD, folderId, afterId }),
      sepDelete: (id) => send({ type: FB.MSG.SEP_DELETE, id }),
      sepMove: (id, folderId, afterId) => send({ type: FB.MSG.SEP_MOVE, id, folderId, afterId }),
      openOptions: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
      bm: (op, args) => chrome.runtime.sendMessage({ type: FB.MSG.BM, op, args }).catch((e) => ({ ok: false, error: e.message })),
      undo: () => chrome.runtime.sendMessage({ type: FB.MSG.UNDO }).catch((e) => ({ ok: false, error: e.message })),
    },
  });
  preview.setVisible(true);

  let resolved = await FB.resolveFolder(settings.folderId);

  /** full: also settings + custom icon (closes open preview menus); otherwise only bookmarks and
   *  separators, so a menu where a separator was just inserted stays open. */
  async function refreshPreview(full = true) {
    resolved = await FB.resolveFolder(settings.folderId);
    const [tree, local] = await Promise.all([
      FB.buildSubtree(resolved.id),
      chrome.storage.local.get([L.separators, L.customIcon]),
    ]);
    const p = { tree, separators: local[L.separators] || [] };
    if (full) Object.assign(p, { settings, customIcon: local[L.customIcon] || null });
    await preview.update(p);
  }

  // ---------------- controls ----------------
  const DENSITY_KEYS = ['spacing', 'barHeight', 'menuItemHeight', 'fontSize'];
  const timers = {};

  async function save(key, value) {
    const partial = { [key]: value };
    if (DENSITY_KEYS.includes(key)) partial.densityPreset = 'custom';
    if (key === 'densityPreset' && FB.DENSITY_PRESETS[value]) Object.assign(partial, FB.DENSITY_PRESETS[value]);
    try {
      settings = await FB.setSettings(partial);
    } catch (e) {
      // e.g. storage.sync write quota (about 120 writes per minute)
      notice(t('noticeSaveFailed', e.message), { kind: 'temp' });
      return;
    }
    syncControls();
    refreshPreview();
  }

  /** Sliders: update the preview at once from local state, write to storage.sync sparingly. */
  function saveDebounced(key, value) {
    const local = Object.assign({}, settings, { [key]: value });
    if (DENSITY_KEYS.includes(key)) local.densityPreset = 'custom';
    settings = FB.migrate(local);
    preview.update({ settings });
    clearTimeout(timers[key]);
    timers[key] = setTimeout(() => save(key, value), 400);
  }

  // Radios are bound by their name (= setting key), so groups can be nested under other choices.
  const settingRadios = () => $$('input[type=radio]').filter((r) => r.name in FB.DEFAULTS);
  for (const r of settingRadios()) r.addEventListener('change', () => { if (r.checked) save(r.name, r.value); });
  for (const inp of $$('input[data-key]')) {
    const key = inp.dataset.key;
    if (inp.type === 'range') {
      inp.addEventListener('input', () => {
        inp.parentElement.querySelector('output').textContent = inp.value;
        saveDebounced(key, Number(inp.value));
      });
    } else if (inp.type === 'checkbox') {
      inp.addEventListener('change', () => save(key, inp.checked));
    } else if (inp.type === 'color') {
      inp.addEventListener('input', () => saveDebounced(key, inp.value));
    }
  }

  function syncControls() {
    for (const r of settingRadios()) r.checked = r.value === settings[r.name];
    for (const inp of $$('input[data-key]')) {
      const v = settings[inp.dataset.key];
      if (inp.type === 'checkbox') inp.checked = !!v;
      else if (inp.type === 'range') {
        if (document.activeElement !== inp) inp.value = v;
        inp.parentElement.querySelector('output').textContent = inp.value;
      } else if (document.activeElement !== inp) inp.value = v;
    }
    // Options of the display modes that aren't selected stay visible but disabled.
    for (const box of $$('.sub[data-mode]')) {
      const off = box.dataset.mode !== settings.displayMode && !('alwaysEnabled' in box.dataset);
      box.classList.toggle('off', off);
      for (const c of box.querySelectorAll('input, button, select')) c.disabled = off;
    }
    $('#flat-color-row').hidden = settings.folderIcon !== 'flat';
    // FavBro's own click setting is greyed out while TabItBro's is being followed.
    const followed = !!(settings.followTabItBro && tabitbro.tabitbro);
    $('#click-own').classList.toggle('off', followed);
    for (const c of $$('#click-own input')) c.disabled = followed;
    showTabItBro();
    // The preview's caption follows the bar's own alignment.
    $('.preview-label').style.textAlign = settings.align === 'center' ? 'center' : '';
    for (const span of $$('.ico[data-icon]')) span.replaceChildren(FB.icons.make(span.dataset.icon, settings.flatColor));
  }

  // ---------------- TabItBro ----------------
  let tabitbro = { checked: false, tabitbro: null };
  function showTabItBro() {
    const el = $('#tabitbro-status');
    if (!el) return;
    const tb = tabitbro.tabitbro;
    if (tb) {
      const how = !tb.bookmarks ? t('tbSameTab') : tb.openInBackground ? t('tbNewTabBg') : t('tbNewTabFg');
      el.textContent = t('tbFound', how) + (settings.followTabItBro ? '' : ' ' + t('tbNotFollowing'));
    } else {
      el.textContent = tabitbro.checked ? t('tbNotFound') : t('tbNoWebTab');
    }
  }
  async function checkTabItBro() {
    const r = await chrome.runtime.sendMessage({ type: FB.MSG.TABITBRO }).catch(() => null);
    tabitbro = r && r.ok && r.data ? r.data : { checked: false, tabitbro: null };
    syncControls();
  }
  $('#tabitbro-check').addEventListener('click', checkTabItBro);
  window.addEventListener('focus', checkTabItBro);

  // ---------------- folder picker ----------------
  const picker = FB.createPicker($('#picker'), (id) => save('folderId', id));

  // ---------------- custom folder icon ----------------
  async function rasterize(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); // an SVG loaded as <img> can't run scripts
      img.src = url;
      await img.decode();
      const S = 64;
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const w = img.naturalWidth || S, h = img.naturalHeight || S;
      const k = Math.min(S / w, S / h);
      const dw = w * k, dh = h * k;
      c.getContext('2d').drawImage(img, (S - dw) / 2, (S - dh) / 2, dw, dh);
      return c.toDataURL('image/png').split(',')[1];
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function showCustomIcon() {
    const r = await chrome.storage.local.get(L.customIcon);
    const ci = r[L.customIcon];
    const span = $('#custom-ico');
    if (ci && ci.png) {
      const img = new Image(18, 18);
      img.src = 'data:image/png;base64,' + ci.png;
      img.alt = '';
      span.replaceChildren(img);
    } else span.replaceChildren();
    $('#remove-icon').hidden = !(ci && ci.png);
    $('#folder-icons input[value=custom]').disabled = !(ci && ci.png);
  }

  $('#upload-icon').addEventListener('click', () => $('#icon-file').click());
  $('#icon-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    if (file.size > 256 * 1024) return notice(t('noticeIconTooBig'), { kind: 'temp' });
    if (!/^image\/(png|svg\+xml)$/.test(file.type) && !/\.(png|svg)$/i.test(file.name)) {
      return notice(t('noticeIconType'), { kind: 'temp' });
    }
    try {
      const png = await rasterize(file);
      await chrome.storage.local.set({ [L.customIcon]: { png, w: 64, h: 64 } });
      await save('folderIcon', 'custom');
      showCustomIcon();
    } catch (e) {
      notice(t('noticeIconUnreadable'), { kind: 'temp' });
    }
  });
  $('#remove-icon').addEventListener('click', async () => {
    await chrome.storage.local.remove(L.customIcon);
    if (settings.folderIcon === 'custom') await save('folderIcon', 'yellow');
    showCustomIcon();
    refreshPreview();
  });

  // ---------------- browser pages (opt-in, needs the experiment flags) ----------------
  // No stored setting: the granted optional permission is the setting (per browser profile).
  const BP = FB.BROWSER_PAGE_ORIGINS;
  async function showBrowserPages() {
    let on = false;
    for (const o of BP) { try { on = on || (await chrome.permissions.contains({ origins: [o] })); } catch (e) { /* unknown without the flag */ } }
    $('#browser-pages').checked = on;
  }
  function bpMessage(text) {
    $('#bp-msg-text').textContent = text || '';
    $('#bp-msg').hidden = !text;
  }
  $('#bp-flags').addEventListener('click', (ev) => { ev.preventDefault(); chrome.tabs.create({ url: binfo.flags }); });

  /** permissions.request, reporting the browser's own reason when it refuses. */
  async function requestOrigins(origins) {
    try { return { ok: await chrome.permissions.request({ origins }) }; }
    catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  $('#browser-pages').addEventListener('change', async (ev) => {
    const box = ev.target;
    bpMessage('');
    if (box.checked) {
      // Both kinds of pages at once; if the browser rejects that (e.g. one of the two flags isn't
      // available in this version), try browser pages alone.
      let r = await requestOrigins(BP);
      if (!r.ok && r.error) {
        const r2 = await requestOrigins([BP[0]]);
        if (r2.ok) r = r2; else r = { ok: false, error: r2.error || r.error };
      }
      if (!r.ok) bpMessage(r.error ? t('bpNeedFlags') + ' ' + t('bpBrowserSaid', r.error) : t('bpDeclined'));
    } else {
      await chrome.permissions.remove({ origins: BP }).catch(() => {});
    }
    showBrowserPages();
  });
  showBrowserPages();

  // ---------------- hotkey ----------------
  async function showHotkey() {
    const cmds = await chrome.commands.getAll();
    const c = cmds.find((x) => x.name === 'toggle-bar');
    $('#hotkey').textContent = (c && c.shortcut) || t('optHotkeyNotSet');
  }
  $('#open-shortcuts').addEventListener('click', () => chrome.tabs.create({ url: binfo.shortcuts }));
  $('#shortcuts-note').textContent = binfo.note ? t(binfo.note) : '';
  window.addEventListener('focus', showHotkey);

  // ---------------- notices ----------------
  function notice(text, { kind = 'info', actions = [] } = {}) {
    const n = document.createElement('div');
    n.className = 'notice';
    n.dataset.kind = kind;
    const p = document.createElement('span');
    p.textContent = text;
    const btns = document.createElement('span');
    for (const a of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = a.label;
      b.addEventListener('click', async () => { await a.run(); n.remove(); });
      btns.appendChild(b);
    }
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = t('btnDismiss');
    x.addEventListener('click', () => n.remove());
    if (kind === 'temp' || kind === 'info') btns.appendChild(x);
    n.append(p, btns);
    $('#notices').appendChild(n);
    if (kind === 'temp') setTimeout(() => n.remove(), 8000);
    return n;
  }

  async function refreshNotices() {
    $$('#notices .notice[data-kind=state]').forEach((n) => n.remove());
    if (resolved.fallback) {
      notice(t('noticeFolderGone', barName), {
        kind: 'state',
        actions: [{ label: t('noticeUseBar', barName), run: () => save('folderId', null) }],
      });
    }
    const r = await chrome.storage.local.get([L.dropped, L.separators]);
    const dropped = r[L.dropped] || 0;
    if (dropped > 0) {
      notice(tn('noticeDropped', dropped), {
        kind: 'state',
        actions: [
          { label: t('optImport'), run: () => $('#import-file').click() },
          { label: t('btnDismiss'), run: () => chrome.storage.local.set({ [L.dropped]: 0 }) },
        ],
      });
    }
    const count = (r[L.separators] || []).length;
    $('#sep-count').textContent = count ? tn('sepCount', count) : t('sepCountNone');
  }

  // ---------------- export / import ----------------
  const dlgEx = $('#dlg-export');
  $('#btn-export').addEventListener('click', () => dlgEx.showModal());
  dlgEx.addEventListener('close', async () => {
    if (dlgEx.returnValue !== 'ok') return;
    const opts = { settings: $('#ex-settings').checked, separators: $('#ex-seps').checked };
    if (!opts.settings && !opts.separators) return;
    try {
      const r = await FB.backup.exportFile(opts);
      let msg = t('exportDone');
      if (opts.separators) msg += ' ' + tn('exportSeps', r.separators);
      if (r.skipped) msg += ' ' + t('exportSkipped', r.skipped);
      notice(msg, { kind: 'temp' });
    } catch (e) {
      notice(t('exportFailed', e.message), { kind: 'info' });
    }
  });

  const dlgIm = $('#dlg-import');
  let pending = null;
  $('#btn-import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      pending = await FB.backup.readFile(file);
    } catch (e) {
      notice(e.message, { kind: 'info' });
      return;
    }
    const hasS = !!pending.settings;
    const hasSep = Array.isArray(pending.separators);
    $('#im-settings').checked = hasS; $('#im-settings').disabled = !hasS;
    $('#im-seps').checked = hasSep; $('#im-seps').disabled = !hasSep;
    const when = pending.exportedAt ? new Date(pending.exportedAt).toLocaleString() : t('importUnknownDate');
    $('#im-file').textContent = t('importFileInfo', file.name, when) + (hasSep ? t('importFileSeps', pending.separators.length) : '');
    dlgIm.showModal();
  });
  dlgIm.addEventListener('close', async () => {
    if (dlgIm.returnValue !== 'ok' || !pending) return;
    const data = pending;
    pending = null;
    const opts = {
      settings: $('#im-settings').checked,
      separators: $('#im-seps').checked,
      mode: ($('#im-mode input:checked') || {}).value === 'replace' ? 'replace' : 'merge',
    };
    try {
      const r = await FB.backup.importData(data, opts);
      const parts = [];
      if (r.settings) {
        parts.push(r.folderFound === false ? t('importSettingsNoFolder') : t('importSettingsApplied'));
      }
      if (opts.separators) parts.push(t('importSeps', r.placed, r.notFound));
      notice(parts.join(' ') || t('importNothing'), { kind: 'info' });
      settings = await FB.getSettings();
      syncControls();
      await refreshAll(true);
    } catch (e) {
      notice(t('importFailed', e.message), { kind: 'info' });
    }
  });

  // ---------------- diagnostics ----------------
  $('#dump-tree').addEventListener('click', async () => {
    const tree = await chrome.bookmarks.getTree();
    const ta = $('#dump');
    ta.value = `Browser: ${binfo.name}\nUser agent: ${navigator.userAgent}\n\n` + JSON.stringify(tree, null, 1);
    ta.classList.add('shown');
  });

  async function tabReport(inject) {
    const out = $('#tab-report');
    out.textContent = inject ? t('diagStarting') : t('diagChecking');
    const r = await chrome.runtime.sendMessage({ type: FB.MSG.CHECK_TABS, inject }).catch((e) => ({ ok: false, error: e.message }));
    if (!r || !r.ok) { out.textContent = t('diagNoWorker', (r && r.error) || '?'); return; }
    const host = (u) => { try { const x = new URL(u); return x.protocol === 'file:' ? u : x.host; } catch (e) { return u; } };
    const web = r.data.filter((x) => x.web);
    const ok = web.filter((x) => x.running);
    const lines = [t('diagSummary', ok.length, web.length), ''];
    for (const x of web) {
      if (x.running) {
        lines.push(`✔ ${host(x.url)} — ${x.visible ? t('diagBarVisible') : t('diagBarHidden')} (${x.mode})` +
          (x.treeLoaded ? '' : ', ' + t('diagNoTree')) + (x.error ? ' — ' + t('diagLastError', x.error) : ''));
      } else {
        lines.push(`✘ ${host(x.url)} — ${t('diagNotRunning')}${x.why && x.why !== 'timeout' ? ' (' + x.why + ')' : ''}`);
        const p = x.probe;
        if (x.probeError) lines.push('    ' + t('diagCantInspect', x.probeError));
        else if (p) {
          if (!p.status) lines.push('    ' + t('diagNeverStarted', p.namespace ? t('yes') : t('no'), p.readyState));
          else {
            lines.push('    ' + t('diagStoppedAt', p.status.stage));
            if (p.status.error) lines.push('    ' + t('diagError', p.status.error.split('\n').slice(0, 4).join('\n           ')));
          }
        }
      }
    }
    const other = r.data.length - web.length;
    if (other) lines.push('', t('diagOtherTabs', other));
    out.textContent = lines.join('\n');
  }
  $('#check-tabs').addEventListener('click', () => tabReport(false));
  $('#inject-tabs').addEventListener('click', () => tabReport(true));

  // ---------------- live updates ----------------
  async function refreshAll(full = false) {
    await refreshPreview(full);
    await picker.render(resolved.id);
    await refreshNotices();
  }
  let bmTimer = null;
  const onBookmarks = () => { clearTimeout(bmTimer); bmTimer = setTimeout(refreshAll, 200); };
  for (const ev of ['onCreated', 'onChanged', 'onMoved', 'onRemoved', 'onChildrenReordered', 'onImportEnded']) {
    if (chrome.bookmarks[ev]) chrome.bookmarks[ev].addListener(onBookmarks);
  }
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (FB.isSettingsChange(changes, area)) {
      settings = await FB.getSettings();
      syncControls();
      if ('folderId' in changes) await refreshAll(); else refreshPreview();
    }
    if (area === 'local' && (L.separators in changes || L.dropped in changes || L.customIcon in changes)) {
      refreshPreview(L.customIcon in changes);
      refreshNotices();
      if (L.customIcon in changes) showCustomIcon();
    }
  });

  // ---------------- init ----------------
  syncControls();
  await showCustomIcon();
  await showHotkey();
  await refreshAll(true);
  checkTabItBro();
  send({ type: 'fb:validate' }); // count separators lost while FavBro was disabled
})();
