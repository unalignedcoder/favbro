/* FavBro — options page. */
(async function () {
  'use strict';
  const FB = globalThis.FavBro;
  const L = FB.LOCAL;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];

  let settings = await FB.getSettings();
  const browser = await FB.detectBrowser();
  const binfo = FB.BROWSER_INFO[browser] || FB.BROWSER_INFO.chrome;
  $('#browser-name').textContent = binfo.name;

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
      openOptions: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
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
      notice('Could not save the setting: ' + e.message, { kind: 'temp' });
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
    for (const span of $$('.ico[data-icon]')) span.replaceChildren(FB.icons.make(span.dataset.icon, settings.flatColor));
  }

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
    if (file.size > 256 * 1024) return notice('The icon file is larger than 256 KB.', { kind: 'temp' });
    if (!/^image\/(png|svg\+xml)$/.test(file.type) && !/\.(png|svg)$/i.test(file.name)) {
      return notice('Please choose an SVG or PNG file.', { kind: 'temp' });
    }
    try {
      const png = await rasterize(file);
      await chrome.storage.local.set({ [L.customIcon]: { png, w: 64, h: 64 } });
      await save('folderIcon', 'custom');
      showCustomIcon();
    } catch (e) {
      notice('That image could not be read.', { kind: 'temp' });
    }
  });
  $('#remove-icon').addEventListener('click', async () => {
    await chrome.storage.local.remove(L.customIcon);
    if (settings.folderIcon === 'custom') await save('folderIcon', 'yellow');
    showCustomIcon();
    refreshPreview();
  });

  // ---------------- hotkey ----------------
  async function showHotkey() {
    const cmds = await chrome.commands.getAll();
    const c = cmds.find((x) => x.name === 'toggle-bar');
    $('#hotkey').textContent = (c && c.shortcut) || 'not set';
  }
  $('#open-shortcuts').addEventListener('click', () => chrome.tabs.create({ url: binfo.shortcuts }));
  $('#shortcuts-note').textContent = binfo.note || '';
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
    x.textContent = 'Dismiss';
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
      notice(`The folder you chose no longer exists, so FavBro is showing the ${binfo.bar} instead. Pick another folder below.`, {
        kind: 'state',
        actions: [{ label: `Use the ${binfo.bar}`, run: () => save('folderId', null) }],
      });
    }
    const r = await chrome.storage.local.get([L.dropped, L.separators]);
    const dropped = r[L.dropped] || 0;
    if (dropped > 0) {
      notice(`${dropped} separator${dropped === 1 ? '' : 's'} could not be restored — import a backup to rebuild them.`, {
        kind: 'state',
        actions: [
          { label: 'Import…', run: () => $('#import-file').click() },
          { label: 'Dismiss', run: () => chrome.storage.local.set({ [L.dropped]: 0 }) },
        ],
      });
    }
    const count = (r[L.separators] || []).length;
    $('#sep-count').textContent = count ? `${count} separator${count === 1 ? '' : 's'} stored.` : 'No separators yet.';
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
      let msg = 'Backup exported.';
      if (opts.separators) msg += ` ${r.separators} separator${r.separators === 1 ? '' : 's'} written.`;
      if (r.skipped) msg += ` ${r.skipped} could not be resolved and were left out.`;
      notice(msg, { kind: 'temp' });
    } catch (e) {
      notice('Export failed: ' + e.message, { kind: 'info' });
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
    const when = pending.exportedAt ? new Date(pending.exportedAt).toLocaleString() : 'unknown date';
    $('#im-file').textContent = `${file.name} — exported ${when}` + (hasSep ? `, ${pending.separators.length} separators` : '');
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
        parts.push('Settings applied' + (r.folderFound === false ? ' (the source folder was not found here; keeping the current one).' : '.'));
      }
      if (opts.separators) parts.push(`${r.placed} separator${r.placed === 1 ? '' : 's'} placed, ${r.notFound} not found.`);
      notice(parts.join(' ') || 'Nothing imported.', { kind: 'info' });
      settings = await FB.getSettings();
      syncControls();
      await refreshAll(true);
    } catch (e) {
      notice('Import failed: ' + e.message, { kind: 'info' });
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
    out.textContent = inject ? 'Starting…' : 'Checking…';
    const r = await chrome.runtime.sendMessage({ type: FB.MSG.CHECK_TABS, inject }).catch((e) => ({ ok: false, error: e.message }));
    if (!r || !r.ok) { out.textContent = 'The background worker did not answer: ' + ((r && r.error) || 'unknown error'); return; }
    const host = (u) => { try { const x = new URL(u); return x.protocol === 'file:' ? u : x.host; } catch (e) { return u; } };
    const web = r.data.filter((t) => t.web);
    const ok = web.filter((t) => t.running);
    const lines = [`FavBro is running in ${ok.length} of ${web.length} web tab(s).`, ''];
    for (const t of web) {
      if (t.running) {
        lines.push(`✔ ${host(t.url)} — ${t.visible ? 'bar visible' : 'bar hidden'} (${t.mode})` +
          (t.treeLoaded ? '' : ', bookmarks not loaded') + (t.error ? ` — last error: ${t.error}` : ''));
      } else {
        lines.push(`✘ ${host(t.url)} — not running${t.why && t.why !== 'timeout' ? ' (' + t.why + ')' : ''}`);
        const p = t.probe;
        if (t.probeError) lines.push(`    can't inspect this tab: ${t.probeError}`);
        else if (p) {
          if (!p.status) lines.push(`    FavBro's content script never started here (shared scripts loaded: ${p.namespace ? 'yes' : 'no'}, page: ${p.readyState})`);
          else {
            lines.push(`    stopped at stage "${p.status.stage}"`);
            if (p.status.error) lines.push('    error: ' + p.status.error.split('\n').slice(0, 4).join('\n           '));
          }
        }
      }
    }
    const other = r.data.length - web.length;
    if (other) lines.push('', `${other} other tab(s) are browser or store pages, where extensions can't run.`);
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
  send({ type: 'fb:validate' }); // count separators lost while FavBro was disabled
})();
