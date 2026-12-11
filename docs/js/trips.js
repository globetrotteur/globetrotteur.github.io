// Onglet « Mes voyages » : voyages futurs (itinéraire IA modifiable) et voyages passés (parcours, durée, note).
import { getState, upsertTrip, deleteTrip, getTrip, uid, markVisited } from './store.js';
import { generatePlan, refinePlan, regenerateDay, hasAI } from './ai.js';
import { searchCountries, countryName, flag, createMap } from './map.js';
import { esc, openSheet, closeSheet, closeAllSheets, rerenderSheet, sheetHead, bindClose, toast, stars, money, fmtDate } from './ui.js';

const INTERESTS = ['Culture', 'Nature', 'Gastronomie', 'Plage', 'Aventure', 'Shopping', 'Vie nocturne', 'Détente', 'Famille', 'Photo'];
const PACES = ['tranquille', 'équilibré', 'intense'];
const CURRENCIES = ['€', '$', '£', 'CHF', 'CAD'];
const CAT_ICON = { culture: '🏛️', nature: '🌿', gastronomie: '🍽️', plage: '🏖️', aventure: '🧗', shopping: '🛍️', nocturne: '🌙', detente: '🧘', transport: '🚆', hebergement: '🛏️', autre: '📍' };
const QUICK_WISHES = ['Moins cher', 'Plus de nature', 'Rythme plus calme', 'Plus de spécialités locales', 'Activités insolites', 'Adapté aux enfants'];

let segment = 'future';
const busy = new Map(); // tripId -> { label, chars }
let listEl = null;

export function initTrips(el) {
  listEl = el;
  document.querySelectorAll('[data-seg]').forEach((b) => b.addEventListener('click', () => {
    segment = b.dataset.seg;
    document.querySelectorAll('[data-seg]').forEach((x) => x.classList.toggle('active', x === b));
    renderList();
  }));
  document.getElementById('fab-add').addEventListener('click', () => (segment === 'future' ? openFutureForm() : openPastForm()));
  renderList();
}

const gradient = (seed) => {
  let h = 0; for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `linear-gradient(135deg, hsl(${h} 60% 45%), hsl(${(h + 40) % 360} 65% 55%))`;
};
const tripFlags = (t) => (t.countries?.length ? t.countries.slice(0, 4).map(flag).join(' ') : '✈️');
const planTotal = (plan) => (plan?.days || []).reduce((s, d) => s + d.activities.reduce((a, x) => a + (Number(x.cost) || 0), 0), 0);

export function renderList() {
  if (!listEl) return;
  const trips = getState().trips.filter((t) => t.type === segment);
  if (segment === 'future') trips.sort((a, b) => (a.startDate || '9999').localeCompare(b.startDate || '9999'));
  else trips.sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));

  if (!trips.length) {
    listEl.innerHTML = segment === 'future'
      ? `<div class="empty"><div class="big">🧭</div><h2>Aucun voyage prévu</h2><p>Indiquez une destination, un budget et une durée : l'IA vous propose un itinéraire que vous pourrez modifier.</p><button class="btn primary" id="empty-add">＋ Planifier un voyage</button></div>`
      : `<div class="empty"><div class="big">📸</div><h2>Aucun souvenir pour l'instant</h2><p>Ajoutez vos voyages passés : parcours, durée et note sur 5. Les pays seront cochés sur votre carte.</p><button class="btn primary" id="empty-add">＋ Ajouter un voyage passé</button></div>`;
    listEl.querySelector('#empty-add').onclick = () => (segment === 'future' ? openFutureForm() : openPastForm());
    return;
  }
  listEl.innerHTML = trips.map((t) => {
    const b = busy.get(t.id);
    const sub = t.type === 'future'
      ? [t.startDate ? fmtDate(t.startDate) : 'Date à définir', `${t.days} j`, money(t.budget, t.currency)].join(' · ')
      : [t.startDate ? fmtDate(t.startDate) : null, `${t.days} j`].filter(Boolean).join(' · ');
    const extra = t.type === 'future'
      ? (b ? `<div class="chips"><span class="chip">⏳ ${esc(b.label)}</span></div>` : t.plan ? `<div class="chips"><span class="chip">🗓️ ${t.plan.days.length} jours planifiés</span><span class="chip">≈ ${money(planTotal(t.plan), t.currency)}</span></div>` : '<div class="chips"><span class="chip">Itinéraire à générer</span></div>')
      : `<div class="stars">${stars(t.rating)}</div>${t.route?.length ? `<div class="chips">${t.route.slice(0, 5).map((r) => `<span class="chip">📍 ${esc(r.place)}</span>`).join('')}${t.route.length > 5 ? `<span class="chip">+${t.route.length - 5}</span>` : ''}</div>` : ''}`;
    return `<button class="trip-card" data-id="${t.id}">
      <div class="banner" style="background:${gradient(t.id)}">${tripFlags(t)}</div>
      <div class="inner"><h3>${esc(t.title || t.destination)}</h3><div class="muted small">${sub}</div>${extra}</div>
    </button>`;
  }).join('');
  listEl.querySelectorAll('.trip-card').forEach((c) => c.addEventListener('click', () => {
    const t = getTrip(c.dataset.id);
    t.type === 'future' ? openFutureDetail(t.id) : openPastDetail(t.id);
  }));
}

