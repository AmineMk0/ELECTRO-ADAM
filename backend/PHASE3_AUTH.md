# ELECTRO ADAM — Authentification Admin, phase 3

> Archive de l'état initial de la phase 3. La configuration MySQL et les migrations
> ont depuis été finalisées. Voir [AUTH_FINALIZATION_REPORT.md](AUTH_FINALIZATION_REPORT.md)
> pour l'état courant et les tests HTTP/React réellement reliés à MariaDB.

## État et limite actuelle

Le code d'authentification est implémenté et testé de manière isolée.
La mise en service sur MySQL n'est pas terminée : `backend/.env` ne contient
toujours ni connexion MySQL ni utilisateur renseigné. Aucun identifiant n'a été
deviné. Une demande d'informations est en attente.

La phase 2 n'avait préparé que `.env.example` : elle n'avait pas validé une
connexion Laravel/MySQL ni créé la base. Ne pas confondre ces deux états.
La dernière vérification du serveur local avait confirmé MySQL 9.1.0 sur
127.0.0.1:3306. Aucun mot de passe n'est reproduit dans cette documentation.

## Endpoints

| Méthode | URL | Protection |
| --- | --- | --- |
| GET | /sanctum/csrf-cookie | Initialisation CSRF/session, origine CORS exacte |
| POST | /api/v1/admin/login | Session SPA, CSRF, validation, limite par email/IP et par IP, rôle admin |
| GET | /api/v1/admin/me | Session SPA, auth:sanctum, rôle admin |
| POST | /api/v1/admin/logout | Session SPA, CSRF, auth:sanctum, rôle admin |

Sanctum 4.3.3 est utilisé avec le guard `web`. Les endpoints Admin n'acceptent
pas de Bearer token et aucune table `personal_access_tokens` n'est nécessaire.
Aucun endpoint d'inscription ou de connexion client n'est créé.

Login régénère la session. Logout invalide la session, supprime l'authentification
et renouvelle le jeton CSRF. Les réponses d'identité ne contiennent ni mot de passe,
ni hash, ni token. Les refus d'identifiants et de rôle lors du Login renvoient
le même message générique. Les requêtes de Login sont limitées à 5/minute pour
un couple email/IP et 30/minute par IP.

Les cookies de session sont chiffrés et HttpOnly ; XSRF-TOKEN est volontairement
lisible par React pour l'en-tête X-XSRF-TOKEN. Les requêtes utilisent les cookies,
sans stocker de mot de passe ni de token d'authentification dans localStorage.

## Migrations préparées et impact

Migrations exécutées sur MySQL : **aucune**. Aucune donnée réelle modifiée et
aucun administrateur réel créé.

La migration Laravel d'origine `0001_01_01_000000_create_users_table.php` est
réutilisée sans duplication. Elle crée `users`, `password_reset_tokens` et
`sessions`. La nouvelle migration
`2026_11_06_000001_add_role_to_users_table.php` ajoute `role` et son index à users,
avec `user` comme valeur par défaut : aucun compte existant ne devient Admin.
Seule la création explicite du premier administrateur attribue `admin`.

Après fourniture des identifiants MySQL, vérifier par lecture : connexion PDO,
base sélectionnée `electro_adam`, tables existantes, historique `migrations` et
colonnes de `users`. Réutiliser la base si elle existe ; ne pas supprimer de données.
Si une table ou une colonne existe déjà sans historique correspondant, examiner
la situation avant toute migration plutôt que forcer ou dupliquer.

Si la base est vide et l'impact confirmé, les seuls chemins à exécuter sont :

```powershell
php artisan migrate --path=database/migrations/0001_01_01_000000_create_users_table.php
php artisan migrate --path=database/migrations/2026_11_06_000001_add_role_to_users_table.php
```

Si la migration users est déjà appliquée, exécuter uniquement celle du rôle après
vérification. Ne pas lancer toutes les migrations : cache/jobs ne sont pas requis
par cette phase, le cache et les sessions utilisent des fichiers.
Aucun `migrate:fresh`, `db:wipe`, rollback ou seeder général n'est nécessaire.

