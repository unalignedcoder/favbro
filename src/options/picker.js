/* FavBro — folder picker (bookmarks tree, folders only). */
(function (g) {
  'use strict';
  const FB = g.FavBro;

  FB.createPicker = function (container, onSelect) {
    let selectedId = null;

    function chevron() {
      const s = FB.icons.make('chevron');
      return s;
    }

    function hasSubfolders(n) { return (n.children || []).some((c) => c.url === undefined); }

    function buildItem(n, openSet, depth) {
      const li = document.createElement('li');
      li.setAttribute('role', 'treeitem');
      const row = document.createElement('div');
      row.className = 'node' + (n.id === selectedId ? ' selected' : '');
      row.tabIndex = 0;
      row.dataset.id = n.id;
      const tw = document.createElement('span');
      tw.className = 'tw';
      if (hasSubfolders(n)) tw.appendChild(chevron());
      const ic = document.createElement('span');
      ic.className = 'ico';
      ic.appendChild(FB.icons.make('folder-yellow'));
      const lb = document.createElement('span');
      lb.textContent = n.title || FB.t('untitledFolder');
      const count = document.createElement('span');
      count.className = 'count';
      const links = (n.children || []).filter((c) => c.url !== undefined).length;
      count.textContent = links ? `${links}` : '';
      row.append(tw, ic, lb, count);
      li.appendChild(row);
      if (hasSubfolders(n)) {
        if (openSet.has(n.id) || depth === 0) li.classList.add('open');
        li.setAttribute('aria-expanded', String(li.classList.contains('open')));
        const ul = document.createElement('ul');
        ul.setAttribute('role', 'group');
        for (const c of n.children) if (c.url === undefined) ul.appendChild(buildItem(c, openSet, depth + 1));
        li.appendChild(ul);
      }
      tw.addEventListener('click', (ev) => { ev.stopPropagation(); toggle(li); });
      row.addEventListener('click', () => select(n.id));
      row.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(n.id); }
        else if (ev.key === 'ArrowRight') { ev.preventDefault(); if (hasSubfolders(n)) toggle(li, true); }
        else if (ev.key === 'ArrowLeft') { ev.preventDefault(); toggle(li, false); }
        else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          ev.preventDefault();
          const rows = [...container.querySelectorAll('.node')].filter((r) => r.offsetParent !== null);
          const i = rows.indexOf(row);
          const next = rows[i + (ev.key === 'ArrowDown' ? 1 : -1)];
          if (next) next.focus();
        }
      });
      return li;
    }

    function toggle(li, force) {
      const open = force === undefined ? !li.classList.contains('open') : force;
      li.classList.toggle('open', open);
      li.setAttribute('aria-expanded', String(open));
    }

    function select(id) {
      selectedId = id;
      container.querySelectorAll('.node').forEach((r) => r.classList.toggle('selected', r.dataset.id === id));
      onSelect(id);
    }

    async function render(selId) {
      selectedId = selId;
      const [root] = await chrome.bookmarks.getTree();
      // Open the path to the selected folder.
      const openSet = new Set();
      (function find(n, trail) {
        if (n.id === selId) { trail.forEach((id) => openSet.add(id)); return true; }
        return (n.children || []).some((c) => c.url === undefined && find(c, trail.concat(n.id)));
      })(root, []);
      const ul = document.createElement('ul');
      for (const c of root.children || []) ul.appendChild(buildItem(c, openSet, 0));
      container.replaceChildren(ul);
    }

    return { render };
  };
})(globalThis);
