# AFFIC : guide complet

AFFIC est un affichage mural pour un bureau, une entrée ou une salle d’équipe. C’est un seul fichier HTML qui roule en plein écran dans un navigateur et fait défiler des pages : l’heure et la météo, les nouvelles, les sports, la bourse, les pannes Internet, les jeux vidéo, la musique, le cinéma, un calendrier, vos annonces et des pages libres que vous dessinez vous-même. Une télécommande, facultative, permet de le changer à partir d’un autre ordinateur, grâce à un petit Worker Cloudflare appelé le **relais**.

Ce guide explique le fonctionnement de chaque morceau, l’installation, l’utilisation au quotidien et la sécurité. Il ne contient aucun secret.

## Sommaire

1. Le système en une minute
2. Les quatre morceaux
3. Notions de base : Cloudflare, Worker et Durable Object
4. L’écran
5. La page d’installation
6. Le relais
7. Le site avec comptes
8. Guides pas à pas
9. Dépannage
10. Sécurité
11. Données gardées et durée
12. Glossaire

---

## 1. Le système en une minute

- L’**écran** est un ordinateur branché à une télé ou un moniteur. Il ouvre votre `affic.html` dans un navigateur, en plein écran.
- L’écran fonctionne **tout seul**. Sans relais, il affiche quand même toutes les pages qui n’ont pas besoin de clé.
- Pour le contrôler d’ailleurs, vous déployez le **relais** sur Cloudflare (le forfait gratuit suffit). L’écran et la télécommande y déposent des messages chiffrés, comme dans une boîte aux lettres.
- Vous contrôlez l’écran avec la **télécommande en ligne**, un site servi par votre relais, où chaque personne se connecte avec son compte et son rôle.

## 2. Les quatre morceaux

