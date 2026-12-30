<p align="center"><img src="site/img/icon.png" width="96" alt=""></p>
<h1 align="center">AFFIC</h1>
<p align="center">A wall display for offices, lobbies and team rooms.<br>One file on the TV, and a remote you open from anywhere.</p>
<p align="center"><a href="https://m4tdoa.github.io/AFFIC/setup/"><b>Set up a screen</b></a> &nbsp; <a href="https://m4tdoa.github.io/AFFIC/"><b>Website</b></a> &nbsp; <a href="#français"><b>Français</b></a></p>

![Home page](site/img/home.webp)

## What it does

- **About twenty pages.** Weather, news from any RSS feed, sports, Internet outages, music, movies, a calendar and more. Keep the ones you need.
- **Your own messages.** Announcements, an alert banner, birthdays and events, or a page you draw in the visual editor.
- **A remote from anywhere.** A web page of your own on a free Cloudflare account, with encrypted commands.
- **An account for each person.** Choose who can suggest, change pages or manage everything.
- **Made to stay on.** Night mode, burn-in protection, and updates that undo themselves if they fail to start.
- **English and French.** With themes that follow the seasons and holidays.

| Weather | Announcement |
| --- | --- |
| ![Weather](site/img/weather.webp) | ![Announcement](site/img/message.webp) |
| **Poster theme** | **Remote** |
| ![Poster theme](site/img/theme.webp) | ![Remote](site/img/remote.webp) |

## Set it up

1. Open the [setup page](https://m4tdoa.github.io/AFFIC/setup/) and choose what the screen shows.
2. Add the remote if you want one. The page makes the keys, you paste them into Cloudflare.
3. Download `affic.html` and open it on the TV's computer.

> **Keep `affic.html` to yourself.** It holds your password and keys. It is made in your browser and is not uploaded.

## Good to know

- The stock market page needs a free [Finnhub](https://finnhub.io) key, and movies need a free [TMDB](https://www.themoviedb.org/settings/api) key (non-commercial).
- The remote uses a `workers.dev` address, which some work and school networks block.
- Avoid Edge's `--kiosk` option: it runs a private session and forgets the settings. The launcher from the setup page does not use it.

The [full guide](docs/guide.md) explains every part. Security notes are in [SECURITY.md](SECURITY.md).

## How it is built

| Folder | What is in it |
| --- | --- |
| `screen/` | The screen: one HTML file, no dependencies to install |
| `relay/` | The Cloudflare Worker: mailbox, feed reader, online remote and accounts |
| `site/` | The website and the setup page |
| `docs/` | The guide, in English and French |
| `tools/` | `push.mjs`, to control a screen from a script |

After changing `screen/`, `relay/src/` or `docs/`, rebuild the relay with `pip install markdown==3.11 && python3 build.py`.

## Français

AFFIC est un écran mural pour les bureaux, les entrées et les salles d’équipe : un seul fichier sur l’ordinateur du téléviseur, et une télécommande à ouvrir de partout.

1. Ouvrez la [page d’installation](https://m4tdoa.github.io/AFFIC/setup/?lang=fr) et choisissez ce que l’écran affiche.
2. Ajoutez la télécommande si vous en voulez une. La page prépare les clés, vous les collez dans Cloudflare.
3. Téléchargez `affic.html` et ouvrez-le sur l’ordinateur du téléviseur. Ne le partagez pas : il contient votre mot de passe et vos clés.

Tout est expliqué dans le [guide complet](docs/guide.fr.md).

## Credits

Made by [M4TDOA](https://github.com/M4TDOA) with [Claude](https://github.com/claude), an AI assistant by Anthropic, under the [MIT licence](LICENSE). The website uses the Archivo typeface ([OFL](site/fonts/OFL.txt)). Weather by [Open-Meteo](https://open-meteo.com).
