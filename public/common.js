const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(p, o = {}) {
  const h = { ...(o.headers || {}) }; let body = o.body;
  if (o.json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(o.json); }
  const r = await fetch('/api' + p, { method: o.method || (body !== undefined ? 'POST' : 'GET'), headers: h, body, credentials: 'same-origin' });
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
let ME = null;
const ready = (async () => { try { ME = (await api('/me')).user; } catch {} })();
// mockup categories: key -> label. Add a key here and set "cat"/"type" in mockups.json to add a new kind.
const CATS = { poster: 'Poster', laptop: 'Laptop', phone: 'Phone', card: 'Business Card' };
const catLabel = c => CATS[c] || c;
const catChips = (cur = '') => `<button class="chip ${cur ? '' : 'on'}" data-c="">All</button>` + Object.entries(CATS).map(([k, v]) => `<button class="chip ${cur === k ? 'on' : ''}" data-c="${k}">${v}</button>`).join('');
let CAT = null;
const catalog = async () => CAT || (CAT = await (await fetch('/mockups/mockups.json')).json());

function header(active) {
  const el = $('#nav'); if (!el) return;
  const a = k => active === k ? 'class="on"' : '';
  el.innerHTML = `<div class="nav"><a class="logo" href="/" aria-label="Mockup Studio">Mockup <span class="brand-underline">Studio</span></a>
  <nav><a href="/library.html" ${a('lib')}>Mockups</a><a href="/#how">How it works</a><a href="/#pricing">Pricing</a></nav>
  <div class="r">${ME ? `<a class="btn sm" href="/dashboard.html">Dashboard</a><button class="btn sm" id="so">Sign out</button>` : `<button class="btn sm" id="si">Sign in</button><button class="btn sm p" id="gs">Get started</button>`}</div></div>`;
  if (ME) $('#so').onclick = async () => { await api('/auth/logout', { method: 'POST', json: {} }); location.href = '/'; };
  else { $('#si').onclick = () => authModal('login'); $('#gs').onclick = () => authModal('signup'); }
}
function authModal(mode = 'login', onDone) {
  let m = $('#authm'); if (m) m.remove();
  m = document.createElement('div'); m.id = 'authm'; m.className = 'modal on';
  const draw = () => {
    const su = mode === 'signup';
    m.innerHTML = `<div class="mb"><h3>${su ? 'Create your account' : 'Welcome back'}</h3>${su ? '<input id="an" placeholder="Name">' : ''}<input id="ae" type="email" placeholder="Email"><input id="ap" type="password" placeholder="Password (min 8 characters)"><div class="err" id="aerr"></div>
    <button class="btn p" style="width:100%" id="ago">${su ? 'Create account' : 'Sign in'}</button><p style="text-align:center;color:var(--tx2)">${su ? 'Have an account?' : 'New here?'} <a href="#" id="asw">${su ? 'Sign in' : 'Create account'}</a></p></div>`;
    $('#asw').onclick = e => { e.preventDefault(); mode = su ? 'login' : 'signup'; draw(); };
    const go = async () => {
      try {
        await api('/auth/' + mode, { json: { name: $('#an') && $('#an').value, email: $('#ae').value, password: $('#ap').value } });
        onDone ? onDone() : location.reload();
      } catch (e) { $('#aerr').textContent = e.message; }
    };
    $('#ago').onclick = go; $('#ap').onkeydown = e => e.key === 'Enter' && go();
  };
  draw(); m.onclick = e => e.target === m && m.remove(); document.body.appendChild(m);
}
// favorites: server when signed in, localStorage otherwise
const favGet = async () => ME ? new Set((await api('/favorites')).favorites) : new Set(JSON.parse(localStorage.getItem('ms-favs') || '[]'));
async function favToggle(id) {
  if (ME) return new Set((await api('/favorites/' + id, { method: 'POST', json: {} })).favorites);
  const s = await favGet(); s.has(id) ? s.delete(id) : s.add(id); localStorage.setItem('ms-favs', JSON.stringify([...s])); return s;
}
const card = (m, favs) => `<div class="card"><a class="im" href="/mockup.html?id=${m.id}"><img src="/mockups/${m.img}" alt="${esc(m.name)}" loading="lazy"><button class="fav ${favs && favs.has(m.id) ? 'on' : ''}" data-fav="${m.id}" type="button" title="Save to favorites" aria-label="Save to favorites" style="position:absolute;top:12px;right:12px">♥</button></a>
<div class="b"><div class="top"><h4>${esc(m.name)}</h4><span class="pill ${m.free ? '' : 'pro'}">${m.free ? 'Free' : 'Premium'}</span></div><div class="tag">${catLabel(m.cat)} · ${m.orient}</div>
<div class="act"><button class="btn sm" data-prev="${m.id}" type="button">Preview</button><a class="btn p sm" href="/editor.html?mockup=${m.id}">Use this mockup</a></div></div></div>`;
function wireCards(root, list, favRef) {
  root.onclick = async e => {
    const f = e.target.closest('[data-fav]'), p = e.target.closest('[data-prev]');
    if (f) { e.preventDefault(); e.stopPropagation(); favRef.s = await favToggle(f.dataset.fav); $$('[data-fav]', root).forEach(b => b.classList.toggle('on', favRef.s.has(b.dataset.fav))); }
    if (p) {
      e.preventDefault(); const m = list.find(x => x.id === p.dataset.prev);
      const md = document.createElement('div'); md.className = 'modal on'; md.onclick = ev => ev.target === md && md.remove();
      md.innerHTML = `<div class="mb wide"><img src="/mockups/${m.img}" style="width:100%;border-radius:12px"><div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px"><div><b>${esc(m.name)}</b><div class="tag">${esc(m.desc)}</div></div><a class="btn p" href="/editor.html?mockup=${m.id}">Start editing</a></div></div>`;
      document.body.appendChild(md);
    }
  };
}
