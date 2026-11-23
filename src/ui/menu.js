/* FavBro — dropdown menus with nested submenus, edge flipping and keyboard navigation. */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const UI = (FB.ui = FB.ui || {});

  const SELECTABLE = new Set(['link', 'folder', 'action', 'empty-action']);

  UI.el = function (tag, cls) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    return e;
  };

  UI.viewport = function () {
    const de = document.documentElement;
    return { w: (de && de.clientWidth) || innerWidth, h: innerHeight };
  };

  /**
   * Positions a fixed element next to an anchor rect.
   *  mode 'below': dropdown under a bar item (shifts left at the right edge; limits height or
   *                opens upward if there is no room below).
   *  mode 'side':  submenu beside a row; flips to the left when there is no room on the right
   *                (or keeps going left if the parent already flipped), and moves up near the bottom.
   *  mode 'point': context menu at the pointer.
   * Returns true if the element ended up on the left side (for 'side').
   */
  UI.place = function (el, a, mode, preferLeft) {
    const vp = UI.viewport();
    const M = 2;
    el.style.maxHeight = (vp.h - 2 * M) + 'px';
    el.style.left = '0px';
    el.style.top = '0px';
    const r = el.getBoundingClientRect();
    const w = r.width;
    let h = r.height;
    let left, top, onLeft = false;

    if (mode === 'below' || mode === 'above') {
      left = a.left;
      if (left + w > vp.w - M) left = Math.max(M, Math.min(a.right, vp.w - M) - w);
      const below = vp.h - M - a.bottom;
      const above = a.top - M;
      // Open on the preferred side; use the other only if it has clearly more room.
      const up = mode === 'above' ? !(h > above && below > above && below >= 160) : (h > below && above > below && below < 160);
      if (up) {
        if (h > above) { el.style.maxHeight = above + 'px'; h = above; }
        top = a.top - h;
      } else {
        if (h > below) { el.style.maxHeight = below + 'px'; h = below; }
        top = a.bottom;
      }
    } else if (mode === 'side' || mode === 'side-up') {
      const rightX = a.right - 3;
      const leftX = a.left - w + 3;
      if (preferLeft) { onLeft = leftX >= M || rightX + w > vp.w - M; left = onLeft ? leftX : rightX; }
      else { onLeft = rightX + w > vp.w - M && leftX >= M; left = onLeft ? leftX : rightX; }
      left = Math.max(M, Math.min(left, vp.w - M - w));
      if (mode === 'side-up') {
        // Bar at the bottom: align the submenu's bottom with the row, growing upward.
        top = a.bottom + 5 - h;
        if (top < M) top = Math.min(a.top - 5, vp.h - M - h);
        top = Math.max(M, top);
      } else {
        top = a.top - 5;
        if (top + h > vp.h - M) top = Math.max(M, Math.min(a.bottom + 5 - h, vp.h - M - h));
      }
    } else { // point
      left = a.left; top = a.top;
      if (left + w > vp.w - M) left = Math.max(M, left - w);
      if (top + h > vp.h - M) top = Math.max(M, top - h);
    }
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
    return onLeft;
  };

  /**
   * ctx: {
   *   root, layer, rowEntry (WeakMap el->entry), buildRow(entry) -> el,
   *   entriesOf(folderNode) -> entries, activate(entry, event) -> 'close'|'keep'|undefined,
   *   hoverDelay() -> ms, onChange(), onTopLeftRight(dir), onEscapeTop()
   * }
   */
  UI.createMenus = function (ctx) {
    const stack = [];
    let subTimer = null;

    const isSel = (e) => e && SELECTABLE.has(e.kind) && !e.disabled;

    function open(level, entries, anchorRect, mode, opener, focus, source) {
      closeFrom(level, true); // silent: replacing a menu is not "all menus closed"
      const el = UI.el('div', 'menu');
      el.tabIndex = -1;
      el.setAttribute('role', 'menu');
      const list = entries.length ? entries : [{ kind: 'empty' }];
      const rows = list.map((e) => ctx.buildRow(e));
      rows.forEach((r) => el.appendChild(r));
      ctx.layer.appendChild(el);
      const parentLeft = level > 0 && stack[level - 1] ? stack[level - 1].onLeft : false;
      const onLeft = UI.place(el, anchorRect, mode, parentLeft);
      const m = { el, rows, entries: list, active: -1, onLeft, opener, level, source };
      stack[level] = m;
      wire(m);
      if (focus) el.focus({ preventScroll: true });
      ctx.onChange();
      return m;
    }

    function wire(m) {
      m.el.addEventListener('mouseover', (ev) => {
        const row = ev.target.closest('.row');
        if (!row || row.parentNode !== m.el) return;
        const i = m.rows.indexOf(row);
        const e = m.entries[i];
        // Keep keyboard focus in the menu under the pointer.
        if (ctx.root.activeElement && ctx.root.activeElement !== m.el &&
            ctx.root.activeElement.classList && ctx.root.activeElement.classList.contains('menu')) {
          m.el.focus({ preventScroll: true });
        }
        if (!isSel(e)) return;
        setActive(m, i, false);
        clearTimeout(subTimer);
        const delay = ctx.hoverDelay();
        if (e.kind === 'folder') {
          if (stack[m.level + 1] && stack[m.level + 1].opener === row) return;
          subTimer = setTimeout(() => { if (m.active === i && stack[m.level] === m) openSub(m, i, false); }, delay);
        } else if (stack[m.level + 1]) {
          subTimer = setTimeout(() => { if (m.active === i && stack[m.level] === m) closeFrom(m.level + 1); }, delay + 100);
        }
      });
      m.el.addEventListener('click', (ev) => {
        const row = ev.target.closest('.row');
        if (!row || row.parentNode !== m.el) return;
        const i = m.rows.indexOf(row);
        const e = m.entries[i];
        if (!isSel(e)) return;
        if (e.kind === 'folder' && !(ev.ctrlKey || ev.shiftKey || ev.metaKey)) { clearTimeout(subTimer); openSub(m, i, false); return; }
        finish(ctx.activate(e, ev));
      });
      m.el.addEventListener('auxclick', (ev) => {
        if (ev.button !== 1) return;
        const row = ev.target.closest('.row');
        if (!row || row.parentNode !== m.el) return;
        const e = m.entries[m.rows.indexOf(row)];
        if (isSel(e)) finish(ctx.activate(e, ev));
      });
      m.el.addEventListener('keydown', (ev) => onKey(m, ev));
    }

    function finish(result) {
      if (result === 'close') closeAll();
    }

    function setActive(m, i, scroll) {
      if (m.active >= 0 && m.rows[m.active]) m.rows[m.active].classList.remove('active');
      m.active = i;
      if (i >= 0 && m.rows[i]) {
        m.rows[i].classList.add('active');
        if (scroll) m.rows[i].scrollIntoView({ block: 'nearest' });
      }
    }

    function move(m, dir, from) {
      const n = m.rows.length;
      let i = from === undefined ? m.active : from;
      for (let k = 0; k < n; k++) {
        i = (i + dir + n) % n;
        if (isSel(m.entries[i])) { setActive(m, i, true); return; }
      }
    }

    function openSub(m, i, focusFirst) {
      const e = m.entries[i];
      if (!e || e.kind !== 'folder') return;
      const row = m.rows[i];
      const mode = ctx.upward && ctx.upward() ? 'side-up' : 'side';
      const sub = open(m.level + 1, ctx.entriesOf(e.node), row.getBoundingClientRect(), mode, row, focusFirst, e.node.id);
      m.rows.forEach((r) => r.classList.remove('open'));
      row.classList.add('open');
      if (focusFirst) move(sub, 1, -1);
    }

    function onKey(m, ev) {
      const e = m.entries[m.active];
      let handled = true;
      switch (ev.key) {
        case 'ArrowDown': move(m, 1); break;
        case 'ArrowUp': move(m, -1); break;
        case 'Home': move(m, 1, -1); break;
        case 'End': move(m, -1, m.rows.length); break;
        case 'ArrowRight':
          if (e && e.kind === 'folder') openSub(m, m.active, true);
          else if (m.level === 0) ctx.onTopLeftRight(1);
          break;
        case 'ArrowLeft':
          if (m.level > 0) { closeFrom(m.level); stack[m.level - 1].el.focus({ preventScroll: true }); }
          else ctx.onTopLeftRight(-1);
          break;
        case 'Enter': case ' ':
          if (!isSel(e)) break;
          if (e.kind === 'folder' && !(ev.ctrlKey || ev.shiftKey)) openSub(m, m.active, true);
          else finish(ctx.activate(e, ev));
          break;
        case 'Escape':
          if (m.level > 0) { closeFrom(m.level); stack[m.level - 1].el.focus({ preventScroll: true }); }
          else { closeAll(); ctx.onEscapeTop(); }
          break;
        case 'Tab': closeAll(); ctx.onEscapeTop(); break;
        default: handled = false;
      }
      if (handled) ev.preventDefault();
    }

    function closeFrom(level, silent) {
      clearTimeout(subTimer);
      if (stack.length <= level) return;
      for (let i = stack.length - 1; i >= level; i--) {
        const m = stack[i];
        if (m) m.el.remove();
      }
      stack.length = level;
      if (level > 0 && stack[level - 1]) stack[level - 1].rows.forEach((r) => r.classList.remove('open'));
      if (!silent) ctx.onChange();
    }

    function closeAll() { closeFrom(0); }

    const entryKey = (e) => (!e ? null : e.kind === 'sep' ? 'sep:' + e.sep.id : e.node ? 'n:' + e.node.id : null);

    /**
     * Rebuilds the rows of every open menu in place (after a separator or bookmark change),
     * keeping the menus open where they are. getEntries(source) -> entries | null (gone);
     * barOpener(source) -> the bar element that opens the top menu | null.
     */
    function refresh(getEntries, barOpener) {
      for (let level = 0; level < stack.length; level++) {
        const m = stack[level];
        const list = getEntries(m.source);
        let opener = null;
        if (level === 0) opener = barOpener(m.source);
        else {
          const p = stack[level - 1];
          const i = p.entries.findIndex((e) => e.kind === 'folder' && e.node.id === m.source);
          if (i >= 0) { opener = p.rows[i]; opener.classList.add('open'); }
        }
        if (!list || !opener) { closeFrom(level); return; }
        const activeKey = entryKey(m.entries[m.active]);
        m.entries = list.length ? list : [{ kind: 'empty' }];
        m.rows = m.entries.map((e) => ctx.buildRow(e));
        m.el.replaceChildren(...m.rows);
        m.opener = opener;
        m.active = -1;
        const ai = activeKey ? m.entries.findIndex((e) => entryKey(e) === activeKey) : -1;
        if (ai >= 0) setActive(m, ai, false);
      }
      ctx.onChange();
    }

    return {
      open: (entries, rect, opener, focusFirst, source) => {
        const m = open(0, entries, rect, ctx.upward && ctx.upward() ? 'above' : 'below', opener, true, source);
        if (focusFirst) move(m, 1, -1);
        return m;
      },
      refresh,
      closeAll,
      isOpen: () => stack.length > 0,
      opener: () => (stack[0] ? stack[0].opener : null),
      contains: (node) => stack.some((m) => m.el.contains(node)),
    };
  };

  /** Small modal-less confirmation box inside the shadow root. Resolves true/false. */
  UI.confirm = function (layer, text, okLabel) {
    return new Promise((resolve) => {
      const box = UI.el('div', 'dialog');
      box.setAttribute('role', 'alertdialog');
      const p = UI.el('p'); p.textContent = text;
      const btns = UI.el('div', 'btns');
      const cancel = UI.el('button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
      const ok = UI.el('button', 'primary'); ok.type = 'button'; ok.textContent = okLabel || 'OK';
      btns.append(cancel, ok);
      box.append(p, btns);
      layer.appendChild(box);
      const done = (v) => { box.remove(); resolve(v); };
      ok.addEventListener('click', () => done(true));
      cancel.addEventListener('click', () => done(false));
      box.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); done(false); }
      });
      ok.focus({ preventScroll: true });
    });
  };
})(globalThis);
