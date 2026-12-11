import { getState, setCountry, save, exportJSON, importJSON, resetAll } from './store.js';
import { loadWorld, createMap, searchCountries, countryByCode, flag, COUNTRIES, CONTINENTS } from './map.js';
import { initTrips, renderList, openFutureForm, showSegment, openPastDetail, openFutureDetail } from './trips.js';
import { $, $$, esc, openSheet, closeSheet, closeAllSheets, sheetHead, bindClose, toast, initSheet } from './ui.js';

let world = null;
let paintMode = 'ask';

// ---------- Onglets ----------
function showTab(name) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  $$('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'map') setTimeout(() => world?.map.invalidateSize(), 0);
  if (name === 'trips') renderList();
}
$$('.tabbar button').forEach((b) => b.addEventListener('click', () => { closeAllSheets(); showTab(b.dataset.tab); }));

// ---------- Statistiques ----------
function updateStats() {
  const statuses = Object.values(getState().countries);
  const visited = statuses.filter((s) => s === 'visited').length;
  const wish = statuses.filter((s) => s === 'wish').length;
  $('#stat-visited').textContent = visited;
  $('#stat-wish').textContent = wish;
  $('#stat-percent').textContent = `${Math.round((visited / COUNTRIES.length) * 1000) / 10}%`;
}

// ---------- Fiche pays ----------
const LABELS = { visited: '✅ Visité', wish: "⭐ J'aimerais y aller", none: 'Pas encore' };
function applyStatus(code, status) {
  const prev = getState().countries[code] || 'none';
  setCountry(code, status);
  world.refresh(code);
  updateStats();
  return prev;
}

function openCountry(code) {
  const c = countryByCode(code); if (!c) return;
  world.focus(code, false);
  openSheet((el) => {
    const status = getState().countries[code] || 'none';
    const trips = getState().trips.filter((t) => t.countries?.includes(code));
    el.innerHTML = `${sheetHead(`${flag(code)} ${esc(c.name)}`)}
      <div class="muted">${esc(CONTINENTS[c.cont] || '')}</div>
      <div class="status-choices">
        <button data-s="visited" class="${status === 'visited' ? 'sel-visited' : ''}"><span class="ico">✅</span>J'y suis allé(e)</button>
        <button data-s="wish" class="${status === 'wish' ? 'sel-wish' : ''}"><span class="ico">⭐</span>J'aimerais y aller</button>
        <button data-s="none" class="${status === 'none' ? 'sel-none' : ''}"><span class="ico">⚪</span>Pas encore / aucun</button>
      </div>
      ${trips.length ? `<h3>Mes voyages ici</h3>${trips.map((t) => `<button class="btn block" style="margin-bottom:6px;justify-content:flex-start" data-trip="${t.id}">${t.type === 'future' ? '✈️' : '📸'} ${esc(t.title || t.destination)}</button>`).join('')}` : ''}
      <button class="btn primary block" data-plan style="margin-top:6px">🧭 Planifier un voyage ici</button>`;
    bindClose(el);
    el.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => {
      applyStatus(code, b.dataset.s);
      toast(`${c.name} : ${LABELS[b.dataset.s]}`);
      closeSheet();
    });
    el.querySelectorAll('[data-trip]').forEach((b) => b.onclick = () => {
      const t = getState().trips.find((x) => x.id === b.dataset.trip);
      closeAllSheets(); showTab('trips'); showSegment(t.type);
      t.type === 'future' ? openFutureDetail(t.id) : openPastDetail(t.id);
    });
    el.querySelector('[data-plan]').onclick = () => {
      closeAllSheets(); showTab('trips'); showSegment('future');
      openFutureForm(null, { destination: c.name, countries: [code] });
    };
  }, { onClose: () => world.focus(null) });
}

function onTap(code) {
  if (paintMode === 'ask') return openCountry(code);
  const c = countryByCode(code); if (!c) return;
  const prev = applyStatus(code, paintMode);
  if (prev === paintMode) return;
  toast(`${flag(code)} ${c.name} : ${LABELS[paintMode]}`);
}

$$('[data-paint]').forEach((b) => b.addEventListener('click', () => {
  paintMode = b.dataset.paint;
  $$('[data-paint]').forEach((x) => x.classList.toggle('active', x === b));
  if (paintMode !== 'ask') toast(`Touchez les pays pour les marquer « ${LABELS[paintMode]} »`);
}));

