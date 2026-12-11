# 🌍 Globetrotter

Application mobile (web app installable) pour colorier sa carte du monde et préparer ses voyages.

## Fonctionnalités

**🗺️ Carte**
- Carte du monde interactive (zoom, déplacement au doigt) : pays **visités** (vert), **envies** (orange) et autres (gris).
- Touchez un pays pour choisir son statut, ou utilisez le **mode rapide** (« ✅ Visité », « ⭐ Envie », « ✖ Effacer ») pour colorier plusieurs pays à la suite.
- Recherche de pays, statistiques (% du monde, par continent) et listes.

**🧳 Mes voyages**
- **Futurs** : destination, budget, durée, nombre de voyageurs, envies et rythme → l'IA (Claude) propose un itinéraire jour par jour avec activités, horaires et coûts estimés.
  - Tout est modifiable : modifier / supprimer / déplacer une activité, ajouter une activité ou une journée.
  - « Ajuster avec l'IA » : demandez en langage naturel (« moins cher », « plus de nature », « remplace le jour 3 par… »). Bouton « Annuler » pour revenir en arrière.
  - « Autre proposition » pour régénérer une seule journée.
  - Suivi du budget (coût estimé vs budget).
  - « Voyage terminé » le transforme en voyage passé.
- **Passés** : nom, pays, date, durée, **parcours** (étapes dans l'ordre avec nombre de nuits), **note sur 5 étoiles** et souvenirs. Les pays sont automatiquement cochés sur la carte.

**⚙️ Réglages** : clé API, choix du modèle, export / import des données (sauvegarde), installation sur l'écran d'accueil.

## Confidentialité

Aucune base de données ni serveur : toutes les données restent dans le navigateur du téléphone (localStorage).
La clé API Anthropic est stockée uniquement sur l'appareil et n'est envoyée qu'à `api.anthropic.com`.
Sans clé, l'application crée un itinéraire de base hors-ligne, modifiable à la main.

## Mise en ligne avec GitHub Pages

Le site est entièrement statique et se trouve dans le dossier `docs/`.

1. Sur GitHub : **Settings → Pages**.
2. *Source* : **Deploy from a branch**, branche **main**, dossier **/docs**, puis **Save**.
3. Après 1 à 2 minutes, l'app est disponible sur `https://<votre-pseudo>.github.io/<nom-du-depot>/`.
4. Sur le téléphone, ouvrez ce lien puis « Ajouter à l'écran d'accueil ».

## Développement

```bash
npm install
npm run build:data   # régénère docs/data/world-50m.json (frontières + noms en français)
npm run build:sdk    # régénère docs/vendor/anthropic.mjs (SDK Anthropic pour le navigateur)
python3 -m http.server -d docs 8000
```

Frontières : Natural Earth (domaine public) via `world-atlas`. Carte : Leaflet.
