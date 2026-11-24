require('dotenv').config();
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { User, Item, Claim, CATEGORIES } = require('./models');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret';
const app = express();
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], styleSrc: ["'self'", 'https://fonts.googleapis.com'],
  fontSrc: ['https://fonts.gstatic.com'], imgSrc: ["'self'", 'data:'], scriptSrc: ["'self'"], 'upgrade-insecure-requests': null } } }));
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));

// ---------- helpers & middleware ----------
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const fail = (res, code, message) => res.status(code).json({ error: message });
const isId = (id) => mongoose.isValidObjectId(id);
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sign = (u) => jwt.sign({ id: u._id, role: u.role }, JWT_SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role });

const auth = wrap(async (req, res, next) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return fail(res, 401, 'Please log in to continue.');
  try { req.user = jwt.verify(token, JWT_SECRET); } catch { return fail(res, 401, 'Your session has expired. Log in again.'); }
  next();
});
const adminOnly = (req, res, next) => req.user.role === 'admin' ? next() : fail(res, 403, 'Admin access only.');

const upload = multer({
  storage: multer.diskStorage({
    destination: path.join(__dirname, 'public/uploads'),
    filename: (_, file, cb) => cb(null, Date.now() + '-' + Math.round(Math.random() * 1e6) + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_, file, cb) => cb(/^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype) ? null : new Error('Only image files are allowed.'), /^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype))
});

// ---------- auth ----------
app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !/^\S+@\S+\.\S+$/.test(email || '')) return fail(res, 400, 'Enter your name and a valid email.');
  if (!password || password.length < 8) return fail(res, 400, 'Password must be at least 8 characters.');
  if (await User.findOne({ email: email.toLowerCase() })) return fail(res, 409, 'That email is already registered.');
  const user = await User.create({ name, email, password: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: sign(user), user: publicUser(user) });
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  const user = await User.findOne({ email: String(req.body.email || '').toLowerCase() });
  if (!user || !(await bcrypt.compare(req.body.password || '', user.password))) return fail(res, 401, 'Email or password is incorrect.');
  res.json({ token: sign(user), user: publicUser(user) });
}));
app.get('/api/auth/me', auth, wrap(async (req, res) => {
  const user = await User.findById(req.user.id);
  user ? res.json({ user: publicUser(user) }) : fail(res, 401, 'Account not found.');
}));

// ---------- items ----------
app.get('/api/meta', (_, res) => res.json({ categories: CATEGORIES }));

app.get('/api/items', wrap(async (req, res) => {
  const { q, category, location, type, status, sort = 'newest', limit = 60 } = req.query;
  const filter = {};
  if (q) filter.$or = [{ title: new RegExp(esc(q), 'i') }, { description: new RegExp(esc(q), 'i') }];
  if (CATEGORIES.includes(category)) filter.category = category;
  if (location) filter.location = new RegExp(esc(location), 'i');
  if (['lost', 'found'].includes(type)) filter.type = type;
  if (['open', 'claimed', 'returned'].includes(status)) filter.status = status;
  const order = { newest: { date: -1 }, oldest: { date: 1 } }[sort] || { date: -1 };
  const items = await Item.find(filter).sort(order).limit(Math.min(+limit || 60, 100)).populate('owner', 'name');
  res.json({ items });
}));

// Custom feature: duplicate-item alert. Suggests opposite-type reports that look like the same object.
app.get('/api/items/duplicates', wrap(async (req, res) => {
  const { title = '', category, type } = req.query;
  const words = title.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  if (!words.length || !['lost', 'found'].includes(type)) return res.json({ matches: [] });
  const filter = { type: type === 'lost' ? 'found' : 'lost', status: 'open', $or: words.map((w) => ({ title: new RegExp(esc(w), 'i') })) };
  if (CATEGORIES.includes(category)) filter.category = category;
  res.json({ matches: await Item.find(filter).sort({ date: -1 }).limit(3).select('title location date type') });
}));

app.get('/api/items/mine', auth, wrap(async (req, res) => {
  res.json({ items: await Item.find({ owner: req.user.id }).sort({ createdAt: -1 }) });
}));

app.get('/api/items/:id', wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, 'Invalid item id.');
  const item = await Item.findById(req.params.id).populate('owner', 'name');
  item ? res.json({ item }) : fail(res, 404, 'Item not found.');
}));

const itemFields = (b) => ({ title: b.title, category: b.category, description: b.description, location: b.location, date: b.date, type: b.type });
const validateItem = (b) => {
  for (const f of ['title', 'category', 'description', 'location', 'date', 'type']) if (!b[f] || !String(b[f]).trim()) return `${f} is required.`;
  if (!CATEGORIES.includes(b.category)) return 'Choose a valid category.';
  if (!['lost', 'found'].includes(b.type)) return 'Type must be lost or found.';
  const d = new Date(b.date);
  if (isNaN(d) || d > new Date()) return 'Date must be valid and not in the future.';
  return null;
};

app.post('/api/items', auth, (req, res, next) => upload.single('image')(req, res, (err) => err ? fail(res, 400, err.message) : next()), wrap(async (req, res) => {
  const err = validateItem(req.body);
  if (err) return fail(res, 400, err);
  const item = await Item.create({ ...itemFields(req.body), owner: req.user.id, image: req.file ? '/uploads/' + req.file.filename : '' });
  res.status(201).json({ item });
}));

