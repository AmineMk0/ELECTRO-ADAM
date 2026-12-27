# ELECTRO ADAM — Meta Pixel et Conversions API

## Livraison et état réel

La page autonome **Meta Pixel** est accessible à `/admin/meta-pixel`, directement dans la Sidebar desktop et mobile, près des paramètres. Elle réutilise le formulaire `MetaSettingsPanel` et le Layout Admin existants. L'ancien onglet dans `/admin/settings` reste disponible et utilise ce même composant, sans dupliquer les API ou le suivi. Le formulaire gère l'identifiant Pixel, le token CAPI, les trois activations global/navigateur/serveur, les quatre événements et le code Test Events.

### Accès autonome ajouté à la Sidebar

Fichiers de cette correction d'accès : `src/pages/AdminMetaPixel.jsx` (créé), `src/App.jsx`, `src/components/admin/AdminLayout.jsx`, `tests/adminAuthentication.test.mjs`, `tests/metaBrowser.mjs` et ce rapport (modifiés). La nouvelle route réutilise `AdminRoute`, `AdminLayout` et `MetaSettingsPanel`. L'entrée « Meta Pixel » avec icône Radar se trouve entre Rapports et Paramètres et utilise l'état actif commun aux autres pages.

Les API Laravel, le chiffrement du token, les règles de consentement et le déclenchement Purchase ne sont pas modifiés par cette correction. Aucune migration n'est ajoutée ou exécutée pour cette page. Le test navigateur contrôle désormais le clic Sidebar, l'URL autonome, l'état actif, l'accès mobile, la sauvegarde, le rechargement et la persistance d'un interrupteur désactivé puis réactivé. Les écritures navigateur restent interceptées ; les sauvegardes Laravel et le masquage sont vérifiés dans les tests isolés existants et les lectures/chiffrements MySQL dans le contrôle transactionnel annulé.

Le suivi est **désactivé par défaut**. Aucun Pixel réel ni token réel n'a été configuré pendant l'intervention. Aucune conversion n'a été envoyée à Meta. Les mutations et appels marketing des tests sont isolés ou interceptés.

Les vérifications locales couvrent les contrats Pixel/CAPI, les paramètres, le chiffrement, le consentement, les queues et le parcours du formulaire. La réception effective et la déduplication dans **votre compte Meta** restent à vérifier après configuration, selon la procédure ci-dessous.

## Déclenchement des événements

| Événement | Déclencheur | Données |
|---|---|---|
| PageView | Navigation publique avec consentement enregistré | Chemin public sans query string ni fragment |
| ViewContent | Détails d'un produit réellement chargé | Identifiant, nom, prix serveur, MAD, type product |
| InitiateCheckout | Premier focus dans le formulaire ou véritable tentative d'envoi | Produit réel, quantité, valeur calculée côté serveur |
| Purchase | Création réussie de la commande dans la transaction Laravel | Montant enregistré, MAD, identifiants produits, quantité, contenu et UUID serveur |

**Purchase n'attend aucune confirmation Admin.** Une commande au statut `new` suffit, dès son enregistrement réussi et sous réserve des réglages et du consentement. Une validation échouée ne crée aucun événement Purchase.

Le serveur attribue `orders.meta_purchase_event_id` à la nouvelle commande. Si le suivi Purchase est autorisé, il crée l'événement et son travail de file dans la transaction de commande. Le worker ne peut lire ces lignes qu'après commit. L'appel HTTP à Meta est effectué par ce worker, jamais dans le chemin de création de commande.

La réponse de commande contient `tracking` uniquement si une conversion autorisée a été enregistrée pour ce visiteur. React déclenche alors le Pixel à partir du descripteur serveur, après une nouvelle vérification de configuration. L'indisponibilité du Pixel, de Meta ou d'un appel d'analytics ne transforme pas une commande enregistrée en échec.

Le montant Purchase provient de `orders.total`, y compris les frais appliqués à cette commande. Aucun prix actuel d'un produit n'est utilisé pour reconstruire un Purchase différé. Les événements ViewContent/InitiateCheckout utilisent les prix réels du catalogue, calculés par Laravel ; les prix et devises proposés par le navigateur ne sont pas acceptés comme source fiable.

## Protection contre les doublons

