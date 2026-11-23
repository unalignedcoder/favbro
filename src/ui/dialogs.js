/* FavBro — small dialogs (edit / rename / new folder) and the Undo toast, inside the shadow root. */
(function (g) {
  'use strict';
  const FB = g.FavBro;
  const UI = (FB.ui = FB.ui || {});

  /**
   * opts: { title, fields: [{name, label, value}], ok, validate(values) -> error text | '' }
   * Resolves to {name: value, ...} or null when cancelled.
   */
  UI.prompt = function (layer, opts) {
    return new Promise((resolve) => {
      const box = UI.el('form', 'dialog');
      box.setAttribute('role', 'dialog');
      box.noValidate = true;
      const h = UI.el('p', 'dlg-title');
      h.textContent = opts.title;
      box.appendChild(h);
      const inputs = {};
      for (const f of opts.fields) {
        const lab = UI.el('label', 'field');
        const span = UI.el('span');
        span.textContent = f.label;
        const inp = UI.el('input');
        inp.type = 'text';
        inp.value = f.value || '';
        inp.spellcheck = false;
        inp.autocomplete = 'off';
        lab.append(span, inp);
        box.appendChild(lab);
        inputs[f.name] = inp;
      }
      const err = UI.el('p', 'dlg-error');
      box.appendChild(err);
      const btns = UI.el('div', 'btns');
      const cancel = UI.el('button'); cancel.type = 'button'; cancel.textContent = FB.t('btnCancel');
      const ok = UI.el('button', 'primary'); ok.type = 'submit'; ok.textContent = opts.ok || FB.t('btnOk');
      btns.append(cancel, ok);
      box.appendChild(btns);
      layer.appendChild(box);

      const values = () => Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
      const done = (v) => { box.remove(); resolve(v); };
      box.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const v = values();
        const problem = opts.validate ? opts.validate(v) : '';
        if (problem) { err.textContent = problem; return; }
        done(v);
      });
      cancel.addEventListener('click', () => done(null));
      box.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); done(null); } });
      const first = Object.values(inputs)[0];
      if (first) { first.focus({ preventScroll: true }); first.select(); }
    });
  };

  let toastEl = null;
  let toastTimer = null;
  /** A short message near the bar, optionally with one action button (e.g. Undo). */
  UI.toast = function (layer, text, action, ms) {
    if (toastEl) toastEl.remove();
    clearTimeout(toastTimer);
    const el = UI.el('div', 'toast');
    el.setAttribute('role', 'status');
    const span = UI.el('span');
    span.textContent = text;
    el.appendChild(span);
    if (action) {
      const b = UI.el('button');
      b.type = 'button';
      b.textContent = action.label;
      b.addEventListener('click', () => { el.remove(); action.run(); });
      el.appendChild(b);
    }
    layer.appendChild(el);
    toastEl = el;
    toastTimer = setTimeout(() => { el.remove(); if (toastEl === el) toastEl = null; }, ms || 8000);
  };
})(globalThis);
