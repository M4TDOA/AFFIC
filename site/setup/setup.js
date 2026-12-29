// The setup page. Everything is made here, in the browser: the screen file, its keys and the relay's secrets.
import { lang, t, onLang, screenFile, readSetup, writeSetup, liveScreen, relayUrl, saveRelay } from '../common.js';

const $ = id => document.getElementById(id), all = s => [...document.querySelectorAll(s)];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const say = (id, text, kind = '') => { $(id).textContent = text; $(id).classList.toggle('bad', kind === 'bad'); $(id).classList.toggle('ok', kind === 'ok'); };

// Page names are the screen's own names (French). [name, English, shown by default]
const PAGES = [['Accueil', 'Home', 1], ['Météo aujourd’hui', 'Today’s weather', 1], ['Météo', 'Weather', 1], ['Nouvelles', 'News', 1], ['Sports', 'Sports', 0], ['Bourse', 'Stock market', 0], ['Techno', 'Tech', 1], ['Pannes Internet', 'Internet outages', 1], ['Jeux vidéo', 'Video games', 0], ['Musique', 'Music', 1], ['Cinéma', 'Movies', 0], ['Calendrier', 'Calendar', 1], ['Horloges', 'World clocks', 0], ['Qualité de l’air', 'Air quality', 0], ['Éphéméride', 'On this day', 0], ['Astuce TI', 'Tech tip', 0], ['Prochain congé', 'Next day off', 0], ['Devises', 'Currencies', 0]];
const THEMES = [['auto', 'Follows the seasons', 'Selon les saisons'], ['classique', 'Classic', 'Classique'], ['relief', 'Relief', 'Relief'], ['verre', 'Glass', 'Verre'], ['affiche', 'Poster', 'Affiche'], ['horizon', 'Horizon', 'Horizon']];
const WEATHER = ['Météo aujourd’hui', 'Météo', 'Qualité de l’air'];

// ---------- keys ----------
const pick = (n, set) => { let s = ''; while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < 256 - 256 % set.length && s.length < n) s += set[b % set.length]; return s; };
const EASY = 'abcdefghjkmnpqrstuvwxyz23456789', LONG = EASY + 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newPassword = () => [pick(4, EASY), pick(4, EASY), pick(4, EASY)].join('-');
const bytes = s => new TextEncoder().encode(s);
// Same computation as the screen: PBKDF2-SHA-256, 150,000 rounds, AES-GCM 256
async function screenKey(password, code) {
  const base = await crypto.subtle.importKey('raw', bytes(password + '|' + code), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bytes('sti-affichage-' + code), iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', key))));
}
const shortHash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(s)))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');

// ---------- what the person chose ----------
const fresh = () => ({
  password: newPassword(), remote: true, admin: 'admin', adminPassword: pick(12, EASY),
  settings: { name: '', lang: 'auto', city: '', lat: null, lon: null, tz: '', skin: 'auto', mode: 'dark', seconds: 20, hidden: PAGES.filter(p => !p[2]).map(p => p[0]), night: { on: true, from: 20, to: 6, weekend: false }, local: [], finnhubKey: '', tmdbKey: '', remote: { on: true, code: 'sti-' + pick(12, EASY) }, relay: { url: '', key: pick(40, LONG) } }
});
let S = fresh();
// Kept for this tab only, so a reload does not lose keys already pasted into Cloudflare
const keep = () => { try { sessionStorage.setItem('affic-draft', JSON.stringify(S)); } catch { /* private window */ } };
try { const d = JSON.parse(sessionStorage.getItem('affic-draft')); if (d?.settings) S = d; } catch { /* start fresh */ }

const finalSettings = () => {
  const s = { ...S.settings };
  if (!S.remote) { s.remote = { ...s.remote, on: false }; s.relay = { url: '', key: '' }; } else s.remote = { ...s.remote, on: true };
  return s;
};
const preview = () => ({ ...finalSettings(), lang: S.settings.lang === 'auto' ? lang : S.settings.lang, remote: { on: false, code: 'preview0' }, relay: { url: '', key: '' }, night: { on: false, from: 20, to: 6, weekend: false } });