- Identifiant UUID généré côté Laravel pour Purchase, conservé dans la commande et dans le registre des conversions.
- `event_name = Purchase` et identifiant identiques côté Pixel et CAPI.
- Pixel : `fbq('trackSingle', pixelId, 'Purchase', customData, {eventID: eventId})`.
- CAPI : `event_name`, `event_id`, `event_time`, `action_source: website`, `custom_data` et `user_data`.
- Contrainte unique sur `meta_conversion_events.order_id` et clé primaire UUID sur les événements.
- Conservation du mécanisme `submission_id` des commandes. Les métadonnées marketing sont exclues de son hash métier : un changement de consentement ne crée pas artificiellement une nouvelle commande lors d'un retry.
- Verrou d'envoi du formulaire pendant la requête ; protection contre le deuxième clic d'un double-clic et contre la répétition de la touche Entrée.
- Une nouvelle commande volontaire, après réussite, obtient un nouveau `submission_id` et un nouveau Purchase UUID. Aucun blocage par numéro de téléphone ou par identité du client n'a été ajouté.
- Déduplication en mémoire des événements logiques lors des re-renders/StrictMode, marqueurs de session pour les événements Pixel et absence de Purchase automatique au rechargement.
- Identifiant inchangé lors d'un retry CAPI, même si Meta a reçu une requête dont la réponse s'est perdue.
- Lease serveur et verrouillage des événements : plusieurs jobs du même événement ne provoquent pas plusieurs envois concurrents.
- `updateStatus` ne crée et ne renvoie aucun nouvel événement de conversion.
- Les événements trop anciens ne sont plus envoyés : fenêtre opérationnelle de 24 heures pour limiter les envois tardifs et préserver une déduplication cohérente.

La déduplication finale entre Browser et Server dépend du traitement Meta et doit être contrôlée dans Events Manager. Les tests locaux prouvent la correspondance des identifiants et l'absence de doubles déclenchements applicatifs ; ils ne remplacent pas cette vérification externe.

## Consentement et données

Une interface de consentement reprend la palette du site. Le refus ne bloque pas la consultation ni les commandes. Un bouton « تفضيلات الخصوصية » permet de rouvrir le choix et de retirer l'accord.

Le consentement est enregistré côté serveur et relié à un cookie **HttpOnly**, chiffré par Laravel, SameSite Lax, avec une durée maximale de 180 jours. Le mode Secure suit la configuration HTTPS de l'application. Aucun token CAPI n'est stocké dans un cookie, localStorage ou sessionStorage.

Le serveur vérifie ce consentement pour chaque événement et pour l'achat, indépendamment du booléen envoyé par le client. Les commandes sans consentement ne créent pas de conversion ; un accord ultérieur ne crée pas de Purchase rétroactif pour ces commandes.

Avant accord : aucun chargement du script Pixel, aucun événement marketing et aucune collecte des identifiants `_fbp`/`_fbc` par ce service. Le script est chargé une seule fois par document. Le service utilise `trackSingle`, désactive la configuration automatique et ne transmet pas de données d'advanced matching au `fbq('init')`.

Après accord, CAPI utilise les seules données prévues ici : adresse IP et user-agent, identifiants `_fbp`/`_fbc` valides lorsqu'ils sont disponibles, et téléphone de la commande normalisé en chiffres avec indicatif 212 puis SHA-256. Le nom, l'e-mail, le quartier, l'adresse et la ville du client ne sont pas transmis à Meta par cette intégration.

Les données temporaires de matching sont chiffrées dans l'outbox, puis effacées après acceptation, échec définitif, retrait du consentement ou expiration. Les métadonnées de déduplication restent dans le registre. Le worker vérifie à nouveau consentement et réglages juste avant l'envoi ; des verrous sérialisent l'envoi en cours avec un retrait ou un changement de configuration.

Le retrait stoppe immédiatement les événements navigateur, révoque le consentement Pixel, supprime les cookies Meta accessibles et annule les envois encore en attente. Les réponses de configuration anciennes ne peuvent pas réactiver un refus local. Les autres onglets sont informés par BroadcastChannel. Un retrait ne peut pas reprendre des données déjà reçues par Meta. Si sa sauvegarde serveur échoue, l'interface l'indique et propose de réessayer, tout en gardant le navigateur arrêté.

La page de confidentialité a été adaptée pour décrire factuellement ces échanges. Cette livraison implémente ces contrôles techniques ; elle ne constitue pas une certification juridique générale du magasin.

## Configuration sécurisée et diagnostic

