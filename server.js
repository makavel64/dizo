require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

const uploadsDir = path.join(__dirname, 'uploads');
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const bookingsFile = path.join(dataDir, 'bookings.json');
if (!fs.existsSync(bookingsFile)) fs.writeFileSync(bookingsFile, '[]', 'utf8');

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const safe = file.originalname.replace(/\s+/g, '_');
    cb(null, Date.now() + '-' + safe);
  }
});
const upload = multer({ storage });

// Cloudinary config
const cloudinary = require('cloudinary').v2;
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || '',
  api_key: process.env.CLOUDINARY_API_KEY || '',
  api_secret: process.env.CLOUDINARY_API_SECRET || ''
});

const uploadsDataFile = path.join(dataDir, 'uploads.json');
if (!fs.existsSync(uploadsDataFile)) fs.writeFileSync(uploadsDataFile, '[]', 'utf8');
const refreshTokensFile = path.join(dataDir, 'refreshTokens.json');
if (!fs.existsSync(refreshTokensFile)) fs.writeFileSync(refreshTokensFile, '[]', 'utf8');

// Upload endpoint: store temporarily, upload to Cloudinary, remove local file, record metadata
app.post('/api/uploads', upload.array('files', 12), async (req, res) => {
  if (!req.files || !req.files.length) return res.status(400).json({ success: false, error: 'No files' });
  const uploaded = [];
  try {
    for (const f of req.files) {
      const localPath = f.path;
      const result = await cloudinary.uploader.upload(localPath, { folder: 'dizo_photos' });
      // remove local file
      try { fs.unlinkSync(localPath); } catch (e) { }
      // record
      const record = { public_id: result.public_id, url: result.secure_url, original: f.originalname, uploadedAt: new Date().toISOString() };
      const arr = JSON.parse(fs.readFileSync(uploadsDataFile, 'utf8')) || [];
      arr.push(record);
      fs.writeFileSync(uploadsDataFile, JSON.stringify(arr, null, 2), 'utf8');
      uploaded.push(record);
    }
    res.json({ success: true, files: uploaded });
  } catch (err) {
    console.error('Upload error', err);
    res.status(500).json({ success: false, error: 'Upload failed' });
  }
});

// Booking endpoint
app.post('/api/bookings', (req, res) => {
  const { name, email, date, message } = req.body;
  if (!name || !email || !date) return res.status(400).json({ success: false, error: 'Missing fields' });
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRe.test(email)) return res.status(400).json({ success: false, error: 'Invalid email' });
  // optional: ensure date is parseable
  const when = Date.parse(date);
  if (isNaN(when)) return res.status(400).json({ success: false, error: 'Invalid date' });

  const bookings = JSON.parse(fs.readFileSync(bookingsFile, 'utf8')) || [];
  const booking = { id: Date.now(), name, email, date, message: message || '', createdAt: new Date().toISOString() };
  bookings.push(booking);
  fs.writeFileSync(bookingsFile, JSON.stringify(bookings, null, 2), 'utf8');

  res.json({ success: true, booking });
});

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretjwtkey';

// login -> return JWT
app.post('/api/admin/login', (req, res) => {
  const { user, pass } = req.body || {};
  if (!user || !pass) return res.status(400).json({ success: false, error: 'Missing' });
  // Prefer stored admin.json with hashed password
  const adminFile = path.join(dataDir, 'admin.json');
  let storedUser, storedHash;
  if (fs.existsSync(adminFile)) {
    try { const a = JSON.parse(fs.readFileSync(adminFile, 'utf8')); storedUser = a.user; storedHash = a.hash; } catch(e){}
  }
  if (storedUser && storedHash) {
    if (user !== storedUser) return res.status(401).json({ success: false, error: 'Invalid' });
    const ok = bcrypt.compareSync(pass, storedHash);
    if (!ok) return res.status(401).json({ success: false, error: 'Invalid' });
  } else {
    // fallback to env vars (legacy)
    const ADMIN_USER = process.env.ADMIN_USER || 'admin';
    const ADMIN_PASS = process.env.ADMIN_PASS || 'password';
    if (user !== ADMIN_USER || pass !== ADMIN_PASS) return res.status(401).json({ success: false, error: 'Invalid' });
  }
  const token = jwt.sign({ user }, JWT_SECRET, { expiresIn: '8h' });
  // issue refresh token (random) and store
  const crypto = require('crypto');
  const refreshToken = crypto.randomBytes(40).toString('hex');
  const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const tokens = JSON.parse(fs.readFileSync(refreshTokensFile, 'utf8')) || [];
  tokens.push({ token: refreshToken, user, expiresAt });
  fs.writeFileSync(refreshTokensFile, JSON.stringify(tokens, null, 2), 'utf8');
  res.json({ success: true, token, refreshToken });
});

function verifyToken(req, res, next) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ success: false, error: 'Auth required' });
  const token = auth.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.admin = payload;
    next();
  } catch (e) {
    return res.status(401).json({ success: false, error: 'Invalid token' });
  }
}

