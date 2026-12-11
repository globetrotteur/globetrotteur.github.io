// Planificateur gratuit, sans IA : construit un itinéraire à partir d'une base de lieux réels,
// en tenant compte du budget, de la durée, du nombre de voyageurs, des envies et du rythme.
import EUROPE from './places-europe.js';
import WORLD from './places-world.js';
import { searchCountries, countryName } from './map.js';

const DB = { ...EUROPE, ...WORLD };
// Catégories présentes dans chaque pays (pour ne pas proposer « plage » à Prague, par exemple).
for (const c of Object.values(DB)) c.allowed = new Set(c.cities.flatMap((ci) => ci.a.flatMap((x) => x[1].split(' '))));

const TAG_OF = {
  Culture: 'culture', Nature: 'nature', Gastronomie: 'gastronomie', Plage: 'plage', Aventure: 'aventure',
  Shopping: 'shopping', 'Vie nocturne': 'nocturne', Détente: 'detente', Famille: 'famille', Photo: 'photo',
};
const CAT_PRIORITY = ['plage', 'nature', 'aventure', 'gastronomie', 'nocturne', 'shopping', 'detente', 'culture'];
const TIERS = [
  { key: 'eco', h: 0.45, m: 0.55, label: 'auberge ou guesthouse', meal: 'street food ou petit resto' },
  { key: 'confort', h: 1, m: 1, label: 'hôtel confort', meal: 'restaurant local' },
  { key: 'luxe', h: 2.3, m: 1.8, label: 'hôtel haut de gamme', meal: 'bonne table' },
];
const SLOTS = { 1: ['10:00'], 2: ['10:00', '15:00'], 3: ['09:30', '14:30', '17:00'], 4: ['09:00', '11:00', '14:30', '17:00'] };
const PER_DAY = { tranquille: 2, 'équilibré': 3, intense: 4 };

const GENERIC = [
  ['Visite du centre historique', 'culture photo', 0, 'Flânez dans les rues principales.'],
  ['Musée principal de la ville', 'culture', 12, 'À choisir selon vos goûts.'],
  ['Marché local', 'gastronomie shopping', 5, 'Produits et spécialités locales.'],
  ['Point de vue panoramique', 'photo nature', 0, 'Idéal au coucher du soleil.'],
  ['Parc ou jardin', 'detente nature famille', 0, 'Pause au calme.'],
  ['Visite guidée à pied', 'culture', 15, 'Souvent proposée « au pourboire ».'],
  ['Excursion nature à proximité', 'nature aventure', 30, 'Randonnée, lac ou côte.'],
  ['Plage ou baignade', 'plage detente', 0, 'Selon la destination.'],
  ['Quartier animé le soir', 'nocturne', 15, 'Bars et ambiance locale.'],
  ['Cours de cuisine locale', 'gastronomie', 40, 'Pour rapporter des recettes.'],
  ['Activité sportive (vélo, kayak…)', 'aventure', 30, 'Location sur place.'],
  ['Temps libre et shopping', 'shopping detente', 0, 'Souvenirs et artisanat.'],
];

// ---------- utilitaires ----------
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const toItem = ([name, tags, cost, desc]) => ({ name, tags: tags.split(' '), cost, desc });
const catOf = (tags) => CAT_PRIORITY.find((c) => tags.includes(c)) || (tags.includes('famille') ? 'culture' : 'autre');
const round5 = (n) => Math.round(n / 5) * 5;

export function findDestination(trip) {
  let code = (trip.countries || []).find((c) => DB[c]);
  if (!code) {
    for (const part of String(trip.destination || '').split(/[,–\-/]+/)) {
      const hit = searchCountries(part, 1)[0];
      if (hit && DB[hit.code]) { code = hit.code; break; }
    }
  }
  if (!code) { // une ville connue dans le texte ? (« Kyoto », « Marrakech »…)
    const w = words(trip.destination);
    code = Object.keys(DB).find((k) => DB[k].cities.some((c) => words(c.n).some((x) => w.includes(x))));
  }
  return code ? { code, data: DB[code] } : null;
}

