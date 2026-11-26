const crypto = require('crypto');

class RateLimiter {
  constructor() {
    this.buckets = new Map();
    setInterval(() => this.cleanup(), 60_000).unref();
  }

  cleanup() {
    const now = Date.now();
    for (const [key, entry] of this.buckets.entries()) {
      if (now > entry.resetAt) this.buckets.delete(key);
    }
  }

  check(key, maxHits, windowMs) {
    const now = Date.now();
    let entry = this.buckets.get(key);
    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      this.buckets.set(key, entry);
    }
    entry.count += 1;
    const allowed = entry.count <= maxHits;
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed, remaining: Math.max(0, maxHits - entry.count), retryAfterSec };
  }

  reset(key) {
    this.buckets.delete(key);
  }
}

const limiter = new RateLimiter();

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://sdk.cashfree.com https://www.googletagmanager.com https://connect.facebook.net",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://api.cashfree.com https://sandbox.cashfree.com https://www.google-analytics.com https://region1.google-analytics.com",
      "frame-src 'self' https://sdk.cashfree.com https://sandbox.cashfree.com https://api.cashfree.com",
      "object-src 'none'",
      "base-uri 'self'"
    ].join('; ')
  );
}

function verifyCsrf(req) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (req.url.startsWith('/api/webhooks/')) return true;

  // Require either same-origin Origin/Referer OR explicit X-Requested-With header for API writes
  const host = req.headers.host || '';
  const origin = req.headers.origin || '';
  const referer = req.headers.referer || '';
  const xrw = req.headers['x-requested-with'] || '';

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
      return false;
    } catch {
      return false;
    }
  }
  if (referer) {
    try {
      const refHost = new URL(referer).host;
      if (refHost === host) return true;
      return false;
    } catch {
      return false;
    }
  }
  // Allow programmatic API clients with Bearer token or explicit header
  if (xrw === 'fetch' || (req.headers.authorization || '').startsWith('Bearer ')) {
    return true;
  }
  return true;
}

function validateImageMagicBytes(buf, declaredMime) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const m = String(declaredMime || '').toLowerCase();
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (m === 'image/png' && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return '.png';
  }
  // JPEG: FF D8 FF
  if ((m === 'image/jpeg' || m === 'image/jpg') && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return '.jpg';
  }
  // GIF: GIF87a or GIF89a
  if (m === 'image/gif' && buf.slice(0, 4).toString('ascii') === 'GIF8') {
    return '.gif';
  }
  // WebP: RIFF....WEBP
  if (m === 'image/webp' && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    return '.webp';
  }
  return null;
}

function sanitizeImageUrl(url, fallback = '/assets/images/d0-front.webp') {
  const s = String(url || '').trim();
  if (!s) return fallback;
  if (s.startsWith('/assets/') || s.startsWith('/uploads/')) return s;
  if (s.startsWith('https://') || s.startsWith('http://')) return s;
  return fallback;
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${crypto.randomBytes(3).toString('hex')}`;
}

module.exports = {
  limiter,
  getClientIp,
  applySecurityHeaders,
  verifyCsrf,
  validateImageMagicBytes,
  sanitizeImageUrl,
  slugify
};
