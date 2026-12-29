// AFFIC — relais Cloudflare : télécommande, comptes et site de l'écran d'affichage
// Remplace ntfy.sh : boîte aux lettres par sujet, gardée dans un Durable Object.
// Les messages arrivent déjà chiffrés (AES-GCM) par la page : le relais ne peut pas les lire.
//
//   POST /t/{sujet}?k=CLÉ          corps texte (max 64 000 octets)  -> {"id":12,"time":1764612345}
//   GET  /t/{sujet}?k=CLÉ&after=N  messages après le numéro N       -> [{"id":13,"time":…,"message":"…"}]
//   GET  /t/{sujet}?k=CLÉ&ts=T     messages reçus depuis T (secondes Unix)  ·  &ago=90 : depuis 90 s (heure du relais)
//   GET  /t/{sujet}?k=CLÉ  + Upgrade: websocket   connexion en direct : chaque nouveau message arrive aussitôt
//   GET  /f?k=CLÉ&u=ADRESSE         lit un fil RSS ou une API pour la page (gardé 5 min en cache)
//   GET  /yt?v=ID&list=…&t=…        petite page qui intègre une vidéo YouTube (YouTube refuse les pages ouvertes en fichier local)
//   GET  /ping                     -> "ok"
//   GET  /                         télécommande en ligne avec comptes (voir plus bas, « Télécommande en ligne »)
//   /api/…                         connexion, état, commandes, suggestions, comptes, journal (pour la page ci-dessus)
//   Le relais tient aussi un journal (gardé 30 jours) : messages déposés, connexions en direct, écrans vus.
//
// La clé se règle avec : npx wrangler secret put RELAY_KEY
// La télécommande en ligne demande aussi : SCREEN_CODE (code de l'écran) et SCREEN_KEY (clé de l'écran, en base64)

const MAX_BODY = 64000;   // octets par message
const KEEP = 300;         // derniers messages gardés par sujet
const MAX_AGE = 12 * 3600; // secondes
const IDLE = 24 * 3600 * 1000; // sujet effacé après 24 h sans message

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store'
};
const out = (body, status = 200, type = 'application/json; charset=utf-8') =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': type } });