function chooseCities(data, trip) {
  let pool;
  const picked = (trip.cities || []).filter((c) => c.trim());
  if (picked.length) {
    // Villes choisies par l'utilisateur, dans son ordre ; celles absentes de la base reçoivent des idées générales.
    pool = [];
    picked.forEach((name) => {
      const known = data.cities.find((c) => norm(c.n) === norm(name) || words(c.n).some((x) => words(name).includes(x)));
      const city = known || { n: name, d: 2, a: [] };
      if (!pool.includes(city)) pool.push(city);
    });
  } else {
    const w = words(`${trip.destination} ${trip.wishes || ''}`);
    const mentioned = data.cities.filter((c) => words(c.n).some((x) => w.includes(x)));
    pool = mentioned.length ? mentioned : data.cities;
  }
  const maxCities = picked.length ? trip.days : Math.max(1, Math.floor(trip.days / 2));
  const minStay = picked.length ? 1 : 2;
  const chosen = [];
  let used = 0;
  for (const c of pool) {
    if (chosen.length >= maxCities) break;
    if (chosen.length && used + Math.min(c.d, minStay) > trip.days) break;
    chosen.push({ ...c, days: Math.min(c.d, Math.max(1, trip.days - used)) });
    used += chosen[chosen.length - 1].days;
  }
  // Jours restants : on les donne à la ville qui a encore le plus d'activités à proposer.
  const perDay = PER_DAY[trip.pace] || 3;
  while (used < trip.days) {
    const best = chosen.reduce((x, c) => (c.a.length / perDay - c.days > x.a.length / perDay - x.days ? c : x), chosen[0]);
    best.days++; used++;
  }
  while (used > trip.days) { const c = chosen.find((x) => x.days > 1) || chosen[0]; c.days--; used--; }
  return chosen.filter((c) => c.days > 0);
}

function scoreItem(item, idx, len, ctx) {
  let s = 1 + (1 - idx / Math.max(1, len)) * 1.5; // les premiers lieux de la liste sont les incontournables
  for (const t of item.tags) if (ctx.tags.has(t)) s += 3;
  const text = norm(`${item.name} ${item.desc}`);
  for (const w of ctx.wishWords) if (text.includes(w)) s += 5;
  if (ctx.cheap) s -= item.cost / 4;
  if (ctx.avoidTags) for (const t of item.tags) if (ctx.avoidTags.has(t)) s -= 4;
  return s + ctx.rand() * (ctx.variety ? 4 : 1.2);
}

function pickFor(city, count, ctx, used, { lastDay = false, allowed = null } = {}) {
  const items = city.a.map(toItem);
  let nights = 0;
  const ranked = items
    .map((it, i) => ({ it: { ...it, core: i < 2 }, s: scoreItem(it, i, items.length, ctx) }))
    .filter((x) => !used.has(x.it.name) && !(lastDay && x.it.tags.includes('nuit')))
    .sort((a, b) => b.s - a.s)
    .map((x) => x.it);
  const out = [];
  for (const it of ranked) {
    if (out.length >= count) break;
    if (it.tags.includes('nuit')) { if (nights) continue; nights++; }
    out.push(it);
  }
  // Pas assez de lieux connus : compléter par des idées génériques adaptées à la destination.
  const gen = GENERIC.map(toItem)
    .filter((g) => !used.has(`${city.n}:${g.name}`))
    .filter((g) => (allowed ? allowed.has(g.tags[0]) : g.tags[0] !== 'plage' || ctx.tags.has('plage')))
    .sort((a, b) => scoreItem(b, 0, 1, ctx) - scoreItem(a, 0, 1, ctx));
  const maxGeneric = !city.a.length ? count : out.length ? 1 : Math.min(count, 2); // on préfère une journée plus légère à des idées trop vagues
  let added = 0;
  while (out.length < count && gen.length && added++ < maxGeneric) {
    const g = gen.shift();
    out.push({ ...g, generic: true, name: `${g.name} (${city.n})` });
  }
  out.forEach((it) => used.add(it.generic ? `${city.n}:${it.name.replace(/ \(.*\)$/, '')}` : it.name));
  return out;
}

