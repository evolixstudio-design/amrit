const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const getLocal = (k, d) => {
  try { const v = localStorage.getItem('amrit7-' + k); return v ? JSON.parse(v) : d; }
  catch { return d; }
};
const setLocal = (k, v) => {
  try { localStorage.setItem('amrit7-' + k, JSON.stringify(v)); } catch {}
};

const money = n => '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const state = {
  products: [],
  b2b: [],
  coupons: {},
  cms: {},
  settings: {},
  intelligence: { frequentlyPurchasedIds: [], boughtTogether: {} },
  reviewsByProduct: {},
  customer: null,
  customerOrders: [],
  customerAddresses: [],
  cart: getLocal('cart', {}),
  wishlist: getLocal('wishlist', []),
  viewed: getLocal('viewed', []),
  myOrderIds: getLocal('orderIds', []),
  ordersCache: [],
  appliedCoupon: getLocal('coupon', ''),
  paymentMethod: getLocal('paymentMethod', 'Prepaid (Cashfree)'),
  deliveryMethodId: getLocal('deliveryMethodId', ''),
  checkoutQuote: null,
  deliveryMethods: [],
  pin: getLocal('pin', ''),
  pinInfo: null,
  filterCat: 'All',
  sortBy: 'featured',
  inStockOnly: false,
  query: '',
  sessionId: getLocal('sid', `sid_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`),
  loaded: false
};
setLocal('sid', state.sessionId);

const categoryList = ['All', 'Ghee', 'Fresh Dairy', 'Butter & Cream', 'Ritual'];

async function api(url, options = {}) {
  const headers = { 'X-Requested-With': 'fetch', ...(options.headers || {}) };
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }
  const token = sessionStorage.getItem('amrit_admin_token');
  if (token && url.startsWith('/api/admin')) headers['Authorization'] = `Bearer ${token}`;
  const cToken = sessionStorage.getItem('amrit_cust_token');
  if (cToken && url.startsWith('/api/customer')) headers['Authorization'] = `Bearer ${cToken}`;

  const res = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (url.startsWith('/api/')) {
      const err = new Error('API unavailable (static demo mode)');
      err.status = res.status || 404;
      throw err;
    }
    data = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data;
}

function toast(msg, isError = false) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  if (isError) el.style.background = '#7c2f22';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

function trackEvent(eventType, extra = {}) {
  const urlParams = new URLSearchParams(location.search);
  api('/api/analytics/event', {
    method: 'POST',
    body: {
      eventType,
      sessionId: state.sessionId,
      utmSource: urlParams.get('utm_source') || '',
      ...extra
    }
  }).catch(() => {});

  // Forward to GA4 / Meta Pixel when configured
  const eventId = `${eventType}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (typeof window.gtag === 'function') {
    window.gtag('event', eventType, extra);
  }
  if (typeof window.fbq === 'function') {
    const fbMap = { product_view: 'ViewContent', add_to_cart: 'AddToCart', checkout_start: 'InitiateCheckout', purchase: 'Purchase', b2b_lead: 'Lead' };
    if (fbMap[eventType]) window.fbq('track', fbMap[eventType], extra.metadata || {}, { eventID: eventId });
  }
}

function injectMarketingPixels() {
  const s = state.settings || {};
  if (s.ga4MeasurementId && !document.getElementById('ga4Script')) {
    const sc = document.createElement('script');
    sc.id = 'ga4Script';
    sc.async = true;
    sc.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(s.ga4MeasurementId)}`;
    document.head.appendChild(sc);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', s.ga4MeasurementId);
    if (s.googleAdsId) window.gtag('config', s.googleAdsId);
  }
}

function countCart() {
  return Object.values(state.cart).reduce((a, b) => a + Number(b || 0), 0);
}
function itemCount(id) {
  return Number(state.cart[id] || 0);
}

function updateBadges() {
  const cnt = countCart();
  const cEl = $('#count');
  const mEl = $('#mobileCount');
  if (cEl) cEl.textContent = cnt;
  if (mEl) {
    mEl.textContent = cnt;
    mEl.style.display = cnt > 0 ? 'inline-flex' : 'none';
  }
  const sEl = $('#savedCountBadge');
  if (sEl) sEl.textContent = state.wishlist.length ? state.wishlist.length : '';
  const pEl = $('#headerPinText');
  if (pEl) pEl.textContent = state.pin ? `PIN ${state.pin}` : 'Delivery PIN';

  setLocal('cart', state.cart);
  setLocal('coupon', state.appliedCoupon);
  setLocal('wishlist', state.wishlist);
  setLocal('paymentMethod', state.paymentMethod);
  setLocal('pin', state.pin);
}

async function refreshStore() {
  try {
    const data = await api('/api/store');
    state.staticPreview = false;
    state.products = data.products || [];
    state.b2b = data.b2b || [];
    state.coupons = data.coupons || {};
    state.cms = data.cms || {};
    state.settings = data.settings || {};
    state.deliveryMethods = data.deliveryMethods || [];
    state.intelligence = data.intelligence || { frequentlyPurchasedIds: [], boughtTogether: {} };
    state.reviewsByProduct = data.reviewsByProduct || {};
  } catch (err) {
    console.warn('API /api/store unavailable, loading static catalog fallback:', err.message);
    try {
      const r = await fetch('/seed-catalog.json');
      if (r.ok) {
        const seed = await r.json();
        state.staticPreview = true;
        state.products = (seed.products || []).map(p => ({
          ...p,
          stock: p.stock ?? 25,
          featured: p.featured ?? p.id === 'd0',
          backImg: p.backImg || (p.img || '').replace('-front', '-back'),
          infoImg: p.infoImg || (p.img || '').replace('-front', '-info')
        }));
        state.b2b = (seed.b2b || []).map(b => ({
          ...b,
          backImg: b.backImg || (b.img || '').replace('-front', '-back'),
          infoImg: b.infoImg || (b.img || '').replace('-front', '-info')
        }));
        state.coupons = Object.fromEntries((seed.coupons || []).map(c => [c.code, c]));
        state.settings = {
          brandName: 'Amrit',
          businessName: 'Amrit Dairy & Agro Products',
          tagline: 'FARM-FRESH DAIRY',
          registeredAddress: 'Plot 14, Sardar Dairy Estate, SG Highway, Ahmedabad, Gujarat 380015',
          supportPhone: '+91 79 4000 1122',
          supportEmail: 'care@amritdairy.com',
          operatingHours: 'Mon–Sat, 7:00 AM – 8:00 PM IST',
          prepaidDiscountPct: 3,
          freeShippingThreshold: 999,
          defaultLocalShippingFee: 60,
          codEnabled: true,
          ...(seed.settings || {})
        };
        state.deliveryMethods = [
          { id: 'dm_cold_local', name: 'Local Cold-Chain Dairy Delivery', methodType: 'local', coldChainSupported: true, fee: 45, handlingCharge: 0, totalDeliveryFee: 45, freeThreshold: 999, estimatedRange: 'Same-day / Next morning cold-chain', codEligible: true },
          { id: 'dm_std_ambient', name: 'Standard Pan-India Courier (Ambient)', methodType: 'standard', coldChainSupported: false, fee: 60, handlingCharge: 0, totalDeliveryFee: 60, freeThreshold: 999, estimatedRange: '3-5 business days', codEligible: true },
          { id: 'dm_pickup', name: 'Amrit Dairy Farm Store Pickup', methodType: 'pickup', coldChainSupported: true, fee: 0, handlingCharge: 0, totalDeliveryFee: 0, freeThreshold: 0, estimatedRange: 'Ready in 2 hours', codEligible: true }
        ];
        state.cms = {
          announcement: seed.settings?.announcement || 'Farm-fresh dairy · Retail & wholesale · Cold-chain local delivery',
          hero: {
            eyebrow: 'Amrit · Farm-Fresh Dairy',
            headline: 'Everyday dairy, made for the way we cook.',
            subheadline: 'Bilona-inspired Gir Cow Ghee, fresh farm milk, soft paneer and cultured dairy crafted for daily Indian kitchens.',
            primaryCta: 'Shop the range',
            heroImage: '/assets/images/hero.webp'
          },
          brandStory: { heading: 'From calm pasture to daily table.', body: 'Every jar of Bilona ghee and batch of fresh paneer begins with slow soil regeneration, clean fodder, ethical grazing, and gentle cold-chain delivery.' },
          aboutUs: { heading: 'About Amrit Dairy & Agro Products', body: 'Amrit crafts small-batch bilona ghee, fresh milk, curd, paneer, white butter, and natural farming inputs for households and commercial buyers.' },
          faqs: [
            { q: 'Which products ship across India?', a: 'Gir Cow Ghee, Desi Cow Ghee, Buffalo Ghee, and Shuddh Pooja Ghee ship pan-India. Fresh Dairy requires local cold-chain zones.' },
            { q: 'How can I place a wholesale B2B order?', a: 'Use the B2B Wholesale tab to select commercial pack sizes and submit an instant RFQ.' }
          ],
          policies: {
            shipping: 'Ambient ghee dispatches pan-India within 24 hours. Fresh dairy ships in insulated local cold-chain slots.',
            returns: 'Chilled or sealed dairy items with transit damage can be reported within 24 hours of delivery for replacement.',
            cancellation: 'Orders may be cancelled prior to dispatch from your Order History.',
            refund: 'Approved refunds return to the original payment source within 5-7 business days.',
            privacy: 'Order contact and delivery information are used solely for fulfilment and customer support.',
            terms: 'Prices include applicable product packaging charges. Commercial MOQs apply to B2B quotes.'
          }
        };
      }
    } catch (e2) {
      console.warn('Static catalog fallback error:', e2);
    }
  }

  for (const pid of Object.keys(state.cart)) {
    const p = state.products.find(x => x.id === pid);
    if (!p || Number(p.stock || 0) <= 0) delete state.cart[pid];
    else if (state.cart[pid] > p.stock) state.cart[pid] = p.stock;
  }

  applyBusinessProfile();
  injectMarketingPixels();
  state.loaded = true;
}

