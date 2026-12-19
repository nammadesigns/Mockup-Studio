// ===== Mockup Studio editor =====
const REF = 2212, P = new URLSearchParams(location.search);
const DEF = () => ({ fit: 'fill', zoom: 1, ox: 0, oy: 0, rot: 0, bg: '#ffffff', op: 100, blend: 'normal', bri: 100, ref: 30, shd: 30, tex: 0, vis: { art: 1, shd: 1, ref: 1 }, lock: 0 });
let CATL = [], M = null, st = DEF(), art = null, artUrl = null, proj = null, hist = [], hi = -1, raf = 0, saveT = 0, sess = [], ltab = 'mockups', rtab = 'mockup', V = { x: 0, y: 0, k: 1 }, lcat = '', lq = '';
const bases = {};
function base(m) {
  if (!bases[m.id]) { const i = new Image(); i.onload = () => { if (M && M.id === m.id) sched(); }; i.src = '/mockups/' + m.img; bases[m.id] = i; }
  return bases[m.id];
}
const toast = t => { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 2600); };
const status = t => $('#sv').textContent = t;

// ---------- rendering engine ----------
function compose(AW) {
  const AH = Math.round(AW / M.asp), c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const a = c.getContext('2d'); a.fillStyle = st.bg; a.fillRect(0, 0, AW, AH);
  if (art) {
    const iw = art.naturalWidth || 1000, ih = art.naturalHeight || 1000, bs = (st.fit === 'fill' ? Math.max : Math.min)(AW / iw, AH / ih) * st.zoom;
    a.save(); a.translate(AW / 2 + st.ox * AW, AH / 2 + st.oy * AH); a.rotate(st.rot * Math.PI / 180); a.drawImage(art, -iw * bs / 2, -ih * bs / 2, iw * bs, ih * bs); a.restore();
  }
  return c;
}
// unit square -> quad homography (Heckbert)
function hom(p) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p, dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, D = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / D, h = (dx1 * dy3 - dx3 * dy1) / D;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}
function inv(p) {
  const [a, b, c, d, e, f, g, h] = hom(p);
  return [e - f * h, c * h - b, b * f - c * e, f * g - d, a - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
}
const isScr = m => m.type === 'laptop' || m.type === 'phone';
const surfaces = m => [m, ...(m.more || [])];
// one drawable surface: flat quad (exact inverse), edge-bulge mesh, or an explicit warp mesh (rows of left/right edge points)
function buildSurface(S, k, MG) {
  const q = S.q.map(p => [p[0] * k, p[1] * k]), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const o = { q, pxs: Math.min(dist(q[0], q[1]), dist(q[0], q[3])), verts: null, m: null, N1: 28, N2: 36 };
  if (S.mesh) {
    const R = S.mesh.map(r => [[r[0][0] * k, r[0][1] * k], [r[1][0] * k, r[1][1] * k]]), V = S.meshv, n = R.length;
    const ext = (a, b, va, vb, vt) => { const t = (vt - va) / (vb - va); return [[a[0][0] + (b[0][0] - a[0][0]) * t, a[0][1] + (b[0][1] - a[0][1]) * t], [a[1][0] + (b[1][0] - a[1][0]) * t, a[1][1] + (b[1][1] - a[1][1]) * t]]; };
    const rows = [ext(R[0], R[1], V[0], V[1], -MG), ...R, ext(R[n - 1], R[n - 2], V[n - 1], V[n - 2], 1 + MG)], vs = [-MG, ...V, 1 + MG];
    o.N2 = rows.length - 1; o.verts = [];
    rows.forEach((r, j) => { for (let i = 0; i <= o.N1; i++) { const u = -MG + (1 + 2 * MG) * i / o.N1; o.verts.push([r[0][0] + (r[1][0] - r[0][0]) * u, r[0][1] + (r[1][1] - r[0][1]) * u, u, vs[j]]); } });
  } else if (S.bulge) {
    const bl = S.bulge, F = hom(q), { N1, N2 } = o; o.verts = [];
    for (let j = 0; j <= N2; j++) for (let i = 0; i <= N1; i++) {
      const u = -MG + (1 + 2 * MG) * i / N1, v = -MG + (1 + 2 * MG) * j / N2, dn = F[6] * u + F[7] * v + 1, tv = 4 * v * (1 - v), tu = 4 * u * (1 - u);
      const tl = tv * (1 + (bl.kl || 0) * (v - .5)), tr = tv * (1 + (bl.kr || 0) * (v - .5)), f = c => k * (bl.l[c] * tl * (1 - u) + bl.r[c] * tr * u + bl.t[c] * tu * (1 - v) + bl.b[c] * tu * v);
      o.verts.push([(F[0] * u + F[1] * v + F[2]) / dn + f(0), (F[3] * u + F[4] * v + F[5]) / dn + f(1), u, v]);
    }
  } else o.m = inv(q);
  return o;
}
function render(cv, s) {
  const B = base(M);
  if (!B.complete || !B.naturalWidth) return false;
  const k = B.naturalWidth / REF * s, W = Math.round(B.naturalWidth * s), H = Math.round(B.naturalHeight * s);
  cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.drawImage(B, 0, 0, W, H);
  if (!art || !st.vis.art) return true;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), MG = .008, scr = isScr(M), surfs = surfaces(M).map(S => buildSurface(S, k, MG));
  const AW = Math.min(3200, Math.ceil(Math.max(...surfs.map(S => Math.max(dist(S.q[0], S.q[1]), dist(S.q[3], S.q[2])))) * 1.5)), ac = compose(AW), AH = ac.height;
  const sd = ac.getContext('2d').getImageData(0, 0, AW, AH).data;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  surfs.forEach(S => (S.verts || S.q).forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }));
  x0 = Math.max(0, Math.floor(x0) - 2); x1 = Math.min(W, Math.ceil(x1) + 2); y0 = Math.max(0, Math.floor(y0) - 2); y1 = Math.min(H, Math.ceil(y1) + 2);
  const id = x.getImageData(x0, y0, x1 - x0, y1 - y0), d = id.data, w = x1 - x0;
  // scene lighting: paper/card mockups take their shading from the photo itself (shadows, gradients, colour cast)
  const LW = M.light ? (Array.isArray(M.light) ? M.light : [M.light, M.light, M.light]) : null;
  const L = st.bri / 100, R = st.vis.ref ? st.ref / 100 * .3 : 0, SH = st.vis.shd ? st.shd / 100 : 0, T = st.tex / 100 * 28, OP = st.op / 100, MUL = st.blend === 'multiply';
  let pxs = 1;
  const put = (X, y, u, v, e) => {
    const al = Math.min(1, e * pxs + .5) * OP; if (al <= 0) return;
    const sx = Math.min(AW - 1.01, Math.max(0, u * AW)), sy = Math.min(AH - 1.01, Math.max(0, v * AH)), ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, o = (iy * AW + ix) * 4, o2 = o + AW * 4, i = ((y - y0) * w + (X - x0)) * 4;
    let l = 1, gl = 0, n = 0;
    if (scr) gl = R * Math.max(0, 1 - Math.abs(u - v * .5 - .55) * 3.5);
    else { if (!LW) l = 1 - SH * (.45 * v + .25 * (1 - u)); n = (((X * 73856093 ^ y * 19349663) >>> 0) % 1000 / 1000 - .5) * T; }
    for (let c = 0; c < 3; c++) {
      let p = (sd[o + c] * (1 - fx) + sd[o + 4 + c] * fx) * (1 - fy) + (sd[o2 + c] * (1 - fx) + sd[o2 + 4 + c] * fx) * fy;
      p = p * L * (LW && !scr ? 1 - SH + SH * Math.min(1.1, d[i + c] / LW[c]) : l) + n; p += (255 - p) * gl; if (MUL) p = d[i + c] * p / 255;
      d[i + c] = d[i + c] * (1 - al) + Math.max(0, Math.min(255, p)) * al;
    }
  };
  for (const S of surfs) {
    pxs = S.pxs;
    if (!S.verts) {
      const m = S.m, xs = S.q.map(p => p[0]), ys = S.q.map(p => p[1]);
      const sx0 = Math.max(x0, Math.floor(Math.min(...xs)) - 2), sx1 = Math.min(x1, Math.ceil(Math.max(...xs)) + 2), sy0 = Math.max(y0, Math.floor(Math.min(...ys)) - 2), sy1 = Math.min(y1, Math.ceil(Math.max(...ys)) + 2);
      for (let y = sy0; y < sy1; y++) for (let X = sx0; X < sx1; X++) {
        const dn = m[6] * X + m[7] * y + m[8], u = (m[0] * X + m[1] * y + m[2]) / dn, v = (m[3] * X + m[4] * y + m[5]) / dn, e = Math.min(u, 1 - u, v, 1 - v);
        if (e >= -.002) put(X, y, u, v, e);
      }
    } else {
      const { verts, N1, N2 } = S;
      const tri = (A, Bv, C) => {
        const den = (Bv[1] - C[1]) * (A[0] - C[0]) + (C[0] - Bv[0]) * (A[1] - C[1]); if (Math.abs(den) < 1e-9) return;
        const mnx = Math.max(x0, Math.floor(Math.min(A[0], Bv[0], C[0]))), mxx = Math.min(x1 - 1, Math.ceil(Math.max(A[0], Bv[0], C[0]))), mny = Math.max(y0, Math.floor(Math.min(A[1], Bv[1], C[1]))), mxy = Math.min(y1 - 1, Math.ceil(Math.max(A[1], Bv[1], C[1])));
        for (let y = mny; y <= mxy; y++) for (let X = mnx; X <= mxx; X++) {
          const cx = X + .5, cy = y + .5, l1 = ((Bv[1] - C[1]) * (cx - C[0]) + (C[0] - Bv[0]) * (cy - C[1])) / den, l2 = ((C[1] - A[1]) * (cx - C[0]) + (A[0] - C[0]) * (cy - C[1])) / den, l3 = 1 - l1 - l2;
          if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
          const u = l1 * A[2] + l2 * Bv[2] + l3 * C[2], v = l1 * A[3] + l2 * Bv[3] + l3 * C[3];
          put(X, y, u, v, Math.min(u, 1 - u, v, 1 - v) + MG);
        }
      };
      for (let j = 0; j < N2; j++) for (let i = 0; i < N1; i++) {
        const a = verts[j * (N1 + 1) + i], b = verts[j * (N1 + 1) + i + 1], c = verts[(j + 1) * (N1 + 1) + i], dd = verts[(j + 1) * (N1 + 1) + i + 1];
        tri(a, b, c); tri(b, dd, c);
      }
    }
  }
  x.putImageData(id, x0, y0);
  for (const poly of M.keep) { x.save(); x.beginPath(); poly.forEach((p, j) => x[j ? 'lineTo' : 'moveTo'](p[0] * k, p[1] * k)); x.closePath(); x.clip(); x.drawImage(B, 0, 0, W, H); x.restore(); }
  return true;
}
function draw() {
  render($('#c'), .6);
  const ab = $('#ac'), c = compose(760); ab.width = c.width; ab.height = c.height; ab.getContext('2d').drawImage(c, 0, 0);
  $('#ph').classList.toggle('hide', !!art);
  const th = $('#abth'); if (th && artUrl) th.src = artUrl;
}
const sched = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };

