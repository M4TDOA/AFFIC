# AFFIC

**A wall display for offices, lobbies and team rooms, in one HTML file.**
English · [Français](#français)

AFFIC runs full screen in a browser and rotates through pages: time and weather, news, sports, markets, Internet outages, video games, music, movies, a calendar, your own announcements and free pages you design in a built-in visual editor. An optional remote control, backed by a small Cloudflare Worker, lets you change it from anywhere, with accounts and roles.

- One file for the screen: no server, no build step, no install.
- English and French interface (automatic, or chosen in the settings).
- No local feeds or location by default: you add yours.
- End-to-end encrypted remote control. The relay never sees your commands.
- Accounts with roles (viewer, suggestions, navigation, content, full control, admin, custom), checked on the server.
- Seasonal themes, night mode, burn-in protection, safe updates with automatic rollback.

## Quick start

1. Download this repository.
2. Open `ecran/index.html` in a text editor. On the line `const PASSWORD = 'changez-moi';`, replace `changez-moi` with your own password.
3. Open the file in Chrome or Edge on the display computer, full screen:
   ```
   msedge --kiosk "file:///C:/affic/index.html" --edge-kiosk-type=fullscreen
   ```
4. Press **P**, enter your password, and set the language, screen name, city, latitude, longitude and time zone. Pick your pages, add your RSS feeds, then **Save**.

That's it for a standalone screen. Weather pages appear once a latitude and longitude are set.

## Remote control (optional)

The remote needs the relay, a Cloudflare Worker (the free plan is enough).

```
cd relais
npx wrangler deploy
npx wrangler secret put RELAY_KEY        # a long random string
npx wrangler secret put ADMIN_USER       # first administrator
npx wrangler secret put ADMIN_PASSWORD   # temporary, changed at first sign-in
```

Then on the screen: **P** → Remote → relay address and key, check **Accept commands**, note the screen code, save.

Control it with:

- `ecran/telecommande.html`: full remote for whoever knows the screen password;
- the relay's address in a browser: the website with accounts. It needs two more secrets, `SCREEN_CODE` (the screen code) and `SCREEN_KEY` (compute it with `outils/cle-ecran.html`).

Full instructions: [docs/guide.md](docs/guide.md).

## Optional API keys

| Page | Service | Where to put it |
|---|---|---|
| Traffic, trips | [TomTom](https://developer.tomtom.com) | Settings → Access keys |
| Stock market | [Finnhub](https://finnhub.io) | Settings → Access keys |
| Movies | [TMDB](https://www.themoviedb.org/settings/api) (non-commercial) | Settings → Access keys |

## Repository layout

```
ecran/index.html          the screen (open it in a browser)
ecran/telecommande.html   the remote (generated from index.html)
relais/worker.js          the Cloudflare Worker (generated)
relais/wrangler.toml      Worker configuration
relais/src/               relay sources and build script
outils/push.mjs           push a new version to a screen
outils/cle-ecran.html     compute SCREEN_KEY in your browser
docs/                     complete guide (English and French)
```

After changing `ecran/index.html` or `relais/src/`, rebuild with `pip install markdown && python3 relais/src/build.py`.

## Security

Never share `index.html` or `telecommande.html` once your password and keys are in them. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

---

## Français

**Un affichage mural pour bureaux, entrées et salles d’équipe, en un seul fichier HTML.**

AFFIC roule en plein écran dans un navigateur et fait défiler des pages : heure et météo, nouvelles, sports, bourse, pannes Internet, jeux vidéo, musique, cinéma, calendrier, vos annonces et des pages libres faites dans l’éditeur visuel. Une télécommande facultative, appuyée sur un petit Worker Cloudflare, permet de le changer de partout, avec des comptes et des rôles.

### Démarrage rapide

1. Téléchargez ce dépôt.
2. Ouvrez `ecran/index.html` dans un éditeur de texte. Sur la ligne `const PASSWORD = 'changez-moi';`, remplacez `changez-moi` par votre mot de passe.
3. Ouvrez le fichier dans Chrome ou Edge sur l’ordinateur d’affichage, en plein écran (mode kiosque).
4. Appuyez sur **P**, entrez le mot de passe, réglez la langue, le nom de l’écran, la ville, la latitude, la longitude et le fuseau horaire. Choisissez vos pages, ajoutez vos fils RSS, puis **Enregistrer**.

### Télécommande (facultative)

Déployez le relais (`cd relais && npx wrangler deploy`), ajoutez les secrets `RELAY_KEY`, `ADMIN_USER` et `ADMIN_PASSWORD`, puis sur l’écran : **P** → Télécommande → adresse et clé du relais, cochez **Accepter les commandes**. Pour le site avec comptes, ajoutez aussi `SCREEN_CODE` et `SCREEN_KEY` (calculée avec `outils/cle-ecran.html`).

Guide complet : [docs/guide.fr.md](docs/guide.fr.md).