// ---------- live preview ----------
const nameOf = n => { const p = PAGES.find(p => p[0] === n); return p ? t(p[1], p[0]) : n.startsWith('c-') ? t('Added page', 'Page ajoutée') : n; };
const tv = liveScreen($('tv'), preview(), me => {
  const key = me.pages.join() + lang;
  if ($('view').key !== key) { $('view').key = key; $('view').replaceChildren(...me.pages.map(n => el('option', { value: n, textContent: nameOf(n) }))); }
  $('view').value = me.page;
});
$('view').onchange = () => tv.go($('view').value);
let wait;
const changed = () => { keep(); clearTimeout(wait); wait = setTimeout(() => tv.set(preview()), 500); };

// ---------- step 1 ----------
for (const id of ['from', 'to']) for (let h = 0; h < 24; h++) $(id).append(el('option', { value: h, textContent: `${String(h).padStart(2, '0')}:00` }));

function pageNotes() {
  const s = S.settings, on = n => !s.hidden.includes(n), need = [];
  if (s.lat == null && WEATHER.some(on)) need.push(t('Weather pages appear once you choose a city.', 'Les pages météo apparaissent une fois la ville choisie.'));
  if (on('Bourse') && !s.finnhubKey) need.push(t('Stock market needs a Finnhub key, below.', 'La bourse demande une clé Finnhub, plus bas.'));
  if (on('Cinéma') && !s.tmdbKey) need.push(t('Movies need a TMDB key, below.', 'Les films demandent une clé TMDB, plus bas.'));
  if (on('Sports')) need.push(t('Sports needs a sports feed, added later in the settings.', 'Les sports demandent un fil sportif, à ajouter plus tard dans les réglages.'));
  $('pages-m').textContent = need.join(' ');
  $('fk').hidden = !on('Bourse') && !s.finnhubKey; $('tk').hidden = !on('Cinéma') && !s.tmdbKey;
}
function drawFeeds() { $('feeds').replaceChildren(...S.settings.local.map((f, i) => el('button', { type: 'button', textContent: t('Remove ', 'Retirer ') + f.n, onclick: () => { S.settings.local.splice(i, 1); drawFeeds(); changed(); } }))); }
function cityNote() { const s = S.settings; say('city-m', s.lat == null ? '' : `${s.city}, ${s.tz}`); }

function fill() {
  const s = S.settings;
  $('name').value = s.name; $('lang').value = s.lang; $('city').value = s.city; $('mode').value = s.mode; $('finnhub').value = s.finnhubKey; $('tmdb').value = s.tmdbKey; $('pw').value = S.password;
  if (![...$('seconds').options].some(o => +o.value === s.seconds)) $('seconds').append(el('option', { value: s.seconds, textContent: s.seconds + ' s' }));
  $('seconds').value = s.seconds;
  if (![...$('mode').options].some(o => o.value === s.mode)) $('mode').value = 'dark';
  $('night').checked = s.night.on; $('from').value = s.night.from; $('to').value = s.night.to; $('weekend').checked = s.night.weekend; $('hours').hidden = !s.night.on; $('weekend-l').hidden = !s.night.on;
  $('pages').replaceChildren(...PAGES.slice(1).map(([n]) => el('label', {}, el('input', { type: 'checkbox', checked: !s.hidden.includes(n), onchange: e => { s.hidden = e.target.checked ? s.hidden.filter(x => x !== n) : [...s.hidden, n]; pageNotes(); changed(); } }), el('span', { textContent: nameOf(n) }))));
  const themes = THEMES.some(x => x[0] === s.skin) ? THEMES : [...THEMES, [s.skin, t('Current: ', 'Actuel : ') + s.skin, t('Current: ', 'Actuel : ') + s.skin]];
  $('themes').replaceChildren(...themes.map(([id, en, fr]) => el('label', {}, el('input', { type: 'radio', name: 'skin', checked: s.skin === id, onchange: () => { s.skin = id; changed(); } }), el('span', { textContent: t(en, fr) }))));
  all('[name=rem]').forEach(r => { r.checked = !!r.value === S.remote; });
  $('relay').value = s.relay.url.replace('https://', '');
  drawFeeds(); pageNotes(); cityNote(); passwordNote(); drawRemote();
}
const bind = (id, f, ev = 'input') => $(id).addEventListener(ev, () => { f($(id)); changed(); });
bind('name', e => { S.settings.name = e.value.trim(); });
bind('lang', e => { S.settings.lang = e.value; });
bind('mode', e => { S.settings.mode = e.value; });
bind('seconds', e => { S.settings.seconds = +e.value; });
bind('finnhub', e => { S.settings.finnhubKey = e.value.trim(); pageNotes(); });
bind('tmdb', e => { S.settings.tmdbKey = e.value.trim(); pageNotes(); });
bind('night', e => { S.settings.night.on = e.checked; $('hours').hidden = $('weekend-l').hidden = !e.checked; }, 'change');
bind('weekend', e => { S.settings.night.weekend = e.checked; }, 'change');
bind('from', e => { S.settings.night.from = +e.value; }); bind('to', e => { S.settings.night.to = +e.value; });
$('look').onsubmit = e => e.preventDefault();

