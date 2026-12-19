const express = require('express'), fs = require('fs'), path = require('path'), crypto = require('crypto'), sharp = require('sharp');
const app = express(), PORT = process.env.PORT || 3000, DATA = path.join(__dirname, 'data');
for (const d of ['uploads', 'exports']) fs.mkdirSync(path.join(DATA, d), { recursive: true });

// ---- tiny JSON database (swap for Postgres/Supabase later) ----
const DBF = path.join(DATA, 'db.json');
let db = { users: [], projects: [], uploads: [], exports: [], favorites: {} };
try { db = Object.assign(db, JSON.parse(fs.readFileSync(DBF, 'utf8'))); } catch {}
const save = () => { fs.writeFileSync(DBF + '.tmp', JSON.stringify(db)); fs.renameSync(DBF + '.tmp', DBF); };
const SF = path.join(DATA, 'secret'); let SECRET;
try { SECRET = fs.readFileSync(SF, 'utf8'); } catch { SECRET = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(SF, SECRET); }
const rid = () => crypto.randomBytes(8).toString('hex');
const hmac = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
const checkPw = (pw, stored) => { const [s, h] = stored.split(':'); const t = hashPw(pw, s).split(':')[1]; return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(t, 'hex')); };
const DAY = 864e5;
function who(req) {
  const c = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith('ms='));
  if (!c) return null;
  const [u, exp, sig] = c.slice(3).split('.');
  if (!sig || sig.length !== 64 || sig !== hmac(u + '.' + exp) || +exp < Date.now()) return null;
  return db.users.find(x => x.id === u) || null;
}
const setCookie = (res, uid) => res.setHeader('Set-Cookie', `ms=${uid}.${Date.now() + 30 * DAY}.${hmac(uid + '.' + (Date.now() + 30 * DAY))}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 86400}`);
const pub = u => u && { id: u.id, name: u.name, email: u.email };
const auth = (req, res, next) => { req.user = who(req); req.user ? next() : res.status(401).json({ error: 'Please sign in first' }); };
const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => { console.error(e); res.status(400).json({ error: e.message || 'Request failed' }); });

app.use(express.json({ limit: '2mb' }));

// ---- auth ----
app.get('/api/me', (req, res) => res.json({ user: pub(who(req)) }));
app.post('/api/auth/signup', wrap((req, res) => {
  const { name, email, password } = req.body || {};
  if (!/^\S+@\S+\.\S+$/.test(email || '')) throw new Error('Enter a valid email');
  if ((password || '').length < 8) throw new Error('Password must be at least 8 characters');
  if (db.users.some(u => u.email === email.toLowerCase())) throw new Error('An account with this email already exists');
  const u = { id: rid(), name: (name || email.split('@')[0]).slice(0, 60), email: email.toLowerCase(), pw: hashPw(password), created: Date.now() };
  db.users.push(u); save(); setCookie(res, u.id); res.json({ user: pub(u) });
}));
app.post('/api/auth/login', wrap((req, res) => {
  const { email, password } = req.body || {};
  const u = db.users.find(x => x.email === (email || '').toLowerCase());
  if (!u || !checkPw(password || '', u.pw)) throw new Error('Incorrect email or password');
  setCookie(res, u.id); res.json({ user: pub(u) });
}));
app.post('/api/auth/logout', (req, res) => { res.setHeader('Set-Cookie', 'ms=; Path=/; Max-Age=0'); res.json({ ok: true }); });
app.put('/api/me', auth, (req, res) => { if (req.body.name) req.user.name = String(req.body.name).slice(0, 60); save(); res.json({ user: pub(req.user) }); });

// ---- projects ----
const mine = (list, req) => list.filter(x => x.uid === req.user.id);
const findP = req => { const p = db.projects.find(x => x.id === req.params.id && x.uid === req.user.id); if (!p) throw new Error('Project not found'); return p; };
app.get('/api/projects', auth, (req, res) => res.json({ projects: mine(db.projects, req).sort((a, b) => b.updated - a.updated) }));
app.post('/api/projects', auth, wrap((req, res) => {
  const p = { id: rid(), uid: req.user.id, name: String(req.body.name || 'Untitled project').slice(0, 80), mockupId: req.body.mockupId, state: req.body.state || {}, created: Date.now(), updated: Date.now() };
  db.projects.push(p); save(); res.json({ project: p });
}));
app.get('/api/projects/:id', auth, wrap((req, res) => res.json({ project: findP(req) })));
app.put('/api/projects/:id', auth, wrap((req, res) => {
  const p = findP(req), b = req.body;
  if (b.name !== undefined) p.name = String(b.name).slice(0, 80) || 'Untitled project';
  if (b.mockupId) p.mockupId = b.mockupId;
  if (b.state) p.state = b.state;
  p.updated = Date.now(); save(); res.json({ project: p });
}));
app.post('/api/projects/:id/duplicate', auth, wrap((req, res) => {
  const o = findP(req), p = { ...JSON.parse(JSON.stringify(o)), id: rid(), name: o.name + ' copy', created: Date.now(), updated: Date.now() };
  db.projects.push(p); save(); res.json({ project: p });
}));
app.delete('/api/projects/:id', auth, wrap((req, res) => { const p = findP(req); db.projects = db.projects.filter(x => x !== p); save(); res.json({ ok: true }); }));