export function showSegment(seg) {
  document.querySelector(`[data-seg="${seg}"]`)?.click();
}

// ---------------------------------------------------------------------------
// Sélecteur de pays réutilisable (recherche + puces)
function countryPicker(container, selected, onChange) {
  container.innerHTML = `<div class="chips sel"></div>
    <input type="search" class="cp-input" placeholder="Ajouter un pays…" autocomplete="off" style="margin-top:8px">
    <div class="picker-list" hidden></div>`;
  const chips = container.querySelector('.sel');
  const input = container.querySelector('.cp-input');
  const list = container.querySelector('.picker-list');
  const draw = () => {
    chips.innerHTML = selected.map((c) => `<span class="chip">${flag(c)} ${esc(countryName(c))} <button type="button" data-rm="${c}" style="border:0;background:none;padding:0 2px" aria-label="Retirer">✕</button></span>`).join('');
    chips.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { selected.splice(selected.indexOf(b.dataset.rm), 1); draw(); onChange?.(); });
  };
  input.addEventListener('input', () => {
    const res = searchCountries(input.value, 6).filter((c) => !selected.includes(c.code));
    list.hidden = !res.length;
    list.innerHTML = res.map((c) => `<button type="button" data-c="${c.code}">${flag(c.code)} ${esc(c.name)}<span>＋</span></button>`).join('');
    list.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => {
      selected.push(b.dataset.c); input.value = ''; list.hidden = true; draw(); onChange?.(b.dataset.c);
    });
  });
  // Entrée = ajouter le premier pays proposé (et ne pas enregistrer le formulaire).
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    list.querySelector('[data-c]')?.click();
  });
  draw();
}

// La touche Entrée dans un champ ne doit jamais enregistrer le formulaire par erreur.
function noEnterSubmit(form) {
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    // Dans les champs d'ajout (pays, villes) on garde le clavier ouvert pour en saisir d'autres.
    if (!e.target.matches('.cp-input, .city-input')) e.target.blur();
  });
}

// ---------------------------------------------------------------------------
// Villes proposées selon les pays choisis (docs/data/cities.json)
let CITIES = null;
async function loadCities() {
  if (!CITIES) { try { CITIES = await fetch('data/cities.json').then((r) => r.json()); } catch { CITIES = {}; } }
  return CITIES;
}
const sameCity = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Affiche des puces de villes pour les pays sélectionnés et remplit la liste d'autocomplétion.
 * Renvoie une fonction à rappeler quand les pays ou les villes choisies changent.
 */
function citySuggest(box, datalist, getCountries, isUsed, onPick) {
  let expanded = false;
  const draw = async () => {
    const codes = getCountries();
    if (!codes.length) { box.innerHTML = '<p class="muted small" style="margin:6px 0">Ajoutez un pays pour voir des suggestions de villes.</p>'; datalist.innerHTML = ''; return; }
    const data = await loadCities();
    // On alterne les pays pour que chacun ait des suggestions visibles.
    const lists = codes.map((c) => (data[c] || []).map((n) => ({ n, c })));
    const all = [];
    for (let i = 0; lists.some((l) => i < l.length); i++) lists.forEach((l) => l[i] && all.push(l[i]));
    datalist.innerHTML = all.map((x) => `<option value="${esc(x.n)}">`).join('');
    const avail = all.filter((x) => !isUsed(x.n));
    const limit = expanded ? avail.length : 12;
    const shown = avail.slice(0, limit);
    box.innerHTML = avail.length ? `<div class="city-sugg"><span class="muted small">Suggestions :</span>${shown.map((x) => `<button type="button" class="chip city" data-city="${esc(x.n)}">${codes.length > 1 ? flag(x.c) + ' ' : ''}＋ ${esc(x.n)}</button>`).join('')}${avail.length > shown.length ? `<button type="button" class="chip more" data-more>Voir plus (${avail.length - shown.length})</button>` : expanded && avail.length > 12 ? '<button type="button" class="chip more" data-less>Voir moins</button>' : ''}</div>` : '';
    box.querySelectorAll('[data-city]').forEach((b) => b.onclick = () => { onPick(b.dataset.city); draw(); });
    box.querySelector('[data-more]')?.addEventListener('click', () => { expanded = true; draw(); });
    box.querySelector('[data-less]')?.addEventListener('click', () => { expanded = false; draw(); });
  };
  return draw;
}