const passwordOk = () => S.password.length >= 8;
function passwordNote() {
  if (passwordOk()) say('pw-m', t('It opens the settings on the screen (press P) and encrypts the remote. Write it down.', 'Il ouvre les réglages sur l’écran (touche P) et chiffre la télécommande. Notez-le.'));
  else say('pw-m', t('Use at least 8 characters.', 'Utilisez au moins 8 caractères.'), 'bad');
}
const setPassword = v => { S.password = v; passwordNote(); drawRemote(); keep(); };
$('pw').oninput = () => setPassword($('pw').value);
$('pw-new').onclick = () => { $('pw').value = newPassword(); setPassword($('pw').value); };

async function findCity() {
  const q = $('city').value.trim();
  $('found').replaceChildren();
  if (!q) { Object.assign(S.settings, { city: '', lat: null, lon: null, tz: '' }); cityNote(); pageNotes(); changed(); return; }
  say('city-m', t('Searching…', 'Recherche…'));
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=5&format=json&language=${lang}&name=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error(r.status);
    const list = (await r.json()).results || [];
    say('city-m', list.length ? t('Choose the right one:', 'Choisissez la bonne :') : t('No city found. Check the spelling, or try a bigger city nearby.', 'Aucune ville trouvée. Vérifiez l’orthographe, ou essayez une plus grande ville proche.'), list.length ? '' : 'bad');
    $('found').replaceChildren(...list.map(c => el('button', { type: 'button', textContent: [c.name, c.admin1, c.country].filter(Boolean).join(', '), onclick: () => {
      Object.assign(S.settings, { city: c.name, lat: +c.latitude.toFixed(4), lon: +c.longitude.toFixed(4), tz: c.timezone }); $('city').value = c.name; $('found').replaceChildren(); cityNote(); pageNotes(); changed();
    } })));
  } catch { say('city-m', t('The city search did not answer. Try again, or set the city later on the screen.', 'La recherche n’a pas répondu. Réessayez, ou réglez la ville plus tard sur l’écran.'), 'bad'); }
}
$('find').onclick = findCity;
$('city').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); findCity(); } };

function addFeed() {
  let u; try { u = new URL($('feed').value.trim()); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { say('feed-m', t('Paste the full address of the feed. It starts with https://', 'Collez l’adresse complète du fil. Elle commence par https://'), 'bad'); return; }
  if (!S.settings.local.some(f => f.u === u.href)) S.settings.local.push({ n: u.hostname.replace(/^www\./, ''), u: u.href });
  $('feed').value = ''; say('feed-m', ''); drawFeeds(); changed();
}
$('feed-add').onclick = addFeed;
$('feed').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addFeed(); } };