// comparaison à temps constant de la clé
function same(a, b){
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export default {
  async fetch(req, env, ctx){
    const url = new URL(req.url);
    if (url.pathname === '/' || url.pathname === '/index.html') return page();
    if (url.pathname.startsWith('/api/')) return api(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === '/ping') return out('ok', 200, 'text/plain; charset=utf-8');
    if (url.pathname === '/f') return feed(url, env);
    if (url.pathname === '/yt') return yt(url);
    const m = url.pathname.match(/^\/t\/([A-Za-z0-9_-]{1,80})$/);
    if (!m || m[1] === ACCT || m[1] === REG) return out({ error: 'introuvable' }, 404);
    if (!env.RELAY_KEY) return out({ error: 'RELAY_KEY manquante sur le relais' }, 500);
    if (!same(url.searchParams.get('k') || '', env.RELAY_KEY)) return out({ error: 'clé invalide' }, 403);
    if (req.method !== 'GET' && req.method !== 'POST') return out({ error: 'méthode' }, 405);
    if (req.method === 'POST') {
      const len = +(req.headers.get('Content-Length') || 0);
      if (len > MAX_BODY) return out({ error: 'message trop gros' }, 413);
    }
    const stub = env.RELAY.get(env.RELAY.idFromName(m[1]));
    // journal du relais : chaque message déposé et chaque connexion en direct (sans ralentir la réponse)
    const live = (req.headers.get('Upgrade') || '').toLowerCase() === 'websocket';
    if (req.method === 'POST' || live) {
      let head = '';
      if (req.method === 'POST') { try { head = (await req.clone().text()).slice(0, 60); } catch(e) {} }
      const p = head.split('|'), bytes = +(req.headers.get('Content-Length') || 0);
      // un message coupé en morceaux n'est noté qu'une fois (au premier morceau)
      if (live || p[1] === '0' || p.length < 4) ctx.waitUntil(regLog(env, { topic: m[1], live, b: bytes, n: +p[2] || 1, k: live ? 'connexion en direct' : 'message chiffré' }));
    }
    return stub.fetch(req);
  }
};

// lecture d'un fil RSS ou d'une API pour la page (remplace les relais publics allorigins / corsproxy)
async function feed(url, env){
  if (!env.RELAY_KEY || !same(url.searchParams.get('k') || '', env.RELAY_KEY)) return out({ error: 'clé invalide' }, 403);
  let target;
  try { target = new URL(url.searchParams.get('u') || ''); } catch(e) { return out({ error: 'adresse invalide' }, 400); }
  if (!/^https?:$/.test(target.protocol)) return out({ error: 'adresse invalide' }, 400);
  try {
    const r = await fetch(target.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept': 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*' },
      redirect: 'follow',
      cf: { cacheTtl: 300, cacheEverything: true }
    });
    const body = await r.arrayBuffer();
    if (body.byteLength > 5000000) return out({ error: 'réponse trop grosse' }, 502);
    // toujours du texte, jamais une page : sinon un site externe pourrait s'exécuter à l'adresse du relais, avec la session de la personne connectée
    const cs = (r.headers.get('Content-Type') || '').match(/charset=["']?([\w-]{1,20})/i);
    return new Response(body, { status: r.status, headers: { ...CORS, 'Content-Type': 'text/plain; charset=' + (cs ? cs[1] : 'utf-8'), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox; frame-ancestors 'none'" } });
  } catch(e) { return out({ error: 'source injoignable' }, 502); }
}

const pad = n => String(n).padStart(12, '0');

export class Relay {
  constructor(ctx, env){
    this.ctx = ctx; this.env = env;
    // « ping » reçu sur une connexion en direct : répondu sans réveiller l'objet (pas de durée facturée)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(req){
    // l'objet réservé aux comptes de la télécommande en ligne (jamais joignable par /t/…)
    // erreurs inattendues : le détail reste dans les journaux de Cloudflare, la page reçoit un message simple
    if (new URL(req.url).hostname === 'comptes.interne') return accounts(this, req).catch(e => { console.error('comptes', e && e.stack || e); return json({ error: 'Erreur interne du relais. Réessaie dans un moment.' }, 500); });
    if (new URL(req.url).hostname === 'registre.interne') return registry(this, req);
    const url = new URL(req.url), st = this.ctx.storage, now = Math.floor(Date.now() / 1000);
    // connexion en direct (WebSocket) : l'objet dort entre deux messages, comme ça il ne coûte presque rien
    if ((req.headers.get('Upgrade') || '').toLowerCase() === 'websocket') {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    if (req.method === 'POST') {
      const body = await req.text();
      if (!body) return out({ error: 'message vide' }, 400);
      if (new TextEncoder().encode(body).length > MAX_BODY) return out({ error: 'message trop gros' }, 413);
      const seq = ((await st.get('seq')) || 0) + 1;
      await st.put({ seq, ['m:' + pad(seq)]: { t: now, m: body } });
      if (seq > KEEP) await st.delete('m:' + pad(seq - KEEP));
      await st.setAlarm(Date.now() + IDLE);
      // envoi immédiat à tous ceux qui écoutent en direct
      const msg = JSON.stringify({ id: seq, time: now, message: body });
      for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch(e) {} }
      return out({ id: seq, time: now });
    }
    // lecture interne (télécommande en ligne, jamais joignable de l'extérieur) : les derniers messages, sans filtre d'âge
    if (url.hostname === 'relais.interne') {
      const last = parseInt(url.searchParams.get('last') || '0', 10) || 0, af = parseInt(url.searchParams.get('after') || '0', 10) || 0;
      const L = last ? [...(await st.list({ prefix: 'm:', reverse: true, limit: Math.min(last, 300) }))].reverse() : [...(await st.list({ prefix: 'm:', start: 'm:' + pad(af + 1), limit: 100 }))];
      return out({ seq: (await st.get('seq')) || 0, list: L.map(([k, v]) => ({ id: parseInt(k.slice(2), 10), time: v.t, message: v.m })) });
    }
    const after = Math.max(0, parseInt(url.searchParams.get('after') || '0', 10) || 0);
    // « ago » : fenêtre calculée avec l'heure du relais (évite les soucis d'horloge du poste)
    const ago = parseInt(url.searchParams.get('ago') || '0', 10) || 0;
    let ts = ago ? now - ago : parseInt(url.searchParams.get('ts') || '0', 10) || 0;
    // heure du poste décalée (fuseau mal réglé, horloge qui avance) : on prend plutôt les 30 dernières secondes
    if (!ago && ts && (ts > now - 5 || ts < now - 120)) ts = now - 30;
    const list = await st.list({ prefix: 'm:', start: 'm:' + pad(after + 1), limit: 100 });
    const res = [];
    for (const [k, v] of list) {
      if (v.t < now - MAX_AGE || v.t < ts) continue;
      res.push({ id: parseInt(k.slice(2), 10), time: v.t, message: v.m });
    }
    return out(res);
  }

  async webSocketMessage(ws, msg){ /* rien à faire : les « ping » sont répondus automatiquement */ }
  async webSocketClose(ws, code){ try { ws.close(code, 'fin'); } catch(e) {} }

  // aucun message depuis 24 h : on vide le sujet (jamais l'objet des comptes)
  async alarm(){ if (await this.ctx.storage.get('acct')) return; if (await this.ctx.storage.get('reg')) return regClean(this); await this.ctx.storage.deleteAll(); }
}

// lecteur YouTube : la page de l'écran est souvent ouverte en fichier local, et YouTube exige une vraie adresse d'origine.
// Les commandes (pause, son…) de la page passent par ici vers le lecteur, et ses réponses reviennent.
function yt(url){
  if (url.searchParams.get('ping')) return out('ok', 200, 'text/plain; charset=utf-8');
  const v = (url.searchParams.get('v') || '').replace(/[^\w-]/g, '').slice(0, 20);
  const list = (url.searchParams.get('list') || '').replace(/[^\w-]/g, '').slice(0, 64);
  const t = Math.max(0, parseInt(url.searchParams.get('t') || '0', 10) || 0);
  if (!v && !list) return out('vidéo manquante', 400, 'text/plain; charset=utf-8');
  const q = new URLSearchParams({ autoplay: '1', enablejsapi: '1', rel: '0', playsinline: '1', origin: url.origin });
  if (t) q.set('start', String(t));
  if (list) { q.set('list', list); if (!v) q.set('listType', 'playlist'); }
  const src = 'https://www.youtube.com/embed/' + (v || 'videoseries') + '?' + q;
  const html = `<!doctype html><meta charset="utf-8"><meta name="referrer" content="strict-origin-when-cross-origin"><title>Vidéo</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{border:0;width:100%;height:100%}</style>
<iframe id="f" src="${src}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
<script>const f=document.getElementById('f');addEventListener('message',e=>{if(e.source===parent)f.contentWindow.postMessage(e.data,'*');else if(e.source===f.contentWindow)parent.postMessage(e.data,'*');});</script>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
