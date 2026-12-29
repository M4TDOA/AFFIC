# AFFIC: complete guide

AFFIC is a wall display for an office, a lobby or a team room. It is one HTML file that runs full screen in a browser and rotates through pages: the time and weather, news, sports, markets, Internet outages, video games, music, movies, a calendar, your own announcements and free pages you design yourself. An optional remote control lets you change it from another computer, through a small Cloudflare Worker called the **relay**.

This guide explains how every piece works, how to install it, how to use it day to day, and how to keep it secure. It contains no secrets.

## Contents

1. The system in one minute
2. The four pieces
3. Basics: Cloudflare, Workers and Durable Objects
4. The screen
5. The setup page
6. The relay
7. The website with accounts
8. Step by step
9. Troubleshooting
10. Security
11. Data kept and for how long
12. Glossary

---

## 1. The system in one minute

- The **screen** is a computer connected to a TV or monitor. It opens your `affic.html` in a browser, full screen.
- The screen works **on its own**. Without a relay it still shows every page that does not need a key.
- To control it from elsewhere, you deploy the **relay** on Cloudflare (free plan is enough). The screen and the remote leave encrypted messages in the relay, like a mailbox.
- You control the screen from the **online remote**, a website served by your relay, where each person signs in with their own account and role.

## 2. The four pieces

| Piece | File | Where it runs | What it does |
|---|---|---|---|
| Setup page | [m4tdoa.github.io/AFFIC/setup](https://m4tdoa.github.io/AFFIC/setup/) | Your browser | Makes your `affic.html` and the relay's keys |
| Screen | `affic.html`, made from `screen/index.html` | The display computer | Shows the pages, listens for commands |
| Relay | `relay/worker.js` | Cloudflare | Mailbox between screen and remote, feed reader, online remote with accounts |
| Command line | `tools/push.mjs` | Your computer | Optional: send commands and updates from a script |

## 3. Basics: Cloudflare, Workers and Durable Objects

**Cloudflare** runs a global network. Its developer platform lets you run small programs close to users without managing a server.

**A Worker** is a small JavaScript program that answers web requests. It has an address such as `https://affic.your-name.workers.dev`. It runs only when a request arrives, starts in milliseconds and costs nothing on the free plan at this scale.

**A Durable Object** is a small piece of storage attached to a Worker, with a single owner at a time. The relay uses one Durable Object per screen (its mailbox), one for the accounts and one for the log.

**Secrets** are values stored in the Worker's settings, not in its code: the relay key, the screen code, the first administrator. Anyone reading the code does not see them.

**Worker or website?** A classic website serves files that are the same for everyone. A Worker runs code on each request: it can check a session, verify a permission, keep messages and refuse what is not allowed. AFFIC's website is served by the Worker, so every check happens on the server.

## 4. The screen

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

## 5. The setup page

The setup page builds your `affic.html` in your browser. Your password and keys are not uploaded.

Your choices are written on one line near the top of the file, in the block named `affic-setup`. The screen takes them the first time it opens the file. After that, changes made on the screen or with the remote win, until you open a file where you changed a choice.

Keep a copy of `affic.html`. Open it again on the setup page to change it, or to get the newest version with the same settings.

## 6. The relay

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
- **Settings**: every screen setting.
- **Suggestions**: anyone with the permission can suggest a new page, an alert or an idea; for a new page, approvers show its progress (planned, in progress, done).
- **Accounts**, **Log**, **Relay log** (administrators).
- **Guide and info**: this guide, downloadable as a web page or Markdown.

## 8. Step by step

### 8.1 Make your screen

1. Open the [setup page](https://m4tdoa.github.io/AFFIC/setup/).
2. Choose the name, city, pages, theme and password. The preview shows the result.
3. Add the remote (8.2), or choose **No, just the screen**.
4. Download `affic.html`.

### 8.2 Add the remote

1. On the setup page, press **Deploy to Cloudflare**. Sign in or create a free account.
2. Copy the five values from the setup page into the boxes with the same names, then deploy.
3. Paste the address Cloudflare gives you into the setup page and press **Check**.

With the command line instead, download `affic-secrets.json` from the setup page, put it beside your copy of this repository, then run:

```
cd relay
npx wrangler deploy
npx wrangler secret bulk ../../affic-secrets.json
```

Delete `affic-secrets.json` afterwards.

| Value | What it is |
|---|---|
| `RELAY_KEY` | Keeps strangers out of the mailbox |
| `SCREEN_CODE` | The name of the screen's mailbox |
| `SCREEN_KEY` | Encrypts commands. Calculated from the screen password and code |
| `ADMIN_USER`, `ADMIN_PASSWORD` | The first administrator, who picks a new password at first sign-in |

### 8.3 Put it on the TV's computer

On Windows, put `affic.html` and `start-affic.cmd` (from the setup page) in the same folder and double-click the launcher. To open it at startup, press Windows + R, type `shell:startup`, and put a shortcut to the launcher there. Set sleep to Never in the power settings.

Avoid Edge's `--kiosk` option. It runs a private session, so the screen forgets its settings each time it closes.

### 8.4 Sign in to the remote

Open the relay's address. Sign in with `ADMIN_USER` and `ADMIN_PASSWORD`, then choose a new password.

### 8.5 Create an account

Administrator → **Accounts** → New account. Choose a username, a temporary password and a role. Give the username and password to the person.

### 8.6 Publish an alert message

**Alert message** section, write the text, **Publish**. To remove it, **Remove the message**.

### 8.7 Update the screen

1. On the setup page, press **Open my file** and choose your `affic.html`.
2. Download it again. It is now the newest version.
3. In the remote, open **Update**, choose the file and send it. Or copy it to the display computer.

From a script: `node tools/push.mjs push affic.html`.

To update the relay, deploy the newest code again. The accounts and secrets stay.

### 8.8 Change the code

Edit `screen/index.html`, `relay/src/` or `docs/`, then rebuild the relay:

```
pip install markdown==3.11
python3 build.py
```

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

- Never share or commit `affic.html` or `affic-secrets.json`. They hold your password and keys.
- Use a long password for the screen and for each account.
- Give each person the smallest role they need.

### If a key or a password leaked

1. Make a new screen on the setup page. It gets a new password, code and keys.
2. Replace the values in Cloudflare, under Settings, Variables and Secrets.
3. Put the new file on the display computer.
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
