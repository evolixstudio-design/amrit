const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  getDb, runTransaction, getSetting, setSetting, getCmsMap, getAvailableStockMap, getRatingsMap,
  formatProductRow, formatB2bRow, restoreStock, logAudit
} = require('../db');
const { hashPassword, verifyPassword, signToken, getAuthStaff, hasPermission } = require('../auth');
const { limiter, getClientIp, validateImageMagicBytes, sanitizeImageUrl, slugify } = require('../security');
const { getCashfreeConfig, refundCashfreePayment } = require('../integrations/cashfree');
const {
  getShiprocketConfig, createShiprocketShipment, assignShiprocketAwb, trackShiprocketAwb, cancelShiprocketOrder
} = require('../integrations/shiprocket');
const { formatOrderForClient } = require('./public');

const UPLOADS_DIR = path.join(__dirname, '..', '..', 'public', 'uploads');

function requirePerm(staff, res, perm, sendJson) {
  if (!staff) {
    sendJson(res, 401, { error: 'Admin authentication required' });
    return false;
  }
  if (!hasPermission(staff.role, perm)) {
    sendJson(res, 403, { error: `Permission denied (${perm} required)` });
    return false;
  }
  return true;
}

function getDateCutoff(range) {
  const now = Date.now();
  if (range === '7d') return new Date(now - 7 * 86400_000).toISOString();
  if (range === '30d') return new Date(now - 30 * 86400_000).toISOString();
  if (range === '90d') return new Date(now - 90 * 86400_000).toISOString();
  return '';
}

