# Gestion des produits ELECTRO ADAM

Le formulaire `/admin/products/add`, la liste Admin, les cartes publiques, les offres de l’accueil et les détails par slug utilisent désormais Laravel/MariaDB. Aucun produit de démonstration n’est chargé dans ces listes.

## Base de données

Migration additive appliquée à la base locale `electro_adam`, avec sa connexion MariaDB existante sur le port 3307 :

- `categories`
- `products`
- `product_images`
- `product_description_items`
- `product_specifications`
- `product_box_items`

La catégorie `الدرونات — Drones`, slug `drones`, est enregistrée et sélectionnée automatiquement. Les relations restent compatibles avec plusieurs catégories futures. La référence SKU est stockée dans `products.reference`, avec un index unique ; l’API expose aussi l’alias `sku`. Les prix utilisent `DECIMAL(12,2)`. Les clés étrangères protègent les associations. Le rollback de cette migration refuse toute suppression implicite de données.

Le lien `backend/public/storage` a été créé avec `storage:link`. Les fichiers sont enregistrés sur le disque Laravel `public`, sous `products/`, avec des noms générés. Les URL proviennent de la configuration Laravel `APP_URL`.

## API

| Méthode | URL | Accès |
| --- | --- | --- |
| POST | `/api/v1/admin/products` | Session Admin + CSRF |
| GET | `/api/v1/admin/products` | Session Admin |
| GET | `/api/v1/admin/products/{id}` | Session Admin |
| GET | `/api/v1/products` | Public, produits actifs |
| GET | `/api/v1/products/{slug}` | Public, produit actif ou 404 |
| GET | `/api/v1/categories` | Public, catégorie Drones |

Les listes acceptent `search`, `category` (slug), `offers=1`, `page` et `per_page` (1 à 100). Elles sont triées par identifiant décroissant. Le client parcourt les pages Laravel pour alimenter les filtres et la pagination existants sans tronquer le catalogue.

L’ajout est une requête multipart. L’ordre des fichiers fait foi : le premier est l’image principale, conformément au gestionnaire d’images existant qui déplace l’image choisie en première position. Validation des prix, SKU, catégorie, stock, listes et fichiers côté serveur. En cas d’échec de l’enregistrement, la transaction est annulée et les fichiers déjà écrits sont nettoyés.

## Fichiers créés

- `backend/database/migrations/2026_11_07_000001_create_product_catalog_tables.php`
- `backend/app/Models/Category.php`
- `backend/app/Models/Product.php`
- `backend/app/Models/ProductImage.php`
- `backend/app/Models/ProductDescriptionItem.php`
- `backend/app/Models/ProductSpecification.php`
- `backend/app/Models/ProductBoxItem.php`
- `backend/app/Http/Requests/StoreProductRequest.php`
- `backend/app/Http/Resources/ProductResource.php`
- `backend/app/Http/Controllers/Api/V1/ProductController.php`
- `src/services/catalogApi.js`
- `src/context/PublicCatalogContext.jsx`
- `backend/tests/Feature/ProductCatalogTest.php`
- `backend/tests/Support/product-catalog-mariadb.php`
- `backend/tests/Support/product-catalog-server.php`
- `backend/serve-local.ps1`
- `tests/productCatalogMariaDb.mjs`
- `PRODUCT_CATALOG_REPORT.md`

## Fichiers adaptés pendant cette intervention

- `backend/routes/api.php`
- `backend/.gitignore`
- `src/context/AdminCatalogContext.jsx`
- `src/pages/AdminProductAdd.jsx`
- `src/pages/AdminProducts.jsx`
- `src/pages/ProductList.jsx`
- `src/pages/ProductDetail.jsx`
- `src/pages/Catalogue.jsx`
- `src/components/admin/ProductsTable.jsx`
- `src/components/common/ProductCard.jsx`
- `src/components/home/SpecialOffers.jsx`
- `src/components/home/Categories.jsx`
- `src/utils/adminProducts.js`
- `src/App.jsx`
- `tests/adminAuthentication.test.mjs`

Les modifications déjà présentes au début de l’intervention dans les fichiers d’authentification, de commandes et de configuration ont été conservées.

## Comportement

