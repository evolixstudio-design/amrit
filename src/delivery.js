const { getSetting } = require('./db');
const { getShiprocketConfig } = require('./integrations/shiprocket');

function parseWeightKg(sizeStr) {
  const s = String(sizeStr || '').toLowerCase();
  const m = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|l|ml)/);
  if (!m) return 0.5;
  const val = Number(m[1]);
  const unit = m[2];
  if (unit === 'kg' || unit === 'l') return val;
  if (unit === 'g' || unit === 'ml') return val / 1000;
  return 0.5;
}

function isPastCutoff(cutoffStr) {
  if (!cutoffStr || !/^\d{2}:\d{2}$/.test(cutoffStr)) return false;
  const [ch, cm] = cutoffStr.split(':').map(Number);
  const now = new Date();
  const curMins = now.getHours() * 60 + now.getMinutes();
  return curMins > (ch * 60 + cm);
}

function getEligibleDeliveryMethods(db, { items = [], subtotal = 0, discountedSubtotal = 0, pin = '', requiresColdChain = false, paymentMethod = '' }) {
  const business = getSetting(db, 'business', {});
  const methods = db.prepare('SELECT * FROM delivery_methods WHERE active = 1 ORDER BY sort_order ASC, created_at ASC').all();
  const cleanPin = String(pin || '').trim();
  const hasPin = /^\d{6}$/.test(cleanPin);
  const localZones = String(business.localDeliveryZones || '').split(',').map(s => s.trim()).filter(Boolean);
  const isLocalZone = !hasPin || localZones.length === 0 || localZones.includes(cleanPin);

  const totalWeightKg = items.reduce((s, i) => s + parseWeightKg(i.size) * Number(i.qty || 1), 0);
  const hasAmbient = items.some(i => !['Fresh Dairy', 'Butter & Cream'].includes(i.cat));
  const hasChilled = requiresColdChain;
  const isMixedCart = hasAmbient && hasChilled;
  const mixedStrategy = business.mixedCartStrategy || 'block_chilled_outside_zone';

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const srCfg = getShiprocketConfig(db);
  const eligible = [];

  for (const m of methods) {
    const appCats = JSON.parse(m.applicable_categories_json || '[]');
    const appProds = JSON.parse(m.applicable_product_ids_json || '[]');
    const slots = JSON.parse(m.slots_json || '[]');
    const pinList = String(m.serviceable_pins || '').split(',').map(s => s.trim()).filter(Boolean);

    // 1. Category / Product eligibility
    if (appCats.length > 0 && items.length > 0) {
      const allInCat = items.every(i => appCats.includes(i.cat) || appProds.includes(i.id));
      if (!allInCat) {
        // If mixed cart and split_shipment enabled, ambient-only methods still qualify for ambient portion
        if (!(isMixedCart && mixedStrategy === 'split_shipment' && !hasPin)) continue;
        if (!(isMixedCart && mixedStrategy === 'split_shipment')) continue;
      }
    }
    if (appProds.length > 0 && items.length > 0) {
      const anyProd = items.some(i => appProds.includes(i.id));
      if (!anyProd) continue;
    }

    // 2. Perishable dairy check: non-cold-chain courier methods cannot ship fresh chilled dairy alone
    if (hasChilled && !m.cold_chain_supported && m.method_type !== 'pickup') {
      continue;
    }

    // 3. PIN code eligibility
    if (hasPin && pinList.length > 0 && !pinList.includes(cleanPin)) {
      continue;
    }
    if (hasPin && m.cold_chain_supported && pinList.length === 0 && localZones.length > 0 && !localZones.includes(cleanPin)) {
      continue;
    }

    // 4. Minimum order & Max weight checks
    if (subtotal > 0 && subtotal < Number(m.min_order || 0)) continue;
    if (Number(m.max_weight_kg || 0) > 0 && totalWeightKg > Number(m.max_weight_kg)) continue;

    // 5. Daily capacity check
    if (Number(m.daily_capacity || 0) > 0) {
      const usedToday = db.prepare(`
        SELECT COUNT(*) AS cnt FROM orders
        WHERE delivery_method_id = ? AND created_at LIKE ? AND status != 'Cancelled'
      `).get(m.id, `${todayPrefix}%`).cnt;
      if (usedToday >= Number(m.daily_capacity)) continue;
    }

    // 6. Shiprocket method requires credentials when selected outside local fallback
    let shiprocketLiveNote = '';
    if (m.method_type === 'shiprocket' && !srCfg.enabled) {
      shiprocketLiveNote = 'Shiprocket API credentials required for live courier sync';
    }

    // 7. Compute server-side fee
    let fee = Number(m.flat_charge || 0) + Math.round(totalWeightKg * Number(m.per_kg_charge || 0));
    if (m.free_threshold > 0 && discountedSubtotal >= m.free_threshold) {
      fee = 0;
    }
    const handling = Number(m.handling_charge || 0);
    const pastCutoff = isPastCutoff(m.cutoff_time);

    eligible.push({
      id: m.id,
      name: m.name,
      methodType: m.method_type,
      coldChainSupported: Boolean(m.cold_chain_supported),
      fee,
      handlingCharge: handling,
      totalDeliveryFee: fee + handling,
      freeThreshold: Number(m.free_threshold || 0),
      estimatedRange: pastCutoff ? `${m.estimated_range} (Next dispatch window after cutoff)` : m.estimated_range,
      codEligible: Boolean(m.cod_eligible),
      prepaidEligible: Boolean(m.prepaid_eligible),
      slots,
      cutoffTime: m.cutoff_time || '',
      pastCutoff,
      shiprocketLiveNote
    });
  }

  // Mixed cart or out-of-cold-chain diagnostic message
  let serviceabilityError = '';
  let mixedCartNotice = '';
  if (hasPin && hasChilled && !isLocalZone) {
    if (isMixedCart && mixedStrategy === 'split_shipment') {
      mixedCartNotice = `Cold-chain items require a separate local address; only ambient items can ship to PIN ${cleanPin}. Remove fresh chilled items to proceed.`;
      serviceabilityError = mixedCartNotice;
    } else {
      serviceabilityError = `Fresh chilled dairy cannot be delivered to PIN ${cleanPin}. Supported cold-chain PINs: ${localZones.slice(0, 6).join(', ')}.`;
    }
  } else if (hasPin && eligible.length === 0) {
    serviceabilityError = `No delivery method is available for PIN ${cleanPin} with the current cart weight or minimum order.`;
  }

  return {
    eligible,
    totalWeightKg: Number(totalWeightKg.toFixed(2)),
    isLocalZone,
    isMixedCart,
    serviceabilityError,
    mixedCartNotice
  };
}

module.exports = {
  parseWeightKg,
  getEligibleDeliveryMethods
};
