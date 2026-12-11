// Petits utilitaires d'interface : feuille modale, toast, échappement HTML.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const sheet = () => document.getElementById('sheet');
const backdrop = () => document.getElementById('sheet-backdrop');
let onCloseCb = null;
const stack = [];

/** Ouvre une feuille (bottom sheet). render(el) remplit le contenu. */
export function openSheet(render, { full = false, onClose } = {}) {
  if (!sheet().hidden && sheet()._render) stack.push({ render: sheet()._render, full: sheet().classList.contains('full'), onClose: onCloseCb });
  show(render, full, onClose);
}
function show(render, full, onClose) {
  const s = sheet();
  s._render = render;
  onCloseCb = onClose || null;
  s.classList.toggle('full', full);
  s.hidden = false; backdrop().hidden = false;
  s.scrollTop = 0;
  render(document.getElementById('sheet-content'));
}
/** Ferme la feuille courante (et revient à la précédente s'il y en a une). */
export function closeSheet() {
  const cb = onCloseCb; onCloseCb = null;
  const prev = stack.pop();
  if (prev) show(prev.render, prev.full, prev.onClose);
  else { sheet().hidden = true; backdrop().hidden = true; sheet()._render = null; }
  cb?.();
}
export function closeAllSheets() {
  stack.length = 0; onCloseCb = null;
  sheet().hidden = true; backdrop().hidden = true; sheet()._render = null;
}
export function rerenderSheet() {
  const s = sheet();
  if (!s.hidden && s._render) s._render(document.getElementById('sheet-content'));
}
export function initSheet() {
  backdrop().addEventListener('click', closeSheet);
  // glisser vers le bas sur la poignée pour fermer
  let y0 = null;
  sheet().addEventListener('touchstart', (e) => { if (sheet().scrollTop <= 0) y0 = e.touches[0].clientY; }, { passive: true });
  sheet().addEventListener('touchmove', (e) => {
    if (y0 == null) return; const dy = e.touches[0].clientY - y0;
    if (dy > 0 && sheet().scrollTop <= 0) sheet().style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  sheet().addEventListener('touchend', (e) => {
    if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null;
    sheet().style.transform = '';
    if (dy > 120 && !sheet().classList.contains('full')) closeSheet();
  });
}

export const sheetHead = (title) => `<div class="sheet-head"><h2>${title}</h2><button class="close-x" data-close aria-label="Fermer">✕</button></div>`;
export function bindClose(el) { el.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheet)); }

let toastTimer;
export function toast(msg, ms = 2200) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

export const stars = (n) => '★'.repeat(n || 0) + '☆'.repeat(5 - (n || 0));
export const money = (n, cur = '€') => `${Math.round(n || 0).toLocaleString('fr-FR')} ${cur}`;
export function fmtDate(d) {
  if (!d) return '';
  try { return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return d; }
}
