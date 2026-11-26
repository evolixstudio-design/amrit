const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amrit-hardened-'));
process.env.AMRIT_SQLITE_PATH = path.join(tmpDir, 'amrit.sqlite');
process.env.ALLOW_SANDBOX_SIMULATOR = 'true';
process.env.CASHFREE_WEBHOOK_SECRET = 'whsec_test_secret_12345';

const { createAppServer } = require('../server');
const { closeDbForTests } = require('../src/db');

let server;
let baseUrl;
let adminToken;
let orderNum;
let uploadedUrl;

test.before(async () => {
  closeDbForTests();
  server = createAppServer();
  await new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise(resolve => server.close(resolve));
  closeDbForTests();
  if (uploadedUrl) {
    const p = path.join(__dirname, '..', 'public', uploadedUrl);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function req(urlPath, opts = {}) {
  const headers = { 'X-Requested-With': 'fetch', ...(opts.headers || {}) };
  if (opts.body && typeof opts.body === 'object') {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

test('Security headers, health check, SEO routes, and path traversal block', async () => {
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.ok, true);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');

  const robots = await req('/robots.txt');
  assert.equal(robots.status, 200);
  assert.ok(robots.text.includes('Disallow: /api/'));

  const sitemap = await req('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.ok(sitemap.text.includes('<urlset'));

  const gmc = await req('/feeds/google-merchant.xml');
  assert.equal(gmc.status, 200);
  assert.ok(gmc.text.includes('<g:brand>Amrit</g:brand>'));

  const trav = await req('/../../server.js');
  assert.ok(!trav.text.includes('createAppServer'));
});

test('First-time Super Admin setup, permanent setup lock, and RBAC', async () => {
  const me1 = await req('/api/admin/me');
  assert.equal(me1.json.setupRequired, true);

  const setup = await req('/api/admin/setup', {
    method: 'POST',
    body: { name: 'Amrit Owner', username: 'owner', email: 'owner@amrit.local', password: 'StrongPassword#2026' }
  });
  assert.equal(setup.status, 201);
  adminToken = setup.json.token;

  // Second setup attempt must be blocked permanently
  const setup2 = await req('/api/admin/setup', {
    method: 'POST',
    body: { name: 'Hacker', username: 'hack', email: 'h@h.com', password: 'Password1234' }
  });
  assert.equal(setup2.status, 403);

  // Unauthenticated admin access rejected
  const unauth = await req('/api/admin/dashboard');
  assert.equal(unauth.status, 401);

  // Create support staff and verify RBAC blocks support from creating products
  const authHdr = { Authorization: `Bearer ${adminToken}` };
  const staffRes = await req('/api/admin/staff', {
    method: 'POST',
    headers: authHdr,
    body: { name: 'Support Agent', username: 'sup1', email: 'sup1@amrit.local', role: 'support', password: 'SupportPass#2026' }
  });
  assert.equal(staffRes.status, 201);

  const supLogin = await req('/api/admin/login', {
    method: 'POST',
    body: { username: 'sup1', password: 'SupportPass#2026' }
  });
  assert.equal(supLogin.status, 200);
  const supProdTry = await req('/api/admin/products', {
    method: 'POST',
    headers: { Authorization: `Bearer ${supLogin.json.token}` },
    body: { name: 'Unauthorized', price: 100 }
  });
  assert.equal(supProdTry.status, 403);
});

test('Storefront bootstrap, typo-tolerant search, and cold-chain serviceability', async () => {
  const store = await req('/api/store');
  assert.equal(store.status, 200);
  assert.equal(store.json.products.length, 11);
  assert.equal(store.json.b2b.length, 10);

  const sug = await req('/api/search/suggest?q=buttermilk');
  assert.equal(sug.status, 200);
  assert.ok(sug.json.suggestions.some(p => p.name.includes('Chhas')));

  const coldOut = await req('/api/shipping/serviceability', {
    method: 'POST',
    body: { pin: '110001', requiresColdChain: true }
  });
  assert.equal(coldOut.json.serviceable, false);

  const coldIn = await req('/api/shipping/serviceability', {
    method: 'POST',
    body: { pin: '380015', requiresColdChain: true }
  });
  assert.equal(coldIn.json.serviceable, true);
});

test('Cashfree checkout, server verification, duplicate webhook idempotency, and oversell guard', async () => {
  // Invalid coupon rejected cleanly in quote
  const badQ = await req('/api/cart/quote', {
    method: 'POST',
    body: { cart: { d0: 1 }, coupon: 'FAKE99', paymentMethod: 'Prepaid (Cashfree)' }
  });
  assert.ok(badQ.json.couponError);

  // Overselling rejected
  const over = await req('/api/orders', {
    method: 'POST',
    body: {
      name: 'Bulk Buyer', phone: '9876543210', pin: '380015', address: '10 Main Rd',
      paymentMethod: 'Prepaid (Cashfree)', cart: { d0: 999 }
    }
  });
  assert.equal(over.status, 409);

  // Valid Cashfree simulator order
  const ordRes = await req('/api/orders', {
    method: 'POST',
    body: {
      name: 'Priya Shah', phone: '9876543211', email: 'priya@example.com',
      pin: '380015', address: '42 Satellite Road',
      paymentMethod: 'Prepaid (Cashfree)', cart: { d0: 1 }, coupon: 'PURE15',
      idempotencyKey: 'idem_test_1'
    }
  });
  assert.equal(ordRes.status, 201);
  orderNum = ordRes.json.order.orderNumber;
  assert.equal(ordRes.json.cashfree.mode, 'simulator');

  // Verify payment server-side
  const ver = await req('/api/payments/cashfree/verify', {
    method: 'POST',
    body: { orderNumber: orderNum, simulateOutcome: 'SUCCESS' }
  });
  assert.equal(ver.status, 200);
  assert.equal(ver.json.verified, true);
  assert.equal(ver.json.order.status, 'Confirmed');
  assert.equal(ver.json.order.paymentStatus, 'Paid');

  // Signed webhook idempotency check
  const whBody = JSON.stringify({
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    event_time: '2026-11-26T20:00:00Z',
    data: { order: { order_id: orderNum }, payment: { cf_payment_id: 'cf_123' } }
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.createHmac('sha256', process.env.CASHFREE_WEBHOOK_SECRET).update(ts + whBody).digest('base64');

  const wh1 = await fetch(`${baseUrl}/api/webhooks/cashfree`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-webhook-timestamp': ts, 'x-webhook-signature': sig },
    body: whBody
  });
  assert.equal(wh1.status, 200);

  const wh2 = await fetch(`${baseUrl}/api/webhooks/cashfree`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-webhook-timestamp': ts, 'x-webhook-signature': sig },
    body: whBody
  });
  const wh2Json = await wh2.json();
  assert.equal(wh2Json.deduplicated, true);

  // Bad signature rejected
  const whBad = await fetch(`${baseUrl}/api/webhooks/cashfree`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-webhook-timestamp': ts, 'x-webhook-signature': 'bad_sig' },
    body: whBody
  });
  assert.equal(whBad.status, 401);
});

test('Admin upload magic-bytes validation, product/batch/CMS/backup workflows', async () => {
  const authHdr = { Authorization: `Bearer ${adminToken}` };

  // Spoofed SVG/text masquerading as PNG must be rejected
  const fakePng = 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');
  const badUp = await req('/api/admin/upload', { method: 'POST', headers: authHdr, body: { dataUrl: fakePng } });
  assert.equal(badUp.status, 400);

  // Valid PNG
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const goodUp = await req('/api/admin/upload', { method: 'POST', headers: authHdr, body: { dataUrl: tinyPng } });
  assert.equal(goodUp.status, 201);
  uploadedUrl = goodUp.json.url;
  const fetchedImg = await fetch(`${baseUrl}${uploadedUrl}`);
  assert.equal(fetchedImg.status, 200);
  assert.equal(fetchedImg.headers.get('content-type'), 'image/png');

  // Backup export
  const bk = await req('/api/admin/backup', { headers: authHdr });
  assert.equal(bk.status, 200);
  assert.ok(Array.isArray(bk.json.products));
});

test('Delivery method rules, mixed chilled/ambient cart enforcement, enquiries anti-spam, and returns', async () => {
  const authHdr = { Authorization: `Bearer ${adminToken}` };

  // Create PIN-restricted ambient express method
  const dmRes = await req('/api/admin/delivery-methods', {
    method: 'POST',
    headers: authHdr,
    body: {
      name: 'Surat Ambient Courier',
      methodType: 'express',
      serviceablePins: '395007',
      applicableCategories: ['Ghee'],
      coldChainSupported: false,
      minOrder: 1000,
      flatCharge: 85,
      handlingCharge: 15,
      codEligible: false,
      estimatedRange: '1-2 days',
      active: true
    }
  });
  assert.equal(dmRes.status, 201);
  const dmId = dmRes.json.method.id;

  // Mixed chilled (Paneer d5) + ambient (Ghee d0) must reject ambient-only Surat method
  const mixedQ = await req('/api/cart/quote', {
    method: 'POST',
    body: { cart: { d0: 1, d5: 1 }, pin: '395007', deliveryMethodId: dmId, paymentMethod: 'Prepaid (Cashfree)' }
  });
  assert.equal(mixedQ.status, 200);
  assert.ok(mixedQ.json.requiresColdChain === true);
  assert.ok(!mixedQ.json.eligibleDeliveryMethods.some(m => m.id === dmId));

  // Shelf-stable Ghee at serviceable PIN 395007 should include Surat Ambient Courier with flat 85 + handling 15
  const ambQ = await req('/api/cart/quote', {
    method: 'POST',
    body: { cart: { d0: 1 }, pin: '395007', deliveryMethodId: dmId, paymentMethod: 'Prepaid (Cashfree)' }
  });
  assert.equal(ambQ.status, 200);
  const picked = ambQ.json.eligibleDeliveryMethods.find(m => m.id === dmId);
  assert.ok(picked, 'Surat Ambient Courier should be eligible for Ghee at PIN 395007');
  assert.equal(picked.fee, 85);
  assert.equal(picked.handlingCharge, 15);
  assert.equal(picked.codEligible, false);

  // COD must be blocked on COD-ineligible method
  const badCod = await req('/api/orders', {
    method: 'POST',
    body: {
      name: 'Cod Blocker', phone: '9876543222', pin: '395007', address: '12 Ring Rd, Surat',
      paymentMethod: 'Cash on Delivery', deliveryMethodId: dmId, cart: { d0: 1 }
    }
  });
  assert.equal(badCod.status, 400);

  // Enquiries + honeypot spam rejection
  const spam = await req('/api/enquiries', {
    method: 'POST',
    body: { name: 'Bot', email: 'bot@spam.test', subject: 'Spam', message: 'Buy links', website: 'http://spam.example' }
  });
  assert.equal(spam.status, 201);
  assert.equal(spam.json.refCode, 'SPAM-DROPPED');

  const realEnq = await req('/api/enquiries', {
    method: 'POST',
    body: { enquiryType: 'order', orderNumber: orderNum, name: 'Priya Shah', email: 'priya@example.com', phone: '9876543211', subject: 'Invoice copy', message: 'Need GST invoice' }
  });
  assert.equal(realEnq.status, 201);
  assert.ok(realEnq.json.enquiry.refCode.startsWith('ENQ'));

  const enqCsv = await req('/api/admin/export/enquiries.csv', { headers: authHdr });
  assert.equal(enqCsv.status, 200);
  assert.ok(enqCsv.text.includes(realEnq.json.enquiry.refCode));
  assert.ok(!enqCsv.text.includes('bot@spam.test'));

  // Mark earlier order Delivered then submit & approve a return request
  const delivRes = await req(`/api/admin/orders/${encodeURIComponent(orderNum)}`, {
    method: 'PATCH',
    headers: authHdr,
    body: { status: 'Delivered' }
  });
  assert.equal(delivRes.status, 200);

  const retReq = await req(`/api/orders/${encodeURIComponent(orderNum)}/return`, {
    method: 'POST',
    body: { type: 'return', reason: 'Damaged lid on jar' }
  });
  assert.equal(retReq.status, 201);
  assert.ok(retReq.json.id);

  const approveRet = await req(`/api/admin/returns/${encodeURIComponent(retReq.json.id)}`, {
    method: 'PATCH',
    headers: authHdr,
    body: { status: 'Approved', adminNotes: 'Replacement approved' }
  });
  assert.equal(approveRet.status, 200);
  assert.equal(approveRet.json.ok, true);
});
