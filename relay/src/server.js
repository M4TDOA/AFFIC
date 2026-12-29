
// ===================================================================================================
// Télécommande en ligne avec comptes (ajout de décembre 2026) — tout le reste du relais est inchangé.
//   GET  /            la page de la télécommande (connexion par compte)
//   /api/...          connexion, état de l'écran, commandes, suggestions, comptes, journal
// Secrets à régler sur le relais : SCREEN_CODE (code de l'écran) et SCREEN_KEY (clé AES de l'écran, en base64).
// Les comptes, les sessions et le journal sont gardés dans un Durable Object réservé (« __sti_comptes__ »),
// que les adresses publiques /t/… ne peuvent pas atteindre.
// ===================================================================================================
const ACCT = '__sti_comptes__';
// l'écran que cette télécommande contrôle. La clé est dérivée du code et du mot de passe de l'écran (PBKDF2, comme la télécommande).
// Des secrets SCREEN_CODE / SCREEN_KEY réglés sur le relais ont priorité sur ces valeurs.
// L'écran contrôlé et le premier compte administrateur viennent des secrets du Worker (rien n'est écrit dans le code) :
//   SCREEN_CODE    code de l'écran (réglages de l'écran → Télécommande)
//   SCREEN_KEY     clé de l'écran, calculée par le site d’installation à partir du code et du mot de passe de l'écran
//   ADMIN_USER     nom du premier administrateur (créé au premier démarrage seulement)
//   ADMIN_PASSWORD son mot de passe de départ (il devra le changer à la première connexion); ce secret peut être effacé ensuite
// sel fixe et public pour le calcul « factice » quand un compte n'existe pas (même temps de réponse); ce n'est pas un secret
const DUMMY_SALT = 'QUZGSUMtZmFjdGljZS0wMQ==';
const PBKDF2_IT = 30000;
const PW_MIN = 12;         // longueur minimale d'un mot de passe
// droits : chaque compte a une liste de droits; les rôles sont des préréglages que l'admin peut ajuster compte par compte
const PERMS = {
  voir: 'Voir l’état de l’écran',
  suggerer: 'Envoyer des suggestions',
  naviguer: 'Changer de page, pause',
  annonce: 'Modifier le message d’alerte',
  reglages: 'Thème, durée, pages visibles, mode nuit',
  redemarrer: 'Recharger l’écran',
  systeme: 'Mises à jour, versions, clés et sauvegarde de l’écran',
  approuver: 'Approuver les suggestions',
  comptes: 'Gérer les comptes et lire le journal'
};
const ROLES = {
  observateur: { n: 'Observateur', p: ['voir'] },
  suggestion: { n: 'Suggestions', p: ['voir', 'suggerer'] },
  navigation: { n: 'Navigation', p: ['voir', 'suggerer', 'naviguer'] },
  contenu: { n: 'Contenu', p: ['voir', 'suggerer', 'naviguer', 'annonce', 'approuver'] },
  complet: { n: 'Contrôle complet', p: ['voir', 'suggerer', 'naviguer', 'annonce', 'reglages', 'redemarrer', 'systeme', 'approuver'] },
  admin: { n: 'Administrateur', p: Object.keys(PERMS) },
  perso: { n: 'Personnalisé', p: [] }
};
// réglages de l'écran qui contiennent des clés : visibles et modifiables seulement avec le droit « systeme »
const PROTECT = ['relay', 'remote', 'tomtomKey', 'finnhubKey', 'tmdbKey'];
const OPERM_N = p => PERMS[p] || p;
const SESSION_H = 12;            // heures
const LOCK_AFTER = 5, LOCK_MIN = 15;

async function api(req, env){
  if (!env.RELAY) return out({ error: 'relais mal configuré' }, 500);
  const url = new URL(req.url);
  // une requête qui modifie quelque chose doit venir de la page du relais elle-même
  if (req.method !== 'GET') {
    const o = req.headers.get('Origin');
    if (o && o !== url.origin) return json({ error: 'origine refusée' }, 403);
  }
  const fwd = new Request('https://comptes.interne' + url.pathname + url.search, req);
  fwd.headers.set('X-IP', req.headers.get('CF-Connecting-IP') || '');
  const stub = env.RELAY.get(env.RELAY.idFromName(ACCT));
  return stub.fetch(fwd);
}
const json = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra } });
const b64e = u => { let s = ''; const a = new Uint8Array(u); for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
const b64d = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const tenc = t => new TextEncoder().encode(t);
const rid = (n = 24) => b64e(crypto.getRandomValues(new Uint8Array(n))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha(t){ return b64e(await crypto.subtle.digest('SHA-256', tenc(t))); }
async function hashPw(p, s, i = PBKDF2_IT){
  const salt = s ? b64d(s) : crypto.getRandomValues(new Uint8Array(16));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: i, hash: 'SHA-256' }, await crypto.subtle.importKey('raw', tenc(p), 'PBKDF2', false, ['deriveBits']), 256);
  return { s: b64e(salt), h: b64e(bits), i };
}
const cleanU = u => String(u || '').trim().toLowerCase();
const validU = u => /^[a-z0-9._-]{3,32}$/.test(u);
const eff = x => { if (x && ROLES[x.role] && x.role !== 'perso') x.perms = ROLES[x.role].p; return x; };
const pubUser = x => ({ u: x.u, name: x.name || '', role: x.role, perms: x.perms, disabled: !!x.disabled, created: x.created, last: x.last || 0, mustChange: !!x.mustChange });