function buildAdminDashboard(db, range = 'all') {
  const cutoff = getDateCutoff(range);
  const whereDate = cutoff ? `WHERE created_at >= '${cutoff}'` : '';
  const whereValid = cutoff
    ? `WHERE created_at >= '${cutoff}' AND status NOT IN ('Cancelled','Returned','Refunded')`
    : `WHERE status NOT IN ('Cancelled','Returned','Refunded')`;

  const stockMap = getAvailableStockMap(db);
  const ratingMap = getRatingsMap(db);
  const products = db.prepare('SELECT * FROM products ORDER BY created_at DESC, sort_order ASC').all()
    .map(r => formatProductRow(r, stockMap[r.id], ratingMap[r.id]));
  const b2b = db.prepare('SELECT * FROM b2b_products ORDER BY created_at DESC').all().map(formatB2bRow);

  const orders = db.prepare(`SELECT * FROM orders ${whereDate} ORDER BY created_at DESC`).all()
    .map(o => formatOrderForClient(db, o));
  const validOrders = orders.filter(o => !['Cancelled', 'Returned', 'Refunded'].includes(o.status));

  const revenue = validOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const netSales = validOrders.reduce((s, o) => s + Math.max(0, Number(o.subtotal || 0) - Number(o.couponDiscount || 0) - Number(o.prepaidDiscount || 0)), 0);
  const aov = validOrders.length ? Math.round(revenue / validOrders.length) : 0;

  const custStats = db.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.status != 'Cancelled') AS order_count,
      (SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.customer_id = c.id AND o.status != 'Cancelled') AS total_spent,
      (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = c.id) AS last_order_at
    FROM customers c
    ORDER BY total_spent DESC, created_at DESC
  `).all();

  const customersWithOrders = custStats.filter(c => c.order_count > 0);
  const repeatCustomers = custStats.filter(c => c.order_count >= 2);
  const repeatRate = customersWithOrders.length
    ? Math.round((repeatCustomers.length / customersWithOrders.length) * 100)
    : 0;

  // Daily sales series (up to last 14 days present or date buckets)
  const dailyRows = db.prepare(`
    SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue
    FROM orders
    ${whereValid}
    GROUP BY day
    ORDER BY day ASC
    LIMIT 30
  `).all();

  // Best-selling products
  const bestSellers = db.prepare(`
    SELECT oi.product_id, oi.product_name, oi.variant_label, SUM(oi.qty) AS units, SUM(oi.line_total) AS revenue
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    ${cutoff ? `WHERE o.created_at >= '${cutoff}' AND o.status NOT IN ('Cancelled','Returned','Refunded')` : `WHERE o.status NOT IN ('Cancelled','Returned','Refunded')`}
    GROUP BY oi.product_id
    ORDER BY revenue DESC
    LIMIT 8
  `).all();

  // Inventory batches & alerts
  const batches = db.prepare(`
    SELECT b.*, p.name AS product_name, p.sku, p.category
    FROM inventory_batches b
    JOIN products p ON p.id = b.product_id
    ORDER BY CASE WHEN b.exp_date = '' OR b.exp_date IS NULL THEN 1 ELSE 0 END, b.exp_date ASC
  `).all();
  const movements = db.prepare(`
    SELECT m.*, p.name AS product_name
    FROM stock_movements m
    JOIN products p ON p.id = m.product_id
    ORDER BY m.created_at DESC
    LIMIT 80
  `).all();

  const lowStockProducts = products.filter(p => p.status === 'published' && p.stock < 6);
  const soonIso = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  const expiringBatches = batches.filter(b => b.qty > 0 && b.exp_date && b.exp_date <= soonIso);

  const leads = db.prepare('SELECT * FROM b2b_leads ORDER BY created_at DESC').all();
  const coupons = db.prepare('SELECT * FROM coupons ORDER BY created_at DESC').all();
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 80').all();
  const staffUsers = db.prepare('SELECT id, username, email, name, role, active, last_login_at, created_at FROM staff_users ORDER BY created_at ASC').all();

  const deliveryMethods = db.prepare('SELECT * FROM delivery_methods ORDER BY sort_order ASC, created_at ASC').all()
    .map(m => ({ ...m, applicableCategories: JSON.parse(m.applicable_categories_json || '[]'), applicableProductIds: JSON.parse(m.applicable_product_ids_json || '[]'), slots: JSON.parse(m.slots_json || '[]') }));
  const enquiries = db.prepare('SELECT * FROM enquiries ORDER BY created_at DESC').all()
    .map(e => ({ ...e, communicationLog: JSON.parse(e.communication_log_json || '[]') }));
  const returnRequests = db.prepare('SELECT * FROM return_requests ORDER BY created_at DESC').all();
  const abandonedCarts = db.prepare('SELECT * FROM abandoned_carts ORDER BY updated_at DESC').all();
  const warehouses = db.prepare('SELECT * FROM warehouses ORDER BY created_at ASC').all();
  const distributors = db.prepare('SELECT * FROM distributors ORDER BY created_at DESC').all();
  const wholesaleOrders = db.prepare('SELECT * FROM wholesale_orders ORDER BY created_at DESC').all();
  const notificationTemplates = db.prepare('SELECT * FROM notification_templates ORDER BY id ASC').all();
  const payments = db.prepare('SELECT p.*, o.order_number, o.customer_name FROM payments p LEFT JOIN orders o ON o.id = p.order_id ORDER BY p.created_at DESC LIMIT 100').all();

  // Revenue by category, payment method, and delivery PIN
  const revByCatRows = db.prepare(`
    SELECT COALESCE(p.category, 'Other') AS cat, COALESCE(SUM(oi.line_total), 0) AS revenue
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    LEFT JOIN products p ON p.id = oi.product_id
    ${cutoff ? `WHERE o.created_at >= '${cutoff}' AND o.status NOT IN ('Cancelled','Returned','Refunded')` : `WHERE o.status NOT IN ('Cancelled','Returned','Refunded')`}
    GROUP BY cat ORDER BY revenue DESC
  `).all();
  const revByPayRows = db.prepare(`
    SELECT payment_method, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue
    FROM orders ${whereValid} GROUP BY payment_method ORDER BY revenue DESC
  `).all();
  const revByPinRows = db.prepare(`
    SELECT pin, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue
    FROM orders ${whereValid} GROUP BY pin ORDER BY revenue DESC LIMIT 10
  `).all();

  // Media gallery files
  const mediaFiles = [];
  for (const sub of ['assets/images', 'uploads']) {
    const dir = path.join(__dirname, '..', '..', 'public', sub);
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        if (/\.(webp|png|jpe?g|gif)$/i.test(f)) mediaFiles.push(`/${sub}/${f}`);
      }
    }
  }

  // Behavior Analytics (real events)
  const evtWhere = cutoff ? `WHERE created_at >= '${cutoff}'` : '';
  const funnelRows = db.prepare(`SELECT event_type, COUNT(*) AS cnt FROM analytics_events ${evtWhere} GROUP BY event_type`).all();
  const funnelMap = Object.fromEntries(funnelRows.map(r => [r.event_type, r.cnt]));
  const topSearches = db.prepare(`
    SELECT search_query, COUNT(*) AS cnt, MAX(results_count) AS last_results
    FROM analytics_events
    WHERE event_type IN ('search','zero_search') AND search_query != '' ${cutoff ? `AND created_at >= '${cutoff}'` : ''}
    GROUP BY lower(search_query)
    ORDER BY cnt DESC
    LIMIT 12
  `).all();
  const zeroSearches = db.prepare(`
    SELECT search_query, COUNT(*) AS cnt
    FROM analytics_events
    WHERE event_type = 'zero_search' AND search_query != '' ${cutoff ? `AND created_at >= '${cutoff}'` : ''}
    GROUP BY lower(search_query)
    ORDER BY cnt DESC
    LIMIT 10
  `).all();
  const topViewed = db.prepare(`
    SELECT e.product_id, p.name, COUNT(*) AS views
    FROM analytics_events e
    LEFT JOIN products p ON p.id = e.product_id
    WHERE e.event_type = 'product_view' AND e.product_id != '' ${cutoff ? `AND e.created_at >= '${cutoff}'` : ''}
    GROUP BY e.product_id
    ORDER BY views DESC
    LIMIT 8
  `).all();
  const categoryVisits = db.prepare(`
    SELECT category, COUNT(*) AS visits
    FROM analytics_events
    WHERE event_type = 'category_visit' AND category != '' ${cutoff ? `AND created_at >= '${cutoff}'` : ''}
    GROUP BY category
    ORDER BY visits DESC
  `).all();

  const business = getSetting(db, 'business', {});
  const integrationsRaw = getSetting(db, 'integrations', {});
  const notifications = getSetting(db, 'notifications', {});
  const cms = getCmsMap(db);

  // Mask secrets before sending to Admin UI
  const integrations = {
    ...integrationsRaw,
    cashfreeSecretKey: integrationsRaw.cashfreeSecretKey ? '••••••••' + integrationsRaw.cashfreeSecretKey.slice(-4) : '',
    cashfreeWebhookSecret: integrationsRaw.cashfreeWebhookSecret ? '••••••••' : '',
    shiprocketPassword: integrationsRaw.shiprocketPassword ? '••••••••' : '',
    metaCapiToken: integrationsRaw.metaCapiToken ? '••••••••' : '',
    cashfreeConfigured: getCashfreeConfig(db).enabled,
    shiprocketConfigured: getShiprocketConfig(db).enabled
  };

  return {
    range,
    metrics: {
      revenue,
      netSales,
      ordersCount: orders.length,
      validOrdersCount: validOrders.length,
      deliveredOrders: orders.filter(o => o.status === 'Delivered').length,
      cancelledOrders: orders.filter(o => o.status === 'Cancelled').length,
      returnsCount: returnRequests.length,
      refundsTotal: orders.filter(o => o.status === 'Refunded').reduce((s, o) => s + Number(o.total || 0), 0),
      aov,
      customerCount: custStats.length,
      repeatRate,
      pendingOrders: orders.filter(o => ['Pending Payment', 'Confirmed', 'Processing', 'Packed'].includes(o.status)).length,
      lowStockCount: lowStockProducts.length,
      expiringBatchesCount: expiringBatches.length,
      leadsCount: leads.length,
      qualifiedLeadsCount: leads.filter(l => ['Qualified', 'Sample Requested', 'Quotation Sent', 'Negotiation'].includes(l.status)).length,
      openQuotationsCount: leads.filter(l => l.status === 'Quotation Sent').length,
      openLeadsCount: leads.filter(l => !['Won', 'Lost'].includes(l.status)).length,
      pendingEnquiriesCount: enquiries.filter(e => e.status !== 'Resolved').length
    },
    dailySales: dailyRows,
    bestSellers,
    revenueByCategory: revByCatRows,
    revenueByPaymentMethod: revByPayRows,
    revenueByLocation: revByPinRows,
    lowStockProducts,
    expiringBatches,
    products,
    b2b,
    batches,
    movements,
    orders,
    customers: custStats,
    leads,
    enquiries,
    returnRequests,
    abandonedCarts,
    deliveryMethods,
    warehouses,
    distributors,
    wholesaleOrders,
    notificationTemplates,
    payments,
    mediaFiles,
    coupons,
    cms,
    settings: { business, integrations, notifications },
    analytics: {
      funnel: {
        pageViews: funnelMap.page_view || 0,
        productViews: funnelMap.product_view || 0,
        searches: (funnelMap.search || 0) + (funnelMap.zero_search || 0),
        addToCart: funnelMap.add_to_cart || 0,
        checkoutStart: funnelMap.checkout_start || 0,
        purchases: validOrders.length,
        abandonedCheckouts: Math.max(0, (funnelMap.checkout_start || 0) - validOrders.length)
      },
      topSearches,
      zeroSearches,
      topViewed,
      categoryVisits
    },
    staffUsers,
    auditLogs
  };
}

async function handleAdminApi(req, res, urlObj, { readJsonBody, sendJson, sendCsv }) {
  const pathname = urlObj.pathname;
  const method = req.method.toUpperCase();
  const db = getDb();
  const ip = getClientIp(req);

  // Check if initial setup is required (zero staff accounts)
  if (pathname === '/api/admin/me' && method === 'GET') {
    const adminCount = db.prepare('SELECT COUNT(*) AS cnt FROM staff_users').get().cnt;
    if (adminCount === 0) {
      return sendJson(res, 200, { authenticated: false, setupRequired: true });
    }
    const staff = getAuthStaff(req);
    if (!staff) return sendJson(res, 401, { authenticated: false, setupRequired: false });
    return sendJson(res, 200, {
      authenticated: true,
      setupRequired: false,
      user: { id: staff.id, username: staff.username, name: staff.name, role: staff.role }
    });
  }

  // One-time Super Admin Onboarding (ONLY works when 0 staff_users exist!)
  if (pathname === '/api/admin/setup' && method === 'POST') {
    const adminCount = db.prepare('SELECT COUNT(*) AS cnt FROM staff_users').get().cnt;
    if (adminCount > 0) {
      return sendJson(res, 403, { error: 'Initial setup already completed. Please sign in.' });
    }
    const body = await readJsonBody(req);
    const name = String(body.name || 'Store Owner').trim();
    const username = String(body.username || '').trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (username.length < 3 || !email.includes('@') || password.length < 8) {
      return sendJson(res, 400, { error: 'Username (min 3 chars), valid email, and strong password (min 8 chars) are required.' });
    }
    const now = new Date().toISOString();
    const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare(`
      INSERT INTO staff_users (id, username, email, name, role, password_hash, active, last_login_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'super_admin', ?, 1, ?, ?, ?)
    `).run(id, username, email, name, hashPassword(password), now, now, now);

    logAudit(db, { actorId: id, actorName: username, actorRole: 'super_admin', action: 'INITIAL_ADMIN_SETUP', entityType: 'staff_users', entityId: id, ip });

    const token = signToken({ kind: 'staff', id, username, name, role: 'super_admin' });
    return sendJson(res, 201, { ok: true, token, user: { id, username, name, role: 'super_admin' } }, {
      'Set-Cookie': `amrit_admin=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`
    });
  }

  // Login with brute-force protection
  if (pathname === '/api/admin/login' && method === 'POST') {
    const rl = limiter.check(`admlogin:${ip}`, 8, 15 * 60_000);
    if (!rl.allowed) {
      return sendJson(res, 429, { error: `Too many failed login attempts. Try again in ${Math.ceil(rl.retryAfterSec / 60)} min.` });
    }
    const body = await readJsonBody(req);
    const identifier = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = db.prepare('SELECT * FROM staff_users WHERE lower(username) = ? OR lower(email) = ?').get(identifier, identifier);
    if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
      return sendJson(res, 401, { error: 'Invalid credentials or inactive account' });
    }
    limiter.reset(`admlogin:${ip}`);
    const now = new Date().toISOString();
    db.prepare('UPDATE staff_users SET last_login_at = ? WHERE id = ?').run(now, user.id);
    logAudit(db, { actorId: user.id, actorName: user.username, actorRole: user.role, action: 'ADMIN_LOGIN', entityType: 'session', ip });

    const token = signToken({ kind: 'staff', id: user.id, username: user.username, name: user.name, role: user.role });
    return sendJson(res, 200, {
      ok: true,
      token,
      user: { id: user.id, username: user.username, name: user.name, role: user.role }
    }, {
      'Set-Cookie': `amrit_admin=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800`
    });
  }

  if (pathname === '/api/admin/logout' && method === 'POST') {
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': 'amrit_admin=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0'
    });
  }

  // Require authenticated staff for all remaining /api/admin/* routes
  const staff = getAuthStaff(req);
  if (!staff) {
    return sendJson(res, 401, { error: 'Admin authentication required' });
  }

  // Dashboard
  if (pathname === '/api/admin/dashboard' && method === 'GET') {
    if (!requirePerm(staff, res, 'dashboard:read', sendJson)) return;
    const range = urlObj.searchParams.get('range') || 'all';
    return sendJson(res, 200, buildAdminDashboard(db, range));
  }

  // Secure image upload (Magic-byte verified, WebP/PNG/JPEG/GIF only)
  if (pathname === '/api/admin/upload' && method === 'POST') {
    if (!requirePerm(staff, res, 'products:write', sendJson)) return;
    const body = await readJsonBody(req, 10 * 1024 * 1024);
    const m = String(body.dataUrl || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return sendJson(res, 400, { error: 'Expected base64 image data URL' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 6 * 1024 * 1024) return sendJson(res, 400, { error: 'Image must be under 6 MB' });
    const ext = validateImageMagicBytes(buf, m[1]);
    if (!ext) return sendJson(res, 400, { error: 'Invalid or unsupported image binary (PNG, JPEG, WebP, GIF only)' });

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const fileName = `amrit-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, fileName), buf);
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'UPLOAD_IMAGE', entityType: 'media', entityId: fileName, ip });
    return sendJson(res, 201, { url: `/uploads/${fileName}` });
  }

  // --- PRODUCTS CRUD ---
  if (pathname === '/api/admin/products' && method === 'POST') {
    if (!requirePerm(staff, res, 'products:write', sendJson)) return;
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    const price = Math.round(Number(body.price || 0));
    const mrp = Math.max(price, Math.round(Number(body.mrp || price)));
    if (!name || price <= 0) return sendJson(res, 400, { error: 'Product name and positive selling price are required' });

    const id = `d_${crypto.randomBytes(4).toString('hex')}`;
    const size = String(body.size || '500 g').trim();
    const slug = slugify(body.slug || `amrit-${name}-${size}-${id.slice(-3)}`);
    const sku = String(body.sku || `AMR-${id.toUpperCase()}`).trim().toUpperCase();
    const img = sanitizeImageUrl(body.img, '/assets/images/d0-front.webp');
    const backImg = sanitizeImageUrl(body.backImg, img);
    const infoImg = sanitizeImageUrl(body.infoImg, backImg);
    const status = ['published', 'draft', 'archived'].includes(body.status) ? body.status : 'published';
    const now = new Date().toISOString();
    const initialStock = Math.max(0, Math.floor(Number(body.stock ?? 20)));

    runTransaction(db, () => {
      db.prepare(`
        INSERT INTO products (
          id, slug, sku, name, category, collection, size, mrp, price, coupon_code, tag,
          subtitle, description, ingredients, allergens, storage, usage_json, why_json, aplus_json,
          img, back_img, info_img, gallery_json, variants_json, seo_title, seo_desc, accent,
          status, featured, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, slug, sku, name,
        String(body.cat || 'Fresh Dairy').trim(),
        String(body.collection || 'Core Dairy').trim(),
        size, mrp, price,
        String(body.coupon || '').trim().toUpperCase(),
        String(body.tag || 'Farm Fresh').trim(),
        String(body.subtitle || '').trim(),
        String(body.desc || '').trim(),
        String(body.ingredients || name).trim(),
        String(body.allergens || 'Contains Milk').trim(),
        String(body.store || 'Keep refrigerated and consume fresh.').trim(),
        JSON.stringify(Array.isArray(body.usage) ? body.usage : []),
        JSON.stringify(Array.isArray(body.why) ? body.why : []),
        JSON.stringify(body.aplus || {}),
        img, backImg, infoImg,
        JSON.stringify(Array.isArray(body.gallery) && body.gallery.length ? body.gallery : [img, backImg, infoImg]),
        JSON.stringify(Array.isArray(body.variants) && body.variants.length ? body.variants : [{ label: size, sku, price, mrp }]),
        String(body.seoTitle || `Amrit ${name} (${size})`).trim(),
        String(body.seoDesc || body.subtitle || body.desc || '').trim(),
        String(body.accent || '#1f6b57').trim(),
        status,
        body.featured ? 1 : 0,
        Number(body.sortOrder || 50),
        now, now
      );

      db.prepare(`
        INSERT INTO inventory_batches (id, product_id, variant_label, batch_no, warehouse, qty, mfg_date, exp_date, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `bat_${crypto.randomBytes(5).toString('hex')}`,
        id, size,
        String(body.batchNo || `B-${id.toUpperCase()}-01`),
        String(body.warehouse || 'Main Cold Room'),
        initialStock,
        body.mfgDate || now.slice(0, 10),
        body.expDate || '',
        now, now
      );

      logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'CREATE_PRODUCT', entityType: 'products', entityId: id, details: { name, sku, price }, ip });
    });

    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    return sendJson(res, 201, { product: formatProductRow(row, getAvailableStockMap(db)[id]) });
  }

  const prodMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (prodMatch) {
    const id = decodeURIComponent(prodMatch[1]);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: 'Product not found' });

    if (method === 'PUT') {
      if (!requirePerm(staff, res, 'products:write', sendJson)) return;
      const body = await readJsonBody(req);
      const name = String(body.name ?? existing.name).trim();
      const price = Math.max(1, Math.round(Number(body.price ?? existing.price)));
      const mrp = Math.max(price, Math.round(Number(body.mrp ?? existing.mrp)));
      const size = String(body.size ?? existing.size).trim();
      const img = sanitizeImageUrl(body.img ?? existing.img, existing.img);
      const backImg = sanitizeImageUrl(body.backImg ?? existing.back_img, img);
      const infoImg = sanitizeImageUrl(body.infoImg ?? existing.info_img, backImg);
      const status = ['published', 'draft', 'archived'].includes(body.status) ? body.status : existing.status;
      const now = new Date().toISOString();

      db.prepare(`
        UPDATE products SET
          name = ?, category = ?, collection = ?, size = ?, mrp = ?, price = ?,
          coupon_code = ?, tag = ?, subtitle = ?, description = ?, ingredients = ?,
          allergens = ?, storage = ?, usage_json = ?, why_json = ?, aplus_json = ?,
          img = ?, back_img = ?, info_img = ?, gallery_json = ?, variants_json = ?,
          seo_title = ?, seo_desc = ?, status = ?, featured = ?, sort_order = ?, updated_at = ?
        WHERE id = ?
      `).run(
        name,
        String(body.cat ?? existing.category).trim(),
        String(body.collection ?? existing.collection).trim(),
        size, mrp, price,
        String(body.coupon ?? existing.coupon_code).trim().toUpperCase(),
        String(body.tag ?? existing.tag).trim(),
        String(body.subtitle ?? existing.subtitle).trim(),
        String(body.desc ?? existing.description).trim(),
        String(body.ingredients ?? existing.ingredients).trim(),
        String(body.allergens ?? existing.allergens).trim(),
        String(body.store ?? existing.storage).trim(),
        body.usage ? JSON.stringify(body.usage) : existing.usage_json,
        body.why ? JSON.stringify(body.why) : existing.why_json,
        body.aplus ? JSON.stringify(body.aplus) : existing.aplus_json,
        img, backImg, infoImg,
        body.gallery ? JSON.stringify(body.gallery) : existing.gallery_json,
        body.variants ? JSON.stringify(body.variants) : existing.variants_json,
        String(body.seoTitle ?? existing.seo_title).trim(),
        String(body.seoDesc ?? existing.seo_desc).trim(),
        status,
        body.featured !== undefined ? (body.featured ? 1 : 0) : existing.featured,
        body.sortOrder !== undefined ? Number(body.sortOrder) : existing.sort_order,
        now, id
      );
      logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'UPDATE_PRODUCT', entityType: 'products', entityId: id, details: { price, status }, ip });
      const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      return sendJson(res, 200, { product: formatProductRow(updated, getAvailableStockMap(db)[id]) });
    }

    if (method === 'DELETE') {
      if (!requirePerm(staff, res, 'products:write', sendJson)) return;
      // Archive instead of hard deleting if referenced in orders; hard delete if never ordered
      const hasOrders = db.prepare('SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1').get(id);
      if (hasOrders) {
        db.prepare("UPDATE products SET status = 'archived', updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
      } else {
        db.prepare('DELETE FROM products WHERE id = ?').run(id);
      }
      logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'ARCHIVE_OR_DELETE_PRODUCT', entityType: 'products', entityId: id, ip });
      return sendJson(res, 200, { ok: true, archived: Boolean(hasOrders) });
    }
  }

  // Bulk Product Status / Import
  if (pathname === '/api/admin/products/bulk' && method === 'POST') {
    if (!requirePerm(staff, res, 'products:write', sendJson)) return;
    const body = await readJsonBody(req);
    const ids = Array.isArray(body.ids) ? body.ids : [];
    const status = ['published', 'draft', 'archived'].includes(body.status) ? body.status : null;
    if (!ids.length || !status) return sendJson(res, 400, { error: 'Product IDs and valid status required' });
    const now = new Date().toISOString();
    const stmt = db.prepare('UPDATE products SET status = ?, updated_at = ? WHERE id = ?');
    runTransaction(db, () => {
      for (const id of ids) stmt.run(status, now, id);
    });
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'BULK_PRODUCT_STATUS', entityType: 'products', details: { ids, status }, ip });
    return sendJson(res, 200, { ok: true, updated: ids.length });
  }

  if (pathname === '/api/admin/products/import' && method === 'POST') {
    if (!requirePerm(staff, res, 'products:write', sendJson)) return;
    const body = await readJsonBody(req);
    const rows = Array.isArray(body.rows) ? body.rows : [];
    if (!rows.length) return sendJson(res, 400, { error: 'No product rows provided' });
    const now = new Date().toISOString();
    let count = 0;
    runTransaction(db, () => {
      for (const r of rows) {
        const name = String(r.name || '').trim();
        const price = Math.round(Number(r.price || 0));
        if (!name || price <= 0) continue;
        const id = `d_${crypto.randomBytes(4).toString('hex')}`;
        const size = String(r.size || '500 g').trim();
        const sku = String(r.sku || `AMR-${id.toUpperCase()}`).trim().toUpperCase();
        db.prepare(`
          INSERT OR IGNORE INTO products (id, slug, sku, name, category, size, mrp, price, coupon_code, tag, subtitle, img, status, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '/assets/images/d0-front.webp', 'draft', ?, ?)
        `).run(id, slugify(`${name}-${size}-${id.slice(-3)}`), sku, name, String(r.cat || 'Fresh Dairy'), size, Math.max(price, Number(r.mrp || price)), price, String(r.coupon || ''), String(r.tag || ''), String(r.subtitle || ''), now, now);
        db.prepare(`
          INSERT INTO inventory_batches (id, product_id, variant_label, batch_no, warehouse, qty, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'Main Cold Room', ?, ?, ?)
        `).run(`bat_${crypto.randomBytes(5).toString('hex')}`, id, size, `IMP-${id.slice(-4)}`, Math.max(0, Number(r.stock || 0)), now, now);
        count++;
      }
    });
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'BULK_IMPORT_PRODUCTS', entityType: 'products', details: { count }, ip });
    return sendJson(res, 201, { imported: count });
  }

  // --- INVENTORY & BATCHES ---
  if (pathname === '/api/admin/inventory/batches' && method === 'POST') {
    if (!requirePerm(staff, res, 'inventory:write', sendJson)) return;
    const body = await readJsonBody(req);
    const productId = String(body.productId || '').trim();
    const qty = Math.floor(Number(body.qty || 0));
    const batchNo = String(body.batchNo || `B-${Date.now().toString().slice(-5)}`).trim();
    if (!productId || qty <= 0) return sendJson(res, 400, { error: 'Product and positive quantity required' });
    const prod = db.prepare('SELECT id, size FROM products WHERE id = ?').get(productId);
    if (!prod) return sendJson(res, 404, { error: 'Product not found' });

    const now = new Date().toISOString();
    const batchId = `bat_${crypto.randomBytes(5).toString('hex')}`;
    runTransaction(db, () => {
      db.prepare(`
        INSERT INTO inventory_batches (id, product_id, variant_label, batch_no, warehouse, qty, low_stock_threshold, mfg_date, exp_date, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        batchId, productId, String(body.variantLabel || prod.size), batchNo,
        String(body.warehouse || 'Main Cold Room'), qty,
        Math.max(1, Number(body.lowStockThreshold || 6)),
        String(body.mfgDate || now.slice(0, 10)),
        String(body.expDate || ''),
        now, now
      );
      db.prepare(`
        INSERT INTO stock_movements (id, product_id, batch_id, delta, reason, ref_id, actor, created_at)
        VALUES (?, ?, ?, ?, 'batch_received', ?, ?, ?)
      `).run(`mov_${crypto.randomBytes(5).toString('hex')}`, productId, batchId, qty, batchNo, staff.username, now);
    });
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'ADD_INVENTORY_BATCH', entityType: 'inventory', entityId: batchId, details: { productId, qty, batchNo }, ip });
    return sendJson(res, 201, { ok: true, batchId });
  }

  const batchMatch = pathname.match(/^\/api\/admin\/inventory\/batches\/([^/]+)$/);
  if (batchMatch && method === 'PATCH') {
    if (!requirePerm(staff, res, 'inventory:write', sendJson)) return;
    const batchId = decodeURIComponent(batchMatch[1]);
    const batch = db.prepare('SELECT * FROM inventory_batches WHERE id = ?').get(batchId);
    if (!batch) return sendJson(res, 404, { error: 'Batch not found' });
    const body = await readJsonBody(req);
    const delta = Math.floor(Number(body.delta || 0));
    const damagedDelta = Math.max(0, Math.floor(Number(body.damagedDelta || 0)));
    const reason = String(body.reason || 'manual_adjustment').trim();
    const now = new Date().toISOString();

    const newQty = Math.max(0, batch.qty + delta - damagedDelta);
    const newDamaged = batch.damaged_qty + damagedDelta;
    const netDelta = newQty - batch.qty;

    runTransaction(db, () => {
      db.prepare('UPDATE inventory_batches SET qty = ?, damaged_qty = ?, updated_at = ? WHERE id = ?')
        .run(newQty, newDamaged, now, batchId);
      if (netDelta !== 0) {
        db.prepare(`
          INSERT INTO stock_movements (id, product_id, batch_id, delta, reason, ref_id, actor, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(`mov_${crypto.randomBytes(5).toString('hex')}`, batch.product_id, batchId, netDelta, reason, batch.batch_no, staff.username, now);
      }
    });
    return sendJson(res, 200, { ok: true, qty: newQty, damagedQty: newDamaged });
  }

  const prodStockMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)\/stock$/);
  if (prodStockMatch && method === 'PATCH') {
    if (!requirePerm(staff, res, 'inventory:write', sendJson)) return;
    const productId = decodeURIComponent(prodStockMatch[1]);
    const body = await readJsonBody(req);
    const delta = Math.floor(Number(body.delta || 0));
    const now = new Date().toISOString();
    let batch = db.prepare('SELECT * FROM inventory_batches WHERE product_id = ? ORDER BY created_at DESC LIMIT 1').get(productId);
    if (!batch) {
      const prod = db.prepare('SELECT size FROM products WHERE id = ?').get(productId);
      if (!prod) return sendJson(res, 404, { error: 'Product not found' });
      const bid = `bat_${crypto.randomBytes(5).toString('hex')}`;
      db.prepare('INSERT INTO inventory_batches (id, product_id, variant_label, batch_no, qty, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(bid, productId, prod.size, `ADJ-${Date.now().toString().slice(-4)}`, Math.max(0, delta), now, now);
    } else {
      const nextQty = Math.max(0, batch.qty + delta);
      runTransaction(db, () => {
        db.prepare('UPDATE inventory_batches SET qty = ?, updated_at = ? WHERE id = ?').run(nextQty, now, batch.id);
        db.prepare('INSERT INTO stock_movements (id, product_id, batch_id, delta, reason, ref_id, actor, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(`mov_${crypto.randomBytes(5).toString('hex')}`, productId, batch.id, nextQty - batch.qty, String(body.reason || 'quick_adjust'), batch.batch_no, staff.username, now);
      });
    }
    return sendJson(res, 200, { ok: true });
  }

  // --- B2B PRODUCTS CRUD ---
  if (pathname === '/api/admin/b2b' && method === 'POST') {
    if (!requirePerm(staff, res, 'products:write', sendJson)) return;
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    if (!name) return sendJson(res, 400, { error: 'B2B product name is required' });
    const id = `b_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    const img = sanitizeImageUrl(body.img, '/assets/images/b0-front.webp');
    const backImg = sanitizeImageUrl(body.backImg, img);
    const infoImg = sanitizeImageUrl(body.infoImg, backImg);
    db.prepare(`
      INSERT INTO b2b_products (id, slug, sku, name, category, packs, moq, buyer, use_text, subtitle, store_text, benefits_json, specs_json, img, back_img, info_img, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, slugify(`b2b-${name}-${id.slice(-3)}`), `B2B-${id.toUpperCase()}`, name,
      String(body.cat || 'Farm Inputs'), String(body.packs || '25 kg'), String(body.moq || 'On request'),
      String(body.buyer || 'Nurseries and commercial buyers'), String(body.use || ''),
      String(body.subtitle || ''), String(body.store || 'Keep dry and covered.'),
      JSON.stringify(Array.isArray(body.benefits) ? body.benefits : []),
      JSON.stringify(body.specs || { packFormat: body.packs || '25 kg', moq: body.moq || 'On request' }),
      img, backImg, infoImg,
      ['published', 'draft', 'archived'].includes(body.status) ? body.status : 'published',
      now, now
    );
    return sendJson(res, 201, { item: formatB2bRow(db.prepare('SELECT * FROM b2b_products WHERE id = ?').get(id)) });
  }

  const b2bMatch = pathname.match(/^\/api\/admin\/b2b\/([^/]+)$/);
  if (b2bMatch) {
    const id = decodeURIComponent(b2bMatch[1]);
    const existing = db.prepare('SELECT * FROM b2b_products WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: 'B2B item not found' });
    if (method === 'PUT') {
      if (!requirePerm(staff, res, 'products:write', sendJson)) return;
      const body = await readJsonBody(req);
      const img = sanitizeImageUrl(body.img ?? existing.img, existing.img);
      db.prepare(`
        UPDATE b2b_products SET name = ?, category = ?, packs = ?, moq = ?, buyer = ?, use_text = ?, img = ?, status = ?, updated_at = ? WHERE id = ?
      `).run(
        String(body.name ?? existing.name), String(body.cat ?? existing.category),
        String(body.packs ?? existing.packs), String(body.moq ?? existing.moq),
        String(body.buyer ?? existing.buyer), String(body.use ?? existing.use_text),
        img, body.status || existing.status, new Date().toISOString(), id
      );
      return sendJson(res, 200, { item: formatB2bRow(db.prepare('SELECT * FROM b2b_products WHERE id = ?').get(id)) });
    }
    if (method === 'DELETE') {
      if (!requirePerm(staff, res, 'products:write', sendJson)) return;
      db.prepare('DELETE FROM b2b_products WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true });
    }
  }

  // --- ORDERS MANAGEMENT + SHIPROCKET + REFUNDS ---
  const orderMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
  if (orderMatch && method === 'PATCH') {
    if (!requirePerm(staff, res, 'orders:write', sendJson)) return;
    const key = decodeURIComponent(orderMatch[1]);
    const order = db.prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?').get(key, key);
    if (!order) return sendJson(res, 404, { error: 'Order not found' });
    const body = await readJsonBody(req);
    const validStatuses = ['Pending Payment', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Returned', 'Refunded'];
    const nextStatus = body.status ? String(body.status) : order.status;
    if (!validStatuses.includes(nextStatus)) return sendJson(res, 400, { error: 'Invalid order status' });

    const now = new Date().toISOString();
    const updated = runTransaction(db, () => {
      const restockStatuses = ['Cancelled', 'Returned', 'Refunded'];
      const wasRestocked = restockStatuses.includes(order.status);
      const willRestock = restockStatuses.includes(nextStatus);
      if (!wasRestocked && willRestock) {
        const items = db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(order.id);
        for (const it of items) restoreStock(db, it.product_id, it.qty, order.order_number, `order_${nextStatus.toLowerCase()}`, staff.username);
      }

      const timeline = JSON.parse(order.timeline_json || '[]');
      const note = body.trackingNote !== undefined ? String(body.trackingNote).trim() : order.tracking_note;
      if (nextStatus !== order.status || (body.trackingNote && body.trackingNote !== order.tracking_note)) {
        timeline.push({ status: nextStatus, at: now, note: note || `Updated to ${nextStatus} by ${staff.username}` });
      }

      db.prepare(`
        UPDATE orders SET status = ?, payment_status = ?, tracking_note = ?, internal_notes = ?, courier_name = ?, awb_code = ?, timeline_json = ?, updated_at = ?
        WHERE id = ?
      `).run(
        nextStatus,
        body.paymentStatus || order.payment_status,
        note,
        body.internalNotes !== undefined ? String(body.internalNotes) : order.internal_notes,
        body.courierName !== undefined ? String(body.courierName) : order.courier_name,
        body.awbCode !== undefined ? String(body.awbCode) : order.awb_code,
        JSON.stringify(timeline), now, order.id
      );
      logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'UPDATE_ORDER', entityType: 'orders', entityId: order.order_number, details: { from: order.status, to: nextStatus }, ip });
      return db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    });
    return sendJson(res, 200, { order: formatOrderForClient(db, updated) });
  }

  if (pathname === '/api/admin/orders/bulk' && method === 'POST') {
    if (!requirePerm(staff, res, 'orders:write', sendJson)) return;
    const body = await readJsonBody(req);
    const ids = Array.isArray(body.ids) ? body.ids : [];
    const status = String(body.status || '');
    const valid = ['Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered'];
    if (!ids.length || !valid.includes(status)) return sendJson(res, 400, { error: 'Order IDs and valid status required' });
    const now = new Date().toISOString();
    runTransaction(db, () => {
      for (const id of ids) {
        const ord = db.prepare('SELECT id, timeline_json FROM orders WHERE id = ? OR order_number = ?').get(id, id);
        if (!ord) continue;
        const tl = JSON.parse(ord.timeline_json || '[]');
        tl.push({ status, at: now, note: `Bulk updated by ${staff.username}` });
        db.prepare('UPDATE orders SET status = ?, timeline_json = ?, updated_at = ? WHERE id = ?').run(status, JSON.stringify(tl), now, ord.id);
      }
    });
    return sendJson(res, 200, { ok: true, count: ids.length });
  }

  // Order Refund (Cashfree or manual)
  const refundMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/refund$/);
  if (refundMatch && method === 'POST') {
    if (!requirePerm(staff, res, 'orders:refund', sendJson)) return;
    const key = decodeURIComponent(refundMatch[1]);
    const order = db.prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?').get(key, key);
    if (!order) return sendJson(res, 404, { error: 'Order not found' });
    const pay = db.prepare("SELECT * FROM payments WHERE order_id = ? AND status = 'PAID' ORDER BY created_at DESC LIMIT 1").get(order.id);

    let cfRefund = null;
    if (pay && pay.gateway === 'cashfree') {
      const cfCfg = getCashfreeConfig(db);
      cfRefund = await refundCashfreePayment(cfCfg, pay.gateway_order_id, order.total, `REF-${order.order_number}`);
    }
    const now = new Date().toISOString();
    runTransaction(db, () => {
      const tl = JSON.parse(order.timeline_json || '[]');
      tl.push({ status: 'Refunded', at: now, note: `Refund processed by ${staff.username}` });
      db.prepare("UPDATE orders SET status = 'Refunded', payment_status = 'Refunded', timeline_json = ?, updated_at = ? WHERE id = ?")
        .run(JSON.stringify(tl), now, order.id);
      if (pay) db.prepare("UPDATE payments SET status = 'REFUNDED', updated_at = ? WHERE id = ?").run(now, pay.id);
      logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'REFUND_ORDER', entityType: 'orders', entityId: order.order_number, details: { amount: order.total, cfRefund }, ip });
    });
    return sendJson(res, 200, { ok: true, cfRefund });
  }

  // Shiprocket Actions for an Order
  const srCreateMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/shiprocket$/);
  if (srCreateMatch && method === 'POST') {
    if (!requirePerm(staff, res, 'orders:write', sendJson)) return;
    const key = decodeURIComponent(srCreateMatch[1]);
    const order = db.prepare('SELECT * FROM orders WHERE id = ? OR order_number = ?').get(key, key);
    if (!order) return sendJson(res, 404, { error: 'Order not found' });
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    const body = await readJsonBody(req);
    const action = body.action || 'create';

    if (action === 'create') {
      const srRes = await createShiprocketShipment(db, order, items);
      const now = new Date().toISOString();
      db.prepare('UPDATE orders SET shiprocket_order_id = ?, shiprocket_shipment_id = ?, updated_at = ? WHERE id = ?')
        .run(String(srRes.order_id || ''), String(srRes.shipment_id || ''), now, order.id);
      return sendJson(res, 200, { ok: true, shiprocket: srRes });
    }
    if (action === 'awb') {
      if (!order.shiprocket_shipment_id) return sendJson(res, 400, { error: 'Create Shiprocket order first' });
      const awbRes = await assignShiprocketAwb(db, order.shiprocket_shipment_id, body.courierId || '');
      const awbCode = awbRes?.response?.data?.awb_code || '';
      const courier = awbRes?.response?.data?.courier_name || '';
      db.prepare("UPDATE orders SET awb_code = ?, courier_name = ?, status = 'Shipped', updated_at = ? WHERE id = ?")
        .run(awbCode, courier, new Date().toISOString(), order.id);
      return sendJson(res, 200, { ok: true, awbRes });
    }
    if (action === 'track') {
      if (!order.awb_code) return sendJson(res, 400, { error: 'No AWB code assigned yet' });
      const trRes = await trackShiprocketAwb(db, order.awb_code);
      return sendJson(res, 200, { ok: true, tracking: trRes });
    }
    if (action === 'cancel') {
      if (!order.shiprocket_order_id) return sendJson(res, 400, { error: 'No Shiprocket order ID' });
      const cRes = await cancelShiprocketOrder(db, order.shiprocket_order_id);
      return sendJson(res, 200, { ok: true, cancelled: cRes });
    }
  }

  // --- B2B CRM ---
  const leadMatch = pathname.match(/^\/api\/admin\/leads\/([^/]+)$/);
  if (leadMatch && method === 'PATCH') {
    if (!requirePerm(staff, res, 'b2b:write', sendJson)) return;
    const id = decodeURIComponent(leadMatch[1]);
    const lead = db.prepare('SELECT * FROM b2b_leads WHERE id = ?').get(id);
    if (!lead) return sendJson(res, 404, { error: 'Lead not found' });
    const body = await readJsonBody(req);
    const valid = ['New', 'Contacted', 'Qualified', 'Sample Requested', 'Quotation Sent', 'Negotiation', 'Won', 'Lost'];
    const status = body.status || lead.status;
    if (!valid.includes(status)) return sendJson(res, 400, { error: 'Invalid lead pipeline stage' });
    db.prepare(`
      UPDATE b2b_leads SET status = ?, assigned_to = ?, follow_up_date = ?, quote_amount = ?, quote_notes = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(
      status,
      body.assignedTo !== undefined ? String(body.assignedTo) : lead.assigned_to,
      body.followUpDate !== undefined ? String(body.followUpDate) : lead.follow_up_date,
      body.quoteAmount !== undefined ? Number(body.quoteAmount) : lead.quote_amount,
      body.quoteNotes !== undefined ? String(body.quoteNotes) : lead.quote_notes,
      body.notes !== undefined ? String(body.notes) : lead.notes,
      new Date().toISOString(),
      id
    );
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'UPDATE_B2B_LEAD', entityType: 'b2b_leads', entityId: lead.ref_code, details: { status }, ip });
    return sendJson(res, 200, { lead: db.prepare('SELECT * FROM b2b_leads WHERE id = ?').get(id) });
  }

  // --- COUPONS ---
  if (pathname === '/api/admin/coupons' && method === 'POST') {
    if (!requirePerm(staff, res, 'marketing:write', sendJson)) return;
    const body = await readJsonBody(req);
    const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const value = Math.floor(Number(body.value || 0));
    if (!code || value <= 0) return sendJson(res, 400, { error: 'Code and positive discount value required' });
    if (db.prepare('SELECT 1 FROM coupons WHERE code = ?').get(code)) {
      return sendJson(res, 409, { error: `Coupon ${code} already exists` });
    }
    db.prepare(`
      INSERT INTO coupons (code, type, value, scope, scope_value, min_order, max_discount, usage_limit, expires_at, label, active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      code,
      body.type === 'flat' ? 'flat' : 'percent',
      value,
      ['all', 'category', 'product', 'first_order'].includes(body.scope) ? body.scope : 'all',
      String(body.scopeValue || ''),
      Math.max(0, Number(body.minOrder || 0)),
      Math.max(0, Number(body.maxDiscount || 0)),
      Math.max(0, Number(body.usageLimit || 0)),
      String(body.expiresAt || ''),
      String(body.label || `${value}${body.type === 'flat' ? ' ₹' : '%'} off`),
      body.active !== false ? 1 : 0,
      new Date().toISOString()
    );
    return sendJson(res, 201, { coupon: db.prepare('SELECT * FROM coupons WHERE code = ?').get(code) });
  }

  const couponMatch = pathname.match(/^\/api\/admin\/coupons\/([^/]+)$/);
  if (couponMatch) {
    const code = decodeURIComponent(couponMatch[1]).toUpperCase();
    const existing = db.prepare('SELECT * FROM coupons WHERE code = ?').get(code);
    if (!existing) return sendJson(res, 404, { error: 'Coupon not found' });
    if (method === 'PUT') {
      if (!requirePerm(staff, res, 'marketing:write', sendJson)) return;
      const body = await readJsonBody(req);
      db.prepare(`
        UPDATE coupons SET active = ?, value = ?, min_order = ?, usage_limit = ?, expires_at = ?, label = ? WHERE code = ?
      `).run(
        body.active !== undefined ? (body.active ? 1 : 0) : existing.active,
        body.value !== undefined ? Number(body.value) : existing.value,
        body.minOrder !== undefined ? Number(body.minOrder) : existing.min_order,
        body.usageLimit !== undefined ? Number(body.usageLimit) : existing.usage_limit,
        body.expiresAt !== undefined ? String(body.expiresAt) : existing.expires_at,
        body.label !== undefined ? String(body.label) : existing.label,
        code
      );
      return sendJson(res, 200, { coupon: db.prepare('SELECT * FROM coupons WHERE code = ?').get(code) });
    }
    if (method === 'DELETE') {
      if (!requirePerm(staff, res, 'marketing:write', sendJson)) return;
      db.prepare('DELETE FROM coupons WHERE code = ?').run(code);
      return sendJson(res, 200, { ok: true });
    }
  }

  // --- WEBSITE CMS ---
  if (pathname === '/api/admin/cms' && method === 'PUT') {
    if (!requirePerm(staff, res, 'cms:write', sendJson)) return;
    const body = await readJsonBody(req);
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO cms_content (key, value_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
    `);
    runTransaction(db, () => {
      for (const [k, v] of Object.entries(body)) {
        stmt.run(k, JSON.stringify(v), now);
      }
    });
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'UPDATE_CMS', entityType: 'cms_content', details: { keys: Object.keys(body) }, ip });
    return sendJson(res, 200, { cms: getCmsMap(db) });
  }

  // --- STAFF ACCOUNTS & RBAC ---
  if (pathname === '/api/admin/staff' && method === 'POST') {
    if (!requirePerm(staff, res, '*', sendJson)) return;
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const role = ['super_admin', 'manager', 'support', 'warehouse'].includes(body.role) ? body.role : 'support';
    const password = String(body.password || '');
    if (username.length < 3 || !email.includes('@') || !name || password.length < 8) {
      return sendJson(res, 400, { error: 'Valid username, email, name, and password (min 8 chars) required' });
    }
    const id = `usr_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO staff_users (id, username, email, name, role, password_hash, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, username, email, name, role, hashPassword(password), now, now);
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'CREATE_STAFF', entityType: 'staff_users', entityId: id, details: { username, role }, ip });
    return sendJson(res, 201, { ok: true, id });
  }

  const staffMatch = pathname.match(/^\/api\/admin\/staff\/([^/]+)$/);
  if (staffMatch && method === 'PATCH') {
    if (!requirePerm(staff, res, '*', sendJson)) return;
    const id = decodeURIComponent(staffMatch[1]);
    if (id === staff.id && body?.active === false) {
      return sendJson(res, 400, { error: 'You cannot deactivate your own active session' });
    }
    const body = await readJsonBody(req);
    const target = db.prepare('SELECT * FROM staff_users WHERE id = ?').get(id);
    if (!target) return sendJson(res, 404, { error: 'Staff member not found' });
    db.prepare('UPDATE staff_users SET role = ?, active = ?, updated_at = ? WHERE id = ?')
      .run(body.role || target.role, body.active !== undefined ? (body.active ? 1 : 0) : target.active, new Date().toISOString(), id);
    return sendJson(res, 200, { ok: true });
  }

  // --- SETTINGS & INTEGRATIONS & PASSWORD ---
  if (pathname === '/api/admin/settings' && method === 'PUT') {
    if (!requirePerm(staff, res, 'settings:read', sendJson)) return;
    const body = await readJsonBody(req);
    if (body.business) {
      const cur = getSetting(db, 'business', {});
      setSetting(db, 'business', { ...cur, ...body.business });
    }
    if (body.integrations) {
      if (!hasPermission(staff.role, '*')) return sendJson(res, 403, { error: 'Super Admin required for integration keys' });
      const cur = getSetting(db, 'integrations', {});
      const next = { ...cur };
      for (const [k, v] of Object.entries(body.integrations)) {
        if (typeof v === 'string' && v.startsWith('••••')) continue; // keep existing secret if masked placeholder
        next[k] = v;
      }
      setSetting(db, 'integrations', next);
    }
    if (body.notifications) {
      const cur = getSetting(db, 'notifications', {});
      setSetting(db, 'notifications', { ...cur, ...body.notifications });
    }
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'UPDATE_SETTINGS', entityType: 'settings', details: { sections: Object.keys(body) }, ip });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/admin/password' && method === 'POST') {
    const body = await readJsonBody(req);
    const curUser = db.prepare('SELECT * FROM staff_users WHERE id = ?').get(staff.id);
    if (!curUser || !verifyPassword(body.currentPassword || '', curUser.password_hash)) {
      return sendJson(res, 400, { error: 'Current password is incorrect' });
    }
    if (String(body.newPassword || '').length < 8) {
      return sendJson(res, 400, { error: 'New password must be at least 8 characters' });
    }
    db.prepare('UPDATE staff_users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(hashPassword(body.newPassword), new Date().toISOString(), staff.id);
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'CHANGE_PASSWORD', entityType: 'staff_users', entityId: staff.id, ip });
    return sendJson(res, 200, { ok: true });
  }

  // --- DATABASE BACKUP & RESTORE + CSV EXPORTS ---
  if (pathname === '/api/admin/backup' && method === 'GET') {
    if (!requirePerm(staff, res, '*', sendJson)) return;
    const dump = {
      exportedAt: new Date().toISOString(),
      products: db.prepare('SELECT * FROM products').all(),
      b2b_products: db.prepare('SELECT * FROM b2b_products').all(),
      inventory_batches: db.prepare('SELECT * FROM inventory_batches').all(),
      coupons: db.prepare('SELECT * FROM coupons').all(),
      customers: db.prepare('SELECT id, name, email, phone, segment, notes, created_at, updated_at FROM customers').all(),
      orders: db.prepare('SELECT * FROM orders').all(),
      order_items: db.prepare('SELECT * FROM order_items').all(),
      b2b_leads: db.prepare('SELECT * FROM b2b_leads').all(),
      cms_content: db.prepare('SELECT * FROM cms_content').all(),
      settings: db.prepare('SELECT * FROM settings').all()
    };
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="amrit-backup-${new Date().toISOString().slice(0, 10)}.json"`
    });
    return res.end(JSON.stringify(dump, null, 2));
  }

  if (pathname === '/api/admin/restore' && method === 'POST') {
    if (!requirePerm(staff, res, '*', sendJson)) return;
    const body = await readJsonBody(req, 15 * 1024 * 1024);
    if (!Array.isArray(body.products) || !Array.isArray(body.coupons)) {
      return sendJson(res, 400, { error: 'Invalid backup snapshot structure' });
    }
    const now = new Date().toISOString();
    runTransaction(db, () => {
      for (const c of (body.cms_content || [])) {
        db.prepare('INSERT INTO cms_content (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at')
          .run(c.key, c.value_json, now);
      }
      for (const c of (body.coupons || [])) {
        db.prepare('INSERT OR REPLACE INTO coupons (code, type, value, scope, scope_value, min_order, max_discount, usage_limit, usage_count, starts_at, expires_at, label, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(c.code, c.type, c.value, c.scope || 'all', c.scope_value || '', c.min_order || 0, c.max_discount || 0, c.usage_limit || 0, c.usage_count || 0, c.starts_at || '', c.expires_at || '', c.label || '', c.active ?? 1, c.created_at || now);
      }
    });
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'RESTORE_BACKUP_CMS_COUPONS', entityType: 'database', ip });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/admin/export/orders.csv' && method === 'GET') {
    if (!requirePerm(staff, res, 'orders:read', sendJson)) return;
    const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all().map(o => formatOrderForClient(db, o));
    const rows = [
      ['Order Number', 'Date', 'Customer', 'Phone', 'PIN', 'Items', 'Subtotal', 'Coupon', 'Discount', 'Shipping', 'Total', 'Payment Method', 'Payment Status', 'Order Status', 'AWB'],
      ...orders.map(o => [
        o.orderNumber, o.date, o.customer.name, o.customer.phone, o.customer.pin,
        o.itemsList.map(i => `${i.name} (${i.size}) x${i.qty}`).join('; '),
        o.subtotal, o.coupon, o.couponDiscount + o.prepaidDiscount, o.shippingFee, o.total,
        o.paymentMethod, o.paymentStatus, o.status, o.awbCode
      ])
    ];
    return sendCsv(res, 'amrit-orders.csv', rows);
  }

  if (pathname === '/api/admin/export/products.csv' && method === 'GET') {
    if (!requirePerm(staff, res, 'products:read', sendJson)) return;
    const stockMap = getAvailableStockMap(db);
    const prods = db.prepare('SELECT * FROM products ORDER BY sort_order ASC').all().map(r => formatProductRow(r, stockMap[r.id]));
    const rows = [
      ['ID', 'SKU', 'Name', 'Category', 'Size', 'MRP', 'Price', 'Stock', 'Coupon', 'Tag', 'Status'],
      ...prods.map(p => [p.id, p.sku, p.name, p.cat, p.size, p.mrp, p.price, p.stock, p.coupon, p.tag, p.status])
    ];
    return sendCsv(res, 'amrit-products.csv', rows);
  }

  // --- DELIVERY METHODS CRUD ---
  if (pathname === '/api/admin/delivery-methods' && method === 'POST') {
    if (!requirePerm(staff, res, 'orders:write', sendJson)) return;
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    if (!name) return sendJson(res, 400, { error: 'Delivery method name required' });
    const id = `dm_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    const validTypes = ['local', 'standard', 'express', 'pickup', 'scheduled', 'b2b_freight', 'free', 'shiprocket'];
    const mType = validTypes.includes(body.methodType) ? body.methodType : 'local';
    db.prepare(`
      INSERT INTO delivery_methods (
        id, name, method_type, active, cold_chain_supported, applicable_categories_json,
        applicable_product_ids_json, regions, serviceable_pins, min_order, flat_charge,
        per_kg_charge, free_threshold, estimated_range, cod_eligible, prepaid_eligible,
        handling_charge, max_weight_kg, slots_json, cutoff_time, daily_capacity, sort_order,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, name, mType, body.active !== false ? 1 : 0, body.coldChainSupported ? 1 : 0,
      JSON.stringify(Array.isArray(body.applicableCategories) ? body.applicableCategories : []),
      JSON.stringify(Array.isArray(body.applicableProductIds) ? body.applicableProductIds : []),
      String(body.regions || ''), String(body.serviceablePins || ''),
      Math.max(0, Number(body.minOrder || 0)), Math.max(0, Number(body.flatCharge || 0)),
      Math.max(0, Number(body.perKgCharge || 0)), Math.max(0, Number(body.freeThreshold || 0)),
      String(body.estimatedRange || '2-4 business days'),
      body.codEligible !== false ? 1 : 0, body.prepaidEligible !== false ? 1 : 0,
      Math.max(0, Number(body.handlingCharge || 0)), Math.max(0, Number(body.maxWeightKg || 0)),
      JSON.stringify(Array.isArray(body.slots) ? body.slots : ['Standard Window']),
      String(body.cutoffTime || ''), Math.max(0, Number(body.dailyCapacity || 0)),
      Number(body.sortOrder || 10), now, now
    );
    logAudit(db, { actorId: staff.id, actorName: staff.username, actorRole: staff.role, action: 'CREATE_DELIVERY_METHOD', entityType: 'delivery_methods', entityId: id, details: { name }, ip });
    return sendJson(res, 201, { id, method: db.prepare('SELECT * FROM delivery_methods WHERE id = ?').get(id) });
  }

  const dmMatch = pathname.match(/^\/api\/admin\/delivery-methods\/([^/]+)$/);
  if (dmMatch) {
    const id = decodeURIComponent(dmMatch[1]);
    const cur = db.prepare('SELECT * FROM delivery_methods WHERE id = ?').get(id);
    if (!cur) return sendJson(res, 404, { error: 'Delivery method not found' });
    if (method === 'PUT') {
      if (!requirePerm(staff, res, 'orders:write', sendJson)) return;
      const body = await readJsonBody(req);
      db.prepare(`
        UPDATE delivery_methods SET
          name = ?, active = ?, cold_chain_supported = ?, applicable_categories_json = ?,
          regions = ?, serviceable_pins = ?, min_order = ?, flat_charge = ?, per_kg_charge = ?,
          free_threshold = ?, estimated_range = ?, cod_eligible = ?, prepaid_eligible = ?,
          handling_charge = ?, max_weight_kg = ?, slots_json = ?, cutoff_time = ?, daily_capacity = ?, updated_at = ?
        WHERE id = ?
      `).run(
        String(body.name ?? cur.name), body.active !== undefined ? (body.active ? 1 : 0) : cur.active,
        body.coldChainSupported !== undefined ? (body.coldChainSupported ? 1 : 0) : cur.cold_chain_supported,
        body.applicableCategories ? JSON.stringify(body.applicableCategories) : cur.applicable_categories_json,
        String(body.regions ?? cur.regions), String(body.serviceablePins ?? cur.serviceable_pins),
        body.minOrder !== undefined ? Number(body.minOrder) : cur.min_order,
        body.flatCharge !== undefined ? Number(body.flatCharge) : cur.flat_charge,
        body.perKgCharge !== undefined ? Number(body.perKgCharge) : cur.per_kg_charge,
        body.freeThreshold !== undefined ? Number(body.freeThreshold) : cur.free_threshold,
        String(body.estimatedRange ?? cur.estimated_range),
        body.codEligible !== undefined ? (body.codEligible ? 1 : 0) : cur.cod_eligible,
        body.prepaidEligible !== undefined ? (body.prepaidEligible ? 1 : 0) : cur.prepaid_eligible,
        body.handlingCharge !== undefined ? Number(body.handlingCharge) : cur.handling_charge,
        body.maxWeightKg !== undefined ? Number(body.maxWeightKg) : cur.max_weight_kg,
        body.slots ? JSON.stringify(body.slots) : cur.slots_json,
        String(body.cutoffTime ?? cur.cutoff_time),
        body.dailyCapacity !== undefined ? Number(body.dailyCapacity) : cur.daily_capacity,
        new Date().toISOString(), id
      );
      return sendJson(res, 200, { ok: true });
    }
    if (method === 'DELETE') {
      if (!requirePerm(staff, res, 'orders:write', sendJson)) return;
      db.prepare('DELETE FROM delivery_methods WHERE id = ?').run(id);
      return sendJson(res, 200, { ok: true });
    }
  }

  // --- ENQUIRIES CRM & EXPORT ---
  if (pathname === '/api/admin/export/enquiries.csv' && method === 'GET') {
    if (!requirePerm(staff, res, 'b2b:read', sendJson)) return;
    const rows = db.prepare('SELECT * FROM enquiries ORDER BY created_at DESC').all();
    return sendCsv(res, 'amrit-enquiries.csv', [
      ['Ref', 'Type', 'Name', 'Email', 'Phone', 'Order #', 'Subject', 'Status', 'Assigned To', 'Created'],
      ...rows.map(r => [r.ref_code, r.enquiry_type, r.name, r.email, r.phone, r.order_number, r.subject, r.status, r.assigned_to, r.created_at])
    ]);
  }

  const enqMatch = pathname.match(/^\/api\/admin\/enquiries\/([^/]+)$/);
  if (enqMatch && method === 'PATCH') {
    if (!requirePerm(staff, res, 'b2b:write', sendJson)) return;
    const id = decodeURIComponent(enqMatch[1]);
    const cur = db.prepare('SELECT * FROM enquiries WHERE id = ?').get(id);
    if (!cur) return sendJson(res, 404, { error: 'Enquiry not found' });
    const body = await readJsonBody(req);
    const logs = JSON.parse(cur.communication_log_json || '[]');
    if (body.commEntry) logs.push({ at: new Date().toISOString(), by: staff.username, note: String(body.commEntry) });
    db.prepare(`
      UPDATE enquiries SET status = ?, assigned_to = ?, internal_notes = ?, communication_log_json = ?, updated_at = ? WHERE id = ?
    `).run(
      ['Pending', 'In Progress', 'Resolved'].includes(body.status) ? body.status : cur.status,
      body.assignedTo !== undefined ? String(body.assignedTo) : cur.assigned_to,
      body.internalNotes !== undefined ? String(body.internalNotes) : cur.internal_notes,
      JSON.stringify(logs), new Date().toISOString(), id
    );
    return sendJson(res, 200, { ok: true });
  }

  // --- RETURNS, WAREHOUSES, DISTRIBUTORS, WHOLESALE ORDERS, NOTIFICATION TEMPLATES ---
  const retMatch = pathname.match(/^\/api\/admin\/returns\/([^/]+)$/);
  if (retMatch && method === 'PATCH') {
    if (!requirePerm(staff, res, 'orders:write', sendJson)) return;
    const id = decodeURIComponent(retMatch[1]);
    const cur = db.prepare('SELECT * FROM return_requests WHERE id = ?').get(id);
    if (!cur) return sendJson(res, 404, { error: 'Return request not found' });
    const body = await readJsonBody(req);
    const status = ['Requested', 'Approved', 'Rejected', 'Completed'].includes(body.status) ? body.status : cur.status;
    db.prepare('UPDATE return_requests SET status = ?, admin_notes = ?, updated_at = ? WHERE id = ?')
      .run(status, body.adminNotes !== undefined ? String(body.adminNotes) : cur.admin_notes, new Date().toISOString(), id);
    if (status === 'Completed') {
      db.prepare("UPDATE orders SET status = 'Returned', updated_at = ? WHERE id = ?").run(new Date().toISOString(), cur.order_id);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/admin/warehouses' && method === 'POST') {
    if (!requirePerm(staff, res, 'inventory:write', sendJson)) return;
    const body = await readJsonBody(req);
    const id = `wh_${crypto.randomBytes(4).toString('hex')}`;
    db.prepare('INSERT INTO warehouses (id, name, code, address, pin, cold_storage, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
      .run(id, String(body.name || '').trim(), String(body.code || `WH-${Date.now().toString().slice(-4)}`).toUpperCase(), String(body.address || ''), String(body.pin || ''), body.coldStorage ? 1 : 0, new Date().toISOString());
    return sendJson(res, 201, { id });
  }

  if (pathname === '/api/admin/distributors' && method === 'POST') {
    if (!requirePerm(staff, res, 'b2b:write', sendJson)) return;
    const body = await readJsonBody(req);
    const id = `dist_${crypto.randomBytes(4).toString('hex')}`;
    db.prepare('INSERT INTO distributors (id, business_name, contact_name, phone, email, city, region, tier, credit_terms, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, String(body.businessName || ''), String(body.contactName || ''), String(body.phone || ''), String(body.email || ''), String(body.city || ''), String(body.region || ''), String(body.tier || 'Regional'), String(body.creditTerms || 'Advance'), 'Active', String(body.notes || ''), new Date().toISOString());
    return sendJson(res, 201, { id });
  }

  if (pathname === '/api/admin/wholesale-orders' && method === 'POST') {
    if (!requirePerm(staff, res, 'b2b:write', sendJson)) return;
    const body = await readJsonBody(req);
    const id = `wo_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare('INSERT INTO wholesale_orders (id, order_code, lead_id, distributor_id, business_name, product_name, quantity, agreed_amount, payment_terms, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, `WO-${Date.now().toString().slice(-6)}`, String(body.leadId || ''), String(body.distributorId || ''), String(body.businessName || ''), String(body.productName || ''), String(body.quantity || ''), Number(body.agreedAmount || 0), String(body.paymentTerms || 'Bank Transfer'), 'Confirmed', String(body.notes || ''), now, now);
    return sendJson(res, 201, { id });
  }

  const tplMatch = pathname.match(/^\/api\/admin\/notifications\/templates\/([^/]+)$/);
  if (tplMatch && method === 'PUT') {
    if (!requirePerm(staff, res, 'settings:read', sendJson)) return;
    const id = decodeURIComponent(tplMatch[1]);
    const body = await readJsonBody(req);
    db.prepare('UPDATE notification_templates SET subject = ?, body_template = ?, active = ?, updated_at = ? WHERE id = ?')
      .run(String(body.subject || ''), String(body.bodyTemplate || ''), body.active !== false ? 1 : 0, new Date().toISOString(), id);
    return sendJson(res, 200, { ok: true });
  }

  return false;
}

module.exports = { handleAdminApi };
