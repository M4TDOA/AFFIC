// Sends a command to the screen through your relay, like the remote does (Node 18 or newer).
// The relay, password and screen code are read from your own configured file (affic.html).
//   node tools/push.mjs ping affic.html              ask the screen for its status
//   node tools/push.mjs push affic.html              send this file as an update
//   node tools/push.mjs theme affic.html horizon     change the theme
import fs from 'node:fs';
const [cmd, file, arg] = process.argv.slice(2);
if (!['ping', 'push', 'theme'].includes(cmd) || !file) { console.error('Usage: node tools/push.mjs ping|push|theme affic.html [theme]'); process.exit(1); }
const page = fs.readFileSync(file, 'utf8');
const found = page.match(/window\.AFFIC_SETUP = (\{.*\});<\/script>/);
const setup = found ? JSON.parse(found[1]) : {}, set = setup.settings || {};
const PASSWORD = setup.password, RELAY = set.relay || {}, CODE = process.env.AFFIC_CODE || (set.remote || {}).code;
if (!PASSWORD || !RELAY.url || !RELAY.key || !CODE) { console.error('This file has no remote set up. Make one at https://m4tdoa.github.io/AFFIC/setup/'); process.exit(1); }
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
    if (!r.ok) throw new Error('relay ' + r.status);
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
const short = o => o.illisible ? 'unreadable answer (wrong password or code?)' : JSON.stringify({ skin: o.d && o.d.skin, version: (o.vers && o.vers[0] && o.vers[0].v) || o.hist && o.hist[0], filev: o.filev, page: o.page, up: o.up, note: o.note });
if (cmd === 'ping') {
  const t0 = Date.now(); await send({ t: 'ping' });
  const r = await replies(5000, +(process.env.WAIT || 40000), t0 - 2000); console.log(r.length ? r.map(short).join('\n') : 'no answer from the screen (off, offline, or remote turned off)');
} else if (cmd === 'theme') {
  // reads every setting, changes only the theme, and sends them back
  await send({ t: 'ping' });
  const st = (await replies(5000, 40000)).find(o => o.d);
  if (!st) throw new Error('the screen did not send its settings');
  console.log('theme before:', st.d.skin);
  st.d.skin = arg;
  const t1 = Date.now(); await send({ t: 'settings', d: st.d });
  const r = await replies(3000, 40000, t1); console.log(r.length ? r.map(o => 'theme now: ' + (o.d ? o.d.skin : '?') + ', page ' + o.page).join('\n') : 'no answer');
} else if (cmd === 'push') {
  const code = page, v = (code.match(/window\.STI_VERSION = '([\d.\-]+)'/) || [])[1];
  if (!v) throw new Error('version not found');
  // never send a page whose scripts do not parse
  let i = 0; for (const m of code.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)) { i++; new Function(m[1]); }
  if (/data-app="telecommande"/.test((code.match(/<html[^>]*>/) || [''])[0])) throw new Error('this is the remote, not the screen');
  const n = await send({ t: 'update', v, code, back: 0, mid: 'up' + v });
  console.log(`version ${v} sent (${n} parts, ${i} scripts checked)`);
  const r = await replies(5000, 60000); console.log(r.length ? r.map(short).join('\n') : 'no answer from the screen yet');
}