// --- le côté écran : mêmes messages que la télécommande (AES-GCM + gzip, découpés en morceaux) ---
let screenKeyP = null;
function screenKey(env){
  if (!screenKeyP) screenKeyP = crypto.subtle.importKey('raw', b64d(env.SCREEN_KEY), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  return screenKeyP;
}
async function seal(env, obj){
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await new Response(new Blob([tenc(JSON.stringify(obj))]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  return b64e(iv) + '.' + b64e(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await screenKey(env), data));
}
async function unseal(env, str){
  const [iv, ct] = str.split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(iv) }, await screenKey(env), b64d(ct));
  try { return JSON.parse(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text()); }
  catch(e) { return JSON.parse(new TextDecoder().decode(plain)); }
}
async function toScreen(env, obj, who){
  const o = { ...obj, mid: obj.mid || rid(6) }, s = await seal(env, o), id = rid(4), size = 30000, n = Math.ceil(s.length / size);
  const stub = env.RELAY.get(env.RELAY.idFromName(env.SCREEN_CODE));
  for (let i = 0; i < n; i++) {
    const r = await stub.fetch(new Request('https://relais.interne/t/' + env.SCREEN_CODE, { method: 'POST', body: `${id}|${i}|${n}|${s.slice(i * size, (i + 1) * size)}` }));
    if (!r.ok) throw new Error('relais ' + r.status);
  }
  const CMD = { next: 'page suivante', prev: 'page précédente', pause: 'pause / reprise', goto: 'aller à la page', reload: 'recharger l’écran', goal: 'test du but' };
  const what = obj.t === 'cmd' ? (CMD[obj.c] || obj.c) + (obj.p ? ' « ' + obj.p + ' »' : '') : obj.t === 'update' ? 'mise à jour vers ' + obj.v : obj.t === 'ping' ? (obj.lite ? 'demande d’état' : 'demande d’état complet') : { settings: 'réglages', rollback: 'changement de version ' + (obj.v || ''), revert: 'retour à la version du fichier', getcode: 'demande du fichier' }[obj.t] || obj.t;
  await regLog(env, { topic: env.SCREEN_CODE, k: what + ' · télécommande en ligne', w: who || '', b: s.length, n });
}