// ---------- history & saving ----------
const snap = () => JSON.stringify({ st, artUrl, mid: M.id });
function commit() { const s = snap(); if (s !== hist[hi]) { hist = hist.slice(0, hi + 1); hist.push(s); hi = hist.length - 1; if (hist.length > 80) { hist.shift(); hi--; } } btns(); saveSoon(); }
function applySnap(s) {
  const o = JSON.parse(s); st = Object.assign(DEF(), o.st);
  if (o.mid !== M.id) setMockup(CATL.find(m => m.id === o.mid), true);
  if (o.artUrl !== artUrl) o.artUrl ? loadArt(o.artUrl, true) : (art = null, artUrl = null, sched());
  sync(); sched(); btns(); saveSoon();
}
const btns = () => { $('#un').disabled = hi <= 0; $('#re').disabled = hi >= hist.length - 1; };
$('#un').onclick = () => { if (hi > 0) applySnap(hist[--hi]); }; $('#re').onclick = () => { if (hi < hist.length - 1) applySnap(hist[++hi]); };
addEventListener('keydown', e => { if (/input|select|textarea/i.test(e.target.tagName)) return; if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? $('#re').click() : $('#un').click(); } if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); $('#re').click(); } });
function saveSoon() {
  if (!ME) { status('Sign in to save'); return; }
  status('Saving…'); clearTimeout(saveT);
  saveT = setTimeout(async () => {
    try {
      const state = { st, artUrl: artUrl && artUrl.startsWith('data:') ? null : artUrl };
      if (!proj) { proj = (await api('/projects', { json: { name: $('#pn').value, mockupId: M.id, state } })).project; history.replaceState(null, '', '?project=' + proj.id); }
      else await api('/projects/' + proj.id, { method: 'PUT', json: { name: $('#pn').value, mockupId: M.id, state } });
      status('Saved ✓');
    } catch (e) { status('Save failed'); }
  }, 700);
}
$('#pn').onchange = () => saveSoon();

