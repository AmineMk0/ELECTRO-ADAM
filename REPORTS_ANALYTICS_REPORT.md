# ELECTRO ADAM — Rapports Admin

Page : `/admin/reports`, accessible depuis « التقارير ». L'ancien panneau de démonstration Rapports est remplacé par cette page. L'entrée Clients reste supprimée.

## Fonctionnalités

- Six indicateurs, courbe des ventes et histogramme empilé des cinq statuts réels.
- Périodes aujourd'hui, sept jours, trente jours, mois courant et dates personnalisées inclusives.
- Classements paginés des produits, catégories et villes.
- Synthèse du stock actuel, calculée par le même service que `/admin/stock/stats`.
- Actualisation lors d'un changement de période, au retour sur la fenêtre, après un événement de stock et toutes les minutes.
- Chargement, erreurs en arabe, résultats vides et zéros issus des agrégations. Aucun repli vers des statistiques de démonstration ou localStorage.
- Exports XLSX et PDF réels : données complètes de la période, indépendantes de la pagination, dates, totaux et MAD. Les dépendances d'export sont chargées à la demande.
- Sidebar, Header, palette et composants existants conservés. Le graphique des ventes réutilise `SalesChart` avec des options dédiées aux données réelles ; son rendu par défaut reste celui du Dashboard.

## Calculs et dates

| Indicateur | Définition |
|---|---|
| Chiffre d'affaires | `SUM(orders.total)` seulement pour `status = delivered` |
| Total des commandes | Toutes les commandes créées pendant la période |
| Commandes terminées | Nombre de commandes `delivered` |
| Commandes annulées | Nombre de commandes `cancelled` |
| Panier moyen | CA réalisé / nombre de commandes livrées, ou 0 |
| Taux de réalisation | Commandes livrées / total des commandes × 100, ou 0 |
| Produits vendus | `SUM(orders.quantity)` uniquement pour les commandes livrées ; tri quantité, CA, identifiant |
| Catégories | Quantités et montants historiques des commandes livrées, regroupés par catégorie actuelle du produit |
| Part de catégorie | CA de la catégorie / CA réalisé total × 100 |
| Villes | Ville enregistrée dans la commande, espaces périphériques retirés ; toutes les commandes pour le volume, seulement les livrées pour le CA |
| Stock faible | `stock > 0 AND stock <= low_stock_threshold` |
| Rupture | `stock = 0` |
| Quantité disponible | `SUM(products.stock)`, même périmètre que la page Stock |

Les prix actuels des produits ne sont jamais utilisés pour le chiffre d'affaires. Les statuts exclus sont `new`, `confirmed`, `shipping` et `cancelled`.

La période utilise `orders.created_at` et le **statut actuel**, car aucune date de livraison dédiée n'existe. Elle ne représente donc pas les livraisons intervenues pendant la période. Cette définition figure dans l'interface et les exports. Le stock est un instantané actuel, indépendant du filtre historique. Les noms/catégories/images actuels enrichissent les classements, mais pas leurs montants.

Les dates civiles utilisent `Africa/Casablanca`, avec borne de début incluse et lendemain de la fin exclu. Les bornes sont converties dans le fuseau de stockage Laravel (`config('app.timezone')`), actuellement `Africa/Casablanca`. Aucun changement de configuration des dates existantes n'a été effectué. Les tests couvrent aussi un stockage UTC et les changements d'heure marocains.

Agrégation quotidienne jusqu'à 62 jours, hebdomadaire jusqu'à 366 jours, mensuelle au-delà. Les semaines commencent au début de la période sélectionnée. Chaque intervalle sans commande reçoit zéro. La période personnalisée maximale est de dix ans, validée côté API.

## API

Toutes les routes sont sous `/api/v1/admin/`, dans les middlewares existants `spa.session`, `auth:sanctum` et `admin`. Elles répondent avec `Cache-Control: no-store, private`.

| GET | Contenu |
|---|---|
| `reports/overview` | Période, six indicateurs, séries ventes/commandes, statuts, stock et compteur global des nouvelles commandes |
| `reports/top-products` | Produits vendus paginés, image principale, catégorie, quantité et CA |
| `reports/categories` | Catégories paginées, quantités, CA et parts |
| `reports/cities` | Villes paginées, commandes, livraisons et CA |
| `reports/export-data` | Instantané transactionnel contenant toutes les lignes agrégées pour les exports ; limite de 10 requêtes/minute |

Paramètres : `period=today|7days|30days|month|custom`, `from=YYYY-MM-DD`, `to=YYYY-MM-DD`. Pour les tableaux : `page`, `per_page` entre 1 et 100, valeur par défaut 10.

Les graphiques ventes et commandes ainsi que le stock sont inclus dans `overview`, afin de limiter les requêtes HTTP. Le calcul du stock n'est pas dupliqué. SQL agrège les lignes avant leur transfert. Une expression par intervalle évite les requêtes par jour et ne dépend pas des tables de fuseaux horaires MySQL. L'image principale est récupérée par une sous-requête indexée. Le test du snapshot impose au plus huit requêtes SQL, indépendamment des relations produit.

Un index `orders_reports_created_status_index` sur `(created_at, status)` a été ajouté et appliqué par une migration ciblée. Aucune suppression, réinitialisation, modification des commandes ou insertion de données métier n'a été exécutée sur MySQL.

## Fichiers de cette intervention

