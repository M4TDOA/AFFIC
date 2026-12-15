# AFFIC — Guide complet

AFFIC est un affichage mural pour un bureau, une entrée ou une salle d’équipe. C’est un seul fichier HTML qui roule en plein écran dans un navigateur et fait défiler des pages : l’heure et la météo, les nouvelles, les sports, la bourse, les pannes Internet, les jeux vidéo, la musique, le cinéma, un calendrier, vos annonces et des pages libres que vous dessinez vous-même. Une télécommande, facultative, permet de le changer à partir d’un autre ordinateur, grâce à un petit Worker Cloudflare appelé le **relais**.

Ce guide explique le fonctionnement de chaque morceau, l’installation, l’utilisation au quotidien et la sécurité. Il ne contient aucun secret.

## Sommaire

1. Le système en une minute
2. Les quatre morceaux
3. Notions de base : Cloudflare, Worker et Durable Object
4. L’écran (`ecran/index.html`)
5. La télécommande (`ecran/telecommande.html`)
6. Le relais (`relais/worker.js`)
7. Le site avec comptes
8. Guides pas à pas
9. Dépannage
10. Sécurité
11. Données gardées et durée
12. Glossaire

---

## 1. Le système en une minute

- L’**écran** est un ordinateur branché à une télé ou un moniteur. Il ouvre `index.html` dans un navigateur, en plein écran.
- L’écran fonctionne **tout seul**. Sans relais, il affiche quand même toutes les pages qui n’ont pas besoin de clé.
- Pour le contrôler d’ailleurs, vous déployez le **relais** sur Cloudflare (le forfait gratuit suffit). L’écran et la télécommande y déposent des messages chiffrés, comme dans une boîte aux lettres.
- Vous contrôlez l’écran avec **`telecommande.html`** (une copie du fichier de l’écran ouverte en mode télécommande), ou avec le **site** servi par le relais, où chaque personne se connecte avec son compte et son rôle.

## 2. Les quatre morceaux

| Morceau | Fichier | Où il roule | Ce qu’il fait |
|---|---|---|---|
| Écran | `ecran/index.html` | L’ordinateur d’affichage | Affiche les pages, écoute les commandes |
| Télécommande | `ecran/telecommande.html` | N’importe quel ordinateur | Télécommande complète pour qui connaît le mot de passe de l’écran |
| Relais | `relais/worker.js` | Cloudflare | Boîte aux lettres, lecteur de fils, site avec comptes |
| Outils | `outils/` | Votre ordinateur | Envoyer une nouvelle version, calculer la clé de l’écran |

## 3. Notions de base : Cloudflare, Worker et Durable Object

**Cloudflare** exploite un réseau mondial. Sa plateforme pour développeurs permet de faire rouler de petits programmes près des utilisateurs, sans gérer de serveur.

**Un Worker** est un petit programme JavaScript qui répond aux requêtes web. Il a une adresse comme `https://affic.votre-nom.workers.dev`. Il ne roule que lorsqu’une requête arrive, démarre en quelques millisecondes et ne coûte rien au forfait gratuit à cette échelle.

**Un Durable Object** est un petit espace de stockage rattaché au Worker, avec un seul propriétaire à la fois. Le relais en utilise un par écran (sa boîte aux lettres), un pour les comptes et un pour le journal.

**Les secrets** sont des valeurs gardées dans les réglages du Worker, pas dans son code : la clé du relais, le code de l’écran, le premier administrateur. Lire le code ne les révèle pas.

**Worker ou site web ?** Un site classique sert des fichiers identiques pour tout le monde. Un Worker exécute du code à chaque requête : il peut vérifier une session, un droit, garder des messages et refuser ce qui n’est pas permis. Le site d’AFFIC est servi par le Worker : toutes les vérifications se font sur le serveur.

## 4. L’écran (`ecran/index.html`)

### Les pages

Accueil, météo, prévisions horaires, qualité de l’air, nouvelles, techno, sports, bourse, devises, pannes Internet, jeux vidéo, The Game Awards (jusqu’au gala), musique, cinéma, calendrier, prochain congé, heure dans le monde, éphéméride, astuce TI, trajets et circulation, annonces, pages web et pages libres faites dans l’éditeur visuel. Chaque page s’active ou se désactive et se déplace.