// ---------- step 2 ----------
const adminOk = () => /^[a-z0-9._-]{3,32}$/.test(S.admin);
let secrets = {}, round = 0;
async function drawRemote() {
  $('rem-steps').hidden = !S.remote; drawUse();
  if (!S.remote) return;
  const n = ++round, s = S.settings, key = passwordOk() ? await screenKey(S.password, s.remote.code) : '';
  if (n !== round) return;
  secrets = { RELAY_KEY: s.relay.key, SCREEN_CODE: s.remote.code, SCREEN_KEY: key, ADMIN_USER: S.admin, ADMIN_PASSWORD: S.adminPassword };
  if (!$('vals').children.length) $('vals').append(...Object.keys(secrets).map(k => {
    const val = k === 'ADMIN_USER' ? el('input', { value: S.admin, spellcheck: false, autocapitalize: 'none', maxLength: 32, oninput: e => { S.admin = secrets.ADMIN_USER = e.target.value.trim().toLowerCase(); say('vals-m', adminOk() ? '' : t('The username needs 3 to 32 letters, numbers, dots or dashes, without accents.', 'Le nom d’utilisateur doit avoir de 3 à 32 lettres, chiffres, points ou tirets, sans accents.'), 'bad'); drawUse(); keep(); } }) : el('code');
    val.id = 'v-' + k; if (k === 'ADMIN_USER') val.setAttribute('aria-label', k);
    const b = el('button', { type: 'button', onclick: async () => {
      if (!secrets[k]) { $('pw').focus(); return; }
      try { await navigator.clipboard.writeText(secrets[k]); b.textContent = t('Copied', 'Copié'); } catch { getSelection().selectAllChildren(val); b.textContent = 'Ctrl+C'; }
      setTimeout(() => { b.textContent = t('Copy', 'Copier'); }, 1600);
    } });
    return el('div', {}, el('dt', { textContent: k }), el('dd', {}, val), b);
  }));
  for (const k in secrets) { if (k !== 'ADMIN_USER') $('v-' + k).textContent = secrets[k] || t('Choose a longer screen password first', 'Choisissez d’abord un mot de passe plus long'); const b = $('v-' + k).closest('div').querySelector('button'); b.textContent = t('Copy', 'Copier'); b.setAttribute('aria-label', t('Copy ', 'Copier ') + k); }
  if (document.activeElement !== $('v-ADMIN_USER')) $('v-ADMIN_USER').value = S.admin;
}
all('[name=rem]').forEach(r => { r.onchange = () => { S.remote = !!r.value; say('save-m', ''); drawRemote(); keep(); }; });

