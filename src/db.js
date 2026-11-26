const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');
const { slugify } = require('./security');

const DATA_DIR = path.join(__dirname, '..', 'data');
const SEED_PATH = path.join(DATA_DIR, 'seed.json');
const DEFAULT_DB_PATH = path.join(DATA_DIR, 'amrit.sqlite');

let dbInstance = null;

function getDbPath() {
  return process.env.AMRIT_SQLITE_PATH || DEFAULT_DB_PATH;
}

function getDb() {
  if (dbInstance) return dbInstance;
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  runMigrations(db);
  seedInitialData(db);
  dbInstance = db;
  return db;
}

function closeDbForTests() {
  if (dbInstance) {
    try { dbInstance.close(); } catch {}
    dbInstance = null;
  }
}

function runTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch {}
    throw err;
  }
}

function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version)
  );

  const migrations = [
    {
      version: 1,
      name: 'initial_ecommerce_schema',
      sql: `
        CREATE TABLE IF NOT EXISTS staff_users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('super_admin','manager','support','warehouse')),
          password_hash TEXT NOT NULL,
          active INTEGER NOT NULL DEFAULT 1,
          last_login_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          sku TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          collection TEXT NOT NULL DEFAULT 'Core Dairy',
          size TEXT NOT NULL,
          mrp INTEGER NOT NULL CHECK(mrp > 0),
          price INTEGER NOT NULL CHECK(price > 0),
          coupon_code TEXT DEFAULT '',
          tag TEXT DEFAULT '',
          subtitle TEXT DEFAULT '',
          description TEXT DEFAULT '',
          ingredients TEXT DEFAULT '',
          allergens TEXT DEFAULT 'Contains Milk',
          storage TEXT DEFAULT '',
          usage_json TEXT NOT NULL DEFAULT '[]',
          why_json TEXT NOT NULL DEFAULT '[]',
          aplus_json TEXT NOT NULL DEFAULT '{}',
          img TEXT NOT NULL,
          back_img TEXT DEFAULT '',
          info_img TEXT DEFAULT '',
          gallery_json TEXT NOT NULL DEFAULT '[]',
          variants_json TEXT NOT NULL DEFAULT '[]',
          seo_title TEXT DEFAULT '',
          seo_desc TEXT DEFAULT '',
          accent TEXT DEFAULT '#1f6b57',
          status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','draft','archived')),
          featured INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 100,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_products_cat_status ON products(category, status);

        CREATE TABLE IF NOT EXISTS b2b_products (
          id TEXT PRIMARY KEY,
          slug TEXT NOT NULL UNIQUE,
          sku TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          packs TEXT NOT NULL,
          moq TEXT NOT NULL,
          bulk_pricing_json TEXT NOT NULL DEFAULT '[]',
          buyer TEXT DEFAULT '',
          use_text TEXT DEFAULT '',
          subtitle TEXT DEFAULT '',
          store_text TEXT DEFAULT '',
          benefits_json TEXT NOT NULL DEFAULT '[]',
          aplus_json TEXT NOT NULL DEFAULT '{}',
          specs_json TEXT NOT NULL DEFAULT '{}',
          img TEXT NOT NULL,
          back_img TEXT DEFAULT '',
          info_img TEXT DEFAULT '',
          seo_title TEXT DEFAULT '',
          seo_desc TEXT DEFAULT '',
          accent TEXT DEFAULT '#506b31',
          status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','draft','archived')),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS inventory_batches (
          id TEXT PRIMARY KEY,
          product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          variant_label TEXT NOT NULL DEFAULT 'Standard',
          batch_no TEXT NOT NULL,
          warehouse TEXT NOT NULL DEFAULT 'Main Cold Room',
          qty INTEGER NOT NULL DEFAULT 0 CHECK(qty >= 0),
          reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK(reserved_qty >= 0),
          damaged_qty INTEGER NOT NULL DEFAULT 0 CHECK(damaged_qty >= 0),
          low_stock_threshold INTEGER NOT NULL DEFAULT 6,
          mfg_date TEXT DEFAULT '',
          exp_date TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_batches_prod_exp ON inventory_batches(product_id, exp_date);

        CREATE TABLE IF NOT EXISTS stock_movements (
          id TEXT PRIMARY KEY,
          product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          batch_id TEXT DEFAULT '',
          delta INTEGER NOT NULL,
          reason TEXT NOT NULL,
          ref_id TEXT DEFAULT '',
          actor TEXT DEFAULT 'system',
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_movements_prod ON stock_movements(product_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS customers (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT UNIQUE,
          phone TEXT NOT NULL UNIQUE,
          password_hash TEXT DEFAULT '',
          segment TEXT NOT NULL DEFAULT 'Standard',
          notes TEXT DEFAULT '',
          consent_analytics INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS customer_addresses (
          id TEXT PRIMARY KEY,
          customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
          label TEXT DEFAULT 'Home',
          name TEXT NOT NULL,
          phone TEXT NOT NULL,
          pin TEXT NOT NULL,
          line1 TEXT NOT NULL,
          city TEXT DEFAULT '',
          state TEXT DEFAULT '',
          is_default INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS coupons (
          code TEXT PRIMARY KEY,
          type TEXT NOT NULL CHECK(type IN ('percent','flat')),
          value INTEGER NOT NULL CHECK(value > 0),
          scope TEXT NOT NULL DEFAULT 'all' CHECK(scope IN ('all','category','product','first_order')),
          scope_value TEXT DEFAULT '',
          min_order INTEGER NOT NULL DEFAULT 0,
          max_discount INTEGER NOT NULL DEFAULT 0,
          usage_limit INTEGER NOT NULL DEFAULT 0,
          usage_count INTEGER NOT NULL DEFAULT 0,
          starts_at TEXT DEFAULT '',
          expires_at TEXT DEFAULT '',
          label TEXT DEFAULT '',
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY,
          order_number TEXT NOT NULL UNIQUE,
          customer_id TEXT REFERENCES customers(id),
          customer_name TEXT NOT NULL,
          customer_email TEXT DEFAULT '',
          customer_phone TEXT NOT NULL,
          shipping_address_json TEXT NOT NULL,
          pin TEXT NOT NULL,
          slot TEXT DEFAULT 'Next available',
          status TEXT NOT NULL CHECK(status IN ('Pending Payment','Confirmed','Processing','Packed','Shipped','Delivered','Cancelled','Returned','Refunded')),
          payment_method TEXT NOT NULL,
          payment_status TEXT NOT NULL CHECK(payment_status IN ('Pending','Paid','Failed','Refunded')),
          subtotal INTEGER NOT NULL,
          coupon_code TEXT DEFAULT '',
          coupon_discount INTEGER NOT NULL DEFAULT 0,
          prepaid_discount INTEGER NOT NULL DEFAULT 0,
          tax_amount INTEGER NOT NULL DEFAULT 0,
          shipping_fee INTEGER NOT NULL DEFAULT 0,
          total INTEGER NOT NULL,
          courier_name TEXT DEFAULT '',
          awb_code TEXT DEFAULT '',
          shiprocket_order_id TEXT DEFAULT '',
          shiprocket_shipment_id TEXT DEFAULT '',
          tracking_url TEXT DEFAULT '',
          tracking_note TEXT DEFAULT '',
          internal_notes TEXT DEFAULT '',
          timeline_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_orders_phone ON orders(customer_phone);
        CREATE INDEX IF NOT EXISTS idx_orders_status_date ON orders(status, created_at DESC);

        CREATE TABLE IF NOT EXISTS order_items (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          product_id TEXT NOT NULL,
          product_name TEXT NOT NULL,
          sku TEXT NOT NULL,
          variant_label TEXT DEFAULT '',
          qty INTEGER NOT NULL CHECK(qty > 0),
          unit_price INTEGER NOT NULL,
          unit_mrp INTEGER NOT NULL,
          line_total INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

        CREATE TABLE IF NOT EXISTS payments (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          gateway TEXT NOT NULL,
          gateway_order_id TEXT UNIQUE,
          gateway_payment_id TEXT DEFAULT '',
          idempotency_key TEXT NOT NULL UNIQUE,
          amount INTEGER NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          status TEXT NOT NULL CHECK(status IN ('CREATED','PENDING','PAID','FAILED','REFUNDED')),
          raw_payload_json TEXT NOT NULL DEFAULT '{}',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS webhook_events (
          id TEXT PRIMARY KEY,
          provider TEXT NOT NULL,
          event_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          signature_valid INTEGER NOT NULL DEFAULT 0,
          payload_json TEXT NOT NULL,
          processed_at TEXT NOT NULL,
          UNIQUE(provider, event_id)
        );

        CREATE TABLE IF NOT EXISTS product_reviews (
          id TEXT PRIMARY KEY,
          product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
          customer_id TEXT REFERENCES customers(id),
          author_name TEXT NOT NULL,
          rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
          comment TEXT NOT NULL,
          verified_purchase INTEGER NOT NULL DEFAULT 0,
          approved INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS b2b_leads (
          id TEXT PRIMARY KEY,
          ref_code TEXT NOT NULL UNIQUE,
          business_name TEXT NOT NULL,
          contact_name TEXT DEFAULT '',
          email TEXT NOT NULL,
          phone TEXT DEFAULT '',
          city TEXT NOT NULL,
          product_id TEXT DEFAULT '',
          product_name TEXT NOT NULL,
          quantity TEXT NOT NULL,
          target_price TEXT DEFAULT '',
          source TEXT DEFAULT 'Website B2B Form',
          assigned_to TEXT DEFAULT '',
          status TEXT NOT NULL DEFAULT 'New' CHECK(status IN ('New','Contacted','Qualified','Sample Requested','Quotation Sent','Negotiation','Won','Lost')),
          follow_up_date TEXT DEFAULT '',
          quote_amount INTEGER DEFAULT 0,
          quote_notes TEXT DEFAULT '',
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS analytics_events (
          id TEXT PRIMARY KEY,
          event_type TEXT NOT NULL,
          session_id TEXT DEFAULT '',
          customer_id TEXT DEFAULT '',
          product_id TEXT DEFAULT '',
          category TEXT DEFAULT '',
          search_query TEXT DEFAULT '',
          results_count INTEGER DEFAULT 0,
          metadata_json TEXT NOT NULL DEFAULT '{}',
          utm_source TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_analytics_type_date ON analytics_events(event_type, created_at DESC);

        CREATE TABLE IF NOT EXISTS cms_content (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          actor_id TEXT DEFAULT '',
          actor_name TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT DEFAULT '',
          details_json TEXT NOT NULL DEFAULT '{}',
          ip TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_logs(created_at DESC);
      `
    },
    {
      version: 2,
      name: 'hardening_delivery_crm_cms_ops',
      sql: `
        CREATE TABLE IF NOT EXISTS delivery_methods (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          method_type TEXT NOT NULL CHECK(method_type IN ('local','standard','express','pickup','scheduled','b2b_freight','free','shiprocket')),
          active INTEGER NOT NULL DEFAULT 1,
          cold_chain_supported INTEGER NOT NULL DEFAULT 0,
          applicable_categories_json TEXT NOT NULL DEFAULT '[]',
          applicable_product_ids_json TEXT NOT NULL DEFAULT '[]',
          regions TEXT DEFAULT '',
          serviceable_pins TEXT DEFAULT '',
          min_order INTEGER NOT NULL DEFAULT 0,
          flat_charge INTEGER NOT NULL DEFAULT 0,
          per_kg_charge INTEGER NOT NULL DEFAULT 0,
          free_threshold INTEGER NOT NULL DEFAULT 0,
          estimated_range TEXT DEFAULT '2-4 business days',
          cod_eligible INTEGER NOT NULL DEFAULT 1,
          prepaid_eligible INTEGER NOT NULL DEFAULT 1,
          handling_charge INTEGER NOT NULL DEFAULT 0,
          max_weight_kg REAL NOT NULL DEFAULT 0,
          slots_json TEXT NOT NULL DEFAULT '[]',
          cutoff_time TEXT DEFAULT '',
          daily_capacity INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 10,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS enquiries (
          id TEXT PRIMARY KEY,
          ref_code TEXT NOT NULL UNIQUE,
          enquiry_type TEXT NOT NULL CHECK(enquiry_type IN ('general','order','b2b')),
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT DEFAULT '',
          order_number TEXT DEFAULT '',
          subject TEXT NOT NULL,
          message TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','In Progress','Resolved')),
          assigned_to TEXT DEFAULT '',
          internal_notes TEXT DEFAULT '',
          communication_log_json TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS return_requests (
          id TEXT PRIMARY KEY,
          order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          order_number TEXT NOT NULL,
          customer_phone TEXT NOT NULL,
          request_type TEXT NOT NULL CHECK(request_type IN ('return','cancellation')),
          reason TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Requested' CHECK(status IN ('Requested','Approved','Rejected','Completed')),
          refund_amount INTEGER NOT NULL DEFAULT 0,
          admin_notes TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS abandoned_carts (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL UNIQUE,
          customer_name TEXT DEFAULT '',
          customer_email TEXT DEFAULT '',
          customer_phone TEXT DEFAULT '',
          cart_json TEXT NOT NULL,
          subtotal INTEGER NOT NULL DEFAULT 0,
          pin TEXT DEFAULT '',
          recovery_status TEXT NOT NULL DEFAULT 'Abandoned' CHECK(recovery_status IN ('Abandoned','Reminded','Recovered')),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS warehouses (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          code TEXT NOT NULL UNIQUE,
          address TEXT DEFAULT '',
          pin TEXT DEFAULT '',
          cold_storage INTEGER NOT NULL DEFAULT 0,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS distributors (
          id TEXT PRIMARY KEY,
          business_name TEXT NOT NULL,
          contact_name TEXT DEFAULT '',
          phone TEXT DEFAULT '',
          email TEXT DEFAULT '',
          city TEXT DEFAULT '',
          region TEXT DEFAULT '',
          tier TEXT DEFAULT 'Regional',
          credit_terms TEXT DEFAULT 'Advance',
          status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Inactive')),
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS wholesale_orders (
          id TEXT PRIMARY KEY,
          order_code TEXT NOT NULL UNIQUE,
          lead_id TEXT DEFAULT '',
          distributor_id TEXT DEFAULT '',
          business_name TEXT NOT NULL,
          product_name TEXT NOT NULL,
          quantity TEXT NOT NULL,
          agreed_amount INTEGER NOT NULL DEFAULT 0,
          payment_terms TEXT DEFAULT 'Advance / Bank Transfer',
          status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Confirmed','Dispatched','Delivered','Cancelled')),
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS notification_templates (
          id TEXT PRIMARY KEY,
          event_key TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          channel TEXT NOT NULL DEFAULT 'email',
          subject TEXT DEFAULT '',
          body_template TEXT NOT NULL,
          active INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );

        ALTER TABLE orders ADD COLUMN delivery_method_id TEXT DEFAULT '';
        ALTER TABLE orders ADD COLUMN delivery_method_name TEXT DEFAULT '';
        ALTER TABLE orders ADD COLUMN handling_charge INTEGER NOT NULL DEFAULT 0;
      `
    }
  ];

  for (const m of migrations) {
    if (!applied.has(m.version)) {
      runTransaction(db, () => {
        db.exec(m.sql);
        db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(m.version, m.name, new Date().toISOString());
      });
    }
  }
}

