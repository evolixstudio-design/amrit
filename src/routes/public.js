const crypto = require('crypto');
const {
  getDb, runTransaction, getSetting, getCmsMap, getAvailableStockMap, getRatingsMap,
  formatProductRow, formatB2bRow, allocateStockFefo, restoreStock, computeCartQuote, logAudit
} = require('../db');
const { hashPassword, verifyPassword, signToken, getAuthCustomer } = require('../auth');
const { limiter, getClientIp } = require('../security');
const {
  getCashfreeConfig, createCashfreeOrder, verifyCashfreeOrder, verifyCashfreeWebhookSignature
} = require('../integrations/cashfree');
const { checkPinServiceability } = require('../integrations/shiprocket');
const { sendMetaCapiEvent } = require('../seo');

const SEARCH_SYNONYMS = {
  makhan: ['makkhan', 'butter', 'white butter'],
  makkhan: ['makhan', 'butter', 'white butter'],
  butter: ['makkhan', 'white butter', 'malai'],
  buttermilk: ['chhas', 'chaas'],
  chaas: ['chhas', 'buttermilk'],
  chhas: ['chaas', 'buttermilk'],
  curd: ['dahi', 'yogurt'],
  dahi: ['curd', 'yogurt'],
  yogurt: ['dahi', 'curd'],
  cream: ['malai'],
  malai: ['cream'],
  clarified: ['ghee'],
  ghee: ['gir cow ghee', 'desi cow ghee', 'buffalo ghee', 'shuddh cow ghee'],
  a2: ['gir cow ghee', 'desi cow ghee'],
  pooja: ['shuddh cow ghee', 'ritual', 'havan', 'dhoop'],
  milk: ['full cream milk'],
  manure: ['vermicompost', 'prom', 'jeevamrit', 'panchagavya'],
  fertilizer: ['vermicompost', 'prom', 'jeevamrit', 'panchagavya'],
  compost: ['vermicompost', 'prom']
};

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function searchTermsExpand(raw) {
  const q = String(raw || '').toLowerCase().trim();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  const expanded = new Set(tokens);
  for (const t of tokens) {
    if (SEARCH_SYNONYMS[t]) {
      SEARCH_SYNONYMS[t].forEach(s => expanded.add(s));
    }
  }
  return [...expanded];
}

function matchesSmartSearch(text, rawQuery) {
  const q = String(rawQuery || '').toLowerCase().trim();
  if (!q) return true;
  const hay = text.toLowerCase();
  if (hay.includes(q)) return true;
  const terms = searchTermsExpand(q);
  for (const term of terms) {
    if (hay.includes(term)) return true;
  }
  const hayWords = hay.split(/[^a-z0-9]+/).filter(w => w.length >= 3);
  const qWords = q.split(/\s+/).filter(w => w.length >= 3);
  return qWords.some(qw => hayWords.some(hw => levenshtein(qw, hw) <= (qw.length >= 6 ? 2 : 1)));
}

function upsertCustomer(db, { name, email = '', phone, pin = '', address = '', city = '', state = '' }) {
  const cleanPhone = String(phone || '').replace(/\D/g, '').slice(-10);
  const now = new Date().toISOString();
  let cust = db.prepare('SELECT * FROM customers WHERE phone = ?').get(cleanPhone);
  if (!cust && email) {
    cust = db.prepare('SELECT * FROM customers WHERE email = ?').get(email.toLowerCase());
  }
  if (!cust) {
    const cid = `cust_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(`
      INSERT INTO customers (id, name, email, phone, segment, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'New', ?, ?)
    `).run(cid, name, email ? email.toLowerCase() : null, cleanPhone, now, now);
    cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(cid);
  } else {
    db.prepare('UPDATE customers SET name = COALESCE(NULLIF(?, ""), name), email = COALESCE(NULLIF(?, ""), email), updated_at = ? WHERE id = ?')
      .run(name, email ? email.toLowerCase() : '', now, cust.id);
  }

  if (pin && address) {
    const existingAddr = db.prepare('SELECT id FROM customer_addresses WHERE customer_id = ? AND pin = ? AND line1 = ?')
      .get(cust.id, pin, address);
    if (!existingAddr) {
      db.prepare(`
        INSERT INTO customer_addresses (id, customer_id, label, name, phone, pin, line1, city, state, is_default, created_at)
        VALUES (?, ?, 'Delivery', ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(`addr_${crypto.randomBytes(5).toString('hex')}`, cust.id, name, cleanPhone, pin, address, city, state, now);
    }
  }
  return cust;
}

