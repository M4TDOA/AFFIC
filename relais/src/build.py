# Construit relais/worker.js (relais + comptes + page de connexion + télécommande complète + guide)
# et ecran/telecommande.html à partir de ecran/index.html.
# Usage : python3 relais/src/build.py     (demande : pip install markdown)
import json, re, os
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
P = lambda *a: os.path.join(ROOT, *a)
base = open(P('relais', 'src', 'base.js')).read()
srv = open(P('relais', 'src', 'server.js')).read()
login = open(P('relais', 'src', 'page.html')).read()
s = open(P('ecran', 'index.html')).read()
themes = s[s.index('const THEMES = {'):]
themes = [[m.group(1), m.group(2)] for m in re.finditer(r"^\s*(\w+):\s*\{ n: '([^']+)'", themes[:themes.index('\n};')], re.M)]
# anglais : la page de connexion reprend la couche de traduction de l'écran (même dictionnaire)
_en = s[s.index('const LANG_SET'):s.index('const TZ = ()')]
login = login.replace('<script>', '<script>\n' + _en + '\n</script>\n<script>', 1)
login = re.sub(r'const THEMES = \[.*?\];', 'const THEMES = ' + json.dumps(themes, ensure_ascii=False) + ';', login, count=1, flags=re.S)
app = s.replace('<html lang="fr-CA">', '<html lang="fr-CA" data-app="telecommande">', 1)
app = re.sub(r'<title>[^<]*</title>', '<title>AFFIC</title>\n<link rel="icon" href="' + open(P('relais', 'src', 'logo-url.txt')).read().replace('"', '&quot;') + '">', app, count=1)
# mode en ligne, sans le chargeur de versions gardées dans le navigateur
app = app.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<script>window.STI_ONLINE = 1; window.STI_BOOTED = true;</script>', 1)
# la page est servie à des comptes : aucune clé ni mot de passe dedans (l'écran envoie les vraies valeurs aux comptes qui ont le droit)
def strip(pat, repl):
    global app
    app, n = re.subn(pat, repl, app, count=1)
    assert n == 1, pat
strip(r"const PASSWORD = '[^']*'", "const PASSWORD = '" + __import__('secrets').token_urlsafe(24) + "'")
strip(r"(relay: \{ url: '[^']*', key: )'[^']*'", r"\1''")
strip(r"(finnhubKey: )'[^']*'", r"\1''")
strip(r"(tomtomKey: )'[^']*'", r"\1''")
strip(r"(tmdbKey: )'[^']*'", r"\1''")

# --- le guide : Markdown -> fragment HTML (pour la section « Guide et info ») et page complète téléchargeable ---
import markdown as _md
def _guide(fname, lang, label):
  GUIDE_MD = open(P('docs', fname)).read()
  GUIDE_FRAG = _md.markdown(GUIDE_MD, extensions=['tables', 'fenced_code', 'toc', 'sane_lists'], extension_configs={'toc': {'permalink': False}})
  _LOGO = open(P('relais', 'src', 'logo-url.txt')).read().replace('"', '&quot;')
  GUIDE_DOC = """<!doctype html>
  <html lang=\"""" + lang + """\"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AFFIC — """ + label + """</title><link rel="icon" href=\"""" + _LOGO + """\">
  <style>
  :root{color-scheme:light dark;--fg:light-dark(#111113,#f2f2f3);--mu:light-dark(#5f6068,#a2a3ab);--bd:light-dark(#e3e3e8,#2e2e33);--bg:light-dark(#fff,#111113);--soft:light-dark(#f5f5f7,#1b1b1e);--ac:light-dark(#0a66d6,#4ea1ff)}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif}
  main{max-width:860px;margin:0 auto;padding:48px 24px 80px}
  .brand{display:flex;align-items:center;gap:12px;margin-bottom:32px;color:var(--mu);font-size:14px}
  .brand i{width:36px;height:36px;background:url(\"""" + _LOGO + """\") center/100% no-repeat}
  h1{font-size:34px;line-height:1.15;letter-spacing:-.02em;margin:0 0 12px}
  h2{font-size:24px;letter-spacing:-.01em;margin:40px 0 12px}
  h3{font-size:18px;margin:28px 0 8px}
  p,ul,ol{margin:0 0 14px}
  li{margin:4px 0}
  a{color:var(--ac)}
  code{font:13.5px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--soft);padding:1px 5px;border-radius:4px}
  pre{background:var(--soft);border:1px solid var(--bd);border-radius:8px;padding:14px 16px;overflow:auto}
  pre code{background:none;padding:0}
  blockquote{margin:16px 0;padding:10px 16px;border-left:3px solid var(--ac);background:var(--soft);border-radius:0 8px 8px 0}
  blockquote p{margin:0}
  table{width:100%;border-collapse:collapse;margin:8px 0 18px;font-size:14.5px}
  th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid var(--bd)}
  th{background:var(--soft);font-weight:600}
  hr{border:0;border-top:1px solid var(--bd);margin:28px 0}
  @media print{body{font-size:11pt}main{max-width:none;padding:0}h2,h3{break-after:avoid}table,pre,blockquote{break-inside:avoid}a{color:inherit;text-decoration:none}}
  </style></head><body><main><div class="brand"><i></i>AFFIC · """ + label + """</div>
  """ + GUIDE_FRAG + """
  </main></body></html>"""
  return GUIDE_MD, GUIDE_FRAG, GUIDE_DOC
G_FR = _guide('guide.fr.md', 'fr-CA', 'Guide et info')
G_EN = _guide('guide.md', 'en', 'Guide and info')

pagefn = '''
// --- pages servies par le relais ---
const PAGE_HTML = %s;
const APP_HTML = %s;
const GUIDES = { fr: %s, en: %s };
const SEC = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=31536000', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', 'Cross-Origin-Opener-Policy': 'same-origin' };
function page(){
  return new Response(PAGE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...SEC,
    'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } });
}
function appPage(){ return new Response(APP_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...SEC } }); }
''' % (json.dumps(login, ensure_ascii=False), json.dumps(app, ensure_ascii=False), json.dumps(dict(zip(['md','frag','doc'], G_FR)), ensure_ascii=False), json.dumps(dict(zip(['md','frag','doc'], G_EN)), ensure_ascii=False))
base = base.replace("    if (url.pathname === '/' || url.pathname === '/index.html') return page();", "    if (url.pathname === '/' || url.pathname === '/index.html') return api(new Request(url.origin + '/api/_page', req), env);")
assert '/api/_page' in base
open(P('relais', 'worker.js'), 'w').write(base + srv + pagefn)
# vérification : aucune clé ni mot de passe de l'écran dans la page servie par le relais
assert re.search(r"relay: \{ url: '[^']*', key: '' \}", app) and re.search(r"finnhubKey: ''", app) and re.search(r"tomtomKey: ''", app) and re.search(r"tmdbKey: ''", app)
assert re.search(r"const PASSWORD = '[A-Za-z0-9_-]{32}'", app)
print('ok', len(base + srv + pagefn))

# la télécommande : le même fichier que l'écran, en mode télécommande
tele = s.replace('<html lang="fr-CA">', '<html lang="fr-CA" data-app="telecommande">', 1)
tele = re.sub(r'<title>[^<]*</title>', '<title>Télécommande · AFFIC</title>', tele, count=1)
open(P('ecran', 'telecommande.html'), 'w').write(tele)
print('telecommande.html ok')