function seedInitialData(db) {
  const now = new Date().toISOString();

  // Optional env-based bootstrap super admin (no hardcoded default password in code!)
  const adminCount = db.prepare('SELECT COUNT(*) AS cnt FROM staff_users').get().cnt;
  if (adminCount === 0 && process.env.ADMIN_PASSWORD) {
    const username = (process.env.ADMIN_USERNAME || 'admin').trim();
    const email = (process.env.ADMIN_EMAIL || 'admin@amritdairy.com').trim();
    db.prepare(`
      INSERT INTO staff_users (id, username, email, name, role, password_hash, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'super_admin', ?, 1, ?, ?)
    `).run(
      `usr_${crypto.randomBytes(6).toString('hex')}`,
      username,
      email,
      'Super Admin',
      hashPassword(process.env.ADMIN_PASSWORD),
      now,
      now
    );
  }

  const prodCount = db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt;
  if (prodCount === 0 && fs.existsSync(SEED_PATH)) {
    const seed = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
    runTransaction(db, () => {
      const insertProd = db.prepare(`
        INSERT INTO products (
          id, slug, sku, name, category, collection, size, mrp, price, coupon_code, tag,
          subtitle, description, ingredients, allergens, storage, usage_json, why_json, aplus_json,
          img, back_img, info_img, gallery_json, variants_json, seo_title, seo_desc, accent,
          status, featured, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, ?)
      `);

      const insertBatch = db.prepare(`
        INSERT INTO inventory_batches (
          id, product_id, variant_label, batch_no, warehouse, qty, reserved_qty, damaged_qty,
          low_stock_threshold, mfg_date, exp_date, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 6, ?, ?, ?, ?)
      `);

      (seed.products || []).forEach((p, idx) => {
        const isFlagship = p.id === 'd0' || p.name.toLowerCase().includes('gir cow ghee');
        const slug = slugify(`amrit-${p.name}-${p.size}`);
        const sku = `AMR-${p.id.toUpperCase()}`;
        const gallery = [p.img, p.backImg, p.infoImg].filter(Boolean);
        const variants = [{ label: p.size, sku, price: p.price, mrp: p.mrp }];
        const collection = p.cat === 'Ghee' ? 'A2 & Traditional Ghee' : p.cat === 'Fresh Dairy' ? 'Daily Fresh Dairy' : p.cat;
        const seoTitle = `Amrit ${p.name} (${p.size}) | Farm-Fresh Dairy`;
        const seoDesc = `${p.subtitle}. ${p.desc}`;

        insertProd.run(
          p.id, slug, sku, p.name, p.cat, collection, p.size,
          Number(p.mrp), Number(p.price), p.coupon || '', p.tag || '',
          p.subtitle || '', p.desc || '', p.ingredients || p.inside || '',
          p.cat === 'Ritual' ? 'Not for consumption / ritual dairy fat' : 'Milk',
          p.store || '',
          JSON.stringify(p.usage || []),
          JSON.stringify(p.why || []),
          JSON.stringify(p.aplus || {}),
          p.img, p.backImg || '', p.infoImg || '',
          JSON.stringify(gallery),
          JSON.stringify(variants),
          seoTitle, seoDesc, p.accent || '#1f6b57',
          isFlagship ? 1 : 0,
          isFlagship ? 1 : idx + 2,
          now, now
        );

        const expDays = p.cat === 'Ghee' || p.cat === 'Ritual' ? 270 : 7;
        const mfg = new Date().toISOString().slice(0, 10);
        const exp = new Date(Date.now() + expDays * 86400_000).toISOString().slice(0, 10);
        insertBatch.run(
          `bat_${p.id}_01`, p.id, p.size,
          `B-${p.id.toUpperCase()}-01`,
          p.cat === 'Ghee' || p.cat === 'Ritual' ? 'Ambient Pantry Hub' : 'Main Cold Room',
          Number(p.stock ?? (p.cat === 'Ghee' ? 18 : 32)),
          mfg, exp, now, now
        );
      });

      const insertB2b = db.prepare(`
        INSERT INTO b2b_products (
          id, slug, sku, name, category, packs, moq, bulk_pricing_json, buyer,
          use_text, subtitle, store_text, benefits_json, aplus_json, specs_json,
          img, back_img, info_img, seo_title, seo_desc, accent, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)
      `);

      (seed.b2b || []).forEach(b => {
        const slug = slugify(`b2b-${b.name}`);
        const sku = `B2B-${b.id.toUpperCase()}`;
        const bulkTiers = [
          { tier: b.packs, moq: b.moq, note: 'Wholesale quote on enquiry' }
        ];
        const specs = {
          packFormat: b.packs,
          moq: b.moq,
          targetBuyers: b.buyer,
          storage: b.store || ''
        };
        insertB2b.run(
          b.id, slug, sku, b.name, b.cat, b.packs, b.moq,
          JSON.stringify(bulkTiers), b.buyer || '', b.use || '',
          b.subtitle || '', b.store || '',
          JSON.stringify(b.benefits || []),
          JSON.stringify(b.aplus || {}),
          JSON.stringify(specs),
          b.img, b.backImg || '', b.infoImg || '',
          `${b.name} — Wholesale & Bulk | Amrit Commercial`,
          `${b.subtitle || b.name}. Bulk packs (${b.packs}) for ${b.buyer}.`,
          b.accent || '#506b31',
          now, now
        );
      });

      const insertCpn = db.prepare(`
        INSERT OR IGNORE INTO coupons (code, type, value, scope, scope_value, min_order, max_discount, usage_limit, usage_count, label, active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?, 1, ?)
      `);
      (seed.coupons || []).forEach(c => {
        const scope = c.code === 'PURE15' ? 'category' : c.code === 'FRESH5' ? 'category' : 'all';
        const scopeVal = c.code === 'PURE15' ? 'Ghee' : c.code === 'FRESH5' ? 'Fresh Dairy' : '';
        insertCpn.run(c.code, c.type || 'percent', Number(c.value), scope, scopeVal, Number(c.minOrder || 0), c.label || '', now);
      });

      // Default settings
      const defaultSettings = {
        business: {
          storeName: 'Amrit',
          businessName: 'Amrit Dairy & Agro Products',
          brandName: 'Amrit',
          legalName: 'Amrit Dairy & Agro Products',
          tagline: 'FARM-FRESH DAIRY',
          logoUrl: '',
          faviconUrl: '',
          registeredAddress: 'Plot 14, Sardar Dairy Estate, SG Highway, Ahmedabad, Gujarat 380015',
          manufacturingAddress: 'Amrit Creamery & Chilling Unit, Anand Road, Gujarat 388001',
          warehouseAddress: 'Main Cold Room & Ambient Hub, Sarkhej, Ahmedabad 380054',
          supportPhone: '+91 79 4000 1122',
          whatsappNumber: '+91 98250 11223',
          supportEmail: 'care@amritdairy.com',
          salesEmail: 'sales@amritdairy.com',
          b2bContact: 'b2b@amritdairy.com',
          operatingHours: 'Mon–Sat, 7:00 AM – 8:00 PM IST',
          googleMapsUrl: 'https://maps.google.com/?q=Ahmedabad+Gujarat',
          instagramUrl: '',
          facebookUrl: '',
          youtubeUrl: '',
          linkedinUrl: '',
          gstin: '',
          fssaiInfo: '',
          invoiceFooterNote: 'Thank you for choosing Amrit farm-fresh dairy. Keep chilled items refrigerated immediately upon delivery.',
          taxRatePct: 0,
          prepaidDiscountPct: 3,
          freeShippingThreshold: 999,
          defaultLocalShippingFee: 60,
          codEnabled: true,
          codMaxOrder: 15000,
          codRegions: '',
          localDeliveryZones: '380001,380006,380009,380013,380015,380054,380058,380059,380060,382421',
          coldChainRadiusKm: 25,
          coldChainCutOff: '20:00',
          coldChainMaxHours: 24,
          mixedCartStrategy: 'block_chilled_outside_zone',
          coldChainNote: 'Fresh dairy (Milk, Dahi, Paneer, Chhas, Makkhan, Malai) delivers within verified local cold-chain zones.',
          developedBy: 'EVOLIX STUDIO'
        },
        integrations: {
          cashfreeEnv: process.env.CASHFREE_ENV || 'sandbox',
          cashfreeAppId: process.env.CASHFREE_APP_ID || '',
          cashfreeSecretKey: process.env.CASHFREE_SECRET_KEY || '',
          cashfreeWebhookSecret: process.env.CASHFREE_WEBHOOK_SECRET || '',
          cashfreeEnabled: Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY),
          shiprocketEmail: process.env.SHIPROCKET_EMAIL || '',
          shiprocketPassword: process.env.SHIPROCKET_PASSWORD || '',
          shiprocketPickupPin: process.env.SHIPROCKET_PICKUP_PIN || '',
          shiprocketEnabled: Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD),
          metaPixelId: process.env.META_PIXEL_ID || '',
          metaCapiToken: process.env.META_CAPI_TOKEN || '',
          ga4MeasurementId: process.env.GA4_MEASUREMENT_ID || '',
          googleAdsId: process.env.GOOGLE_ADS_ID || ''
        },
        notifications: {
          lowStockAlerts: true,
          expiryAlertDays: 5,
          orderEmailAlerts: true,
          b2bLeadAlerts: true,
          emailProvider: 'none',
          smtpHost: '',
          smtpPort: 587,
          smtpUser: '',
          smtpPass: '',
          smsProvider: 'none',
          whatsappProvider: 'none'
        }
      };

      const insSet = db.prepare('INSERT OR IGNORE INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)');
      for (const [k, v] of Object.entries(defaultSettings)) {
        insSet.run(k, JSON.stringify(v), now);
      }

      // Default CMS
      const defaultCms = {
        hero: {
          eyebrow: 'Amrit · Farm-Fresh Dairy',
          headline: 'Everyday dairy, made for the way we cook.',
          subheadline: 'Bilona-inspired Gir Cow Ghee, fresh farm milk, soft paneer and cultured dairy crafted for daily Indian kitchens.',
          primaryCta: 'Shop the range',
          secondaryCta: 'Explore Gir Cow Ghee',
          heroImage: '/assets/images/hero.webp'
        },
        announcement: 'Farm-fresh dairy · Retail & wholesale · Cold-chain local delivery',
        navigation: [
          { label: 'Home', href: '#home', visible: true },
          { label: 'Dairy Shop', href: '#shop', visible: true },
          { label: 'Farm Story', href: '#story', visible: true },
          { label: 'B2B Wholesale', href: '#b2b', visible: true },
          { label: 'Contact Us', href: '#contact', visible: true },
          { label: 'Orders', href: '#orders', visible: true }
        ],
        promoBanner: {
          enabled: true,
          title: 'Flagship Gir Cow Ghee (5 L)',
          subtitle: 'Use code PURE15 at checkout for 15% savings + prepaid benefit.',
          ctaText: 'View Gir Cow Ghee',
          ctaHref: '#product/d0'
        },
        featuredCollections: ['Ghee', 'Fresh Dairy', 'Butter & Cream', 'Ritual'],
        brandStory: {
          heading: 'Rooted in honest soil and patient craft',
          body: 'From natural fodder cultivation and seasonal rains to ethical cattle care and small-batch churning, Amrit connects farm discipline with everyday kitchens.'
        },
        aboutUs: {
          heading: 'About Amrit Dairy & Agro',
          body: 'Amrit brings disciplined farm sourcing to daily kitchens and commercial agricultural buyers. Our shelf-stable ghee and ritual jars reach homes nationwide, while fresh chilled dairy serves verified local cold-chain neighbourhoods.'
        },
        faqs: [
          { q: 'Which products ship pan-India vs local cold-chain?', a: 'Amrit Ghee and Ritual products ship pan-India. Fresh chilled dairy (Milk, Dahi, Paneer, Chhas, Makkhan, Malai) delivers within verified local cold-chain PIN codes.' },
          { q: 'How can I place a wholesale or farm-input order?', a: 'Visit our dedicated B2B Commercial storefront to browse bulk packs and submit an RFQ enquiry with your required quantity.' },
          { q: 'How do I track or cancel my order?', a: 'Open Orders in the navigation bar and search using your Order ID or phone number to see live shipment milestones and download your invoice.' }
        ],
        policies: {
          shipping: 'Ambient ghee and ritual jars dispatch within 24–48 business hours. Fresh chilled dairy is fulfilled only in serviceable cold-chain PIN zones.',
          returns: 'Due to the perishable nature of dairy products, opened packs cannot be returned unless damaged or spoiled upon delivery. Report delivery issues within 24 hours with order photos.',
          cancellation: 'Orders in Confirmed or Processing stages may be cancelled from the Orders page with automatic inventory restoration. Dispatched orders follow return review.',
          refund: 'Approved refunds on prepaid orders are initiated back to the original Cashfree payment method within 5–7 business days.',
          privacy: 'Customer contact details, shipping addresses, and order records are used strictly for order fulfillment, customer support, and consented analytics.',
          terms: 'All retail prices include applicable packaging standards. Promotional coupons are subject to minimum order and eligibility rules verified at checkout.'
        },
        seo: {
          siteTitle: 'Amrit · Farm-Fresh Dairy & Commercial Agro Inputs',
          siteDescription: 'Shop pure Gir Cow Ghee, Desi Cow Ghee, Buffalo Ghee, fresh milk, paneer, dahi and white butter from Amrit. Separate B2B portal for organic farm inputs.'
        }
      };
      const insCms = db.prepare('INSERT OR IGNORE INTO cms_content (key, value_json, updated_at) VALUES (?, ?, ?)');
      for (const [k, v] of Object.entries(defaultCms)) {
        insCms.run(k, JSON.stringify(v), now);
      }
    });
  }

  // Seed v2 operational tables idempotently (works on both fresh & upgraded DBs)
  const dmCount = db.prepare('SELECT COUNT(*) AS cnt FROM delivery_methods').get().cnt;
  if (dmCount === 0) {
    runTransaction(db, () => {
      const insDm = db.prepare(`
        INSERT INTO delivery_methods (
          id, name, method_type, active, cold_chain_supported, applicable_categories_json,
          regions, serviceable_pins, min_order, flat_charge, per_kg_charge, free_threshold,
          estimated_range, cod_eligible, prepaid_eligible, handling_charge, max_weight_kg,
          slots_json, cutoff_time, daily_capacity, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
      `);
      insDm.run('dm_cold_local', 'Local Cold-Chain Dairy Delivery', 'local', 1, 1, '["Ghee","Fresh Dairy","Butter & Cream","Ritual"]', 'Ahmedabad Cold-Chain Zone', '380001,380006,380009,380013,380015,380054,380058,380059,380060,382421', 0, 45, 0, 999, 'Same-day / Next morning cold-chain slot', 1, 0, 25, '["Morning (6 AM - 9 AM)","Evening (5 PM - 8 PM)"]', '20:00', 120, 1, now, now);
      insDm.run('dm_std_ambient', 'Standard Pan-India Courier (Ambient)', 'standard', 1, 0, '["Ghee","Ritual"]', 'Pan-India', '', 0, 60, 0, 999, '3-5 business days', 1, 0, 30, '["Standard Courier Window"]', '17:00', 0, 2, now, now);
      insDm.run('dm_exp_ambient', 'Express Air Courier (Ambient)', 'express', 1, 0, '["Ghee","Ritual"]', 'Metro & Tier-1 Cities', '', 500, 140, 0, 3000, '1-2 business days', 0, 0, 20, '["Priority Air Dispatch"]', '15:00', 0, 3, now, now);
      insDm.run('dm_pickup', 'Amrit Dairy Farm Store Pickup', 'pickup', 1, 1, '[]', 'Ahmedabad Farm Counter', '380015,380054', 0, 0, 0, 0, 'Ready in 2 hours during operating hours', 1, 0, 50, '["Morning Pickup (8 AM - 12 PM)","Evening Pickup (4 PM - 8 PM)"]', '19:00', 60, 4, now, now);
      insDm.run('dm_shiprocket', 'Shiprocket Courier Delivery (Ambient)', 'shiprocket', 0, 0, '["Ghee","Ritual"]', 'Pan-India (Shiprocket API)', '', 0, 75, 10, 1500, '3-6 business days', 1, 0, 40, '["Courier Standard"]', '16:00', 0, 5, now, now);

      const insWh = db.prepare('INSERT OR IGNORE INTO warehouses (id, name, code, address, pin, cold_storage, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)');
      insWh.run('wh_cold', 'Main Cold Room', 'WH-COLD-01', 'Sarkhej Chilling Facility, Ahmedabad', '380054', 1, now);
      insWh.run('wh_amb', 'Ambient Pantry Hub', 'WH-AMB-01', 'SG Highway Dispatch Centre, Ahmedabad', '380015', 0, now);

      const insTpl = db.prepare('INSERT OR IGNORE INTO notification_templates (id, event_key, title, channel, subject, body_template, active, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)');
      [
        ['tpl_ord_conf', 'order_confirmation', 'Order Confirmation', 'email', 'Amrit Order {{orderNumber}} Confirmed', 'Thank you {{customerName}}, your order {{orderNumber}} for {{total}} is confirmed.', now],
        ['tpl_pay_conf', 'payment_confirmation', 'Payment Confirmation', 'email', 'Payment Received for {{orderNumber}}', 'We verified your Cashfree payment of {{total}} for order {{orderNumber}}.', now],
        ['tpl_dispatch', 'shipment_dispatch', 'Shipment Dispatched', 'email', 'Order {{orderNumber}} Dispatched', 'Your order has shipped via {{courierName}} (AWB: {{awbCode}}).', now],
        ['tpl_track', 'tracking_update', 'Tracking Update', 'sms', '', 'Amrit Order {{orderNumber}}: {{trackingNote}}', now],
        ['tpl_deliv', 'delivery_confirmation', 'Delivery Confirmation', 'whatsapp', '', 'Amrit Order {{orderNumber}} has been delivered. Enjoy farm-fresh dairy!', now],
        ['tpl_cancel', 'order_cancellation', 'Order Cancelled', 'email', 'Order {{orderNumber}} Cancelled', 'Your order {{orderNumber}} has been cancelled and stock restored.', now],
        ['tpl_refund', 'refund_update', 'Refund Processed', 'email', 'Refund Initiated for {{orderNumber}}', 'Refund of {{total}} has been initiated for order {{orderNumber}}.', now],
        ['tpl_b2b', 'new_b2b_enquiry', 'New B2B Enquiry Alert', 'email', 'New B2B RFQ {{refCode}}', 'Business {{businessName}} requested {{quantity}} of {{productName}}.', now],
        ['tpl_cust_enq', 'new_customer_enquiry', 'New Contact Enquiry', 'email', 'Support Enquiry {{refCode}}', '{{name}} submitted an enquiry: {{subject}}', now],
        ['tpl_low_stk', 'low_stock_alert', 'Low Stock Alert', 'email', 'Low Stock Alert: {{productName}}', '{{productName}} ({{sku}}) is down to {{stock}} units.', now]
      ].forEach(r => insTpl.run(...r));
    });
  }
}

