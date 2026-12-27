# ELECTRO ADAM — finalisation de l'authentification Admin

## Résultat technique

La connexion existante à MariaDB XAMPP, base electro_adam sur 127.0.0.1:3307,
est conservée. Aucun paramètre MySQL ni fichier .env n'a été modifié pendant
cette intervention. Laravel 12.71.0 et Sanctum 4.3.3 sont réutilisés.

Les migrations d'authentification sont appliquées et le parcours React → API
Laravel → MariaDB est validé avec des comptes dans une base de test séparée.
Le serveur Laravel local a été démarré sur http://127.0.0.1:8000.

La saisie du compte personnel est réservée à l'utilisateur dans une fenêtre
PowerShell interactive ouverte avec `php artisan admin:create`. Au dernier
contrôle, la base réelle contenait encore 0 utilisateur et 0 Admin : ne pas
confondre les comptes de test avec le compte personnel à saisir localement.

## Migrations réellement exécutées

```powershell
php artisan migrate --path=database/migrations/0001_01_01_000000_create_users_table.php --path=database/migrations/2026_11_06_000001_add_role_to_users_table.php --no-interaction --no-ansi
```

Les deux migrations sont enregistrées en batch 1. Les tables réelles sont :
`migrations`, `users`, `password_reset_tokens`, `sessions`. La colonne users.role
et l'index unique de users.email sont présents. Les utilisateurs ordinaires
reçoivent le rôle user ; seul le processus explicite de création initiale attribue admin.

Aucune migration cache/jobs, aucune table de produits, catégories ou commandes,
aucune table de tokens API, aucun migrate:fresh, db:wipe ou rollback.

## Incident MariaDB et préservation

La première tentative de création de users a rencontré un blocage interne
InnoDB : sémaphores en attente pendant plusieurs minutes, état Creating table.
Un arrêt gracieux a été accepté, mais le processus est resté bloqué sur ibdata1.
Après autorisation, seul ce processus XAMPP a été arrêté ; le dossier de données
a été copié avant redémarrage, sans supprimer ni réinitialiser de fichier.

Copie locale conservée, ignorée par Git :
`storage/app/private/mariadb-preservation-20261106-223746/data`.

La récupération InnoDB a rendu users accessible, mais sa migration n'était pas
encore enregistrée. La migration existante a été adaptée pour reprendre sans
recréer users, préserver les lignes, vérifier les colonnes attendues et restaurer
l'index unique email s'il manque. Les tables natives restantes ne sont créées
que si elles n'existent pas. La reprise a réussi ; aucune donnée n'a été supprimée.

## Premier Admin sécurisé

Depuis backend, dans un terminal interactif :

```powershell
php artisan admin:create
```

Saisir le nom et l'email, puis le mot de passe masqué et sa confirmation.
Le mot de passe n'apparaît ni dans la ligne de commande, ni dans la conversation,
ni dans ce rapport. Aucun mot de passe ou email par défaut.

Politique : au moins 12 caractères, majuscule, minuscule, chiffre, symbole,
maximum 72 octets UTF-8 pour bcrypt. Laravel utilise le cast hashed du modèle User.
L'argument du mot de passe est également marqué SensitiveParameter.

La réexécution si un Admin existe retourne un succès sans modifier le compte
ni son mot de passe. Une initialisation sans interaction ni identifiants est refusée.
Un verrou nommé sur MySQL/MariaDB sérialise les créations initiales concurrentes.
Un email existant n'est pas réattribué ou promu automatiquement.

AdminSeeder reste disponible pour une injection sécurisée de variables de
processus, sans valeurs par défaut. Il n'a pas été exécuté sur la base réelle.

## API et protections réutilisées

| Endpoint | Protection |
| --- | --- |
| GET /sanctum/csrf-cookie | Session et initialisation CSRF |
| POST /api/v1/admin/login | Session SPA, CSRF, validation, rôle admin, rate limiting |
| GET /api/v1/admin/me | Session SPA, auth:sanctum, middleware admin |
| POST /api/v1/admin/logout | Session SPA, CSRF, auth:sanctum, middleware admin |

La session est régénérée au Login et invalidée au Logout. Le jeton CSRF est
renouvelé. Les anciennes sessions ne permettent plus d'accéder à me après Logout.
Les cookies de session sont HttpOnly ; le cookie XSRF-TOKEN est lisible par React
pour l'en-tête X-XSRF-TOKEN. Les jetons Bearer sont refusés sur les endpoints Admin.