| Morceau | Fichier | Où il roule | Ce qu’il fait |
|---|---|---|---|
| Page d’installation | [m4tdoa.github.io/AFFIC/setup](https://m4tdoa.github.io/AFFIC/setup/?lang=fr) | Votre navigateur | Prépare votre `affic.html` et les clés du relais |
| Écran | `affic.html`, fait à partir de `screen/index.html` | L’ordinateur d’affichage | Affiche les pages, écoute les commandes |
| Relais | `relay/worker.js` | Cloudflare | Boîte aux lettres, lecteur de fils, télécommande en ligne avec comptes |
| Ligne de commande | `tools/push.mjs` | Votre ordinateur | Facultatif : envoyer des commandes et des mises à jour par script |

## 3. Notions de base : Cloudflare, Worker et Durable Object

**Cloudflare** exploite un réseau mondial. Sa plateforme pour développeurs permet de faire rouler de petits programmes près des utilisateurs, sans gérer de serveur.

**Un Worker** est un petit programme JavaScript qui répond aux requêtes web. Il a une adresse comme `https://affic.votre-nom.workers.dev`. Il ne roule que lorsqu’une requête arrive, démarre en quelques millisecondes et ne coûte rien au forfait gratuit à cette échelle.

**Un Durable Object** est un petit espace de stockage rattaché au Worker, avec un seul propriétaire à la fois. Le relais en utilise un par écran (sa boîte aux lettres), un pour les comptes et un pour le journal.

**Les secrets** sont des valeurs gardées dans les réglages du Worker, pas dans son code : la clé du relais, le code de l’écran, le premier administrateur. Lire le code ne les révèle pas.

**Worker ou site web ?** Un site classique sert des fichiers identiques pour tout le monde. Un Worker exécute du code à chaque requête : il peut vérifier une session, un droit, garder des messages et refuser ce qui n’est pas permis. Le site d’AFFIC est servi par le Worker : toutes les vérifications se font sur le serveur.

## 4. L’écran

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

## 5. La page d’installation

Elle prépare votre `affic.html` dans votre navigateur. Votre mot de passe et vos clés ne sont pas envoyés.

Vos choix sont écrits sur une ligne au début du fichier, dans le bloc nommé `affic-setup`. L’écran les prend la première fois qu’il ouvre le fichier. Ensuite, les changements faits sur l’écran ou avec la télécommande l’emportent, jusqu’à ce que vous ouvriez un fichier où un choix a changé.

Gardez une copie de `affic.html`. Ouvrez-la de nouveau sur la page d’installation pour la changer, ou pour obtenir la dernière version avec les mêmes réglages.

## 6. Le relais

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

### 8.1 Préparer l’écran

1. Ouvrez la [page d’installation](https://m4tdoa.github.io/AFFIC/setup/?lang=fr).
2. Choisissez le nom, la ville, les pages, le thème et le mot de passe. L’aperçu montre le résultat.
3. Ajoutez la télécommande (8.2), ou choisissez **Non, seulement l’écran**.
4. Téléchargez `affic.html`.

### 8.2 Ajouter la télécommande

1. Sur la page d’installation, appuyez sur **Déployer sur Cloudflare**. Connectez-vous ou créez un compte gratuit.
2. Copiez les cinq valeurs dans les cases du même nom, puis lancez le déploiement.
3. Collez l’adresse donnée par Cloudflare dans la page d’installation et appuyez sur **Vérifier**.

Par la ligne de commande : téléchargez `affic-secrets.json` de la page d’installation, placez-le à côté de votre copie de ce dépôt, puis lancez :

```
cd relay
npx wrangler deploy
npx wrangler secret bulk ../../affic-secrets.json
```

Effacez ensuite `affic-secrets.json`.

| Valeur | Ce que c’est |
|---|---|
| `RELAY_KEY` | Garde les inconnus hors de la boîte aux lettres |
| `SCREEN_CODE` | Le nom de la boîte aux lettres de l’écran |
| `SCREEN_KEY` | Chiffre les commandes. Calculée à partir du mot de passe et du code de l’écran |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Le premier administrateur, qui choisit un nouveau mot de passe à la première connexion |

### 8.3 Le mettre sur l’ordinateur du téléviseur

Sous Windows, placez `affic.html` et `start-affic.cmd` (de la page d’installation) dans le même dossier et double-cliquez sur le lanceur. Pour l’ouvrir au démarrage, faites Windows + R, tapez `shell:startup`, et placez-y un raccourci vers le lanceur. Réglez la mise en veille à Jamais dans les options d’alimentation.

Évitez l’option `--kiosk` d’Edge. Elle ouvre une session privée : l’écran oublie ses réglages chaque fois qu’il se ferme.

### 8.4 Se connecter à la télécommande

Ouvrez l’adresse du relais. Connectez-vous avec `ADMIN_USER` et `ADMIN_PASSWORD`, puis choisissez un nouveau mot de passe.

### 8.5 Créer un compte

Administrateur → **Comptes** → Nouveau compte. Choisissez un nom d’utilisateur, un mot de passe temporaire et un rôle. Donnez-les à la personne.

### 8.6 Publier un message d’alerte

Section **Message d’alerte**, écrivez le texte, **Publier**. Pour l’enlever : **Enlever le message**.

### 8.7 Mettre l’écran à jour

1. Sur la page d’installation, appuyez sur **Ouvrir mon fichier** et choisissez votre `affic.html`.
2. Téléchargez-le de nouveau. C’est maintenant la dernière version.
3. Dans la télécommande, ouvrez **Mise à jour**, choisissez le fichier et envoyez-le. Ou copiez-le sur l’ordinateur d’affichage.

Par script : `node tools/push.mjs push affic.html`.

Pour mettre le relais à jour, déployez de nouveau le code le plus récent. Les comptes et les secrets restent.

### 8.8 Changer le code

Modifiez `screen/index.html`, `relay/src/` ou `docs/`, puis reconstruisez le relais :

```
pip install markdown==3.11
python3 build.py
```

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

- Ne partagez et ne versionnez jamais `affic.html` ni `affic-secrets.json`. Ils contiennent votre mot de passe et vos clés.
- Utilisez un long mot de passe pour l’écran et pour chaque compte.
- Donnez à chaque personne le plus petit rôle dont elle a besoin.

### Si une clé ou un mot de passe a fui

1. Préparez un nouvel écran sur la page d’installation. Il reçoit un nouveau mot de passe, un nouveau code et de nouvelles clés.
2. Remplacez les valeurs dans Cloudflare, sous Settings, Variables and Secrets.
3. Mettez le nouveau fichier sur l’ordinateur d’affichage.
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
