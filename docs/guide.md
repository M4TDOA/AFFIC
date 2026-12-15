# AFFIC — Complete guide

AFFIC is a wall display for an office, a lobby or a team room. It is one HTML file that runs full screen in a browser and rotates through pages: the time and weather, news, sports, markets, Internet outages, video games, music, movies, a calendar, your own announcements and free pages you design yourself. An optional remote control lets you change it from another computer, through a small Cloudflare Worker called the **relay**.

This guide explains how every piece works, how to install it, how to use it day to day, and how to keep it secure. It contains no secrets.

## Contents

1. The system in one minute
2. The four pieces
3. Basics: Cloudflare, Workers and Durable Objects
4. The screen (`ecran/index.html`)
5. The remote (`ecran/telecommande.html`)
6. The relay (`relais/worker.js`)
7. The website with accounts
8. Step-by-step guides
9. Troubleshooting
10. Security
11. Data kept and for how long
12. Glossary

---

## 1. The system in one minute

- The **screen** is a computer connected to a TV or monitor. It opens `index.html` in a browser, full screen.
- The screen works **on its own**. Without a relay it still shows every page that does not need a key.
- To control it from elsewhere, you deploy the **relay** on Cloudflare (free plan is enough). The screen and the remote leave encrypted messages in the relay, like a mailbox.
- You control the screen with **`telecommande.html`** (a copy of the screen file opened in remote mode), or with the **website** served by the relay, where each person signs in with their own account and role.

## 2. The four pieces

| Piece | File | Where it runs | What it does |
|---|---|---|---|
| Screen | `ecran/index.html` | The display computer | Shows the pages, listens for commands |
| Remote | `ecran/telecommande.html` | Any computer | Full remote for the person who knows the screen password |
| Relay | `relais/worker.js` | Cloudflare | Mailbox between screen and remotes, feed reader, website with accounts |
| Tools | `outils/` | Your computer | Push a new version, compute the screen key |

## 3. Basics: Cloudflare, Workers and Durable Objects

**Cloudflare** runs a global network. Its developer platform lets you run small programs close to users without managing a server.

**A Worker** is a small JavaScript program that answers web requests. It has an address such as `https://affic.your-name.workers.dev`. It runs only when a request arrives, starts in milliseconds and costs nothing on the free plan at this scale.

**A Durable Object** is a small piece of storage attached to a Worker, with a single owner at a time. The relay uses one Durable Object per screen (its mailbox), one for the accounts and one for the log.

**Secrets** are values stored in the Worker's settings, not in its code: the relay key, the screen code, the first administrator. Anyone reading the code does not see them.

**Worker or website?** A classic website serves files that are the same for everyone. A Worker runs code on each request: it can check a session, verify a permission, keep messages and refuse what is not allowed. AFFIC's website is served by the Worker, so every check happens on the server.

## 4. The screen (`ecran/index.html`)

### Pages

Home, weather, hourly forecast, air quality, news, tech, sports, stock market, currencies, Internet outages, video games, The Game Awards (until the show), music, movies, calendar, next day off, clocks around the world, on this day, tech tip, trips and traffic, announcements, web pages and free pages built in the visual editor. Each page can be turned on or off and reordered.

Weather pages stay hidden until you enter a latitude and longitude. News lists start empty for local news: add the RSS feeds that matter to you.

### Language

Settings → General → **Display language**: Automatic (follows the browser), French or English. The interface, dates and default world news sources follow this choice.

### Themes

Several themes, some seasonal. "Automatic" picks a theme from the date (winter, holidays and so on). Each theme has a light and a dark mode; the mode can follow the time of day.

### Keyboard shortcuts (on the screen)

| Key | Action |
|---|---|
| P | Open settings (password required) |
| → / ← | Next / previous page |
| Space | Pause / resume |
| F | Full screen |
| Esc | Close settings |

### Where the data comes from

| Data | Source | Key |
|---|---|---|
| Weather, air quality | Open-Meteo | No |
| Weather alerts | Environment Canada (Canada only) | No |
| Traffic, trips | TomTom | Yes, free |
| Sports | ESPN | No |
| News | The RSS feeds you choose | No |
| Stock market | Finnhub | Yes, free |
| Currencies | Frankfurter (European Central Bank) | No |
| Movies | TMDB | Yes, free, non-commercial |
| Music | Apple Music charts | No |
| Internet outages | IODA (Georgia Tech) | No |
| On this day | Wikimedia | No |