function buildDay({ dayIndex, totalDays, city, cityChanged, country, tier, trip, ctx, used, fixedItems }) {
  const n = trip.travelers || 1;
  const rooms = Math.ceil(n / 2);
  const isFirst = dayIndex === 0;
  const isLast = dayIndex === totalDays - 1;
  let count = PER_DAY[trip.pace] || 3;
  if ((isFirst || isLast) && totalDays > 1) count -= 1;
  if (cityChanged) count -= 1;
  count = Math.max(1, count);

  const picked = fixedItems || pickFor(city, count, ctx, used, { lastDay: isLast, allowed: country.allowed });
  const stay = picked.find((it) => it.tags.includes('nuit'));
  const departing = isLast && totalDays > 1;
  const night = departing ? [] : picked.filter((it) => it !== stay && it.tags.includes('nocturne')).slice(0, 1);
  const dayItems = picked.filter((it) => it !== stay && !night.includes(it));
  const slots = SLOTS[Math.min(4, Math.max(1, dayItems.length))] || SLOTS[3];
  const acts = [];

  if (cityChanged) {
    acts.push({ time: '08:30', name: `Trajet vers ${city.n}`, description: 'Train, bus ou vol intérieur selon la distance ; réservez à l\'avance.', cost: round5((country.t || 30) * n), category: 'transport' });
  } else if (isFirst) {
    acts.push({ time: '09:00', name: `Arrivée à ${city.n}`, description: 'Installation à l\'hébergement et premiers repérages.', cost: 0, category: 'transport' });
  }
  dayItems.forEach((it, i) => {
    let time = slots[i] || '16:00';
    if ((cityChanged || isFirst) && time < '11:00') time = '11:00';
    acts.push({ time, name: it.name, description: it.desc, cost: round5(it.cost * n) || (it.cost ? it.cost * n : 0), category: catOf(it.tags), ...(it.core ? { core: true } : {}) });
  });
  const food = country.food || ['spécialités locales'];
  const f1 = food[(dayIndex * 2) % food.length];
  const f2 = food[(dayIndex * 2 + 1) % food.length];
  const meal = (country.m || 18) * tier.m * n;
  acts.push({ time: '12:30', name: `Déjeuner (à essayer : ${f1})`, description: `${tier.meal[0].toUpperCase()}${tier.meal.slice(1)}.`, cost: round5(meal * 0.8), category: 'gastronomie' });
  if (!departing) acts.push({ time: '19:30', name: `Dîner (à essayer : ${f2})`, description: `${tier.meal[0].toUpperCase()}${tier.meal.slice(1)}.`, cost: round5(meal * 1.2), category: 'gastronomie' });
  night.forEach((it) => acts.push({ time: '21:30', name: it.name, description: it.desc, cost: round5(it.cost * n), category: 'nocturne' }));
  if (stay && !isLast) {
    acts.push({ time: '22:00', name: stay.name, description: stay.desc, cost: round5(stay.cost * n), category: 'hebergement' });
  } else if (!isLast) {
    acts.push({ time: '23:00', name: `Nuit à ${city.n}`, description: `${tier.label[0].toUpperCase()}${tier.label.slice(1)} (${rooms} chambre${rooms > 1 ? 's' : ''}).`, cost: round5((country.h || 100) * tier.h * rooms), category: 'hebergement' });
  } else if (totalDays > 1) {
    acts.push({ time: '18:00', name: 'Départ', description: 'Gardez une marge pour rejoindre l\'aéroport ou la gare.', cost: 0, category: 'transport' });
  }
  acts.sort((a, b) => a.time.localeCompare(b.time));

  const highlights = dayItems.slice(0, 2).map((it) => it.name.replace(/ \(.*\)$/, ''));
  const title = cityChanged ? `En route pour ${city.n}` : isFirst ? `Arrivée · ${highlights[0] || city.n}`
    : isLast && totalDays > 1 ? `Dernière journée · ${highlights[0] || city.n}` : highlights.join(' & ') || `Découverte de ${city.n}`;
  return { day: dayIndex + 1, title, location: city.n, activities: acts };
}

// Remplace les activités payantes les plus chères par du temps libre jusqu'à respecter le budget.
function trimToBudget(days, budget) {
  // Les incontournables (core) sont sacrifiés en dernier.
  const paid = days.flatMap((d) => d.activities.filter((a) => a.cost > 0 && !['hebergement', 'transport'].includes(a.category) && !/^(Déjeuner|Dîner)/.test(a.name)).map((a) => ({ a, d })))
    .sort((x, y) => (x.a.core ? 1 : 0) - (y.a.core ? 1 : 0) || y.a.cost - x.a.cost);
  for (const { a, d } of paid) {
    if (total(days) <= budget) break;
    d.title = d.title.replace(a.name, 'Temps libre');
    Object.assign(a, { name: `Temps libre (au lieu de : ${a.name})`, description: 'Balade, pause ou activité gratuite de votre choix.', cost: 0, category: 'detente' });
  }
}

const total = (days) => days.reduce((s, d) => s + d.activities.reduce((a, x) => a + (x.cost || 0), 0), 0);