// --- l'objet des comptes (une seule instance, nommée ACCT) ---
async function accounts(self, req){
  const env = self.env, st = self.ctx.storage, url = new URL(req.url), path = url.pathname, now = Date.now(), ip = req.headers.get('X-IP') || '';
  if (!(await st.get('acct'))) {
    // premier démarrage : le premier administrateur vient des secrets ADMIN_USER et ADMIN_PASSWORD (il devra changer son mot de passe)
    const au = cleanU(env.ADMIN_USER), ap = String(env.ADMIN_PASSWORD || '');
    if (validU(au) && ap.length >= PW_MIN) await st.put({ acct: 1, ['u:' + au]: { u: au, name: '', role: 'admin', perms: ROLES.admin.p, pw: await hashPw(ap), created: now, mustChange: true } });
    else if (path === '/api/login') return json({ error: 'Aucun compte encore. Règle les secrets ADMIN_USER et ADMIN_PASSWORD (12 caractères ou plus) du Worker (voir le README), puis réessaie.' }, 503);
  }
  const body = req.method === 'GET' ? {} : await req.json().catch(() => ({}));
  const log = async (u, a, d = '') => { const L = (await st.get('log')) || []; L.unshift({ t: now, u, a, d: String(d).slice(0, 200) }); await st.put('log', L.slice(0, 500)); };
  const cookie = (req.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith('sti_s='));
  const token = cookie ? cookie.slice(6) : '';
  let me = null, sk = '';
  if (token) {
    sk = 's:' + await sha(token);
    const s = await st.get(sk);
    if (s && s.exp > now) { const x = eff(await st.get('u:' + s.u)); if (x && !x.disabled) me = x; }
    if (s && !me) await st.delete(sk);
  }
  const need = p => { if (!me) return json({ error: 'Connexion requise' }, 401); if (me.mustChange && !['/api/password', '/api/me', '/api/logout'].includes(path)) return json({ error: 'Change d’abord ton mot de passe', mustChange: true }, 403); if (p && !me.perms.includes(p)) { log(me.u, 'accès refusé', OPERM_N(p) + ' · ' + path).catch(() => {}); return json({ error: 'Ton compte n’a pas ce droit' }, 403); } return null; };
  const setCookie = (v, age) => `sti_s=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;

  if (path === '/api/_page') return me && !me.mustChange ? appPage() : page();

  // --- télécommande complète : tout message passe ici, le relais vérifie le droit puis chiffre pour l'écran ---
  if (path === '/api/send' && req.method === 'POST') {
    const o = body.o; if (!o || typeof o !== 'object') return json({ error: 'message invalide' }, 400);
    const t = o.t, NAV = ['next', 'prev', 'pause', 'goto', 'goal'];
    const p = t === 'ping' ? 'voir' : t === 'cmd' ? (o.c === 'reload' ? 'redemarrer' : NAV.includes(o.c) ? 'naviguer' : '') : t === 'settings' ? 'reglages' : ['update', 'rollback', 'revert', 'getcode'].includes(t) ? 'systeme' : '';
    if (!p) return json({ error: 'commande inconnue' }, 400);
    const e = need(p); if (e) return e;
    if (!env.SCREEN_CODE || !env.SCREEN_KEY) return json({ error: 'Le relais n’a pas le code de l’écran.' }, 500);
    if (t === 'ping') {
      // plusieurs personnes connectées : un seul ping à la fois suffit, la réponse est partagée
      const lp = (await st.get('lastPing')) || 0, lf = (await st.get('lastFull')) || 0, full = !o.lite;
      if (full ? now - lf < 3000 : now - lp < 5000) return json({ ok: true, shared: true });
      await st.put(full ? { lastPing: now, lastFull: now } : { lastPing: now });
      await toScreen(env, { t: 'ping', lite: full ? 0 : 1 }, me.u); return json({ ok: true });
    }
    if (t === 'cmd') {
      const msg = { t: 'cmd', c: o.c }; if (o.c === 'goto') msg.p = String(o.p || '').slice(0, 80);
      await toScreen(env, msg, me.u); await st.put('lastPing', 0);
      await log(me.u, { next: 'page suivante', prev: 'page précédente', pause: 'pause / reprise', goto: 'aller à la page', reload: 'recharger l’écran', goal: 'test du but' }[o.c], msg.p || '');
      return json({ ok: true });
    }
    if (t === 'settings') {
      if (!o.d || typeof o.d !== 'object' || Array.isArray(o.d)) return json({ error: 'réglages invalides' }, 400);
      await readReplies(self);
      const S = (await getBig(st, 'screen')) || {}, old = S.d, d = o.d;
      if (!me.perms.includes('systeme')) {
        if (!old) { await toScreen(env, { t: 'ping' }, me.u); return json({ error: 'L’écran n’a pas encore envoyé ses réglages. Réessaie dans une minute.' }, 409); }
        for (const k of PROTECT) { if (k in old) d[k] = old[k]; else delete d[k]; }
      }
      // la télécommande de l'écran reste toujours branchée sur ce relais
      d.remote = { ...((old && old.remote) || {}), on: true, code: env.SCREEN_CODE };
      await toScreen(env, { t: 'settings', d }, me.u);
      const ch = old ? Object.keys(d).filter(k => JSON.stringify(d[k]) !== JSON.stringify(old[k])) : [];
      S.d = d; S.dAt = now; await putBig(st, 'screen', S); await st.put('lastPing', 0);
      await log(me.u, 'réglages', ch.length ? 'changé : ' + ch.join(', ') : 'enregistrés');
      return json({ ok: true });
    }
    // mises à jour et versions (droit « systeme »)
    let msg;
    if (t === 'update') {
      const v = String(o.v || ''), code = String(o.code || '');
      if (!/^\d{4}\.\d{2}\.\d{2}-\d{2}$/.test(v) || code.length > 4000000) return json({ error: 'version invalide' }, 400);
      msg = { t, v, code, back: o.back ? 1 : 0, mid: typeof o.mid === 'string' ? o.mid.slice(0, 60) : undefined };
      await log(me.u, 'mise à jour envoyée', v);
    } else if (t === 'rollback') { msg = { t, v: String(o.v || '').slice(0, 20) }; await log(me.u, 'changement de version', msg.v); }
    else if (t === 'revert') { msg = { t }; await log(me.u, 'retour à la version du fichier'); }
    else msg = { t };
    await toScreen(env, msg, me.u); await st.put('lastPing', 0);
    return json({ ok: true });
  }
  if (path === '/api/replies') {
    const e = need('voir'); if (e) return e;
    if (!env.SCREEN_CODE || !env.SCREEN_KEY) return json({ error: 'Le relais n’a pas le code de l’écran.' }, 500);
    await readReplies(self);
    const after = Math.max(0, parseInt(url.searchParams.get('after') || '0', 10) || 0), last = (await st.get('qn')) || 0;
    let ns = []; for (let n = Math.max(after + 1, last - 29); n <= last; n++) ns.push(n);
    if (!after) ns = ns.slice(-3);
    const list = [];
    for (const n of ns) {
      const o = await getBig(st, 'q:' + n); if (!o) continue;
      if (o.t === 'code') continue;
      if (o.d) { if (!me.perms.includes('reglages') && !me.perms.includes('systeme')) delete o.d; else if (!me.perms.includes('systeme')) for (const k of PROTECT) delete o.d[k]; }
      list.push({ n, o });
    }
    return json({ last, list });
  }

  if (path === '/api/login' && req.method === 'POST') {
    const u = cleanU(body.u), p = String(body.p || '');
    const lk = 'l:' + u, ik = 'i:' + ip, L = (await st.get(lk)) || { n: 0, until: 0 }, I = (await st.get(ik)) || { n: 0, until: 0 };
    if (L.until > now || I.until > now) return json({ error: `Trop d’essais. Réessaie dans ${Math.ceil((Math.max(L.until, I.until) - now) / 60000)} min.` }, 429);
    const x = validU(u) ? await st.get('u:' + u) : null;
    eff(x);
    const hp = await hashPw(p, x ? x.pw.s : DUMMY_SALT, x ? x.pw.i : PBKDF2_IT);
    const ok = !!x && !x.disabled && same(hp.h, x.pw.h);
    if (!ok) {
      L.n++; I.n++; if (L.n >= LOCK_AFTER) { L.until = now + LOCK_MIN * 60000; L.n = 0; } if (I.n >= LOCK_AFTER * 4) { I.until = now + LOCK_MIN * 60000; I.n = 0; }
      await st.put({ [lk]: L, [ik]: I }); await log(u || '?', 'connexion refusée', ip);
      return json({ error: 'Nom d’utilisateur ou mot de passe incorrect' }, 401);
    }
    await st.delete([lk]);
    if (sk) await st.delete(sk);
    const t = rid(32); await st.put('s:' + await sha(t), { u, exp: now + SESSION_H * 3600000 });
    x.last = now; await st.put('u:' + u, x); await log(u, 'connexion', ip);
    return json({ me: pubUser(x) }, 200, { 'Set-Cookie': setCookie(t, SESSION_H * 3600) });
  }
  if (path === '/api/logout') { if (sk) await st.delete(sk); return json({ ok: true }, 200, { 'Set-Cookie': setCookie('', 0) }); }
  if (path === '/api/me') { const e = need(); if (e && !(me && me.mustChange)) return e; return json({ me: pubUser(me), perms: PERMS, roles: ROLES }); }
  if (path === '/api/password' && req.method === 'POST') {
    if (!me) return json({ error: 'Connexion requise' }, 401);
    if (!same((await hashPw(String(body.old || ''), me.pw.s, me.pw.i)).h, me.pw.h)) { await log(me.u, 'changement de mot de passe refusé', ip); return json({ error: 'Mot de passe actuel incorrect' }, 400); }
    const nw = String(body.nw || ''); if (nw.length < PW_MIN) return json({ error: `Le nouveau mot de passe doit avoir au moins ${PW_MIN} caractères` }, 400);
    me.pw = await hashPw(nw); me.mustChange = false; await st.put('u:' + me.u, me);
    // les autres sessions de ce compte sont fermées
    for (const [k, v] of await st.list({ prefix: 's:' })) if (v.u === me.u && k !== sk) await st.delete(k);
    await log(me.u, 'mot de passe changé'); return json({ ok: true });
  }

  // --- état de l'écran : dernière réponse connue, et un « ping » si elle date ---
  if (path === '/api/state') {
    const e = need('voir'); if (e) return e;
    if (!env.SCREEN_CODE || !env.SCREEN_KEY) return json({ error: 'Le relais n’a pas encore le code de l’écran (secrets SCREEN_CODE et SCREEN_KEY).' }, 500);
    await readReplies(self);
    const S = (await getBig(st, 'screen')) || {}, lp = (await st.get('lastPing')) || 0, full = url.searchParams.get('full') === '1';
    const lf = (await st.get('lastFull')) || 0, wantFull = full && now - (S.dAt || 0) > 60000 && now - lf > 8000;
    if (wantFull || now - lp > 20000) { await st.put(wantFull ? { lastPing: now, lastFull: now } : { lastPing: now }); try { await toScreen(env, { t: 'ping', lite: wantFull ? 0 : 1 }, me.u); } catch(e) {} }
    const d = S.d || {};
    const out2 = { seen: S.at || 0, page: S.page || '', pages: S.pages || [], paused: !!S.paused, version: S.ver || '', pinged: lp };
    if (me.perms.includes('annonce') || me.perms.includes('reglages')) Object.assign(out2, { notice: d.notice || '', haveSettings: !!S.d, settingsAt: S.dAt || 0 });
    if (me.perms.includes('reglages')) Object.assign(out2, { skin: d.skin || 'auto', seconds: d.seconds || 20, mode: d.mode || 'auto', order: d.order || S.pages || [], hidden: d.hidden || [], night: d.night || null });
    return json(out2);
  }
  if (path === '/api/cmd' && req.method === 'POST') {
    const c = String(body.c || ''), p = c === 'reload' ? 'redemarrer' : 'naviguer', e = need(p); if (e) return e;
    if (!['next', 'prev', 'pause', 'goto', 'reload'].includes(c)) return json({ error: 'commande inconnue' }, 400);
    const msg = { t: 'cmd', c }; if (c === 'goto') msg.p = String(body.p || '').slice(0, 80);
    await toScreen(env, msg, me.u); await st.put('lastPing', 0);
    await log(me.u, { next: 'page suivante', prev: 'page précédente', pause: 'pause / reprise', goto: 'aller à la page', reload: 'recharger l’écran' }[c], msg.p || '');
    return json({ ok: true });
  }
  if ((path === '/api/notice' || path === '/api/settings') && req.method === 'POST') {
    const isN = path === '/api/notice', e = need(isN ? 'annonce' : 'reglages'); if (e) return e;
    const r = await applySettings(self, isN ? { notice: body.notice } : body, me.u);
    return json(r.error ? r : { ok: true }, r.error ? 409 : 200);
  }

  // --- suggestions ---
  if (path === '/api/suggestions') {
    if (req.method === 'POST') {
      const e = need('suggerer'); if (e) return e;
      const kind = ['ajout', 'annonce', 'autre'].includes(body.kind) ? body.kind : 'autre', text = String(body.text || '').trim().slice(0, 1000), p = String(body.p || '').trim().slice(0, 80);
      if (kind === 'ajout' && !p) return json({ error: 'Donne un nom à la page proposée' }, 400);
      if (!text && !p) return json({ error: 'Suggestion vide' }, 400);
      const S = (await st.get('sugg')) || []; const id = rid(6);
      S.unshift({ id, kind, text, p: kind === 'ajout' ? p : '', by: me.u, at: now, status: 'attente' }); await st.put('sugg', S.slice(0, 300));
      await log(me.u, 'suggestion', kind === 'ajout' ? 'nouvelle page « ' + p + ' »' : text); return json({ ok: true, id });
    }
    const e = need('voir'); if (e) return e;
    const S = (await st.get('sugg')) || [], all = me.perms.includes('approuver');
    return json({ list: S.filter(x => all || x.by === me.u).slice(0, 100), canReview: all });
  }
  const sm = path.match(/^\/api\/suggestions\/([\w-]+)$/);
  if (sm && req.method === 'POST') {
    const e = need('approuver'); if (e) return e;
    const S = (await st.get('sugg')) || [], x = S.find(y => y.id === sm[1]); if (!x) return json({ error: 'introuvable' }, 404);
    // nouvelle page proposée : son avancement se change autant de fois qu'il faut
    if (body.action === 'status') {
      if (x.kind !== 'ajout') return json({ error: 'seulement pour une nouvelle page' }, 400);
      const v = String(body.status || '');
      if (!['attente', 'prévue', 'en cours', 'terminée', 'refusée'].includes(v)) return json({ error: 'avancement inconnu' }, 400);
      x.status = v; x.by2 = me.u; x.at2 = now; if (body.note != null) x.note = String(body.note).slice(0, 300);
      await st.put('sugg', S); await log(me.u, 'nouvelle page : ' + v, `« ${x.p} » (proposée par ${x.by})`);
      return json({ ok: true });
    }
    if (x.status !== 'attente') return json({ error: 'déjà traitée' }, 409);
    if (body.action === 'approve') {
      if (x.kind === 'page') await toScreen(env, { t: 'cmd', c: 'goto', p: x.p }, me.u);
      else if (x.kind === 'annonce') { const r = await applySettings(self, { notice: x.text }, me.u); if (r.error) return json(r, 409); }
      x.status = 'approuvée';
    } else x.status = 'refusée';
    x.by2 = me.u; x.at2 = now; x.note = String(body.note || '').slice(0, 200);
    await st.put('sugg', S); await log(me.u, 'suggestion ' + x.status, `${x.by} : ${x.kind === 'page' ? 'page ' + x.p : x.kind === 'ajout' ? 'nouvelle page « ' + x.p + ' »' : x.text}`);
    return json({ ok: true });
  }

  // --- comptes (administration) ---
  if (path === '/api/users') {
    const e = need('comptes'); if (e) return e;
    if (req.method === 'GET') { const L = []; for (const [, v] of await st.list({ prefix: 'u:' })) L.push(pubUser(eff(v))); return json({ list: L.sort((a, b) => a.u.localeCompare(b.u)) }); }
    if (req.method === 'POST') {
      const u = cleanU(body.u); if (!validU(u)) return json({ error: 'Nom d’utilisateur : 3 à 32 caractères (lettres, chiffres, . _ -)' }, 400);
      if (await st.get('u:' + u)) return json({ error: 'Ce nom d’utilisateur existe déjà' }, 409);
      const p = String(body.p || ''); if (p.length < PW_MIN) return json({ error: `Mot de passe : au moins ${PW_MIN} caractères` }, 400);
      const { role, perms } = rolePerms(body);
      await st.put('u:' + u, { u, name: String(body.name || '').slice(0, 60), role, perms, pw: await hashPw(p), created: now, mustChange: !!body.mustChange });
      await log(me.u, 'compte créé', `${u} (${ROLES[role].n})`); return json({ ok: true });
    }
  }
  const um = path.match(/^\/api\/users\/([a-z0-9._-]{3,32})$/);
  if (um) {
    const e = need('comptes'); if (e) return e;
    const x = eff(await st.get('u:' + um[1])); if (!x) return json({ error: 'introuvable' }, 404);
    const admins = async () => { let n = 0; for (const [, v] of await st.list({ prefix: 'u:' })) if (eff(v).perms.includes('comptes') && !v.disabled) n++; return n; };
    if (req.method === 'DELETE') {
      if (x.u === me.u) return json({ error: 'Tu ne peux pas supprimer ton propre compte' }, 400);
      if (x.perms.includes('comptes') && await admins() <= 1) return json({ error: 'Il doit rester au moins un administrateur' }, 400);
      await st.delete('u:' + x.u); for (const [k, v] of await st.list({ prefix: 's:' })) if (v.u === x.u) await st.delete(k);
      await log(me.u, 'compte supprimé', x.u); return json({ ok: true });
    }
    if (req.method === 'POST') {
      const before = JSON.stringify([x.role, x.perms, x.disabled]);
      if (body.name != null) x.name = String(body.name).slice(0, 60);
      if (body.role || body.perms) { const r = rolePerms(body); x.role = r.role; x.perms = r.perms; }
      if (body.disabled != null) x.disabled = !!body.disabled;
      if (x.u === me.u && (!x.perms.includes('comptes') || x.disabled)) return json({ error: 'Tu ne peux pas retirer tes propres droits d’administration' }, 400);
      if (!x.perms.includes('comptes') || x.disabled) { const was = eff(await st.get('u:' + x.u)); if (was.perms.includes('comptes') && !was.disabled && await admins() <= 1) return json({ error: 'Il doit rester au moins un administrateur' }, 400); }
      if (body.p) { const p = String(body.p); if (p.length < PW_MIN) return json({ error: `Mot de passe : au moins ${PW_MIN} caractères` }, 400); x.pw = await hashPw(p); }
      if (body.mustChange != null && x.u !== me.u) x.mustChange = !!body.mustChange;
      await st.put('u:' + x.u, x);
      if (x.disabled || body.p || JSON.stringify([x.role, x.perms, x.disabled]) !== before) for (const [k, v] of await st.list({ prefix: 's:' })) if (v.u === x.u && x.u !== me.u) await st.delete(k);
      await log(me.u, 'compte modifié', `${x.u}${body.p ? ' (nouveau mot de passe)' : ''}${body.disabled != null ? (x.disabled ? ' (désactivé)' : ' (activé)') : ''}${body.role ? ' → ' + ROLES[x.role].n : ''}`);
      return json({ ok: true });
    }
  }
  if (path === '/api/relay') {
    const e = need('comptes'); if (e) return e;
    const reg = env.RELAY.get(env.RELAY.idFromName(REG)), q = new URLSearchParams();
    for (const k of ['code', 'before', 'limit', 'quiet']) if (url.searchParams.get(k)) q.set(k, url.searchParams.get(k));
    const [a, b] = await Promise.all([reg.fetch(new Request('https://registre.interne/screens')), reg.fetch(new Request('https://registre.interne/list?' + q))]);
    const sc = await a.json(), li = await b.json();
    return json({ screens: sc.list || [], list: li.list || [], more: !!li.more, days: li.days || REG_DAYS, mine: env.SCREEN_CODE });
  }
  // déconnecter tout le monde : toutes les sessions sont effacées, sauf celle de la personne qui le demande
  if (path === '/api/sessions/revoke' && req.method === 'POST') {
    const e = need('comptes'); if (e) return e;
    const gone = []; for (const [k] of await st.list({ prefix: 's:' })) if (k !== sk) gone.push(k);
    for (let i = 0; i < gone.length; i += 128) await st.delete(gone.slice(i, i + 128));
    await log(me.u, 'tout le monde déconnecté', gone.length + ' session' + (gone.length > 1 ? 's' : '') + ' fermée' + (gone.length > 1 ? 's' : ''));
    return json({ ok: true, n: gone.length });
  }
  // le guide : lisible par tous les comptes (il ne contient aucun secret)
  if (path === '/api/guide' || path === '/api/guide.md' || path === '/api/guide.html') {
    const e = need('voir'); if (e) return e;
    const G = GUIDES[url.searchParams.get('lang') === 'en' ? 'en' : 'fr'], GUIDE_FRAG = G.frag, GUIDE_MD = G.md, GUIDE_DOC = G.doc;
    if (path === '/api/guide') return json({ html: GUIDE_FRAG });
    const dl = path.endsWith('.md') || url.searchParams.get('dl') === '1', md = path.endsWith('.md');
    return new Response(md ? GUIDE_MD : GUIDE_DOC, { headers: {
      'Content-Type': md ? 'text/markdown; charset=utf-8' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'",
      ...(dl ? { 'Content-Disposition': `attachment; filename="affic-guide.${md ? 'md' : 'html'}"` } : {}) } });
  }
  if (path === '/api/log') { const e = need('comptes'); if (e) return e; return json({ list: ((await st.get('log')) || []).slice(0, 300) }); }
  return json({ error: 'introuvable' }, 404);
}
function rolePerms(b){
  const role = ROLES[b.role] ? b.role : 'observateur';
  let perms = role === 'perso' ? (Array.isArray(b.perms) ? b.perms : []) : ROLES[role].p;
  perms = [...new Set(['voir', ...perms.filter(p => PERMS[p])])];
  return { role, perms };
}
// gros objets (réglages complets, état) : coupés en morceaux de 100 000 caractères dans le stockage
async function putBig(st, key, obj){
  const t = JSON.stringify(obj), n = Math.max(1, Math.ceil(t.length / 100000)), m = { [key]: { big: n } };
  for (let i = 0; i < n; i++) m[key + '#' + i] = t.slice(i * 100000, (i + 1) * 100000);
  await st.put(m);
}
async function getBig(st, key){
  const h = await st.get(key); if (!h) return undefined;
  if (!h.big) return h;   // ancienne forme (un seul morceau)
  const ks = []; for (let i = 0; i < h.big; i++) ks.push(key + '#' + i);
  const m = await st.get(ks); let t = ''; for (const k of ks) { const p = m.get(k); if (p == null) return undefined; t += p; }
  return JSON.parse(t);
}
async function delBig(st, key){ const h = await st.get(key); const ks = [key]; if (h && h.big) for (let i = 0; i < h.big; i++) ks.push(key + '#' + i); await st.delete(ks); }
// réponses de l'écran (sujet « code-r ») : la dernière est gardée (état), et les 30 dernières pour la télécommande complète
function readReplies(self){
  if (!self._rr) self._rr = readRepliesNow(self).catch(() => {}).finally(() => { self._rr = null; });
  return self._rr;
}
async function readRepliesNow(self){
  const env = self.env, st = self.ctx.storage, after = (await st.get('rAfter')) || 0;
  const stub = env.RELAY.get(env.RELAY.idFromName(env.SCREEN_CODE + '-r'));
  // première lecture : les 40 dernières réponses; ensuite, tout ce qui suit la dernière lue (100 à la fois)
  let msgs = [], cur = after;
  for (let k = 0; k < 4; k++) {
    const r = await stub.fetch(new Request(`https://relais.interne/t/${env.SCREEN_CODE}-r?${after ? 'after=' + cur : 'last=40'}`));
    if (!r.ok) break;
    const j = await r.json();
    // le sujet a été vidé (24 h sans message) : sa numérotation est repartie à 1
    if (after && j.seq < after) { await st.put('rAfter', 0); return readRepliesNow(self); }
    msgs = msgs.concat(j.list);
    if (!after || j.list.length < 100) break; cur = j.list[j.list.length - 1].id;
  }
  if (!msgs.length) return;
  let last = after, S = (await getBig(st, 'screen')) || {}, qn = (await st.get('qn')) || 0, changed = false;
  const mem = {};
  for (const m of msgs) {
    if (m.id <= last) continue; last = m.id;
    const [id, i, n, chunk] = String(m.message).split('|');
    // morceaux : gardés un par un (un message coupé peut arriver sur deux lectures)
    if (+n > 1) {
      await st.put('rp:' + id + ':' + i, { t: m.time, c: chunk });
      const got = await st.list({ prefix: 'rp:' + id + ':' });
      if (got.size < +n) continue;
      const arr = []; for (const [k, v] of got) arr[+k.split(':')[2]] = v.c;
      await st.delete([...got.keys()]);
      mem[id] = arr.join('');
    } else mem[id] = chunk;
    try {
      const o = await unseal(env, mem[id]);
      if (o && o.t === 'state') {
        S = { ...S, at: m.time * 1000, page: o.page || S.page, pages: Array.isArray(o.pages) ? o.pages : S.pages, paused: !!o.paused, ver: o.ver || o.filev || S.ver };
        if (o.d) { S.d = o.d; S.dAt = m.time * 1000; }
        changed = true;
      }
      if (o && o.t !== 'code') { qn++; await putBig(st, 'q:' + qn, o); if (qn > 30) await delBig(st, 'q:' + (qn - 30)); }
    } catch(e) {}
    delete mem[id];
  }
  // morceaux orphelins (message jamais complété) : effacés après une heure
  const old = await st.list({ prefix: 'rp:', limit: 200 });
  const gone = [...old].filter(([, v]) => v.t < Date.now() / 1000 - 3600).map(([k]) => k); if (gone.length) await st.delete(gone);
  if (changed) await putBig(st, 'screen', S);
  await st.put({ rAfter: last, qn });
}
// réglages : on part des réglages complets que l'écran a envoyés, on change seulement les champs permis
async function applySettings(self, ch, who){
  const env = self.env, st = self.ctx.storage, now = Date.now();
  await readReplies(self);
  const S = (await getBig(st, 'screen')) || {};
  if (!S.d || now - (S.dAt || 0) > 15 * 60000) { await st.put('lastPing', now); await toScreen(env, { t: 'ping' }, who); return { error: 'L’écran n’a pas encore envoyé ses réglages. Réessaie dans une minute.' }; }
  const d = JSON.parse(JSON.stringify(S.d)), what = [];
  if (ch.notice != null) { d.notice = String(ch.notice).slice(0, 300); what.push('message : ' + (d.notice || '(vide)')); }
  if (ch.skin != null && /^[a-z]{2,20}$/.test(ch.skin)) { d.skin = ch.skin; what.push('thème ' + ch.skin); }
  if (ch.seconds != null) { d.seconds = Math.max(5, Math.min(600, Math.round(+ch.seconds) || 20)); what.push('durée ' + d.seconds + ' s'); }
  if (ch.mode != null && ['dark', 'auto', 'light', 'os'].includes(ch.mode)) { d.mode = ch.mode; what.push('mode ' + ch.mode); }
  if (Array.isArray(ch.hidden)) { const all = d.order || S.pages || []; d.hidden = ch.hidden.filter(n => all.includes(n)); what.push('pages masquées : ' + (d.hidden.join(', ') || 'aucune')); }
  if (ch.night && typeof ch.night === 'object') { const n = ch.night; d.night = { ...(d.night || {}), on: !!n.on, weekend: !!n.weekend, from: Math.min(23, Math.max(0, Math.round(+n.from || 0))), to: Math.min(23, Math.max(0, Math.round(+n.to || 0))) }; what.push('mode nuit ' + (d.night.on ? `${d.night.from} h à ${d.night.to} h` : 'désactivé')); }
  if (!what.length) return { error: 'Rien à changer' };
  await toScreen(env, { t: 'settings', d }, who);
  S.d = d; await putBig(st, 'screen', S); await st.put('lastPing', 0);
  const L = (await st.get('log')) || []; L.unshift({ t: now, u: who, a: 'réglages', d: what.join(' · ').slice(0, 200) }); await st.put('log', L.slice(0, 500));
  return { ok: true };
}