function formatOrderForClient(db, orderRow) {
  if (!orderRow) return null;
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderRow.id);
  const payment = db.prepare('SELECT id, gateway, gateway_order_id, gateway_payment_id, status, amount, created_at FROM payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1').get(orderRow.id);
  let shippingAddress = {};
  try { shippingAddress = JSON.parse(orderRow.shipping_address_json || '{}'); } catch {}
  let timeline = [];
  try { timeline = JSON.parse(orderRow.timeline_json || '[]'); } catch {}
  return {
    id: orderRow.id,
    orderNumber: orderRow.order_number,
    date: orderRow.created_at.slice(0, 10),
    createdAt: orderRow.created_at,
    customer: {
      name: orderRow.customer_name,
      email: orderRow.customer_email,
      phone: orderRow.customer_phone,
      pin: orderRow.pin,
      address: shippingAddress.address || '',
      city: shippingAddress.city || '',
      state: shippingAddress.state || ''
    },
    slot: orderRow.slot,
    status: orderRow.status,
    paymentMethod: orderRow.payment_method,
    paymentStatus: orderRow.payment_status,
    payment,
    subtotal: orderRow.subtotal,
    coupon: orderRow.coupon_code,
    couponDiscount: orderRow.coupon_discount,
    prepaidDiscount: orderRow.prepaid_discount,
    taxAmount: orderRow.tax_amount,
    shippingFee: orderRow.shipping_fee,
    total: orderRow.total,
    courierName: orderRow.courier_name,
    awbCode: orderRow.awb_code,
    trackingUrl: orderRow.tracking_url,
    trackingNote: orderRow.tracking_note,
    deliveryMethodId: orderRow.delivery_method_id || '',
    deliveryMethodName: orderRow.delivery_method_name || '',
    handlingCharge: orderRow.handling_charge || 0,
    timeline,
    items: Object.fromEntries(items.map(i => [i.product_id, i.qty])),
    itemsList: items.map(i => ({
      id: i.product_id,
      sku: i.sku,
      name: i.product_name,
      size: i.variant_label,
      qty: i.qty,
      price: i.unit_price,
      mrp: i.unit_mrp,
      lineTotal: i.line_total
    }))
  };
}