- Token stocké avec le cast `encrypted` de Laravel, en utilisant l'APP_KEY existante, sans régénération de clé.
- Champ masqué après sauvegarde ; les réponses Admin renvoient uniquement `token_present` et une valeur masquée constante. Un nouveau token peut être fourni pour remplacer l'ancien, ou supprimé explicitement.
- Le token saisi dans le formulaire est effacé après sauvegarde et n'est jamais conservé dans les brouillons des paramètres. Il n'est pas renvoyé par l'API, intégré au bundle React ou transmis par React à Graph API.
- Validation de l'identifiant numérique, des champs d'activation, des caractères de contrôle du token et du code de test.
- Les paramètres publics sont une liste explicite de champs non sensibles. Ils n'incluent ni token, ni masque, ni code de test, ni diagnostics privés.
- Graph API centralisée en **v26.0**, version utilisée par le [SDK officiel Meta consulté](https://raw.githubusercontent.com/facebook/facebook-python-business-sdk/main/facebook_business/apiconfig.py).
- Appels HTTPS au seul hôte `graph.facebook.com`, token dans le header Authorization, redirects désactivés, timeouts de connexion 3 s et de requête 8 s.
- Les erreurs persistées sont des codes sûrs. Les messages bruts Meta et les exceptions HTTP contenant potentiellement des informations sensibles ne sont pas renvoyés au navigateur.

Le bouton « اختبار الاتصال » soumet un diagnostic asynchrone. Il effectue un **GET en lecture seule** sur l'identifiant enregistré, via le worker, sans créer d'événement fictif. L'interface affiche « en attente » jusqu'au résultat, la date du test, un succès d'accès ou une erreur. Un résultat de lecture réussi est explicitement présenté comme **accès à l'identifiant**, pas comme preuve de réception des événements ni d'attribution publicitaire.

Changer la configuration invalide l'ancien diagnostic. Un résultat de test devenu obsolète ne peut pas remplacer le résultat de la nouvelle configuration. Il faut vérifier la réception réelle dans Test Events.

## Files, retries et exploitation

La connexion de queue `meta` utilise la base de données et la file `meta`, avec la table dédiée `meta_tracking_jobs`. Elle est explicite, même lorsque `.env` conserve `QUEUE_CONNECTION=sync`. Cela évite de mettre le réseau Meta dans la durée de réponse d'une commande.

Les jobs ne contiennent qu'un UUID d'événement ou de diagnostic, jamais le token ni les données client. En cas d'erreur transitoire HTTP/transport, le registre programme jusqu'à six tentatives CAPI, avec temporisation croissante. Les erreurs terminales restent visibles sous forme de codes sûrs. Le lease permet une reprise après interruption du worker sans envoi parallèle.

`meta:retry`, planifiée chaque minute, réinsère les événements en attente abandonnés et applique l'expiration des données temporaires. Si l'insertion initiale du job échoue, la commande peut rester enregistrée et son outbox est récupérée par cette tâche.

Le worker et l'ordonnanceur locaux ont été démarrés et leur fonctionnement à vide a été vérifié. Ils n'envoient rien tant que la configuration est inactive et que la file ne contient pas d'événement autorisé. Après un redémarrage de l'ordinateur, depuis `backend` :

```powershell
php artisan queue:work meta --queue=meta --sleep=1 --tries=100 --timeout=20
php artisan schedule:work
```

En exploitation, maintenir le worker dans un gestionnaire de processus et exécuter le scheduler Laravel chaque minute. L'accès HTTPS sortant à Meta et une configuration Laravel HTTPS/CORS/cookies cohérente sont nécessaires. Aucun hébergement ou déploiement n'a été effectué ici.

## Migrations

Ajoutée et appliquée de manière ciblée :

`backend/database/migrations/2026_11_09_000001_add_meta_tracking.php`

Elle crée :

- `meta_tracking_settings` : configuration singleton, token chiffré, activations et diagnostic.
- `marketing_consents` : préférence serveur, expiration et retrait.
- `meta_conversion_events` : registre unique et outbox chiffrée.
- `meta_tracking_jobs` : file dédiée.
- Deux colonnes nullable sur `orders` : `meta_purchase_event_id` et `meta_consent_id`.

La migration native existante `0001_01_01_000002_create_jobs_table.php`, encore en attente dans cette base, a également été appliquée pour fournir les tables de queue standard et le journal d'échecs natif Laravel. Son code n'a pas été modifié.

Aucune suppression, aucun seeder de conversions et aucune réinitialisation n'ont été exécutés. Aucun événement n'a été créé pour les commandes historiques. Les empreintes des commandes, produits, réglages du magasin et identifiants Admin sont restées identiques.

## API

| Méthode et chemin | Usage |
|---|---|
| `GET /api/v1/admin/settings/meta` | Configuration masquée, diagnostic et état du registre |
| `PUT /api/v1/admin/settings/meta` | Sauvegarde, remplacement/suppression du token et activation des événements |
| `POST /api/v1/admin/settings/meta/test` | Diagnostic en lecture seule, réponse 202 puis résultat via GET |
| `GET /api/v1/store/meta-config` | Paramètres non sensibles et préférence de consentement du visiteur |
| `POST /api/v1/store/marketing-consent` | Accord, refus ou retrait, cookie HttpOnly |
| `POST /api/v1/store/meta-events` | PageView/ViewContent/InitiateCheckout uniquement ; Purchase forgé refusé |

Les routes Admin réutilisent `spa.session`, `auth:sanctum`, `admin` et la protection CSRF. Le diagnostic est limité à 5/minute. Les routes publiques d'écriture utilisent la session SPA, CSRF et des limites distinctes. L'API publique de commande existante est enrichie avec des métadonnées optionnelles et un descripteur `tracking`, sans exposer les informations client.

## Fichiers créés

- `src/services/metaTracking.js`
- `src/context/MetaTrackingContext.jsx`
- `src/components/admin/MetaSettingsPanel.jsx`
- `backend/config/meta.php`
- `backend/database/migrations/2026_11_09_000001_add_meta_tracking.php`
- `backend/app/Models/MetaTrackingSetting.php`
- `backend/app/Models/MarketingConsent.php`
- `backend/app/Models/MetaConversionEvent.php`
- `backend/app/Services/MetaConsent.php`
- `backend/app/Services/MetaTracking.php`
- `backend/app/Services/MetaConversionsApi.php`
- `backend/app/Services/MetaEventDelivery.php`
- `backend/app/Jobs/SendMetaEvent.php`
- `backend/app/Jobs/TestMetaConnection.php`
- `backend/app/Console/Commands/RetryMetaEvents.php`
- `backend/app/Http/Controllers/Api/V1/Admin/MetaSettingsController.php`
- `backend/app/Http/Controllers/Api/V1/MetaPublicController.php`
- `backend/tests/Feature/MetaTrackingTest.php`
- `backend/tests/metaReadOnly.php`
- `tests/metaTracking.test.mjs`
- `tests/metaBrowser.mjs`
- `META_TRACKING_REPORT.md`

## Fichiers modifiés

- `src/App.jsx` : provider de suivi sur les seules routes publiques.
- `src/pages/AdminSettings.jsx` : cinquième onglet Meta, composants et styles existants conservés.
- `src/pages/ProductDetail.jsx` : ViewContent après chargement réel.
- `src/components/product/OrderForm.jsx` : début de checkout, succès de commande et protection des doubles clics.
- `src/components/product/productOrder.js` : métadonnées marketing seulement si autorisées.
- `src/pages/PrivacyPolicy.jsx` : information sur le consentement et les échanges Meta.
- `backend/app/Http/Requests/StoreOrderRequest.php` : métadonnées optionnelles validées.
- `backend/app/Http/Controllers/Api/V1/OrderController.php` : UUID stable et capture après création, sans modification du changement de statut.
- `backend/app/Models/Order.php` : masquage des références internes de tracking.
- `backend/config/queue.php` : connexion dédiée, sans changement de la connexion par défaut.
- `backend/routes/api.php`, `backend/routes/console.php`.
- `tests/adminAuthentication.test.mjs` : prise en compte de la nouvelle configuration publique dans les mocks.

La page Login et son contrôleur n'ont pas été modifiés. Aucune dépendance supplémentaire n'a été installée pour Meta.

## Résultats des contrôles

- Suite complète Laravel : **64 tests réussis**, avec contrôles ciblés complémentaires de la reprise de file.
- Suite complète Node/React : **69 tests réussis**.
- Douze tests Laravel dédiés à Meta : chiffrement/masquage, refus des accès non autorisés, CSRF, consentement, capture Purchase au statut new, queue indépendante du réseau, conservation des montants, identifiants stables, seconde commande, absence d'événement lors d'un échec ou d'un changement de statut, retries, lease, reprise après panne d'insertion de queue, expiration et diagnostic sans conversion fictive.
- Six tests du service navigateur : script unique, événements logiques sans doublons, eventID, modes navigateur/CAPI, refus/retrait, protection contre les réponses de configuration anciennes et erreurs sans conséquence pour le checkout.
- Chrome : onglet Meta sur PC/tablette/mobile sans débordement ; token saisi effacé et uniquement masqué en lecture ; diagnostic asynchrone ; zéro script et zéro événement avant accord ; PageView, ViewContent, InitiateCheckout ; Purchase uniquement après succès ; achat échoué sans Purchase ; deux commandes volontaires avec deux identifiants ; rechargement sans nouveau Purchase ; retrait puis commande toujours possible sans tracking.
- Le test navigateur utilise des produits et paramètres réels lus dans MySQL, mais une identité isolée, des commandes interceptées et un SDK Meta intercepté. Aucune de ces commandes n'est créée dans la boutique et aucun événement n'est envoyé à Meta.
- MySQL réel : API publique et Admin en lecture vérifiées ; token chiffré et masquage vérifiés dans une transaction annulée ; aucun token de test conservé, aucun consentement/conversion/job de test persistant.
- Worker à vide et scheduler vérifiés ; les tâches `meta:retry` se terminent correctement.
- Compilation de production réussie. L'avertissement Vite de taille de bundle demeure.

Commandes utiles :

```powershell
# Depuis la racine
node --test tests/*.test.mjs
npm.cmd run build -- --outDir backend/storage/app/frontend-check
node tests/metaBrowser.mjs

# Depuis backend
php artisan test --compact
php tests/metaReadOnly.php
php artisan schedule:list
```

Les captures, produits publics de contrôle et empreintes non réversibles sont dans `backend/storage/framework/testing/`, ignoré par Git. Le contrôle MySQL attend les empreintes initiales créées avec `metaReadOnly.php --baseline` avant les migrations.

## Vérification à faire dans votre compte Meta

1. Ouvrir Events Manager, sélectionner la source web correcte et relever son Pixel/Dataset ID. Utiliser cette même source pour le navigateur et CAPI.
2. Générer un token CAPI possédant les autorisations de cette source, puis le saisir **dans le champ masqué du Dashboard**, pas dans un message, un fichier React ou un dépôt.
3. Dans « الإعدادات → Meta Pixel », enregistrer l'ID et le token, activer le suivi, Pixel, CAPI et les événements souhaités.
4. Ouvrir **Test Events** dans Events Manager, copier le code serveur et l'enregistrer dans `Test Event Code` du Dashboard. Le supprimer avant l'usage hors test.
5. Cliquer sur « اختبار الاتصال ». Attendre la fin de l'état en attente. Un accès vérifié confirme seulement la lecture de l'identifiant ; si l'accès échoue, vérifier le token, les droits, le worker, l'accès HTTPS sortant et le certificat TLS du serveur.
6. Ouvrir la boutique publique avec un navigateur sans blocage de Pixel, accepter le suivi, visiter un produit et commencer son formulaire. Contrôler PageView, ViewContent et InitiateCheckout dans l'outil Meta, avec la source Browser et/ou Server selon les canaux activés.
7. Pour Purchase, utiliser la **prochaine commande réellement souhaitée et consentie**, ou un environnement de test isolé. Ne pas créer de faux achats dans la boutique pour remplir les statistiques. Après son enregistrement, le serveur doit l'avoir au statut `new` et le worker doit envoyer son événement sans confirmation Admin.
8. Dans les détails Meta, comparer Browser `eventID` et Server `event_id`, nom Purchase, valeur enregistrée, MAD, produits et quantité. Vérifier que Meta indique la déduplication des deux sources au lieu de deux achats distincts.
9. Confirmer cette même commande côté Admin : aucun nouveau Purchase ne doit apparaître. Le test local couvre déjà ce scénario sans conversion réelle.
10. Vérifier également refus et retrait du consentement ainsi que désactivation des canaux. Les commandes doivent continuer normalement quand seul le suivi est désactivé.

La réception réelle dans Events Manager, la qualité de correspondance et l'attribution publicitaire n'ont pas été attestées sans accès à votre source Meta. La livraison n'annonce donc pas un compte « connecté » ou des événements reçus avant cette vérification.

Références techniques : [version du SDK officiel Meta](https://raw.githubusercontent.com/facebook/facebook-python-business-sdk/main/facebook_business/apiconfig.py), [contrat officiel d'événement serveur et déduplication par nom/ID](https://raw.githubusercontent.com/facebook/facebook-python-business-sdk/main/facebook_business/adobjects/serverside/event.py), [Events Manager](https://www.facebook.com/events_manager2/).