Les pages météo restent cachées tant qu’une latitude et une longitude ne sont pas entrées. Les nouvelles locales commencent vides : ajoutez les fils RSS qui vous intéressent.

### La langue

Paramètres → Général → **Langue de l’affichage** : Automatique (suit le navigateur), français ou anglais. L’interface, les dates et les sources de nouvelles internationales par défaut suivent ce choix.

### Les thèmes

Plusieurs thèmes, certains saisonniers. « Automatique » choisit selon la date (hiver, fêtes, etc.). Chaque thème a un mode clair et un mode sombre; le mode peut suivre l’heure.

### Raccourcis clavier (sur l’écran)

| Touche | Action |
|---|---|
| P | Ouvrir les réglages (mot de passe requis) |
| → / ← | Page suivante / précédente |
| Espace | Pause / reprise |
| F | Plein écran |
| Échap | Fermer les réglages |

### D’où viennent les données

| Données | Source | Clé |
|---|---|---|
| Météo, qualité de l’air | Open-Meteo | Non |
| Alertes météo | Environnement Canada (Canada seulement) | Non |
| Circulation, trajets | TomTom | Oui, gratuite |
| Sports | ESPN | Non |
| Nouvelles | Les fils RSS que vous choisissez | Non |
| Bourse | Finnhub | Oui, gratuite |
| Devises | Frankfurter (Banque centrale européenne) | Non |
| Cinéma | TMDB | Oui, gratuite, usage non commercial |
| Musique | Palmarès Apple Music | Non |
| Pannes Internet | IODA (Georgia Tech) | Non |
| Éphéméride | Wikimedia | Non |

Bien des fils RSS et certaines API refusent d’être lus directement par une page web. L’écran passe alors par la route `/f` du relais, qui va chercher le fil et le garde 5 minutes en cache.

### Où sont gardés les réglages

Dans la mémoire du navigateur de l’écran (`localStorage`, clé `sti-reglages`). Une version reçue à distance y est aussi gardée : on peut mettre l’écran à jour sans toucher au fichier.

### Le filet de sécurité des mises à jour

Quand l’écran reçoit une nouvelle version, il la garde et recharge la page. Si elle **n’a pas fini de démarrer en 60 secondes**, il l’abandonne et revient à la version du fichier. L’historique des versions permet de revenir en arrière en un clic.

## 5. La télécommande (`ecran/telecommande.html`)

Le même fichier que l’écran, ouvert en mode télécommande. Elle montre tous les réglages de l’écran contrôlé, plus des commandes rapides (précédente, pause, suivante, recharger). Elle demande l’adresse et la clé du relais, le code et le mot de passe de l’écran. Gardez-la pour vous : elle contient les mêmes secrets que l’écran.

## 6. Le relais (`relais/worker.js`)

### Les routes

| Route | Rôle | Protection |
|---|---|---|
| `/` | Le site : connexion, puis télécommande complète | Session |
| `/api/…` | Actions du site (connexion, commandes, comptes, journal, guide) | Session + droit du compte + même origine |
| `/t/{sujet}` | Boîte aux lettres : déposer (POST), lire (GET) ou écouter en direct (WebSocket) | Clé du relais |
| `/f?u=…` | Lire un fil RSS ou une API pour l’écran (cache 5 min, 5 Mo max) | Clé du relais |
| `/yt` | Petite page qui intègre une vidéo YouTube | Aucune (affichage seulement) |
| `/ping` | Répond « ok » | Aucune |

### Les règles des boîtes aux lettres

| Règle | Valeur |
|---|---|
| Plus gros message | 64 000 octets (les gros messages sont coupés en morceaux de 30 000 caractères) |
| Messages gardés par sujet | Les 300 derniers |
| Âge maximal | 12 heures |
| Sujet vidé après | 24 heures sans message |

### Le chiffrement

Chaque commande et chaque réponse sont chiffrées **dans le navigateur** avec AES-GCM 256. La clé vient du mot de passe et du code de l’écran (PBKDF2, 150 000 itérations). Le relais ne voit que du texte chiffré : il ne peut ni lire ni fabriquer une commande.

### Le journal du relais