- Après ajout, redirection vers `/admin/products` avec confirmation et rechargement MySQL.
- Les produits inactifs restent dans l’Admin ; ils sont absents des listes publiques et leurs détails renvoient 404.
- L’accueil affiche les produits actifs ayant un prix promotionnel dans « عروض و تخفيضات ».
- Les navigations publiques rechargent les données. Les erreurs API sont affichées sans produit fictif de secours.
- Le formulaire d’achat existant et ses champs sont conservés ; aucun changement du backend des commandes.
- Les classes de présentation, le RTL et les composants existants sont réutilisés.

## Limites de périmètre

Les anciennes actions de modification et suppression de produits étaient des simulations en mémoire. Elles affichent désormais leur indisponibilité au lieu de prétendre modifier MySQL. Les endpoints d’édition/suppression ne font pas partie de cette livraison. L’ajout ou la modification d’autres catégories est bloqué pour conserver la catégorie unique demandée. Les pages de commandes et les indicateurs généraux du Dashboard conservent leur fonctionnement antérieur.

Aucun déploiement, aucune modification de la configuration MySQL, aucune suppression de donnée existante, aucune exécution de `migrate:fresh` ou `db:wipe`.

## Vérification

| Vérification exécutée | Résultat |
| --- | --- |
| `npm.cmd run build` | Réussi |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 55 tests réussis |
| `node tests/adminProductAddRender.mjs` | Un formulaire, toutes les sections, RTL, en-tête et barre latérale conservés |
| `php artisan test` dans `backend` | 24 tests, 219 assertions réussies |
| `PRODUCT_TEST_MYSQL=1` puis `php artisan test --filter=ProductCatalogTest` | 4 tests, 55 assertions sur la MariaDB configurée ; écritures annulées par transaction |
| `node tests/productCatalogMariaDb.mjs` | Parcours React/JSDOM → HTTP → Laravel → MariaDB réussi |
| API locale réelle sur le port 8000 | Produits publics 200, catégorie Drones 200, produits Admin sans session 401 |
| `git diff --check` | Aucune erreur d’espacement |

Le parcours HTTP vérifie la sélection automatique de Drones, la saisie des données, l’upload multiple, les aperçus dans le DOM, la suppression d’une image avant enregistrement, le choix de l’image principale, la redirection vers la liste Admin, les images servies en HTTP, la conservation des trois listes, le catalogue public, le clic vers les détails par slug, les champs du formulaire d’achat, les offres de l’accueil, la recherche, les produits inactifs et l’erreur API sans produits de secours. Les protections 401/403 et les validations backend sont couvertes par les tests Laravel.

Les tests HTTP créent uniquement des fixtures dans des bases MariaDB isolées préfixées `electro_adam_auth_test_`, avec des images et sessions sous `storage/framework/testing/`. Elles sont conservées sans suppression ; la dernière exécution complète est consultable dans `electro_adam_auth_test_fa9d2fe30a98`. Le catalogue réel `electro_adam` contient toujours zéro produit et la catégorie Drones. Les tests UI sont automatisés via React/JSDOM, sans comparaison visuelle par capture d’écran.

## Démarrage local

PHP/XAMPP est configuré avec `upload_tmp_dir=C:\xampp\tmp`. Dans l’environnement testé, PHP retombait sur le dossier temporaire système et affichait un avertissement HTML avant le JSON, même après un enregistrement réussi. Le script local utilise un dossier temporaire dans le projet et désactive l’affichage direct des erreurs PHP, sans toucher au `php.ini` ni à MySQL :

Dans un terminal, à la racine du projet :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\backend\serve-local.ps1
```

Dans un second terminal :

```powershell
npm.cmd run dev
```

Le backend écoute sur `http://127.0.0.1:8000`, conformément au `VITE_ADMIN_API_BASE_URL` local existant. Pour un futur hébergement, définir `APP_URL` et l’origine API du frontend selon les domaines réels, publier le disque `public` avec `storage:link`, et configurer un dossier temporaire PHP accessible. Aucun déploiement n’a été effectué.

Le serveur backend local a été démarré et vérifié pendant cette intervention. Aucun blocage ne reste sur le parcours d’ajout demandé. Les actions d’édition/suppression et les commandes restent limitées au périmètre indiqué plus haut.