Many RSS feeds and some APIs refuse to be read directly by a web page. The screen then goes through the relay's `/f` route, which fetches the feed and keeps it 5 minutes in cache.

### Where settings are kept

In the screen browser's storage (`localStorage`, key `sti-reglages`). A version received remotely is also kept there, so you can update the screen without touching the file.

### The update safety net

When the screen receives a new version, it keeps it and reloads. If the new version **has not finished starting within 60 seconds**, the screen drops it and returns to the version in the file. The version history lets you go back in one click.

## 5. The remote (`ecran/telecommande.html`)

The same file as the screen, opened in remote mode. It shows the full settings of the screen it controls, plus quick controls (previous, pause, next, reload). It needs the relay address, the relay key, the screen code and the screen password. Keep it to yourself: it holds the same secrets as the screen.

## 6. The relay (`relais/worker.js`)

### Routes

| Route | Purpose | Protection |
|---|---|---|
| `/` | Website: sign in, then the full remote | Session |
| `/api/…` | Website actions (sign in, commands, accounts, log, guide) | Session + account permission + same origin |
| `/t/{topic}` | Mailbox: drop (POST), read (GET) or listen live (WebSocket) | Relay key |
| `/f?u=…` | Read an RSS feed or an API for the screen (5 min cache, 5 MB max) | Relay key |
| `/yt` | Small page that embeds a YouTube video | None (display only) |
| `/ping` | Answers "ok" | None |

### Mailbox rules

| Rule | Value |
|---|---|
| Largest message | 64,000 bytes (large messages are split into 30,000-character chunks) |
| Messages kept per topic | Last 300 |
| Oldest message kept | 12 hours |
| Topic emptied after | 24 hours without messages |

### Encryption

Every command and answer is encrypted **in the browser** with AES-GCM 256. The key comes from the screen password and the screen code (PBKDF2, 150,000 iterations). The relay only sees ciphertext: it cannot read or forge a command.

### Relay log

The relay records each message dropped and each live connection: time, screen, direction, size, and the account when the message comes from the website. It also keeps the list of screens seen. Everything is erased after **30 days**. Message content is never recorded.

## 7. The website with accounts

### Signing in

Open the Worker's address. Sign in with your username and password. A temporary password must be changed at first sign-in. Sessions last 12 hours.

### Roles

| Permission | Viewer | Suggestions | Navigation | Content | Full control | Administrator |
|---|---|---|---|---|---|---|
| See the screen status | Yes | Yes | Yes | Yes | Yes | Yes |
| Send suggestions | – | Yes | Yes | Yes | Yes | Yes |
| Change page, pause | – | – | Yes | Yes | Yes | Yes |
| Edit the alert message | – | – | – | Yes | Yes | Yes |
| All screen settings | – | – | – | – | Yes | Yes |
| Reload the screen | – | – | – | – | Yes | Yes |
| Updates, versions, keys and backup | – | – | – | – | Yes | Yes |
| Approve suggestions | – | – | – | Yes | Yes | Yes |
| Manage accounts and read the logs | – | – | – | – | – | Yes |

"Custom" lets you pick permissions one by one. The website hides what an account cannot use, but the real protection is in the relay: a request without the permission is refused even if built by hand.

### Website sections

- **Status and control**: page shown, pause, next, reload.
- **Alert message**: the banner at the top of the screen.
- **Settings**: every screen setting, as in the remote.
- **Suggestions**: anyone with the permission can suggest a new page, an alert or an idea; for a new page, approvers show its progress (planned, in progress, done).
- **Accounts**, **Log**, **Relay log** (administrators).
- **Guide and info**: this guide, downloadable as a web page or Markdown.

## 8. Step-by-step guides

### 8.1 Install the screen

1. Download the repository.
2. Open `ecran/index.html` in a text editor and replace `changez-moi` on the `const PASSWORD` line with your own password.
3. Copy the file to the display computer and open it in Chrome or Edge, full screen (kiosk mode: `msedge --kiosk "file:///C:/affic/index.html" --edge-kiosk-type=fullscreen`).
4. Press **P**, enter the password, and set at least: the language, the screen name, the city, the latitude and longitude, the time zone.
5. Pick your pages and add your RSS feeds, then **Save**.

