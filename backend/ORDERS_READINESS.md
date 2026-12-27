# Commandes ELECTRO ADAM — analyse, changements et blocages

## État actuel

Le fonctionnement réel des commandes n'est pas encore implémenté. Deux prérequis
manquent et ont été signalés avant toute création d'API de commande :

1. `backend/.env` contient encore `DB_CONNECTION=` sans hôte, base ou utilisateur
   renseignés. MySQL91 est démarré, mais aucun accès authentifié à electro_adam
   n'a été vérifié. Les tables présentes réellement dans MySQL ne peuvent donc
   pas être inspectées. Aucun identifiant n'a été deviné ou affiché.
2. Le Backend du dépôt ne contient aucun Model, migration, Controller ou API
   Produits. `src/data/products.js` expose seulement le produit illustratif
   `e88-drone`, marqué `isSample: true`, avec un prix illustratif. Les produits
   Admin proviennent également de fixtures en mémoire. Il n'existe pas de
   correspondance définie entre cet identifiant React et un produit réel MySQL.

La connexion MySQL, les migrations d'authentification et le premier compte Admin
réel de la phase précédente attendent toujours les informations demandées.

## Architecture constatée

- Formulaire : `src/components/product/OrderForm.jsx`.
- Validation : `src/components/product/orderValidation.js`.
- Ancien adaptateur local : `src/components/product/productOrder.js`.
- Page Admin : `src/pages/AdminOrders.jsx`, avec OrdersTable, filtres, pagination,
  détails et impression. Ses données actuelles restent explicitement de démonstration.
- Laravel : les seuls endpoints métier actuels sont ceux de l'authentification
  Admin dans `backend/routes/api.php`. Les middlewares `spa.session`, `auth:sanctum`
  et `admin` existent déjà et doivent être réutilisés.
- Les migrations présentes sont celles du squelette Laravel et l'ajout de users.role.
  Aucune migration orders, order_items ou products n'existe dans le dépôt.

## Changements effectués sans dépendre du catalogue

### Téléphone

La validation du formulaire suit strictement `^0[67][0-9]{8}$` après retrait
des espaces. Les formats 05, +212, 00212, nombres trop courts/longs et séparateurs
autres que des espaces sont refusés avec une erreur arabe. Les chiffres arabes
ne sont pas convertis implicitement : l'expression demandée utilise [0-9].

La même règle est disponible côté Laravel dans `app/Rules/MoroccanMobile.php`,
avec un normaliseur des espaces. Elle est testée mais n'est pas encore attachée
à une API de commande, puisqu'aucune API de création n'est implémentée.

### Villes

`src/data/moroccanCities.js` contient 193 villes/suggestions locales, avec noms
français, noms arabes et variantes courantes. La liste est une aide non exhaustive,
pas une liste de destinations de livraison autorisées.