async function handlePublicApi(req, res, urlObj, { readJsonBody, sendJson }) {
  const pathname = urlObj.pathname;
  const method = req.method.toUpperCase();
  const db = getDb();
  const ip = getClientIp(req);

  // Storefront bootstrap
  if (pathname === '/api/store' && method === 'GET') {
    const stockMap = getAvailableStockMap(db);
    const ratingMap = getRatingsMap(db);
    const products = db.prepare("SELECT * FROM products WHERE status = 'published' ORDER BY featured DESC, created_at DESC, sort_order ASC")
      .all()
      .map(r => formatProductRow(r, stockMap[r.id], ratingMap[r.id]));
    const b2b = db.prepare("SELECT * FROM b2b_products WHERE status = 'published' ORDER BY created_at ASC")
      .all()
      .map(formatB2bRow);

    const nowIso = new Date().toISOString();
    const couponRows = db.prepare('SELECT * FROM coupons WHERE active = 1').all();
    const coupons = {};
    for (const c of couponRows) {
      if (c.expires_at && nowIso > c.expires_at) continue;
      if (c.usage_limit > 0 && c.usage_count >= c.usage_limit) continue;
      coupons[c.code] = {
        code: c.code,
        type: c.type,
        value: c.value,
        scope: c.scope,
        scopeValue: c.scope_value,
        minOrder: c.min_order,
        maxDiscount: c.max_discount,
        label: c.label
      };
    }

    const business = getSetting(db, 'business', {});
    const integ = getSetting(db, 'integrations', {});
    const cms = getCmsMap(db);
    const cfCfg = getCashfreeConfig(db);

    // Frequent purchase intelligence (top ordered items from actual order history)
    const freqRows = db.prepare(`
      SELECT oi.product_id, SUM(oi.qty) AS total_units
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.status != 'Cancelled'
      GROUP BY oi.product_id
      ORDER BY total_units DESC
      LIMIT 6
    `).all();

    // Co-occurrence / frequently bought together
    const fbtRows = db.prepare(`
      SELECT a.product_id AS p1, b.product_id AS p2, COUNT(*) AS pair_count
      FROM order_items a
      JOIN order_items b ON a.order_id = b.order_id AND a.product_id != b.product_id
      GROUP BY a.product_id, b.product_id
      ORDER BY pair_count DESC
      LIMIT 30
    `).all();
    const boughtTogether = {};
    for (const r of fbtRows) {
      if (!boughtTogether[r.p1]) boughtTogether[r.p1] = [];
      if (boughtTogether[r.p1].length < 4) boughtTogether[r.p1].push(r.p2);
    }

    // Real approved reviews
    const reviewsRows = db.prepare('SELECT product_id, author_name, rating, comment, verified_purchase, created_at FROM product_reviews WHERE approved = 1 ORDER BY created_at DESC').all();
    const reviewsByProduct = {};
    for (const rv of reviewsRows) {
      if (!reviewsByProduct[rv.product_id]) reviewsByProduct[rv.product_id] = [];
      reviewsByProduct[rv.product_id].push(rv);
    }

    const deliveryMethods = db.prepare('SELECT id, name, method_type, cold_chain_supported, min_order, flat_charge, per_kg_charge, free_threshold, estimated_range, cod_eligible, prepaid_eligible, handling_charge, slots_json, cutoff_time FROM delivery_methods WHERE active = 1 ORDER BY sort_order ASC').all()
      .map(m => ({ ...m, slots: JSON.parse(m.slots_json || '[]') }));

    return sendJson(res, 200, {
      products,
      b2b,
      coupons,
      cms,
      deliveryMethods,
      settings: {
        ...business,
        cashfreeConfigured: cfCfg.enabled,
        cashfreeEnv: cfCfg.env,
        cashfreeSimulator: cfCfg.simulatorAllowed,
        metaPixelId: integ.metaPixelId || '',
        ga4MeasurementId: integ.ga4MeasurementId || '',
        googleAdsId: integ.googleAdsId || ''
      },
      intelligence: {
        frequentlyPurchasedIds: freqRows.map(r => r.product_id),
        boughtTogether
      },
      reviewsByProduct
    });
  }

  // Smart search suggestions (typo-tolerant + synonyms)
  if (pathname === '/api/search/suggest' && method === 'GET') {
    const q = String(urlObj.searchParams.get('q') || '').trim();
    const stockMap = getAvailableStockMap(db);
    const ratingMap = getRatingsMap(db);
    const all = db.prepare("SELECT * FROM products WHERE status = 'published'").all()
      .map(r => formatProductRow(r, stockMap[r.id], ratingMap[r.id]));
    const matches = q
      ? all.filter(p => matchesSmartSearch(`${p.name} ${p.cat} ${p.subtitle} ${p.desc} ${p.tag}`, q)).slice(0, 8)
      : all.slice(0, 6);
    return sendJson(res, 200, { query: q, suggestions: matches });
  }

  // Serviceability check (Local Cold-Chain vs Shiprocket + Eligible Delivery Methods)
  if (pathname === '/api/shipping/serviceability' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await checkPinServiceability(db, body);
    const quote = computeCartQuote(db, body.cart || {}, '', 'Prepaid (Cashfree)', body.pin || '', '', '');
    return sendJson(res, 200, {
      ...result,
      eligibleDeliveryMethods: quote.eligibleDeliveryMethods,
      isMixedCart: quote.isMixedCart,
      serviceabilityError: quote.serviceabilityError || (!result.serviceable ? result.reason : '')
    });
  }

  // Live cart quote
  if (pathname === '/api/cart/quote' && method === 'POST') {
    const body = await readJsonBody(req);
    const quote = computeCartQuote(
      db,
      body.cart || {},
      body.coupon || '',
      body.paymentMethod || 'Prepaid (Cashfree)',
      body.pin || '',
      body.phone || '',
      body.deliveryMethodId || ''
    );
    return sendJson(res, 200, quote);
  }

  // Capture abandoned checkout cart
  if (pathname === '/api/cart/abandon' && method === 'POST') {
    const body = await readJsonBody(req);
    const sid = String(body.sessionId || '').trim();
    if (!sid || !body.cart || !Object.keys(body.cart).length) return sendJson(res, 200, { ok: false });
    const quote = computeCartQuote(db, body.cart, '', 'Prepaid (Cashfree)', body.pin || '', body.phone || '');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO abandoned_carts (id, session_id, customer_name, customer_email, customer_phone, cart_json, subtotal, pin, recovery_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Abandoned', ?, ?)
      ON CONFLICT(session_id) DO UPDATE SET
        customer_name = COALESCE(NULLIF(excluded.customer_name, ''), abandoned_carts.customer_name),
        customer_email = COALESCE(NULLIF(excluded.customer_email, ''), abandoned_carts.customer_email),
        customer_phone = COALESCE(NULLIF(excluded.customer_phone, ''), abandoned_carts.customer_phone),
        cart_json = excluded.cart_json, subtotal = excluded.subtotal, pin = excluded.pin, updated_at = excluded.updated_at
    `).run(
      `abc_${crypto.randomBytes(5).toString('hex')}`, sid,
      String(body.name || ''), String(body.email || ''), String(body.phone || ''),
      JSON.stringify(body.cart), quote.subtotal, String(body.pin || ''), now, now
    );
    return sendJson(res, 200, { ok: true });
  }

  // Customer Analytics Event Ingestion (privacy-respecting)
  if (pathname === '/api/analytics/event' && method === 'POST') {
    const rl = limiter.check(`evt:${ip}`, 180, 60_000);
    if (!rl.allowed) return sendJson(res, 429, { error: 'Too many events' });
    const body = await readJsonBody(req);
    const allowedEvents = new Set([
      'page_view', 'product_view', 'search', 'zero_search',
      'category_visit', 'add_to_cart', 'checkout_start', 'purchase', 'b2b_lead'
    ]);
    const eventType = String(body.eventType || '').trim();
    if (!allowedEvents.has(eventType)) return sendJson(res, 400, { error: 'Unsupported event' });
    const cust = getAuthCustomer(req);
    db.prepare(`
      INSERT INTO analytics_events (id, event_type, session_id, customer_id, product_id, category, search_query, results_count, metadata_json, utm_source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `evt_${crypto.randomBytes(6).toString('hex')}`,
      eventType,
      String(body.sessionId || '').slice(0, 64),
      cust?.id || '',
      String(body.productId || '').slice(0, 40),
      String(body.category || '').slice(0, 60),
      String(body.searchQuery || '').slice(0, 120),
      Math.max(0, Math.floor(Number(body.resultsCount || 0))),
      JSON.stringify(body.metadata || {}),
      String(body.utmSource || '').slice(0, 80),
      new Date().toISOString()
    );
    return sendJson(res, 201, { ok: true });
  }

  // Customer Auth: Register / Login / Logout / Me
  if (pathname === '/api/customer/register' && method === 'POST') {
    const rl = limiter.check(`custreg:${ip}`, 12, 60_000);
    if (!rl.allowed) return sendJson(res, 429, { error: 'Too many attempts. Try again shortly.' });
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!name || phone.length !== 10 || password.length < 6) {
      return sendJson(res, 400, { error: 'Name, 10-digit phone number, and password (min 6 chars) are required.' });
    }
    const existing = db.prepare('SELECT id, password_hash FROM customers WHERE phone = ?').get(phone);
    if (existing && existing.password_hash) {
      return sendJson(res, 409, { error: 'An account with this phone number already exists. Please sign in.' });
    }
    const now = new Date().toISOString();
    let custId;
    if (existing) {
      custId = existing.id;
      db.prepare('UPDATE customers SET name = ?, email = COALESCE(NULLIF(?, ""), email), password_hash = ?, updated_at = ? WHERE id = ?')
        .run(name, email, hashPassword(password), now, custId);
    } else {
      custId = `cust_${crypto.randomBytes(6).toString('hex')}`;
      db.prepare(`
        INSERT INTO customers (id, name, email, phone, password_hash, segment, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'Standard', ?, ?)
      `).run(custId, name, email || null, phone, hashPassword(password), now, now);
    }
    const token = signToken({ kind: 'customer', id: custId, phone, name });
    return sendJson(res, 201, { token, customer: { id: custId, name, phone, email } }, {
      'Set-Cookie': `amrit_customer=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`
    });
  }

  if (pathname === '/api/customer/login' && method === 'POST') {
    const rl = limiter.check(`custlogin:${ip}`, 10, 15 * 60_000);
    if (!rl.allowed) return sendJson(res, 429, { error: 'Too many login attempts. Please wait 15 minutes.' });
    const body = await readJsonBody(req);
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const password = String(body.password || '');
    const cust = db.prepare('SELECT * FROM customers WHERE phone = ?').get(phone);
    if (!cust || !cust.password_hash || !verifyPassword(password, cust.password_hash)) {
      return sendJson(res, 401, { error: 'Invalid phone number or password' });
    }
    limiter.reset(`custlogin:${ip}`);
    const token = signToken({ kind: 'customer', id: cust.id, phone: cust.phone, name: cust.name });
    return sendJson(res, 200, { token, customer: { id: cust.id, name: cust.name, phone: cust.phone, email: cust.email || '' } }, {
      'Set-Cookie': `amrit_customer=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`
    });
  }

  if (pathname === '/api/customer/logout' && method === 'POST') {
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': 'amrit_customer=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0'
    });
  }

  if (pathname === '/api/customer/me' && method === 'GET') {
    const auth = getAuthCustomer(req);
    if (!auth) return sendJson(res, 401, { authenticated: false });
    const cust = db.prepare('SELECT id, name, email, phone, segment FROM customers WHERE id = ?').get(auth.id);
    if (!cust) return sendJson(res, 401, { authenticated: false });
    const addresses = db.prepare('SELECT * FROM customer_addresses WHERE customer_id = ? ORDER BY is_default DESC, created_at DESC').all(cust.id);
    const orders = db.prepare('SELECT * FROM orders WHERE customer_id = ? OR customer_phone = ? ORDER BY created_at DESC').all(cust.id, cust.phone)
      .map(o => formatOrderForClient(db, o));
    return sendJson(res, 200, { authenticated: true, customer: cust, addresses, orders });
  }

  // Customer address save
  if (pathname === '/api/customer/addresses' && method === 'POST') {
    const auth = getAuthCustomer(req);
    if (!auth) return sendJson(res, 401, { error: 'Sign in required' });
    const body = await readJsonBody(req);
    const pin = String(body.pin || '').trim();
    const line1 = String(body.line1 || '').trim();
    if (!/^\d{6}$/.test(pin) || !line1) return sendJson(res, 400, { error: 'Valid 6-digit PIN and address required' });
    const id = `addr_${crypto.randomBytes(5).toString('hex')}`;
    db.prepare(`
      INSERT INTO customer_addresses (id, customer_id, label, name, phone, pin, line1, city, state, is_default, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, auth.id, String(body.label || 'Home'), String(body.name || auth.name), String(body.phone || auth.phone), pin, line1, String(body.city || ''), String(body.state || ''), new Date().toISOString());
    return sendJson(res, 201, { id });
  }

  // Verified Product Review submission
  if (pathname === '/api/reviews' && method === 'POST') {
    const body = await readJsonBody(req);
    const productId = String(body.productId || '').trim();
    const authorName = String(body.authorName || '').trim();
    const rating = Math.floor(Number(body.rating || 0));
    const comment = String(body.comment || '').trim();
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    if (!productId || !authorName || rating < 1 || rating > 5 || comment.length < 4) {
      return sendJson(res, 400, { error: 'Product, name, rating (1-5), and comment are required.' });
    }
    const verified = phone
      ? Boolean(db.prepare(`
          SELECT 1 FROM orders o JOIN order_items oi ON oi.order_id = o.id
          WHERE o.customer_phone = ? AND oi.product_id = ? AND o.status != 'Cancelled' LIMIT 1
        `).get(phone, productId))
      : false;
    const id = `rev_${crypto.randomBytes(5).toString('hex')}`;
    db.prepare(`
      INSERT INTO product_reviews (id, product_id, author_name, rating, comment, verified_purchase, approved, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, productId, authorName, rating, comment, verified ? 1 : 0, new Date().toISOString());
    return sendJson(res, 201, { ok: true, id, verified });
  }

  // Create COD Order OR Initiate Cashfree Prepaid Order (server-side price/stock/zone validation)
  if (pathname === '/api/orders' && method === 'POST') {
    const rl = limiter.check(`order:${ip}`, 25, 60_000);
    if (!rl.allowed) return sendJson(res, 429, { error: 'Too many order attempts. Please wait a minute.' });
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const pin = String(body.pin || '').trim();
    const address = String(body.address || '').trim();
    const city = String(body.city || '').trim();
    const state = String(body.state || '').trim();
    const slot = String(body.slot || 'Next available').trim();
    const paymentMethod = String(body.paymentMethod || 'Prepaid (Cashfree)').trim();
    const idempotencyKey = String(body.idempotencyKey || `idem_${crypto.randomBytes(10).toString('hex')}`).trim();

    if (!name || phone.length !== 10 || !/^\d{6}$/.test(pin) || !address) {
      return sendJson(res, 400, { error: 'Please provide valid name, 10-digit phone, 6-digit PIN code, and delivery address.' });
    }

    const business = getSetting(db, 'business', {});
    const pmLower = paymentMethod.toLowerCase();
    const isCod = pmLower.includes('cash on delivery') || pmLower === 'cod';
    if (isCod && business.codEnabled === false) {
      return sendJson(res, 400, { error: 'Cash on delivery is currently disabled.' });
    }

    // Duplicate prevention via idempotencyKey
    const existingPay = db.prepare('SELECT order_id FROM payments WHERE idempotency_key = ?').get(idempotencyKey);
    if (existingPay) {
      const existingOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(existingPay.order_id);
      if (existingOrder) {
        return sendJson(res, 200, { order: formatOrderForClient(db, existingOrder), deduplicated: true });
      }
    }

    const quote = computeCartQuote(db, body.cart || {}, body.coupon || '', paymentMethod, pin, phone, String(body.deliveryMethodId || ''));
    if (!quote.items.length) {
      return sendJson(res, 400, { error: 'Your bag is empty or items are out of stock.' });
    }
    for (const item of quote.items) {
      if (item.requestedQty > item.availableStock) {
        return sendJson(res, 409, { error: `Only ${item.availableStock} unit(s) available for ${item.name}.` });
      }
    }
    if (quote.serviceabilityError) {
      return sendJson(res, 400, { error: quote.serviceabilityError });
    }
    if (!quote.selectedDeliveryMethod) {
      return sendJson(res, 400, { error: 'No eligible delivery method is available for this PIN code and cart.' });
    }
    if (isCod && !quote.selectedDeliveryMethod.codEligible) {
      return sendJson(res, 400, { error: `Cash on delivery is not supported for ${quote.selectedDeliveryMethod.name}.` });
    }
    if (isCod && Number(business.codMaxOrder || 0) > 0 && quote.total > Number(business.codMaxOrder)) {
      return sendJson(res, 400, { error: `Cash on delivery is limited to orders up to ₹${business.codMaxOrder}.` });
    }

    const now = new Date().toISOString();
    const orderNumber = `AM${Date.now().toString().slice(-8)}${Math.floor(10 + Math.random() * 89)}`;
    const orderId = `ord_${crypto.randomBytes(6).toString('hex')}`;
    const cfCfg = getCashfreeConfig(db);

    // For Cashfree Prepaid: check credentials BEFORE committing order if not configured and simulator disabled
    if (!isCod && !cfCfg.enabled && !cfCfg.simulatorAllowed) {
      return sendJson(res, 503, {
        code: 'CASHFREE_NOT_CONFIGURED',
        error: 'Cashfree online payment credentials are not configured yet. Please select Cash on Delivery or configure Cashfree in Admin → Administration → Integrations.'
      });
    }

    const orderRecord = runTransaction(db, () => {
      const cust = upsertCustomer(db, { name, email, phone, pin, address, city, state });
      const initialStatus = isCod ? 'Confirmed' : 'Pending Payment';
      const timeline = [{ status: initialStatus, at: now, note: isCod ? 'COD order confirmed' : 'Awaiting Cashfree payment confirmation' }];

      db.prepare(`
        INSERT INTO orders (
          id, order_number, customer_id, customer_name, customer_email, customer_phone,
          shipping_address_json, pin, slot, status, payment_method, payment_status,
          subtotal, coupon_code, coupon_discount, prepaid_discount, tax_amount, shipping_fee, handling_charge, total,
          delivery_method_id, delivery_method_name,
          tracking_note, timeline_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        orderId, orderNumber, cust.id, name, email, phone,
        JSON.stringify({ address, city, state }), pin, slot, initialStatus, paymentMethod,
        quote.subtotal, quote.couponCode, quote.couponDiscount, quote.prepaidDiscount, quote.taxAmount, quote.shippingFee, quote.handlingCharge || 0, quote.total,
        quote.selectedDeliveryMethod?.id || '', quote.selectedDeliveryMethod?.name || '',
        timeline[0].note, JSON.stringify(timeline), now, now
      );
      if (body.sessionId) {
        db.prepare("UPDATE abandoned_carts SET recovery_status = 'Recovered', updated_at = ? WHERE session_id = ?").run(now, String(body.sessionId));
      }

      const insItem = db.prepare(`
        INSERT INTO order_items (id, order_id, product_id, product_name, sku, variant_label, qty, unit_price, unit_mrp, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of quote.items) {
        insItem.run(
          `oi_${crypto.randomBytes(5).toString('hex')}`,
          orderId, item.id, item.name, item.sku, item.size, item.qty, item.price, item.mrp, item.lineTotal
        );
        // For COD, immediately allocate FEFO stock; for Cashfree prepaid, reserve or deduct upon payment verification
        // Wait: allocate FEFO immediately to prevent overselling during simultaneous checkouts, and restore if payment fails/cancels!
        allocateStockFefo(db, item.id, item.qty, orderNumber, isCod ? 'checkout_cod' : 'checkout_pending_payment');
      }

      if (quote.couponCode) {
        db.prepare('UPDATE coupons SET usage_count = usage_count + 1 WHERE code = ?').run(quote.couponCode);
      }

      db.prepare(`
        INSERT INTO payments (id, order_id, gateway, gateway_order_id, idempotency_key, amount, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `pay_${crypto.randomBytes(6).toString('hex')}`,
        orderId, isCod ? 'cod' : 'cashfree', orderNumber, idempotencyKey,
        quote.total, isCod ? 'PENDING' : 'CREATED', now, now
      );

      return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    });

    if (isCod) {
      await sendMetaCapiEvent(db, 'Purchase', orderNumber, { value: quote.total, currency: 'INR' }, { ph: phone });
      return sendJson(res, 201, { order: formatOrderForClient(db, orderRecord) });
    }

    // Create Cashfree PG order
    try {
      const origin = `${req.headers['x-forwarded-proto'] || 'http'}://${req.headers.host}`;
      const cfSession = await createCashfreeOrder(
        cfCfg,
        orderRecord,
        { id: orderRecord.customer_id, name, email, phone },
        `${origin}/#confirmation/${orderNumber}`
      );
      db.prepare('UPDATE payments SET gateway_order_id = ?, raw_payload_json = ?, updated_at = ? WHERE order_id = ?')
        .run(cfSession.gatewayOrderId, JSON.stringify(cfSession), new Date().toISOString(), orderId);
      return sendJson(res, 201, {
        order: formatOrderForClient(db, orderRecord),
        cashfree: {
          mode: cfSession.mode,
          env: cfSession.env,
          gatewayOrderId: cfSession.gatewayOrderId,
          paymentSessionId: cfSession.paymentSessionId
        }
      });
    } catch (err) {
      // Restore stock and mark payment failed
      runTransaction(db, () => {
        const items = db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(orderId);
        for (const it of items) restoreStock(db, it.product_id, it.qty, orderNumber, 'payment_init_failed', 'system');
        db.prepare("UPDATE orders SET status = 'Cancelled', payment_status = 'Failed', updated_at = ? WHERE id = ?")
          .run(new Date().toISOString(), orderId);
        db.prepare("UPDATE payments SET status = 'FAILED', updated_at = ? WHERE order_id = ?")
          .run(new Date().toISOString(), orderId);
      });
      return sendJson(res, err.status || 502, { error: err.message, code: err.code || 'CASHFREE_ERROR' });
    }
  }

  // Server-side Cashfree Payment Verification (also supports sandbox simulator when ALLOW_SANDBOX_SIMULATOR=true)
  if (pathname === '/api/payments/cashfree/verify' && method === 'POST') {
    const body = await readJsonBody(req);
    const orderNumber = String(body.orderNumber || '').trim();
    const simulateOutcome = String(body.simulateOutcome || '').trim(); // 'SUCCESS' or 'FAILED' only when simulator enabled
    if (!orderNumber) return sendJson(res, 400, { error: 'orderNumber required' });

    const order = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber);
    if (!order) return sendJson(res, 404, { error: 'Order not found' });

    // Idempotent: if already paid, return existing confirmed order without double-counting
    if (order.payment_status === 'Paid') {
      return sendJson(res, 200, { verified: true, alreadyPaid: true, order: formatOrderForClient(db, order) });
    }

    const cfCfg = getCashfreeConfig(db);
    let paid = false;
    let paymentId = '';
    let rawVerify = {};

    if (!cfCfg.enabled && cfCfg.simulatorAllowed) {
      if (simulateOutcome === 'FAILED') {
        paid = false;
      } else {
        paid = true;
        paymentId = `sim_cf_pay_${Date.now()}`;
      }
      rawVerify = { simulator: true, outcome: paid ? 'PAID' : 'FAILED' };
    } else {
      const cfRes = await verifyCashfreeOrder(cfCfg, order.order_number);
      paid = cfRes.paid && cfRes.orderAmount === order.total;
      paymentId = cfRes.paymentId;
      rawVerify = cfRes.raw;
    }

    const now = new Date().toISOString();
    const updated = runTransaction(db, () => {
      const timeline = JSON.parse(order.timeline_json || '[]');
      if (paid) {
        timeline.push({ status: 'Confirmed', at: now, note: `Cashfree payment verified (${paymentId || 'PAID'})` });
        db.prepare(`
          UPDATE orders SET status = 'Confirmed', payment_status = 'Paid', tracking_note = ?, timeline_json = ?, updated_at = ?
          WHERE id = ?
        `).run('Payment verified. Preparing farm dispatch.', JSON.stringify(timeline), now, order.id);
        db.prepare(`
          UPDATE payments SET status = 'PAID', gateway_payment_id = ?, raw_payload_json = ?, updated_at = ?
          WHERE order_id = ?
        `).run(paymentId, JSON.stringify(rawVerify), now, order.id);
      } else {
        timeline.push({ status: 'Cancelled', at: now, note: 'Payment failed or cancelled' });
        const items = db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(order.id);
        for (const it of items) {
          restoreStock(db, it.product_id, it.qty, order.order_number, 'payment_failed', 'cashfree');
        }
        db.prepare(`
          UPDATE orders SET status = 'Cancelled', payment_status = 'Failed', tracking_note = 'Payment failed', timeline_json = ?, updated_at = ?
          WHERE id = ?
        `).run(JSON.stringify(timeline), now, order.id);
        db.prepare(`UPDATE payments SET status = 'FAILED', raw_payload_json = ?, updated_at = ? WHERE order_id = ?`)
          .run(JSON.stringify(rawVerify), now, order.id);
      }
      return db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    });

    if (paid) {
      await sendMetaCapiEvent(db, 'Purchase', order.order_number, { value: order.total, currency: 'INR' }, { ph: order.customer_phone });
    }
    return sendJson(res, 200, { verified: paid, order: formatOrderForClient(db, updated) });
  }

  // Cashfree Webhook Endpoint (signature-verified & idempotent)
  if (pathname === '/api/webhooks/cashfree' && method === 'POST') {
    const rawBody = await readJsonBody(req, 2 * 1024 * 1024, true);
    const ts = req.headers['x-webhook-timestamp'] || '';
    const sig = req.headers['x-webhook-signature'] || '';
    const cfCfg = getCashfreeConfig(db);

    const sigValid = verifyCashfreeWebhookSignature(cfCfg, rawBody, ts, sig);
    if (!sigValid) {
      return sendJson(res, 401, { error: 'Invalid webhook signature' });
    }

    let payload = {};
    try { payload = JSON.parse(rawBody); } catch { return sendJson(res, 400, { error: 'Invalid JSON' }); }

    const eventType = payload.type || 'PAYMENT_EVENT';
    const orderNumber = payload?.data?.order?.order_id || '';
    const cfPaymentId = String(payload?.data?.payment?.cf_payment_id || '');
    const eventId = String(payload.event_time || '') + ':' + eventType + ':' + orderNumber + ':' + cfPaymentId;

    // Idempotency check
    const already = db.prepare("SELECT id FROM webhook_events WHERE provider = 'cashfree' AND event_id = ?").get(eventId);
    if (already) {
      return sendJson(res, 200, { ok: true, deduplicated: true });
    }

    const now = new Date().toISOString();
    runTransaction(db, () => {
      db.prepare(`
        INSERT INTO webhook_events (id, provider, event_id, event_type, signature_valid, payload_json, processed_at)
        VALUES (?, 'cashfree', ?, ?, 1, ?, ?)
      `).run(`wh_${crypto.randomBytes(6).toString('hex')}`, eventId, eventType, rawBody, now);

      const order = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber);
      if (!order) return;

      if (eventType === 'PAYMENT_SUCCESS_WEBHOOK' && order.payment_status !== 'Paid') {
        const timeline = JSON.parse(order.timeline_json || '[]');
        timeline.push({ status: 'Confirmed', at: now, note: `Cashfree webhook payment confirmed (${cfPaymentId})` });
        db.prepare(`
          UPDATE orders SET status = 'Confirmed', payment_status = 'Paid', tracking_note = 'Payment confirmed via webhook', timeline_json = ?, updated_at = ?
          WHERE id = ?
        `).run(JSON.stringify(timeline), now, order.id);
        db.prepare(`
          UPDATE payments SET status = 'PAID', gateway_payment_id = ?, raw_payload_json = ?, updated_at = ? WHERE order_id = ?
        `).run(cfPaymentId, rawBody, now, order.id);
      } else if (eventType === 'PAYMENT_FAILED_WEBHOOK' && order.payment_status === 'Pending') {
        const timeline = JSON.parse(order.timeline_json || '[]');
        timeline.push({ status: 'Cancelled', at: now, note: 'Payment failed via webhook' });
        const items = db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(order.id);
        for (const it of items) restoreStock(db, it.product_id, it.qty, order.order_number, 'webhook_payment_failed', 'cashfree');
        db.prepare(`
          UPDATE orders SET status = 'Cancelled', payment_status = 'Failed', timeline_json = ?, updated_at = ? WHERE id = ?
        `).run(JSON.stringify(timeline), now, order.id);
        db.prepare(`UPDATE payments SET status = 'FAILED', raw_payload_json = ?, updated_at = ? WHERE order_id = ?`)
          .run(rawBody, now, order.id);
      }
    });

    return sendJson(res, 200, { ok: true });
  }

  // Order lookup by phone or IDs
  if (pathname === '/api/orders' && method === 'GET') {
    const phone = String(urlObj.searchParams.get('phone') || '').replace(/\D/g, '').slice(-10);
    const idsParam = String(urlObj.searchParams.get('ids') || '').trim();
    const idList = idsParam ? idsParam.split(',').map(s => s.trim()).filter(Boolean).slice(0, 30) : [];

    let rows = [];
    if (phone.length === 10) {
      rows = db.prepare('SELECT * FROM orders WHERE customer_phone = ? ORDER BY created_at DESC LIMIT 30').all(phone);
    } else if (idList.length) {
      const ph = idList.map(() => '?').join(',');
      rows = db.prepare(`SELECT * FROM orders WHERE order_number IN (${ph}) OR id IN (${ph}) ORDER BY created_at DESC`).all(...idList, ...idList);
    }
    return sendJson(res, 200, { orders: rows.map(r => formatOrderForClient(db, r)) });
  }

  const singleOrderMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (singleOrderMatch && method === 'GET') {
    const key = decodeURIComponent(singleOrderMatch[1]);
    const row = db.prepare('SELECT * FROM orders WHERE order_number = ? OR id = ?').get(key, key);
    if (!row) return sendJson(res, 404, { error: 'Order not found' });
    return sendJson(res, 200, { order: formatOrderForClient(db, row) });
  }

  const cancelMatch = pathname.match(/^\/api\/orders\/([^/]+)\/cancel$/);
  if (cancelMatch && method === 'POST') {
    const key = decodeURIComponent(cancelMatch[1]);
    const row = db.prepare('SELECT * FROM orders WHERE order_number = ? OR id = ?').get(key, key);
    if (!row) return sendJson(res, 404, { error: 'Order not found' });
    if (!['Pending Payment', 'Confirmed', 'Processing'].includes(row.status)) {
      return sendJson(res, 400, { error: `Cannot cancel order in ${row.status} stage.` });
    }
    const now = new Date().toISOString();
    const updated = runTransaction(db, () => {
      const items = db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(row.id);
      for (const it of items) {
        restoreStock(db, it.product_id, it.qty, row.order_number, 'customer_cancelled', 'customer');
      }
      const timeline = JSON.parse(row.timeline_json || '[]');
      timeline.push({ status: 'Cancelled', at: now, note: 'Cancelled by customer' });
      db.prepare("UPDATE orders SET status = 'Cancelled', tracking_note = 'Cancelled by customer', timeline_json = ?, updated_at = ? WHERE id = ?")
        .run(JSON.stringify(timeline), now, row.id);
      return db.prepare('SELECT * FROM orders WHERE id = ?').get(row.id);
    });
    return sendJson(res, 200, { order: formatOrderForClient(db, updated) });
  }

  // B2B Wholesale RFQ Submission
  if (pathname === '/api/leads' && method === 'POST') {
    const rl = limiter.check(`lead:${ip}`, 15, 60_000);
    if (!rl.allowed) return sendJson(res, 429, { error: 'Too many enquiries. Please wait.' });
    const body = await readJsonBody(req);
    const businessName = String(body.business || '').trim();
    const contactName = String(body.contactName || '').trim();
    const productName = String(body.product || '').trim();
    const productId = String(body.productId || '').trim();
    const quantity = String(body.quantity || '').trim();
    const city = String(body.city || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const details = String(body.details || '').trim();
    const source = String(body.source || 'Website B2B Form').trim();

    if (!businessName || !productName || !quantity || !city || !email || !email.includes('@')) {
      return sendJson(res, 400, { error: 'Please fill all required wholesale enquiry fields with a valid email.' });
    }

    const id = `lead_${crypto.randomBytes(6).toString('hex')}`;
    const refCode = `RFQ${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO b2b_leads (id, ref_code, business_name, contact_name, email, phone, city, product_id, product_name, quantity, source, status, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, ?, ?)
    `).run(id, refCode, businessName, contactName, email, phone, city, productId, productName, quantity, source, details, now, now);

    await sendMetaCapiEvent(db, 'Lead', refCode, { content_name: productName }, { em: email });
    return sendJson(res, 201, {
      lead: { id, refCode, business: businessName, product: productName, quantity, city, email, status: 'New' }
    });
  }

  // Contact Us / General / Order Enquiry Submission (honeypot + rate-limited)
  if (pathname === '/api/enquiries' && method === 'POST') {
    const rl = limiter.check(`enq:${ip}`, 10, 60_000);
    if (!rl.allowed) return sendJson(res, 429, { error: 'Too many enquiries submitted. Please wait.' });
    const body = await readJsonBody(req);
    if (body.website) return sendJson(res, 201, { ok: true, refCode: 'SPAM-DROPPED' }); // silent honeypot
    const enquiryType = ['general', 'order', 'b2b'].includes(body.enquiryType) ? body.enquiryType : 'general';
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const orderNumber = String(body.orderNumber || '').trim().toUpperCase();
    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim();
    if (!name || !email.includes('@') || !subject || message.length < 6) {
      return sendJson(res, 400, { error: 'Please fill name, valid email, subject, and message.' });
    }
    const id = `enq_${crypto.randomBytes(5).toString('hex')}`;
    const refCode = `ENQ${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO enquiries (id, ref_code, enquiry_type, name, email, phone, order_number, subject, message, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)
    `).run(id, refCode, enquiryType, name, email, phone, orderNumber, subject, message, now, now);
    return sendJson(res, 201, { enquiry: { id, refCode, enquiryType, subject, status: 'Pending' } });
  }

  // Customer Return Request
  const returnMatch = pathname.match(/^\/api\/orders\/([^/]+)\/return$/);
  if (returnMatch && method === 'POST') {
    const key = decodeURIComponent(returnMatch[1]);
    const row = db.prepare('SELECT * FROM orders WHERE order_number = ? OR id = ?').get(key, key);
    if (!row) return sendJson(res, 404, { error: 'Order not found' });
    if (row.status !== 'Delivered') {
      return sendJson(res, 400, { error: 'Returns can only be requested for delivered orders.' });
    }
    const body = await readJsonBody(req);
    const reason = String(body.reason || '').trim();
    if (reason.length < 5) return sendJson(res, 400, { error: 'Please explain the return reason.' });
    const id = `ret_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO return_requests (id, order_id, order_number, customer_phone, request_type, reason, status, refund_amount, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'return', ?, 'Requested', ?, ?, ?)
    `).run(id, row.id, row.order_number, row.customer_phone, reason, row.total, now, now);
    return sendJson(res, 201, { ok: true, id });
  }

  return false;
}

module.exports = { handlePublicApi, formatOrderForClient };
