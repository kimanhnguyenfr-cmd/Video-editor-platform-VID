# VID — Backend

Backend minimal mais fonctionnel pour la plateforme **VID** : comptes utilisateurs,
gestion des modèles (templates) uploadés par l'administrateur, conversion
des exports vidéo (WebM → MP4), et capture basique des leads (essais gratuits,
inscriptions, intérêt pour un plan tarifaire).

## Structure du projet

```
vid-backend/
├── src/
│   ├── server.js          # Point d'entrée : middleware, fichiers statiques, montage des routes
│   ├── config/
│   │   └── index.js       # Toutes les variables d'environnement lues et documentées à un seul endroit
│   ├── routes/
│   │   ├── index.js       # Monte toutes les routes ci-dessous sous /api
│   │   ├── auth.js        # Inscription / connexion / connexion Google
│   │   ├── trial.js       # Essai gratuit 7 jours par code email
│   │   ├── templates.js   # CRUD des modèles (templates)
│   │   ├── exports.js     # Réception d'export .webm + conversion MP4
│   │   ├── analyzeHighlights.js
│   │   └── leads.js       # NOUVEAU — capture d'intérêt pour un plan tarifaire
│   ├── middleware/
│   │   └── auth.js        # Vérification du JWT sur les routes protégées
│   ├── services/
│   │   ├── email.js       # Envoi du code de vérification (essai gratuit)
│   │   ├── ffmpeg.js       # Conversion vidéo
│   │   ├── autoclip.js    # Détection de moments forts (silence)
│   │   └── csvLog.js      # NOUVEAU — utilitaire d'écriture CSV (base du "fichier Excel" de leads)
│   ├── db/
│   │   ├── pool.js        # Connexion PostgreSQL (déplacé depuis src/db.js)
│   │   └── migrate.js     # Applique db/schema.sql
│   └── utils/
│       └── jwt.js
├── db/
│   └── schema.sql         # Schéma PostgreSQL (table users, etc.)
├── storage/                # Fichiers générés à l'exécution (voir ci-dessous)
│   ├── templates/         # Miniatures de modèles uploadées
│   ├── exports/           # Vidéos exportées (.webm reçus + .mp4 générés)
│   ├── tmp-analyze/        # Fichiers temporaires pour l'analyse de moments forts
│   └── leads/              # NOUVEAU — signups.csv, plan-interest.csv (ouvrables dans Excel)
├── .env.example
├── docker-compose.yml
└── Dockerfile
```

**Pour un développeur qui reprend ce projet :** commencez par `src/server.js` (très court,
juste le branchement), puis `src/config/index.js` (toutes les variables d'environnement
au même endroit), puis `src/routes/index.js` qui liste toutes les routes disponibles.

## Capture de leads (base pour les abonnements/paiements)

Deux fichiers CSV sont créés automatiquement dans `storage/leads/` (ouvrables directement
dans Excel/Google Sheets) :

- **`signups.csv`** — rempli automatiquement à chaque inscription (essai gratuit ou compte classique) : `timestamp, email, source`
- **`plan-interest.csv`** — rempli quand quelqu'un clique sur un bouton de plan tarifaire sur la page Pricing du frontend (`POST /api/leads/plan-interest`) : `timestamp, email, plan, source, note`

⚠️ Ceci **n'est pas** un système de paiement — c'est uniquement la première brique pour
savoir qui s'est inscrit / qui s'intéresse à quel plan, avant qu'un vrai fournisseur de
paiement (Stripe, Paddle...) soit branché. Prochaines étapes suggérées pour un développeur :

1. Remplacer `csvLog.js` par une vraie table `leads` dans PostgreSQL si le volume grandit (évite les problèmes d'écriture concurrente sur un fichier plat).
2. Brancher un vrai fournisseur de paiement (Stripe Checkout est le plus rapide à mettre en place) sur les boutons de plan.
3. Si un vrai fichier `.xlsx` (feuilles multiples, mise en forme) est nécessaire plutôt qu'un `.csv`, utiliser le package npm `exceljs`.

## Ce qui est déjà implémenté et testé

- **Auth** : `POST /api/auth/register`, `POST /api/auth/login` (JWT + bcrypt)
- **Templates** :
  - `GET /api/templates?category=interview` — lister les modèles publiés
  - `GET /api/templates/:id` — détail d'un modèle
  - `POST /api/templates` *(admin)* — créer un modèle : miniature (fichier) + `layers` (JSON décrivant les calques éditables par ratio)
  - `DELETE /api/templates/:id` *(admin)*
- **Exports** :
  - `POST /api/exports` — reçoit le `.webm` généré par l'éditeur navigateur (`../frontend/index.html`), lance la conversion FFmpeg en tâche de fond
  - `GET /api/exports/:id` — statut (`queued` / `processing` / `done` / `failed`)
  - `GET /api/exports/:id/download` — télécharge le `.mp4` final
- La commande FFmpeg utilisée (`libx264` + `aac` + `faststart`) a été **testée manuellement** et convertit correctement un fichier WebM en MP4 lisible.

## Ce qui reste à faire avant la production

- **Stockage fichiers** : actuellement sur disque local (`./storage`). En production, remplacer par S3 / Cloudflare R2 pour supporter plusieurs instances serveur.
- **File d'attente de rendu** : le traitement FFmpeg tourne en asynchrone dans le même process Node. Pour supporter plusieurs exports simultanés à l'échelle, migrer vers une vraie queue (BullMQ + Redis) avec des workers séparés.
- **Progression réelle de l'export** : `progress` est mis à jour de façon basique. Pour un vrai pourcentage, utiliser `ffprobe` sur le fichier source pour connaître la durée totale et comparer au temps encodé (le service `ffmpeg.js` expose déjà un callback de progression).
- **Sécurité upload** : ajouter une limite de taille stricte (`MAX_UPLOAD_SIZE_MB`), une validation de type MIME, et un antivirus/scan si besoin.
- **Multi-tenant / charte graphique** : les colonnes `brand_colors` et `brand_fonts` sur `users` sont prêtes à être branchées à l'éditeur pour pré-remplir les couleurs/polices de l'entreprise de l'utilisateur.

## Démarrage rapide (avec Docker)

```bash
docker compose up --build
```

Cela lance PostgreSQL + l'API sur `http://localhost:4000`. Au premier démarrage,
appliquer le schéma :

```bash
docker compose exec api node src/db/migrate.js
```

## Démarrage sans Docker

```bash
npm install
cp .env.example .env   # ajuster DATABASE_URL vers votre Postgres local
npm run migrate
npm run dev
```

## Comment ça se branche au prototype frontend (`../frontend/`)

Aujourd'hui l'éditeur exporte directement un `.webm` téléchargé côté navigateur.
Prochaine étape d'intégration :

1. Après l'enregistrement `MediaRecorder`, au lieu de déclencher un téléchargement, envoyer le `Blob` en `multipart/form-data` vers `POST /api/exports`.
2. Faire du polling sur `GET /api/exports/:id` toutes les 1-2 secondes jusqu'à `status: "done"`.
3. Rediriger vers `GET /api/exports/:id/download` pour récupérer le MP4 final.
4. Pour les templates : au chargement de l'éditeur, appeler `GET /api/templates` et générer dynamiquement les cartes de modèles (au lieu des 3 modèles codés en dur actuellement).