Le relais note chaque message déposé et chaque connexion en direct : heure, écran, sens, taille, et le compte quand le message vient du site. Il tient aussi la liste des écrans vus. Tout est effacé après **30 jours**. Le contenu des messages n’est jamais noté.

## 7. Le site avec comptes

### Se connecter

Ouvrez l’adresse du Worker. Connectez-vous avec votre nom d’utilisateur et votre mot de passe. Un mot de passe temporaire doit être changé à la première connexion. Une session dure 12 heures.

### Les rôles

| Droit | Observateur | Suggestions | Navigation | Contenu | Contrôle complet | Administrateur |
|---|---|---|---|---|---|---|
| Voir l’état de l’écran | Oui | Oui | Oui | Oui | Oui | Oui |
| Envoyer des suggestions | – | Oui | Oui | Oui | Oui | Oui |
| Changer de page, pause | – | – | Oui | Oui | Oui | Oui |
| Modifier le message d’alerte | – | – | – | Oui | Oui | Oui |
| Tous les réglages de l’écran | – | – | – | – | Oui | Oui |
| Recharger l’écran | – | – | – | – | Oui | Oui |
| Mises à jour, versions, clés et sauvegarde | – | – | – | – | Oui | Oui |
| Approuver les suggestions | – | – | – | Oui | Oui | Oui |
| Gérer les comptes et lire les journaux | – | – | – | – | – | Oui |

« Personnalisé » permet de choisir les droits un par un. Le site cache ce qu’un compte ne peut pas utiliser, mais la vraie protection est dans le relais : une demande sans le droit est refusée, même fabriquée à la main.

### Les sections du site

- **État et contrôle** : page affichée, pause, suivante, recharger.
- **Message d’alerte** : le bandeau en haut de l’écran.
- **Réglages** : tous les réglages de l’écran, comme dans la télécommande.
- **Suggestions** : proposer une nouvelle page, une alerte ou une idée; pour une page, les responsables indiquent où elle en est (prévue, en cours, terminée).
- **Comptes**, **Journal**, **Journal du relais** (administrateurs).
- **Guide et info** : ce guide, téléchargeable en page web ou en Markdown.

## 8. Guides pas à pas

### 8.1 Installer l’écran

1. Téléchargez le dépôt.
2. Ouvrez `ecran/index.html` dans un éditeur de texte et remplacez `changez-moi` sur la ligne `const PASSWORD` par votre propre mot de passe.
3. Copiez le fichier sur l’ordinateur d’affichage et ouvrez-le dans Chrome ou Edge, en plein écran (mode kiosque : `msedge --kiosk "file:///C:/affic/index.html" --edge-kiosk-type=fullscreen`).
4. Appuyez sur **P**, entrez le mot de passe et réglez au minimum : la langue, le nom de l’écran, la ville, la latitude et la longitude, le fuseau horaire.
5. Choisissez vos pages, ajoutez vos fils RSS, puis **Enregistrer**.

### 8.2 Déployer le relais

Option A, avec Wrangler (recommandé) :

```
cd relais
npx wrangler deploy
npx wrangler secret put RELAY_KEY
npx wrangler secret put ADMIN_USER
npx wrangler secret put ADMIN_PASSWORD
```

Option B, dans le tableau de bord Cloudflare : créez un Worker, collez le contenu de `relais/worker.js`, ajoutez une liaison Durable Object nommée `RELAY` pour la classe `Relay`, puis les secrets dans Settings → Variables and Secrets.

`RELAY_KEY` est une longue chaîne aléatoire de votre choix. `ADMIN_USER` et `ADMIN_PASSWORD` créent le premier administrateur, qui devra changer son mot de passe à la première connexion.

### 8.3 Relier l’écran au relais

Sur l’écran : **P** → Télécommande. Entrez l’adresse et la clé du relais, cochez **Accepter les commandes de la télécommande** et notez le code de l’écran. Enregistrez.

### 8.4 Activer le site pour un écran

Le site parle à un écran. Donnez deux autres secrets au relais :

- `SCREEN_CODE` : le code de l’écran de l’étape 8.3;
- `SCREEN_KEY` : ouvrez `outils/cle-ecran.html` dans un navigateur, entrez le code et le mot de passe de l’écran, copiez le résultat.

