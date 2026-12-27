> État actuel : voir [AUTH_FINALIZATION_REPORT.md](AUTH_FINALIZATION_REPORT.md).
> Les migrations d'authentification sont appliquées et le parcours réel MariaDB est testé.
> Le document ci-dessous décrit la Phase 1 historique ; ses limites ne décrivent plus l'état actuel.

# ELECTRO ADAM — Backend Laravel, phase 1

Le Backend est autonome dans ce dossier. Le Frontend React + Tailwind + Vite
reste à la racine du dépôt (`../src`, `../public`, `../package.json`).
Aucun fichier du Frontend n'est nécessaire au démarrage de Laravel.

## Périmètre

- Socle Laravel 12 compatible avec le PHP 8.2 installé.
- Structure Laravel standard ; `routes/api.php` vide, enregistré avec le préfixe
  `/api` et les middlewares API standards, sans Sanctum ni routes métier.
- Route technique native `/up` et page d'accueil Laravel native `/`.
- Aucune base sélectionnée (`DB_CONNECTION` vide), aucun identifiant MySQL,
  aucune migration exécutée, aucun fichier SQLite créé.
- Cache et sessions sur fichiers, sessions chiffrées, queue synchrone,
  courrier en logs, debug désactivé par défaut.
- Aucun Login, aucune connexion avec React, aucun déploiement.

Les fichiers `User`, `UserFactory`, `DatabaseSeeder` et les migrations natives
users/cache/jobs sont uniquement ceux fournis par le squelette officiel.
Ils ne constituent pas des modules implémentés et ne sont pas exécutés.
Faker n'est pas installé à cette phase : ne pas lancer le seeder ou les factories.

## Installation et démarrage local (PowerShell)

Depuis ce dossier :

```powershell
composer.bat install --no-interaction --prefer-dist
# Seulement si .env n'existe pas encore ; ne jamais écraser un environnement existant.
if (-not (Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
php artisan key:generate
php artisan serve --host=127.0.0.1 --port=8000
```

`APP_KEY` doit être générée une seule fois pour chaque nouvel environnement.
Ne pas régénérer une clé existante contenant des données chiffrées.
Le `.env` local est ignoré par Git ; `.env.example` ne contient aucune clé.
Les scripts Composer ne créent aucune base et ne lancent aucune migration.
`composer.bat dev` démarre uniquement Laravel, sans Node, worker ou Frontend.

## Vérification

```powershell
composer.bat validate --strict
composer.bat check-platform-reqs
composer.bat audit
php artisan --version
php artisan about
php artisan route:list --except-vendor
php artisan test
```

Les tests de fondation vérifient `/`, `/up`, l'absence des routes métier et Login,
et l'absence de connexions à une base. Aucun `RefreshDatabase`, `migrate` ou
`db:seed` n'est utilisé.

Pour compiler le Frontend existant sans modifier son dossier `dist`, depuis
la racine du dépôt :

```powershell
npm.cmd run build -- --outDir backend/storage/app/frontend-check
node --test tests/*.test.mjs
```

## Organisation prévue (non implémentée)

Conserver les conventions Laravel et introduire les fichiers seulement lorsque
leur module sera autorisé. Pas de couche Repository ou de système de modules
additionnel à cette étape.

| Module futur | Organisation future |
| --- | --- |
| Authentification Admin | Controllers/Api/V1/Admin, Requests, politiques d'accès ; stratégie d'authentification à décider |
| Produits | Models, Controllers/Api/V1, Requests, Resources, migrations |
| Catégories | Models, Controllers/Api/V1, Requests, Resources, migrations |
| Commandes | Models, Controllers/Api/V1, Requests, Resources ; Services pour les transactions métier si nécessaire |
| Stock | Models et migrations selon le modèle retenu ; opérations transactionnelles |
| Dashboard | Controllers/Api/V1/Admin et agrégations autorisées |

Les chemins de ce tableau sont relatifs à `app/`, sauf les migrations qui
appartiendront à `database/migrations/`. Aucun fichier métier n'est créé.
Le versionnement `/api/v1`, les contrats JSON, CORS et l'authentification seront
définis lors d'une phase suivante, sans ouvrir aujourd'hui d'accès à React.

## Préparation à une future production

Ce socle n'est pas un déploiement de production. Laravel 12 reçoit des correctifs
de sécurité jusqu'au 24 février 2027 selon la politique Laravel ; prévoir une
mise à niveau de PHP puis de Laravel avant mise en production durable.
Le PHP local 8.2.12 est ancien : le mettre à jour séparément avant production.
La sélection de Laravel 12 évite de modifier le PHP global à cette phase.

