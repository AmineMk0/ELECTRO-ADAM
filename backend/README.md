# Backend ELECTRO ADAM

API Laravel 12 (PHP 8.2+) utilisée par le frontend React situé à la racine. Elle gère l'authentification administrateur, le catalogue, les commandes, les stocks, les rapports, les paramètres et le suivi Meta.

## Installation locale

Depuis `backend/` :

1. Exécuter `composer install`.
2. Copier `.env.example` vers `.env` uniquement si ce dernier n'existe pas.
3. Configurer la connexion MariaDB/MySQL dans `.env`.
4. Pour une nouvelle installation uniquement, exécuter `php artisan key:generate`.
5. Appliquer les migrations avec `php artisan migrate`.
6. Créer le premier administrateur avec `php artisan admin:create`.
7. Démarrer avec `php artisan serve --host=127.0.0.1 --port=8000`.

Utiliser le même hôte pour React et Laravel (par exemple `127.0.0.1`). Configurer `FRONTEND_URL` et `SANCTUM_STATEFUL_DOMAINS` selon les origines utilisées, et `VITE_ADMIN_API_BASE_URL` cété frontend.

Conserver `app/`, `bootstrap/`, `config/`, `database/`, `public/`, `resources/`, `routes/` et `storage/` : ils servent au code, au démarrage, aux migrations, à la page Laravel et au stockage. Le frontend principal se compile depuis la racine du dépôt avec `npm run build`.

## Vérification et hébergement

`php artisan route:list` vérifie le chargement des routes. `composer validate` vérifie le manifeste. Les tests automatisés et les anciens rapports ont été retirés ; ils restent dans l'historique Git.

Le serveur web doit exposer uniquement `backend/public`. Les fichiers `.env`, clés, bases locales et dépendances sont exclus de Git. Les informations d'authentification sont dans [ADMIN_AUTH.md](../ADMIN_AUTH.md).