function getSetting(db, key, fallback = {}) {
  const row = db.prepare('SELECT value_json FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value_json); } catch { return fallback; }
}

function setSetting(db, key, val) {
  db.prepare(`
    INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(val), new Date().toISOString());
}

function getCmsMap(db) {
  const rows = db.prepare('SELECT key, value_json FROM cms_content').all();
  const out = {};
  for (const r of rows) {
    try { out[r.key] = JSON.parse(r.value_json); } catch {}
  }
  return out;
}

function getAvailableStockMap(db) {
  const rows = db.prepare(`
    SELECT product_id,
           COALESCE(SUM(MAX(0, qty - reserved_qty)), 0) AS available,
           COALESCE(SUM(qty), 0) AS total_qty,
           COALESCE(SUM(reserved_qty), 0) AS reserved_qty,
           COALESCE(SUM(damaged_qty), 0) AS damaged_qty,
           MIN(NULLIF(exp_date, '')) AS nearest_exp
    FROM inventory_batches
    GROUP BY product_id
  `).all();
  const map = {};
  for (const r of rows) map[r.product_id] = r;
  return map;
}

function getRatingsMap(db) {
  const rows = db.prepare(`
    SELECT product_id, COUNT(*) AS review_count, ROUND(AVG(rating), 1) AS avg_rating
    FROM product_reviews
    WHERE approved = 1
    GROUP BY product_id
  `).all();
  const map = {};
  for (const r of rows) map[r.product_id] = r;
  return map;
}

function formatProductRow(row, stockInfo, ratingInfo) {
  return {
    id: row.id,
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    cat: row.category,
    collection: row.collection,
    size: row.size,
    mrp: row.mrp,
    price: row.price,
    coupon: row.coupon_code || '',
    tag: row.tag || '',
    subtitle: row.subtitle || '',
    desc: row.description || '',
    ingredients: row.ingredients || '',
    allergens: row.allergens || '',
    store: row.storage || '',
    usage: JSON.parse(row.usage_json || '[]'),
    why: JSON.parse(row.why_json || '[]'),
    aplus: JSON.parse(row.aplus_json || '{}'),
    img: row.img,
    backImg: row.back_img || row.img,
    infoImg: row.info_img || row.img,
    gallery: JSON.parse(row.gallery_json || '[]'),
    variants: JSON.parse(row.variants_json || '[]'),
    seoTitle: row.seo_title || '',
    seoDesc: row.seo_desc || '',
    accent: row.accent || '#1f6b57',
    status: row.status,
    featured: Boolean(row.featured),
    sortOrder: row.sort_order,
    stock: stockInfo ? stockInfo.available : 0,
    totalQty: stockInfo ? stockInfo.total_qty : 0,
    reservedQty: stockInfo ? stockInfo.reserved_qty : 0,
    nearestExp: stockInfo ? stockInfo.nearest_exp : '',
    rating: ratingInfo ? ratingInfo.avg_rating : null,
    reviewsCount: ratingInfo ? ratingInfo.review_count : 0
  };
}

function formatB2bRow(row) {
  return {
    id: row.id,
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    cat: row.category,
    packs: row.packs,
    moq: row.moq,
    bulkPricing: JSON.parse(row.bulk_pricing_json || '[]'),
    buyer: row.buyer || '',
    use: row.use_text || '',
    subtitle: row.subtitle || '',
    store: row.store_text || '',
    benefits: JSON.parse(row.benefits_json || '[]'),
    aplus: JSON.parse(row.aplus_json || '{}'),
    specs: JSON.parse(row.specs_json || '{}'),
    img: row.img,
    backImg: row.back_img || row.img,
    infoImg: row.info_img || row.img,
    seoTitle: row.seo_title || '',
    seoDesc: row.seo_desc || '',
    accent: row.accent || '#506b31',
    status: row.status
  };
}

function allocateStockFefo(db, productId, qtyNeeded, orderId, actor = 'checkout') {
  const batches = db.prepare(`
    SELECT id, qty, reserved_qty, exp_date
    FROM inventory_batches
    WHERE product_id = ? AND (qty - reserved_qty) > 0
    ORDER BY CASE WHEN exp_date = '' OR exp_date IS NULL THEN 1 ELSE 0 END, exp_date ASC, created_at ASC
  `).all(productId);

  let remaining = qtyNeeded;
  const now = new Date().toISOString();
  for (const b of batches) {
    if (remaining <= 0) break;
    const avail = Math.max(0, b.qty - b.reserved_qty);
    const take = Math.min(avail, remaining);
    if (take > 0) {
      db.prepare('UPDATE inventory_batches SET qty = qty - ?, updated_at = ? WHERE id = ?')
        .run(take, now, b.id);
      db.prepare(`
        INSERT INTO stock_movements (id, product_id, batch_id, delta, reason, ref_id, actor, created_at)
        VALUES (?, ?, ?, ?, 'order_deduction', ?, ?, ?)
      `).run(`mov_${crypto.randomBytes(6).toString('hex')}`, productId, b.id, -take, orderId, actor, now);
      remaining -= take;
    }
  }
  if (remaining > 0) {
    throw Object.assign(new Error('Insufficient stock during allocation'), { status: 409 });
  }
}

function restoreStock(db, productId, qtyToRestore, orderId, reason = 'order_cancelled', actor = 'system') {
  const now = new Date().toISOString();
  let batch = db.prepare(`
    SELECT id FROM inventory_batches WHERE product_id = ? ORDER BY created_at DESC LIMIT 1
  `).get(productId);

  if (!batch) {
    const prod = db.prepare('SELECT size FROM products WHERE id = ?').get(productId);
    if (!prod) return;
    const newBatchId = `bat_${crypto.randomBytes(5).toString('hex')}`;
    db.prepare(`
      INSERT INTO inventory_batches (id, product_id, variant_label, batch_no, warehouse, qty, reserved_qty, damaged_qty, low_stock_threshold, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'Main Cold Room', ?, 0, 0, 6, ?, ?)
    `).run(newBatchId, productId, prod.size, `RET-${Date.now().toString().slice(-4)}`, qtyToRestore, now, now);
    batch = { id: newBatchId };
  } else {
    db.prepare('UPDATE inventory_batches SET qty = qty + ?, updated_at = ? WHERE id = ?')
      .run(qtyToRestore, now, batch.id);
  }

  db.prepare(`
    INSERT INTO stock_movements (id, product_id, batch_id, delta, reason, ref_id, actor, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(`mov_${crypto.randomBytes(6).toString('hex')}`, productId, batch.id, qtyToRestore, reason, orderId, actor, now);
}

function logAudit(db, { actorId = '', actorName = 'system', actorRole = 'system', action, entityType, entityId = '', details = {}, ip = '' }) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details_json, ip, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `aud_${crypto.randomBytes(6).toString('hex')}`,
    actorId, actorName, actorRole, action, entityType, entityId, JSON.stringify(details), ip, new Date().toISOString()
  );
}

function computeCartQuote(db, cartItems, couponCode = '', paymentMethod = 'Prepaid (Cashfree)', pin = '', customerPhone = '', deliveryMethodId = '') {
  const { getEligibleDeliveryMethods } = require('./delivery');
  const stockMap = getAvailableStockMap(db);
  const ratingMap = getRatingsMap(db);
  const business = getSetting(db, 'business', {});
  const items = [];
  let subtotal = 0;
  let requiresColdChain = false;

  for (const [id, rawQty] of Object.entries(cartItems || {})) {
    const qty = Math.floor(Number(rawQty) || 0);
    if (qty <= 0) continue;
    const row = db.prepare("SELECT * FROM products WHERE id = ? AND status = 'published'").get(id);
    if (!row) continue;
    const p = formatProductRow(row, stockMap[row.id], ratingMap[row.id]);
    const available = Math.max(0, Number(p.stock || 0));
    const cappedQty = Math.min(qty, available);
    const lineTotal = cappedQty * Number(p.price);
    subtotal += lineTotal;
    if (['Fresh Dairy', 'Butter & Cream'].includes(p.cat)) requiresColdChain = true;
    items.push({
      id: p.id,
      sku: p.sku,
      name: p.name,
      cat: p.cat,
      size: p.size,
      price: Number(p.price),
      mrp: Number(p.mrp),
      img: p.img,
      requestedQty: qty,
      qty: cappedQty,
      availableStock: available,
      lineTotal
    });
  }

  // Validate coupon with scope, expiry, usage_limit, first_order
  let coupon = null;
  let couponError = '';
  const code = String(couponCode || '').trim().toUpperCase();
  if (code) {
    const c = db.prepare('SELECT * FROM coupons WHERE code = ?').get(code);
    const nowIso = new Date().toISOString();
    if (!c || !c.active) {
      couponError = 'Invalid or inactive coupon code';
    } else if (c.starts_at && nowIso < c.starts_at) {
      couponError = `Coupon ${code} is not active yet`;
    } else if (c.expires_at && nowIso > c.expires_at) {
      couponError = `Coupon ${code} has expired`;
    } else if (c.usage_limit > 0 && c.usage_count >= c.usage_limit) {
      couponError = `Coupon ${code} usage limit reached`;
    } else if (subtotal < Number(c.min_order || 0)) {
      couponError = `Minimum order ₹${c.min_order} required for ${code}`;
    } else if (c.scope === 'first_order' && customerPhone) {
      const norm = String(customerPhone).replace(/\D/g, '').slice(-10);
      const prev = db.prepare("SELECT COUNT(*) AS cnt FROM orders WHERE customer_phone LIKE ? AND status != 'Cancelled'").get(`%${norm}`).cnt;
      if (prev > 0) couponError = `${code} is valid on first order only`;
      else coupon = c;
    } else {
      coupon = c;
    }
  }

  let couponDiscount = 0;
  if (coupon && subtotal > 0) {
    let eligibleSubtotal = subtotal;
    if (coupon.scope === 'category' && coupon.scope_value) {
      eligibleSubtotal = items.filter(i => i.cat === coupon.scope_value).reduce((s, i) => s + i.lineTotal, 0);
      if (eligibleSubtotal === 0) {
        couponError = `${coupon.code} applies only to ${coupon.scope_value} products`;
      }
    } else if (coupon.scope === 'product' && coupon.scope_value) {
      eligibleSubtotal = items.filter(i => i.id === coupon.scope_value).reduce((s, i) => s + i.lineTotal, 0);
      if (eligibleSubtotal === 0) {
        couponError = `${coupon.code} does not apply to items in your bag`;
      }
    }
    if (!couponError) {
      if (coupon.type === 'flat') {
        couponDiscount = Math.min(eligibleSubtotal, Math.round(Number(coupon.value || 0)));
      } else {
        couponDiscount = Math.round(eligibleSubtotal * Number(coupon.value || 0) / 100);
      }
      if (coupon.max_discount > 0) {
        couponDiscount = Math.min(couponDiscount, coupon.max_discount);
      }
    }
  }

  const afterCoupon = Math.max(0, subtotal - couponDiscount);
  const prepaidPct = Number(business.prepaidDiscountPct ?? 3);
  const isPrepaid = String(paymentMethod || '').toLowerCase().includes('prepaid');
  const prepaidDiscount = afterCoupon > 0 && isPrepaid ? Math.round(afterCoupon * prepaidPct / 100) : 0;

  const discountedSubtotal = Math.max(0, afterCoupon - prepaidDiscount);
  const taxPct = Number(business.taxRatePct ?? 0);
  const taxAmount = taxPct > 0 ? Math.round(discountedSubtotal * taxPct / 100) : 0;

  // Delivery Methods & Serviceability
  const deliv = getEligibleDeliveryMethods(db, {
    items,
    subtotal,
    discountedSubtotal,
    pin,
    requiresColdChain,
    paymentMethod
  });
  let selectedMethod = deliv.eligible.find(m => m.id === deliveryMethodId) || deliv.eligible[0] || null;
  let shippingFee = discountedSubtotal === 0 ? 0 : (selectedMethod ? selectedMethod.fee : Number(business.defaultLocalShippingFee ?? 60));
  let handlingCharge = discountedSubtotal === 0 ? 0 : (selectedMethod ? selectedMethod.handlingCharge : 0);
  let serviceabilityError = deliv.serviceabilityError;
  if (deliveryMethodId && deliv.eligible.length > 0 && !deliv.eligible.some(m => m.id === deliveryMethodId)) {
    serviceabilityError = serviceabilityError || 'Selected delivery method is not eligible for this PIN or cart.';
  }

  const total = discountedSubtotal + taxAmount + shippingFee + handlingCharge;

  return {
    items,
    subtotal,
    couponCode: coupon && !couponError ? coupon.code : '',
    couponLabel: coupon && !couponError ? coupon.label : '',
    couponError,
    couponDiscount,
    prepaidDiscount,
    taxAmount,
    shippingFee,
    handlingCharge,
    selectedDeliveryMethod: selectedMethod,
    eligibleDeliveryMethods: deliv.eligible,
    totalWeightKg: deliv.totalWeightKg,
    freeShippingThreshold: selectedMethod ? selectedMethod.freeThreshold : Number(business.freeShippingThreshold ?? 999),
    requiresColdChain,
    isLocalZone: deliv.isLocalZone,
    isMixedCart: deliv.isMixedCart,
    serviceabilityError,
    total
  };
}

module.exports = {
  getDb,
  closeDbForTests,
  runTransaction,
  getSetting,
  setSetting,
  getCmsMap,
  getAvailableStockMap,
  getRatingsMap,
  formatProductRow,
  formatB2bRow,
  allocateStockFefo,
  restoreStock,
  logAudit,
  computeCartQuote
};
