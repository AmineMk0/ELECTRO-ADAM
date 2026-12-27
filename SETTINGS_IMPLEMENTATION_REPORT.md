# ELECTRO ADAM — Paramètres du magasin

Page : `/admin/settings`, accessible depuis « الإعدادات » et le compte du Header Admin. L'ancien panneau de démonstration Paramètres est remplacé par cette page.

## Fonctionnalités livrées

- Quatre onglets arabes RTL : informations du magasin, commandes, livraison/paiement, compte/sécurité.
- Réutilisation d'`AdminLayout`, du Header, de la Sidebar, de la typographie, des couleurs et des styles existants.
- Informations réellement chargées via Laravel ; sauvegardes par section sans écraser les autres sections.
- Logo enregistré séparément, prévisualisation avant sauvegarde et conservation de l'ancien logo tant que le nouveau n'est pas enregistré.
- États de chargement, de réussite et d'erreur en arabe ; désactivation pendant la sauvegarde et verrou contre les doubles soumissions.
- Brouillons des paramètres conservés en mémoire pendant la navigation SPA, par identifiant Admin ; avertissement avant rechargement avec modifications en attente. Les fichiers, champs du profil et mots de passe ne sont pas mis en cache.
- Aucun paramètre n'est lu depuis localStorage. MySQL reste la source de référence.

## Paramètres et valeurs initiales

`store_settings` utilise une clé unique `id = 1`, avec contrainte CHECK sur MySQL/MariaDB. Les sauvegardes sont transactionnelles et verrouillent cette ligne, y compris lors d'une première sauvegarde concurrente.

Les lectures n'insèrent aucune ligne. Avant la première sauvegarde explicite, Laravel renvoie les valeurs déjà présentes dans le projet : nom et coordonnées actuels, logo existant, commandes et paiement à la livraison actifs, maximum de 99 unités, livraison sans frais et texte de délai existant. Il n'y a aucun seeder de nouveaux paramètres ni de données métier.

Champs gérés :

- `name`, `logo_path`, `phone`, `whatsapp`, `email`, `address`.
- `facebook_url`, `instagram_url`, `tiktok_url`.
- `orders_enabled`, `max_quantity`, `confirmation_message`.
- `cod_enabled`, `delivery_fee`, `free_shipping`, `free_shipping_threshold`, `delivery_estimate`.

Le maximum est configurable entre 1 et 9999 unités. Les limites de stock et les limites monétaires restent contrôlées côté Laravel. WhatsApp utilise le format international en chiffres, sans `+` ni espaces. Les liens sociaux doivent être des URL HTTPS sur les domaines officiels autorisés. Les paramètres publics sont construits avec une liste explicite de champs autorisés, sans identifiant de base, chemin interne, compte Admin ou secret.

## Livraison et commandes

Tous les calculs financiers utilisent des entiers en centimes côté PHP :

1. Sous-total = prix unitaire serveur au moment de l'achat × quantité.
2. Livraison = 0 si la livraison gratuite globale est active, ou si le sous-total atteint le seuil facultatif ; sinon, application des frais par défaut.
3. Total = sous-total + frais de livraison.

Le seuil porte sur les produits, avant frais de livraison. Le paiement à la livraison est la seule méthode disponible. Le désactiver empêche les nouvelles commandes, tout comme `orders_enabled = false`. La consultation des produits reste disponible.

Les nouveaux achats enregistrent leurs propres `subtotal`, `delivery_fee`, `total`, `unit_price` et `confirmation_message`. Un nouvel identifiant de soumission est nécessaire pour une nouvelle commande ; le mécanisme d'idempotence existant reste en place. La répétition d'une commande déjà créée renvoie cette commande, même si les nouveaux achats ont ensuite été désactivés, sans nouvelle insertion ni nouveau calcul.

Les prix et frais transmis par un navigateur ne sont jamais acceptés comme autorité financière. Le formulaire affiche une estimation issue des paramètres publics ; Laravel valide et calcule le montant définitif.

Les anciens `orders.total` et `orders.unit_price` ne sont pas modifiés. La migration ajoute un sous-total nullable et des frais par défaut à zéro. Pour les anciennes commandes, la ressource Admin expose le total existant comme sous-total lorsqu'aucun nouveau snapshot n'existe. Aucun statut, mouvement de stock, produit ou commande existants n'est modifié par les réglages.

## Connexions au site public

| Composant | Paramètres appliqués |
|---|---|
| `BrandLogo` et Header public | Logo enregistré, nom accessible, annonce de livraison et disponibilité du paiement à la livraison |
| Footer | Nom, logo, coordonnées, adresse et liens sociaux enregistrés |
| Contact | Téléphone, WhatsApp, e-mail, adresse et nom du magasin dans le titre |
| Bouton WhatsApp flottant | Numéro enregistré après configuration ; comportement existant conservé avant la première sauvegarde |
| Shipping | Frais/seuil de gratuité, délai et disponibilité du paiement à la livraison |
| StoreFeatures / OrderBenefits | Textes de livraison et disponibilité du paiement à la livraison |
| OrderForm | Arrêt des achats, paiement disponible, quantité maximale, estimation des frais et du total, délai et message de réussite renvoyé par Laravel |