function stepper(name, value, min, max) {
  return `<div class="stepper" data-stepper="${name}"><button type="button" data-d="-1">−</button><input name="${name}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${value}"><button type="button" data-d="1">＋</button></div>`;
}
function bindSteppers(root) {
  root.querySelectorAll('[data-stepper]').forEach((s) => {
    const inp = s.querySelector('input');
    s.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => {
      const v = Math.min(+inp.max, Math.max(+inp.min, (+inp.value || 0) + +b.dataset.d));
      inp.value = v;
    });
  });
}

// ---------------------------------------------------------------------------
// VOYAGES FUTURS
export function openFutureForm(existing, preset = {}) {
  const t = existing ? structuredClone(existing) : {
    id: uid(), type: 'future', destination: preset.destination || '', countries: preset.countries || [],
    startDate: '', days: 7, budget: 1500, currency: '€', travelers: 2, interests: ['Culture', 'Gastronomie'], pace: 'équilibré', wishes: '',
  };
  t.cities = t.cities || [];
  openSheet((el) => {
    el.innerHTML = `${sheetHead(existing ? 'Modifier le voyage' : 'Nouveau voyage ✈️')}
      <form id="ff">
        <label class="field">Destination
          <input name="destination" required placeholder="Ex. Japon, Tokyo et Kyoto" value="${esc(t.destination)}" autocomplete="off">
        </label>
        <div class="field">Pays concernés <span class="muted">(pour la carte)</span><div id="ff-countries"></div></div>
        <div class="field">Villes / étapes <span class="muted">(facultatif, dans l'ordre)</span>
          <div class="chips" id="ff-cities-sel"></div>
          <div id="ff-city-sugg"></div>
          <input type="search" id="ff-city-input" list="dl-cities" placeholder="Ajouter une ville…" autocomplete="off" class="city-input">
          <datalist id="dl-cities"></datalist>
        </div>
        <div class="grid2">
          <label class="field">Durée (jours)${stepper('days', t.days, 1, 30)}</label>
          <label class="field">Voyageurs${stepper('travelers', t.travelers, 1, 12)}</label>
        </div>
        <div class="grid2">
          <label class="field">Budget sur place<input name="budget" type="number" inputmode="numeric" min="0" step="50" value="${t.budget}"></label>
          <label class="field">Devise<select name="currency">${CURRENCIES.map((c) => `<option ${c === t.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        </div>
        <label class="field">Date de départ <span class="muted">(facultatif)</span><input name="startDate" type="date" value="${t.startDate || ''}"></label>
        <div class="field">Vos envies<div class="chips" id="ff-int">${INTERESTS.map((i) => `<button type="button" class="chip ${t.interests.includes(i) ? 'on' : ''}" data-i="${i}">${i}</button>`).join('')}</div></div>
        <div class="field">Rythme<div class="segmented" id="ff-pace" style="margin-top:6px">${PACES.map((p) => `<button type="button" class="${p === t.pace ? 'active' : ''}" data-p="${p}">${p[0].toUpperCase() + p.slice(1)}</button>`).join('')}</div></div>
        <label class="field">Autre chose à savoir ? <span class="muted">(facultatif)</span><textarea name="wishes" placeholder="Ex. on adore les onsens, pas de musées trop longs, un jour de randonnée…">${esc(t.wishes)}</textarea></label>
        ${hasAI() ? '' : '<div class="notice">💡 Itinéraire gratuit construit à partir de vrais lieux (plus de 50 pays) selon votre budget et vos envies. Tout reste modifiable.</div>'}
        <button class="btn primary block" type="submit">${existing ? '💾 Enregistrer' : '✨ Générer mon itinéraire'}</button>
        ${existing?.plan ? '<button class="btn block" type="button" id="ff-regen" style="margin-top:8px">💾 Enregistrer et régénérer tout l\'itinéraire</button>' : ''}
      </form>`;
    bindClose(el); bindSteppers(el);
    const destInput = el.querySelector('[name=destination]');
    noEnterSubmit(el.querySelector('#ff'));
    const selEl = el.querySelector('#ff-cities-sel');
    const cityInput = el.querySelector('#ff-city-input');
    const drawSel = () => {
      selEl.innerHTML = t.cities.map((c, i) => `<span class="chip">📍 ${esc(c)} <button type="button" data-rmc="${i}" style="border:0;background:none;padding:0 2px" aria-label="Retirer">✕</button></span>`).join('');
      selEl.querySelectorAll('[data-rmc]').forEach((b) => b.onclick = () => { t.cities.splice(+b.dataset.rmc, 1); drawSel(); drawSugg(); });
    };
    const addCity = (name) => {
      name = name.trim();
      if (name && !t.cities.some((c) => sameCity(c, name))) t.cities.push(name);
      drawSel();
    };
    const drawSugg = citySuggest(el.querySelector('#ff-city-sugg'), el.querySelector('#dl-cities'),
      () => t.countries, (n) => t.cities.some((c) => sameCity(c, n)), addCity);
    const commitCity = () => { if (!cityInput.value.trim()) return; addCity(cityInput.value); cityInput.value = ''; drawSugg(); };
    cityInput.addEventListener('change', commitCity);
    cityInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') commitCity(); });
    drawSel(); drawSugg();
    countryPicker(el.querySelector('#ff-countries'), t.countries, (added) => {
      if (added && !destInput.value.trim()) destInput.value = countryName(added);
      drawSugg();
    });
    el.querySelectorAll('#ff-int [data-i]').forEach((b) => b.onclick = () => {
      b.classList.toggle('on');
      const i = b.dataset.i;
      t.interests = t.interests.includes(i) ? t.interests.filter((x) => x !== i) : [...t.interests, i];
    });
    el.querySelectorAll('#ff-pace [data-p]').forEach((b) => b.onclick = () => {
      t.pace = b.dataset.p; el.querySelectorAll('#ff-pace button').forEach((x) => x.classList.toggle('active', x === b));
    });
    const collect = () => {
      const f = new FormData(el.querySelector('#ff'));
      if (cityInput.value.trim()) { addCity(cityInput.value); cityInput.value = ''; }
      Object.assign(t, {
        destination: f.get('destination').trim(), days: Math.max(1, Math.min(30, +f.get('days') || 1)),
        travelers: Math.max(1, +f.get('travelers') || 1), budget: Math.max(0, +f.get('budget') || 0),
        currency: f.get('currency'), startDate: f.get('startDate'), wishes: f.get('wishes').trim(),
      });
      t.title = t.destination;
      if (!t.countries.length) {
        const guess = searchCountries(t.destination.split(/[,–-]/)[0], 1)[0];
        if (guess) t.countries.push(guess.code);
      }
    };
    const submit = (regen) => {
      collect();
      if (!t.destination) { toast('Indiquez une destination'); return; }
      upsertTrip(t); renderList();
      closeSheet();
      if (!existing) { openFutureDetail(t.id); runGenerate(t.id); }
      else if (regen) runGenerate(t.id);
      else rerenderSheet();
    };
    el.querySelector('#ff').addEventListener('submit', (e) => { e.preventDefault(); submit(false); });
    el.querySelector('#ff-regen')?.addEventListener('click', () => submit(true));
  }, { full: true });
}

async function runAI(id, label, fn) {
  if (busy.has(id)) return;
  busy.set(id, { label, chars: 0 });
  renderList(); rerenderSheet();
  try {
    await fn((chars) => {
      const b = busy.get(id); if (!b) return;
      b.chars = chars;
      const p = document.getElementById('ai-progress');
      if (p) p.textContent = `${Math.round(chars / 5)} mots rédigés…`;
    });
  } catch (e) {
    toast(e.message || 'Erreur', 4500);
  } finally {
    busy.delete(id); renderList(); rerenderSheet();
  }
}

function pushHistory(t) {
  if (!t.plan) return;
  t.history = [structuredClone(t.plan), ...(t.history || [])].slice(0, 5);
}

function runGenerate(id) {
  return runAI(id, 'Génération de l\'itinéraire…', async (onP) => {
    const t = getTrip(id); if (!t) return;
    const plan = await generatePlan(t, onP);
    const cur = getTrip(id); if (!cur) return;
    pushHistory(cur); cur.plan = plan; upsertTrip(cur);
    toast('✨ Itinéraire prêt !');
  });
}

export function openFutureDetail(id) {
  openSheet((el) => {
    const t = getTrip(id);
    if (!t) { closeSheet(); return; }
    const b = busy.get(id);
    const total = planTotal(t.plan);
    const pct = t.budget ? Math.min(100, (total / t.budget) * 100) : 0;
    const over = t.budget && total > t.budget;

    let body;
    if (b) {
      body = `<div class="card loading"><div class="spinner"></div><b>${esc(b.label)}</b><span class="muted small" id="ai-progress">${b.chars ? `${Math.round(b.chars / 5)} mots rédigés…` : hasAI() ? "L'IA prépare vos activités (30 s à 1 min)" : 'Un instant…'}</span></div>`;
    } else if (!t.plan) {
      body = `<div class="card"><p>Pas encore d'itinéraire.</p><button class="btn primary block" data-act="gen">✨ Générer l'itinéraire</button></div>`;
    } else {
      body = `
        <div class="card">
          <p style="margin-top:0">${esc(t.plan.summary)}</p>
          <div class="small"><b>Coût estimé : ${money(total, t.currency)}</b> / budget ${money(t.budget, t.currency)}</div>
          <div class="budget-bar ${over ? 'over' : ''}"><div style="width:${pct}%"></div></div>
          <div class="small muted">${over ? `⚠️ Dépassement de ${money(total - t.budget, t.currency)} : demandez à l'IA « moins cher » ou ajustez les coûts.` : `Reste ${money(t.budget - total, t.currency)} pour les imprévus.`}</div>
          ${t.plan.source !== 'ai' ? '<div class="small muted" style="margin-top:8px">Proposition gratuite Globetrotter : prix indicatifs, vérifiez horaires et réservations. Touchez une activité pour la modifier.</div>' : ''}
        </div>
        <div class="ai-box">
          <b>✨ ${hasAI() ? 'Ajuster avec l\'IA' : 'Ajuster l\'itinéraire'}</b>
          <div class="suggest-chips">${QUICK_WISHES.map((w) => `<button data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>
          <textarea id="refine-text" placeholder="Ex. remplace le jour 3 par une excursion au Mont Fuji, ajoute un cours de cuisine…"></textarea>
          <div class="row-btns" style="margin:0">
            <button class="btn dark" data-act="refine">Modifier l'itinéraire</button>
            ${t.history?.length ? '<button class="btn" data-act="undo">↶ Annuler</button>' : ''}
          </div>
        </div>
        ${t.plan.days.map((d, di) => `
          <div class="day">
            <div class="day-head"><div class="day-num">J${di + 1}</div><div class="t"><b>${esc(d.title)}</b><span>📍 ${esc(d.location)}${t.startDate ? ' · ' + dayDate(t.startDate, di) : ''}</span></div></div>
            ${d.activities.map((a, ai) => `
              <button class="act" data-edit="${di}:${ai}">
                <div class="time">${esc(a.time)}</div>
                <div class="body"><b>${CAT_ICON[a.category] || '📍'} ${esc(a.name)}</b>${a.description ? `<p>${esc(a.description)}</p>` : ''}</div>
                <div class="cost">${a.cost ? money(a.cost, t.currency) : 'Gratuit'}</div>
              </button>`).join('')}
            <div class="day-actions">
              <button class="btn small" data-add="${di}">＋ Activité</button>
              <button class="btn small" data-regen="${di}">✨ Autre proposition</button>
              ${t.plan.days.length > 1 ? `<button class="btn small ghost danger" data-delday="${di}">Supprimer le jour</button>` : ''}
            </div>
          </div>`).join('')}
        <button class="btn block" data-act="addday">＋ Ajouter une journée</button>
        ${t.plan.tips?.length ? `<div class="card" style="margin-top:12px"><h3>💡 Conseils</h3><ul class="tips">${t.plan.tips.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}`;
    }

    el.innerHTML = `${sheetHead(`${tripFlags(t)} ${esc(t.title || t.destination)}`)}
      <div class="chips" style="margin-bottom:12px">
        <span class="chip">🗓️ ${t.startDate ? fmtDate(t.startDate) : 'Date libre'}</span>
        <span class="chip">⏱️ ${t.days} jours</span>
        <span class="chip">👥 ${t.travelers}</span>
        <span class="chip">💰 ${money(t.budget, t.currency)}</span>
        ${t.cities?.length ? `<span class="chip">📍 ${t.cities.map(esc).join(' → ')}</span>` : ''}
        ${t.interests.map((i) => `<span class="chip">${esc(i)}</span>`).join('')}
      </div>
      ${body}
      <div class="row-btns" style="margin-top:16px">
        <button class="btn" data-act="edit">✏️ Paramètres</button>
        ${t.plan && !b ? '<button class="btn" data-act="gen">🔄 Tout régénérer</button>' : ''}
      </div>
      <button class="btn green block" data-act="done">✅ Voyage terminé → mes voyages passés</button>
      <button class="btn danger ghost block" data-act="delete">Supprimer ce voyage</button>`;
    bindClose(el);

    const on = (sel, fn) => el.querySelectorAll(sel).forEach((x) => x.addEventListener('click', () => fn(x)));
    on('[data-act=gen]', () => {
      if (t.plan && !confirm("Remplacer l'itinéraire actuel par une nouvelle proposition ?")) return;
      runGenerate(id);
    });
    on('[data-act=edit]', () => openFutureForm(t));
    on('[data-act=delete]', () => { if (confirm('Supprimer ce voyage ?')) { deleteTrip(id); closeSheet(); renderList(); } });
    on('[data-act=done]', () => convertToPast(t));
    on('[data-w]', (x) => {
      const ta = el.querySelector('#refine-text');
      ta.value = ta.value ? `${ta.value}, ${x.dataset.w.toLowerCase()}` : x.dataset.w;
    });
    on('[data-act=refine]', () => {
      const req = el.querySelector('#refine-text').value.trim();
      if (!req) { toast('Décrivez ce que vous voulez changer'); return; }
      runAI(id, 'Modification de l\'itinéraire…', async (onP) => {
        const { _notes, _pace, _interests, ...plan } = await refinePlan(getTrip(id), req, onP);
        const cur = getTrip(id); pushHistory(cur); cur.plan = plan;
        if (_pace) cur.pace = _pace;
        if (_interests) cur.interests = _interests;
        upsertTrip(cur);
        toast(_notes?.length ? `✨ Ajusté : ${_notes.join(', ')}` : '✨ Itinéraire mis à jour', 3000);
      });
    });
    on('[data-act=undo]', () => {
      const cur = getTrip(id); const [prev, ...rest] = cur.history; cur.plan = prev; cur.history = rest;
      upsertTrip(cur); rerenderSheet(); toast('Modification annulée');
    });
    on('[data-edit]', (x) => { const [di, ai] = x.dataset.edit.split(':').map(Number); openActivityEditor(id, di, ai); });
    on('[data-add]', (x) => openActivityEditor(id, +x.dataset.add, null));
    on('[data-regen]', (x) => {
      const di = +x.dataset.regen;
      const req = prompt(`Jour ${di + 1} : une envie particulière ? (laisser vide pour une autre proposition)`, '');
      if (req === null) return;
      runAI(id, `Nouvelle proposition pour le jour ${di + 1}…`, async (onP) => {
        const day = await regenerateDay(getTrip(id), di, req.trim(), onP);
        const cur = getTrip(id); pushHistory(cur); cur.plan.days[di] = day; upsertTrip(cur); toast(`Jour ${di + 1} mis à jour`);
      });
    });
    on('[data-delday]', (x) => {
      const di = +x.dataset.delday; if (!confirm(`Supprimer le jour ${di + 1} ?`)) return;
      const cur = getTrip(id); pushHistory(cur); cur.plan.days.splice(di, 1);
      cur.plan.days.forEach((d, i) => { d.day = i + 1; }); cur.days = cur.plan.days.length; upsertTrip(cur); rerenderSheet(); renderList();
    });
    on('[data-act=addday]', () => {
      const cur = getTrip(id); pushHistory(cur);
      const last = cur.plan.days[cur.plan.days.length - 1];
      cur.plan.days.push({ day: cur.plan.days.length + 1, title: 'Journée libre', location: last?.location || cur.destination, activities: [] });
      cur.days = cur.plan.days.length; upsertTrip(cur); rerenderSheet(); renderList();
    });
  }, { full: true });
}

function dayDate(start, offset) {
  const d = new Date(start + 'T12:00:00'); d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

function openActivityEditor(id, di, ai) {
  const t = getTrip(id);
  const isNew = ai === null;
  const a = isNew ? { time: '10:00', name: '', description: '', cost: 0, category: 'autre' } : { ...t.plan.days[di].activities[ai] };
  openSheet((el) => {
    el.innerHTML = `${sheetHead(isNew ? `Nouvelle activité · Jour ${di + 1}` : 'Modifier l\'activité')}
      <form id="af">
        <label class="field">Activité<input name="name" required value="${esc(a.name)}" placeholder="Ex. Temple Senso-ji"></label>
        <div class="grid2">
          <label class="field">Heure<input name="time" type="time" value="${esc(a.time)}"></label>
          <label class="field">Coût (${esc(t.currency)})<input name="cost" type="number" inputmode="decimal" min="0" value="${a.cost}"></label>
        </div>
        <label class="field">Type<select name="category">${Object.entries(CAT_ICON).map(([k, v]) => `<option value="${k}" ${k === a.category ? 'selected' : ''}>${v} ${k}</option>`).join('')}</select></label>
        <label class="field">Description<textarea name="description">${esc(a.description)}</textarea></label>
        ${!isNew && t.plan.days.length > 1 ? `<label class="field">Déplacer au jour<select name="moveTo">${t.plan.days.map((_, i) => `<option value="${i}" ${i === di ? 'selected' : ''}>Jour ${i + 1}</option>`).join('')}</select></label>` : ''}
        <button class="btn primary block" type="submit">💾 Enregistrer</button>
        ${isNew ? '' : '<button class="btn danger ghost block" type="button" id="af-del">Supprimer l\'activité</button>'}
      </form>`;
    bindClose(el);
    el.querySelector('#af').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const updated = { time: f.get('time') || '', name: f.get('name').trim(), description: f.get('description').trim(), cost: +f.get('cost') || 0, category: f.get('category') };
      const cur = getTrip(id); const days = cur.plan.days;
      const target = f.get('moveTo') != null ? +f.get('moveTo') : di;
      if (isNew) days[di].activities.push(updated);
      else if (target === di) days[di].activities[ai] = updated;
      else { days[di].activities.splice(ai, 1); days[target].activities.push(updated); }
      days[target].activities.sort((x, y) => (x.time || '').localeCompare(y.time || ''));
      upsertTrip(cur); renderList(); closeSheet();
    });
    el.querySelector('#af-del')?.addEventListener('click', () => {
      const cur = getTrip(id); cur.plan.days[di].activities.splice(ai, 1); upsertTrip(cur); renderList(); closeSheet();
    });
  });
}

function convertToPast(t) {
  // Le parcours est déduit des lieux de l'itinéraire (une étape par ville, avec le nombre de nuits).
  const route = [];
  (t.plan?.days || []).forEach((d) => {
    const last = route[route.length - 1];
    if (last && last.place === d.location) last.nights++;
    else route.push({ place: d.location, nights: 1 });
  });
  openPastForm(null, {
    title: t.title || t.destination, countries: [...(t.countries || [])], startDate: t.startDate, days: t.days,
    route: route.length ? route : [{ place: t.destination, nights: t.days }],
    notes: '', rating: 0, fromFutureId: t.id,
  });
}

// ---------------------------------------------------------------------------
// VOYAGES PASSÉS
export function openPastForm(existing, preset) {
  const t = existing ? structuredClone(existing) : {
    id: uid(), type: 'past', title: '', countries: [], startDate: '', days: 7, route: [{ place: '', nights: '' }], rating: 0, notes: '',
    ...(preset || {}),
  };
  const fromFutureId = t.fromFutureId; delete t.fromFutureId;
  if (!t.route?.length) t.route = [{ place: '', nights: '' }];
  openSheet((el) => {
    el.innerHTML = `${sheetHead(existing ? 'Modifier le souvenir' : 'Voyage réalisé 📸')}
      <form id="pf">
        <label class="field">Nom du voyage<input name="title" required value="${esc(t.title)}" placeholder="Ex. Road trip en Islande"></label>
        <div class="field">Pays visités<div id="pf-countries"></div></div>
        <div class="grid2">
          <label class="field">Date de départ<input name="startDate" type="date" value="${t.startDate || ''}"></label>
          <label class="field">Durée (jours)${stepper('days', t.days, 1, 365)}</label>
        </div>
        <div class="field">Mon parcours <span class="muted">(étapes dans l'ordre, nuits facultatives)</span>
          <div id="pf-city-sugg"></div>
          <datalist id="dl-cities"></datalist>
          <ol class="route" id="pf-route"></ol>
          <button type="button" class="btn small" id="pf-add-stop">＋ Ajouter une étape</button>
        </div>
        <div class="field">Ma note<div class="star-input" id="pf-stars">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-s="${n}" aria-label="${n} étoile(s)">★</button>`).join('')}</div></div>
        <label class="field">Souvenirs, conseils <span class="muted">(facultatif)</span><textarea name="notes" placeholder="Meilleur moment, bonnes adresses…">${esc(t.notes)}</textarea></label>
        <button class="btn primary block" type="submit">💾 Enregistrer</button>
      </form>`;
    bindClose(el); bindSteppers(el);
    noEnterSubmit(el.querySelector('#pf'));

    const routeEl = el.querySelector('#pf-route');
    let drawSugg = null;
    const syncRoute = () => {
      routeEl.querySelectorAll('li').forEach((li, i) => {
        t.route[i].place = li.querySelector('.place').value;
        t.route[i].nights = li.querySelector('.nights').value;
      });
    };
    const drawRoute = () => {
      routeEl.innerHTML = t.route.map((r, i) => `<li>
        <span class="pin">${i + 1}</span>
        <input class="place" list="dl-cities" placeholder="Ville / lieu" value="${esc(r.place)}" autocomplete="off">
        <input class="nights" type="number" inputmode="numeric" min="0" placeholder="nuits" value="${esc(r.nights)}">
        <button type="button" class="mini" data-up="${i}" aria-label="Monter">↑</button>
        <button type="button" class="mini" data-rm="${i}" aria-label="Retirer">✕</button>
      </li>`).join('');
      routeEl.querySelectorAll('[data-up]').forEach((b) => b.onclick = () => {
        syncRoute(); const i = +b.dataset.up; if (!i) return;
        [t.route[i - 1], t.route[i]] = [t.route[i], t.route[i - 1]]; drawRoute();
      });
      routeEl.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => {
        syncRoute(); t.route.splice(+b.dataset.rm, 1); if (!t.route.length) t.route.push({ place: '', nights: '' }); drawRoute(); drawSugg?.();
      });
    };
    drawRoute();
    // Toucher une ville suggérée : elle remplit la première étape vide, sinon une nouvelle étape est ajoutée.
    drawSugg = citySuggest(el.querySelector('#pf-city-sugg'), el.querySelector('#dl-cities'), () => t.countries,
      (n) => { syncRoute(); return t.route.some((r) => sameCity(r.place, n)); },
      (n) => {
        syncRoute();
        const empty = t.route.find((r) => !r.place.trim());
        if (empty) empty.place = n; else t.route.push({ place: n, nights: '' });
        drawRoute();
      });
    routeEl.addEventListener('change', () => drawSugg());
    countryPicker(el.querySelector('#pf-countries'), t.countries, () => drawSugg());
    drawSugg();
    el.querySelector('#pf-add-stop').onclick = () => {
      syncRoute(); t.route.push({ place: '', nights: '' }); drawRoute();
      routeEl.querySelector('li:last-child .place').focus();
    };

    const drawStars = () => el.querySelectorAll('#pf-stars button').forEach((b) => b.classList.toggle('on', +b.dataset.s <= t.rating));
    el.querySelectorAll('#pf-stars button').forEach((b) => b.onclick = () => { t.rating = +b.dataset.s; drawStars(); });
    drawStars();

    el.querySelector('#pf').addEventListener('submit', (e) => {
      e.preventDefault(); syncRoute();
      const f = new FormData(e.target);
      Object.assign(t, { title: f.get('title').trim(), startDate: f.get('startDate'), days: Math.max(1, +f.get('days') || 1), notes: f.get('notes').trim() });
      t.route = t.route.filter((r) => r.place.trim()).map((r) => ({ place: r.place.trim(), nights: r.nights === '' ? '' : +r.nights }));
      if (!t.title) { toast('Donnez un nom à ce voyage'); return; }
      upsertTrip(t);
      if (t.countries.length) markVisited(t.countries);
      if (fromFutureId) deleteTrip(fromFutureId);
      closeAllSheets();
      showSegment('past');
      renderList();
      toast(t.countries.length ? `🎉 ${t.countries.length} pays marqué(s) comme visité(s)` : 'Voyage enregistré');
    });
  }, { full: true });
}

export function openPastDetail(id) {
  openSheet((el) => {
    const t = getTrip(id); if (!t) { closeSheet(); return; }
    el.innerHTML = `${sheetHead(esc(t.title))}
      <div class="card">
        <div class="stars" style="font-size:26px">${stars(t.rating)}</div>
        <div class="chips">
          ${t.startDate ? `<span class="chip">🗓️ ${fmtDate(t.startDate)}</span>` : ''}
          <span class="chip">⏱️ ${t.days} jour${t.days > 1 ? 's' : ''}</span>
          ${t.countries.map((c) => `<span class="chip">${flag(c)} ${esc(countryName(c))}</span>`).join('')}
        </div>
        ${t.countries.length ? '<div class="mini-map" id="pd-map"></div>' : ''}
      </div>
      ${t.route?.length ? `<div class="card"><h3>🧭 Mon parcours</h3><ul class="route-view">${t.route.map((r, i) => `<li><span class="pin" style="width:26px;height:26px;border-radius:50%;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex:none;z-index:1">${i + 1}</span><span><b>${esc(r.place)}</b>${r.nights !== '' && r.nights != null ? ` <span class="muted small">· ${r.nights} nuit${r.nights > 1 ? 's' : ''}</span>` : ''}</span></li>`).join('')}</ul></div>` : ''}
      ${t.notes ? `<div class="card"><h3>📝 Souvenirs</h3><p style="white-space:pre-wrap;margin:0">${esc(t.notes)}</p></div>` : ''}
      <div class="row-btns">
        <button class="btn" data-act="edit">✏️ Modifier</button>
        <button class="btn" data-act="again">🔁 Y retourner</button>
      </div>
      <button class="btn danger ghost block" data-act="delete">Supprimer</button>`;
    bindClose(el);
    const mapEl = el.querySelector('#pd-map');
    if (mapEl) setTimeout(() => { const m = createMap(mapEl, { interactive: false, only: t.countries }); m.map.invalidateSize(); }, 50);
    el.querySelector('[data-act=edit]').onclick = () => openPastForm(t);
    el.querySelector('[data-act=again]').onclick = () => {
      closeAllSheets(); showSegment('future');
      openFutureForm(null, { destination: t.title, countries: [...t.countries] });
    };
    el.querySelector('[data-act=delete]').onclick = () => { if (confirm('Supprimer ce souvenir ? (les pays restent cochés sur la carte)')) { deleteTrip(id); closeSheet(); renderList(); } };
  }, { full: true });
}