function makeCtx(trip, opts) {
  const tags = new Set((trip.interests || []).map((i) => TAG_OF[i]).filter(Boolean));
  if (tags.has('aventure')) tags.add('nature');
  return {
    tags, wishWords: words(`${trip.wishes || ''} ${opts.extraWishes || ''}`).filter((w) => !['avec', 'pour', 'plus', 'moins', 'dans', 'sans', 'nous', 'aime', 'aimons', 'adore', 'adorons', 'voudrais', 'voudrions'].includes(w)),
    cheap: !!opts.cheap, variety: !!opts.variety, avoidTags: opts.avoidTags ? new Set(opts.avoidTags) : null,
    rand: rng(opts.seed ?? Date.now()),
  };
}

/** Construit un itinéraire complet. */
export function planTrip(trip, opts = {}) {
  const found = findDestination(trip);
  const country = found?.data || { m: 18, h: 100, t: 40, food: ['spécialités locales', 'cuisine de rue', 'plat traditionnel'], tips: [], cities: [{ n: trip.destination || 'Destination', d: trip.days, a: [] }] };
  const cities = chooseCities(country, trip);
  const n = trip.travelers || 1;
  const rooms = Math.ceil(n / 2);
  const perDay = PER_DAY[trip.pace] || 3;

  // Choix du niveau d'hébergement selon le budget.
  const estimate = (tier) => trip.days * ((country.h || 100) * tier.h * rooms + (country.m || 18) * tier.m * n * 2 + 12 * perDay * n)
    + (cities.length - 1) * (country.t || 30) * n;
  let tierIdx = TIERS.reduce((best, t, i) => (estimate(t) <= (trip.budget || 0) * 0.9 ? i : best), 0);
  if (opts.tierShift) tierIdx = Math.max(0, Math.min(2, tierIdx + opts.tierShift));
  if (opts.forceTier != null) tierIdx = opts.forceTier;
  const tier = TIERS[tierIdx];

  const build = (ctx) => {
    const used = new Set();
    const days = [];
    let d = 0;
    cities.forEach((city, ci) => {
      for (let k = 0; k < city.days; k++, d++) {
        days.push(buildDay({ dayIndex: d, totalDays: trip.days, city, cityChanged: ci > 0 && k === 0, country, tier, trip, ctx, used }));
      }
    });
    return days;
  };
  let ctx = makeCtx(trip, opts);
  let days = build(ctx);
  // Trop cher ? On privilégie les activités gratuites.
  if (trip.budget && total(days) > trip.budget && !opts.cheap) {
    ctx = makeCtx(trip, { ...opts, cheap: true });
    days = build(ctx);
  }
  if (trip.budget && total(days) > trip.budget) trimToBudget(days, trip.budget);
  const sum = total(days);
  const over = trip.budget && sum > trip.budget;

  const route = cities.map((c) => `${c.n} (${c.days} j)`).join(' → ');
  const where = found ? countryName(found.code) : trip.destination;
  const summary = [
    `${where}, ${trip.days} jour${trip.days > 1 ? 's' : ''} : ${route}.`,
    `Hébergement prévu : ${tier.label}.`,
    found ? '' : 'Cette destination n\'est pas encore dans notre base : les activités sont des idées générales à personnaliser.',
    'Prix indicatifs pour tout le groupe, hors vols internationaux.',
  ].filter(Boolean).join(' ');

  const tips = [...(country.tips || [])];
  if (country.food?.length) tips.push(`À goûter absolument : ${country.food.slice(0, 3).join(', ')}.`);
  if (over) tips.unshift(`⚠️ Budget serré : comptez environ ${Math.round(sum)} ${trip.currency || '€'} avec cet itinéraire. Essayez « moins cher » ou réduisez la durée.`);
  else tips.push(`Gardez environ ${Math.round((trip.budget - sum) || 0)} ${trip.currency || '€'} pour les imprévus et souvenirs.`);
  tips.push('Vérifiez les formalités d\'entrée (passeport, visa, vaccins) avant de partir.');

  return { summary, days, tips, source: 'local', tier: tier.key };
}