// ---------- artwork ----------
function loadArt(url, quiet) {
  const i = new Image(); i.onload = () => { art = i; artUrl = url; $('#ph').classList.add('hide'); sched(); if (ltab === 'layers' || ltab === 'uploads') lpanel(); rpanel(); if (!quiet) commit(); };
  i.onerror = () => toast('Could not load that image'); i.src = url;
}
async function takeFile(f) {
  if (!f) return;
  if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(f.type)) { toast(f.type === 'application/pdf' ? 'PDF upload is not supported yet — export your design as PNG or JPG' : 'Use PNG, JPG, WebP or SVG'); return; }
  if (ME) {
    try { toast('Uploading…'); const u = (await api('/uploads?name=' + encodeURIComponent(f.name), { method: 'POST', body: f })).upload; loadArt(u.url); toast('Design applied'); return; } catch (e) { toast(e.message); return; }
  }
  const r = new FileReader(); r.onload = () => { sess.unshift({ name: f.name, url: r.result }); loadArt(r.result); }; r.readAsDataURL(f);
}
const fi = $('#fi'); fi.onchange = () => { takeFile(fi.files[0]); fi.value = ''; };
const pick = () => fi.click(); $('#brep').onclick = pick; $('#ph').onclick = pick;
function dropzone(el) { el.ondragover = e => { e.preventDefault(); el.classList.add('h'); }; el.ondragleave = () => el.classList.remove('h'); el.ondrop = e => { e.preventDefault(); e.stopPropagation(); el.classList.remove('h'); takeFile(e.dataTransfer.files[0]); }; }
dropzone($('#ph')); $('#ws').ondragover = e => e.preventDefault(); $('#ws').ondrop = e => { e.preventDefault(); takeFile(e.dataTransfer.files[0]); };

