const crypto = require('crypto');
const { getSetting } = require('../db');

function getCashfreeConfig(db) {
  const integ = getSetting(db, 'integrations', {});
  const env = (process.env.CASHFREE_ENV || integ.cashfreeEnv || 'sandbox').toLowerCase();
  const appId = process.env.CASHFREE_APP_ID || integ.cashfreeAppId || '';
  const secretKey = process.env.CASHFREE_SECRET_KEY || integ.cashfreeSecretKey || '';
  const webhookSecret = process.env.CASHFREE_WEBHOOK_SECRET || integ.cashfreeWebhookSecret || secretKey;
  const enabled = Boolean((integ.cashfreeEnabled !== false) && appId && secretKey);
  const simulatorAllowed = process.env.ALLOW_SANDBOX_SIMULATOR === 'true';
  const baseUrl = env === 'production'
    ? 'https://api.cashfree.com/pg'
    : 'https://sandbox.cashfree.com/pg';

  return { env, appId, secretKey, webhookSecret, enabled, simulatorAllowed, baseUrl };
}

async function createCashfreeOrder(cfg, order, customer, returnUrl) {
  if (!cfg.enabled) {
    if (cfg.simulatorAllowed) {
      return {
        mode: 'simulator',
        env: 'sandbox',
        gatewayOrderId: order.order_number,
        paymentSessionId: `sim_session_${crypto.randomBytes(10).toString('hex')}`,
        orderAmount: order.total
      };
    }
    throw Object.assign(
      new Error('Cashfree payment gateway credentials are not configured. Please configure CASHFREE_APP_ID and CASHFREE_SECRET_KEY in Admin → Administration → Integrations or environment variables.'),
      { status: 503, code: 'CASHFREE_NOT_CONFIGURED' }
    );
  }

  const payload = {
    order_id: order.order_number,
    order_amount: Number(order.total),
    order_currency: 'INR',
    customer_details: {
      customer_id: customer.id || `cust_${order.customer_phone.slice(-10)}`,
      customer_name: customer.name,
      customer_email: customer.email || `${order.customer_phone.slice(-10)}@customer.amritdairy.local`,
      customer_phone: String(order.customer_phone).replace(/\D/g, '').slice(-10)
    },
    order_meta: {
      return_url: returnUrl
    }
  };

  const res = await fetch(`${cfg.baseUrl}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': '2023-08-01',
      'x-client-id': cfg.appId,
      'x-client-secret': cfg.secretKey,
      'x-idempotency-key': order.order_number
    },
    body: JSON.stringify(payload)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(
      new Error(data.message || `Cashfree order creation failed (${res.status})`),
      { status: 502, code: 'CASHFREE_API_ERROR', details: data }
    );
  }

  return {
    mode: 'cashfree',
    env: cfg.env,
    gatewayOrderId: data.order_id,
    paymentSessionId: data.payment_session_id,
    orderAmount: data.order_amount,
    raw: data
  };
}

async function verifyCashfreeOrder(cfg, gatewayOrderId) {
  if (!cfg.enabled) {
    throw Object.assign(
      new Error('Cashfree credentials not configured for live verification'),
      { status: 503, code: 'CASHFREE_NOT_CONFIGURED' }
    );
  }

  const res = await fetch(`${cfg.baseUrl}/orders/${encodeURIComponent(gatewayOrderId)}`, {
    headers: {
      'x-api-version': '2023-08-01',
      'x-client-id': cfg.appId,
      'x-client-secret': cfg.secretKey
    }
  });
  const orderData = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(orderData.message || 'Cashfree verification failed'), { status: 502 });
  }

  const payRes = await fetch(`${cfg.baseUrl}/orders/${encodeURIComponent(gatewayOrderId)}/payments`, {
    headers: {
      'x-api-version': '2023-08-01',
      'x-client-id': cfg.appId,
      'x-client-secret': cfg.secretKey
    }
  });
  const payments = await payRes.json().catch(() => []);
  const paidTx = Array.isArray(payments) ? payments.find(p => p.payment_status === 'SUCCESS') : null;

  return {
    orderStatus: orderData.order_status,
    orderAmount: Number(orderData.order_amount || 0),
    paymentId: paidTx?.cf_payment_id ? String(paidTx.cf_payment_id) : '',
    paid: orderData.order_status === 'PAID',
    raw: { orderData, payments }
  };
}

function verifyCashfreeWebhookSignature(cfg, rawBody, timestamp, signature) {
  const secret = cfg.webhookSecret || cfg.secretKey;
  if (!secret || !timestamp || !signature) return false;
  const signedPayload = `${timestamp}${rawBody}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('base64');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature).trim());
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function refundCashfreePayment(cfg, gatewayOrderId, amount, refundId) {
  if (!cfg.enabled) {
    if (cfg.simulatorAllowed) {
      return { mode: 'simulator', refund_status: 'SUCCESS', cf_refund_id: `sim_ref_${Date.now()}` };
    }
    throw Object.assign(new Error('Cashfree credentials not configured for refund'), { status: 503 });
  }
  const res = await fetch(`${cfg.baseUrl}/orders/${encodeURIComponent(gatewayOrderId)}/refunds`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': '2023-08-01',
      'x-client-id': cfg.appId,
      'x-client-secret': cfg.secretKey
    },
    body: JSON.stringify({
      refund_amount: Number(amount),
      refund_id: refundId,
      refund_note: 'Amrit Commerce admin refund'
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || 'Cashfree refund failed'), { status: 502 });
  return data;
}

module.exports = {
  getCashfreeConfig,
  createCashfreeOrder,
  verifyCashfreeOrder,
  verifyCashfreeWebhookSignature,
  refundCashfreePayment
};