// ---------- Recherche ----------
const searchInput = $('#country-search');
const results = $('#search-results');
searchInput.addEventListener('input', () => {
  const res = searchCountries(searchInput.value);
  results.hidden = !res.length;
  const st = getState().countries;
  results.innerHTML = res.map((c) => `<button data-c="${c.code}"><span>${flag(c.code)} ${esc(c.name)}</span><span class="small muted">${st[c.code] ? LABELS[st[c.code]] : ''}</span></button>`).join('');
  results.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => {
    searchInput.value = ''; results.hidden = true; searchInput.blur();
    world.focus(b.dataset.c, true);
    openCountry(b.dataset.c);
  });
});
searchInput.addEventListener('blur', () => setTimeout(() => { results.hidden = true; }, 200));

// ---------- Listes & stats par continent ----------
$('#stats-card').addEventListener('click', () => {
  openSheet((el) => {
    const st = getState().countries;
    const byCont = {};
    COUNTRIES.forEach((c) => {
      if (c.cont === 'AN') return;
      byCont[c.cont] ??= { total: 0, visited: 0 };
      byCont[c.cont].total++;
      if (st[c.code] === 'visited') byCont[c.cont].visited++;
    });
    const list = (status) => COUNTRIES.filter((c) => st[c.code] === status);
    const section = (title, status) => {
      const items = list(status);
      return `<div class="list-section"><h3>${title} (${items.length})</h3>${items.length
        ? items.map((c) => `<div class="country-row"><span>${flag(c.code)} ${esc(c.name)}</span><button class="btn small" data-open="${c.code}">Changer</button></div>`).join('')
        : '<p class="muted small">Aucun pour l\'instant — touchez un pays sur la carte.</p>'}</div>`;
    };
    el.innerHTML = `${sheetHead('Mes pays')}
      <div class="card"><h3>Par continent</h3>${Object.entries(byCont).sort((a, b) => b[1].visited - a[1].visited).map(([k, v]) => `
        <div class="cont-bar"><span class="lbl">${esc(CONTINENTS[k])}</span><div class="bar"><div style="width:${(v.visited / v.total) * 100}%"></div></div><span>${v.visited}/${v.total}</span></div>`).join('')}</div>
      <div class="card">${section('✅ Visités', 'visited')}</div>
      <div class="card">${section("⭐ J'aimerais y aller", 'wish')}</div>`;
    bindClose(el);
    el.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => { closeAllSheets(); world.focus(b.dataset.open, true); openCountry(b.dataset.open); });
  }, { full: true });
});

// ---------- Réglages ----------
function initSettings() {
  const s = getState().settings;
  $('#api-key').value = s.apiKey;
  $('#api-model').value = s.model;
  $('#save-key').onclick = () => {
    s.apiKey = $('#api-key').value.trim();
    s.model = $('#api-model').value;
    save();
    toast(s.apiKey ? '🔐 Clé enregistrée sur cet appareil' : 'Clé supprimée');
  };
  $('#export-data').onclick = () => {
    const blob = new Blob([exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `globetrotter-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(a.href);
  };
  $('#import-data').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { importJSON(await file.text()); world.refresh(); updateStats(); renderList(); toast('Données importées ✅'); }
    catch (err) { toast(err.message); }
    e.target.value = '';
  };
  $('#reset-data').onclick = () => {
    if (!confirm('Effacer tous les pays et tous les voyages ? Cette action est définitive.')) return;
    resetAll(); world.refresh(); updateStats(); renderList(); toast('Données effacées');
  };
}

// ---------- Installation (PWA) ----------
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); deferredPrompt = e; $('#install-btn').hidden = false;
});
$('#install-btn').onclick = async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('#install-btn').hidden = true;
};
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ---------- Démarrage ----------
(async function start() {
  initSheet();
  initSettings();
  try {
    await loadWorld();
  } catch {
    toast('Impossible de charger la carte. Vérifiez votre connexion.', 5000);
    return;
  }
  world = createMap($('#map'), { onTap });
  updateStats();
  initTrips($('#trips-list'));
  if (!Object.keys(getState().countries).length && !localStorage.getItem('gt-welcomed')) {
    localStorage.setItem('gt-welcomed', '1');
    openSheet((el) => {
      el.innerHTML = `${sheetHead('Bienvenue 🌍')}
        <img src="icons/logo.svg" alt="Globetrotter" style="display:block;width:78%;max-width:320px;margin:4px auto 14px">
        <p>Coloriez votre carte du monde :</p>
        <p>👆 <b>Touchez un pays</b> pour indiquer si vous l'avez visité ✅ ou si vous aimeriez y aller ⭐.</p>
        <p>⚡ Pour aller plus vite, choisissez <b>« ✅ Visité »</b> en bas de l'écran, puis touchez tous vos pays à la suite.</p>
        <p>🧳 Dans <b>Voyages</b>, obtenez un itinéraire gratuit pour vos prochains séjours et gardez une trace de vos voyages passés.</p>
        <button class="btn primary block" data-close>C'est parti !</button>`;
      bindClose(el);
    });
  }
})();