// ===================================================================================================
// Journal du relais : un objet réservé (« __sti_registre__ ») note chaque message déposé et chaque connexion en direct,
// et tient la liste des écrans vus. Le contenu reste chiffré : on note le sujet, le sens, la taille, et le compte
// quand le message vient de la télécommande en ligne. Tout est effacé après 30 jours.
// ===================================================================================================
const REG = '__sti_registre__';
const REG_DAYS = 30;
const p13 = n => String(n).padStart(13, '0');
async function regLog(env, e){
  try { await env.RELAY.get(env.RELAY.idFromName(REG)).fetch(new Request('https://registre.interne/log', { method: 'POST', body: JSON.stringify(e) })); } catch(x) {}
}
async function regClean(self){
  const st = self.ctx.storage, lim = Date.now() - REG_DAYS * 86400000;
  for (let k = 0; k < 20; k++) {
    const old = [...(await st.list({ prefix: 'l:', end: 'l:' + p13(lim), limit: 128 })).keys()];
    if (!old.length) break; await st.delete(old);
  }
  const gone = []; for (const [k, v] of await st.list({ prefix: 's:' })) if (v.last < lim) gone.push(k);
  if (gone.length) await st.delete(gone);
  await st.setAlarm(Date.now() + 86400000);
}
async function registry(self, req){
  const st = self.ctx.storage, url = new URL(req.url), now = Date.now();
  if (url.pathname === '/log' && req.method === 'POST') {
    const e = await req.json().catch(() => null); if (!e || !e.topic) return json({ ok: false }, 400);
    const reply = /-r$/.test(e.topic), code = e.topic.replace(/-r$/, '');
    const item = { t: now, c: code, d: reply ? 'de' : 'vers', k: String(e.k || '').slice(0, 80), b: +e.b || 0, n: +e.n || 1 };
    if (e.w) item.w = String(e.w).slice(0, 40);
    if (e.live) item.live = 1;
    const sk = 's:' + code, s = (await st.get(sk)) || { c: code, first: now, last: now, to: 0, from: 0 };
    s.last = now;
    if (e.live) { if (reply) s.wsR = now; else s.ws = now; }
    else if (reply) { s.from++; s.lastFrom = now; } else { s.to++; s.lastTo = now; }
    await st.put({ reg: 1, [sk]: s, ['l:' + p13(now) + ':' + rid(4)]: item });
    if (!(await st.getAlarm())) await st.setAlarm(now + 86400000);
    return json({ ok: true });
  }
  if (url.pathname === '/screens') {
    const L = []; for (const [, v] of await st.list({ prefix: 's:' })) L.push(v);
    return json({ list: L.sort((a, b) => b.last - a.last) });
  }
  if (url.pathname === '/list') {
    const quiet = url.searchParams.get('quiet') === '1', code = url.searchParams.get('code') || '', before = +url.searchParams.get('before') || now + 1, want = Math.min(200, +url.searchParams.get('limit') || 100);
    const out2 = []; let end = 'l:' + p13(before), more = false;
    for (let k = 0; k < 10 && out2.length < want; k++) {
      const page = [...(await st.list({ prefix: 'l:', end, reverse: true, limit: 500 }))];
      for (const [, v] of page) if ((!code || v.c === code) && !(quiet && (v.k.startsWith('demande d’état') || v.live))) { if (out2.length < want) out2.push(v); else { more = true; break; } }
      if (page.length < 500) break; end = page[page.length - 1][0];
    }
    return json({ list: out2, more: more || out2.length === want, days: REG_DAYS });
  }
  return json({ error: 'introuvable' }, 404);
}