La nomenclature a pour référence les publications du
[HCP — RGPH 2024](https://www.hcp.ma/file/242342/). Les libellés et alias de recherche
sont adaptés manuellement pour la saisie ; il ne s'agit pas d'un import exhaustif
de toutes les communes, ni d'une garantie de desserte commerciale.

Recherche sans casse, accents, ponctuation ou diacritiques arabes. Exemples : ca,
CASA, dar el beida et الدار البيضاء proposent Casablanca ; fes/FÈS/فاس/fez
proposent Fès. Les alias sont regroupés sans doublons de ville.

`CityField.jsx` conserve le style de l'input, ajoute une liste RTL accessible,
la sélection au pointeur, les flèches, Entrée et Échap. La sélection n'est jamais
obligatoire : seule une ville non vide est exigée. Casablanka, الربااط ou une
ville absente de la liste ne sont pas refusées par la validation.

### Aucun faux succès

L'adaptateur ne fabrique plus de numéro de commande, ne calcule plus de montant
à enregistrer depuis le prix React et n'écrit plus de commande en localStorage.
Il signale clairement l'indisponibilité actuelle du service. Les anciennes
données locales ne sont ni lues, ni importées, ni supprimées.

Le formulaire conserve ses champs en cas d'échec, garde son bouton orange,
prévoit l'état de chargement et un verrou synchrone contre deux soumissions
concurrentes. Ce verrou n'est pas présenté comme une idempotence serveur :
la protection des retries réseau et transactions reste à implémenter avec l'API.

## Fichiers de cette intervention

- `src/components/product/OrderForm.jsx` : intégration du champ ville, état pending,
  verrou de soumission et messages d'indisponibilité.
- `src/components/product/CityField.jsx` : suggestions accessibles.
- `src/components/product/orderValidation.js` : regex mobile stricte, normalisation
  des espaces et validation non vide de la ville.
- `src/components/product/productOrder.js` : retrait de l'enregistrement local
  et blocage explicite en attendant les prérequis réels.
- `src/data/moroccanCities.js` : liste et moteur de recherche local.
- `tests/productOrder.test.mjs` : validations et absence de faux succès.
- `tests/orderFormInteraction.test.mjs` : interactions et conservation des champs.
- `backend/app/Rules/MoroccanMobile.php` et
  `backend/tests/Feature/OrderPhoneValidationTest.php` : règle PHP et test isolé.
- Ce rapport.

La Navbar, le Footer, les composants et données Admin et les autres pages n'ont
pas été modifiés pendant cette intervention. Les changements d'authentification
déjà présents dans le workspace proviennent de la phase précédente.

## Tables et endpoints

- Tables MySQL créées : aucune.
- Migrations MySQL exécutées : aucune.
- POST /api/v1/orders : pas encore implémenté.
- GET /api/v1/admin/orders : pas encore implémenté.
- Aucun produit fictif ajouté pour contourner les prérequis.
- Aucune diminution de stock, aucune suppression de données.

## Tests réalisés

- `node --test tests/orderFormInteraction.test.mjs tests/productOrder.test.mjs` :
  **8 tests réussis**. Mobiles 06/07 avec espaces, refus des autres formats,
  villes FR/AR et variantes, sélection clavier/pointeur, ville libre avec faute,
  quantité invalide, champs RTL et absence de succès/enregistrement local.
- Deux soumissions dans le même tour d'événement ont été exercées : aucune
  confirmation fictive ni écriture locale ; les champs restent disponibles.
  L'idempotence MySQL ne peut pas être testée sans API réelle.
- `php artisan test --no-ansi` : **16 tests réussis, 132 assertions**. La nouvelle
  règle mobile et les protections d'authentification existantes passent. Les tests
  d'authentification utilisent exclusivement SQLite en mémoire, pas MySQL réel.
- `npm.cmd run build -- --outDir backend/storage/app/frontend-check` :
  compilation réussie, 1 770 modules. Le dist existant n'a pas été remplacé.
- Contrôle Git : aucune erreur d'espacement détectée.

Pas de test prétendument réussi pour création réelle, prix MySQL, stock,
produit inexistant, transaction orders/order_items ou affichage d'une vraie
commande dans Admin : ces scénarios attendent les prérequis indiqués.

## Informations requises pour poursuivre la même fonctionnalité

Fournir le compte MySQL autorisé et renseigner son secret directement dans le
`.env` ignoré par Git. Indiquer où se trouve le catalogue réel : schéma existant,
identifiants, prix DECIMAL, indicateur de disponibilité et politique de stock.
S'il n'existe pas, sa préparation avec des produits authentiques doit être
convenue explicitement, sans utiliser les fixtures du Frontend comme vérité métier.

Après vérification de ces informations : inspecter les tables existantes, fixer
la relation product_id, préparer puis appliquer les migrations nécessaires,
implémenter la transaction et l'idempotence, le calcul monétaire côté serveur,
le rate limiting, la confirmation JSON et la lecture Admin protégée. Tester
ensuite le parcours réel MySQL de bout en bout. Aucune autre fonctionnalité
n'est commencée.