// refresh token endpoint
app.post('/api/admin/refresh', (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken) return res.status(400).json({ success: false, error: 'Missing' });
  let tokens = JSON.parse(fs.readFileSync(refreshTokensFile, 'utf8')) || [];
  const found = tokens.find(t => t.token === refreshToken);
  if (!found) return res.status(401).json({ success: false, error: 'Invalid refresh' });
  if (found.expiresAt < Date.now()) {
    tokens = tokens.filter(t => t.token !== refreshToken);
    fs.writeFileSync(refreshTokensFile, JSON.stringify(tokens, null, 2), 'utf8');
    return res.status(401).json({ success: false, error: 'Expired' });
  }
  const newToken = jwt.sign({ user: found.user }, JWT_SECRET, { expiresIn: '8h' });
  res.json({ success: true, token: newToken });
});

// logout (revoke refresh token)
app.post('/api/admin/logout', verifyToken, (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken) return res.status(400).json({ success: false, error: 'Missing' });
  let tokens = JSON.parse(fs.readFileSync(refreshTokensFile, 'utf8')) || [];
  tokens = tokens.filter(t => t.token !== refreshToken);
  fs.writeFileSync(refreshTokensFile, JSON.stringify(tokens, null, 2), 'utf8');
  res.json({ success: true });
});

// List bookings (admin) with pagination & search
app.get('/api/admin/bookings', verifyToken, (req, res) => {
  const q = (req.query.q || '').toLowerCase();
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const per = Math.max(1, Math.min(50, parseInt(req.query.per || '10', 10)));
  let bookings = JSON.parse(fs.readFileSync(bookingsFile, 'utf8')) || [];
  if (q) bookings = bookings.filter(b => (b.name+" "+b.email+" "+(b.message||'')).toLowerCase().includes(q));
  const total = bookings.length;
  const start = (page-1)*per; const end = start+per;
  const pageItems = bookings.slice(start,end);
  res.json({ success: true, bookings: pageItems, total, page, per });
});

// Delete booking by id (admin)
app.delete('/api/admin/bookings/:id', verifyToken, (req, res) => {
  const id = Number(req.params.id);
  let bookings = JSON.parse(fs.readFileSync(bookingsFile, 'utf8')) || [];
  const before = bookings.length;
  bookings = bookings.filter(b => b.id !== id);
  if (bookings.length === before) return res.status(404).json({ success: false, error: 'Not found' });
  fs.writeFileSync(bookingsFile, JSON.stringify(bookings, null, 2), 'utf8');
  res.json({ success: true });
});

// batch delete bookings
app.post('/api/admin/bookings/batch-delete', verifyToken, (req, res) => {
  const ids = req.body && req.body.ids ? req.body.ids.map(Number) : [];
  if (!ids.length) return res.status(400).json({ success: false, error: 'No ids' });
  let bookings = JSON.parse(fs.readFileSync(bookingsFile, 'utf8')) || [];
  const before = bookings.length;
  bookings = bookings.filter(b => !ids.includes(b.id));
  fs.writeFileSync(bookingsFile, JSON.stringify(bookings, null, 2), 'utf8');
  res.json({ success: true, removed: before - bookings.length });
});

// List uploaded files (admin) from uploads.json
app.get('/api/admin/uploads', verifyToken, (req, res) => {
  const arr = JSON.parse(fs.readFileSync(uploadsDataFile, 'utf8')) || [];
  res.json({ success: true, files: arr });
});

// Delete uploaded file (admin) via Cloudinary public_id
app.delete('/api/admin/uploads/:publicId', verifyToken, (req, res) => {
  const publicId = req.params.publicId;
  try {
    cloudinary.uploader.destroy(publicId, {}, (err, result) => {
      if (err) return res.status(500).json({ success: false, error: 'Delete failed' });
      // remove from uploads.json
      let arr = JSON.parse(fs.readFileSync(uploadsDataFile, 'utf8')) || [];
      arr = arr.filter(a => a.public_id !== publicId);
      fs.writeFileSync(uploadsDataFile, JSON.stringify(arr, null, 2), 'utf8');
      res.json({ success: true, result });
    });
  } catch (e) {
    res.status(500).json({ success: false, error: 'Delete error' });
  }
});

// batch delete uploads
app.post('/api/admin/uploads/batch-delete', verifyToken, async (req, res) => {
  const ids = req.body && req.body.ids ? req.body.ids : [];
  if (!ids.length) return res.status(400).json({ success: false, error: 'No ids' });
  try {
    for (const id of ids) {
      await new Promise((resolve, reject) => {
        cloudinary.uploader.destroy(id, {}, (err, result) => {
          if (err) return reject(err);
          resolve(result);
        });
      });
    }
    // remove from uploads.json
    let arr = JSON.parse(fs.readFileSync(uploadsDataFile, 'utf8')) || [];
    arr = arr.filter(a => !ids.includes(a.public_id));
    fs.writeFileSync(uploadsDataFile, JSON.stringify(arr, null, 2), 'utf8');
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: 'Batch delete failed' });
  }
});

// Serve uploaded files
app.use('/uploads', express.static(uploadsDir));
// Serve frontend static files (index.html, css, js)
app.use(express.static(path.join(__dirname)));

// friendly admin route
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));
