// Stockage local de toutes les données de l'utilisateur (aucun serveur).
const KEY = 'globetrotter-v1';

const defaults = () => ({
  countries: {},            // { FR: 'visited' | 'wish' }
  trips: [],                // voyages futurs et passés
  settings: { apiKey: '', model: 'claude-opus-5-5' },
});

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const data = JSON.parse(raw);
    return { ...defaults(), ...data, settings: { ...defaults().settings, ...(data.settings || {}) } };
  } catch {
    return defaults();
  }
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((fn) => fn(state));
}

export const getState = () => state;
export const onChange = (fn) => listeners.add(fn);

export function setCountry(code, status) {
  if (!status || status === 'none') delete state.countries[code];
  else state.countries[code] = status;
  save();
}

export function markVisited(codes) {
  codes.forEach((c) => { state.countries[c] = 'visited'; });
  save();
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function upsertTrip(trip) {
  const i = state.trips.findIndex((t) => t.id === trip.id);
  if (i >= 0) state.trips[i] = trip; else state.trips.unshift(trip);
  save();
  return trip;
}

export function deleteTrip(id) {
  state.trips = state.trips.filter((t) => t.id !== id);
  save();
}

export const getTrip = (id) => state.trips.find((t) => t.id === id);

export function exportJSON() {
  const { settings, ...rest } = state; // la clé API n'est jamais exportée
  return JSON.stringify({ ...rest, settings: { model: settings.model } }, null, 2);
}

export function importJSON(text) {
  const data = JSON.parse(text);
  if (typeof data !== 'object' || !data.countries || !Array.isArray(data.trips)) {
    throw new Error('Fichier de sauvegarde invalide');
  }
  state = { ...defaults(), countries: data.countries, trips: data.trips,
    settings: { ...state.settings, model: data.settings?.model || state.settings.model } };
  save();
}

export function resetAll() {
  const apiKey = state.settings.apiKey;
  state = defaults();
  state.settings.apiKey = apiKey;
  save();
}