/** Propose une autre version d'une journée, sans répéter les autres jours. */
export function planDay(trip, index, request = '') {
  const found = findDestination(trip);
  const country = found?.data || { m: 18, h: 100, t: 40, food: ['spécialités locales'], cities: [] };
  const current = trip.plan.days[index];
  const cityData = country.cities.find((c) => c.n === current.location) || { n: current.location, a: [] };
  const used = new Set();
  trip.plan.days.forEach((d, i) => d.activities.forEach((a) => used.add(i === index ? `__${a.name}` : a.name)));
  // On évite aussi ce qui était déjà proposé ce jour-là (pour vraiment changer).
  current.activities.forEach((a) => used.add(a.name));
  const adj = parseRequest(request);
  const t2 = { ...trip, interests: [...new Set([...(trip.interests || []), ...adj.interests])], pace: adj.pace || trip.pace };
  const ctx = makeCtx(t2, { seed: Date.now(), variety: true, cheap: adj.cheaper, extraWishes: adj.rest, avoidTags: adj.avoid });
  const tierKey = trip.plan.tier || 'confort';
  const tier = TIERS.find((t) => t.key === tierKey) || TIERS[1];
  const prev = trip.plan.days[index - 1];
  const day = buildDay({ dayIndex: index, totalDays: trip.plan.days.length, city: cityData, cityChanged: !!prev && prev.location !== current.location, country, tier, trip: t2, ctx, used });
  return day;
}

// ---------- Compréhension simple des demandes (« moins cher », « plus de nature »…) ----------
const KEYWORDS = [
  [/moins cher|econom|petit budget|pas cher|budget/, (r) => { r.cheaper = true; r.notes.push('moins cher'); }],
  [/plus cher|luxe|haut de gamme|confort/, (r) => { r.richer = true; r.notes.push('plus confortable'); }],
  [/calme|tranquill|repos|cool|moins d.activit|lent/, (r) => { r.pace = 'tranquille'; r.notes.push('rythme plus calme'); }],
  [/intense|plus d.activit|charg|dynamique|rapide/, (r) => { r.pace = 'intense'; r.notes.push('rythme plus soutenu'); }],
  [/nature|randonn|montagne|parc|foret|lac/, (r) => r.interests.push('Nature')],
  [/plage|mer|baignade|snorkel|ile/, (r) => r.interests.push('Plage')],
  [/culture|musee|histoire|monument|temple|architect/, (r) => r.interests.push('Culture')],
  [/gastronom|manger|cuisine|special|culinaire|food|restau|vin/, (r) => r.interests.push('Gastronomie')],
  [/enfant|famille|kid/, (r) => { r.interests.push('Famille'); r.avoid.push('nocturne'); }],
  [/soir|nuit|fete|bar|nocturne|sortir/, (r) => r.interests.push('Vie nocturne')],
  [/aventure|sport|sensation|kayak|surf|plong/, (r) => r.interests.push('Aventure')],
  [/shopping|achat|souvenir|marche/, (r) => r.interests.push('Shopping')],
  [/photo|instagram|vue|panoram/, (r) => r.interests.push('Photo')],
  [/detente|spa|relax|massage|bien-etre|hammam/, (r) => r.interests.push('Détente')],
  [/insolite|original|different|hors des sentiers|moins touristique/, (r) => { r.variety = true; r.notes.push('plus original'); }],
  [/sans musee|pas de musee|moins de musee/, (r) => { r.avoid.push('culture'); r.interests = r.interests.filter((i) => i !== 'Culture'); }],
];

export function parseRequest(text) {
  const t = norm(text);
  const r = { interests: [], avoid: [], notes: [], pace: null, cheaper: false, richer: false, variety: false, rest: text || '' };
  KEYWORDS.forEach(([re, fn]) => { if (re.test(t)) fn(r); });
  if (r.avoid.includes('culture')) r.interests = r.interests.filter((i) => i !== 'Culture');
  r.interests.forEach((i) => r.notes.push(`plus de ${i.toLowerCase()}`));
  return r;
}

/** Ajuste l'itinéraire selon une demande libre, sans IA. Renvoie { plan, notes }. */
export function refineOffline(trip, request) {
  const r = parseRequest(request);
  const interests = r.interests.length ? [...new Set([...r.interests, ...(trip.interests || [])])] : trip.interests;
  const t2 = { ...trip, interests, pace: r.pace || trip.pace, wishes: `${trip.wishes || ''} ${request}` };
  const plan = planTrip(t2, {
    seed: Date.now(), cheap: r.cheaper, variety: r.variety || (!r.notes.length),
    tierShift: r.cheaper ? -1 : r.richer ? 1 : 0, avoidTags: r.avoid,
  });
  return { plan, notes: r.notes, pace: r.pace, interests };
}

export const knownDestinations = () => Object.keys(DB);