Créés :

- `src/pages/AdminReports.jsx`
- `src/components/admin/ReportCharts.jsx`
- `src/services/reportExport.js`
- `public/fonts/Amiri-Regular.ttf`, `public/fonts/OFL-Amiri.txt`
- `backend/app/Http/Controllers/Api/V1/Admin/ReportController.php`
- `backend/app/Services/ReportAnalytics.php`
- `backend/app/Services/ReportPeriod.php`
- `backend/app/Services/StockStatistics.php`
- `backend/database/migrations/2026_11_08_000003_add_reports_order_date_index.php`
- `backend/tests/Feature/ReportsTest.php`
- `backend/tests/reportsReadOnly.php`
- `tests/reportExports.test.mjs`
- `tests/reportsBrowser.mjs`
- `tests/renderReportsPdf.mjs`
- `REPORTS_ANALYTICS_REPORT.md`

Modifiés :

- `src/App.jsx` : route protégée Rapports.
- `src/components/admin/AdminLayout.jsx` : navigation vers Rapports.
- `src/pages/AdminDashboard.jsx` : remplacement de l'accès à l'ancien panneau Rapports par la nouvelle route.
- `src/components/admin/DashboardCharts.jsx` : options explicites pour données réelles, échelle dynamique, cas vide/point unique et protection du callback de redimensionnement après démontage ; valeurs par défaut conservées.
- `backend/routes/api.php` : routes Rapports protégées.
- `backend/app/Http/Controllers/Api/V1/Admin/StockController.php` : délégation du calcul existant au service partagé et ajout du total des quantités.
- `tests/adminAuthentication.test.mjs` : ajout de `/admin/reports` aux routes refusant les visiteurs.
- `package.json`, `package-lock.json` : ExcelJS, jsPDF, AutoTable ; Playwright et PDF.js pour les contrôles. Surcharge ciblée d'UUID pour ExcelJS afin de corriger l'alerte d'audit.

Le dépôt contenait d'autres modifications avant cette intervention ; elles ont été conservées.

## Vérifications

- Laravel : suite complète de 41 tests réussie ; tests Rapports dédiés réussis, dont 107 assertions lors de la dernière exécution ciblée.
- React/Node : 61 tests réussis, couvrant les exports XLSX/PDF, l'authentification, les commandes, le formulaire public, les produits, les catégories et le stock.
- Test de rendu Admin : en-tête et Sidebar partagés identiques pour les pages contrôlées.
- Comparaison indépendante avec MariaDB en transaction **READ ONLY**, pour les cinq périodes : volumes, CA, séries, statuts, classements, catégories, villes et stock conformes.
- Les cinq endpoints Rapports ont répondu HTTP 200 avec l'Admin existant dans une session de test en mémoire, sans modifier le compte ou créer une session persistante.
- Protection : visiteurs refusés avec 401, non-Admin refusés avec 403 sur les cinq endpoints.
- Données réelles au contrôle : 3 commandes dans les périodes sept/trente jours et mois courant, aucune livrée, donc CA réel de 0 MAD. Aucune vente artificielle n'a été créée pour remplir les graphiques.
- Les cas de ventes non nulles, prix actuels différents, annulations, classements et limites de dates sont testés uniquement dans SQLite en mémoire ; aucun de ces enregistrements n'a été créé dans la boutique MySQL.
- Chrome : 1440, 768 et 390 px, absence de débordement horizontal de la page, ouverture/fermeture du menu mobile, filtres, téléchargements XLSX/PDF, relecture du XLSX et disparition des statistiques après erreur API. Le navigateur utilise une identité de test interceptée et les agrégats réels issus du contrôle MySQL ; ce contrôle ne constitue pas un nouveau Login réel par mot de passe.
- PDF : six pages rendues en images et contrôlées visuellement, police arabe intégrée, cellules RTL corrigées, aucune coupure ou superposition constatée sur le rapport réel.
- Compilation de production vérifiée dans le dossier temporaire `backend/storage/app/frontend-check`.
- `npm audit` : zéro vulnérabilité après correction ciblée d'UUID.

Commandes utiles :

```powershell
node --test tests/*.test.mjs
node tests/adminProductAddRender.mjs
npm.cmd run build -- --outDir backend/storage/app/frontend-check
```

Depuis `backend` :

```powershell
php artisan test --compact
php tests/reportsReadOnly.php
```

Après le contrôle MySQL et avec Vite lancé, depuis la racine :

```powershell
node tests/reportsBrowser.mjs
node tests/renderReportsPdf.mjs
```

Les instantanés, exports et captures de contrôle se trouvent dans `backend/storage/framework/testing/`, ignoré par Git. Les outils de test requièrent Chrome local et les dépendances de développement installées.

## Limites et points techniques

- Absence de date de livraison historique et de catégorie enregistrée à la commande : les définitions actuelles sont explicites dans la page et les exports.
- Les graphes et classements de ventes sont actuellement vides sur les données réelles parce qu'aucune commande n'est livrée ; les cas non nuls sont couverts en base de test isolée.
- Vite signale la taille de certains bundles, notamment ExcelJS, chargé uniquement au déclenchement de l'export.
- Les serveurs Vite de certains tests émettent un avertissement de port HMR déjà occupé ; les tests réussissent.
- Aucun déploiement, changement du Login, changement de logique des commandes ou suppression de données n'a été effectué.
