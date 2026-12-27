# ELECTRO ADAM — Gestion du stock

Page : http://127.0.0.1:5173/admin/stock (session Admin requise).

## Fonctionnement

La page utilise AdminLayout, AdminModal, ProductImage et AdminPagination, les couleurs et classes du Dashboard et une disposition arabe RTL. Les tableaux défilent horizontalement sur petit écran ; les filtres et cartes s'adaptent aux largeurs disponibles.

Toutes les quantités proviennent de `products.stock`. Les quatre statistiques sont calculées en SQL sur tous les produits, actifs ou non : total, stock positif, stock positif inférieur ou égal au seuil, stock nul. Le statut vert correspond à une quantité strictement supérieure au seuil.

Recherche nom/SKU, catégorie, statut, tri et pagination sont exécutés côté Laravel. Le journal est paginé et filtrable par produit, opération et dates au fuseau Africa/Casablanca. Aucun contrôle de modification ou de suppression de l'historique n'est exposé.

Les ajustements additionnent, soustraient ou remplacent la quantité. Le seuil est modifiable dans la même fenêtre. Les validations refusent les valeurs négatives, non entières, les dépassements et les retraits insuffisamment couverts. Les messages sont en arabe. Une clé UUID rend les répétitions d'un même ajustement idempotentes ; le formulaire bloque les soumissions simultanées et sa fermeture pendant l'enregistrement.

## Produits et commandes

La création d'un produit journalise son stock initial. Une modification de quantité depuis le formulaire Produits journalise une correction. Les API publiques et Admin lisent la même colonne. Les boutons d'achat sont désactivés et affichent « نفد المخزون » à zéro ; Laravel refuse également la commande si la quantité n'est plus disponible.

Une nouvelle commande ne déduit plus le stock. Le passage à confirmed, shipping ou delivered déduit une seule fois (les transitions auparavant acceptées restent acceptées). Le retour à new ou cancelled restitue seulement si la commande détenait une déduction. Une reconfirmation après annulation vérifie de nouveau la disponibilité. L'indicateur persistant `orders.stock_deducted`, le verrou produit puis commande et la transaction empêchent les doubles mouvements. Chaque déduction/restitution est liée à sa commande et à son administrateur.

La page Stock recharge ses lignes, statistiques et historique après un ajustement. Les contextes catalogue sont invalidés après les opérations de stock et les changements de statut des commandes. Les pages Produits rechargent aussi au changement de route. Les onglets déjà ouverts se resynchronisent au focus ou, pour les catalogues et la page Stock, toutes les 15 secondes ; aucun WebSocket n'est ajouté.

## Migrations appliquées à MariaDB

- `backend/database/migrations/2026_11_08_000001_add_stock_management.php` : seuil par défaut 5, indicateur de déduction des commandes, table stock_movements avec références produit/Admin/commande, type, variation, avant/après, motif, date et clé d'idempotence.
- `backend/database/migrations/2026_11_08_000002_reconcile_existing_order_stock.php` : conserve comme déduites les anciennes commandes confirmed/shipping/delivered ; restitue les anciennes commandes new, déduites par l'ancien checkout, et journalise ces restitutions avec le type legacy_release et le responsable système. Les anciennes commandes cancelled restent sans déduction. Cette reprise s'effectue dans une transaction.

Les migrations sont enregistrées en batch 5. Aucun produit, commande ou compte existant supprimé ; aucune réinitialisation, aucun migrate:fresh/db:wipe, aucun déploiement. Les migrations cache/jobs, sans rapport avec cette demande, restent en attente. Les migrations de stock refusent un rollback destructeur et exigent une migration corrective explicite.

## API

| Méthode | Route | Fonction |
| --- | --- | --- |
| GET | /api/v1/admin/stock | Recherche, filtres, tri, pagination |
| GET | /api/v1/admin/stock/stats | Statistiques globales SQL |
| POST | /api/v1/admin/stock/{product}/adjust | Ajustement transactionnel et seuil |
| GET | /api/v1/admin/stock/movements | Historique et filtres |