// ---------- workspace pan / zoom ----------
const ws = $('#ws'), stage = $('#stage');
function applyV() { stage.style.transform = `translate(${V.x}px,${V.y}px) scale(${V.k})`; $('#zl').textContent = Math.round(V.k * 100) + '%'; }
function fit() { const w = ws.clientWidth, h = ws.clientHeight, sw = stage.offsetWidth, sh = stage.offsetHeight, k = Math.min(w / sw, h / sh) * .88; V = { k, x: (w - sw * k) / 2, y: (h - sh * k) / 2 }; applyV(); }
function zoomAt(f, mx = ws.clientWidth / 2, my = ws.clientHeight / 2) { const nk = Math.max(.08, Math.min(4, V.k * f)); V.x = mx - (mx - V.x) * nk / V.k; V.y = my - (my - V.y) * nk / V.k; V.k = nk; applyV(); }
ws.addEventListener('wheel', e => { e.preventDefault(); const r = ws.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
let pan = null; ws.addEventListener('pointerdown', e => { if (e.target.closest('#ac,button,#ph')) return; pan = { x: e.clientX - V.x, y: e.clientY - V.y }; ws.classList.add('pan'); ws.setPointerCapture(e.pointerId); });
ws.addEventListener('pointermove', e => { if (pan) { V.x = e.clientX - pan.x; V.y = e.clientY - pan.y; applyV(); } });
ws.addEventListener('pointerup', () => { pan = null; ws.classList.remove('pan'); });
$('#zi').onclick = () => zoomAt(1.25); $('#zo').onclick = () => zoomAt(.8); $('#zf').onclick = fit; addEventListener('resize', fit);
// drag artwork on the design artboard; wheel to scale
const ac = $('#ac'); let ad = null;
ac.addEventListener('pointerdown', e => { if (!art || st.lock) return; ad = { x: e.clientX, y: e.clientY, ox: st.ox, oy: st.oy }; ac.setPointerCapture(e.pointerId); e.stopPropagation(); });
ac.addEventListener('pointermove', e => { if (!ad) return; const r = ac.getBoundingClientRect(); st.ox = ad.ox + (e.clientX - ad.x) / r.width; st.oy = ad.oy + (e.clientY - ad.y) / r.height; sync(); sched(); });
ac.addEventListener('pointerup', () => { if (ad) { ad = null; commit(); } });
ac.addEventListener('wheel', e => { if (!art || st.lock) return; e.preventDefault(); e.stopPropagation(); st.zoom = Math.max(.05, Math.min(8, st.zoom * Math.exp(-e.deltaY * .001))); sync(); sched(); clearTimeout(ac.wt); ac.wt = setTimeout(commit, 400); }, { passive: false });
$('#pvb').onclick = () => { document.body.classList.toggle('pv'); $('#pvb').textContent = document.body.classList.contains('pv') ? 'Exit preview' : 'Preview'; setTimeout(fit, 30); };

// ---------- left panel ----------
function lpanel() {
  const el = $('#lp'); $$('.rail button').forEach(b => b.classList.toggle('on', b.dataset.t === ltab));
  if (ltab === 'mockups') {
    const list = CATL.filter(m => (!lcat || m.cat === lcat) && (!lq || (m.name + m.cat + m.orient).toLowerCase().includes(lq)));
    el.innerHTML = `<input type="search" id="lq" placeholder="Search mockups" value="${esc(lq)}"><div class="seg wrap">${catChips(lcat).replace(/chip/g, '')}</div>
    <div class="tg">${list.map(m => `<div class="t ${m.id === M.id ? 'on' : ''}" data-m="${m.id}"><img src="/mockups/${m.img}"><span>${esc(m.name)}</span></div>`).join('') || '<small>No matches</small>'}</div>`;
    $('#lq').oninput = e => { lq = e.target.value.toLowerCase(); const p = e.target.selectionStart; lpanel(); const n = $('#lq'); n.focus(); n.setSelectionRange(p, p); };
    $$('.seg button', el).forEach(b => b.onclick = () => { lcat = b.dataset.c; lpanel(); });
    $$('.t', el).forEach(t => t.onclick = () => { setMockup(CATL.find(m => m.id === t.dataset.m)); commit(); });
  } else if (ltab === 'uploads') {
    el.innerHTML = `<div class="drop" id="dz">Drag &amp; drop or click to upload<br><small>PNG · JPG · WebP · SVG</small></div><h6>Your artwork</h6><div class="tg" id="ug"><small>Loading…</small></div>`;
    $('#dz').onclick = pick; dropzone($('#dz'));
    (async () => {
      let items = sess.map(s => ({ ...s, local: 1 }));
      if (ME) { try { items = (await api('/uploads')).uploads; } catch {} }
      $('#ug').innerHTML = items.map((u, i) => `<div class="t ${u.url === artUrl ? 'on' : ''}" data-u="${i}"><img src="${u.url}"><span>${esc(u.name)}${u.local ? '' : ' <button data-x="' + i + '" style="float:right;border:0;background:none;cursor:pointer" title="Remove">✕</button>'}</span></div>`).join('') || '<small>No uploads yet.</small>';
      $$('#ug .t').forEach(t => t.onclick = async e => {
        const i = +(e.target.dataset.x ?? t.dataset.u);
        if (e.target.dataset.x !== undefined) { await api('/uploads/' + items[i].id, { method: 'DELETE' }); lpanel(); return; }
        loadArt(items[i].url);
      });
    })();
  } else {
    const rows = [['art', 'Uploaded artwork', 1], ['shd', M.light ? 'Scene shadows' : 'Shadow', !isScr(M)], ['ref', 'Highlights / reflections', isScr(M)]].filter(r => r[2]);
    el.innerHTML = `<h6>Layers</h6>` + rows.map(r => `<div class="lrow"><span class="g">${r[1]}</span><button data-v="${r[0]}" class="${st.vis[r[0]] ? '' : 'off'}" title="Show / hide">👁</button>${r[0] === 'art' ? `<button data-lock="1" class="${st.lock ? '' : 'off'}" title="Lock position">🔒</button>` : ''}</div>`).join('') +
      `<div class="lrow"><span class="g">Mockup base</span><button class="off" title="Base is fixed">🔒</button></div><small class="tag">Layers can be shown, hidden and locked. Stack order is fixed per mockup.</small>`;
    $$('[data-v]', el).forEach(b => b.onclick = () => { st.vis[b.dataset.v] = st.vis[b.dataset.v] ? 0 : 1; lpanel(); sched(); commit(); });
    $$('[data-lock]', el).forEach(b => b.onclick = () => { st.lock = st.lock ? 0 : 1; lpanel(); commit(); });
  }
}
$$('.rail button').forEach(b => b.onclick = () => { ltab = b.dataset.t; lpanel(); });

// ---------- right panel ----------
const nf = (l, k, m) => `<label class="nf"><span>${l}</span><input type="number" data-k="${k}" data-m="${m}" step="any"></label>`;
const sl = (l, k, a, b, s, m = 1) => `<div class="sl"><label>${l}</label><input type="number" data-k="${k}" data-m="${m}" step="${s * m}"><input type="range" data-k="${k}" data-m="${m}" min="${Math.round(a * m * 1e3) / 1e3}" max="${Math.round(b * m * 1e3) / 1e3}" step="${Math.round(s * m * 1e4) / 1e4}"></div>`;
function rpanel() {
  const el = $('#rp'), lap = isScr(M);
  const tabs = `<div class="tabs"><b data-r="mockup" class="${rtab === 'mockup' ? 'on' : ''}">Mockup</b><b data-r="info" class="${rtab === 'info' ? 'on' : ''}">Info</b></div>`;
  if (rtab === 'info') {
    el.innerHTML = tabs + `<dl class="info"><dt>Name</dt><dd>${esc(M.name)}</dd><dt>Category</dt><dd>${catLabel(M.cat)} Mockup</dd><dt>Orientation</dt><dd>${M.orient}</dd><dt>Plan</dt><dd>${M.free ? 'Free' : 'Premium'}</dd><dt>Artwork ratio</dt><dd>${M.asp} — designs are cropped (Fill) or letterboxed (Fit) to match</dd><dt>Description</dt><dd>${esc(M.desc)}</dd></dl>`;
  } else {
    el.innerHTML = tabs + `<div class="g2">${nf('X', 'ox', 100)}${nf('Y', 'oy', 100)}${nf('Scale', 'zoom', 100)}${nf('Rot °', 'rot', 1)}</div>
    <div class="seg"><button data-fit="fill" class="${st.fit === 'fill' ? 'on' : ''}">Fill</button><button data-fit="fit" class="${st.fit === 'fit' ? 'on' : ''}">Fit</button><button id="ctr">Center</button></div>
    <div class="rw"><select data-k="blend"><option value="normal">Normal</option><option value="multiply">Multiply</option></select>${nf('%', 'op', 1)}</div><hr>
    <h6>Mockup Artboards</h6><div class="ab"><img id="abth" ${artUrl ? `src="${artUrl}"` : 'style="background:#ddd"'}><span>Design</span><button id="rp2">Replace</button></div><div class="ab"><input type="color" data-k="bg"><span>Background</span></div><hr>
    <h6>Mockup Layers Settings</h6>${sl('Brightness', 'bri', 50, 130, 1)}${lap ? sl('Reflection', 'ref', 0, 100, 1) : sl('Shadow', 'shd', 0, 100, 1) + sl('Paper texture', 'tex', 0, 100, 1)}<hr>
    <h6>Export</h6><div class="rw" style="margin-bottom:8px"><select id="ef"><option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option></select><select id="es"><option value=".5">1200px</option><option value="1" selected>2400px</option><option value="1.5">3600px</option></select></div>
    <div class="sl"><label>Quality</label><input type="number" id="eqn" value="92" min="40" max="100"><input type="range" id="eq" min="40" max="100" value="92"></div>
    <input class="sel" id="en" value="mockup" placeholder="File name" style="width:100%;border:0">
    <button class="big" id="ex2">Export mockup</button><div class="dl" id="dl"></div>`;
    $('#rp2').onclick = pick; $('#ctr').onclick = () => { st.ox = st.oy = 0; st.zoom = 1; st.rot = 0; sync(); sched(); commit(); };
    $$('[data-fit]', el).forEach(b => b.onclick = () => { st.fit = b.dataset.fit; rpanel(); sched(); commit(); });
    $('#eq').oninput = e => $('#eqn').value = e.target.value; $('#eqn').oninput = e => $('#eq').value = e.target.value; $('#ex2').onclick = doExport;
    $('#en').value = ($('#pn').value || 'mockup').replace(/[^\w\- ]+/g, '').trim() || 'mockup';
  }
  $$('.tabs b', el).forEach(b => b.onclick = () => { rtab = b.dataset.r; rpanel(); });
  sync();
}
function sync() {
  $$('#rp [data-k]').forEach(i => {
    if (document.activeElement === i) return; const k = i.dataset.k, v = st[k];
    i.value = (typeof v === 'number') ? Math.round(v * (+i.dataset.m || 1) * 100) / 100 : v;
  });
}
$('#rp').addEventListener('input', e => {
  const i = e.target, k = i.dataset.k; if (!k || i.value === '') return;
  st[k] = (i.type === 'range' || i.type === 'number') ? (+i.value) / (+i.dataset.m || 1) : i.value; sync(); sched(); saveSoonDebounce();
});
$('#rp').addEventListener('change', e => { if (e.target.dataset.k) commit(); });
const saveSoonDebounce = () => { clearTimeout(saveSoonDebounce.t); saveSoonDebounce.t = setTimeout(commit, 600); };

// ---------- mockup switching ----------
// per-mockup look defaults (e.g. scene-lit paper wants full shadow strength); applied when the person picks a mockup
const mockDefs = m => Object.assign({ shd: DEF().shd, ref: DEF().ref, tex: DEF().tex }, m.defs || {});
function setMockup(m, quiet) {
  if (!m) return; M = m; if (!quiet) Object.assign(st, mockDefs(m)); $('#bn').textContent = m.name; $('#ac').parentElement.style.aspectRatio = m.asp;
  if (!quiet) { if (st.vis === undefined) st.vis = DEF().vis; }
  lpanel(); rpanel(); sched(); setTimeout(fit, 20);
}

// ---------- export ----------
const blobOf = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
async function doExport() {
  const b = $('#ex2'), dl = $('#dl'); b.disabled = true; dl.textContent = 'Rendering…';
  await new Promise(r => setTimeout(r, 30));
  try {
    if (!art) toast('No design uploaded yet — exporting the original scene');
    const c = document.createElement('canvas'); if (!render(c, +$('#es').value)) throw new Error('Scene still loading, try again');
    const fmt = $('#ef').value, q = +$('#eq').value, name = ($('#en').value || 'mockup').replace(/[^\w\- ]+/g, '').trim() || 'mockup', ext = fmt === 'jpeg' ? 'jpg' : fmt;
    if (ME) {
      dl.textContent = `Rendered ${c.width}×${c.height}px — encoding…`;
      const png = await blobOf(c, 'image/png');
      const r = await fetch(`/api/exports?format=${fmt}&quality=${q}&name=${encodeURIComponent(name)}&project=${proj ? proj.id : ''}`, { method: 'POST', body: png, credentials: 'same-origin' });
      const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Export failed');
      const e = d.export; dl.innerHTML = `${e.w}×${e.h}px · ${(e.size / 1048576).toFixed(1)} MB · <a href="${e.url}?dl=1">Download ${esc(e.name)}</a>`;
      const a = document.createElement('a'); a.href = e.url + '?dl=1'; a.click();
    } else {
      const bl = await blobOf(c, 'image/' + fmt, q / 100); if (!bl) throw new Error('This browser cannot encode ' + fmt);
      const u = URL.createObjectURL(bl), a = document.createElement('a'); a.href = u; a.download = name + '.' + ext; a.click();
      dl.innerHTML = `${c.width}×${c.height}px · ${(bl.size / 1048576).toFixed(1)} MB · <a href="${u}" download="${name}.${ext}">Download ${esc(name)}.${ext}</a><br>Sign in to keep an export history.`;
    }
  } catch (e) { dl.textContent = e.message; }
  b.disabled = false;
}
$('#exb').onclick = $('#bex').onclick = () => { rtab = 'mockup'; rpanel(); $('#ex2').scrollIntoView({ behavior: 'smooth' }); };

// ---------- boot ----------
(async () => {
  await ready; CATL = await catalog();
  $('#acct').innerHTML = ME ? `<a class="btn sm" href="/dashboard.html">${esc(ME.name.split(' ')[0])}</a>` : `<button class="btn sm" id="sin">Sign In</button>`;
  if (!ME) $('#sin').onclick = () => authModal('login');
  let startMock = CATL.find(m => m.id === P.get('mockup')) || CATL[0];
  if (P.get('project')) {
    if (!ME) { authModal('login'); toast('Sign in to open your project'); }
    else try {
      proj = (await api('/projects/' + P.get('project'))).project; $('#pn').value = proj.name;
      startMock = CATL.find(m => m.id === proj.mockupId) || startMock; st = Object.assign(DEF(), proj.state.st || {}); artUrl = proj.state.artUrl || null;
    } catch (e) { toast(e.message); }
  }
  if (!P.get('project') && P.get('mockup')) $('#pn').value = startMock.name;
  if (!P.get('project')) Object.assign(st, mockDefs(startMock));
  setMockup(startMock, true); hist = [snap()]; hi = 0; btns();
  if (artUrl) loadArt(artUrl, true); else draw();
  status(ME ? (proj ? 'Saved ✓' : 'Auto-saves on first change') : 'Sign in to save');
  fit();
})();