Les paramètres sont rechargés au montage du site public et au retour sur la fenêtre. Une navigation depuis les réglages vers la boutique recharge donc les valeurs enregistrées. Si l'API de paramètres est indisponible, le formulaire bloque l'envoi et affiche une erreur avec possibilité de réessayer ; aucune réussite n'est simulée.

Le SVG du logo initial et les styles existants sont conservés lorsque aucun nouveau logo n'est enregistré. Les changements de textes liés aux paramètres ne refondent pas les autres pages.

## Compte et sécurité

- Seul le compte connecté peut être modifié ; `id`, `role` et les autres champs non autorisés sont ignorés.
- E-mail normalisé et validé, unicité imposée.
- Mot de passe actuel vérifié dans Laravel avec `Hash::check`.
- Politique partagée avec la création initiale d'Admin : au moins 12 caractères, majuscules, minuscules, chiffres, symbole et maximum de 72 octets UTF-8.
- Nouveau mot de passe différent de l'actuel et confirmé.
- Hachage par le cast Laravel existant ; aucune réponse API ne contient de mot de passe ou de hash.
- Rotation du remember token et de la session courante après changement du mot de passe. Le middleware Sanctum existant invalide les autres sessions portant l'ancien hash.
- Limitations distinctes : 5 tentatives/minute pour le mot de passe, 20/minute pour le profil et 20/minute pour le logo. Elles ne partagent pas leur compteur avec les exports ou les autres sauvegardes.
- Les champs de mot de passe sont masqués et effacés après réussite ; ils ne sont pas conservés dans les brouillons.
- La page Login et son contrôleur ne sont pas modifiés.

Pour les logos : authentification Admin, CSRF, limites de débit, contrôle MIME et dimensions, PNG/JPEG/WebP seulement, maximum 2 Mio et dimensions entre 32 et 2400 pixels. Les noms fournis par le client ne sont pas utilisés : stockage sous UUID avec une extension issue du MIME raster inspecté. Les SVG et types exécutables sont refusés. Les anciens logos sont conservés afin de préserver les liens existants. La solution ne dépend pas de GD, absent de l'installation PHP locale.

## Migration

Ajoutée et appliquée de façon ciblée :

`backend/database/migrations/2026_11_08_000004_create_store_settings.php`

Elle crée `store_settings` et ajoute les snapshots non destructifs aux commandes. Son rollback interdit une suppression automatique des réglages ou de l'historique. Aucune commande `migrate:fresh`, `db:wipe`, aucun seeder métier et aucune réinitialisation de base n'ont été exécutés.

## API

| Méthode et chemin | Usage |
|---|---|
| `GET /api/v1/admin/settings` | Réglages actuels et compteur réel des nouvelles commandes pour le badge Admin |
| `PUT /api/v1/admin/settings` | Sauvegarde partielle des champs autorisés |
| `POST /api/v1/admin/settings/logo` | Enregistrement sécurisé du logo |
| `PUT /api/v1/admin/profile` | Nom et e-mail du compte connecté |
| `PUT /api/v1/admin/profile/password` | Changement sécurisé du mot de passe |
| `GET /api/v1/store/settings` | Réglages d'affichage et de commande publics, sans données Admin |

Toutes les routes Admin utilisent les middlewares existants `spa.session`, `auth:sanctum` et `admin`. Les modifications conservent la protection CSRF. L'interface réutilise le transport existant `catalogRequest` et l'override standard `_method=PUT` dans un POST FormData, comme les modifications de catalogue déjà présentes. Les API acceptent aussi des PUT JSON directs.

L'API publique n'expose pas le compteur des commandes. Les réponses de lecture utilisent `Cache-Control: no-store, private`. L'API de création des commandes applique les réglages et la ressource de commande ajoute le détail des frais sans changer les valeurs historiques.

## Fichiers de cette intervention

Créés :

- `src/pages/AdminSettings.jsx`
- `src/context/StoreSettingsContext.jsx`
- `src/services/settingsApi.js`
- `backend/app/Models/StoreSetting.php`
- `backend/app/Services/StoreSettings.php`
- `backend/app/Services/OrderPricing.php`
- `backend/app/Rules/AdminPassword.php`
- `backend/app/Http/Controllers/Api/V1/Admin/SettingsController.php`
- `backend/app/Http/Controllers/Api/V1/Admin/ProfileController.php`
- `backend/database/migrations/2026_11_08_000004_create_store_settings.php`
- `backend/tests/Feature/SettingsTest.php`
- `backend/tests/settingsReadOnly.php`
- `tests/settingsInteraction.test.mjs`
- `tests/settingsBrowser.mjs`
- `SETTINGS_IMPLEMENTATION_REPORT.md`

