<p align="center"><img src="docs/icons/logo.svg" alt="Globetrotter" width="420"></p>

# Globetrotter

Application mobile (web app installable) pour colorier sa carte du monde et préparer ses voyages.

## Fonctionnalités

**🗺️ Carte**
- Carte du monde interactive (zoom, déplacement au doigt) : pays **visités** (vert), **envies** (orange) et autres (gris).
- Touchez un pays pour choisir son statut, ou utilisez le **mode rapide** (« ✅ Visité », « ⭐ Envie », « ✖ Effacer ») pour colorier plusieurs pays à la suite.
- Recherche de pays, statistiques (% du monde, par continent).
- « Listes » : onglets Visités / Envies / Autres pays, avec filtre et boutons « ✅ Fait », « ⭐ Envie », « Retirer » pour classer chaque pays en un geste.

**🧳 Mes voyages**
- **Futurs** : destination, budget, durée, nombre de voyageurs, envies et rythme → l'app propose un itinéraire jour par jour avec activités, horaires et coûts estimés.
  - **Gratuit pour tous, sans IA ni compte** : le planificateur intégré (`docs/js/planner.js`) s'appuie sur une base de plus de 600 lieux réels dans 53 pays (`docs/js/places-*.js`), choisit les villes, le niveau d'hébergement selon le budget, les activités selon les envies et le rythme, et respecte le budget.
  - **Optionnel** : avec une clé API Anthropic dans Réglages, l'IA Claude prend le relais pour des propositions sur mesure partout dans le monde.
  - Tout est modifiable : modifier / supprimer / déplacer une activité, ajouter une activité ou une journée.
  - « Ajuster l'itinéraire » : « moins cher », « plus de nature », « rythme plus calme », « adapté aux enfants »… (avec l'IA, toute demande en langage naturel). Bouton « Annuler » pour revenir en arrière.
  - « Autre proposition » pour régénérer une seule journée.
  - Suivi du budget (coût estimé vs budget).
  - « Voyage terminé » le transforme en voyage passé.
- **Passés** : nom, pays, date, durée, **parcours** (étapes dans l'ordre avec nombre de nuits), **note sur 5 étoiles** et souvenirs. Les pays sont automatiquement cochés sur la carte.
- **Villes suggérées** : dans les deux formulaires, l'app propose les villes des pays choisis (puces à toucher + autocomplétion). Liste générée par `npm run build:cities` (GeoNames via `all-the-cities`, noms français pour les grandes villes).

**⚙️ Réglages** : clé API, choix du modèle, export / import des données (sauvegarde), installation sur l'écran d'accueil.

## Confidentialité

Aucune base de données ni serveur : toutes les données restent dans le navigateur du téléphone (localStorage).
La clé API Anthropic est stockée uniquement sur l'appareil et n'est envoyée qu'à `api.anthropic.com`.
Sans clé, tout fonctionne avec le planificateur gratuit intégré, même hors-ligne.

## Ajouter une destination

Ajoutez une entrée dans `docs/js/places-europe.js` ou `docs/js/places-world.js` (code pays ISO à 2 lettres) : coût moyen d'un repas, d'une nuit, d'un trajet, spécialités, conseils, puis les villes avec leurs lieux `[nom, catégories, coût par personne, description]`.

## Mise en ligne avec GitHub Pages

Le site est entièrement statique et se trouve dans le dossier `docs/`.

1. Sur GitHub : **Settings → Pages**.
2. *Source* : **Deploy from a branch**, branche **main**, dossier **/docs**, puis **Save**.
3. Après 1 à 2 minutes, l'app est disponible sur `https://<votre-pseudo>.github.io/<nom-du-depot>/`.
4. Sur le téléphone, ouvrez ce lien puis « Ajouter à l'écran d'accueil ».

## Publier une mise à jour

Avant chaque publication, changez le numéro de version :

```bash
npm run bump
```

Cela met à jour `docs/version.json`, `APP_VERSION` dans `docs/js/app.js` et le cache du service worker.
Les utilisateurs (y compris ceux qui ont installé l'app sur l'écran d'accueil) verront alors
« ✨ Nouvelle version disponible — Mettre à jour » en revenant sur l'app.

## Développement

```bash
npm install
npm run build:data   # régénère docs/data/world-50m.json (frontières + noms en français)
npm run build:sdk    # régénère docs/vendor/anthropic.mjs (SDK Anthropic pour le navigateur)
python3 -m http.server -d docs 8000
```

Frontières : Natural Earth (domaine public) via `world-atlas`. Carte : Leaflet.
