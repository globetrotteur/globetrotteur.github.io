// Génération d'itinéraires avec Claude (API Anthropic, appelée directement depuis le navigateur
// avec la clé de l'utilisateur). Sans clé, un itinéraire de base est construit hors-ligne.
import { getState } from './store.js';

let AnthropicCtor = null;
async function client() {
  const { apiKey } = getState().settings;
  if (!apiKey) return null;
  if (!AnthropicCtor) AnthropicCtor = (await import('../vendor/anthropic.mjs')).default;
  return new AnthropicCtor({ apiKey, dangerouslyAllowBrowser: true });
}

export const hasAI = () => Boolean(getState().settings.apiKey);

const activitySchema = {
  type: 'object',
  properties: {
    time: { type: 'string', description: 'Heure de début, format HH:MM' },
    name: { type: 'string' },
    description: { type: 'string', description: '1 à 2 phrases concrètes, avec conseil pratique' },
    cost: { type: 'number', description: 'Coût estimé pour tout le groupe, dans la devise du voyage' },
    category: { type: 'string', enum: ['culture', 'nature', 'gastronomie', 'plage', 'aventure', 'shopping', 'nocturne', 'detente', 'transport', 'hebergement', 'autre'] },
  },
  required: ['time', 'name', 'description', 'cost', 'category'],
  additionalProperties: false,
};

const daySchema = {
  type: 'object',
  properties: {
    day: { type: 'integer' },
    title: { type: 'string', description: 'Thème court de la journée' },
    location: { type: 'string', description: 'Ville ou zone où se passe la journée' },
    activities: { type: 'array', items: activitySchema },
  },
  required: ['day', 'title', 'location', 'activities'],
  additionalProperties: false,
};

const planSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: "Présentation de l'itinéraire en 2-3 phrases" },
    days: { type: 'array', items: daySchema },
    tips: { type: 'array', items: { type: 'string' }, description: '3 à 6 conseils pratiques (budget, transport, saison, sécurité)' },
  },
  required: ['summary', 'days', 'tips'],
  additionalProperties: false,
};

const SYSTEM = `Tu es un conseiller de voyage expert et chaleureux. Tu réponds toujours en français.
Tu construis des itinéraires réalistes jour par jour : distances et temps de trajet cohérents, horaires d'ouverture plausibles,
repas inclus (petit budget = street food/marchés, gros budget = bonnes tables), et une marge pour se reposer.
Le coût total estimé de toutes les activités (hors vols internationaux, mais transports locaux, hébergement et repas compris)
doit rester dans le budget donné. Indique l'hébergement de chaque nuit comme une activité de catégorie "hebergement" en fin de journée.
Les coûts sont des estimations pour l'ensemble du groupe, en nombres sans symbole. Propose des lieux réels et précis.`;

function tripBrief(trip) {
  return [
    `Destination : ${trip.destination}`,
    trip.startDate ? `Date de départ : ${trip.startDate}` : null,
    `Durée : ${trip.days} jour(s)`,
    `Budget total sur place : ${trip.budget} ${trip.currency} pour ${trip.travelers} voyageur(s)`,
    trip.interests?.length ? `Centres d'intérêt : ${trip.interests.join(', ')}` : null,
    `Rythme souhaité : ${trip.pace || 'équilibré'}`,
    trip.wishes ? `Envies particulières : ${trip.wishes}` : null,
  ].filter(Boolean).join('\n');
}