### 8.5 Créer un compte

Administrateur → **Comptes** → Nouveau compte. Choisissez un nom d’utilisateur, un mot de passe temporaire et un rôle. Donnez-les à la personne.

### 8.6 Publier un message d’alerte

Section **Message d’alerte**, écrivez le texte, **Publier**. Pour l’enlever : **Enlever le message**.

### 8.7 Mettre l’écran à jour

À partir de la télécommande : section **Mise à jour**, choisissez le nouveau `index.html`, envoyez. Ou de votre ordinateur : `node outils/push.mjs push ecran/index.html` (le code de l’écran est lu dans `AFFIC_CODE` ou `outils/.code-ecran`).

### 8.8 Reconstruire le relais après un changement

```
pip install markdown
python3 relais/src/build.py
```

Cela reconstruit `relais/worker.js` et `ecran/telecommande.html`, en retirant le mot de passe et les clés de la copie servie par le site. Déployez ensuite de nouveau.

## 9. Dépannage

| Symptôme | À vérifier |
|---|---|
| La télécommande dit que l’écran ne répond pas | Écran allumé, « Accepter les commandes » coché, même adresse et clé de relais, même code d’écran |
| « Le relais refuse la clé » | La clé de l’écran doit être identique à `RELAY_KEY` |
| Relais injoignable | Adresse, pare-feu (certains réseaux bloquent `*.workers.dev`), Internet |
| Pages de nouvelles vides | L’adresse du fil, et si le relais est réglé (bien des fils en ont besoin) |
| Pages météo absentes | Latitude et longitude vides |
| Connexion refusée plusieurs fois | Blocage après 5 échecs par compte ou 20 par adresse, pendant 15 minutes |

## 10. Sécurité

### Ce qui protège le système

- Les commandes sont chiffrées de bout en bout; le relais ne peut pas les lire.
- Les mots de passe sont gardés en empreintes PBKDF2, jamais en clair.
- Les sessions utilisent un témoin HttpOnly, Secure, SameSite=Strict.
- Un nom d’utilisateur inconnu prend le même temps à vérifier qu’un vrai; les comparaisons sont à temps constant.
- Chaque écriture vérifie l’origine et le droit du compte sur le serveur.
- Les actions refusées sont notées. Les messages d’erreur restent généraux.
- En-têtes de sécurité stricts (CSP, Permissions-Policy, COOP, frame-ancestors none).
- Un administrateur peut déconnecter tout le monde d’un coup.

### Les règles à suivre

- Ne partagez jamais `index.html` ni `telecommande.html` une fois votre mot de passe et vos clés dedans.
- Ne versionnez jamais `outils/.code-ecran`, `.dev.vars` ni aucun secret.
- Utilisez un long mot de passe pour l’écran et pour chaque compte.
- Donnez à chaque personne le plus petit rôle dont elle a besoin.

### Si une clé ou un mot de passe a fui

1. Changez le mot de passe de l’écran, puis le code de l’écran (section Télécommande).
2. Changez `RELAY_KEY`, puis la clé sur l’écran.
3. Recalculez et mettez à jour `SCREEN_CODE` et `SCREEN_KEY`.
4. Déconnectez tout le monde et réinitialisez les comptes touchés.

## 11. Données gardées et durée

| Donnée | Où | Durée |
|---|---|---|
| Réglages de l’écran | Navigateur de l’écran | Jusqu’à un changement |
| Messages des boîtes aux lettres | Relais | 12 heures au plus |
| Journal du relais | Relais | 30 jours |
| Journal des comptes | Relais | 300 dernières actions |
| Sessions | Relais | 12 heures |
| Suggestions | Relais | Jusqu’à leur suppression |

## 12. Glossaire

- **Relais** : le Worker Cloudflare qui passe les messages entre l’écran et les télécommandes.
- **Code de l’écran** : le nom de la boîte aux lettres de l’écran dans le relais.
- **Clé du relais** : un secret partagé qui garde les inconnus hors des boîtes aux lettres.
- **Mot de passe de l’écran** : protège les réglages et sert à chiffrer les commandes.
- **Durable Object** : stockage rattaché au Worker.
- **Mode kiosque** : le navigateur en plein écran, sans barres.