$('relay').oninput = () => { S.settings.relay.url = relayUrl($('relay').value); say('relay-m', ''); drawUse(); keep(); };
$('check').onsubmit = async e => {
  e.preventDefault();
  const u = relayUrl($('relay').value), s = S.settings;
  if (!u) { say('relay-m', t('That is not a full address. It looks like affic-relay.your-name.workers.dev', 'Ce n’est pas une adresse complète. Elle ressemble à affic-relay.votre-nom.workers.dev'), 'bad'); return; }
  s.relay.url = u; keep(); drawUse(); say('relay-m', t('Checking…', 'Vérification…'));
  const get = path => fetch(u + path, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  try {
    const ping = await get('/ping');
    if (!ping.ok || (await ping.text()).trim() !== 'ok') { say('relay-m', t('Something answers there, but it is not an AFFIC relay. Check the address.', 'Quelque chose répond, mais ce n’est pas un relais AFFIC. Vérifiez l’adresse.'), 'bad'); return; }
    const box = await get(`/t/${s.remote.code}?k=${encodeURIComponent(s.relay.key)}`);
    if (box.ok) { saveRelay(u); say('relay-m', t('Connected. The relay is up and has the right key.', 'Connecté. Le relais répond et il a la bonne clé.'), 'ok'); }
    else if (box.status === 403) say('relay-m', t('The relay answers, but its RELAY_KEY is different. Copy it again into Cloudflare, under Settings, Variables and Secrets.', 'Le relais répond, mais sa RELAY_KEY est différente. Copiez-la à nouveau dans Cloudflare, sous Settings, Variables and Secrets.'), 'bad');
    else say('relay-m', t('The relay answers, but RELAY_KEY is missing. Add it in Cloudflare, under Settings, Variables and Secrets.', 'Le relais répond, mais RELAY_KEY manque. Ajoutez-la dans Cloudflare, sous Settings, Variables and Secrets.'), 'bad');
  } catch { say('relay-m', t('No answer. A new address can take a minute to work. If it still fails, your network may block workers.dev.', 'Aucune réponse. Une nouvelle adresse peut prendre une minute. Si ça ne marche toujours pas, votre réseau bloque peut-être workers.dev.'), 'bad'); }
};

// ---------- step 3 ----------
function download(name, text, type) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
$('secrets').onclick = () => { if (!secrets.SCREEN_KEY) { $('pw').focus(); return; } download('affic-secrets.json', JSON.stringify(secrets, null, 2), 'application/json'); };
$('save').onclick = async () => {
  if (!passwordOk()) { say('save-m', t('First choose a screen password of at least 8 characters, in step 1.', 'Choisissez d’abord un mot de passe d’au moins 8 caractères, à l’étape 1.'), 'bad'); $('pw').focus(); return; }
  if (S.remote && !S.settings.relay.url) { say('save-m', t('First paste your relay’s address in step 2, or choose “No, just the screen”.', 'Collez d’abord l’adresse de votre relais à l’étape 2, ou choisissez « Non, seulement l’écran ».'), 'bad'); $('relay').focus(); return; }
  try {
    const settings = finalSettings();
    // The id changes only when a choice changes. The screen then takes these choices once.
    const id = await shortHash(JSON.stringify(settings));
    download('affic.html', writeSetup(await screenFile(), { id, password: S.password, settings }), 'text/html');
    say('save-m', t('Downloaded. Keep a copy, so you can change or update the screen later.', 'Téléchargé. Gardez-en une copie pour changer ou mettre à jour l’écran plus tard.'), 'ok');
  } catch { say('save-m', t('The screen file did not load. Check your connection and try again.', 'Le fichier de l’écran n’a pas pu être chargé. Vérifiez votre connexion et réessayez.'), 'bad'); }
};
const LAUNCHER = `@echo off
rem Opens AFFIC full screen. Keep this file in the same folder as affic.html.
set "BROWSER=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"
start "" "%BROWSER%" --app="file:///%~dp0affic.html" --start-fullscreen --no-first-run --autoplay-policy=no-user-gesture-required --user-data-dir="%LOCALAPPDATA%\\AFFIC"
`;
$('cmd').onclick = () => download('start-affic.cmd', LAUNCHER.replace(/\n/g, '\r\n'), 'application/octet-stream');
const showOs = v => { all('[name=os]').forEach(r => { r.checked = r.value === v; }); all('[data-os]').forEach(d => { d.hidden = d.dataset.os !== v; }); };
all('[name=os]').forEach(r => { r.onchange = () => showOs(r.value); });
showOs(/Mac/.test(navigator.platform) ? 'mac' : /Linux/.test(navigator.platform) && !/Android/.test(navigator.userAgent) ? 'linux' : 'win');

function drawUse() {
  $('use').hidden = !S.remote; const u = S.settings.relay.url;
  if (u) $('use-a').href = u; else $('use-a').removeAttribute('href');
  $('use-a').hidden = !u;
  $('use-t').textContent = !u ? t('Finish step 2 to get its address.', 'Terminez l’étape 2 pour obtenir son adresse.')
    : S.imported ? t('Sign in with your usual account.', 'Connectez-vous avec votre compte habituel.')
      : t(`Sign in as ${S.admin} with the ADMIN_PASSWORD from step 2. It asks you to choose a new password.`, `Connectez-vous comme ${S.admin} avec le ADMIN_PASSWORD de l’étape 2. Un nouveau mot de passe vous sera demandé.`);
}

// ---------- opening an existing file ----------
$('old').onchange = async () => {
  const f = $('old').files[0]; $('old').value = ''; if (!f) return;
  const html = await f.text();
  let setup = null; try { setup = readSetup(html); } catch { /* damaged */ }
  const base = fresh();
  if (!setup?.password || !setup.settings) { say('old-m', t('This is not an AFFIC file made here. Choose the affic.html you downloaded from this page.', 'Ce n’est pas un fichier AFFIC préparé ici. Choisissez le affic.html téléchargé de cette page.'), 'bad'); return; }
  S = { ...base, password: setup.password, settings: { ...base.settings, ...setup.settings } };
  S.remote = !!S.settings.relay.url; if (!S.remote) { S.settings.relay = base.settings.relay; if (!S.settings.remote?.code) S.settings.remote = base.settings.remote; }
  S.imported = S.remote; keep(); $('vals').replaceChildren(); fill(); tv.set(preview());
  say('old-m', t('Opened. Change what you like, then download it in step 3 to get the newest version. Your choices here replace changes made with the remote, but only if you change something.', 'Ouvert. Changez ce que vous voulez, puis téléchargez-le à l’étape 3 pour avoir la dernière version. Vos choix remplacent ceux faits avec la télécommande, seulement si vous changez quelque chose.'));
};

fill();
const start = () => tv.load(preview()).catch(() => {});
start();
onLang(() => { fill(); say('relay-m', ''); say('save-m', ''); start(); });
