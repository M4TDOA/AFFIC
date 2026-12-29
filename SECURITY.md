# Security

## Reporting a problem

Please open a private security advisory on GitHub (Security → Report a vulnerability) instead of a public issue.

## How AFFIC protects you

- **Encrypted commands.** Every command and answer between a remote and the screen is encrypted in the browser with AES-GCM 256. The key comes from the screen password and the screen code (PBKDF2-SHA-256, 150,000 iterations). The relay only stores ciphertext.
- **No secrets in the code.** The relay key, the screen code and key, and the first administrator come from Worker secrets. The public screen file is empty of settings, and the build fails if a password or key is left in it.
- **Passwords.** Accounts are stored as salted PBKDF2-SHA-256 hashes, never in plain text. New passwords need at least 12 characters. Sessions are stored as SHA-256 hashes.
- **Sessions.** 32 random bytes, `HttpOnly; Secure; SameSite=Strict` cookie, 12 hours. A new session at every sign-in; other sessions close when the password, status or permissions change. Administrators can sign everyone out.
- **Sign-in.** Same message and same work whether the account exists or not, constant-time comparisons, lockout for 15 minutes after 5 failures per account or 20 per address.
- **Permissions on the server.** Every `/api/…` route checks the session and the permission. The website hides what an account can't use, but the relay is the real gate. Unknown command types are refused.
- **Cross-site requests.** Every non-GET `/api/…` request must come from the relay's own origin. `/api/…` answers carry no CORS header.
- **Page injection.** Outside text (feeds, account names, suggestions, logs) is escaped before it reaches the page. Links from feeds must be `http:` or `https:`.
- **Headers.** CSP, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, HSTS, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `no-store`.
- **Feed proxy.** `/f` accepts only `http:` and `https:`, needs the relay key and refuses answers above 5 MB. Answers are always sent as plain text with a sandbox policy, so an outside page can never run at the relay's address.
- **Logs.** Sign-ins, denials, account changes, commands, settings and updates are logged; passwords, tokens, keys and message content never are. The relay log is erased after 30 days.
- **Updates.** A pushed version is encrypted, its scripts are syntax-checked before sending, and the screen rolls back by itself if the new version doesn't start within 60 seconds.
- **Setup page.** Your file and keys are made in your browser and are not uploaded. A draft stays in that tab until you close it.

## What you must do

- Never share or commit `affic.html` or `affic-secrets.json`. They hold your password and keys.
- Delete `affic-secrets.json` once the relay has its secrets.
- Use long passwords and give each person the smallest role they need.

## If something leaked

1. Make a new screen on the [setup page](https://m4tdoa.github.io/AFFIC/setup/). It gets a new password, code and keys.
2. Replace the values in Cloudflare, under Settings, Variables and Secrets.
3. Put the new file on the display computer.
4. Sign everyone out and reset the affected accounts.