// ---- uploads (artwork) ----
const raw = limit => express.raw({ type: () => true, limit });
app.get('/api/uploads', auth, (req, res) => res.json({ uploads: mine(db.uploads, req).sort((a, b) => b.created - a.created) }));
app.post('/api/uploads', auth, raw('40mb'), wrap(async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Error('No file received');
  const img = sharp(req.body, { density: 200 }), meta = await img.metadata();
  if (!['png', 'jpeg', 'webp', 'svg', 'gif'].includes(meta.format)) throw new Error('Unsupported file type. Use PNG, JPG, WebP or SVG.');
  const png = meta.hasAlpha || meta.format === 'svg', ext = png ? 'png' : 'jpg', id = rid();
  let p = img.rotate().resize({ width: 4000, height: 4000, fit: 'inside', withoutEnlargement: meta.format !== 'svg' });
  p = png ? p.png() : p.jpeg({ quality: 92 });
  const out = await p.toBuffer({ resolveWithObject: true });
  fs.mkdirSync(path.join(DATA, 'uploads', req.user.id), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'uploads', req.user.id, id + '.' + ext), out.data);
  const u = { id, uid: req.user.id, name: String(req.query.name || 'artwork').slice(0, 80), url: `/files/uploads/${req.user.id}/${id}.${ext}`, w: out.info.width, h: out.info.height, created: Date.now() };
  db.uploads.push(u); save(); res.json({ upload: u });
}));
app.delete('/api/uploads/:id', auth, wrap((req, res) => {
  const u = db.uploads.find(x => x.id === req.params.id && x.uid === req.user.id); if (!u) throw new Error('Not found');
  try { fs.unlinkSync(path.join(DATA, u.url.replace('/files/', ''))); } catch {}
  db.uploads = db.uploads.filter(x => x !== u); save(); res.json({ ok: true });
}));

// ---- exports (server-side conversion with sharp) ----
app.get('/api/exports', auth, (req, res) => res.json({ exports: mine(db.exports, req).sort((a, b) => b.created - a.created) }));
app.post('/api/exports', auth, raw('150mb'), wrap(async (req, res) => {
  const fmt = ['png', 'jpeg', 'webp'].includes(req.query.format) ? req.query.format : 'png', q = Math.min(100, Math.max(40, +req.query.quality || 92));
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Error('No image received');
  const out = await sharp(req.body, { limitInputPixels: 2e8 }).toFormat(fmt, fmt === 'png' ? { compressionLevel: 8 } : { quality: q }).toBuffer({ resolveWithObject: true });
  const id = rid(), ext = fmt === 'jpeg' ? 'jpg' : fmt, name = (String(req.query.name || 'mockup').replace(/[^\w\- ]+/g, '').trim() || 'mockup').slice(0, 60);
  fs.mkdirSync(path.join(DATA, 'exports', req.user.id), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'exports', req.user.id, id + '.' + ext), out.data);
  const e = { id, uid: req.user.id, name: name + '.' + ext, projectId: req.query.project || null, url: `/files/exports/${req.user.id}/${id}.${ext}`, w: out.info.width, h: out.info.height, size: out.info.size, format: fmt, created: Date.now() };
  db.exports.push(e); save(); res.json({ export: e });
}));
app.delete('/api/exports/:id', auth, wrap((req, res) => {
  const e = db.exports.find(x => x.id === req.params.id && x.uid === req.user.id); if (!e) throw new Error('Not found');
  try { fs.unlinkSync(path.join(DATA, e.url.replace('/files/', ''))); } catch {}
  db.exports = db.exports.filter(x => x !== e); save(); res.json({ ok: true });
}));

// ---- favorites ----
app.get('/api/favorites', auth, (req, res) => res.json({ favorites: db.favorites[req.user.id] || [] }));
app.post('/api/favorites/:id', auth, (req, res) => {
  const l = db.favorites[req.user.id] = db.favorites[req.user.id] || [], i = l.indexOf(req.params.id);
  i < 0 ? l.push(req.params.id) : l.splice(i, 1); save(); res.json({ favorites: l });
});

// ---- private files ----
app.get('/files/:kind/:uid/:file', (req, res) => {
  const u = who(req), { kind, uid, file } = req.params;
  if (!u || u.id !== uid || !['uploads', 'exports'].includes(kind) || !/^[a-f0-9]+\.(png|jpg|webp)$/.test(file)) return res.status(404).end();
  const fp = path.join(DATA, kind, uid, file);
  if (!fs.existsSync(fp)) return res.status(404).end();
  if (req.query.dl) { const e = db.exports.find(x => x.url === req.path); return res.download(fp, e ? e.name : file); }
  res.sendFile(fp);
});

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.listen(PORT, () => console.log(`Mockup Studio running at http://localhost:${PORT}`));
