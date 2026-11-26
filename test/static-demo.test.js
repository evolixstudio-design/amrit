const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const PUB = path.join(__dirname, '..', 'public');
const MIMES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png'
};

// Simulates Netlify static CDN (`publish = "public"` + `/* -> /index.html 200` SPA fallback)
const srv = http.createServer((req, res) => {
  const clean = decodeURIComponent(req.url.split('?')[0]);
  const fp = path.join(PUB, clean === '/' ? 'index.html' : clean);
  if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    res.writeHead(200, { 'Content-Type': MIMES[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(path.join(PUB, 'index.html')).pipe(res);
  }
});

(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const pageErrors = [];
  page.on('pageerror', e => { console.log('PAGEERR:', e.message); pageErrors.push(e.message); });
  page.on('console', m => { if (m.type() === 'error') console.log('CONERR:', m.text()); });

  try {
    await page.goto(`${url}/#shop`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.product-card');
    const retailCount = await page.locator('.product-card').count();
    assert.equal(retailCount, 11, `Expected 11 retail products, got ${retailCount}`);

    await page.goto(`${url}/#b2b`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.product-card');
    const b2bCount = await page.locator('.product-card').count();
    assert.equal(b2bCount, 10, `Expected 10 B2B products, got ${b2bCount}`);

    await page.goto(`${url}/#product/d0`, { waitUntil: 'networkidle' });
    await page.click(".detail-buy button:has-text('Add to bag')");
    await page.goto(`${url}/#checkout`, { waitUntil: 'networkidle' });
    await page.fill('#cName', 'Demo Client');
    await page.fill('#cPhone', '9898989898');
    await page.fill('#cPin', '380015');
    await page.fill('#cAddr', '10 Demo Street');
    await page.click('#placeOrderBtn');
    await page.waitForSelector('text=Thank you for your order');

    await page.goto(`${url}/#admin`, { waitUntil: 'networkidle' });
    await page.waitForSelector("button:has-text('Open Admin Control Centre (Demo Preview)')");
    await page.click("button:has-text('Open Admin Control Centre (Demo Preview)')");
    await page.waitForSelector('.saas-layout');
    await page.click("button.sa-nav-btn:has-text('Products')");
    await page.waitForSelector("td:has-text('Gir Cow Ghee')");

    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
    console.log(`✔ STATIC NETLIFY DEMO VERIFIED: retail=${retailCount}, b2b=${b2bCount}, checkout=OK, adminDemo=OK`);
  } finally {
    await browser.close();
    srv.close();
  }
})();
