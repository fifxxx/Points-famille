# Marque-points de la famille

Application de comptage de points (Yams, Skyjo, Skip-Bo, Mille Bornes), installable comme une app sur Android et iPhone, synchronisée en temps réel via Firebase, hébergée sur Netlify.

## 1. Créer le projet Firebase (gratuit)

1. Va sur https://console.firebase.google.com et crée un projet.
2. Dans le projet, clique sur l'icône **Web** (`</>`) pour ajouter une application web, donne-lui un nom (ex. "Marque-points"). Ne coche pas Firebase Hosting (on utilise Netlify).
3. Firebase t'affiche un objet `firebaseConfig`. Copie ses valeurs dans le fichier `src/firebase.js` du projet, à la place de `"REMPLACE_MOI"`.
4. Dans le menu de gauche, va sur **Firestore Database** > **Créer une base de données** (choisis une région proche, ex. `eur3`).
5. Dans l'onglet **Règles** de Firestore, colle le contenu du fichier `firestore.rules` fourni, puis publie.

## 2. Tester en local (optionnel mais recommandé)

Il faut [Node.js](https://nodejs.org) installé sur ton ordinateur.

```bash
npm install
npm run dev
```

Ouvre l'adresse affichée (ex. `http://localhost:5173`) dans ton navigateur.

## 3. Déployer sur Netlify

**Option la plus simple (sans ligne de commande) :**
1. Lance `npm run build` — cela crée un dossier `dist/`.
2. Va sur https://app.netlify.com, crée un compte gratuit.
3. Glisse-dépose le dossier `dist/` dans la zone "Deploy manually" de Netlify.
4. Netlify te donne une adresse du type `https://ton-nom.netlify.app`.

**Option avec GitHub (mises à jour automatiques) :**
1. Mets le projet sur un dépôt GitHub.
2. Sur Netlify, "Add new site" > "Import an existing project" > choisis ton dépôt.
3. Build command : `npm run build` — Publish directory : `dist` (déjà préconfiguré dans `netlify.toml`).

## 4. Installer l'application sur les téléphones

Une fois le site en ligne, ouvre l'adresse Netlify sur chaque téléphone :

- **iPhone (Safari)** : bouton Partager (carré avec flèche) → **Sur l'écran d'accueil**.
- **Android (Chrome)** : menu ⋮ → **Installer l'application** (ou bannière automatique proposée par Chrome).

L'icône 🏆 apparaît alors sur l'écran d'accueil comme une vraie application, sans barre d'adresse.

## 5. Synchronisation avec ton épouse

Toute personne qui ouvre la même adresse (même app installée) lit et écrit dans le même document Firestore : les scores se mettent à jour en temps réel des deux côtés, sans repasser par Claude. Ne partage l'adresse de l'app qu'en privé, car les règles Firestore fournies sont ouvertes à quiconque connaît l'adresse du projet.

## Icône de l'application

Une icône (trophée doré sur fond vert billard) est déjà générée dans `public/icons/` à toutes les tailles nécessaires (192, 512, icône adaptative Android, icône Apple). Tu peux la remplacer par tes propres fichiers PNG en gardant les mêmes noms si tu préfères une autre icône.