## Premier administrateur, après migration MySQL

Depuis `backend/`, dans un terminal interactif :

```powershell
php artisan admin:create
```

La commande demande le nom, l'email, un mot de passe masqué et sa confirmation.
Elle n'autorise pas de repli vers une saisie visible si le terminal ne sait pas
masquer le mot de passe. Politique : au moins 12 caractères, majuscules et
minuscules, chiffre et symbole ; maximum 72 octets UTF-8 pour éviter la troncature
bcrypt. Le cast `hashed` existant du modèle User utilise le hasher Laravel.

La commande ne propose aucun mot de passe connu. Elle refuse de remplacer un
email existant ou de créer le premier compte si un Admin existe déjà. Elle ne
réinitialise jamais un mot de passe existant. Aucun mot de passe en argument CLI.

Alternative automatisée : injecter ADMIN_INITIAL_NAME, ADMIN_INITIAL_EMAIL et
ADMIN_INITIAL_PASSWORD via un environnement de processus sécurisé, puis :

```powershell
php artisan db:seed --class=AdminSeeder
```

Le Seeder n'a aucune valeur par défaut et réutilise les mêmes validations.
Éviter de saisir un secret en clair dans l'historique du shell. Si les valeurs
sont fournies par le `.env` local, le cache de configuration doit être absent
pour que Laravel charge ce fichier ; préférer la commande interactive ou les
variables réellement injectées au processus. Retirer les secrets après usage.
DatabaseSeeder ne crée plus le compte de test du squelette et reste volontairement vide.

## Configuration locale et préparation HTTPS

`backend/.env` conserve ses secrets existants. Seuls les paramètres de session
SPA ont été ajoutés. Les paramètres DB attendent la réponse de l'utilisateur.
`.env.example` expose uniquement les noms et des valeurs locales non sensibles.

- React : http://127.0.0.1:5173 ou http://127.0.0.1:5190.
- Laravel : http://127.0.0.1:8000.
- `FRONTEND_URL` contient les origines exactes autorisées, séparées par virgules.
- `SANCTUM_STATEFUL_DOMAINS` contient les hôtes avec ports, sans schéma.
- CORS active credentials pour ces origines uniquement, sans joker.
- Cookie local : SameSite=lax, HttpOnly, Secure=false pour HTTP local.
- `.env.local` React : VITE_ADMIN_API_BASE_URL pointe vers Laravel ; l'ancien
  mode preview n'autorise plus d'accès, même si son flag est réactivé.
- Ne pas mélanger localhost et 127.0.0.1 entre les deux applications.

En futur HTTPS : définir les origines HTTPS réelles, les domaines Sanctum,
SESSION_SECURE_COOKIE=true et, si nécessaire, SESSION_DOMAIN pour les
sous-domaines du même domaine racine. Garder APP_DEBUG=false, une clé privée par
environnement et les secrets hors des variables VITE_*. Configurer HTTPS/proxy
sur l'hébergement au moment du déploiement, pas dans cette phase.

## Fichiers de cette phase

Backend :

- composer.json et composer.lock : ajout officiel de Sanctum.
- bootstrap/app.php : pipeline SPA, priorité de contrôle session, alias Admin,
  réponses JSON pour les chemins API.
- config/sanctum.php et config/cors.php : session et origines autorisées.
- routes/api.php : les trois endpoints Admin versionnés.
- app/Http/Controllers/Api/V1/Admin/AuthController.php : Login, identité, Logout.
- app/Http/Middleware/EnsureSpaSession.php et EnsureAdmin.php : protections serveur.
- app/Providers/AppServiceProvider.php : rate limiting.
- database/migrations/2026_11_06_000001_add_role_to_users_table.php : rôle.
- app/Actions/CreateFirstAdmin.php, app/Console/Commands/CreateAdmin.php et
  database/seeders/AdminSeeder.php : création initiale sécurisée.
