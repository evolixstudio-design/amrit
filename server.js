const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { getDb } = require('./src/db');
const { applySecurityHeaders, verifyCsrf } = require('./src/security');
const { handlePublicApi } = require('./src/routes/public');
const { handleAdminApi } = require('./src/routes/admin');
const { buildRobotsTxt, buildSitemapXml, buildGoogleMerchantFeed } = require('./src/seo');

const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function sendCsv(res, filename, rows) {
  const escapeCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = rows.map(r => r.map(escapeCell).join(',')).join('\r\n');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store'
  });
  res.end(csv);
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024, returnRaw = false) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (returnRaw) return resolve(raw);
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let cleanPath;
  try {
    cleanPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  if (cleanPath === '/') cleanPath = '/index.html';

  const resolved = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let target = resolved;
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    if (!path.extname(cleanPath)) {
      target = path.join(PUBLIC_DIR, 'index.html');
    } else {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
  }

  const ext = path.extname(target).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const isImmutable = cleanPath.startsWith('/assets/') || cleanPath.startsWith('/uploads/');
  const stat = fs.statSync(target);
  const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304);
    res.end();
    return;
  }

  const headers = {
    'Content-Type': mime,
    'ETag': etag,
    'Cache-Control': isImmutable ? 'public, max-age=604800' : 'no-cache'
  };

  if (cleanPath.includes('admin')) {
    headers['X-Robots-Tag'] = 'noindex, nofollow';
  }

  res.writeHead(200, headers);
  fs.createReadStream(target).pipe(res);
}

function getBaseUrl(req) {
  if (process.env.APP_BASE_URL) return process.env.APP_BASE_URL.replace(/\/$/, '');
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return `${proto}://${req.headers.host || 'localhost:4000'}`;
}

async function handleRequest(req, res) {
  applySecurityHeaders(res);
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;
  const method = req.method.toUpperCase();

  // Health Check
  if (pathname === '/api/health' && method === 'GET') {
    const db = getDb();
    db.prepare('SELECT 1').get();
    return sendJson(res, 200, {
      ok: true,
      service: 'amrit-commerce',
      env: process.env.NODE_ENV || 'development',
      time: new Date().toISOString()
    });
  }

  // SEO & Merchant Feed routes
  if (pathname === '/robots.txt' && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(buildRobotsTxt(getBaseUrl(req)));
    return;
  }
  if (pathname === '/sitemap.xml' && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
    res.end(buildSitemapXml(getDb(), getBaseUrl(req)));
    return;
  }
  if (pathname === '/feeds/google-merchant.xml' && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
    res.end(buildGoogleMerchantFeed(getDb(), getBaseUrl(req)));
    return;
  }

  // API Routing with CSRF enforcement
  if (pathname.startsWith('/api/')) {
    if (!verifyCsrf(req)) {
      return sendJson(res, 403, { error: 'CSRF validation failed (cross-origin state change rejected)' });
    }
    const ctx = { readJsonBody, sendJson, sendCsv };
    if (pathname.startsWith('/api/admin/')) {
      const handled = await handleAdminApi(req, res, urlObj, ctx);
      if (handled !== false) return;
    } else {
      const handled = await handlePublicApi(req, res, urlObj, ctx);
      if (handled !== false) return;
    }
    return sendJson(res, 404, { error: 'API endpoint not found' });
  }

  serveStatic(req, res, pathname);
}

function createAppServer() {
  return http.createServer(async (req, res) => {
    try {
      await handleRequest(req, res);
    } catch (err) {
      const status = err.status || 500;
      if (status >= 500) {
        console.error(`[${new Date().toISOString()}] Error handling ${req.method} ${req.url}:`, err);
      }
      if (!res.headersSent) {
        sendJson(res, status, {
          error: status >= 500 && process.env.NODE_ENV === 'production'
            ? 'Internal server error'
            : (err.message || 'Internal server error'),
          code: err.code || undefined
        });
      }
    }
  });
}

if (require.main === module) {
  getDb();
  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST;
  const server = createAppServer();
  const onListen = () => {
    console.log(`Amrit Commerce (EVOLIX STUDIO) running at http://localhost:${port}`);
    console.log(`Super Admin portal: http://localhost:${port}/#admin`);
  };
  if (host) server.listen(port, host, onListen);
  else server.listen(port, onListen);
}

module.exports = { createAppServer };
