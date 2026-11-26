const { getSetting } = require('../db');

const SR_BASE = 'https://apiv2.shiprocket.in/v1/external';
let cachedToken = { token: '', expiresAt: 0 };

function getShiprocketConfig(db) {
  const integ = getSetting(db, 'integrations', {});
  const email = process.env.SHIPROCKET_EMAIL || integ.shiprocketEmail || '';
  const password = process.env.SHIPROCKET_PASSWORD || integ.shiprocketPassword || '';
  const pickupPin = process.env.SHIPROCKET_PICKUP_PIN || integ.shiprocketPickupPin || '';
  const enabled = Boolean((integ.shiprocketEnabled !== false) && email && password);
  return { email, password, pickupPin, enabled };
}

async function fetchWithRetry(url, opts = {}, retries = 2) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, opts);
      if (res.status >= 500 && i < retries) {
        await new Promise(r => setTimeout(r, 350 * (i + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (i < retries) await new Promise(r => setTimeout(r, 350 * (i + 1)));
    }
  }
  throw lastErr;
}

async function getShiprocketToken(cfg, forceRefresh = false) {
  if (!cfg.enabled) {
    throw Object.assign(
      new Error('Shiprocket credentials are not configured. Configure SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in Admin → Administration → Integrations.'),
      { status: 503, code: 'SHIPROCKET_NOT_CONFIGURED' }
    );
  }
  if (!forceRefresh && cachedToken.token && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }
  const res = await fetchWithRetry(`${SR_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cfg.email, password: cfg.password })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) {
    throw Object.assign(new Error(data.message || 'Shiprocket authentication failed'), { status: 502 });
  }
  cachedToken = { token: data.token, expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 8 };
  return cachedToken.token;
}

async function srRequest(cfg, endpoint, options = {}) {
  let token = await getShiprocketToken(cfg);
  let res = await fetchWithRetry(`${SR_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  if (res.status === 401) {
    token = await getShiprocketToken(cfg, true);
    res = await fetchWithRetry(`${SR_BASE}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options.headers || {})
      }
    });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.message || `Shiprocket error (${res.status})`), { status: 502, details: data });
  }
  return data;
}

async function checkPinServiceability(db, { pin, weightKg = 1, cod = false, requiresColdChain = false }) {
  const cleanPin = String(pin || '').trim();
  if (!/^\d{6}$/.test(cleanPin)) {
    return { serviceable: false, reason: 'Enter a valid 6-digit PIN code.' };
  }
  const business = getSetting(db, 'business', {});
  const localZones = String(business.localDeliveryZones || '').split(',').map(s => s.trim()).filter(Boolean);
  const isLocalZone = localZones.includes(cleanPin);

  if (requiresColdChain) {
    if (!isLocalZone) {
      return {
        serviceable: false,
        zone: 'out_of_cold_chain',
        requiresColdChain: true,
        reason: `Fresh chilled dairy delivers only in verified cold-chain PINs (${localZones.slice(0, 5).join(', ')}…). Remove fresh chilled items for pan-India shipping.`
      };
    }
    return {
      serviceable: true,
      zone: 'local_cold_chain',
      requiresColdChain: true,
      carrier: 'Amrit Cold-Chain Local Fleet',
      shippingFee: Number(business.defaultLocalShippingFee ?? 60),
      freeAbove: Number(business.freeShippingThreshold ?? 999)
    };
  }

  const cfg = getShiprocketConfig(db);
  if (!cfg.enabled || !cfg.pickupPin) {
    return {
      serviceable: true,
      zone: isLocalZone ? 'local_zone' : 'pan_india_configured_rate',
      credentialsConfigured: false,
      carrier: isLocalZone ? 'Amrit Local Dispatch' : 'Standard Courier (Configure Shiprocket for live rates)',
      shippingFee: Number(business.defaultLocalShippingFee ?? 60),
      freeAbove: Number(business.freeShippingThreshold ?? 999)
    };
  }

  try {
    const qs = new URLSearchParams({
      pickup_postcode: cfg.pickupPin,
      delivery_postcode: cleanPin,
      weight: String(Math.max(0.5, Number(weightKg) || 1)),
      cod: cod ? '1' : '0'
    });
    const data = await srRequest(cfg, `/courier/serviceability/?${qs.toString()}`);
    const couriers = data?.data?.available_courier_companies || [];
    if (!couriers.length) {
      return { serviceable: false, zone: 'unserviceable', credentialsConfigured: true, reason: 'No Shiprocket courier services this PIN code.' };
    }
    const sorted = [...couriers].sort((a, b) => Number(a.rate) - Number(b.rate));
    const best = sorted[0];
    return {
      serviceable: true,
      zone: 'shiprocket_live',
      credentialsConfigured: true,
      carrier: best.courier_name,
      etd: best.etd || '',
      shippingFee: Math.round(Number(best.rate || business.defaultLocalShippingFee || 60)),
      couriers: sorted.slice(0, 5).map(c => ({
        id: c.courier_company_id,
        name: c.courier_name,
        rate: Math.round(Number(c.rate)),
        etd: c.etd
      }))
    };
  } catch (err) {
    return {
      serviceable: true,
      zone: 'fallback_after_api_error',
      credentialsConfigured: true,
      apiError: err.message,
      shippingFee: Number(business.defaultLocalShippingFee ?? 60)
    };
  }
}

async function createShiprocketShipment(db, order, items) {
  const cfg = getShiprocketConfig(db);
  const addr = JSON.parse(order.shipping_address_json || '{}');
  const payload = {
    order_id: order.order_number,
    order_date: order.created_at.slice(0, 16).replace('T', ' '),
    pickup_location: 'Primary',
    billing_customer_name: order.customer_name,
    billing_last_name: '',
    billing_address: addr.address || '',
    billing_city: addr.city || 'Ahmedabad',
    billing_pincode: order.pin,
    billing_state: addr.state || 'Gujarat',
    billing_country: 'India',
    billing_email: order.customer_email || 'orders@amritdairy.example',
    billing_phone: String(order.customer_phone).replace(/\D/g, '').slice(-10),
    shipping_is_billing: true,
    order_items: items.map(i => ({
      name: `Amrit ${i.product_name} (${i.variant_label})`,
      sku: i.sku,
      units: i.qty,
      selling_price: i.unit_price
    })),
    payment_method: (order.payment_method.toLowerCase().includes('cash on delivery') || order.payment_method.toLowerCase() === 'cod') ? 'COD' : 'Prepaid',
    sub_total: order.total,
    length: 20,
    breadth: 15,
    height: 15,
    weight: Math.max(0.5, items.reduce((s, i) => s + i.qty, 0) * 0.6)
  };
  return srRequest(cfg, '/orders/create/adhoc', { method: 'POST', body: JSON.stringify(payload) });
}

async function assignShiprocketAwb(db, shipmentId, courierId = '') {
  const cfg = getShiprocketConfig(db);
  const body = { shipment_id: shipmentId };
  if (courierId) body.courier_id = courierId;
  return srRequest(cfg, '/courier/assign/awb', { method: 'POST', body: JSON.stringify(body) });
}

async function trackShiprocketAwb(db, awbCode) {
  const cfg = getShiprocketConfig(db);
  return srRequest(cfg, `/courier/track/awb/${encodeURIComponent(awbCode)}`);
}

async function cancelShiprocketOrder(db, srOrderId) {
  const cfg = getShiprocketConfig(db);
  return srRequest(cfg, '/orders/cancel', { method: 'POST', body: JSON.stringify({ ids: [srOrderId] }) });
}

module.exports = {
  getShiprocketConfig,
  checkPinServiceability,
  createShiprocketShipment,
  assignShiprocketAwb,
  trackShiprocketAwb,
  cancelShiprocketOrder
};
