# Authentification administrateur

Les pages `/admin/*` utilisent une session Laravel Sanctum ; `/admin/login` reste accessible sans connexion. Le frontend doit utiliser la même origine d'hôte que le backend en développement.

## Configuration

- Frontend : `VITE_ADMIN_API_BASE_URL=http://127.0.0.1:8000`.
- Backend : renseigner `FRONTEND_URL` et `SANCTUM_STATEFUL_DOMAINS` pour les origines utilisées.
- Après un changement de configuration Laravel : `php artisan config:clear`.

## Premier compte

Après configuration de la base et application des migrations, lancer `php artisan admin:create` depuis `backend/`. La commande demande le nom, l'email et un mot de passe masqué avec confirmation. Si un administrateur existe déjà, elle ne modifie pas son compte.

Le mot de passe exige au moins 12 caractères avec majuscule, minuscule, chiffre et symbole, et au plus 72 octets UTF-8. Aucun identifiant par défaut n'est fourni.

Pour une initialisation automatisée, `AdminSeeder` utilise `ADMIN_INITIAL_NAME`, `ADMIN_INITIAL_EMAIL` et `ADMIN_INITIAL_PASSWORD` injectés dans l'environnement. Lancer explicitement `php artisan db:seed --class=AdminSeeder`, puis retirer ces variables sensibles.

## Session

- `GET /sanctum/csrf-cookie` initialise le cookie CSRF.
- `POST /api/v1/admin/login` ouvre la session.
- `GET /api/v1/admin/me` vérifie l'identité et le rôle administrateur.
- `POST /api/v1/admin/logout` invalide la session.

Le frontend utilise les cookies avec `credentials: include` et le jeton CSRF ; les mots de passe et jetons de session ne sont pas stockés dans localStorage.

En HTTPS, adapter les domaines et activer `SESSION_SECURE_COOKIE=true` avec `APP_DEBUG=false`. Ne jamais publier de secrets dans des variables `VITE_*`.

Les tests et rapports historiques ont été retirés du projet ; ils restent récupérables dans l'historique Git.