CORS est limité aux origines locales 127.0.0.1:5173 et :5190, avec credentials.
Ne pas mélanger localhost et 127.0.0.1. La limitation est de 5 Login/minute par
couple email/IP et 30/minute par IP. Les messages de l'interface restent arabes.

Le Login refuse également les mots de passe de plus de 72 octets afin d'éviter
qu'un suffixe ajouté à un mot de passe bcrypt de 72 octets soit ignoré.

Le JSX, les styles et le design des pages React n'ont pas été modifiés.
Les gardes existantes contrôlent la session à l'entrée et à chaque route Admin ;
l'ancien mode de prévisualisation reste désactivé. Aucun lien Login public ajouté.

## Tests et résultats réels

### Tests Laravel

`php artisan test --no-ansi` : **20 tests réussis, 154 assertions**.
Ils utilisent exclusivement SQLite en mémoire, indépendamment de la base réelle.
Ils couvrent les identifiants, rôles, sessions, CSRF effectif, cookies, CORS,
rate limiting, Logout, rejeu refusé, création initiale, réexécution sans effet,
absence de création sans interaction, limite bcrypt et reprise de migration sans perte de lignes.

### React existant

`node --test tests/adminAuthentication.test.mjs` : **6 tests réussis**.
Gardes de toutes les routes Admin, état de chargement, erreurs arabes,
redirection, Logout et site public sans lien Admin. Ces tests utilisent un transport simulé.

### Parcours réel MariaDB / HTTP / React

`node tests/adminAuthMariaDb.mjs` : **réussi**.

Base isolée créée et conservée sans suppression :
`electro_adam_auth_test_0b67bbabf984`.
Elle contient uniquement les tables d'authentification et des comptes de test
avec identifiants aléatoires, jamais affichés. Aucune identité de test n'a été
insérée dans electro_adam. Les sessions et le cache des tests sont également isolés.

Scénarios réellement vérifiés :

- Création initiale via l'action Laravel et vérification du hash en MariaDB.
- Réexécution de admin:create sans effet sur le compte.
- Login correct HTTP 200, mauvais mot de passe HTTP 401.
- Login d'un utilisateur non Admin refusé ; session dont le rôle est retiré refusée en 403.
- Invité refusé en 401, CSRF absent refusé en 419.
- Cookies et CORS exacts, limitation réellement renvoyée en 429.
- Session persistante entre requêtes HTTP.
- Logout 204, accès suivant 401 et rejeu de l'ancien cookie refusé.
- Composants React réels rendus avec jsdom et connectés au serveur HTTP Laravel
  réel : redirection invité, Login, Dashboard, remontage simulant l'actualisation,
  session conservée puis Logout fonctionnel.

Les réponses API de ce parcours ne sont pas simulées. Le rendu est testé avec
jsdom, sans inspection visuelle dans un navigateur graphique.
Le serveur HTTP de test sur 18080 a été arrêté après le test. Le serveur local
du projet sur 8000 reste disponible pour l'utilisateur.

## Fichiers créés ou modifiés pendant cette intervention

- app/Console/Commands/CreateAdmin.php : réexécution sans effet si Admin existant.
- app/Actions/CreateFirstAdmin.php : argument sensible et verrou de création concurrente.
- app/Http/Controllers/Api/V1/Admin/AuthController.php : refus des mots de passe dépassant la limite bcrypt.
- database/migrations/0001_01_01_000000_create_users_table.php : reprise sûre après interruption.
- tests/Feature/AdminAuthenticationTest.php : nouveaux contrôles de sécurité et de reprise.
- tests/Support/admin-auth-mariadb.php : fixtures limitées à une base de test strictement nommée.
- tests/Support/admin-auth-server.php : serveur HTTP de test avec sessions/cache isolés.
- ../tests/adminAuthMariaDb.mjs : test réel de bout en bout, sans secrets affichés.
- README.md, PHASE3_AUTH.md, ../ADMIN_AUTH.md et ce rapport : état documenté.

Les fichiers privés de préservation, les sessions et les dépendances restent hors Git.
Aucune configuration MySQL, page produit, catégorie ou commande modifiée.
Aucun déploiement effectué.

## Reste à faire par l'utilisateur

Terminer la saisie de son compte personnel dans la fenêtre PowerShell, puis
ouvrir /admin/login depuis le Frontend sur 127.0.0.1. Aucun identifiant ne doit
être envoyé dans cette conversation. Les conditions HTTPS/Secure/CORS de
production restent à définir au déploiement ; aucun serveur de production n'a été configuré.