app.put('/api/items/:id', auth, wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, 'Invalid item id.');
  const item = await Item.findById(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  if (String(item.owner) !== req.user.id && req.user.role !== 'admin') return fail(res, 403, 'You can only edit your own listings.');
  if (req.body.status) {
    if (!['open', 'claimed', 'returned'].includes(req.body.status)) return fail(res, 400, 'Invalid status.');
    item.status = req.body.status;
  }
  const editing = ['title', 'category', 'description', 'location', 'date', 'type'].some((f) => req.body[f]);
  if (editing) {
    const merged = { ...itemFields(item), ...itemFields(req.body) };
    for (const k of Object.keys(merged)) if (!req.body[k]) merged[k] = item[k];
    const err = validateItem(merged);
    if (err) return fail(res, 400, err);
    Object.assign(item, merged);
  }
  await item.save();
  res.json({ item });
}));

app.delete('/api/items/:id', auth, wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, 'Invalid item id.');
  const item = await Item.findById(req.params.id);
  if (!item) return fail(res, 404, 'Item not found.');
  if (String(item.owner) !== req.user.id && req.user.role !== 'admin') return fail(res, 403, 'You can only delete your own listings.');
  await Promise.all([item.deleteOne(), Claim.deleteMany({ item: item._id })]);
  res.json({ ok: true });
}));

// ---------- claims ----------
app.post('/api/claims', auth, wrap(async (req, res) => {
  const { itemId, message } = req.body;
  if (!isId(itemId)) return fail(res, 400, 'Invalid item id.');
  if (!message || message.trim().length < 10) return fail(res, 400, 'Describe how you can prove this item is yours (at least 10 characters).');
  const item = await Item.findById(itemId);
  if (!item) return fail(res, 404, 'Item not found.');
  if (item.status !== 'open') return fail(res, 409, 'This item is no longer open for claims.');
  if (String(item.owner) === req.user.id) return fail(res, 400, 'You cannot claim your own listing.');
  if (await Claim.findOne({ item: itemId, claimant: req.user.id, status: 'pending' })) return fail(res, 409, 'You already have a pending claim on this item.');
  res.status(201).json({ claim: await Claim.create({ item: itemId, claimant: req.user.id, message }) });
}));

app.get('/api/claims/mine', auth, wrap(async (req, res) => {
  res.json({ claims: await Claim.find({ claimant: req.user.id }).sort({ createdAt: -1 }).populate('item', 'title type status') });
}));

app.get('/api/claims/received', auth, wrap(async (req, res) => {
  const mine = await Item.find({ owner: req.user.id }).distinct('_id');
  res.json({ claims: await Claim.find({ item: { $in: mine } }).sort({ createdAt: -1 }).populate('item', 'title type').populate('claimant', 'name email') });
}));

app.patch('/api/claims/:id', auth, wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, 'Invalid claim id.');
  if (!['approved', 'rejected'].includes(req.body.status)) return fail(res, 400, 'Status must be approved or rejected.');
  const claim = await Claim.findById(req.params.id).populate('item');
  if (!claim) return fail(res, 404, 'Claim not found.');
  if (String(claim.item.owner) !== req.user.id && req.user.role !== 'admin') return fail(res, 403, 'Only the listing owner or an admin can review claims.');
  if (claim.status !== 'pending') return fail(res, 409, 'This claim has already been reviewed.');
  claim.status = req.body.status;
  await claim.save();
  if (claim.status === 'approved') {
    await Item.findByIdAndUpdate(claim.item._id, { status: 'claimed' });
    await Claim.updateMany({ item: claim.item._id, _id: { $ne: claim._id }, status: 'pending' }, { status: 'rejected' });
  }
  res.json({ claim });
}));

// ---------- admin ----------
app.get('/api/admin/stats', auth, adminOnly, wrap(async (_, res) => {
  const count = async (M, f = {}) => M.countDocuments(f);
  const [users, items, lost, found, open, claimed, returned, pending, approved, rejected] = await Promise.all([
    count(User), count(Item), count(Item, { type: 'lost' }), count(Item, { type: 'found' }),
    count(Item, { status: 'open' }), count(Item, { status: 'claimed' }), count(Item, { status: 'returned' }),
    count(Claim, { status: 'pending' }), count(Claim, { status: 'approved' }), count(Claim, { status: 'rejected' })]);
  res.json({ users, items, lost, found, status: { open, claimed, returned }, claims: { pending, approved, rejected } });
}));
app.get('/api/admin/claims', auth, adminOnly, wrap(async (_, res) => {
  res.json({ claims: await Claim.find().sort({ createdAt: -1 }).populate('item', 'title type').populate('claimant', 'name email') });
}));

// ---------- errors ----------
app.use('/api', (_, res) => fail(res, 404, 'Endpoint not found.'));
app.use((err, req, res, next) => { console.error(err); fail(res, 500, 'Something went wrong on our side. Try again.'); });

if (require.main === module) {
  mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/lostfound')
    .then(() => app.listen(process.env.PORT || 3000, () => console.log('Running on http://localhost:' + (process.env.PORT || 3000))))
    .catch((e) => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
}
module.exports = app;
