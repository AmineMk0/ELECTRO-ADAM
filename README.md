# Electro Adam Store

Boutique en arabe (RTL) : React, Vite et Tailwind CSS, avec une API Laravel pour le catalogue, les commandes et l'administration.

## Frontend

Node.js 22.12+ ou 20.19+ requis.

1. Installer les dépendances avec `npm install`.
2. Copier `.env.example` vers `.env` si le fichier n'existe pas.
3. Configurer `VITE_ADMIN_API_BASE_URL` et, si nécessaire, `VITE_WHATSAPP_NUMBER`.
4. Démarrer avec `npm run dev`.

Sur PowerShell, utiliser `npm.cmd` si les scripts sont désactivés.
Compilation : `npm run build`. Prévisualisation : `npm run preview`.

## Organisation

- `src/` : interface, pages et images importées.
- `public/` : images publiques et police arabe pour les exports PDF.
- `backend/` : API Laravel, migrations, stockage et configuration.

Voir [backend/README.md](backend/README.md), [ADMIN_AUTH.md](ADMIN_AUTH.md) et [DEPLOYMENT.md](DEPLOYMENT.md).

Les tests automatisés et les rapports historiques ont été retirés du projet. Ils restent disponibles dans l'historique Git. Le dossier local `desin/` est ignoré ; les images nécessaires au site sont dans `src/assets/`.