Modifiés :

- `src/App.jsx` : route Paramètres protégée et Provider public.
- `src/components/admin/AdminLayout.jsx` : navigation Paramètres/Compte.
- `src/pages/AdminDashboard.jsx` : redirections et suppression des anciens panneaux de démonstration Paramètres/Compte.
- `src/components/common/BrandLogo.jsx`
- `src/components/layout/Header.jsx`
- `src/components/layout/Footer.jsx`
- `src/pages/Contact.jsx`
- `src/pages/Shipping.jsx`
- `src/components/home/StoreFeatures.jsx`
- `src/components/product/OrderBenefits.jsx`
- `src/components/product/OrderForm.jsx`
- `src/components/product/orderValidation.js`
- `src/components/product/productOrder.js`
- `backend/routes/api.php`
- `backend/app/Actions/CreateFirstAdmin.php` : réutilisation de la règle de mot de passe partagée, politique conservée.
- `backend/app/Http/Requests/StoreOrderRequest.php`
- `backend/app/Http/Controllers/Api/V1/OrderController.php`
- `backend/app/Http/Resources/OrderResource.php`
- `backend/app/Models/Order.php`
- `tests/adminAuthentication.test.mjs` : route Paramètres et API publique dans les contrôles.

Les modifications préexistantes du dépôt, notamment la page Rapports, ont été conservées. Aucune dépendance supplémentaire n'a été installée pour les Paramètres.

## Tests et contrôles

- Suite complète Laravel : **52 tests réussis** ; les 11 tests dédiés aux paramètres ont également passé leur dernière exécution ciblée, avec 166 assertions.
- Suite complète React/Node : **63 tests réussis**.
- Contrôles dédiés : chargement, sauvegarde par section, logo valide et rejets des formats dangereux, coordonnées, liens publics, doubles soumissions, conservation des brouillons et erreurs API.
- Commandes : arrêt/reprise, COD désactivé, quantité maximale, seuil inclusif de gratuité, frais en centimes, montants client ignorés, conservation des montants historiques et retries idempotents.
- Profil : compte connecté seulement, e-mail unique/normalisé, mot de passe actuel obligatoire, politique de sécurité, confirmation, hachage et rejet des anciennes sessions.
- Protection : 401 visiteurs, 403 non-Admin, rejet Bearer sur les routes de session, CSRF, limites de débit séparées.
- Non-régression : tests produits, commandes, stock, rapports, authentification et formulaire public réussis.
- MySQL réel : GET public et Admin HTTP 200, valeurs comparées à la base, sauvegarde/lecture de la ligne singleton testée dans une transaction annulée. Aucune valeur de test n'est conservée.
- Empreintes des produits, des commandes avec leurs montants/statuts, et des identifiants Admin comparées avant/après : inchangées. Aucune modification du compte réel ou de son mot de passe n'a été effectuée.
- Chrome : quatre onglets sur PC 1440 px, tablette 768 px et mobile 390 px ; absence de débordement horizontal ; menu mobile ; brouillons après navigation SPA ; parcours de sauvegarde, logo, profil et mot de passe ; remise à zéro des champs sensibles ; erreurs et mise à jour des informations publiques.
- Dans ce contrôle navigateur, les valeurs initiales proviennent du contrôle MySQL réel. L'identité est une identité de test et toutes les écritures sont interceptées : le contrôle n'effectue pas de changement sur le compte réel. Les mutations Laravel sont testées dans SQLite en mémoire.
- Compilation de production contrôlée dans `backend/storage/app/frontend-check`.

Les captures et instantanés de contrôle sont dans `backend/storage/framework/testing/`, ignoré par Git.

Commandes de vérification depuis la racine :

```powershell
node --test tests/*.test.mjs
npm.cmd run build -- --outDir backend/storage/app/frontend-check
node tests/settingsBrowser.mjs
```

Depuis `backend` :

```powershell
php artisan test --compact
php tests/settingsReadOnly.php
```

Le contrôle `settingsReadOnly.php` nécessite le fichier d'empreintes initiales créé avec `--baseline` avant les changements de schéma. Les empreintes ne contiennent aucune donnée personnelle en clair. Le script ne change pas les réglages persistants.

## Points restants

- Aucun blocage fonctionnel identifié lors des contrôles.
- Les brouillons en mémoire ne survivent pas à un rechargement confirmé de la page. Les mots de passe et fichiers ne sont volontairement pas mis en cache.
- Les anciens fichiers de logo ne sont pas supprimés automatiquement.
- Vite conserve son avertissement de taille de bundle et certains tests Vite signalent un port HMR déjà occupé ; ces avertissements n'empêchent pas la compilation ni les tests.
- Aucun déploiement, aucune intégration Meta Pixel ou Conversions API, aucune modification de la page Login.