async function callClaude(userText, schema, onProgress) {
  const c = await client();
  const { model } = getState().settings;
  const params = {
    model,
    max_tokens: 64000,
    system: SYSTEM,
    messages: [{ role: 'user', content: userText }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
  };
  // Repli automatique côté serveur si le modèle décline la demande (non proposé pour Haiku).
  if (model !== 'claude-haiku-5-5') {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  const stream = c.beta.messages.stream(params);
  let chars = 0;
  stream.on('text', (delta) => { chars += delta.length; onProgress?.(chars); });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error("L'IA n'a pas pu traiter cette demande. Reformulez vos envies.");
  if (msg.stop_reason === 'max_tokens') throw new Error('Réponse trop longue, essayez un séjour plus court.');
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}

function friendlyError(err) {
  const status = err?.status;
  if (status === 401) return new Error('Clé API invalide. Vérifiez-la dans Réglages.');
  if (status === 429) return new Error("Trop de demandes pour l'instant. Réessayez dans une minute.");
  if (status === 529 || status === 503) return new Error('Service IA surchargé, réessayez dans un instant.');
  if (err?.name === 'APIConnectionError' || err instanceof TypeError) return new Error('Pas de connexion internet.');
  return err instanceof Error ? err : new Error(String(err));
}

/** Génère un itinéraire complet. */
export async function generatePlan(trip, onProgress) {
  if (!hasAI()) return offlinePlan(trip);
  try {
    const plan = await callClaude(
      `Propose un itinéraire complet de ${trip.days} jours avec activités pour ce voyage :\n${tripBrief(trip)}`,
      planSchema, onProgress);
    return { ...plan, source: 'ai' };
  } catch (e) { throw friendlyError(e); }
}

/** Ajuste tout l'itinéraire selon une demande libre de l'utilisateur. */
export async function refinePlan(trip, request, onProgress) {
  if (!hasAI()) throw new Error("Ajoutez une clé API dans Réglages pour discuter avec l'IA. Vous pouvez modifier l'itinéraire à la main en attendant.");
  try {
    const current = JSON.stringify({ summary: trip.plan.summary, days: trip.plan.days, tips: trip.plan.tips });
    const plan = await callClaude(
      `Voici un voyage et son itinéraire actuel (que l'utilisateur a peut-être déjà modifié à la main).\n${tripBrief(trip)}\n\nItinéraire actuel (JSON) :\n${current}\n\nModifie l'itinéraire selon cette demande, en gardant ce qui n'est pas concerné : « ${request} ». Renvoie l'itinéraire complet de ${trip.days} jours.`,
      planSchema, onProgress);
    return { ...plan, source: 'ai' };
  } catch (e) { throw friendlyError(e); }
}

/** Régénère une seule journée. */
export async function regenerateDay(trip, index, request, onProgress) {
  if (!hasAI()) throw new Error("Ajoutez une clé API dans Réglages pour régénérer une journée avec l'IA.");
  try {
    const others = trip.plan.days.filter((_, i) => i !== index).map((d) => `Jour ${d.day} (${d.location}) : ${d.activities.map((a) => a.name).join(', ')}`).join('\n');
    const day = await callClaude(
      `${tripBrief(trip)}\n\nAutres jours déjà prévus (à ne pas répéter) :\n${others}\n\nPropose une nouvelle version du jour ${index + 1} (actuellement : ${JSON.stringify(trip.plan.days[index])}).${request ? ` Demande de l'utilisateur : « ${request} ».` : ' Propose des activités différentes.'} Reste cohérent avec le budget global.`,
      daySchema, onProgress);
    return { ...day, day: index + 1 };
  } catch (e) { throw friendlyError(e); }
}

// ---------------------------------------------------------------------------
// Itinéraire de secours sans IA : un squelette équilibré que l'utilisateur complète.
const IDEAS = {
  Culture: ['Visite du centre historique', 'Musée principal de la ville', 'Visite guidée à pied', 'Monument emblématique'],
  Nature: ['Randonnée dans un parc naturel', 'Point de vue panoramique', 'Jardin botanique', 'Balade au bord de l\'eau'],
  Gastronomie: ['Marché local et dégustations', 'Cours de cuisine', 'Dîner dans un restaurant typique', 'Tournée street food'],
  Plage: ['Journée plage', 'Snorkeling', 'Coucher de soleil sur la côte'],
  Aventure: ['Activité sportive (kayak, vélo…)', 'Excursion d\'une journée', 'Randonnée sportive'],
  Shopping: ['Quartier commerçant', 'Marché d\'artisanat'],
  'Vie nocturne': ['Bar avec vue', 'Quartier animé le soir'],
  Détente: ['Spa ou hammam', 'Café et lecture dans un parc'],
  Famille: ['Parc d\'attractions ou zoo', 'Activité ludique pour enfants'],
  Photo: ['Spots photo au lever du soleil', 'Quartier coloré à photographier'],
};

function offlinePlan(trip) {
  const interests = trip.interests?.length ? trip.interests : ['Culture', 'Gastronomie', 'Nature'];
  const perDay = Math.max(0, Math.round((trip.budget || 0) / Math.max(1, trip.days)));
  const pool = interests.flatMap((i) => (IDEAS[i] || []).map((n) => [n, i]));
  const days = [];
  for (let d = 0; d < trip.days; d++) {
    const pick = (k) => pool[(d * 2 + k) % pool.length];
    const [a1] = pick(0); const [a2] = pick(1);
    days.push({
      day: d + 1,
      title: d === 0 ? 'Arrivée et découverte' : d === trip.days - 1 ? 'Derniers moments et départ' : `Journée ${d + 1}`,
      location: trip.destination,
      activities: [
        { time: '09:30', name: a1, description: 'À personnaliser : touchez pour modifier.', cost: Math.round(perDay * 0.2), category: 'autre' },
        { time: '12:30', name: 'Déjeuner local', description: 'Spécialités du coin.', cost: Math.round(perDay * 0.15), category: 'gastronomie' },
        { time: '15:00', name: a2, description: 'À personnaliser : touchez pour modifier.', cost: Math.round(perDay * 0.15), category: 'autre' },
        { time: '20:00', name: 'Dîner', description: '', cost: Math.round(perDay * 0.15), category: 'gastronomie' },
        { time: '22:00', name: 'Hébergement', description: 'Nuit sur place.', cost: Math.round(perDay * 0.35), category: 'hebergement' },
      ],
    });
  }
  return {
    summary: `Itinéraire de base pour ${trip.destination} (généré sans IA). Ajoutez une clé API dans Réglages pour des suggestions personnalisées, ou modifiez chaque activité à la main.`,
    days,
    tips: ['Vérifiez les formalités d\'entrée (passeport, visa) avant de partir.', 'Gardez 10 % du budget pour les imprévus.'],
    source: 'offline',
  };
}
