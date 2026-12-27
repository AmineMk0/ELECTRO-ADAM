# Correction des commandes ELECTRO ADAM — 7 novembre 2026

## Cause constatée avant modification

- `src/components/product/productOrder.js` levait systématiquement une erreur « خدمة الطلب غير متاحة حالياً… » : aucun appel réseau n'était effectué au clic.
- `OrderForm.jsx` affichait cette erreur et un second texte permanent « خدمة الطلب غير متاحة حالياً. », d'où le doublon.
- Laravel ne déclarait aucune route de commande et aucune migration de table `orders` n'existait.
- `AdminOrders.jsx` utilisait `createOrdersDemo` et le Dashboard affichait les commandes de démonstration.
- Le backend répondait HTTP 200 sur `/up` et `/api/v1/products`. La connexion MariaDB `electro_adam` sur 3307 fonctionnait. Le produit réel ID 7, E88 Drone 4k 1000 M, était actif, prix 12000.00 MAD, sans promotion, stock 100.
- Les anciennes erreurs de connexion et de migration présentes dans le journal Laravel datent du 6 novembre ; elles n'expliquaient pas le blocage actuel, effectué dans React avant tout appel HTTP.

## Résultat

Le client commande sans compte. React initialise une session CSRF anonyme, puis envoie le formulaire à `POST /api/v1/orders` avec cookies et jeton CSRF. Laravel valide le nom, le mobile marocain 06/07, la ville, le quartier, la quantité et l'identifiant du produit. Les prix transmis par un client sont ignorés : produit, nom du produit, prix unitaire et total proviennent de MySQL. Le statut initial est `new` (nouvelle commande).

L'enregistrement et la réservation du stock sont atomiques, avec verrou sur le produit. Un UUID unique par soumission évite les doublons lors d'une nouvelle tentative après perte de réponse. Le stock est restauré lors d'une annulation et vérifié lors d'une réactivation. La création publique est limitée à 10 requêtes par minute et par IP. La réponse publique ne contient aucune coordonnée client.

La liste Admin utilise `GET /api/v1/admin/orders`, paginée côté Laravel et chargée intégralement pour conserver les filtres existants. Le changement de statut utilise `POST /api/v1/admin/orders/{order}/status`. Ces routes restent protégées par session, authentification et rôle Admin. La liste, les derniers achats et les compteurs de commandes du Dashboard utilisent les données réelles. Les panneaux de produits et certains graphiques de ventes hors périmètre restent de démonstration et sont signalés comme tels.

Le formulaire conserve son style et l'arabe RTL. Après succès, une seule confirmation est affichée : « تم تسجيل طلبك بنجاح. سنتصل بك لتأكيده. ». Après erreur, un seul message de soumission apparaît et les champs restent renseignés. Le bouton d'ajout Admin enregistre aussi une commande réelle.

## Fichiers de cette correction

- `src/components/product/OrderForm.jsx`
- `src/components/product/productOrder.js`
- `src/services/orderApi.js` (ajout)
- `src/services/adminApi.js` (lecture de configuration compatible avec les tests Node)
- `src/pages/AdminOrders.jsx`
- `src/pages/AdminDashboard.jsx`
- `src/components/admin/DashboardCharts.jsx` (gestion de zéro commande)
- `backend/routes/api.php`
- `backend/app/Models/Order.php` (ajout)
- `backend/app/Http/Requests/StoreOrderRequest.php` (ajout)
- `backend/app/Http/Resources/OrderResource.php` (ajout)
- `backend/app/Http/Controllers/Api/V1/OrderController.php` (ajout)
- `backend/app/Rules/MoroccanMobile.php` (commentaire actualisé)
- `backend/database/migrations/2026_11_07_000002_create_orders_table.php` (ajout)
- `backend/tests/Feature/GuestOrderTest.php` (ajout)
- `tests/productOrder.test.mjs`
- `tests/orderFormInteraction.test.mjs`
- `ORDER_FIX_REPORT.md` (ce rapport)

Le dépôt contenait déjà de nombreuses modifications au début de l'intervention ; elles ont été conservées.

## Vérifications

- Migration ciblée de création de `orders` appliquée à la base réelle. Aucun `migrate:fresh`, aucune migration sans rapport, aucune suppression de données.
- Suite Laravel : 28 tests, 289 assertions réussies.
- Même classe `GuestOrderTest` exécutée sur la MariaDB réelle : 4 tests, 66 assertions réussies. Le test passe par le noyau HTTP Laravel, utilise le produit réel et vérifie chaque champ enregistré, le total, le stock, l'idempotence et la présence dans la réponse Admin. Les écritures sont entourées d'une transaction annulée à la fin de chaque test.
- Suite JavaScript : 57 tests réussis ; vérification finale ciblée après ajout du test Admin : 11 tests réussis. Couverture React : validation du formulaire, appel avec ID numérique, téléphone normalisé, cookies/CSRF, double clic, succès unique, erreur unique, conservation des champs et UUID réutilisé à la nouvelle tentative.
- Test de rendu de la liste Admin et du Dashboard avec une réponse API contrôlée : présence de la commande reçue et absence des commandes de démonstration.
- CORS autorisé pour le frontend et refusé pour une origine étrangère ; accès Admin refusé au visiteur et au rôle non Admin ; CSRF et limitation de débit vérifiés.
- Contrôle du serveur HTTP local : OPTIONS `/api/v1/orders` renvoie 204, origine autorisée `http://127.0.0.1:5173`, cookies autorisés ; POST sans CSRF renvoie 419.
- Compilation Vite de production réussie, sortie de contrôle dans `backend/storage/app/order-build-check`, sans déploiement ni remplacement du dossier `dist`.
- Contrôle final de la base réelle : 0 commande, 1 administrateur, produit ID 7 toujours actif et stock 100. Aucune commande de test conservée et aucune donnée client inventée ajoutée durablement.

## Environnement et limites de la vérification

Aucune intervention manuelle d'environnement n'est nécessaire actuellement. Utiliser `http://127.0.0.1:5173` avec Laravel `http://127.0.0.1:8000`, les origines autorisées existantes étant conservées. Ne pas mélanger `localhost` et `127.0.0.1` pour les cookies.

La vérification d'enregistrement MySQL est transactionnelle : elle n'a pas laissé de commande commerciale dans la base. Les tests de rendu React utilisent des réponses contrôlées ; ils ne constituent pas une commande commerciale passée avec les coordonnées d'un vrai client dans un navigateur. Rien n'a été déployé.