Lors d'une phase autorisée : configurer MySQL et ses secrets, concevoir le schéma,
valider les contrats API et les droits Admin, puis seulement implémenter les
modules. L'hébergement futur devra exposer uniquement `backend/public`, activer
HTTPS et conserver `APP_DEBUG=false`, avec ses secrets hors Git. Les réglages
de cookies sécurisés, CORS et proxy dépendront des domaines retenus.

Le dossier `vendor` et les sorties temporaires de vérification ne sont pas
versionnés. Le fichier `composer.lock` doit être versionné pour des installations
reproductibles. Aucun package Sanctum, Sail, Pail, Tinker ou starter kit de Login
n'est installé ; les seules dépendances directes sont Laravel et les outils
PHPUnit, Mockery et Collision pour les tests.

---

## Référence du squelette officiel

La documentation générique Laravel ci-dessous est conservée comme référence.
Les instructions spécifiques à ELECTRO ADAM ci-dessus prévalent pour la phase 1.

<p align="center"><a href="https://laravel.com" target="_blank"><img src="https://raw.githubusercontent.com/laravel/art/master/logo-lockup/5%20SVG/2%20CMYK/1%20Full%20Color/laravel-logolockup-cmyk-red.svg" width="400" alt="Laravel Logo"></a></p>

<p align="center">
<a href="https://github.com/laravel/framework/actions"><img src="https://github.com/laravel/framework/workflows/tests/badge.svg" alt="Build Status"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/dt/laravel/framework" alt="Total Downloads"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/v/laravel/framework" alt="Latest Stable Version"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/l/laravel/framework" alt="License"></a>
</p>

## About Laravel

Laravel is a web application framework with expressive, elegant syntax. We believe development must be an enjoyable and creative experience to be truly fulfilling. Laravel takes the pain out of development by easing common tasks used in many web projects, such as:

- [Simple, fast routing engine](https://laravel.com/docs/routing).
- [Powerful dependency injection container](https://laravel.com/docs/container).
- Multiple back-ends for [session](https://laravel.com/docs/session) and [cache](https://laravel.com/docs/cache) storage.
- Expressive, intuitive [database ORM](https://laravel.com/docs/eloquent).
- Database agnostic [schema migrations](https://laravel.com/docs/migrations).
- [Robust background job processing](https://laravel.com/docs/queues).
- [Real-time event broadcasting](https://laravel.com/docs/broadcasting).

Laravel is accessible, powerful, and provides tools required for large, robust applications.

## Learning Laravel

Laravel has the most extensive and thorough [documentation](https://laravel.com/docs) and video tutorial library of all modern web application frameworks, making it a breeze to get started with the framework.

You may also try the [Laravel Bootcamp](https://bootcamp.laravel.com), where you will be guided through building a modern Laravel application from scratch.

If you don't feel like reading, [Laracasts](https://laracasts.com) can help. Laracasts contains thousands of video tutorials on a range of topics including Laravel, modern PHP, unit testing, and JavaScript. Boost your skills by digging into our comprehensive video library.

## Laravel Sponsors

We would like to extend our thanks to the following sponsors for funding Laravel development. If you are interested in becoming a sponsor, please visit the [Laravel Partners program](https://partners.laravel.com).

### Premium Partners

- **[Vehikl](https://vehikl.com/)**
- **[Tighten Co.](https://tighten.co)**
- **[WebReinvent](https://webreinvent.com/)**
- **[Kirschbaum Development Group](https://kirschbaumdevelopment.com)**
- **[64 Robots](https://64robots.com)**
- **[Curotec](https://www.curotec.com/services/technologies/laravel/)**
- **[Cyber-Duck](https://cyber-duck.co.uk)**
- **[DevSquad](https://devsquad.com/hire-laravel-developers)**
- **[Jump24](https://jump24.co.uk)**
- **[Redberry](https://redberry.international/laravel/)**
- **[Active Logic](https://activelogic.com)**
- **[byte5](https://byte5.de)**
- **[OP.GG](https://op.gg)**

## Contributing

Thank you for considering contributing to the Laravel framework! The contribution guide can be found in the [Laravel documentation](https://laravel.com/docs/contributions).

## Code of Conduct

In order to ensure that the Laravel community is welcoming to all, please review and abide by the [Code of Conduct](https://laravel.com/docs/contributions#code-of-conduct).

## Security Vulnerabilities

If you discover a security vulnerability within Laravel, please send an e-mail to Taylor Otwell via [taylor@laravel.com](mailto:taylor@laravel.com). All security vulnerabilities will be promptly addressed.

## License

The Laravel framework is open-sourced software licensed under the [MIT license](https://opensource.org/licenses/MIT).
