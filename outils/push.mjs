// AFFIC — envoie une commande à l'écran par le relais Cloudflare, comme la télécommande (Node 18 ou plus).
// Le relais, sa clé et le mot de passe sont lus dans ecran/index.html (ta copie, avec tes valeurs);
// le code de l'écran est lu dans la variable AFFIC_CODE ou dans le fichier outils/.code-ecran (gardé hors du dépôt).
//   node outils/push.mjs ping                   -> demande l'état de l'écran
//   node outils/push.mjs push ecran/index.html  -> envoie une mise à jour (vérifie d'abord la syntaxe)
import fs from 'node:fs';
const page = fs.readFileSync(new URL('../ecran/index.html', import.meta.url), 'utf8');
const RELAY = { url: (page.match(/relay: \{ url: '([^']*)'/) || [])[1] || '', key: (page.match(/relay: \{ url: '[^']*', key: '([^']*)'/) || [])[1] || '' };
const PASSWORD = page.match(/const PASSWORD = '([^']+)'/)[1];
if (PASSWORD === 'changez-moi') console.warn('Attention : le mot de passe de l’écran est encore « changez-moi ».');
const CODE = (process.env.AFFIC_CODE || (fs.existsSync(new URL('./.code-ecran', import.meta.url)) ? fs.readFileSync(new URL('./.code-ecran', import.meta.url), 'utf8') : '')).trim();
if (!CODE) { console.error('Code de l’écran manquant : AFFIC_CODE=sti-… node outils/push.mjs ping'); process.exit(1); }
if (!RELAY.url || !RELAY.key) { console.error('Relais manquant : écris l’adresse et la clé du relais dans ecran/index.html (relay: { url, key }).'); process.exit(1); }
const enc = t => new TextEncoder().encode(t), b64 = u => Buffer.from(u).toString('base64'), unb64 = t => new Uint8Array(Buffer.from(t, 'base64'));
const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc('sti-affichage-' + CODE), iterations: 150000, hash: 'SHA-256' },
  await crypto.subtle.importKey('raw', enc(PASSWORD + '|' + CODE), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
async function seal(obj){
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await new Response(new Blob([enc(JSON.stringify(obj))]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
}
async function unseal(str){
  const [iv, ct] = str.split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
  try { return JSON.parse(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text()); } catch(e) { return JSON.parse(new TextDecoder().decode(plain)); }
}
const addr = t => `${RELAY.url}/t/${t}?k=${encodeURIComponent(RELAY.key)}`;
async function send(obj){
  const o = { ...obj, mid: obj.mid || Math.random().toString(36).slice(2, 10) };
  const s = await seal(o), id = Math.random().toString(36).slice(2, 8), size = 30000, n = Math.ceil(s.length / size);
  for (let i = 0; i < n; i++) {
    const r = await fetch(addr(CODE), { method: 'POST', body: `${id}|${i}|${n}|${s.slice(i * size, (i + 1) * size)}` });
    if (!r.ok) throw new Error('relais ' + r.status);
  }
  return n;
}
async function replies(sinceMs, waitMs, minAt = 0){
  const start = Date.now(), end = start + waitMs, out = [], parts = {}; let after = 0;
  while (Date.now() < end) {
    const r = await fetch(addr(CODE + '-r') + (after ? `&after=${after}` : '&ago=' + Math.ceil((sinceMs + Date.now() - start) / 1000)), { cache: 'no-store' });
    for (const m of await r.json()) {
      if (m.id <= after) continue; after = m.id;
      const [id, i, n, chunk] = String(m.message).split('|'); (parts[id] = parts[id] || [])[+i] = chunk;
      if (parts[id].filter(x => x != null).length < +n) continue;
      try { const o = await unseal(parts[id].join('')); if (!minAt || (o.at || 0) >= minAt) out.push(o); } catch(e) { out.push({ illisible: true }); }
      delete parts[id];
    }
    if (out.length) return out;
    await new Promise(r => setTimeout(r, 3000));
  }
  return out;
}
const short = o => o.illisible ? 'réponse illisible (mauvais code ?)' : JSON.stringify({ skin: o.d && o.d.skin, version: (o.vers && o.vers[0] && o.vers[0].v) || o.hist && o.hist[0], filev: o.filev, page: o.page, up: o.up, note: o.note });
const [cmd, file] = process.argv.slice(2);
if (cmd === 'ping') {
  const t0 = Date.now(); await send({ t: 'ping' });
  const r = await replies(5000, +(process.env.WAIT || 40000), t0 - 2000); console.log(r.length ? r.map(short).join('\n') : 'aucune réponse de l’écran (éteint, hors ligne ou télécommande désactivée)');
} else if (cmd === 'theme') {
  // lit tous les réglages de l'écran, change seulement le thème, et les renvoie (comme la télécommande)
  await send({ t: 'ping' });
  const st = (await replies(5000, 40000)).find(o => o.d);
  if (!st) throw new Error('l’écran n’a pas envoyé ses réglages');
  console.log('thème avant :', st.d.skin);
  st.d.skin = file;
  const t1 = Date.now(); await send({ t: 'settings', d: st.d });
  const r = await replies(3000, 40000, t1); console.log(r.length ? r.map(o => 'thème maintenant : ' + (o.d ? o.d.skin : '?') + ' · page ' + o.page).join('\n') : 'pas de réponse');
} else if (cmd === 'push') {
  const code = fs.readFileSync(file, 'utf8'), v = (code.match(/window\.STI_VERSION = '([\d.\-]+)'/) || [])[1];
  if (!v) throw new Error('version introuvable');
  // le même contrôle de syntaxe que d'habitude : on n'envoie jamais une page qui ne démarre pas
  let i = 0; for (const m of code.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)) { i++; new Function(m[1]); }
  if (/data-app="telecommande"/.test((code.match(/<html[^>]*>/) || [''])[0])) throw new Error('ceci est la télécommande, pas l’écran');
  const n = await send({ t: 'update', v, code, back: 0, mid: 'up' + v });
  console.log(`version ${v} envoyée (${n} morceaux, ${i} scripts vérifiés)`);
  const r = await replies(5000, 60000); console.log(r.length ? r.map(short).join('\n') : 'pas encore de réponse de l’écran');
}