Protection existante : spa.session, auth:sanctum, autorisation admin et CSRF pour les écritures. Réponses JSON ; erreurs de validation HTTP 422. L'API de statut des commandes et les API Produits existantes sont conservées et adaptées.

## Fichiers de cette intervention

Créés :

- `src/pages/AdminStock.jsx`
- `backend/app/Actions/ChangeStock.php`
- `backend/app/Models/StockMovement.php`
- `backend/app/Http/Controllers/Api/V1/Admin/StockController.php`
- les deux migrations listées ci-dessus
- `backend/tests/Feature/StockManagementTest.php`
- `tests/adminStock.test.mjs`
- `STOCK_MANAGEMENT_REPORT.md`

Modifiés :

- `src/App.jsx` : route protégée et garde d'ajout au panier à stock nul.
- `src/components/admin/AdminLayout.jsx` : entrée Stock existante reliée à la page.
- `src/components/admin/AdminModal.jsx` : fermeture désactivable pendant une sauvegarde.
- `src/context/AdminCatalogContext.jsx`, `src/context/PublicCatalogContext.jsx` : invalidation et actualisation des quantités.
- `src/pages/AdminDashboard.jsx`, `src/pages/AdminOrders.jsx` : accès Stock et invalidation après changement de statut.
- `src/pages/ProductDetail.jsx`, `src/pages/ProductList.jsx`, `src/components/common/ProductCard.jsx`, `src/components/product/OrderForm.jsx` : état indisponible, commandes bloquées et quantité publique actualisée, sans nouvelle identité graphique.
- `src/utils/adminProducts.js` : seuil spécifique à chaque produit.
- `backend/routes/api.php` : routes protégées du stock.
- `backend/app/Models/Product.php`, `backend/app/Models/Order.php` : casts du seuil et de l'indicateur de déduction.
- `backend/app/Http/Resources/ProductResource.php` : seuil exposé avec la quantité existante.
- `backend/app/Http/Controllers/Api/V1/ProductController.php`, `backend/app/Http/Controllers/Api/V1/OrderController.php` : journalisation et nouvelle règle de réservation.
- `backend/tests/Feature/GuestOrderTest.php`, `backend/tests/Feature/ProductCatalogTest.php` : attentes adaptées et stock initial vérifié.

Les autres modifications déjà présentes dans le workspace avant cette intervention ont été conservées.

## Vérifications

- Suite Laravel complète : 36 tests réussis, 457 assertions, sur SQLite en mémoire.
- Suite Stock sur MariaDB locale réelle : 6 tests réussis, 77 assertions. Toutes les écritures de test sont annulées par transaction ; aucun catalogue fictif persistant.
- Cas vérifiés : produits réels via API, statistiques, +10, -3, correction, refus négatif/retrait excessif, historique, synchronisation Produits/public, stock nul, confirmation/annulation répétées, refus si stock insuffisant, autorisations, CSRF, filtres, tri, pagination, seuil personnalisé et correction via formulaire Produit.
- Test React de la page : chargement API, RTL, navigation active, ouverture de la modale, double soumission bloquée, sauvegarde sans navigation, actualisation des statistiques et tri envoyé à Laravel.
- Suite JavaScript finale : 59 tests réussis, aucun échec, dont le test interactif Stock.
- Compilation Vite réussie. Les quatre routes Stock sont enregistrées et les deux migrations sont appliquées.

## Limites de vérification

Le navigateur de contrôle n'est pas disponible dans cette session : les captures et la vérification visuelle manuelle PC/tablette/mobile restent à effectuer. Le test d'interface utilise jsdom et ne remplace pas ce contrôle visuel. Les répétitions sont testées sur MariaDB ; aucun test de charge multi-processus n'a été exécuté. L'historique commence avec cette fonctionnalité et la reprise des anciennes commandes, sans inventer d'anciens mouvements.

Vite signale un bundle JavaScript supérieur à 500 kB ; cet avertissement n'empêche pas la compilation.