### 8.2 Deploy the relay

Option A, with Wrangler (recommended):

```
cd relais
npx wrangler deploy
npx wrangler secret put RELAY_KEY
npx wrangler secret put ADMIN_USER
npx wrangler secret put ADMIN_PASSWORD
```

Option B, in the Cloudflare dashboard: create a Worker, paste the content of `relais/worker.js`, add a Durable Object binding named `RELAY` for the class `Relay`, then add the secrets under Settings → Variables and Secrets.

`RELAY_KEY` is a long random string you choose. `ADMIN_USER` and `ADMIN_PASSWORD` create the first administrator; that person must change the password at first sign-in.

### 8.3 Connect the screen to the relay

On the screen: **P** → Remote. Enter the relay address and key, check **Accept commands from the remote**, and note the screen code. Save.

### 8.4 Turn on the website for a screen

The website talks to one screen. Give the relay two more secrets:

- `SCREEN_CODE`: the screen code from step 8.3;
- `SCREEN_KEY`: open `outils/cle-ecran.html` in a browser, enter the screen code and the screen password, and copy the result.

### 8.5 Create an account

Administrator → **Accounts** → New account. Choose a username, a temporary password and a role. Give the username and password to the person.

### 8.6 Publish an alert message

**Alert message** section, write the text, **Publish**. To remove it, **Remove the message**.

### 8.7 Update the screen

From the remote: **Update** section, choose the new `index.html`, send it. Or from your computer: `node outils/push.mjs push ecran/index.html` (the screen code is read from `AFFIC_CODE` or `outils/.code-ecran`).

### 8.8 Rebuild the relay after a change

```
pip install markdown
python3 relais/src/build.py
```

This rebuilds `relais/worker.js` and `ecran/telecommande.html`, removing the password and keys from the copy served by the website. Then deploy again.

## 9. Troubleshooting

| Symptom | Check |
|---|---|
| The remote says the screen does not answer | Screen on, "Accept commands" checked, same relay address and key, same screen code |
| "The relay rejects the key" | The key on the screen must be identical to `RELAY_KEY` |
| Relay unreachable | Address, firewall (some networks block `*.workers.dev`), Internet |
| News pages empty | The feed address, and whether the relay is set (many feeds need it) |
| Weather pages missing | Latitude and longitude empty |
| Sign-in refused many times | Lockout after 5 failures per account or 20 per address, for 15 minutes |

## 10. Security

### What protects the system

- Commands are encrypted end to end; the relay cannot read them.
- Passwords are stored as PBKDF2 hashes, never in plain text.
- Sessions use an HttpOnly, Secure, SameSite=Strict cookie.
- Unknown usernames take the same time to check as real ones; comparisons are constant time.
- Every write checks the origin and the account permission on the server.
- Denied actions are logged. Error messages stay generic.
- Strict security headers (CSP, Permissions-Policy, COOP, frame-ancestors none).
- An administrator can sign everyone out at once.

### Rules to follow

- Never share `index.html` or `telecommande.html` once your password and keys are in them.
- Never commit `outils/.code-ecran`, `.dev.vars` or any secret.
- Use a long password for the screen and for each account.
- Give each person the smallest role they need.

### If a key or a password leaked

1. Change the screen password, then the screen code (Remote section).
2. Change `RELAY_KEY`, then the key on the screen.
3. Recompute and update `SCREEN_CODE` and `SCREEN_KEY`.
4. Sign everyone out and reset the affected accounts.

## 11. Data kept and for how long

| Data | Where | Duration |
|---|---|---|
| Screen settings | Screen browser | Until changed |
| Mailbox messages | Relay | 12 hours max |
| Relay log | Relay | 30 days |
| Account log | Relay | Last 300 actions |
| Sessions | Relay | 12 hours |
| Suggestions | Relay | Until deleted |

## 12. Glossary

- **Relay**: the Cloudflare Worker that passes messages between the screen and the remotes.
- **Screen code**: the name of the screen's mailbox in the relay.
- **Relay key**: a shared secret that keeps strangers out of the mailboxes.
- **Screen password**: protects the settings and is used to encrypt commands.
- **Durable Object**: storage attached to the Worker.
- **Kiosk mode**: the browser full screen with no bars.
