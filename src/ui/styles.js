/* FavBro — CSS for the bar and menus, injected into the closed shadow root. */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const UI = (FB.ui = FB.ui || {});

  UI.CSS = `
:host { all: initial; }
.wrap {
  --fb-h: 30px; --fb-gap: 4px; --fb-row-h: 26px; --fb-font: 13px; --fb-maxw: 160px; --fb-a: 1;
  --bar-rgb: 247 247 249; --fg: #1f1f1f; --hover: rgba(0,0,0,.07); --pressed: rgba(0,0,0,.13);
  --border: rgba(0,0,0,.13); --menu-bg: #ffffff; --sep: rgba(0,0,0,.25); --focus: #2563eb;
  font-family: system-ui, "Segoe UI", -apple-system, Roboto, sans-serif;
  font-size: var(--fb-font); line-height: 1.2; color: var(--fg);
  -webkit-font-smoothing: antialiased; text-align: left; direction: ltr;
}
.wrap.theme-dark {
  --bar-rgb: 41 41 44; --fg: #ececec; --hover: rgba(255,255,255,.10); --pressed: rgba(255,255,255,.17);
  --border: rgba(255,255,255,.14); --menu-bg: #2c2c2f; --sep: rgba(255,255,255,.28); --focus: #6ea2ff;
}
@media (prefers-color-scheme: dark) {
  .wrap.theme-system {
    --bar-rgb: 41 41 44; --fg: #ececec; --hover: rgba(255,255,255,.10); --pressed: rgba(255,255,255,.17);
    --border: rgba(255,255,255,.14); --menu-bg: #2c2c2f; --sep: rgba(255,255,255,.28); --focus: #6ea2ff;
  }
}
*, *::before, *::after { box-sizing: border-box; }

.bar {
  position: fixed; top: 0; left: 0; right: 0; height: var(--fb-h);
  display: flex; align-items: center; padding: 0 4px; gap: var(--fb-gap);
  background: rgb(var(--bar-rgb) / var(--fb-a)); color: var(--fg);
  border-bottom: 1px solid var(--border);
  user-select: none; -webkit-user-select: none; cursor: default; pointer-events: auto;
  transition: transform .12s ease, opacity .12s ease, visibility 0s linear 0s;
}
.wrap.shadow .bar { box-shadow: 0 1px 5px rgba(0,0,0,.18); }
.bar.hidden {
  transform: translateY(-100%); opacity: 0; pointer-events: none; visibility: hidden;
  transition: transform .12s ease, opacity .12s ease, visibility 0s linear .12s;
}
.wrap.preview .bar { position: relative; }
/* Centered: two flexible spacers that shrink to nothing when the items overflow, so overflow
   still goes to the right (into the "»" menu) and is measured the same way. */
.wrap.align-center .items::before, .wrap.align-center .items::after { content: ""; flex: 1 1 0; min-width: 0; }

.items {
  position: relative; flex: 1 1 auto; min-width: 0; height: 100%;
  display: flex; align-items: center; gap: var(--fb-gap); overflow: hidden;
}
.item {
  flex: none; display: flex; align-items: center; gap: 6px;
  height: calc(var(--fb-h) - 6px); padding: 0 6px; border-radius: 4px;
  outline: none; color: inherit; white-space: nowrap;
}
.item:hover, .item.kb:focus { background: var(--hover); }
.item.kb:focus { box-shadow: inset 0 0 0 2px var(--focus); }
.item.open { background: var(--pressed); }
.item.hide { display: none; }
.item .lb { overflow: hidden; text-overflow: ellipsis; max-width: var(--fb-maxw); }
.item.more { padding: 0 4px; }
.placeholder { opacity: .6; font-style: italic; padding: 0 6px; white-space: nowrap; }

.ic { flex: none; width: 16px; height: 16px; display: inline-flex; color: inherit; }
.ic > img, .ic > svg, .ic > canvas { width: 16px; height: 16px; display: block; }
.wrap.show-icon .item .lb { display: none; }
.wrap.show-label .item .ic { display: none; }
.wrap.show-label .item.more .ic, .wrap.show-label .item.more svg { display: inline-flex; }
.disabled { opacity: .5; }

.sep {
  flex: none; width: 1px; align-self: center; height: calc(var(--fb-h) - 12px);
  background: var(--sep); margin: 0 2px;
}
.sep.hide { display: none; }

.layer { position: fixed; top: 0; left: 0; width: 0; height: 0; pointer-events: none; }
.menu {
  position: fixed; pointer-events: auto; min-width: 180px; max-width: min(460px, 92vw);
  background: var(--menu-bg); color: var(--fg);
  border: 1px solid var(--border); border-radius: 6px;
  box-shadow: 0 6px 20px rgba(0,0,0,.24); padding: 4px 0;
  overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; outline: none;
  user-select: none; -webkit-user-select: none;
}
.row {
  display: flex; align-items: center; gap: 8px; height: var(--fb-row-h);
  padding: 0 calc(6px + var(--fb-gap)) 0 calc(8px + var(--fb-gap)); white-space: nowrap; color: inherit;
}
.row.active { background: var(--hover); }
.row.open { background: var(--pressed); }
.row .lb { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.row .chev { flex: none; width: 12px; height: 12px; opacity: .65; display: inline-flex; }
.row .chev svg { width: 12px; height: 12px; }
.row.empty { opacity: .6; font-style: italic; }
.row.plain { padding-left: calc(12px + var(--fb-gap)); }
.hsep { height: 1px; background: var(--sep); margin: 4px 8px; }

.dialog {
  position: fixed; pointer-events: auto; left: 50%; top: calc(var(--fb-h) + 12px); transform: translateX(-50%);
  background: var(--menu-bg); color: var(--fg); border: 1px solid var(--border); border-radius: 8px;
  box-shadow: 0 8px 28px rgba(0,0,0,.3); padding: 14px 16px; min-width: 260px; max-width: 90vw;
}
.dialog p { margin: 0 0 12px; }
.dialog .btns { display: flex; justify-content: flex-end; gap: 8px; }
.dialog button {
  font: inherit; color: inherit; background: var(--hover); border: 1px solid var(--border);
  border-radius: 5px; padding: 4px 14px; cursor: pointer;
}
.dialog button.primary { background: var(--focus); color: #fff; border-color: transparent; }
.dialog button:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
.dialog { min-width: 340px; }
.dlg-title { font-weight: 600; }
.dialog .field { display: grid; grid-template-columns: 80px 1fr; align-items: center; gap: 8px; margin: 0 0 8px; }
.dialog input {
  font: inherit; color: inherit; background: var(--bar-bg-solid, transparent); border: 1px solid var(--border);
  border-radius: 5px; padding: 4px 8px; min-width: 0; outline: none; user-select: text; -webkit-user-select: text;
}
.dialog input:focus { border-color: var(--focus); }
.dlg-error { color: #d33; min-height: 1em; margin: 0 0 6px; font-size: .92em; }
.dlg-error:empty { display: none; }

.toast {
  position: fixed; pointer-events: auto; right: 14px; top: calc(var(--fb-h) + 10px);
  display: flex; align-items: center; gap: 12px; padding: 8px 10px 8px 14px;
  background: var(--menu-bg); color: var(--fg); border: 1px solid var(--border); border-radius: 8px;
  box-shadow: 0 6px 20px rgba(0,0,0,.24); max-width: min(520px, 90vw);
}
.toast span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.toast button {
  font: inherit; color: var(--focus); background: transparent; border: 0; padding: 2px 6px; cursor: pointer; font-weight: 600;
}

/* drag and drop */
.ghost {
  position: fixed; pointer-events: none; padding: 3px 8px; border-radius: 4px; opacity: .9;
  background: var(--menu-bg); color: var(--fg); border: 1px solid var(--border);
  box-shadow: 0 4px 12px rgba(0,0,0,.25); white-space: nowrap; max-width: 260px; overflow: hidden; text-overflow: ellipsis;
}
.drop-line { position: fixed; pointer-events: none; background: var(--focus); border-radius: 1px; }
.drop-into { box-shadow: inset 0 0 0 2px var(--focus); }
.dragging { opacity: .45; }
`;
})(globalThis);