function applyBusinessProfile() {
  const s = state.settings || {};
  const cms = state.cms || {};
  const brandName = s.brandName || s.storeName || 'Amrit';
  const top = $('#topbarAnnouncement');
  if (top && cms.announcement) top.textContent = cms.announcement;

  const bn = $('#brandNameText');
  if (bn) bn.textContent = brandName;
  const menuEl = $('#menu');
  if (menuEl && Array.isArray(cms.navigation) && cms.navigation.length) {
    const coreLinks = cms.navigation.filter(n => n && n.href && n.label).map(n => `<a href="${esc(n.href)}">${esc(n.label)}</a>`).join('');
    if (coreLinks) {
      menuEl.innerHTML = `${coreLinks}<a href="#saved">Saved <span class="badge-pill" id="savedCountBadge"></span></a><a href="#account">Account</a><a href="#admin">Admin</a>`;
    }
  }
  const fbn = $('#footerBrandText');
  if (fbn) fbn.textContent = brandName;
  const tag = $('#brandTagline');
  if (tag && s.tagline) tag.textContent = s.tagline;
  const ftag = $('#footerTagline');
  if (ftag && s.tagline) ftag.textContent = s.tagline;

  if (s.faviconUrl) {
    const fav = $('#siteFavicon');
    if (fav) fav.href = s.faviconUrl;
  }

  const addrEl = $('#footerAddress');
  if (addrEl) addrEl.textContent = s.registeredAddress || '';

  const sup = $('#footerSupport');
  if (sup) {
    const parts = [s.supportPhone, s.whatsappNumber ? `WhatsApp: ${s.whatsappNumber}` : '', s.supportEmail, s.operatingHours].filter(Boolean);
    sup.textContent = parts.join(' · ');
  }

  const comp = $('#footerCompliance');
  if (comp) {
    const cparts = [s.gstin ? `GSTIN: ${s.gstin}` : '', s.fssaiInfo ? `FSSAI: ${s.fssaiInfo}` : ''].filter(Boolean);
    comp.textContent = cparts.join(' · ');
  }

  const copyEl = $('#footerCopyright');
  if (copyEl) copyEl.textContent = `© ${new Date().getFullYear()} ${s.businessName || s.legalName || brandName}`;

  const socEl = $('#footerSocials');
  if (socEl) {
    const links = [
      ['Instagram', s.instagramUrl],
      ['Facebook', s.facebookUrl],
      ['YouTube', s.youtubeUrl],
      ['LinkedIn', s.linkedinUrl]
    ].filter(([, u]) => Boolean(u));
    socEl.innerHTML = links.map(([lbl, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer" style="display:inline;margin:0 8px">${lbl}</a>`).join('');
  }
}

function getOfferPrice(p) {
  const c = state.coupons[p.coupon];
  let afterCpn = p.price;
  if (c && (!c.minOrder || p.price >= c.minOrder)) {
    const disc = c.type === 'flat' ? Math.min(p.price, c.value) : Math.round(p.price * c.value / 100);
    afterCpn = Math.max(1, p.price - disc);
  }
  const prepaid = Number(state.settings?.prepaidDiscountPct ?? 3);
  return Math.max(1, afterCpn - Math.round(afterCpn * prepaid / 100));
}

function getDiscountPct(p) {
  if (!p.mrp || p.mrp <= p.price) return 0;
  return Math.round((1 - p.price / p.mrp) * 100);
}

function computeLocalQuote(paymentMethod = state.paymentMethod) {
  const items = [];
  let subtotal = 0;
  let requiresColdChain = false;
  for (const p of state.products) {
    const qty = itemCount(p.id);
    if (qty > 0) {
      const lineTotal = qty * p.price;
      subtotal += lineTotal;
      if (['Fresh Dairy', 'Butter & Cream'].includes(p.cat)) requiresColdChain = true;
      items.push({ ...p, qty, lineTotal });
    }
  }
  const code = (state.appliedCoupon || '').trim().toUpperCase();
  const c = code ? state.coupons[code] : null;
  let couponDiscount = 0;
  let couponError = '';
  if (code && !c) couponError = 'Invalid or inactive coupon';
  else if (c && subtotal < (c.minOrder || 0)) couponError = `Minimum order ${money(c.minOrder)} required for ${code}`;
  else if (c && subtotal > 0) {
    let elig = subtotal;
    if (c.scope === 'category' && c.scopeValue) elig = items.filter(i => i.cat === c.scopeValue).reduce((s, i) => s + i.lineTotal, 0);
    else if (c.scope === 'product' && c.scopeValue) elig = items.filter(i => i.id === c.scopeValue).reduce((s, i) => s + i.lineTotal, 0);
    if (elig === 0) couponError = `${code} does not apply to items in your bag`;
    else couponDiscount = c.type === 'flat' ? Math.min(elig, Math.round(c.value)) : Math.round(elig * c.value / 100);
  }

  const afterCoupon = Math.max(0, subtotal - couponDiscount);
  const prepaidPct = Number(state.settings?.prepaidDiscountPct ?? 3);
  const isPrepaid = String(paymentMethod || '').toLowerCase().includes('prepaid');
  const prepaidDiscount = afterCoupon > 0 && isPrepaid ? Math.round(afterCoupon * prepaidPct / 100) : 0;
  const discountedSubtotal = Math.max(0, afterCoupon - prepaidDiscount);
  const taxRate = Number(state.settings?.taxRatePct ?? 0);
  const taxAmount = taxRate > 0 ? Math.round(discountedSubtotal * taxRate / 100) : 0;
  const freeThreshold = Number(state.settings?.freeShippingThreshold ?? 999);
  const baseShip = Number(state.settings?.defaultLocalShippingFee ?? 60);
  const shippingFee = discountedSubtotal === 0 || discountedSubtotal >= freeThreshold ? 0 : baseShip;
  const total = discountedSubtotal + taxAmount + shippingFee;

  return {
    items, subtotal, couponCode: c && !couponError ? code : '', couponError,
    couponDiscount, prepaidDiscount, taxAmount, shippingFee, freeShippingThreshold: freeThreshold,
    requiresColdChain, total
  };
}

function toggleMenu() {
  const open = $('#menu').classList.toggle('open');
  $('#mobileMenuShade').hidden = !open;
}
function closeMenu() {
  $('#menu')?.classList.remove('open');
  const sh = $('#mobileMenuShade');
  if (sh) sh.hidden = true;
}

function clearSearch() {
  state.query = '';
  const inp = $('#search');
  if (inp) inp.value = '';
  $('#searchClear').hidden = true;
  $('#searchSuggestBox').hidden = true;
  render(false);
}

function toggleWishlist(id) {
  const idx = state.wishlist.indexOf(id);
  if (idx >= 0) { state.wishlist.splice(idx, 1); toast('Removed from saved'); }
  else { state.wishlist.unshift(id); toast('Saved to wishlist'); }
  updateBadges();
  render(false);
}

function add(id, n = 1) {
  const p = state.products.find(x => x.id === id);
  if (!p || Number(p.stock || 0) <= 0) return toast('Currently out of stock', true);
  const next = (state.cart[id] || 0) + n;
  if (next > p.stock) {
    state.cart[id] = p.stock;
    toast(`Only ${p.stock} unit(s) available`);
  } else {
    state.cart[id] = next;
    toast(`Added Amrit ${p.name} to bag`);
    trackEvent('add_to_cart', { productId: p.id, category: p.cat, metadata: { value: p.price, currency: 'INR' } });
  }
  updateBadges();
  if ($('#overlay').innerHTML && $('.drawer')) openCart();
  else render(false);
}

function change(id, n) {
  if (!state.cart[id]) return;
  const p = state.products.find(x => x.id === id);
  const maxStock = p ? Number(p.stock || 0) : 99;
  state.cart[id] += n;
  if (state.cart[id] <= 0) delete state.cart[id];
  else if (state.cart[id] > maxStock) {
    state.cart[id] = maxStock;
    toast(`Stock limit (${maxStock}) reached`);
  }
  updateBadges();
  if ($('#overlay').innerHTML && $('.drawer')) openCart();
  else render(false);
}

function applyCoupon(code) {
  code = String(code || '').trim().toUpperCase();
  if (!code) return toast('Enter a coupon code', true);
  state.appliedCoupon = code;
  const q = computeLocalQuote();
  if (q.couponError) {
    state.appliedCoupon = '';
    updateBadges();
    return toast(q.couponError, true);
  }
  updateBadges();
  if ($('#overlay').innerHTML && $('.drawer')) openCart();
  else render(false);
  toast(`Coupon ${code} applied`);
}

function removeCoupon() {
  state.appliedCoupon = '';
  updateBadges();
  if ($('#overlay').innerHTML && $('.drawer')) openCart();
  else render(false);
}

function openPinModal() {
  $('#overlay').innerHTML = `
    <div class="drawer-shade" onclick="closeCart()"></div>
    <div class="modal-card" style="max-width:420px">
      <div class="section-head" style="margin-bottom:10px">
        <h3 class="serif" style="font-size:24px">Check Delivery Zone</h3>
        <button type="button" class="iconbtn sm" onclick="closeCart()">×</button>
      </div>
      <p class="muted" style="font-size:13px">Fresh chilled dairy delivers in local cold-chain PINs. Ghee &amp; Ritual packs ship pan-India.</p>
      <form class="form-grid" style="margin-top:14px" onsubmit="event.preventDefault(); checkHeaderPin();">
        <div class="field"><label>6-digit PIN Code</label><input id="pinModalInput" pattern="\\d{6}" maxlength="6" required value="${esc(state.pin)}" placeholder="e.g. 380015" /></div>
        <button type="submit" class="iconbtn primary">Check Availability</button>
      </form>
      <div id="pinModalResult" style="margin-top:12px;font-size:13px"></div>
    </div>`;
}

async function checkHeaderPin() {
  const pin = ($('#pinModalInput')?.value || '').trim();
  if (!/^\d{6}$/.test(pin)) return toast('Enter a valid 6-digit PIN', true);
  state.pin = pin;
  updateBadges();
  try {
    const [ambient, chilled] = await Promise.all([
      api('/api/shipping/serviceability', { method: 'POST', body: { pin, requiresColdChain: false } }),
      api('/api/shipping/serviceability', { method: 'POST', body: { pin, requiresColdChain: true } })
    ]);
    state.pinInfo = { ambient, chilled };
    const box = $('#pinModalResult');
    if (box) {
      box.innerHTML = `
        <div class="bullet-list" style="margin-top:0">
          <div><b>Ghee &amp; Ritual (Ambient)</b>${ambient.serviceable ? `Available · ${esc(ambient.carrier || 'Standard delivery')}` : esc(ambient.reason)}</div>
          <div><b>Fresh Chilled Dairy</b>${chilled.serviceable ? `Available · ${esc(chilled.carrier)}` : esc(chilled.reason)}</div>
        </div>`;
    }
  } catch (err) {
    toast(err.message, true);
  }
}

function goCat(c) {
  state.filterCat = c;
  trackEvent('category_visit', { category: c });
  if (location.hash !== '#shop') location.hash = 'shop';
  else render(false);
}

function renderCats() {
  return `<div class="cat-row">${categoryList.map(c => `
    <button type="button" class="cat-chip ${state.filterCat === c && location.hash.startsWith('#shop') ? 'active' : ''}" onclick="goCat('${c}')">${c}</button>
  `).join('')}</div>`;
}

function headerBlock(title, desc, actions = '') {
  return `<div class="section-head"><div><h2>${title}</h2>${desc ? `<p>${desc}</p>` : ''}</div>${actions}</div>`;
}

function productCard(p) {
  const stock = Number(p.stock || 0);
  const inBag = itemCount(p.id);
  const disc = getDiscountPct(p);
  const saved = state.wishlist.includes(p.id);
  const slugRef = p.slug || p.id;
  const stockBadge = stock === 0
    ? `<span class="stock-tag out">Out of stock</span>`
    : stock <= 5
      ? `<span class="stock-tag low">Only ${stock} left</span>`
      : '';

  return `<article class="product-card">
    <div class="card-top-row">
      ${disc > 0 ? `<span class="offer-badge">${disc}% OFF</span>` : `<span class="offer-badge">${esc(p.tag || p.cat)}</span>`}
      <button type="button" class="wish-btn ${saved ? 'saved' : ''}" onclick="toggleWishlist('${p.id}')" aria-label="Save ${esc(p.name)}">${saved ? '♥' : '♡'}</button>
    </div>
    <a class="prod-media" href="#product/${esc(slugRef)}">
      <img src="${esc(p.img)}" alt="Amrit ${esc(p.name)}" loading="lazy" />
      ${stockBadge}
    </a>
    <div class="prod-meta-row">
      <span>${esc(p.cat)}</span>
      <span>${esc(p.size)}</span>
    </div>
    <a href="#product/${esc(slugRef)}"><h3 class="prod-title">Amrit ${esc(p.name)}</h3></a>
    <p class="prod-sub">${esc(p.subtitle)}</p>
    ${p.reviewsCount > 0 ? `<div class="rating"><span class="star">★</span><b>${p.rating}</b><span class="muted">(${p.reviewsCount})</span></div>` : ''}
    <div class="price-block">
      <div class="price-row">
        <strong class="sale">${money(p.price)}</strong>
        ${p.mrp > p.price ? `<span class="mrp">${money(p.mrp)}</span>` : ''}
      </div>
      ${p.coupon ? `<div class="offer-line">As low as ${money(getOfferPrice(p))} with ${esc(p.coupon)} + prepaid</div>` : ''}
    </div>
    <div class="card-cta-row">
      ${inBag
        ? `<div class="qty"><button type="button" onclick="change('${p.id}',-1)">−</button><b>${inBag}</b><button type="button" onclick="change('${p.id}',1)">+</button></div>`
        : `<button type="button" class="add-btn" ${stock === 0 ? 'disabled' : ''} onclick="add('${p.id}')">${stock === 0 ? 'Sold out' : 'ADD'}</button>`}
      <a class="detail-link-btn" href="#product/${esc(slugRef)}">View</a>
    </div>
  </article>`;
}

function b2bCard(p) {
  const ref = p.slug || p.id;
  return `<article class="product-card">
    <div class="card-top-row">
      <span class="offer-badge">MOQ ${esc(p.moq)}</span>
      <span class="muted" style="font-size:12px">${esc(p.packs)}</span>
    </div>
    <a class="prod-media" href="#b2b/${esc(ref)}">
      <img src="${esc(p.img)}" alt="${esc(p.name)}" loading="lazy" />
    </a>
    <div class="prod-meta-row"><span>${esc(p.cat)}</span><span>Commercial</span></div>
    <a href="#b2b/${esc(ref)}"><h3 class="prod-title">${esc(p.name)}</h3></a>
    <p class="prod-sub">${esc(p.use)}</p>
    <div class="card-cta-row">
      <a class="add-btn" style="display:inline-flex;align-items:center;justify-content:center" href="#quote/${p.id}">Request Quote</a>
      <a class="detail-link-btn" href="#b2b/${esc(ref)}">Specs</a>
    </div>
  </article>`;
}

function farmStoryMarkup() {
  return `<div class="farm-viewport"><iframe title="Living farm: ploughing, rain, growth and grazing" loading="lazy" scrolling="no" src="/farm-story.html"></iframe></div>`;
}

function home() {
  const hero = state.cms.hero || {};
  const promo = state.cms.promoBanner || {};
  const story = state.cms.brandStory || {};
  const flagship = state.products.find(p => p.featured) || state.products[0];
  const featured = state.products.slice(0, 6);
  const fresh = state.products.filter(p => p.cat === 'Fresh Dairy').slice(0, 4);
  const recentIds = state.viewed.filter(id => state.products.some(p => p.id === id)).slice(0, 4);
  const recentProds = recentIds.map(id => state.products.find(p => p.id === id)).filter(Boolean);
  const freqIds = (state.intelligence?.frequentlyPurchasedIds || []).filter(id => state.products.some(p => p.id === id));
  const freqProds = freqIds.map(id => state.products.find(p => p.id === id)).filter(Boolean);

  return `
  <section class="hero">
    <div class="wrap hero-shell">
      <div class="hero-grid">
        <div class="hero-copy">
          <span class="eyebrow">${esc(hero.eyebrow || 'Amrit · Farm-Fresh Dairy')}</span>
          <h1>${esc(hero.headline || 'Everyday dairy, made for the way we cook.')}</h1>
          <p>${esc(hero.subheadline || 'Pure Gir Cow Ghee, fresh milk, paneer and cultured dairy staples crafted for daily kitchens.')}</p>
          <div class="hero-actions">
            <a class="iconbtn primary" href="#shop">${esc(hero.primaryCta || 'Shop the range')}</a>
            <a class="iconbtn" href="#product/${esc(flagship?.slug || 'd0')}">${esc(hero.secondaryCta || 'Explore Gir Cow Ghee')}</a>
          </div>
        </div>
        <div class="hero-media">
          <img src="${esc(hero.heroImage || '/assets/images/hero.webp')}" alt="Amrit dairy range" fetchpriority="high" />
        </div>
      </div>
    </div>
  </section>

  ${flagship ? `
  <section class="section" style="padding:8px 0 18px">
    <div class="wrap">
      <div class="flagship-bar">
        <img src="${esc(flagship.img)}" alt="Amrit ${esc(flagship.name)}" />
        <div>
          <span class="eyebrow">Flagship Product</span>
          <h2 class="serif" style="font-size:24px;margin-top:4px">Amrit ${esc(flagship.name)} (${esc(flagship.size)})</h2>
          <p class="muted" style="font-size:13.5px;margin-top:4px">${esc(promo.subtitle || flagship.desc)}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="iconbtn primary" href="#product/${esc(flagship.slug || flagship.id)}">Shop Flagship · ${money(flagship.price)}</a>
        </div>
      </div>
    </div>
  </section>` : ''}

  <section class="category-strip"><div class="wrap">${renderCats()}</div></section>

  <section class="section">
    <div class="wrap">
      ${headerBlock('The Dairy Range', 'Transparent MRP, sale pricing, and verified pack details.', "<a class='iconbtn sm' href='#shop'>View all</a>")}
      <div class="product-rail">${featured.map(productCard).join('')}</div>
    </div>
  </section>

  ${recentProds.length ? `
  <section class="section" style="padding-top:10px">
    <div class="wrap">
      ${headerBlock('Recently Viewed', 'Pick up where you left off.')}
      <div class="grid">${recentProds.map(productCard).join('')}</div>
    </div>
  </section>` : ''}

  ${freqProds.length ? `
  <section class="section" style="padding-top:10px">
    <div class="wrap">
      ${headerBlock('Frequently Purchased', 'Popular daily staples based on verified orders.')}
      <div class="grid">${freqProds.slice(0, 4).map(productCard).join('')}</div>
    </div>
  </section>` : ''}

  <section class="section farm-feature">
    <div class="wrap">
      ${headerBlock(esc(story.heading || 'The rhythm of the farm'), esc(story.body || 'Soil, rain, growth and grazing across every season.'))}
      ${farmStoryMarkup()}
      <div class="farm-story-footer"><span>Soil · Rain · Growth · Grazing</span><a href="#story">Read our farm story</a></div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      ${headerBlock('Fresh Dairy Essentials', 'Milk, paneer, curd and chhas delivered in verified cold-chain zones.')}
      <div class="grid">${fresh.map(productCard).join('')}</div>
    </div>
  </section>

  <section class="section">
    <div class="wrap split">
      <div class="info-panel">
        <h2 class="serif" style="font-size:28px">Commercial &amp; Agro B2B Portal</h2>
        <p class="muted" style="margin-top:8px">Separate wholesale portal for Vermicompost, PROM Manure, Panchagavya, Jeevamrit, Nursery Pots and Cow-Dung Ritual Inputs with MOQ &amp; quotation requests.</p>
        <div class="hero-actions"><a class="iconbtn primary" href="#b2b">Open B2B Portal</a></div>
      </div>
      <div class="info-panel">
        <h2 class="serif" style="font-size:28px">Freshness &amp; Delivery Standards</h2>
        <p class="muted" style="margin-top:8px">${esc(state.settings.coldChainNote || 'Ambient ghee ships pan-India while fresh chilled dairy serves verified local cold-chain PINs.')}</p>
        <div class="hero-actions"><button type="button" class="iconbtn" onclick="openPinModal()">Check Delivery PIN</button><a class="iconbtn" href="#contact">Contact Support</a></div>
      </div>
    </div>
  </section>`;
}

function smartMatches(p, q) {
  if (!q) return true;
  const hay = `${p.name} ${p.cat} ${p.subtitle} ${p.desc} ${p.tag}`.toLowerCase();
  const ql = q.toLowerCase().trim();
  if (hay.includes(ql)) return true;
  const syns = { makhan: 'makkhan', buttermilk: 'chhas', chaas: 'chhas', curd: 'dahi', yogurt: 'dahi', cream: 'malai', clarified: 'ghee' };
  for (const [k, v] of Object.entries(syns)) {
    if (ql.includes(k) && hay.includes(v)) return true;
  }
  return false;
}

function shop() {
  let list = state.products.filter(p => {
    const matchCat = state.filterCat === 'All' || p.cat === state.filterCat;
    const matchQuery = smartMatches(p, state.query);
    const matchStock = !state.inStockOnly || Number(p.stock || 0) > 0;
    return matchCat && matchQuery && matchStock;
  });

  if (state.sortBy === 'price-asc') list.sort((a, b) => a.price - b.price);
  else if (state.sortBy === 'price-desc') list.sort((a, b) => b.price - a.price);
  else if (state.sortBy === 'discount') list.sort((a, b) => getDiscountPct(b) - getDiscountPct(a));
  else list.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || a.sortOrder - b.sortOrder);

  return `<section class="section">
    <div class="wrap">
      ${headerBlock('Dairy Catalogue', 'Pure ghee, cultured butter, fresh milk and everyday staples.')}
      ${renderCats()}
      <div class="shop-toolbar">
        <div class="muted" style="font-size:13px">Showing <b>${list.length}</b> product${list.length === 1 ? '' : 's'} ${state.query ? `for "${esc(state.query)}"` : ''}</div>
        <div class="shop-toolbar-controls">
          <label class="toggle-pill"><input type="checkbox" ${state.inStockOnly ? 'checked' : ''} onchange="state.inStockOnly=this.checked; render(false)" /> In stock only</label>
          <select aria-label="Sort products" onchange="state.sortBy=this.value; render(false)">
            <option value="featured" ${state.sortBy === 'featured' ? 'selected' : ''}>Sort: Featured</option>
            <option value="price-asc" ${state.sortBy === 'price-asc' ? 'selected' : ''}>Price: Low to High</option>
            <option value="price-desc" ${state.sortBy === 'price-desc' ? 'selected' : ''}>Price: High to Low</option>
            <option value="discount" ${state.sortBy === 'discount' ? 'selected' : ''}>Biggest Savings</option>
          </select>
        </div>
      </div>
      <div class="grid" style="margin-top:16px">
        ${list.map(productCard).join('') || `<div class="empty" style="grid-column:1/-1">No matching dairy products found. <button class="iconbtn sm" onclick="state.filterCat='All'; clearSearch();">Reset filters</button></div>`}
      </div>
    </div>
  </section>`;
}

function savedPage() {
  const items = state.products.filter(p => state.wishlist.includes(p.id));
  return `<section class="section">
    <div class="wrap">
      ${headerBlock('Saved Items', 'Your shortlisted dairy items.')}
      <div class="grid">${items.map(productCard).join('') || `<div class="empty" style="grid-column:1/-1">No saved items yet.</div>`}</div>
    </div>
  </section>`;
}

function storyPage() {
  const story = state.cms.brandStory || {};
  return `<section class="section farm-feature">
    <div class="wrap">
      <div class="eyebrow" style="margin-bottom:8px">Our Roots</div>
      ${headerBlock(esc(story.heading || 'The Living Farm'), esc(story.body || 'Soil, rain, crop growth and grazing.'))}
      ${farmStoryMarkup()}
      <div class="farm-story-footer"><span>Soil · Rain · Growth · Grazing</span><a href="#shop">Explore Dairy Range</a></div>
    </div>
  </section>`;
}

function selectGallerySlide(idx) {
  const stage = $('#pdpGalleryStage');
  if (!stage) return;
  stage.scrollTo({ left: stage.clientWidth * idx, behavior: 'smooth' });
  $$('.thumbs button').forEach((b, i) => b.classList.toggle('active', i === idx));
}

function productPage(slugOrId) {
  const p = state.products.find(x => x.id === slugOrId || x.slug === slugOrId);
  if (!p) {
    return `<section class="center"><h2>Product not found</h2><div class="hero-actions" style="justify-content:center;margin-top:14px"><a class="iconbtn primary" href="#shop">Back to shop</a></div></section>`;
  }

  if (!state.viewed.includes(p.id)) {
    state.viewed = [p.id, ...state.viewed].slice(0, 8);
    setLocal('viewed', state.viewed);
  }
  trackEvent('product_view', { productId: p.id, category: p.cat, metadata: { value: p.price, currency: 'INR' } });

  const stock = Number(p.stock || 0);
  const inBag = itemCount(p.id);
  const saved = state.wishlist.includes(p.id);
  const slides = [
    { label: 'Front Pack', src: p.img },
    { label: 'Back Label', src: p.backImg || p.img },
    { label: 'Information Guide', src: p.infoImg || p.img }
  ];
  const reviews = state.reviewsByProduct[p.id] || [];

  // Blinkit-style Frequently Bought Together / Related (strictly B2C only!)
  const fbtIds = state.intelligence?.boughtTogether?.[p.id] || [];
  let related = fbtIds.map(id => state.products.find(x => x.id === id)).filter(Boolean);
  if (related.length < 4) {
    const more = state.products.filter(x => x.id !== p.id && !related.some(r => r.id === x.id) && (x.cat === p.cat || x.featured));
    related = [...related, ...more].slice(0, 4);
  }

  return `<section class="section">
    <div class="wrap detail-layout">
      <div class="gallery-panel">
        <div class="gallery-stage" id="pdpGalleryStage">
          ${slides.map(s => `<div class="gallery-slide"><img src="${esc(s.src)}" alt="Amrit ${esc(p.name)} — ${esc(s.label)}" /></div>`).join('')}
        </div>
        <div class="thumbs">
          ${slides.map((s, i) => `<button type="button" class="${i === 0 ? 'active' : ''}" onclick="selectGallerySlide(${i})">${s.label}</button>`).join('')}
        </div>
        <p class="muted" style="font-size:12px;margin-top:10px">Swipe on mobile or select a view above. Tap artwork to zoom.</p>
      </div>

      <div class="detail-panel">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="eyebrow">${esc(p.cat)} · ${esc(p.sku)}</span>
          <button type="button" class="wish-btn ${saved ? 'saved' : ''}" onclick="toggleWishlist('${p.id}')">${saved ? '♥' : '♡'}</button>
        </div>
        <h1>Amrit ${esc(p.name)}</h1>
        <p class="muted" style="margin-top:8px">${esc(p.desc)}</p>
        <div class="chips">
          <span>Pack: ${esc(p.size)}</span>
          <span>${stock > 0 ? `${stock} in stock` : 'Out of stock'}</span>
          ${p.coupon ? `<span>Code: ${esc(p.coupon)}</span>` : ''}
        </div>
        <div class="price-row" style="margin-top:12px">
          <strong class="sale" style="font-size:28px">${money(p.price)}</strong>
          ${p.mrp > p.price ? `<span class="mrp">${money(p.mrp)}</span>` : ''}
          ${getDiscountPct(p) > 0 ? `<span class="offer-badge">${getDiscountPct(p)}% OFF</span>` : ''}
        </div>
        ${p.coupon ? `<div class="offer-line" style="margin-top:8px">Effective price ${money(getOfferPrice(p))} with ${esc(p.coupon)} + prepaid discount</div>` : ''}

        <div class="detail-buy">
          <div class="qtyline">
            ${inBag ? `<div class="qty" style="width:130px"><button type="button" onclick="change('${p.id}',-1)">−</button><b>${inBag}</b><button type="button" onclick="change('${p.id}',1)">+</button></div>` : ''}
            <button type="button" class="iconbtn primary" ${stock === 0 ? 'disabled' : ''} onclick="add('${p.id}')">${stock === 0 ? 'Out of stock' : (inBag ? 'Add 1 more' : 'Add to bag')}</button>
            <button type="button" class="iconbtn" ${stock === 0 ? 'disabled' : ''} onclick="if(!itemCount('${p.id}')) add('${p.id}'); location.hash='checkout';">Buy now</button>
          </div>
        </div>

        <div class="bullet-list">
          <div><b>Ingredients</b>${esc(p.ingredients)}</div>
          <div><b>Allergens</b>${esc(p.allergens || 'Contains Milk')}</div>
          <div><b>Storage</b>${esc(p.store)}</div>
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap aplus-showcase">
      <div class="aplus-art"><img src="${esc(p.infoImg || p.img)}" alt="Product guide for Amrit ${esc(p.name)}" /></div>
      <div>
        <span class="eyebrow">A+ Product Guide</span>
        <h2 class="serif" style="font-size:32px;margin-top:6px">${esc(p.name)} in your kitchen</h2>
        <div class="aplus-benefits">${(p.why || []).map((w, i) => `<div class="aplus-benefit"><b>0${i + 1}</b><p style="font-size:13px">${esc(w)}</p></div>`).join('')}</div>
        <div class="aplus-2col">
          <div class="aplus-block"><h3>Ways to enjoy</h3><ul class="aplus-list">${(p.usage || []).map(u => `<li>${esc(u)}</li>`).join('')}</ul></div>
          <div class="aplus-block"><h3>Storage &amp; handling</h3><p class="muted" style="font-size:13.5px">${esc(p.store)}</p></div>
        </div>
        <div class="aplus-specs">
          <div><small>Pack size</small><strong>${esc(p.size)}</strong></div>
          <div><small>SKU</small><strong>${esc(p.sku)}</strong></div>
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap split">
      <div class="info-panel">
        <h3 class="serif" style="font-size:24px;margin-bottom:10px">Customer Reviews (${reviews.length})</h3>
        ${reviews.length ? reviews.map(r => `
          <div style="padding:10px 0;border-bottom:1px solid var(--line)">
            <b>${esc(r.author_name)}</b> · <span class="star">${'★'.repeat(r.rating)}</span> ${r.verified_purchase ? '<span class="offer-badge">Verified Buyer</span>' : ''}
            <p class="muted" style="font-size:13px;margin-top:4px">${esc(r.comment)}</p>
          </div>
        `).join('') : `<p class="muted" style="font-size:13.5px">No verified reviews submitted yet for this SKU.</p>`}
      </div>
      <form class="form-card" onsubmit="event.preventDefault(); submitProductReview('${p.id}');">
        <h3 class="serif" style="font-size:22px;margin-bottom:10px">Write a Review</h3>
        <div class="form-grid">
          <div class="form-2col">
            <div class="field"><label>Your Name *</label><input id="rvName" required /></div>
            <div class="field"><label>Order Phone (for Verified badge)</label><input id="rvPhone" placeholder="10-digit mobile" /></div>
          </div>
          <div class="field"><label>Rating</label><select id="rvRate"><option value="5">5 - Excellent</option><option value="4">4 - Good</option><option value="3">3 - Average</option><option value="2">2 - Fair</option><option value="1">1 - Poor</option></select></div>
          <div class="field"><label>Review *</label><textarea id="rvComment" required minlength="4" placeholder="Share your experience with this product…"></textarea></div>
          <button type="submit" class="iconbtn primary sm">Submit Review</button>
        </div>
      </form>
    </div>
  </section>

  ${related.length ? `
  <section class="section">
    <div class="wrap">
      ${headerBlock('Frequently Bought Together & Related', 'More consumer dairy from Amrit.')}
      <div class="grid">${related.map(productCard).join('')}</div>
    </div>
  </section>` : ''}

  <div class="sticky-pdp-bar">
    <div><b style="font-size:15px">${money(p.price)}</b> <span class="muted" style="font-size:12px">${esc(p.size)}</span></div>
    <button type="button" class="iconbtn primary sm" ${stock === 0 ? 'disabled' : ''} onclick="add('${p.id}')">${stock === 0 ? 'Sold out' : 'Add to bag'}</button>
  </div>`;
}

async function submitProductReview(productId) {
  try {
    await api('/api/reviews', {
      method: 'POST',
      body: {
        productId,
        authorName: $('#rvName').value.trim(),
        phone: $('#rvPhone').value.trim(),
        rating: Number($('#rvRate').value),
        comment: $('#rvComment').value.trim()
      }
    });
    toast('Review published');
    await refreshStore();
    render(false);
  } catch (err) { toast(err.message, true); }
}

// --- SEPARATE B2B STOREFRONT ---
function b2bPage() {
  return `<section class="section">
    <div class="wrap">
      ${headerBlock('Amrit Commercial · Farm Inputs & B2B Storefront', 'Dedicated wholesale catalogue for nurseries, agricultural distributors, and ritual retailers.', "<a class='iconbtn primary' href='#quote'>Request Bulk Quote</a>")}
      <div class="grid">${state.b2b.map(b2bCard).join('')}</div>
    </div>
  </section>`;
}

function b2bDetailPage(slugOrId) {
  const b = state.b2b.find(x => x.id === slugOrId || x.slug === slugOrId);
  if (!b) return `<section class="center"><h2>Commercial SKU not found</h2><a class="iconbtn primary" href="#b2b">Back to B2B</a></section>`;
  const slides = [
    { label: 'Front Pack', src: b.img },
    { label: 'Back Label', src: b.backImg || b.img },
    { label: 'Specification Guide', src: b.infoImg || b.img }
  ];
  const a = b.aplus || {};
  return `<section class="section">
    <div class="wrap detail-layout">
      <div class="gallery-panel">
        <div class="gallery-stage" id="pdpGalleryStage">${slides.map(s => `<div class="gallery-slide"><img src="${esc(s.src)}" alt="${esc(b.name)} — ${esc(s.label)}" /></div>`).join('')}</div>
        <div class="thumbs">${slides.map((s, i) => `<button type="button" class="${i === 0 ? 'active' : ''}" onclick="selectGallerySlide(${i})">${s.label}</button>`).join('')}</div>
      </div>
      <div class="detail-panel">
        <span class="eyebrow">Commercial B2B SKU · ${esc(b.sku)}</span>
        <h1>${esc(b.name)}</h1>
        <p class="muted" style="margin-top:8px">${esc(b.use)}</p>
        <div class="chips"><span>${esc(b.cat)}</span><span>Pack: ${esc(b.packs)}</span><span>MOQ: ${esc(b.moq)}</span></div>
        <div class="bullet-list">
          <div><b>Target Commercial Buyers</b>${esc(b.buyer)}</div>
          <div><b>Storage &amp; Handling</b>${esc(b.store)}</div>
        </div>
        <div class="hero-actions" style="margin-top:18px">
          <a class="iconbtn primary" href="#quote/${b.id}">Request Bulk Quotation</a>
          <a class="iconbtn" href="#b2b">All B2B Products</a>
        </div>
      </div>
    </div>
  </section>
  <section class="section">
    <div class="wrap aplus-2col">
      <div class="aplus-block"><h3>${esc(a.usageTitle || 'Commercial Applications')}</h3><ul class="aplus-list">${(a.usageCopy || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="aplus-block"><h3>${esc(a.careTitle || 'Specifications & Storage')}</h3><ul class="aplus-list">${(a.careCopy || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>
  </section>`;
}

function quotePage(id) {
  const p = state.b2b.find(x => x.id === id);
  return `<section class="section">
    <div class="wrap">
      <div class="form-card" style="max-width:720px;margin:auto">
        <span class="eyebrow">Wholesale RFQ</span>
        <h2 style="margin-top:6px">Request Commercial Pricing${p ? ` · ${esc(p.name)}` : ''}</h2>
        <form class="form-grid" style="margin-top:16px" onsubmit="event.preventDefault(); submitLead();">
          <div class="form-2col">
            <div class="field"><label>Business / Distributor Name *</label><input id="qBusiness" required /></div>
            <div class="field"><label>Contact Person</label><input id="qContact" /></div>
          </div>
          <div class="form-2col">
            <div class="field"><label>Commercial Product *</label>
              <select id="qProduct">${state.b2b.map(x => `<option value="${esc(x.name)}" data-id="${x.id}" ${p && x.id === p.id ? 'selected' : ''}>${esc(x.name)} (${esc(x.packs)})</option>`).join('')}</select>
            </div>
            <div class="field"><label>Monthly / Bulk Quantity *</label><input id="qQty" placeholder="e.g. 500 kg" required /></div>
          </div>
          <div class="form-2col">
            <div class="field"><label>City / State *</label><input id="qCity" required /></div>
            <div class="field"><label>Business Email *</label><input id="qEmail" type="email" required /></div>
          </div>
          <div class="field"><label>Phone</label><input id="qPhone" type="tel" /></div>
          <div class="field"><label>Requirement &amp; Delivery Notes</label><textarea id="qReq"></textarea></div>
          <button type="submit" class="iconbtn primary">Submit Wholesale Enquiry</button>
        </form>
      </div>
    </div>
  </section>`;
}

async function submitLead() {
  const sel = $('#qProduct');
  const productId = sel?.options[sel.selectedIndex]?.dataset?.id || '';
  if (state.staticPreview) {
    const refCode = `RFQ${Date.now().toString().slice(-6)}`;
    const demos = getLocal('demoLeads', []);
    demos.unshift({ id: `lead_${Date.now()}`, ref_code: refCode, business_name: $('#qBusiness').value.trim(), product_name: sel.value, quantity: $('#qQty').value.trim(), city: $('#qCity').value.trim(), email: $('#qEmail').value.trim(), phone: $('#qPhone').value.trim(), status: 'New', quote_amount: 0, assigned_to: '', follow_up_date: '' });
    setLocal('demoLeads', demos.slice(0, 20));
    location.hash = `quote-confirmation/${refCode}`;
    return;
  }
  try {
    const res = await api('/api/leads', {
      method: 'POST',
      body: {
        business: $('#qBusiness').value.trim(),
        contactName: $('#qContact').value.trim(),
        product: sel.value,
        productId,
        quantity: $('#qQty').value.trim(),
        city: $('#qCity').value.trim(),
        email: $('#qEmail').value.trim(),
        phone: $('#qPhone').value.trim(),
        details: $('#qReq').value.trim()
      }
    });
    trackEvent('b2b_lead', { productId, metadata: { product: sel.value } });
    location.hash = `quote-confirmation/${res.lead.refCode}`;
  } catch (err) { toast(err.message, true); }
}

// --- CART DRAWER ---
function openCart() {
  const q = computeLocalQuote();
  const availCoupons = Object.values(state.coupons);
  const progress = q.freeShippingThreshold > 0 ? Math.min(100, Math.round((q.subtotal / q.freeShippingThreshold) * 100)) : 100;
  const remaining = Math.max(0, q.freeShippingThreshold - (q.subtotal - q.couponDiscount - q.prepaidDiscount));

  $('#overlay').innerHTML = `
    <div class="drawer-shade" onclick="closeCart()"></div>
    <aside class="drawer" role="dialog" aria-label="Shopping bag">
      <div class="section-head" style="margin-bottom:8px">
        <div><h2 style="font-size:26px">Your Bag</h2><p class="muted" style="font-size:12px">${countCart()} item(s)</p></div>
        <button type="button" class="iconbtn sm" onclick="closeCart()">×</button>
      </div>
      ${q.items.length ? `
        <div class="ship-meter">
          ${remaining === 0 ? '<b>Free delivery unlocked</b>' : `Add <b>${money(remaining)}</b> more for free delivery`}
          <div class="ship-bar"><span style="width:${progress}%"></span></div>
        </div>
        <div style="flex:1;overflow-y:auto;margin-top:8px">
          ${q.items.map(p => `
            <div class="cart-item">
              <img src="${esc(p.img)}" alt="" />
              <div>
                <b>Amrit ${esc(p.name)}</b>
                <div class="muted" style="font-size:12px">${esc(p.size)} · ${money(p.price)}</div>
                <div class="qty" style="margin-top:6px;width:110px">
                  <button type="button" onclick="change('${p.id}',-1)">−</button>
                  <b>${p.qty}</b>
                  <button type="button" onclick="change('${p.id}',1)">+</button>
                </div>
              </div>
              <b>${money(p.lineTotal)}</b>
            </div>
          `).join('')}
        </div>
        <div class="coupon-box">
          <input id="couponInput" placeholder="Coupon code" value="${esc(state.appliedCoupon)}" />
          <button type="button" class="iconbtn sm" onclick="applyCoupon($('#couponInput').value)">Apply</button>
        </div>
        ${availCoupons.length ? `<div class="coupon-suggestions">${availCoupons.slice(0, 4).map(c => `<button type="button" class="coupon-chip" onclick="applyCoupon('${esc(c.code)}')">${esc(c.code)} · ${esc(c.label)}</button>`).join('')}</div>` : ''}
        <div class="summary">
          <div class="row"><span>Subtotal</span><b>${money(q.subtotal)}</b></div>
          <div class="row"><span>Coupon discount</span><b>− ${money(q.couponDiscount)}</b></div>
          <div class="row"><span>Prepaid bonus (${state.settings.prepaidDiscountPct || 3}%)</span><b>− ${money(q.prepaidDiscount)}</b></div>
          <div class="row"><span>Delivery</span><b>${q.shippingFee === 0 ? 'FREE' : money(q.shippingFee)}</b></div>
          <div class="row" style="padding-top:8px;border-top:1px solid #e6d9bb;font-size:15px"><span><b>Total</b></span><b>${money(q.total)}</b></div>
          ${q.couponCode ? `<div style="margin-top:8px;font-size:12px">Applied: <b>${esc(q.couponCode)}</b> <button type="button" style="border:0;background:none;cursor:pointer;color:var(--danger)" onclick="removeCoupon()">Remove</button></div>` : ''}
        </div>
        <div class="hero-actions" style="margin-top:12px">
          <a class="iconbtn primary" style="flex:1;justify-content:center" href="#checkout" onclick="closeCart()">Proceed to Checkout</a>
        </div>
      ` : `<div class="empty" style="margin:auto"><p>Your bag is empty.</p><div class="hero-actions" style="justify-content:center;margin-top:14px"><a class="iconbtn primary" href="#shop" onclick="closeCart()">Browse Dairy</a></div></div>`}
    </aside>`;
}

function closeCart() {
  const ov = $('#overlay');
  if (ov) ov.innerHTML = '';
}

async function fetchServerCheckoutQuote() {
  if (!countCart()) { state.checkoutQuote = null; return null; }
  if (state.staticPreview) {
    const q = computeLocalQuote(state.paymentMethod);
    const elig = (state.deliveryMethods || []).filter(m => !q.requiresColdChain || m.coldChainSupported);
    const sel = elig.find(m => m.id === state.deliveryMethodId) || elig[0] || null;
    const fee = sel ? (sel.freeThreshold > 0 && q.total >= sel.freeThreshold ? 0 : sel.fee) : q.shippingFee;
    state.checkoutQuote = {
      ...q,
      shippingFee: fee,
      total: Math.max(0, q.subtotal - q.couponDiscount - q.prepaidDiscount) + fee,
      eligibleDeliveryMethods: elig.map(m => ({ ...m, totalDeliveryFee: m.freeThreshold > 0 && q.subtotal >= m.freeThreshold ? 0 : m.fee })),
      selectedDeliveryMethod: sel,
      handlingCharge: 0,
      serviceabilityError: ''
    };
    return state.checkoutQuote;
  }
  try {
    const q = await api('/api/cart/quote', {
      method: 'POST',
      body: {
        cart: state.cart,
        coupon: state.appliedCoupon,
        paymentMethod: state.paymentMethod,
        pin: state.pin,
        phone: $('#cPhone')?.value.trim() || state.customer?.phone || '',
        deliveryMethodId: state.deliveryMethodId
      }
    });
    state.checkoutQuote = q;
    if (q.selectedDeliveryMethod && !state.deliveryMethodId) {
      state.deliveryMethodId = q.selectedDeliveryMethod.id;
      setLocal('deliveryMethodId', state.deliveryMethodId);
    }
    return q;
  } catch {
    state.checkoutQuote = {
      ...computeLocalQuote(state.paymentMethod),
      eligibleDeliveryMethods: [],
      selectedDeliveryMethod: null,
      handlingCharge: 0,
      serviceabilityError: ''
    };
    return state.checkoutQuote;
  }
}

function selectDeliveryMethod(dmId) {
  state.deliveryMethodId = dmId;
  setLocal('deliveryMethodId', dmId);
  fetchServerCheckoutQuote().then(updateCheckoutQuoteUi);
}

function trackAbandonedCartField() {
  if (!countCart()) return;
  const phone = $('#cPhone')?.value.trim() || '';
  const email = $('#cEmail')?.value.trim() || '';
  const name = $('#cName')?.value.trim() || '';
  if (phone.length < 10 && !email.includes('@')) return;
  api('/api/cart/abandon', {
    method: 'POST',
    body: { sessionId: state.sessionId, cart: state.cart, name, email, phone, pin: state.pin }
  }).catch(() => {});
}

function saveCheckoutDraft() {
  state.draftCheckout = {
    ...(state.draftCheckout || {}),
    name: $('#cName')?.value ?? state.draftCheckout?.name ?? '',
    phone: $('#cPhone')?.value ?? state.draftCheckout?.phone ?? '',
    email: $('#cEmail')?.value ?? state.draftCheckout?.email ?? '',
    pin: $('#cPin')?.value ?? state.draftCheckout?.pin ?? '',
    address: $('#cAddr')?.value ?? state.draftCheckout?.address ?? '',
    city: $('#cCity')?.value ?? state.draftCheckout?.city ?? '',
    slot: $('#cSlot')?.value ?? state.draftCheckout?.slot ?? ''
  };
}

function renderCheckoutPinWarn(q) {
  return q.serviceabilityError
    ? `<div style="padding:10px 12px;border-radius:8px;background:#fdecec;border:1px solid #f2c0bc;color:var(--danger);font-size:13px">${esc(q.serviceabilityError)}</div>`
    : '';
}

function renderCheckoutDeliveryBox(q) {
  const methods = q.eligibleDeliveryMethods || [];
  const selMethod = q.selectedDeliveryMethod || methods[0] || null;
  return `<label>Delivery Method ${state.pin ? `(for PIN ${esc(state.pin)})` : ''}</label>
    <div class="delivery-method-list">
      ${methods.length ? methods.map(m => `
        <label class="delivery-method-opt ${selMethod?.id === m.id ? 'active' : ''}">
          <div style="display:flex;gap:10px;align-items:flex-start">
            <input type="radio" name="dmChoice" value="${esc(m.id)}" ${selMethod?.id === m.id ? 'checked' : ''} onchange="selectDeliveryMethod('${esc(m.id)}')" />
            <div>
              <b>${esc(m.name)}</b>
              <div class="muted" style="font-size:12px">${esc(m.estimatedRange)} ${m.codEligible ? '· COD eligible' : '· Prepaid only'}</div>
            </div>
          </div>
          <b>${m.totalDeliveryFee === 0 ? 'FREE' : money(m.totalDeliveryFee)}</b>
        </label>
      `).join('') : `<div class="muted" style="font-size:13px;padding:8px 0">Enter a valid 6-digit PIN code to view eligible delivery methods.</div>`}
    </div>`;
}

function renderCheckoutSummaryRows(q) {
  const methods = q.eligibleDeliveryMethods || [];
  const selMethod = q.selectedDeliveryMethod || methods[0] || null;
  return `<div class="row"><span>Subtotal</span><b>${money(q.subtotal)}</b></div>
    <div class="row"><span>Coupon discount</span><b>− ${money(q.couponDiscount)}</b></div>
    <div class="row"><span>Prepaid bonus</span><b>− ${money(q.prepaidDiscount)}</b></div>
    ${q.taxAmount ? `<div class="row"><span>Taxes</span><b>${money(q.taxAmount)}</b></div>` : ''}
    <div class="row"><span>Delivery (${esc(selMethod?.name || 'Shipping')})</span><b>${q.shippingFee === 0 ? 'FREE' : money(q.shippingFee)}</b></div>
    ${q.handlingCharge ? `<div class="row"><span>Handling charge</span><b>${money(q.handlingCharge)}</b></div>` : ''}
    <div class="row" style="padding-top:8px;border-top:1px solid #e6d9bb;font-size:15.5px"><span><b>Total Payable</b></span><b>${money(q.total)}</b></div>`;
}

function updateCheckoutQuoteUi() {
  const q = state.checkoutQuote;
  if (!q) return;
  const methods = q.eligibleDeliveryMethods || [];
  const selMethod = q.selectedDeliveryMethod || methods[0] || null;
  const codAllowed = (state.settings.codEnabled !== false) && (!selMethod || selMethod.codEligible);
  const isCashfree = !codAllowed || state.paymentMethod.toLowerCase().includes('prepaid');
  if (!codAllowed && !state.paymentMethod.toLowerCase().includes('prepaid')) {
    state.paymentMethod = 'Prepaid (Cashfree)';
  }
  const blocked = Boolean(q.serviceabilityError) || (Boolean(state.pin) && methods.length === 0);

  const warnEl = $('#checkoutPinErrBox');
  if (warnEl) warnEl.innerHTML = renderCheckoutPinWarn(q);
  const delEl = $('#checkoutDeliveryBox');
  if (delEl) delEl.innerHTML = renderCheckoutDeliveryBox(q);
  const sumEl = $('#checkoutSummaryBox');
  if (sumEl) sumEl.innerHTML = renderCheckoutSummaryRows(q);

  const payEl = $('#cPay');
  if (payEl) {
    payEl.innerHTML = `<option value="Prepaid (Cashfree)" ${isCashfree ? 'selected' : ''}>Online Prepaid via Cashfree (${state.settings.prepaidDiscountPct || 3}% Bonus)</option>${codAllowed ? `<option value="Cash on delivery" ${!isCashfree ? 'selected' : ''}>Cash on Delivery</option>` : ''}`;
  }
  const btn = $('#placeOrderBtn');
  if (btn) {
    btn.disabled = blocked;
    btn.textContent = blocked ? 'Update PIN or Cart to Continue' : state.staticPreview ? `Place Demo Order · ${money(q.total)}` : isCashfree ? `Pay ${money(q.total)} via Cashfree` : `Place COD Order · ${money(q.total)}`;
  }
}

// --- CHECKOUT + CASHFREE + DELIVERY METHODS ---
function checkoutPage() {
  const localQ = computeLocalQuote(state.paymentMethod);
  if (!localQ.items.length) {
    return `<section class="center"><h2>Your bag is empty</h2><div class="hero-actions" style="justify-content:center;margin-top:14px"><a class="iconbtn primary" href="#shop">Shop Dairy</a></div></section>`;
  }

  const q = state.checkoutQuote || {
    ...localQ,
    eligibleDeliveryMethods: [],
    selectedDeliveryMethod: null,
    handlingCharge: 0,
    serviceabilityError: ''
  };
  if (!state.checkoutQuote && !state._fetchingCheckoutQuote) {
    state._fetchingCheckoutQuote = true;
    fetchServerCheckoutQuote().finally(() => {
      state._fetchingCheckoutQuote = false;
      updateCheckoutQuoteUi();
    });
  }

  const savedCust = { ...(state.customer || getLocal('customerInfo', {})), ...(state.draftCheckout || {}) };
  const methods = q.eligibleDeliveryMethods || [];
  const selMethod = q.selectedDeliveryMethod || methods[0] || null;
  const codAllowed = (state.settings.codEnabled !== false) && (!selMethod || selMethod.codEligible);
  const isCashfree = !codAllowed || state.paymentMethod.toLowerCase().includes('prepaid');
  if (!codAllowed && !state.paymentMethod.toLowerCase().includes('prepaid')) {
    state.paymentMethod = 'Prepaid (Cashfree)';
  }
  const cfStatus = state.settings.cashfreeConfigured
    ? `Cashfree Secure Gateway (${state.settings.cashfreeEnv})`
    : state.settings.cashfreeSimulator
      ? 'Cashfree Sandbox Simulator Ready'
      : 'Cashfree API credentials pending configuration';

  const slots = selMethod?.slots?.length ? selMethod.slots : ['Next available', 'Morning (6 AM – 9 AM)', 'Evening (5 PM – 8 PM)'];
  const blocked = Boolean(q.serviceabilityError) || (Boolean(state.pin) && methods.length === 0);

  return `<section class="section">
    <div class="wrap checkout-grid">
      <form class="form-card" onsubmit="event.preventDefault(); placeOrder();">
        <h2 class="serif" style="font-size:28px">Delivery &amp; Payment</h2>
        ${state.staticPreview ? `<div style="margin-top:12px;padding:10px 12px;border-radius:8px;background:#fef3c7;border:1px solid #f59e0b;color:#78350f;font-size:12.5px"><b>Static CDN Preview Mode:</b> Live SQLite checkout and Cashfree verification require running <code>server.js</code> on a Node.js (&ge;22.5) host and setting the <code>/api/*</code> proxy URL in <code>netlify.toml</code>.</div>` : ''}
        <div class="form-grid" style="margin-top:16px">
          <div class="form-2col">
            <div class="field"><label>Full Name *</label><input id="cName" required value="${esc(savedCust.name || '')}" onchange="trackAbandonedCartField()" /></div>
            <div class="field"><label>10-Digit Mobile *</label><input id="cPhone" type="tel" required pattern="\\d{10}" maxlength="10" value="${esc(savedCust.phone || '')}" onchange="trackAbandonedCartField()" /></div>
          </div>
          <div class="form-2col">
            <div class="field"><label>Email (for receipt)</label><input id="cEmail" type="email" value="${esc(savedCust.email || '')}" onchange="trackAbandonedCartField()" /></div>
            <div class="field">
              <label>Delivery PIN Code *</label>
              <div style="display:flex;gap:6px">
                <input id="cPin" required pattern="\\d{6}" maxlength="6" value="${esc(state.pin || savedCust.pin || '')}" onchange="verifyCheckoutPin(this.value)" />
                <button type="button" class="iconbtn sm" onclick="verifyCheckoutPin($('#cPin').value)">Check PIN</button>
              </div>
            </div>
          </div>
          <div id="checkoutPinErrBox">${renderCheckoutPinWarn(q)}</div>
          <div class="field"><label>Full Delivery Address *</label><textarea id="cAddr" required>${esc(savedCust.address || '')}</textarea></div>
          <div class="form-2col">
            <div class="field"><label>City</label><input id="cCity" value="${esc(savedCust.city || '')}" /></div>
            <div class="field"><label>Delivery Slot</label>
              <select id="cSlot">${slots.map(s => `<option>${esc(s)}</option>`).join('')}</select>
            </div>
          </div>

          <div class="field" id="checkoutDeliveryBox">${renderCheckoutDeliveryBox(q)}</div>

          <div class="field">
            <label>Payment Method</label>
            <select id="cPay" onchange="state.paymentMethod=this.value; setLocal('paymentMethod', this.value); fetchServerCheckoutQuote().then(updateCheckoutQuoteUi);">
              <option value="Prepaid (Cashfree)" ${isCashfree ? 'selected' : ''}>Online Prepaid via Cashfree (${state.settings.prepaidDiscountPct || 3}% Bonus)</option>
              ${codAllowed ? `<option value="Cash on delivery" ${!isCashfree ? 'selected' : ''}>Cash on Delivery</option>` : ''}
            </select>
            <small class="muted" style="display:block;margin-top:4px">${isCashfree ? cfStatus : 'Pay in cash or UPI upon delivery.'}</small>
          </div>
          <button type="submit" id="placeOrderBtn" class="iconbtn primary" style="width:100%" ${blocked ? 'disabled' : ''}>
            ${blocked ? 'Update PIN or Cart to Continue' : state.staticPreview ? `Place Demo Order · ${money(q.total)}` : isCashfree ? `Pay ${money(q.total)} via Cashfree` : `Place COD Order · ${money(q.total)}`}
          </button>
        </div>
      </form>

      <div class="form-card">
        <h2 class="serif" style="font-size:24px">Order Summary</h2>
        <div style="margin-top:10px">
          ${q.items.map(p => `
            <div class="cart-item">
              <img src="${esc(p.img)}" alt="" />
              <div><b>Amrit ${esc(p.name)}</b><div class="muted" style="font-size:12px">${esc(p.size)} × ${p.qty}</div></div>
              <b>${money(p.lineTotal)}</b>
            </div>
          `).join('')}
        </div>
        <div class="coupon-box">
          <input id="checkoutCouponInput" placeholder="Coupon code" value="${esc(state.appliedCoupon)}" />
          <button type="button" class="iconbtn sm" onclick="applyCoupon($('#checkoutCouponInput').value)">Apply</button>
        </div>
        <div class="summary" id="checkoutSummaryBox">${renderCheckoutSummaryRows(q)}</div>
        <p class="muted" style="font-size:12px;margin-top:10px">Need help? ${esc(state.settings.supportPhone || '')} · ${esc(state.settings.supportEmail || '')}</p>
      </div>
    </div>
  </section>`;
}

async function verifyCheckoutPin(pin) {
  if (!/^\d{6}$/.test(pin)) return;
  state.pin = pin;
  state.deliveryMethodId = '';
  updateBadges();
  await fetchServerCheckoutQuote();
  updateCheckoutQuoteUi();
}

async function placeOrder() {
  const btn = $('#placeOrderBtn');
  const payload = {
    name: $('#cName').value.trim(),
    phone: $('#cPhone').value.trim(),
    email: $('#cEmail').value.trim(),
    pin: $('#cPin').value.trim(),
    address: $('#cAddr').value.trim(),
    city: $('#cCity').value.trim(),
    slot: $('#cSlot').value,
    paymentMethod: $('#cPay').value,
    deliveryMethodId: state.deliveryMethodId,
    sessionId: state.sessionId,
    cart: state.cart,
    coupon: state.appliedCoupon,
    idempotencyKey: `idem_${state.sessionId}_${Object.entries(state.cart).map(([k, v]) => `${k}${v}`).join('')}_${Date.now().toString().slice(-6)}`
  };
  if (btn) btn.disabled = true;

  if (state.staticPreview) {
    const q = state.checkoutQuote || computeLocalQuote(payload.paymentMethod);
    const ordNum = `AM${Date.now().toString().slice(-6)}`;
    const demoOrder = {
      id: ordNum,
      orderNumber: ordNum,
      date: new Date().toISOString().slice(0, 10),
      status: 'Confirmed',
      paymentMethod: payload.paymentMethod,
      paymentStatus: payload.paymentMethod.toLowerCase().includes('prepaid') ? 'Paid' : 'Pending',
      customer: { name: payload.name, phone: payload.phone, email: payload.email, pin: payload.pin, address: payload.address, city: payload.city },
      slot: payload.slot,
      deliveryMethodName: q.selectedDeliveryMethod?.name || 'Local Delivery (Demo)',
      itemsList: q.items.map(i => ({ id: i.id, name: i.name, size: i.size, sku: i.sku || i.id.toUpperCase(), qty: i.qty, price: i.price, mrp: i.mrp, lineTotal: i.lineTotal })),
      subtotal: q.subtotal,
      coupon: q.couponCode || '',
      couponDiscount: q.couponDiscount || 0,
      prepaidDiscount: q.prepaidDiscount || 0,
      taxAmount: 0,
      shippingFee: q.shippingFee || 0,
      handlingCharge: 0,
      total: q.total,
      trackingNote: 'Static proposal preview order stored locally in browser'
    };
    const savedDemo = getLocal('demoOrders', []);
    setLocal('demoOrders', [demoOrder, ...savedDemo].slice(0, 20));
    state.pin = payload.pin;
    setLocal('customerInfo', { name: payload.name, phone: payload.phone, email: payload.email, pin: payload.pin, address: payload.address, city: payload.city });
    toast('Demo proposal order placed');
    finalizeOrderSuccess(demoOrder);
    return;
  }

  try {
    const res = await api('/api/orders', { method: 'POST', body: payload });
    const order = res.order;
    state.pin = payload.pin;
    setLocal('customerInfo', { name: payload.name, phone: payload.phone, email: payload.email, pin: payload.pin, address: payload.address, city: payload.city });

    if (res.cashfree) {
      if (res.cashfree.mode === 'simulator') {
        openCashfreeSimulatorModal(order);
        if (btn) btn.disabled = false;
        return;
      }
      await launchCashfreeSdkCheckout(res.cashfree.paymentSessionId, res.cashfree.env, order.orderNumber);
      return;
    }

    finalizeOrderSuccess(order);
  } catch (err) {
    toast(err.message || 'Checkout error', true);
    if (btn) btn.disabled = false;
  }
}

async function launchCashfreeSdkCheckout(paymentSessionId, env, orderNumber) {
  if (!window.Cashfree) {
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load Cashfree SDK'));
      document.head.appendChild(s);
    });
  }
  const cashfree = window.Cashfree({ mode: env === 'production' ? 'production' : 'sandbox' });
  await cashfree.checkout({ paymentSessionId, redirectTarget: '_modal' });
  const verifyRes = await api('/api/payments/cashfree/verify', { method: 'POST', body: { orderNumber } });
  if (verifyRes.verified) finalizeOrderSuccess(verifyRes.order);
  else {
    toast('Payment could not be verified or failed', true);
    await refreshStore();
    render(false);
  }
}

function openCashfreeSimulatorModal(order) {
  $('#overlay').innerHTML = `
    <div class="drawer-shade"></div>
    <div class="modal-card" style="max-width:460px">
      <span class="eyebrow">Cashfree Sandbox Simulator</span>
      <h3 class="serif" style="font-size:24px;margin-top:6px">Order ${esc(order.orderNumber)}</h3>
      <p class="muted" style="font-size:13.5px;margin-top:6px">Amount payable: <b>${money(order.total)}</b>. Simulate gateway outcome to verify server-side payment reconciliation:</p>
      <div class="hero-actions" style="margin-top:18px">
        <button type="button" id="cfSimSuccess" class="iconbtn primary" onclick="completeSimulatedCashfree('${esc(order.orderNumber)}', 'SUCCESS')">Simulate Payment Success</button>
        <button type="button" id="cfSimFail" class="iconbtn danger" onclick="completeSimulatedCashfree('${esc(order.orderNumber)}', 'FAILED')">Simulate Failure</button>
      </div>
    </div>`;
}

async function completeSimulatedCashfree(orderNumber, simulateOutcome) {
  try {
    const res = await api('/api/payments/cashfree/verify', { method: 'POST', body: { orderNumber, simulateOutcome } });
    closeCart();
    if (res.verified) {
      finalizeOrderSuccess(res.order);
    } else {
      toast('Payment failed — stock restored', true);
      await refreshStore();
      location.hash = `orders`;
    }
  } catch (err) {
    toast(err.message, true);
  }
}

async function finalizeOrderSuccess(order) {
  state.myOrderIds = [order.orderNumber, ...state.myOrderIds.filter(x => x !== order.orderNumber)].slice(0, 30);
  setLocal('orderIds', state.myOrderIds);
  state.ordersCache = [order, ...state.ordersCache.filter(x => x.orderNumber !== order.orderNumber)];
  state.cart = {};
  state.appliedCoupon = '';
  state.draftCheckout = null;
  state.checkoutQuote = null;
  updateBadges();
  trackEvent('purchase', { metadata: { value: order.total, currency: 'INR', order_id: order.orderNumber } });
  await refreshStore();
  location.hash = `confirmation/${order.orderNumber}`;
}

// --- ORDERS, ACCOUNT & POLICIES ---
async function loadMyOrders(lookup = '') {
  if (state.staticPreview) {
    const demos = getLocal('demoOrders', []);
    if (lookup) {
      const q = lookup.trim().toLowerCase();
      state.ordersCache = demos.filter(o => o.orderNumber.toLowerCase().includes(q) || (o.customer?.phone || '').includes(q));
    } else {
      state.ordersCache = demos;
    }
    return;
  }
  try {
    if (lookup) {
      const q = lookup.trim();
      if (q.toUpperCase().startsWith('AM')) {
        const res = await api(`/api/orders/${encodeURIComponent(q.toUpperCase())}`);
        state.ordersCache = res.order ? [res.order] : [];
      } else {
        const res = await api(`/api/orders?phone=${encodeURIComponent(q)}`);
        state.ordersCache = res.orders || [];
      }
    } else if (state.myOrderIds.length) {
      const res = await api(`/api/orders?ids=${encodeURIComponent(state.myOrderIds.join(','))}`);
      state.ordersCache = res.orders || [];
    }
  } catch (err) { toast(err.message, true); }
}

function renderOrderTimeline(status) {
  if (['Cancelled', 'Returned', 'Refunded'].includes(status)) {
    return `<div class="status-badge Cancelled" style="margin:10px 0">${esc(status)}</div>`;
  }
  const steps = ['Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered'];
  const idx = steps.indexOf(status);
  return `<div class="order-steps">${steps.map((s, i) => `<div class="order-step ${i < idx ? 'done' : i === idx ? 'current' : ''}">${s}</div>`).join('')}</div>`;
}

function printOrderInvoice(orderId) {
  const o = state.ordersCache.find(x => x.id === orderId || x.orderNumber === orderId)
    || (window._adminOrdersCache || []).find(x => x.id === orderId || x.orderNumber === orderId);
  if (!o) return;
  const s = state.settings || {};
  const w = window.open('', '_blank', 'width=760,height=900');
  w.document.write(`<!DOCTYPE html><html><head><title>Invoice ${esc(o.orderNumber || o.id)}</title>
    <style>body{font-family:Arial,sans-serif;padding:32px;color:#1e2d23}h1{color:#7c2f22;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left}.tot{text-align:right;margin-top:16px}</style></head><body>
    <h1>${esc(s.businessName || s.legalName || 'Amrit Dairy & Agro Products')} — Retail Invoice</h1>
    <p style="font-size:12px;color:#555">${esc(s.registeredAddress || '')}${s.gstin ? ` | GSTIN: ${esc(s.gstin)}` : ''}${s.fssaiInfo ? ` | FSSAI: ${esc(s.fssaiInfo)}` : ''}<br/>Support: ${esc(s.supportPhone || '')} | ${esc(s.supportEmail || '')}</p>
    <p><b>Order #:</b> ${esc(o.orderNumber || o.id)} | <b>Date:</b> ${esc(o.date)} | <b>Status:</b> ${esc(o.status)}</p>
    <p><b>Customer:</b> ${esc(o.customer.name)} (${esc(o.customer.phone)})<br/><b>Address:</b> ${esc(o.customer.address)} — PIN ${esc(o.customer.pin)}<br/><b>Delivery:</b> ${esc(o.deliveryMethodName || o.slot)}<br/><b>Payment:</b> ${esc(o.paymentMethod)} (${esc(o.paymentStatus)})</p>
    <table><thead><tr><th>Product</th><th>SKU</th><th>Pack</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>
    ${o.itemsList.map(i => `<tr><td>Amrit ${esc(i.name)}</td><td>${esc(i.sku || '')}</td><td>${esc(i.size)}</td><td>${i.qty}</td><td>${money(i.price)}</td><td>${money(i.lineTotal)}</td></tr>`).join('')}
    </tbody></table>
    <div class="tot"><p>Subtotal: ${money(o.subtotal)}</p>${o.couponDiscount ? `<p>Coupon (${esc(o.coupon)}): − ${money(o.couponDiscount)}</p>` : ''}${o.prepaidDiscount ? `<p>Prepaid Bonus: − ${money(o.prepaidDiscount)}</p>` : ''}${o.taxAmount ? `<p>Taxes: ${money(o.taxAmount)}</p>` : ''}<p>Shipping: ${o.shippingFee ? money(o.shippingFee) : 'FREE'}</p>${o.handlingCharge ? `<p>Handling: ${money(o.handlingCharge)}</p>` : ''}<h2>Total: ${money(o.total)}</h2></div>
    <p style="font-size:12px;color:#666;margin-top:24px">${esc(s.invoiceFooterNote || '')}</p>
    <script>window.print();</script></body></html>`);
  w.document.close();
}

function reorder(id) {
  const o = state.ordersCache.find(x => x.id === id || x.orderNumber === id);
  if (!o) return;
  Object.entries(o.items || {}).forEach(([k, v]) => {
    const p = state.products.find(x => x.id === k);
    if (p && p.stock > 0) state.cart[k] = Math.min(p.stock, (state.cart[k] || 0) + Number(v));
  });
  updateBadges();
  openCart();
}

async function cancelCustomerOrder(ordNum) {
  if (!confirm(`Cancel order ${ordNum}?`)) return;
  try {
    await api(`/api/orders/${encodeURIComponent(ordNum)}/cancel`, { method: 'POST' });
    await Promise.all([refreshStore(), loadMyOrders()]);
    toast('Order cancelled');
    render(false);
  } catch (err) { toast(err.message, true); }
}

async function requestCustomerReturn(ordNum) {
  const reason = prompt(`Reason for return or refund for order ${ordNum}:`);
  if (!reason || reason.trim().length < 3) return;
  try {
    await api(`/api/orders/${encodeURIComponent(ordNum)}/return`, { method: 'POST', body: { type: 'return', reason: reason.trim() } });
    toast('Return request submitted');
  } catch (err) { toast(err.message, true); }
}

function ordersPage() {
  return `<section class="section">
    <div class="wrap">
      ${headerBlock('Order Tracking & History', 'Track your shipment, print invoices, or reorder.')}
      <form class="shop-toolbar" style="margin-bottom:16px" onsubmit="event.preventDefault(); loadMyOrders($('#orderTrackInput').value).then(()=>render(false));">
        <div class="search" style="max-width:420px"><input id="orderTrackInput" placeholder="Enter Order # (AM…) or 10-digit phone" /></div>
        <button type="submit" class="iconbtn primary sm">Track Order</button>
      </form>
      ${state.ordersCache.length ? state.ordersCache.map(o => `
        <div class="order-card">
          <div class="section-head" style="margin-bottom:8px">
            <div>
              <h3 class="serif" style="font-size:24px">${esc(o.orderNumber || o.id)} <span class="status-badge ${esc(o.status)}">${esc(o.status)}</span></h3>
              <p class="muted" style="font-size:13px">${esc(o.date)} · ${esc(o.paymentMethod)} (${esc(o.paymentStatus)})</p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button type="button" class="iconbtn sm" onclick="printOrderInvoice('${esc(o.orderNumber || o.id)}')">Invoice</button>
              <button type="button" class="iconbtn sm" onclick="reorder('${esc(o.orderNumber || o.id)}')">Buy Again</button>
              ${o.status === 'Delivered' ? `<button type="button" class="iconbtn sm" onclick="requestCustomerReturn('${esc(o.orderNumber || o.id)}')">Request Return</button>` : ''}
              ${['Pending Payment', 'Confirmed', 'Processing'].includes(o.status) ? `<button type="button" class="iconbtn sm danger" onclick="cancelCustomerOrder('${esc(o.orderNumber || o.id)}')">Cancel</button>` : ''}
            </div>
          </div>
          ${renderOrderTimeline(o.status)}
          <p style="font-size:13.5px"><b>Items:</b> ${(o.itemsList || []).map(i => `${esc(i.name)} (${esc(i.size)}) × ${i.qty}`).join(', ')}</p>
          ${o.trackingNote ? `<p class="muted" style="font-size:12.5px;margin-top:4px">${esc(o.trackingNote)}</p>` : ''}
          <div style="margin-top:8px;font-weight:700">Total: ${money(o.total)}</div>
        </div>
      `).join('') : `<div class="empty">No orders found. Place an order or enter your Order # / Phone above.</div>`}
    </div>
  </section>`;
}

async function accountPage() {
  if (!state.customer) {
    try {
      const me = await api('/api/customer/me');
      if (me.authenticated) {
        state.customer = me.customer;
        state.customerOrders = me.orders || [];
        state.customerAddresses = me.addresses || [];
        state.ordersCache = me.orders || [];
      }
    } catch {}
  }

  if (!state.customer) {
    return `<section class="section">
      <div class="wrap split">
        <form class="form-card" onsubmit="event.preventDefault(); customerLoginSubmit();">
          <span class="eyebrow">Returning Customer</span>
          <h2 class="serif" style="font-size:28px;margin-top:6px">Sign In</h2>
          <div class="form-grid" style="margin-top:14px">
            <div class="field"><label>10-Digit Mobile</label><input id="clPhone" required pattern="\\d{10}" maxlength="10" /></div>
            <div class="field"><label>Password</label><input id="clPass" type="password" required /></div>
            <button type="submit" class="iconbtn primary">Sign In</button>
          </div>
        </form>
        <form class="form-card" onsubmit="event.preventDefault(); customerRegisterSubmit();">
          <span class="eyebrow">New Customer</span>
          <h2 class="serif" style="font-size:28px;margin-top:6px">Create Account</h2>
          <div class="form-grid" style="margin-top:14px">
            <div class="field"><label>Full Name</label><input id="crName" required /></div>
            <div class="field"><label>10-Digit Mobile</label><input id="crPhone" required pattern="\\d{10}" maxlength="10" /></div>
            <div class="field"><label>Email</label><input id="crEmail" type="email" /></div>
            <div class="field"><label>Password (min 6 chars)</label><input id="crPass" type="password" minlength="6" required /></div>
            <button type="submit" class="iconbtn">Create Account</button>
          </div>
        </form>
      </div>
    </section>`;
  }

  return `<section class="section">
    <div class="wrap">
      <div class="section-head">
        <div><span class="eyebrow">Customer Account</span><h2>Welcome, ${esc(state.customer.name)}</h2><p class="muted">${esc(state.customer.phone)} ${state.customer.email ? '· ' + esc(state.customer.email) : ''}</p></div>
        <button type="button" class="iconbtn sm danger" onclick="customerLogout()">Sign out</button>
      </div>
      <div class="split">
        <div class="info-panel">
          <h3 class="serif" style="font-size:22px;margin-bottom:10px">Saved Addresses</h3>
          ${(state.customerAddresses || []).map(a => `<div class="bullet-list" style="margin-top:8px"><div><b>${esc(a.label)} — PIN ${esc(a.pin)}</b>${esc(a.line1)}</div></div>`).join('') || `<p class="muted">No saved addresses yet.</p>`}
        </div>
        <div class="info-panel">
          <h3 class="serif" style="font-size:22px;margin-bottom:10px">Recent Orders (${state.customerOrders.length})</h3>
          ${state.customerOrders.slice(0, 5).map(o => `<div style="padding:10px 0;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center"><div><b>${esc(o.orderNumber)}</b> · ${money(o.total)}<div class="muted" style="font-size:12px">${esc(o.status)}</div></div><button type="button" class="iconbtn sm" onclick="reorder('${esc(o.orderNumber)}')">Buy Again</button></div>`).join('') || `<p class="muted">No orders yet.</p>`}
        </div>
      </div>
    </div>
  </section>`;
}

async function customerLoginSubmit() {
  try {
    const res = await api('/api/customer/login', { method: 'POST', body: { phone: $('#clPhone').value.trim(), password: $('#clPass').value } });
    if (res.token) sessionStorage.setItem('amrit_cust_token', res.token);
    state.customer = res.customer;
    toast('Signed in');
    render();
  } catch (err) { toast(err.message, true); }
}

async function customerRegisterSubmit() {
  try {
    const res = await api('/api/customer/register', { method: 'POST', body: { name: $('#crName').value.trim(), phone: $('#crPhone').value.trim(), email: $('#crEmail').value.trim(), password: $('#crPass').value } });
    if (res.token) sessionStorage.setItem('amrit_cust_token', res.token);
    state.customer = res.customer;
    toast('Account created');
    render();
  } catch (err) { toast(err.message, true); }
}

async function customerLogout() {
  try { await api('/api/customer/logout', { method: 'POST' }); } catch {}
  sessionStorage.removeItem('amrit_cust_token');
  state.customer = null;
  render();
}

function contactPage() {
  const s = state.settings || {};
  const waClean = String(s.whatsappNumber || '').replace(/\D/g, '');
  return `<section class="section">
    <div class="wrap contact-grid">
      <div class="info-panel">
        <h1 class="serif" style="font-size:32px">Contact ${esc(s.brandName || 'Amrit')}</h1>
        <p class="muted" style="margin-top:8px">${esc(s.businessName || s.legalName || 'Amrit Dairy & Agro Products')}</p>
        <div class="bullet-list" style="margin-top:18px">
          <div><b>Customer Support</b>${esc(s.supportPhone || '')}${s.supportEmail ? `<br/>${esc(s.supportEmail)}` : ''}${s.operatingHours ? `<br/><span class="muted">${esc(s.operatingHours)}</span>` : ''}</div>
          ${s.whatsappNumber ? `<div><b>WhatsApp Support</b><a href="https://wa.me/${waClean}" target="_blank" rel="noopener noreferrer" style="color:var(--green);font-weight:600">${esc(s.whatsappNumber)}</a></div>` : ''}
          <div><b>Registered Office</b>${esc(s.registeredAddress || '')}${s.googleMapsUrl ? `<br/><a href="${esc(s.googleMapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--green);font-weight:600">View on Google Maps</a>` : ''}</div>
          ${s.manufacturingAddress ? `<div><b>Dairy &amp; Processing Unit</b>${esc(s.manufacturingAddress)}</div>` : ''}
          ${s.warehouseAddress ? `<div><b>Dispatch Hub</b>${esc(s.warehouseAddress)}</div>` : ''}
          <div><b>Wholesale &amp; Trade Enquiries</b>${esc(s.b2bContact || s.salesEmail || '')}<br/><a href="#b2b" style="color:var(--green);font-weight:600">Visit B2B Portal</a></div>
        </div>
      </div>
      <form class="form-card" onsubmit="event.preventDefault(); submitContactEnquiry();">
        <h2 class="serif" style="font-size:26px">Send an Enquiry</h2>
        <p class="muted" style="font-size:13px;margin-top:4px">Choose General Support, Order Help, or Commercial B2B.</p>
        <div class="form-grid" style="margin-top:14px">
          <div class="honeypot-field"><label>Website</label><input id="enqTrap" tabindex="-1" autocomplete="off" /></div>
          <div class="form-2col">
            <div class="field"><label>Enquiry Type</label><select id="enqType" onchange="$('#enqOrderWrap').style.display = this.value === 'order' ? 'block' : 'none'"><option value="general">General Enquiry</option><option value="order">Order-Related Help</option><option value="b2b">B2B / Trade</option></select></div>
            <div class="field" id="enqOrderWrap" style="display:none"><label>Order Number</label><input id="enqOrd" placeholder="AM…" /></div>
          </div>
          <div class="form-2col">
            <div class="field"><label>Your Name *</label><input id="enqName" required /></div>
            <div class="field"><label>Phone</label><input id="enqPhone" type="tel" /></div>
          </div>
          <div class="form-2col">
            <div class="field"><label>Email *</label><input id="enqEmail" type="email" required /></div>
            <div class="field"><label>Subject *</label><input id="enqSub" required /></div>
          </div>
          <div class="field"><label>Message *</label><textarea id="enqMsg" required minlength="6"></textarea></div>
          <button type="submit" class="iconbtn primary">Submit Enquiry</button>
        </div>
      </form>
    </div>
  </section>`;
}

async function submitContactEnquiry() {
  if (state.staticPreview) {
    if ($('#enqTrap')?.value) return;
    const refCode = `ENQ${Date.now().toString().slice(-6)}`;
    const demos = getLocal('demoEnquiries', []);
    demos.unshift({ id: `enq_${Date.now()}`, ref_code: refCode, enquiry_type: $('#enqType').value, order_number: $('#enqOrd')?.value.trim() || '', name: $('#enqName').value.trim(), phone: $('#enqPhone').value.trim(), email: $('#enqEmail').value.trim(), subject: $('#enqSub').value.trim(), message: $('#enqMsg').value.trim(), status: 'Pending', assigned_to: '' });
    setLocal('demoEnquiries', demos.slice(0, 20));
    toast(`Enquiry recorded (${refCode})`);
    $('#enqSub').value = '';
    $('#enqMsg').value = '';
    return;
  }
  try {
    const res = await api('/api/enquiries', {
      method: 'POST',
      body: {
        website: $('#enqTrap')?.value || '',
        enquiryType: $('#enqType').value,
        orderNumber: $('#enqOrd')?.value.trim() || '',
        name: $('#enqName').value.trim(),
        phone: $('#enqPhone').value.trim(),
        email: $('#enqEmail').value.trim(),
        subject: $('#enqSub').value.trim(),
        message: $('#enqMsg').value.trim()
      }
    });
    toast(`Enquiry recorded (${res.enquiry?.refCode || 'OK'})`);
    $('#enqSub').value = '';
    $('#enqMsg').value = '';
  } catch (err) { toast(err.message, true); }
}

function aboutPage() {
  const about = state.cms.aboutUs || {};
  const story = state.cms.brandStory || {};
  return `<section class="section"><div class="wrap"><div class="info-panel" style="max-width:860px;margin:auto"><h1 class="serif" style="font-size:34px">${esc(about.heading || 'About Amrit')}</h1><p style="margin-top:14px">${esc(about.body || '')}</p><h2 class="serif" style="font-size:26px;margin-top:24px">${esc(story.heading || '')}</h2><p class="muted" style="margin-top:10px">${esc(story.body || '')}</p></div></div></section>`;
}

function policyPage(key) {
  const pol = state.cms.policies || {};
  const titles = { shipping: 'Shipping & Cold-Chain Policy', returns: 'Return Policy', cancellation: 'Cancellation Policy', refund: 'Refund Policy', privacy: 'Privacy Policy', terms: 'Terms & Conditions' };
  return `<section class="section"><div class="wrap"><div class="info-panel" style="max-width:780px;margin:auto"><h1 class="serif" style="font-size:34px">${titles[key] || 'Policy'}</h1><p style="margin-top:16px">${esc(pol[key] || 'Contact customer care for full details.')}</p></div></div></section>`;
}

function faqsPage() {
  const faqs = state.cms.faqs || [];
  return `<section class="section"><div class="wrap"><div class="info-panel" style="max-width:820px;margin:auto"><span class="eyebrow">Support</span><h1 class="serif" style="font-size:34px;margin-top:6px">Frequently Asked Questions</h1><div class="bullet-list">${faqs.map(f => `<div><b>${esc(f.q)}</b>${esc(f.a)}</div>`).join('')}</div></div></div></section>`;
}

function updateSeoForRoute(page, id) {
  const seo = state.cms.seo || {};
  let title = seo.siteTitle || 'Amrit · Farm-Fresh Dairy';
  let desc = seo.siteDescription || 'Farm-fresh dairy and commercial agro inputs.';
  let ld = { '@context': 'https://schema.org', '@type': 'Organization', name: 'Amrit', url: location.origin };

  if (page === 'product' && id) {
    const p = state.products.find(x => x.id === id || x.slug === id);
    if (p) {
      title = p.seoTitle || `Amrit ${p.name} (${p.size})`;
      desc = p.seoDesc || p.desc;
      ld = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: `Amrit ${p.name} - ${p.size}`,
        sku: p.sku,
        brand: { '@type': 'Brand', name: 'Amrit' },
        description: p.desc,
        offers: { '@type': 'Offer', priceCurrency: 'INR', price: p.price, availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' }
      };
    }
  } else if (page === 'b2b') {
    title = 'Amrit Commercial · B2B Farm Inputs & Wholesale';
  }
  document.title = title;
  $('#metaDesc')?.setAttribute('content', desc);
  $('#ogTitle')?.setAttribute('content', title);
  $('#ogDesc')?.setAttribute('content', desc);
  const ldEl = $('#ldJson');
  if (ldEl) ldEl.textContent = JSON.stringify(ld);
}

function toggleStorefrontChrome(isAdmin) {
  document.body.classList.toggle('admin-mode', isAdmin);
  ['#topbarAnnouncement', '#siteHeader', '#siteFooter', '#mobileBottomNav'].forEach(sel => {
    const el = $(sel);
    if (el) el.style.display = isAdmin ? 'none' : '';
  });
}

async function render(scroll = true) {
  if (!state.loaded) await refreshStore();

  const rawHash = location.hash.replace('#', '') || 'home';
  const [page, id] = rawHash.split('/');
  const isAdmin = page === 'admin';
  toggleStorefrontChrome(isAdmin);

  if (!isAdmin) {
    $$('#menu a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + page));
    $$('.mobile-bottom-nav a').forEach(a => a.classList.toggle('active', a.dataset.tab === (page || 'home')));
    updateSeoForRoute(page, id);
  }

  let html = '';
  if (isAdmin) {
    html = typeof window.renderAdminPage === 'function' ? await window.renderAdminPage() : `<section class="center">Loading console…</section>`;
  } else if (page === 'shop') {
    html = shop();
  } else if (page === 'story') {
    html = storyPage();
  } else if (page === 'saved') {
    html = savedPage();
  } else if (page === 'product') {
    html = productPage(id);
  } else if (page === 'b2b') {
    html = id ? b2bDetailPage(id) : b2bPage();
  } else if (page === 'quote') {
    html = quotePage(id);
  } else if (page === 'checkout') {
    await fetchServerCheckoutQuote();
    html = checkoutPage();
    if (state.checkoutQuote?.items?.length) trackEvent('checkout_start', { metadata: { value: state.checkoutQuote.total, items: state.checkoutQuote.items.length } });
  } else if (page === 'orders') {
    if (!state.ordersCache.length && state.myOrderIds.length) await loadMyOrders();
    html = ordersPage();
  } else if (page === 'account') {
    html = await accountPage();
  } else if (page === 'contact') {
    html = contactPage();
  } else if (page === 'about') {
    html = aboutPage();
  } else if (page === 'policy') {
    html = policyPage(id);
  } else if (page === 'faqs') {
    html = faqsPage();
  } else if (page === 'confirmation') {
    const s = state.settings || {};
    html = `<section class="center"><div class="form-card" style="max-width:540px;margin:auto"><span class="eyebrow">Order Confirmed</span><h2 style="margin-top:6px">Thank you for your order</h2><p class="muted" style="margin-top:8px">Order Reference: <b>${esc(id)}</b></p><p class="muted" style="font-size:12.5px;margin-top:8px">Questions? Call ${esc(s.supportPhone || '')} or email ${esc(s.supportEmail || '')}</p><div class="hero-actions" style="justify-content:center;margin-top:18px"><a class="iconbtn primary" href="#orders">Track Order</a><button type="button" class="iconbtn" onclick="loadMyOrders('${esc(id)}').then(()=>printOrderInvoice('${esc(id)}'))">Invoice</button><a class="iconbtn" href="#shop">Continue Shopping</a></div></div></section>`;
  } else if (page === 'quote-confirmation') {
    html = `<section class="center"><div class="form-card" style="max-width:540px;margin:auto"><span class="eyebrow">Wholesale RFQ Submitted</span><h2 style="margin-top:6px">Commercial enquiry recorded</h2><p class="muted" style="margin-top:8px">Reference: <b>${esc(id || '')}</b></p><div class="hero-actions" style="justify-content:center;margin-top:18px"><a class="iconbtn primary" href="#b2b">Back to B2B Portal</a></div></div></section>`;
  } else {
    html = home();
    trackEvent('page_view', { metadata: { page: 'home' } });
  }

  $('#app').innerHTML = html;
  if (!isAdmin) updateBadges();
  if (scroll) window.scrollTo(0, 0);
}

window.AmritApp = { state, api, money, esc, toast, render, refreshStore };

let suggestTimer;
$('#search')?.addEventListener('input', e => {
  state.query = e.target.value;
  $('#searchClear').hidden = !state.query;
  clearTimeout(suggestTimer);
  const q = state.query.trim();
  const box = $('#searchSuggestBox');
  if (q.length >= 2) {
    suggestTimer = setTimeout(async () => {
      try {
        const res = await api(`/api/search/suggest?q=${encodeURIComponent(q)}`);
        trackEvent(res.suggestions.length ? 'search' : 'zero_search', { searchQuery: q, resultsCount: res.suggestions.length });
        if (box) {
          box.innerHTML = res.suggestions.map(p => `<div class="search-suggest-item" onclick="location.hash='product/${esc(p.slug || p.id)}'; $('#searchSuggestBox').hidden=true;"><img src="${esc(p.img)}" alt="" /><div><b>Amrit ${esc(p.name)}</b><div class="muted" style="font-size:11.5px">${esc(p.size)} · ${money(p.price)}</div></div></div>`).join('')
            || `<div class="search-suggest-item muted">No matching dairy found</div>`;
          box.hidden = false;
        }
      } catch {}
    }, 220);
  } else if (box) {
    box.hidden = true;
  }
  if (!location.hash.startsWith('#shop')) location.hash = 'shop';
  else render(false);
});

window.addEventListener('hashchange', () => { closeCart(); closeMenu(); render(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') { closeCart(); closeMenu(); if ($('#searchSuggestBox')) $('#searchSuggestBox').hidden = true; } });

document.addEventListener('click', e => {
  if (e.target.matches('.gallery-slide img')) {
    const dialog = $('#imageZoom');
    dialog.querySelector('img').src = e.target.src;
    dialog.showModal();
  }
  if (e.target.matches('#menu a')) closeMenu();
  if (!e.target.closest('.search-wrap') && $('#searchSuggestBox')) $('#searchSuggestBox').hidden = true;
});

render(false);
