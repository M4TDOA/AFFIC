// Language switch and the live screen, shared by the home page and the setup page.
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
const asked = new URLSearchParams(location.search).get('lang');
export let lang = ['en', 'fr'].includes(asked) ? asked : store.get('affic-lang') || (/^fr\b/i.test(navigator.language) ? 'fr' : 'en');
export const t = (en, fr) => lang === 'fr' ? fr : en;
const listeners = [];
export const onLang = f => listeners.push(f);

// English is in the page. French sits beside it in data-fr (and data-fr-placeholder, data-fr-alt...).
function speak() {
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll('[data-fr]')) { e.en ??= e.innerHTML; e.innerHTML = lang === 'fr' ? e.dataset.fr : e.en; }
  for (const at of ['placeholder', 'alt', 'aria-label']) for (const e of document.querySelectorAll(`[data-fr-${at}]`)) {
    const k = 'en_' + at; e[k] ??= e.getAttribute(at); e.setAttribute(at, lang === 'fr' ? e.getAttribute('data-fr-' + at) : e[k]);
  }
  const b = document.querySelector('.lang'); b.textContent = lang === 'fr' ? 'EN' : 'FR'; b.setAttribute('aria-label', lang === 'fr' ? 'Switch to English' : 'Passer au français');
  listeners.forEach(f => f());
}
document.querySelector('.lang').onclick = () => { lang = lang === 'fr' ? 'en' : 'fr'; store.set('affic-lang', lang); speak(); };
speak();

// ---------- the screen file ----------
const FILE = new URL('screen/index.html', import.meta.url);
let file;
export const screenFile = () => file ??= fetch(FILE).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).catch(e => { file = null; throw e; });
const SLOT = /window\.AFFIC_SETUP = (\{.*\});<\/script>/;
export const readSetup = html => { const m = html.match(SLOT); return m ? JSON.parse(m[1]) : null; };
export function writeSetup(html, setup) {
  if (!SLOT.test(html)) throw new Error('no setup slot');
  const safe = JSON.stringify(setup).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return html.replace(SLOT, () => `window.AFFIC_SETUP = ${safe};</script>`);
}

// Runs the real screen in a sandboxed frame. Returns { set, go, load, page, pages }.
export function liveScreen(box, settings, changed = () => {}) {
  const hold = box.firstElementChild, me = { pages: [], page: '' };
  let frame, last = settings;
  new ResizeObserver(() => hold.style.setProperty('--k', hold.clientWidth / 1280)).observe(hold);
  const say = m => frame?.contentWindow?.postMessage(m, '*');
  me.load = async s => {
    last = s;
    const html = writeSetup(await screenFile(), { demo: true, settings: s });
    frame?.remove(); frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts'); frame.tabIndex = -1; frame.title = t('Live AFFIC screen', 'Écran AFFIC en direct'); frame.srcdoc = html; hold.append(frame);
  };
  me.set = s => { if (s.lang !== last.lang) return me.load(s); last = s; say({ set: s }); };
  me.go = page => say({ go: page });
  addEventListener('message', e => { if (frame && e.source === frame.contentWindow && e.data?.affic === 'ready') { me.pages = e.data.pages; me.page = e.data.page; changed(me); } });
  return me;
}

// ---------- the relay address, remembered for "Open my remote" ----------
export const relayUrl = v => { try { const u = new URL(/^https?:\/\//i.test(v.trim()) ? v.trim() : 'https://' + v.trim()); return u.hostname.includes('.') && u.protocol === 'https:' ? u.origin : ''; } catch { return ''; } };
export const savedRelay = () => store.get('affic-relay') || '';
export const saveRelay = u => store.set('affic-relay', u);
