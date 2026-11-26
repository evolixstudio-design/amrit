const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SECRET_FILE = path.join(DATA_DIR, '.session-secret');

const ROLE_PERMISSIONS = {
  super_admin: ['*'],
  manager: [
    'dashboard:read', 'products:read', 'products:write', 'inventory:read', 'inventory:write',
    'orders:read', 'orders:write', 'orders:refund', 'customers:read', 'analytics:read',
    'b2b:read', 'b2b:write', 'marketing:read', 'marketing:write', 'cms:read', 'cms:write',
    'settings:read'
  ],
  support: [
    'dashboard:read', 'orders:read', 'orders:write', 'customers:read', 'b2b:read', 'b2b:write', 'inventory:read'
  ],
  warehouse: [
    'dashboard:read', 'inventory:read', 'inventory:write', 'orders:read', 'orders:write', 'products:read'
  ]
};

function hasPermission(role, perm) {
  const list = ROLE_PERMISSIONS[role] || [];
  return list.includes('*') || list.includes(perm);
}

function getSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 24) {
    return process.env.SESSION_SECRET;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function signToken(payload, ttlMs = 1000 * 60 * 60 * 24 * 7) {
  const secret = getSessionSecret();
  const data = { ...payload, iat: Date.now(), exp: Date.now() + ttlMs };
  const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const secret = getSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  header.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[k] = v;
    }
  });
  return cookies;
}

function getAuthStaff(req) {
  const authHeader = req.headers.authorization || '';
  let token = '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req);
    token = cookies.amrit_admin || '';
  }
  const payload = verifyToken(token);
  if (!payload || payload.kind !== 'staff' || !ROLE_PERMISSIONS[payload.role]) return null;
  return payload;
}

function getAuthCustomer(req) {
  const authHeader = req.headers.authorization || '';
  let token = '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req);
    token = cookies.amrit_customer || '';
  }
  const payload = verifyToken(token);
  if (!payload || payload.kind !== 'customer') return null;
  return payload;
}

module.exports = {
  ROLE_PERMISSIONS,
  hasPermission,
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  parseCookies,
  getAuthStaff,
  getAuthCustomer
};