- database/seeders/DatabaseSeeder.php : aucun compte par défaut.
- database/factories/UserFactory.php : le mot de passe connu du squelette est
  remplacé par une valeur aléatoire ; cette factory n'est pas utilisée pour les Admins.
- .env et .env.example : configuration SPA, variables de création Admin documentées.
- phpunit.xml et tests/Feature/AdminAuthenticationTest.php : isolation et tests.
- README.md et ce rapport : état courant et procédure.

Frontend et tests :

- src/services/adminAuth.js et adminSession.js : nouveaux endpoints ; preview désactivée.
- src/components/admin/AdminRoute.jsx : contrôle de session à chaque route Admin.
- src/App.jsx : protection également des routes Admin inconnues.
- .env.local et .env.example : origine locale Laravel et flag historique désactivé.
- package.json et package-lock.json : jsdom comme dépendance de test uniquement.
- vite.config.js : scan limité à index.html, pour ne pas analyser les sorties Backend.
- tests/adminAuthentication.test.mjs : tests React et transport simulé.
- tests/adminProductAddRender.mjs et productOrder.test.mjs : vérification SSR
  adaptée à l'authentification et sans scan Vite inutile.
- ADMIN_AUTH.md : documentation actualisée.

Le JSX de la page Login, la Navbar, le Footer et les designs Admin n'ont pas été
modifiés. Aucun Backend Produits, Commandes, Catégories, Stock ou Dashboard métier.

## Vérifications réalisées

- `php artisan test --no-ansi` : **15 tests réussis, 108 assertions**.
- Tous les tests de données utilisent une base SQLite `:memory:` forcée par
  phpunit.xml et explicitement vérifiée par les tests. Seules les deux migrations
  ci-dessus sont appliquées dans cette base éphémère ; jamais sur MySQL.
- Tests Laravel : Login Admin, refus d'identifiants incorrects et non Admin,
  refus invité/403, session régénérée, Logout et rejeu d'ancien cookie refusé,
  CSRF réellement activé pour son test, validation JSON, 429, CORS, cookies,
  refus des Bearer, création initiale hachée sans écrasement ni compte par défaut.
- `node --test tests/*.test.mjs` : **48 tests réussis**, dont 6 tests React
  d'authentification avec transport simulé. Chargement, erreurs, redirections,
  refus des routes privées, Logout, site public et absence de lien Login vérifiés.
- `node tests/adminProductAddRender.mjs` : structure des pages existantes et
  layout inchangé vérifiés ; l'application ne rend pas de formulaire protégé
  avant validation de session.
- Compilation React réussie : 1 768 modules ; sortie dans le dossier ignoré
  backend/storage/app/frontend-check, sans écraser le dist existant.
- Contrôles HTTP réels sur Laravel : CSRF 204 ; cookie de session HttpOnly et
  cookie XSRF lisible ; origine CORS exacte ; GET me invité 401 ; POST Login et
  Logout sans jeton CSRF 419. Aucun accès aux données MySQL pendant ces contrôles.
- Composer : validation stricte réussie ; installation de Sanctum et audit sans
  avis de vulnérabilité. npm install : audit sans vulnérabilité signalée.

Les tests React simulent les réponses d'authentification ; ils ne constituent
pas une validation du Login contre MySQL réel. Aucun contrôle visuel navigateur
n'a été effectué. Les tests Laravel couvrent l'authentification réelle dans leur
base isolée. La validation sur electro_adam attend les identifiants MySQL.

## Travail restant dans cette phase

Obtenir le compte MySQL autorisé, vérifier/réutiliser ou préparer electro_adam,
examiner l'impact des migrations et appliquer uniquement celles requises.
Créer ensuite le premier administrateur avec les identifiants choisis par
l'utilisateur et valider Login/Logout sur MySQL réel. Aucun développement de
fonctionnalité métier supplémentaire n'est commencé.
