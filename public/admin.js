(() => {
  const S = {
    authChecked: false,
    setupRequired: false,
    authenticated: false,
    user: null,
    module: 'overview',
    range: 'all',
    sidebarCollapsed: false,
    mobileSidebarOpen: false,
    notifOpen: false,
    globalQuery: '',
    data: null,
    _lastLoadedAt: 0,
    _lastHashWasStorefront: false,
    prodTab: 'b2c',
    prodStatus: 'all',
    prodSearch: '',
    prodSelected: new Set(),
    prodPage: 1,
    invTab: 'batches',
    ordStatus: 'All',
    ordSearch: '',
    ordSelected: new Set(),
    ordPage: 1,
    custSearch: '',
    leadStage: 'All',
    enqType: 'all',
    enqSearch: ''
  };

  const PAGE_SIZE = 10;
  const app = () => window.AmritApp;
  const esc = v => app().esc(v);
  const money = n => app().money(n);

  const SVG = {
    overview: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
    commerce: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
    catalogue: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>',
    b2b: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>',
    marketing: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z"/></svg>',
    website: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/></svg>',
    operations: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M10 17h4V5H2v12h3"/><path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="16" height="16"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="16" height="16"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>'
  };

  function statusPill(status) {
    const map = {
      published: 'green', Delivered: 'green', Confirmed: 'green', Paid: 'green', Won: 'green', Resolved: 'green', Active: 'green', Completed: 'green', Approved: 'green',
      Packed: 'amber', Processing: 'amber', 'Sample Requested': 'amber', Contacted: 'amber', 'Pending Payment': 'amber', Pending: 'amber', 'In Progress': 'amber', Requested: 'amber',
      Shipped: 'blue', New: 'blue', Qualified: 'blue', 'Quotation Sent': 'blue', Negotiation: 'blue',
      Cancelled: 'red', Failed: 'red', Refunded: 'red', Returned: 'red', Lost: 'red', Rejected: 'red',
      archived: 'slate', draft: 'slate', Inactive: 'slate', Abandoned: 'amber', Recovered: 'green'
    };
    return `<span class="sa-pill ${map[status] || 'slate'}">${esc(status)}</span>`;
  }

  async function checkAuth() {
    try {
      const res = await app().api('/api/admin/me');
      S.setupRequired = Boolean(res.setupRequired);
      S.authenticated = Boolean(res.authenticated);
      S.user = res.user || null;
    } catch {
      S.authenticated = false;
      S.setupRequired = false;
    }
    S.authChecked = true;
  }

  async function loadDashboard() {
    S.data = await app().api(`/api/admin/dashboard?range=${encodeURIComponent(S.range)}`);
    S._lastLoadedAt = Date.now();
    window._adminOrdersCache = S.data.orders || [];
  }

  async function syncAndRender() {
    await loadDashboard();
    await app().refreshStore();
    app().render(false);
  }

  function closeSaModal() {
    const ov = document.querySelector('#overlay');
    if (ov) ov.innerHTML = '';
  }

  window.AmritAdminShared = { S, app, esc, money, statusPill, loadDashboard, syncAndRender, closeSaModal };
  window.saCloseModal = closeSaModal;

  // --- AUTH ---
  function renderAuthPage() {
    if (S.setupRequired) {
      return `<div class="saas-root"><div class="sa-auth-page"><div class="sa-auth-card">
        <div class="sa-logo" style="margin-bottom:14px"><span class="sa-logo-mark">A</span><span>Amrit Commerce · EVOLIX STUDIO</span></div>
        <h1 style="font-size:20px;margin:0 0 4px">First-Time Super Admin Setup</h1>
        <p style="color:#64748b;font-size:13px;margin-bottom:16px">Create your Super Admin account. Setup locks permanently once completed.</p>
        <form style="display:grid;gap:12px" onsubmit="event.preventDefault(); window.saSetupSubmit();">
          <div class="sa-field"><label>Full Name</label><input class="sa-input" id="suName" required /></div>
          <div class="sa-field"><label>Username</label><input class="sa-input" id="suUser" required minlength="3" /></div>
          <div class="sa-field"><label>Business Email</label><input class="sa-input" id="suEmail" type="email" required /></div>
          <div class="sa-field"><label>Password (min 8 chars)</label><input class="sa-input" id="suPass" type="password" required minlength="8" /></div>
          <button type="submit" class="sa-btn primary" style="width:100%;height:38px">Create Super Admin</button>
        </form>
        <div style="margin-top:14px;text-align:center"><a href="#home" style="font-size:12.5px;color:#64748b">Return to Storefront</a></div>
      </div></div></div>`;
    }
    return `<div class="saas-root"><div class="sa-auth-page"><div class="sa-auth-card">
      <div class="sa-logo" style="margin-bottom:14px"><span class="sa-logo-mark">A</span><span>Amrit Commerce · Control Centre</span></div>
      ${app().state?.staticPreview ? `<div style="margin-bottom:14px;padding:10px 12px;border-radius:8px;background:#fef3c7;border:1px solid #f59e0b;color:#78350f;font-size:12px"><b>Static Demo Mode:</b> Live SQLite persistence requires running <code>server.js</code> on Node.js. You can tour the Control Centre UI using the demo preview button below.<button type="button" class="sa-btn primary" style="width:100%;margin-top:10px" onclick="window.saEnterDemoPreview()">Open Admin Control Centre (Demo Preview)</button></div>` : ''}
      <h1 style="font-size:20px;margin:0 0 4px">Sign in</h1>
      <p style="color:#64748b;font-size:13px;margin-bottom:16px">Authorized staff access only.</p>
      <form style="display:grid;gap:12px" onsubmit="event.preventDefault(); window.saLoginSubmit();">
        <div class="sa-field"><label>Username or Email</label><input class="sa-input" id="saUser" required autocomplete="username" /></div>
        <div class="sa-field"><label>Password</label><input class="sa-input" id="saPass" type="password" required autocomplete="current-password" /></div>
        <button type="submit" class="sa-btn primary" style="width:100%;height:38px">Sign in</button>
      </form>
      <div style="margin-top:14px;text-align:center"><a href="#home" style="font-size:12.5px;color:#64748b">Return to Storefront</a></div>
    </div></div></div>`;
  }

  window.saEnterDemoPreview = (skipRender = false) => {
    const st = app().state;
    let demoOrders = []; let demoLeads = []; let demoEnquiries = [];
    try { demoOrders = JSON.parse(localStorage.getItem('amrit7-demoOrders') || '[]'); } catch {}
    try { demoLeads = JSON.parse(localStorage.getItem('amrit7-demoLeads') || '[]'); } catch {}
    try { demoEnquiries = JSON.parse(localStorage.getItem('amrit7-demoEnquiries') || '[]'); } catch {}
    const rev = demoOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    S.authenticated = true;
    S.demoPreview = true;
    S.user = { id: 'demo', username: 'demo', name: 'Demo Presenter', role: 'super_admin' };
    S.data = {
      range: S.range,
      metrics: { revenue: rev, netSales: rev, ordersCount: demoOrders.length, validOrdersCount: demoOrders.length, deliveredOrders: 0, cancelledOrders: 0, returnsCount: 0, refundsTotal: 0, aov: demoOrders.length ? Math.round(rev / demoOrders.length) : 0, customerCount: demoOrders.length, repeatRate: 0, pendingOrders: demoOrders.length, lowStockCount: 0, expiringBatchesCount: 6, leadsCount: demoLeads.length, qualifiedLeadsCount: 0, openQuotationsCount: 0, openLeadsCount: demoLeads.length, pendingEnquiriesCount: demoEnquiries.length },
      dailySales: demoOrders.length ? [{ day: new Date().toISOString().slice(0, 10), revenue: rev, orders: demoOrders.length }] : [],
      bestSellers: [], revenueByCategory: [], revenueByPaymentMethod: [], revenueByLocation: [], lowStockProducts: [], expiringBatches: [],
      products: st.products || [],
      b2b: st.b2b || [],
      batches: (st.products || []).map(p => ({ id: `bat_${p.id}`, batch_no: `B-${p.id.toUpperCase()}-01`, product_name: p.name, warehouse: 'Main Cold Room', qty: p.stock ?? 25, damaged_qty: 0, mfg_date: '2026-11-26', exp_date: '' })),
      movements: [], orders: demoOrders, customers: [], leads: demoLeads, enquiries: demoEnquiries,
      returnRequests: [], abandonedCarts: [],
      deliveryMethods: (st.deliveryMethods || []).map(m => ({ id: m.id, name: m.name, method_type: m.methodType, active: 1, cold_chain_supported: m.coldChainSupported ? 1 : 0, applicableCategories: [], regions: 'Configured Zone', serviceable_pins: '', min_order: 0, flat_charge: m.fee, per_kg_charge: 0, free_threshold: m.freeThreshold, estimated_range: m.estimatedRange, cod_eligible: m.codEligible ? 1 : 0, handling_charge: 0, max_weight_kg: 25, cutoff_time: '20:00', daily_capacity: 100 })),
      warehouses: [{ id: 'wh_cold', name: 'Main Cold Room', code: 'WH-COLD-01', address: 'Sarkhej, Ahmedabad', pin: '380054', cold_storage: 1, active: 1 }],
      distributors: [], wholesaleOrders: [], notificationTemplates: [], payments: [], mediaFiles: (st.products || []).map(p => p.img),
      coupons: Object.values(st.coupons || {}).map(c => ({ ...c, min_order: c.minOrder || 0, usage_count: 0, usage_limit: 0, active: 1, scope: 'all', scope_value: '' })),
      cms: st.cms || {},
      settings: { business: st.settings || {}, integrations: {}, notifications: {} },
      analytics: { funnel: { pageViews: 1, productViews: 0, searches: 0, addToCart: 0, checkoutStart: 0, purchases: demoOrders.length, abandonedCheckouts: 0 }, topSearches: [], zeroSearches: [], topViewed: [] },
      staffUsers: [{ name: 'Demo Presenter', username: 'demo', email: 'demo@amrit.local', role: 'super_admin', active: 1, last_login_at: new Date().toISOString() }],
      auditLogs: []
    };
    S._lastLoadedAt = Date.now();
    if (!skipRender) app().render(false);
  };

  window.saSetupSubmit = async () => {
    try {
      const res = await app().api('/api/admin/setup', {
        method: 'POST',
        body: { name: document.querySelector('#suName').value.trim(), username: document.querySelector('#suUser').value.trim(), email: document.querySelector('#suEmail').value.trim(), password: document.querySelector('#suPass').value }
      });
      if (res.token) sessionStorage.setItem('amrit_admin_token', res.token);
      S.setupRequired = false; S.authenticated = true; S.user = res.user;
      await loadDashboard(); app().toast('Super Admin account created'); app().render(false);
    } catch (err) { app().toast(err.message, true); }
  };

  window.saLoginSubmit = async () => {
    try {
      const res = await app().api('/api/admin/login', {
        method: 'POST',
        body: { username: document.querySelector('#saUser').value.trim(), password: document.querySelector('#saPass').value }
      });
      if (res.token) sessionStorage.setItem('amrit_admin_token', res.token);
      S.authenticated = true; S.user = res.user;
      await loadDashboard(); app().toast('Signed in'); app().render(false);
    } catch (err) { app().toast(err.message, true); }
  };

  window.saLogout = async () => {
    try { await app().api('/api/admin/logout', { method: 'POST' }); } catch {}
    sessionStorage.removeItem('amrit_admin_token');
    S.authenticated = false; S.user = null; S.data = null;
    app().render(false);
  };

  window.saSetModule = mod => { S.module = mod; S.mobileSidebarOpen = false; S.notifOpen = false; app().render(false); };
  window.saToggleSidebar = () => { if (window.innerWidth <= 1024) S.mobileSidebarOpen = !S.mobileSidebarOpen; else S.sidebarCollapsed = !S.sidebarCollapsed; app().render(false); };
  window.saSetRange = async r => { S.range = r; await loadDashboard(); app().render(false); };
  window.saToggleNotif = () => { S.notifOpen = !S.notifOpen; app().render(false); };

  window.saGlobalSearchInput = val => {
    S.globalQuery = val;
    const pop = document.querySelector('#saSearchPopover');
    if (!pop) return;
    const q = val.trim().toLowerCase();
    if (!q || !S.data) { pop.hidden = true; return; }
    const hits = [];
    (S.data.orders || []).filter(o => `${o.orderNumber} ${o.customer.name} ${o.customer.phone}`.toLowerCase().includes(q)).slice(0, 4)
      .forEach(o => hits.push({ type: 'Order', label: `${o.orderNumber} · ${o.customer.name}`, meta: money(o.total), fn: `window.saSetModule('orders'); window.saOpenOrderModal('${o.orderNumber}')` }));
    (S.data.products || []).filter(p => `${p.name} ${p.sku} ${p.cat}`.toLowerCase().includes(q)).slice(0, 4)
      .forEach(p => hits.push({ type: 'Product', label: `${p.name} (${p.size})`, meta: money(p.price), fn: `window.saSetModule('products'); window.saOpenProductModal('${p.id}')` }));
    (S.data.leads || []).filter(l => `${l.ref_code} ${l.business_name} ${l.product_name}`.toLowerCase().includes(q)).slice(0, 3)
      .forEach(l => hits.push({ type: 'B2B Lead', label: `${l.ref_code} · ${l.business_name}`, meta: l.status, fn: `window.saSetModule('leads'); window.saOpenLeadModal('${l.id}')` }));
    (S.data.enquiries || []).filter(e => `${e.ref_code} ${e.name} ${e.subject}`.toLowerCase().includes(q)).slice(0, 3)
      .forEach(e => hits.push({ type: 'Enquiry', label: `${e.ref_code} · ${e.subject}`, meta: e.status, fn: `window.saSetModule('enquiries'); window.saOpenEnquiryModal('${e.id}')` }));
    pop.innerHTML = hits.length
      ? hits.map(h => `<div class="sa-search-item" onclick="${h.fn}"><span><b>${esc(h.type)}:</b> ${esc(h.label)}</span><span style="color:#64748b">${esc(h.meta)}</span></div>`).join('')
      : `<div class="sa-search-item" style="color:#64748b">No matching records</div>`;
    pop.hidden = false;
  };

  // --- OVERVIEW ---
  function renderOverview(d) {
    const m = d.metrics;
    const daily = d.dailySales || [];
    const maxRev = Math.max(1, ...daily.map(x => x.revenue));
    return `
      <div class="sa-page-head">
        <div><h1>Business Overview</h1><p>Real-time sales, order lifecycle, inventory, and B2B metrics from SQLite.</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="sa-btn" onclick="window.saSetModule('products'); window.saOpenProductModal()">+ Add Product</button>
          <a class="sa-btn" href="/api/admin/export/orders.csv" target="_blank">Export Orders CSV</a>
        </div>
      </div>

      <div class="sa-kpi-grid">
        <div class="sa-kpi"><div class="sa-kpi-label">Total Sales / Net</div><div class="sa-kpi-val">${money(m.revenue)}</div><div class="sa-kpi-sub">Net sales ${money(m.netSales)}</div></div>
        <div class="sa-kpi"><div class="sa-kpi-label">Orders (Delivered / Total)</div><div class="sa-kpi-val">${m.deliveredOrders} <span style="font-size:13px;color:#64748b">/ ${m.ordersCount}</span></div><div class="sa-kpi-sub">${m.pendingOrders} pending · ${m.cancelledOrders} cancelled</div></div>
        <div class="sa-kpi"><div class="sa-kpi-label">AOV &amp; Repeat Rate</div><div class="sa-kpi-val">${money(m.aov)}</div><div class="sa-kpi-sub">${m.customerCount} customers · ${m.repeatRate}% repeat</div></div>
        <div class="sa-kpi"><div class="sa-kpi-label">Returns, Refunds &amp; B2B</div><div class="sa-kpi-val">${m.returnsCount} / ${money(m.refundsTotal)}</div><div class="sa-kpi-sub">${m.qualifiedLeadsCount} qualified · ${m.openQuotationsCount} quotes</div></div>
      </div>

      <div class="sa-grid-2">
        <div class="sa-panel" style="margin-bottom:0">
          <div class="sa-panel-head"><h2>Daily Sales Revenue</h2><span style="font-size:12px;color:#64748b">${daily.length} day(s)</span></div>
          <div class="sa-panel-body">
            ${daily.length ? `<div class="sa-chart-bars">${daily.map(x => `
              <div class="sa-chart-col" title="${x.day}: ${money(x.revenue)} (${x.orders} orders)">
                <div class="sa-chart-bar" style="height:${Math.max(8, Math.round((x.revenue / maxRev) * 100))}%"></div>
                <div class="sa-chart-lbl">${x.day.slice(5)}</div>
              </div>
            `).join('')}</div>` : `<p style="color:#64748b">No completed orders in this date range yet.</p>`}
          </div>
        </div>
        <div class="sa-panel" style="margin-bottom:0">
          <div class="sa-panel-head"><h2>Top-Selling Products</h2><button type="button" class="sa-btn sm" onclick="window.saSetModule('products')">Products</button></div>
          <div class="sa-table-wrap"><table class="sa-table">
            <thead><tr><th>Product</th><th>Units</th><th>Revenue</th></tr></thead>
            <tbody>${(d.bestSellers || []).map(b => `<tr><td><b>${esc(b.product_name)}</b> <span style="color:#64748b">${esc(b.variant_label)}</span></td><td class="sa-num">${b.units}</td><td class="sa-num"><b>${money(b.revenue)}</b></td></tr>`).join('') || `<tr><td colspan="3" style="color:#64748b">No sales recorded yet.</td></tr>`}</tbody>
          </table></div>
        </div>
      </div>

      <div class="sa-grid-2">
        <div class="sa-panel" style="margin-bottom:0">
          <div class="sa-panel-head"><h2>Revenue by Category &amp; Payment</h2></div>
          <div class="sa-table-wrap"><table class="sa-table">
            <thead><tr><th>Category / Payment</th><th>Orders / Share</th><th>Revenue</th></tr></thead>
            <tbody>
              ${(d.revenueByCategory || []).map(c => `<tr><td>Category: <b>${esc(c.cat)}</b></td><td>—</td><td class="sa-num"><b>${money(c.revenue)}</b></td></tr>`).join('')}
              ${(d.revenueByPaymentMethod || []).map(p => `<tr><td>Method: <b>${esc(p.payment_method)}</b></td><td class="sa-num">${p.orders} orders</td><td class="sa-num"><b>${money(p.revenue)}</b></td></tr>`).join('')}
              ${(!d.revenueByCategory?.length && !d.revenueByPaymentMethod?.length) ? `<tr><td colspan="3" style="color:#64748b">No revenue records in this date range yet.</td></tr>` : ''}
            </tbody>
          </table></div>
        </div>
        <div class="sa-panel" style="margin-bottom:0">
          <div class="sa-panel-head"><h2>Stock &amp; Expiry Alerts</h2><button type="button" class="sa-btn sm" onclick="window.saSetModule('inventory')">Inventory</button></div>
          <div class="sa-table-wrap"><table class="sa-table">
            <thead><tr><th>Product / Batch</th><th>Alert</th><th>Available</th></tr></thead>
            <tbody>
              ${(d.lowStockProducts || []).map(p => `<tr><td><b>${esc(p.name)}</b></td><td><span class="sa-pill ${p.stock === 0 ? 'red' : 'amber'}">${p.stock === 0 ? 'Out of stock' : 'Low stock'}</span></td><td class="sa-num">${p.stock}</td></tr>`).join('')}
              ${(d.expiringBatches || []).slice(0, 6).map(b => `<tr><td><b>${esc(b.product_name)}</b> (${esc(b.batch_no)})</td><td><span class="sa-pill amber">Expiring</span> ${esc(b.exp_date)}</td><td class="sa-num">${b.qty}</td></tr>`).join('')}
              ${(!d.lowStockProducts?.length && !d.expiringBatches?.length) ? `<tr><td colspan="3" style="color:#64748b">No stock or expiry alerts.</td></tr>` : ''}
            </tbody>
          </table></div>
        </div>
      </div>`;
  }

  // --- COMMERCE: ORDERS, CUSTOMERS, RETURNS, REFUNDS, ABANDONED CARTS ---
  function renderOrders(d) {
    const statuses = ['All', 'Pending Payment', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Returned', 'Refunded'];
    const list = (d.orders || []).filter(o => {
      const okSt = S.ordStatus === 'All' || o.status === S.ordStatus;
      const okQ = !S.ordSearch || `${o.orderNumber} ${o.customer.name} ${o.customer.phone} ${o.customer.pin}`.toLowerCase().includes(S.ordSearch.toLowerCase());
      return okSt && okQ;
    });
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    S.ordPage = Math.min(S.ordPage, totalPages);
    const paged = list.slice((S.ordPage - 1) * PAGE_SIZE, S.ordPage * PAGE_SIZE);

    return `
      <div class="sa-page-head"><div><h1>Orders</h1><p>Payment verification, delivery method, Shiprocket dispatch, and invoices.</p></div><a class="sa-btn" href="/api/admin/export/orders.csv" target="_blank">Export CSV</a></div>
      <div class="sa-panel">
        <div class="sa-toolbar">
          <div class="sa-tabs">${statuses.map(s => `<button type="button" class="sa-tab ${S.ordStatus === s ? 'active' : ''}" onclick="window.saSetOrdStatus('${s}')">${s}</button>`).join('')}</div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <input class="sa-input" style="width:200px" placeholder="Search order #, phone…" value="${esc(S.ordSearch)}" oninput="window.saSetOrdSearch(this.value)" />
            ${S.ordSelected.size ? `<button type="button" class="sa-btn sm primary" onclick="window.saBulkOrder('Packed')">Mark Packed (${S.ordSelected.size})</button>` : ''}
          </div>
        </div>
        <div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th><input type="checkbox" onchange="window.saToggleAllOrd(this.checked)" /></th><th>Order</th><th>Customer</th><th>Delivery</th><th>Total</th><th>Payment</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${paged.map(o => `<tr>
              <td><input type="checkbox" ${S.ordSelected.has(o.orderNumber) ? 'checked' : ''} onchange="window.saToggleOrdSel('${o.orderNumber}', this.checked)" /></td>
              <td><b>${esc(o.orderNumber)}</b><div style="font-size:11px;color:#64748b">${esc(o.date)}</div></td>
              <td><b>${esc(o.customer.name)}</b><div style="font-size:11px;color:#64748b">${esc(o.customer.phone)} · PIN ${esc(o.customer.pin)}</div></td>
              <td style="font-size:12px">${esc(o.deliveryMethodName || o.slot || '—')}${o.awbCode ? `<br/><code>${esc(o.awbCode)}</code>` : ''}</td>
              <td class="sa-num"><b>${money(o.total)}</b></td>
              <td>${esc(o.paymentMethod)}<div>${statusPill(o.paymentStatus)}</div></td>
              <td>${statusPill(o.status)}</td>
              <td><div style="display:flex;gap:6px"><button type="button" class="sa-btn sm" onclick="window.saOpenOrderModal('${esc(o.orderNumber)}')">Manage</button><button type="button" class="sa-btn sm" onclick="printOrderInvoice('${esc(o.id)}')">Invoice</button></div></td>
            </tr>`).join('') || `<tr><td colspan="8" style="text-align:center;color:#64748b;padding:24px">No orders found.</td></tr>`}
          </tbody>
        </table></div>
        <div class="sa-pagination"><span>Showing ${paged.length} of ${list.length}</span><div style="display:flex;gap:6px"><button type="button" class="sa-btn sm" ${S.ordPage <= 1 ? 'disabled' : ''} onclick="window.saOrdPage(${S.ordPage - 1})">Prev</button><span>${S.ordPage}/${totalPages}</span><button type="button" class="sa-btn sm" ${S.ordPage >= totalPages ? 'disabled' : ''} onclick="window.saOrdPage(${S.ordPage + 1})">Next</button></div></div>
      </div>`;
  }

  window.saSetOrdStatus = s => { S.ordStatus = s; S.ordPage = 1; app().render(false); };
  window.saSetOrdSearch = v => { S.ordSearch = v; S.ordPage = 1; app().render(false); };
  window.saOrdPage = p => { S.ordPage = p; app().render(false); };
  window.saToggleOrdSel = (id, chk) => { if (chk) S.ordSelected.add(id); else S.ordSelected.delete(id); app().render(false); };
  window.saToggleAllOrd = chk => { (S.data?.orders || []).forEach(o => chk ? S.ordSelected.add(o.orderNumber) : S.ordSelected.delete(o.orderNumber)); app().render(false); };
  window.saBulkOrder = async status => {
    try { await app().api('/api/admin/orders/bulk', { method: 'POST', body: { ids: [...S.ordSelected], status } }); S.ordSelected.clear(); await syncAndRender(); app().toast('Bulk order status updated'); }
    catch (err) { app().toast(err.message, true); }
  };

  window.saOpenOrderModal = ordNum => {
    const o = (S.data?.orders || []).find(x => x.orderNumber === ordNum || x.id === ordNum);
    if (!o) return;
    document.querySelector('#overlay').innerHTML = `
      <div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div>
      <div class="sa-modal">
        <div class="sa-modal-head"><h3>Order ${esc(o.orderNumber)}</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div>
        <div class="sa-modal-body">
          <div class="sa-form-2">
            <div><b>Customer</b><div style="font-size:12.5px;color:#475569">${esc(o.customer.name)} · ${esc(o.customer.phone)}<br/>${esc(o.customer.address)} (PIN ${esc(o.customer.pin)})</div></div>
            <div><b>Payment &amp; Delivery</b><div style="font-size:12.5px;color:#475569">${esc(o.paymentMethod)} (${esc(o.paymentStatus)})<br/>${esc(o.deliveryMethodName || o.slot)}</div></div>
          </div>
          <div class="sa-table-wrap" style="border:1px solid #e2e8f0;border-radius:6px"><table class="sa-table">
            <thead><tr><th>Item</th><th>SKU</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead>
            <tbody>${o.itemsList.map(i => `<tr><td>${esc(i.name)} (${esc(i.size)})</td><td>${esc(i.sku)}</td><td>${i.qty}</td><td>${money(i.price)}</td><td><b>${money(i.lineTotal)}</b></td></tr>`).join('')}</tbody>
          </table></div>
          <form style="display:grid;gap:10px" onsubmit="event.preventDefault(); window.saSaveOrder('${esc(o.orderNumber)}');">
            <div class="sa-form-2">
              <div class="sa-field"><label>Order Status</label><select class="sa-select" id="soSt">${['Pending Payment', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Returned', 'Refunded'].map(s => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
              <div class="sa-field"><label>Payment Status</label><select class="sa-select" id="soPay">${['Pending', 'Paid', 'Failed', 'Refunded'].map(s => `<option value="${s}" ${o.paymentStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            </div>
            <div class="sa-form-2">
              <div class="sa-field"><label>Courier Name</label><input class="sa-input" id="soCour" value="${esc(o.courierName || '')}" /></div>
              <div class="sa-field"><label>AWB Code</label><input class="sa-input" id="soAwb" value="${esc(o.awbCode || '')}" /></div>
            </div>
            <div class="sa-field"><label>Tracking Update</label><input class="sa-input" id="soNote" value="${esc(o.trackingNote || '')}" /></div>
            <div class="sa-field"><label>Internal Notes</label><textarea class="sa-textarea" id="soInt">${esc(o.internalNotes || '')}</textarea></div>
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="sa-btn sm" onclick="window.saShiprocket('${esc(o.orderNumber)}', 'create')">Shiprocket: Create</button>
                <button type="button" class="sa-btn sm" onclick="window.saShiprocket('${esc(o.orderNumber)}', 'awb')">Assign AWB</button>
                ${o.paymentStatus === 'Paid' ? `<button type="button" class="sa-btn sm danger" onclick="window.saRefundOrder('${esc(o.orderNumber)}')">Refund</button>` : ''}
              </div>
              <button type="submit" class="sa-btn primary">Save Order</button>
            </div>
          </form>
        </div>
      </div>`;
  };
  window.saSaveOrder = async ordNum => {
    try {
      await app().api(`/api/admin/orders/${encodeURIComponent(ordNum)}`, {
        method: 'PATCH',
        body: { status: document.querySelector('#soSt').value, paymentStatus: document.querySelector('#soPay').value, courierName: document.querySelector('#soCour').value.trim(), awbCode: document.querySelector('#soAwb').value.trim(), trackingNote: document.querySelector('#soNote').value.trim(), internalNotes: document.querySelector('#soInt').value.trim() }
      });
      closeSaModal(); await syncAndRender(); app().toast('Order updated');
    } catch (err) { app().toast(err.message, true); }
  };
  window.saShiprocket = async (ordNum, action) => {
    try { await app().api(`/api/admin/orders/${encodeURIComponent(ordNum)}/shiprocket`, { method: 'POST', body: { action } }); await syncAndRender(); app().toast(`Shiprocket ${action} done`); }
    catch (err) { app().toast(err.message, true); }
  };
  window.saRefundOrder = async ordNum => {
    if (!confirm(`Process refund for ${ordNum}?`)) return;
    try { await app().api(`/api/admin/orders/${encodeURIComponent(ordNum)}/refund`, { method: 'POST' }); closeSaModal(); await syncAndRender(); app().toast('Refund recorded'); }
    catch (err) { app().toast(err.message, true); }
  };

  function renderCustomers(d) {
    const list = (d.customers || []).filter(c => !S.custSearch || `${c.name} ${c.phone} ${c.email || ''}`.toLowerCase().includes(S.custSearch.toLowerCase()));
    return `<div class="sa-page-head"><div><h1>Customers</h1><p>Customer profiles, repeat purchase history, and lifetime value.</p></div></div>
      <div class="sa-panel">
        <div class="sa-toolbar"><input class="sa-input" style="width:240px" placeholder="Search customer…" value="${esc(S.custSearch)}" oninput="window.saCustSearch(this.value)" /><span>${list.length} customer(s)</span></div>
        <div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th>Customer</th><th>Phone / Email</th><th>Segment</th><th>Orders</th><th>Lifetime Spend</th><th>Last Order</th></tr></thead>
          <tbody>${list.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.phone)}<div style="font-size:11.5px;color:#64748b">${esc(c.email || '—')}</div></td><td>${statusPill(c.order_count >= 2 ? 'Delivered' : c.segment)} ${c.order_count >= 2 ? 'Repeat' : ''}</td><td class="sa-num">${c.order_count}</td><td class="sa-num"><b>${money(c.total_spent)}</b></td><td>${esc((c.last_order_at || '').slice(0, 10) || '—')}</td></tr>`).join('') || `<tr><td colspan="6" style="text-align:center;color:#64748b;padding:24px">No customer records yet.</td></tr>`}</tbody>
        </table></div>
      </div>`;
  }
  window.saCustSearch = v => { S.custSearch = v; app().render(false); };

  function renderReturns(d) {
    return `<div class="sa-page-head"><div><h1>Returns &amp; Cancellations</h1><p>Review customer return requests and approve resolutions.</p></div></div>
      <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table">
        <thead><tr><th>Order #</th><th>Phone</th><th>Type</th><th>Reason</th><th>Amount</th><th>Status</th><th>Update</th></tr></thead>
        <tbody>${(d.returnRequests || []).map(r => `<tr><td><b>${esc(r.order_number)}</b></td><td>${esc(r.customer_phone)}</td><td>${esc(r.request_type)}</td><td>${esc(r.reason)}</td><td class="sa-num">${money(r.refund_amount)}</td><td>${statusPill(r.status)}</td><td><select class="sa-select" onchange="window.saUpdateReturn('${r.id}', this.value)">${['Requested', 'Approved', 'Rejected', 'Completed'].map(st => `<option value="${st}" ${r.status === st ? 'selected' : ''}>${st}</option>`).join('')}</select></td></tr>`).join('') || `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px">No return requests submitted yet.</td></tr>`}</tbody>
      </table></div></div>`;
  }
  window.saUpdateReturn = async (id, status) => {
    try { await app().api(`/api/admin/returns/${id}`, { method: 'PATCH', body: { status } }); await syncAndRender(); app().toast('Return updated'); }
    catch (err) { app().toast(err.message, true); }
  };

  function renderRefunds(d) {
    const pays = (d.payments || []).filter(p => p.status === 'REFUNDED' || p.status === 'FAILED' || p.status === 'PAID');
    return `<div class="sa-page-head"><div><h1>Payment Transactions &amp; Refunds</h1><p>Gateway reconciliation, pending/failed payments, and issued refunds.</p></div></div>
      <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table">
        <thead><tr><th>Order #</th><th>Customer</th><th>Gateway</th><th>Gateway Order / Payment ID</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>${pays.map(p => `<tr><td><b>${esc(p.order_number || p.order_id)}</b></td><td>${esc(p.customer_name || '—')}</td><td>${esc(p.gateway)}</td><td><code>${esc(p.gateway_payment_id || p.gateway_order_id)}</code></td><td class="sa-num"><b>${money(p.amount)}</b></td><td>${statusPill(p.status === 'PAID' ? 'Paid' : p.status === 'REFUNDED' ? 'Refunded' : 'Failed')}</td><td>${p.status === 'PAID' ? `<button type="button" class="sa-btn sm danger" onclick="window.saRefundOrder('${esc(p.order_number)}')">Refund</button>` : '—'}</td></tr>`).join('') || `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px">No payment records yet.</td></tr>`}</tbody>
      </table></div></div>`;
  }

  function renderAbandonedCarts(d) {
    return `<div class="sa-page-head"><div><h1>Abandoned Carts</h1><p>Checkouts started with contact details that have not yet completed payment.</p></div></div>
      <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table">
        <thead><tr><th>Session</th><th>Customer</th><th>Phone / Email</th><th>PIN</th><th>Subtotal</th><th>Status</th><th>Updated</th></tr></thead>
        <tbody>${(d.abandonedCarts || []).map(a => `<tr><td><code>${esc(a.session_id.slice(0, 12))}</code></td><td>${esc(a.customer_name || 'Guest')}</td><td>${esc(a.customer_phone || '—')} · ${esc(a.customer_email || '—')}</td><td>${esc(a.pin || '—')}</td><td class="sa-num"><b>${money(a.subtotal)}</b></td><td>${statusPill(a.recovery_status)}</td><td>${esc(a.updated_at.slice(0, 16).replace('T', ' '))}</td></tr>`).join('') || `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px">No abandoned checkouts captured yet.</td></tr>`}</tbody>
      </table></div></div>`;
  }

  // --- CATALOGUE: PRODUCTS, CATEGORIES, VARIANTS, INVENTORY, MEDIA, A+ ---
  function renderProducts(d) {
    if (S.prodTab === 'b2b') {
      return `<div class="sa-page-head"><div><h1>Catalogue · B2B Wholesale</h1><p>Commercial SKUs kept completely separate from consumer dairy.</p></div><button type="button" class="sa-btn primary" onclick="window.saOpenB2bModal()">+ Add B2B SKU</button></div>
        <div class="sa-panel"><div class="sa-toolbar"><div class="sa-tabs"><button type="button" class="sa-tab" onclick="window.saSetProdTab('b2c')">B2C Retail (${d.products.length})</button><button type="button" class="sa-tab active" onclick="window.saSetProdTab('b2b')">B2B Wholesale (${d.b2b.length})</button></div></div>
        <div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Image</th><th>Name / SKU</th><th>Category</th><th>Packs</th><th>MOQ</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          ${d.b2b.map(b => `<tr><td><img class="sa-thumb" src="${esc(b.img)}" alt="" /></td><td><b>${esc(b.name)}</b><div style="font-size:11px;color:#64748b">${esc(b.sku)}</div></td><td>${esc(b.cat)}</td><td>${esc(b.packs)}</td><td>${esc(b.moq)}</td><td>${statusPill(b.status)}</td><td><button type="button" class="sa-btn sm" onclick="window.saOpenB2bModal('${b.id}')">Edit</button> <button type="button" class="sa-btn sm danger" onclick="window.saDeleteB2b('${b.id}')">Delete</button></td></tr>`).join('')}
        </tbody></table></div></div>`;
    }

    let list = (d.products || []).filter(p => (S.prodStatus === 'all' || p.status === S.prodStatus) && (!S.prodSearch || `${p.name} ${p.sku} ${p.cat} ${p.size}`.toLowerCase().includes(S.prodSearch.toLowerCase())));
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    S.prodPage = Math.min(S.prodPage, totalPages);
    const paged = list.slice((S.prodPage - 1) * PAGE_SIZE, S.prodPage * PAGE_SIZE);

    return `<div class="sa-page-head"><div><h1>Catalogue · Products</h1><p>Manage B2C dairy and B2B wholesale products without touching code.</p></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="sa-btn" onclick="window.saOpenImportModal()">Import CSV</button><a class="sa-btn" href="/api/admin/export/products.csv" target="_blank">Export CSV</a><button type="button" class="sa-btn primary" onclick="window.saOpenProductModal()">+ Add B2C Product</button></div></div>
      <div class="sa-panel">
        <div class="sa-toolbar">
          <div class="sa-tabs"><button type="button" class="sa-tab active" onclick="window.saSetProdTab('b2c')">B2C Retail (${d.products.length})</button><button type="button" class="sa-tab" onclick="window.saSetProdTab('b2b')">B2B Wholesale (${d.b2b.length})</button></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <select class="sa-select" onchange="window.saSetProdStatus(this.value)"><option value="all" ${S.prodStatus === 'all' ? 'selected' : ''}>All Statuses</option><option value="published" ${S.prodStatus === 'published' ? 'selected' : ''}>Published</option><option value="draft" ${S.prodStatus === 'draft' ? 'selected' : ''}>Draft</option><option value="archived" ${S.prodStatus === 'archived' ? 'selected' : ''}>Archived</option></select>
            <input class="sa-input" style="width:190px" placeholder="Search name/SKU…" value="${esc(S.prodSearch)}" oninput="window.saSetProdSearch(this.value)" />
            ${S.prodSelected.size ? `<button type="button" class="sa-btn sm" onclick="window.saBulkProd('published')">Publish</button><button type="button" class="sa-btn sm danger" onclick="window.saBulkProd('archived')">Archive</button>` : ''}
          </div>
        </div>
        <div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th><input type="checkbox" onchange="window.saToggleAllProd(this.checked)" /></th><th>Image</th><th>Product / SKU</th><th>Category</th><th>Pack</th><th>MRP / Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${paged.map(p => `<tr>
            <td><input type="checkbox" ${S.prodSelected.has(p.id) ? 'checked' : ''} onchange="window.saToggleProdSel('${p.id}', this.checked)" /></td>
            <td><img class="sa-thumb" src="${esc(p.img)}" alt="" /></td>
            <td><b>${esc(p.name)}</b><div style="font-size:11px;color:#64748b">${esc(p.sku)}</div></td>
            <td>${esc(p.cat)}</td><td>${esc(p.size)}</td>
            <td class="sa-num"><span style="text-decoration:line-through;color:#94a3b8">${money(p.mrp)}</span> <b>${money(p.price)}</b></td>
            <td class="sa-num"><b>${p.stock}</b></td><td>${statusPill(p.status)}</td>
            <td><button type="button" class="sa-btn sm" onclick="window.saOpenProductModal('${esc(p.id)}')">Edit</button> <button type="button" class="sa-btn sm danger" onclick="window.saDeleteProduct('${esc(p.id)}')">Archive</button></td>
          </tr>`).join('') || `<tr><td colspan="9" style="text-align:center;color:#64748b;padding:24px">No products found.</td></tr>`}</tbody>
        </table></div>
        <div class="sa-pagination"><span>Showing ${paged.length} of ${list.length}</span><div style="display:flex;gap:6px"><button type="button" class="sa-btn sm" ${S.prodPage <= 1 ? 'disabled' : ''} onclick="window.saProdPage(${S.prodPage - 1})">Prev</button><span>${S.prodPage}/${totalPages}</span><button type="button" class="sa-btn sm" ${S.prodPage >= totalPages ? 'disabled' : ''} onclick="window.saProdPage(${S.prodPage + 1})">Next</button></div></div>
      </div>`;
  }

  window.saSetProdTab = t => { S.prodTab = t; app().render(false); };
  window.saSetProdStatus = v => { S.prodStatus = v; S.prodPage = 1; app().render(false); };
  window.saSetProdSearch = v => { S.prodSearch = v; S.prodPage = 1; app().render(false); };
  window.saProdPage = p => { S.prodPage = p; app().render(false); };
  window.saToggleProdSel = (id, chk) => { if (chk) S.prodSelected.add(id); else S.prodSelected.delete(id); app().render(false); };
  window.saToggleAllProd = chk => { (S.data?.products || []).forEach(p => chk ? S.prodSelected.add(p.id) : S.prodSelected.delete(p.id)); app().render(false); };
  window.saBulkProd = async status => { try { await app().api('/api/admin/products/bulk', { method: 'POST', body: { ids: [...S.prodSelected], status } }); S.prodSelected.clear(); await syncAndRender(); } catch (err) { app().toast(err.message, true); } };

  window.saUploadImg = async (fileInput, targetInputId, previewId) => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await app().api('/api/admin/upload', { method: 'POST', body: { dataUrl: reader.result } });
        document.querySelector('#' + targetInputId).value = res.url;
        const prev = document.querySelector('#' + previewId);
        if (prev) prev.src = res.url;
        app().toast('Image uploaded');
      } catch (err) { app().toast(err.message, true); }
    };
    reader.readAsDataURL(file);
  };

  window.saOpenProductModal = (id = null) => {
    const p = id ? (S.data?.products || []).find(x => x.id === id) : null;
    document.querySelector('#overlay').innerHTML = `
      <div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div>
      <div class="sa-modal" role="dialog" aria-label="Product Editor">
        <div class="sa-modal-head"><h3>${p ? `Edit ${esc(p.name)}` : 'Create Retail Product'}</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div>
        <form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveProduct('${p ? esc(p.id) : ''}');">
          <div class="sa-form-2"><div class="sa-field"><label>Name *</label><input class="sa-input" id="spName" required value="${esc(p?.name || '')}" /></div><div class="sa-field"><label>SKU</label><input class="sa-input" id="spSku" value="${esc(p?.sku || '')}" /></div></div>
          <div class="sa-form-2"><div class="sa-field"><label>Category</label><select class="sa-select" id="spCat">${['Ghee', 'Fresh Dairy', 'Butter & Cream', 'Ritual'].map(c => `<option value="${c}" ${p?.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div><div class="sa-field"><label>Collection</label><input class="sa-input" id="spCol" value="${esc(p?.collection || 'Core Dairy')}" /></div></div>
          <div class="sa-form-2"><div class="sa-field"><label>Pack Size *</label><input class="sa-input" id="spSize" required value="${esc(p?.size || '500 g')}" /></div><div class="sa-field"><label>Status</label><select class="sa-select" id="spStatus">${['published', 'draft', 'archived'].map(st => `<option value="${st}" ${p?.status === st ? 'selected' : ''}>${st}</option>`).join('')}</select></div></div>
          <div class="sa-form-2"><div class="sa-field"><label>MRP (₹) *</label><input class="sa-input" id="spMrp" type="number" min="1" required value="${p?.mrp || 399}" /></div><div class="sa-field"><label>Selling Price (₹) *</label><input class="sa-input" id="spPrice" type="number" min="1" required value="${p?.price || 349}" /></div></div>
          <div class="sa-form-2"><div class="sa-field"><label>Coupon Code</label><input class="sa-input" id="spCoupon" value="${esc(p?.coupon || '')}" /></div><div class="sa-field"><label>Tag</label><input class="sa-input" id="spTag" value="${esc(p?.tag || 'Farm Fresh')}" /></div></div>
          ${!p ? `<div class="sa-field"><label>Initial Opening Stock</label><input class="sa-input" id="spStock" type="number" min="0" value="25" /></div>` : ''}
          <div class="sa-field"><label>Subtitle</label><input class="sa-input" id="spSub" value="${esc(p?.subtitle || '')}" /></div>
          <div class="sa-field"><label>Description</label><textarea class="sa-textarea" id="spDesc">${esc(p?.desc || '')}</textarea></div>
          <div class="sa-form-2"><div class="sa-field"><label>Ingredients</label><input class="sa-input" id="spIng" value="${esc(p?.ingredients || '')}" /></div><div class="sa-field"><label>Allergens</label><input class="sa-input" id="spAlg" value="${esc(p?.allergens || 'Contains Milk')}" /></div></div>
          <div class="sa-field"><label>Storage Instructions</label><input class="sa-input" id="spStore" value="${esc(p?.store || 'Keep refrigerated and consume fresh.')}" /></div>
          <div class="sa-form-2"><div class="sa-field"><label>Why Buy (1 per line)</label><textarea class="sa-textarea" id="spWhy">${esc((p?.why || []).join('\n'))}</textarea></div><div class="sa-field"><label>Usage (1 per line)</label><textarea class="sa-textarea" id="spUsage">${esc((p?.usage || []).join('\n'))}</textarea></div></div>
          <div class="sa-form-2">
            <div class="sa-field"><label>Front Image</label><input class="sa-input" id="spImg" value="${esc(p?.img || '/assets/images/d0-front.webp')}" /><div style="display:flex;gap:8px;align-items:center;margin-top:6px"><img id="spImgPrev" class="sa-thumb" src="${esc(p?.img || '/assets/images/d0-front.webp')}" /><input type="file" accept="image/*" onchange="window.saUploadImg(this, 'spImg', 'spImgPrev')" /></div></div>
            <div class="sa-field"><label>Back Label Image</label><input class="sa-input" id="spBack" value="${esc(p?.backImg || '/assets/images/d0-back.webp')}" /><div style="display:flex;gap:8px;align-items:center;margin-top:6px"><img id="spBackPrev" class="sa-thumb" src="${esc(p?.backImg || '/assets/images/d0-back.webp')}" /><input type="file" accept="image/*" onchange="window.saUploadImg(this, 'spBack', 'spBackPrev')" /></div></div>
          </div>
          <div class="sa-field"><label>A+ Information Image</label><input class="sa-input" id="spInfo" value="${esc(p?.infoImg || '/assets/images/d0-info.webp')}" /><div style="display:flex;gap:8px;align-items:center;margin-top:6px"><img id="spInfoPrev" class="sa-thumb" src="${esc(p?.infoImg || '/assets/images/d0-info.webp')}" /><input type="file" accept="image/*" onchange="window.saUploadImg(this, 'spInfo', 'spInfoPrev')" /></div></div>
          <div class="sa-form-2"><div class="sa-field"><label>SEO Title</label><input class="sa-input" id="spSeoT" value="${esc(p?.seoTitle || '')}" /></div><div class="sa-field"><label>SEO Meta Description</label><input class="sa-input" id="spSeoD" value="${esc(p?.seoDesc || '')}" /></div></div>
          <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="spFeat" ${p?.featured ? 'checked' : ''} /> Flagship product</label>
          <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="sa-btn" onclick="window.saCloseModal()">Cancel</button><button type="submit" class="sa-btn primary">${p ? 'Save Changes' : 'Create Product'}</button></div>
        </form>
      </div>`;
  };
  window.saSaveProduct = async id => {
    const why = document.querySelector('#spWhy').value.split('\n').map(s => s.trim()).filter(Boolean);
    const usage = document.querySelector('#spUsage').value.split('\n').map(s => s.trim()).filter(Boolean);
    const name = document.querySelector('#spName').value.trim();
    const size = document.querySelector('#spSize').value.trim();
    const payload = {
      name, sku: document.querySelector('#spSku').value.trim(), cat: document.querySelector('#spCat').value,
      collection: document.querySelector('#spCol').value.trim(), size, status: document.querySelector('#spStatus').value,
      mrp: Number(document.querySelector('#spMrp').value), price: Number(document.querySelector('#spPrice').value),
      coupon: document.querySelector('#spCoupon').value.trim().toUpperCase(), tag: document.querySelector('#spTag').value.trim(),
      subtitle: document.querySelector('#spSub').value.trim(), desc: document.querySelector('#spDesc').value.trim(),
      ingredients: document.querySelector('#spIng').value.trim(), allergens: document.querySelector('#spAlg').value.trim(),
      store: document.querySelector('#spStore').value.trim(), why, usage,
      img: document.querySelector('#spImg').value.trim(), backImg: document.querySelector('#spBack').value.trim(), infoImg: document.querySelector('#spInfo').value.trim(),
      seoTitle: document.querySelector('#spSeoT').value.trim(), seoDesc: document.querySelector('#spSeoD').value.trim(),
      featured: document.querySelector('#spFeat').checked,
      aplus: { headline: `Why Amrit ${name} works in real kitchens`, points: [...why, `Pack size: ${size}`], usageTitle: 'Ways to enjoy', usageCopy: usage, careTitle: 'Storage & care', careCopy: [document.querySelector('#spStore').value.trim()] }
    };
    if (!id && document.querySelector('#spStock')) payload.stock = Number(document.querySelector('#spStock').value);
    try {
      if (id) await app().api(`/api/admin/products/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
      else await app().api('/api/admin/products', { method: 'POST', body: payload });
      closeSaModal(); await syncAndRender(); app().toast(id ? 'Product updated' : 'Product created');
    } catch (err) { app().toast(err.message, true); }
  };
  window.saDeleteProduct = async id => {
    if (!confirm('Archive or delete this product?')) return;
    try { await app().api(`/api/admin/products/${encodeURIComponent(id)}`, { method: 'DELETE' }); await syncAndRender(); app().toast('Product updated'); }
    catch (err) { app().toast(err.message, true); }
  };

  window.saOpenImportModal = () => {
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal" style="width:min(520px,calc(100vw - 24px))"><div class="sa-modal-head"><h3>Import Products CSV</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div><div class="sa-modal-body"><textarea class="sa-textarea" id="impCsv" placeholder="name,cat,size,mrp,price,stock,sku,coupon"></textarea><button type="button" class="sa-btn primary" onclick="window.saRunImport()">Import</button></div></div>`;
  };
  window.saRunImport = async () => {
    const lines = document.querySelector('#impCsv').value.trim().split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return app().toast('Include header + rows', true);
    const headers = lines[0].split(',').map(s => s.trim());
    const rows = lines.slice(1).map(l => { const v = l.split(',').map(s => s.trim()); const o = {}; headers.forEach((h, i) => o[h] = v[i]); return o; });
    try { const r = await app().api('/api/admin/products/import', { method: 'POST', body: { rows } }); closeSaModal(); await syncAndRender(); app().toast(`Imported ${r.imported}`); }
    catch (err) { app().toast(err.message, true); }
  };

  window.saOpenB2bModal = (id = null) => {
    const b = id ? (S.data?.b2b || []).find(x => x.id === id) : null;
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal"><div class="sa-modal-head"><h3>${b ? `Edit ${esc(b.name)}` : 'Add B2B Product'}</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div><form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveB2b('${b ? esc(b.id) : ''}');"><div class="sa-form-2"><div class="sa-field"><label>Name *</label><input class="sa-input" id="sbName" required value="${esc(b?.name || '')}" /></div><div class="sa-field"><label>Category</label><input class="sa-input" id="sbCat" value="${esc(b?.cat || 'Farm Inputs')}" /></div></div><div class="sa-form-2"><div class="sa-field"><label>Packs</label><input class="sa-input" id="sbPacks" value="${esc(b?.packs || '25 kg')}" /></div><div class="sa-field"><label>MOQ</label><input class="sa-input" id="sbMoq" value="${esc(b?.moq || 'On request')}" /></div></div><div class="sa-field"><label>Buyer</label><input class="sa-input" id="sbBuyer" value="${esc(b?.buyer || '')}" /></div><div class="sa-field"><label>Usage</label><textarea class="sa-textarea" id="sbUse">${esc(b?.use || '')}</textarea></div><div class="sa-field"><label>Image URL</label><input class="sa-input" id="sbImg" value="${esc(b?.img || '/assets/images/b0-front.webp')}" /></div><button type="submit" class="sa-btn primary">Save</button></form></div>`;
  };
  window.saSaveB2b = async id => {
    const body = { name: document.querySelector('#sbName').value.trim(), cat: document.querySelector('#sbCat').value.trim(), packs: document.querySelector('#sbPacks').value.trim(), moq: document.querySelector('#sbMoq').value.trim(), buyer: document.querySelector('#sbBuyer').value.trim(), use: document.querySelector('#sbUse').value.trim(), img: document.querySelector('#sbImg').value.trim() };
    try { if (id) await app().api(`/api/admin/b2b/${id}`, { method: 'PUT', body }); else await app().api('/api/admin/b2b', { method: 'POST', body }); closeSaModal(); await syncAndRender(); app().toast('Saved'); }
    catch (err) { app().toast(err.message, true); }
  };
  window.saDeleteB2b = async id => { if (!confirm('Delete?')) return; await app().api(`/api/admin/b2b/${id}`, { method: 'DELETE' }); await syncAndRender(); };

  function renderCategories(d) {
    const counts = {};
    (d.products || []).forEach(p => { counts[p.cat] = (counts[p.cat] || 0) + 1; });
    return `<div class="sa-page-head"><div><h1>Categories &amp; Collections</h1><p>Active product groupings across B2C and B2B.</p></div></div>
      <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table">
        <thead><tr><th>Category</th><th>Collection Group</th><th>Products</th><th>Action</th></tr></thead>
        <tbody>${Object.entries(counts).map(([c, n]) => `<tr><td><b>${esc(c)}</b></td><td>${c === 'Ghee' ? 'A2 & Traditional Ghee' : 'Dairy Staples'}</td><td class="sa-num">${n}</td><td><button type="button" class="sa-btn sm" onclick="window.saSetModule('products')">View SKUs</button></td></tr>`).join('')}</tbody>
      </table></div></div>`;
  }

  function renderVariants(d) {
    return `<div class="sa-page-head"><div><h1>Product Variants &amp; Pack Sizes</h1><p>Manage pack sizes, SKUs, and pricing per product.</p></div></div>
      <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table">
        <thead><tr><th>Product</th><th>SKU</th><th>Pack Size</th><th>MRP</th><th>Price</th><th>Edit</th></tr></thead>
        <tbody>${(d.products || []).map(p => `<tr><td><b>${esc(p.name)}</b></td><td><code>${esc(p.sku)}</code></td><td>${esc(p.size)}</td><td class="sa-num">${money(p.mrp)}</td><td class="sa-num"><b>${money(p.price)}</b></td><td><button type="button" class="sa-btn sm" onclick="window.saOpenProductModal('${p.id}')">Edit Variant</button></td></tr>`).join('')}</tbody>
      </table></div></div>`;
  }

  function renderInventory(d) {
    return `<div class="sa-page-head"><div><h1>Inventory &amp; FEFO Batches</h1><p>Real-time batch quantities, expiry dates, and stock movement ledger.</p></div><button type="button" class="sa-btn primary" onclick="window.saOpenBatchModal()">+ Receive Batch</button></div>
      <div class="sa-panel"><div class="sa-toolbar"><div class="sa-tabs"><button type="button" class="sa-tab ${S.invTab === 'batches' ? 'active' : ''}" onclick="window.saSetInvTab('batches')">Batches (${d.batches.length})</button><button type="button" class="sa-tab ${S.invTab === 'movements' ? 'active' : ''}" onclick="window.saSetInvTab('movements')">Movements (${d.movements.length})</button></div></div>
      ${S.invTab === 'batches' ? `<div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Batch</th><th>Product</th><th>Warehouse</th><th>MFG / EXP</th><th>Qty</th><th>Damaged</th><th>Adjust</th></tr></thead><tbody>
        ${d.batches.map(b => `<tr><td><b>${esc(b.batch_no)}</b></td><td><b>${esc(b.product_name)}</b></td><td>${esc(b.warehouse)}</td><td style="font-size:12px">${esc(b.mfg_date || '—')} / <b>${esc(b.exp_date || '—')}</b></td><td class="sa-num"><b>${b.qty}</b></td><td class="sa-num">${b.damaged_qty}</td><td><button type="button" class="sa-btn sm" onclick="window.saPatchBatch('${b.id}',5,0,'restock')">+5</button> <button type="button" class="sa-btn sm" onclick="window.saPatchBatch('${b.id}',-1,0,'manual')">-1</button> <button type="button" class="sa-btn sm danger" onclick="window.saPatchBatch('${b.id}',0,1,'damaged')">Dmg -1</button></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Time</th><th>Product</th><th>Delta</th><th>Reason</th><th>Ref</th><th>Actor</th></tr></thead><tbody>
        ${d.movements.map(m => `<tr><td>${esc(m.created_at.slice(0, 16).replace('T', ' '))}</td><td><b>${esc(m.product_name)}</b></td><td class="sa-num"><b style="color:${m.delta > 0 ? '#15803d' : '#dc2626'}">${m.delta > 0 ? '+' + m.delta : m.delta}</b></td><td>${esc(m.reason)}</td><td>${esc(m.ref_id)}</td><td>${esc(m.actor)}</td></tr>`).join('')}
      </tbody></table></div>`}
      </div>`;
  }
  window.saSetInvTab = t => { S.invTab = t; app().render(false); };
  window.saPatchBatch = async (id, delta, damagedDelta, reason) => { try { await app().api(`/api/admin/inventory/batches/${id}`, { method: 'PATCH', body: { delta, damagedDelta, reason } }); await syncAndRender(); app().toast('Stock updated'); } catch (err) { app().toast(err.message, true); } };
  window.saOpenBatchModal = () => {
    const prods = S.data?.products || [];
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal" style="width:min(480px,calc(100vw - 24px))"><div class="sa-modal-head"><h3>Receive Stock Batch</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div><form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveBatch();"><div class="sa-field"><label>Product</label><select class="sa-select" id="sbProd">${prods.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(p.size)})</option>`).join('')}</select></div><div class="sa-form-2"><div class="sa-field"><label>Batch No</label><input class="sa-input" id="sbNo" required value="B-${Date.now().toString().slice(-5)}" /></div><div class="sa-field"><label>Quantity</label><input class="sa-input" id="sbQty" type="number" min="1" required value="20" /></div></div><div class="sa-form-2"><div class="sa-field"><label>Warehouse</label><input class="sa-input" id="sbWh" value="Main Cold Room" /></div><div class="sa-field"><label>Expiry Date</label><input class="sa-input" id="sbExp" type="date" /></div></div><button type="submit" class="sa-btn primary">Receive</button></form></div>`;
  };
  window.saSaveBatch = async () => { try { await app().api('/api/admin/inventory/batches', { method: 'POST', body: { productId: document.querySelector('#sbProd').value, batchNo: document.querySelector('#sbNo').value.trim(), qty: Number(document.querySelector('#sbQty').value), warehouse: document.querySelector('#sbWh').value.trim(), expDate: document.querySelector('#sbExp').value } }); closeSaModal(); await syncAndRender(); app().toast('Batch received'); } catch (err) { app().toast(err.message, true); } };

  function renderMedia(d) {
    return `<div class="sa-page-head"><div><h1>Product Media Library</h1><p>All packshots, back labels, and merchant-uploaded assets.</p></div>
      <label class="sa-btn primary" style="cursor:pointer">+ Upload Image<input type="file" accept="image/*" hidden onchange="window.saUploadMediaLib(this)" /></label></div>
      <div class="sa-panel"><div class="sa-panel-body" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px">
        ${(d.mediaFiles || []).map(u => `<div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px;text-align:center"><img src="${esc(u)}" style="width:100%;height:96px;object-fit:contain" alt="" /><div style="font-size:11px;color:#64748b;margin-top:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(u)}</div></div>`).join('')}
      </div></div>`;
  }
  window.saUploadMediaLib = input => {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => { try { await app().api('/api/admin/upload', { method: 'POST', body: { dataUrl: reader.result } }); await syncAndRender(); app().toast('Image uploaded to library'); } catch (err) { app().toast(err.message, true); } };
    reader.readAsDataURL(file);
  };

  function renderAplus(d) {
    return `<div class="sa-page-head"><div><h1>A+ Content Manager</h1><p>Edit ingredients, storage care, usage instructions, and information artwork per SKU.</p></div></div>
      <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table">
        <thead><tr><th>Product</th><th>Ingredients</th><th>Storage</th><th>A+ Guide</th><th>Edit</th></tr></thead>
        <tbody>${(d.products || []).map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.ingredients)}</td><td style="max-width:260px;font-size:12px">${esc(p.store)}</td><td><img class="sa-thumb" src="${esc(p.infoImg)}" alt="" /></td><td><button type="button" class="sa-btn sm" onclick="window.saOpenProductModal('${p.id}')">Edit A+</button></td></tr>`).join('')}</tbody>
      </table></div></div>`;
  }

  // --- B2B: ENQUIRIES, LEADS, QUOTATIONS, DISTRIBUTORS, WHOLESALE ORDERS ---
  function renderEnquiries(d) {
    const list = (d.enquiries || []).filter(e => (S.enqType === 'all' || e.enquiry_type === S.enqType) && (!S.enqSearch || `${e.ref_code} ${e.name} ${e.email} ${e.subject}`.toLowerCase().includes(S.enqSearch.toLowerCase())));
    return `<div class="sa-page-head"><div><h1>Customer &amp; Business Enquiries</h1><p>Contact form submissions, order help requests, and general enquiries.</p></div><a class="sa-btn" href="/api/admin/export/enquiries.csv" target="_blank">Export CSV</a></div>
      <div class="sa-panel">
        <div class="sa-toolbar">
          <div class="sa-tabs">${['all', 'general', 'order', 'b2b'].map(t => `<button type="button" class="sa-tab ${S.enqType === t ? 'active' : ''}" onclick="window.saSetEnqType('${t}')">${t.toUpperCase()}</button>`).join('')}</div>
          <input class="sa-input" style="width:220px" placeholder="Search ref, name, email…" value="${esc(S.enqSearch)}" oninput="window.saSetEnqSearch(this.value)" />
        </div>
        <div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th>Ref</th><th>Type</th><th>Customer</th><th>Subject / Order</th><th>Assigned</th><th>Status</th><th>Manage</th></tr></thead>
          <tbody>${list.map(e => `<tr><td><b>${esc(e.ref_code)}</b></td><td>${esc(e.enquiry_type)}</td><td><b>${esc(e.name)}</b><div style="font-size:11px;color:#64748b">${esc(e.email)} ${e.phone ? '· ' + esc(e.phone) : ''}</div></td><td><b>${esc(e.subject)}</b>${e.order_number ? `<div style="font-size:11px">Order: ${esc(e.order_number)}</div>` : ''}</td><td>${esc(e.assigned_to || 'Unassigned')}</td><td>${statusPill(e.status)}</td><td><button type="button" class="sa-btn sm" onclick="window.saOpenEnquiryModal('${e.id}')">Manage</button></td></tr>`).join('') || `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px">No enquiries yet.</td></tr>`}</tbody>
        </table></div>
      </div>`;
  }
  window.saSetEnqType = t => { S.enqType = t; app().render(false); };
  window.saSetEnqSearch = v => { S.enqSearch = v; app().render(false); };
  window.saOpenEnquiryModal = id => {
    const e = (S.data?.enquiries || []).find(x => x.id === id);
    if (!e) return;
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal"><div class="sa-modal-head"><h3>Enquiry ${esc(e.ref_code)}</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div>
      <form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveEnquiry('${e.id}');">
        <div style="font-size:13px;background:#f8fafc;padding:10px;border-radius:6px;border:1px solid #e2e8f0"><b>${esc(e.subject)}</b><p style="margin:6px 0 0">${esc(e.message)}</p></div>
        <div class="sa-form-2"><div class="sa-field"><label>Status</label><select class="sa-select" id="eqSt">${['Pending', 'In Progress', 'Resolved'].map(s => `<option value="${s}" ${e.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div><div class="sa-field"><label>Assign To</label><input class="sa-input" id="eqAss" value="${esc(e.assigned_to || '')}" /></div></div>
        <div class="sa-field"><label>Internal Notes</label><textarea class="sa-textarea" id="eqNotes">${esc(e.internal_notes || '')}</textarea></div>
        <div class="sa-field"><label>Log Communication Note (Optional)</label><input class="sa-input" id="eqComm" placeholder="e.g. Called customer, shared tracking link" /></div>
        ${(e.communicationLog || []).length ? `<div style="font-size:12px;color:#475569"><b>Communication Log:</b><br/>${e.communicationLog.map(c => `${esc(c.at.slice(0, 16))} (${esc(c.by)}): ${esc(c.note)}`).join('<br/>')}</div>` : ''}
        <button type="submit" class="sa-btn primary">Update Enquiry</button>
      </form></div>`;
  };
  window.saSaveEnquiry = async id => {
    try { await app().api(`/api/admin/enquiries/${id}`, { method: 'PATCH', body: { status: document.querySelector('#eqSt').value, assignedTo: document.querySelector('#eqAss').value.trim(), internalNotes: document.querySelector('#eqNotes').value.trim(), commEntry: document.querySelector('#eqComm').value.trim() } }); closeSaModal(); await syncAndRender(); app().toast('Enquiry updated'); }
    catch (err) { app().toast(err.message, true); }
  };

  function renderLeads(d, filterQuotes = false) {
    const stages = ['All', 'New', 'Contacted', 'Qualified', 'Sample Requested', 'Quotation Sent', 'Negotiation', 'Won', 'Lost'];
    const list = (d.leads || []).filter(l => filterQuotes ? (l.quote_amount > 0 || l.status === 'Quotation Sent') : (S.leadStage === 'All' || l.status === S.leadStage));
    return `<div class="sa-page-head"><div><h1>${filterQuotes ? 'B2B Quotations' : 'B2B Leads Pipeline'}</h1><p>Track commercial buyers from enquiry to quotation and won wholesale order.</p></div></div>
      <div class="sa-panel">
        ${!filterQuotes ? `<div class="sa-toolbar"><div class="sa-tabs">${stages.map(st => `<button type="button" class="sa-tab ${S.leadStage === st ? 'active' : ''}" onclick="window.saSetLeadStage('${st}')">${st}</button>`).join('')}</div></div>` : ''}
        <div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th>RFQ #</th><th>Business</th><th>Product &amp; Qty</th><th>Assigned</th><th>Quote (₹)</th><th>Follow-up</th><th>Stage</th><th>Manage</th></tr></thead>
          <tbody>${list.map(l => `<tr><td><b>${esc(l.ref_code)}</b></td><td><b>${esc(l.business_name)}</b><div style="font-size:11px;color:#64748b">${esc(l.email)} · ${esc(l.city)}</div></td><td>${esc(l.product_name)}<div style="font-size:11px;color:#64748b">${esc(l.quantity)}</div></td><td>${esc(l.assigned_to || '—')}</td><td class="sa-num">${l.quote_amount ? money(l.quote_amount) : '—'}</td><td>${esc(l.follow_up_date || '—')}</td><td>${statusPill(l.status)}</td><td><button type="button" class="sa-btn sm" onclick="window.saOpenLeadModal('${l.id}')">Manage / Quote</button></td></tr>`).join('') || `<tr><td colspan="8" style="text-align:center;color:#64748b;padding:24px">No B2B leads found.</td></tr>`}</tbody>
        </table></div>
      </div>`;
  }
  window.saSetLeadStage = st => { S.leadStage = st; app().render(false); };
  window.saOpenLeadModal = id => {
    const l = (S.data?.leads || []).find(x => x.id === id);
    if (!l) return;
    const stages = ['New', 'Contacted', 'Qualified', 'Sample Requested', 'Quotation Sent', 'Negotiation', 'Won', 'Lost'];
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal"><div class="sa-modal-head"><h3>B2B Lead ${esc(l.ref_code)} · ${esc(l.business_name)}</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div>
      <form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveLead('${l.id}');">
        <div style="font-size:12.5px;color:#475569"><b>Product:</b> ${esc(l.product_name)} (${esc(l.quantity)}) · <b>City:</b> ${esc(l.city)} · <b>Contact:</b> ${esc(l.email)} ${esc(l.phone)}</div>
        <div class="sa-form-2"><div class="sa-field"><label>Pipeline Stage</label><select class="sa-select" id="slSt">${stages.map(s => `<option value="${s}" ${l.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div><div class="sa-field"><label>Assigned Owner</label><input class="sa-input" id="slAss" value="${esc(l.assigned_to || '')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Quotation Amount (₹)</label><input class="sa-input" id="slQamt" type="number" min="0" value="${l.quote_amount || 0}" /></div><div class="sa-field"><label>Follow-up Date</label><input class="sa-input" id="slFup" type="date" value="${esc(l.follow_up_date || '')}" /></div></div>
        <div class="sa-field"><label>Quotation Terms</label><textarea class="sa-textarea" id="slQnotes">${esc(l.quote_notes || '')}</textarea></div>
        <div class="sa-field"><label>Sales Notes</label><textarea class="sa-textarea" id="slNotes">${esc(l.notes || '')}</textarea></div>
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">
          <button type="button" class="sa-btn" onclick="window.saConvertLeadToOrder('${l.id}')">Convert to Wholesale Order</button>
          <button type="submit" class="sa-btn primary">Save Lead &amp; Quotation</button>
        </div>
      </form></div>`;
  };
  window.saSaveLead = async id => {
    try {
      await app().api(`/api/admin/leads/${id}`, { method: 'PATCH', body: { status: document.querySelector('#slSt').value, assignedTo: document.querySelector('#slAss').value.trim(), quoteAmount: Number(document.querySelector('#slQamt').value), followUpDate: document.querySelector('#slFup').value, quoteNotes: document.querySelector('#slQnotes').value.trim(), notes: document.querySelector('#slNotes').value.trim() } });
      closeSaModal(); await syncAndRender(); app().toast('Lead updated');
    } catch (err) { app().toast(err.message, true); }
  };
  window.saConvertLeadToOrder = async id => {
    const l = (S.data?.leads || []).find(x => x.id === id);
    if (!l) return;
    try {
      await app().api('/api/admin/wholesale-orders', { method: 'POST', body: { leadId: l.id, businessName: l.business_name, productName: l.product_name, quantity: l.quantity, agreedAmount: Number(document.querySelector('#slQamt')?.value || l.quote_amount || 0), notes: l.quote_notes } });
      await app().api(`/api/admin/leads/${id}`, { method: 'PATCH', body: { status: 'Won' } });
      closeSaModal(); S.module = 'wholesale_orders'; await syncAndRender(); app().toast('Converted to Wholesale Order');
    } catch (err) { app().toast(err.message, true); }
  };

  function renderDistributors(d) {
    return `<div class="sa-page-head"><div><h1>Distributors</h1><p>Manage regional B2B distributors and credit terms.</p></div><button type="button" class="sa-btn primary" onclick="window.saOpenDistModal()">+ Add Distributor</button></div>
      <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Business</th><th>Contact</th><th>City / Region</th><th>Tier</th><th>Credit Terms</th><th>Status</th></tr></thead>
      <tbody>${(d.distributors || []).map(x => `<tr><td><b>${esc(x.business_name)}</b></td><td>${esc(x.contact_name)} · ${esc(x.phone)}</td><td>${esc(x.city)} (${esc(x.region)})</td><td>${esc(x.tier)}</td><td>${esc(x.credit_terms)}</td><td>${statusPill(x.status)}</td></tr>`).join('') || `<tr><td colspan="6" style="text-align:center;color:#64748b;padding:24px">No distributors registered yet.</td></tr>`}</tbody></table></div></div>`;
  }
  window.saOpenDistModal = () => {
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal" style="width:min(500px,calc(100vw - 24px))"><div class="sa-modal-head"><h3>Add Distributor</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div><form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveDist();"><div class="sa-field"><label>Business Name *</label><input class="sa-input" id="dsBiz" required /></div><div class="sa-form-2"><div class="sa-field"><label>Contact</label><input class="sa-input" id="dsCont" /></div><div class="sa-field"><label>Phone</label><input class="sa-input" id="dsPh" /></div></div><div class="sa-form-2"><div class="sa-field"><label>City</label><input class="sa-input" id="dsCity" /></div><div class="sa-field"><label>Credit Terms</label><input class="sa-input" id="dsCred" value="Advance / NEFT" /></div></div><button type="submit" class="sa-btn primary">Save Distributor</button></form></div>`;
  };
  window.saSaveDist = async () => { try { await app().api('/api/admin/distributors', { method: 'POST', body: { businessName: document.querySelector('#dsBiz').value.trim(), contactName: document.querySelector('#dsCont').value.trim(), phone: document.querySelector('#dsPh').value.trim(), city: document.querySelector('#dsCity').value.trim(), creditTerms: document.querySelector('#dsCred').value.trim() } }); closeSaModal(); await syncAndRender(); } catch (err) { app().toast(err.message, true); } };

  function renderWholesaleOrders(d) {
    return `<div class="sa-page-head"><div><h1>Wholesale Orders</h1><p>Commercial orders converted from approved B2B quotations.</p></div></div>
      <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Order Code</th><th>Business</th><th>Product</th><th>Qty</th><th>Agreed Amount</th><th>Terms</th><th>Status</th></tr></thead>
      <tbody>${(d.wholesaleOrders || []).map(w => `<tr><td><b>${esc(w.order_code)}</b></td><td><b>${esc(w.business_name)}</b></td><td>${esc(w.product_name)}</td><td>${esc(w.quantity)}</td><td class="sa-num"><b>${money(w.agreed_amount)}</b></td><td>${esc(w.payment_terms)}</td><td>${statusPill(w.status)}</td></tr>`).join('') || `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:24px">No wholesale orders recorded yet.</td></tr>`}</tbody></table></div></div>`;
  }

  // --- MAIN RENDER DISPATCH ---
  window.renderAdminPage = async () => {
    if (!S.authChecked) await checkAuth();
    if (!S.authenticated) return renderAuthPage();
    if (S.demoPreview && (!S.data || S._lastHashWasStorefront)) {
      S._lastHashWasStorefront = false;
      window.saEnterDemoPreview(true);
    }
    if (!S.demoPreview && (!S.data || S._lastHashWasStorefront || (Date.now() - (S._lastLoadedAt || 0) > 2000))) {
      S._lastHashWasStorefront = false;
      try { await loadDashboard(); } catch { S.authenticated = false; return renderAuthPage(); }
    }

    const d = S.data;
    const m = d.metrics || {};
    const alerts = [];
    if (m.pendingOrders) alerts.push({ text: `${m.pendingOrders} order(s) awaiting dispatch`, mod: 'orders' });
    if (m.lowStockCount) alerts.push({ text: `${m.lowStockCount} SKU(s) low on stock`, mod: 'inventory' });
    if (m.openLeadsCount) alerts.push({ text: `${m.openLeadsCount} open B2B lead(s)`, mod: 'leads' });
    if (m.pendingEnquiriesCount) alerts.push({ text: `${m.pendingEnquiriesCount} pending customer enquiry(s)`, mod: 'enquiries' });

    const navGroups = [
      { title: '', icon: SVG.overview, items: [{ id: 'overview', label: 'Overview', count: '' }] },
      { title: 'Commerce', icon: SVG.commerce, items: [
        { id: 'orders', label: 'Orders', count: m.pendingOrders || '' },
        { id: 'customers', label: 'Customers', count: m.customerCount || '' },
        { id: 'returns', label: 'Returns', count: m.returnsCount || '' },
        { id: 'refunds', label: 'Refunds', count: '' },
        { id: 'abandoned_carts', label: 'Abandoned carts', count: (d.abandonedCarts || []).length || '' }
      ]},
      { title: 'Catalogue', icon: SVG.catalogue, items: [
        { id: 'products', label: 'Products', count: d.products.length },
        { id: 'categories', label: 'Categories', count: '' },
        { id: 'variants', label: 'Variants', count: '' },
        { id: 'inventory', label: 'Inventory', count: m.lowStockCount || '' },
        { id: 'media', label: 'Product media', count: '' },
        { id: 'aplus', label: 'A+ content', count: '' }
      ]},
      { title: 'B2B', icon: SVG.b2b, items: [
        { id: 'enquiries', label: 'Business enquiries', count: m.pendingEnquiriesCount || '' },
        { id: 'leads', label: 'Leads', count: m.openLeadsCount || '' },
        { id: 'quotations', label: 'Quotations', count: m.openQuotationsCount || '' },
        { id: 'distributors', label: 'Distributors', count: '' },
        { id: 'wholesale_orders', label: 'Wholesale orders', count: '' }
      ]},
      { title: 'Marketing', icon: SVG.marketing, items: [
        { id: 'coupons', label: 'Coupons', count: d.coupons.length },
        { id: 'discounts', label: 'Discounts', count: '' },
        { id: 'banners', label: 'Campaign banners', count: '' },
        { id: 'analytics', label: 'Customer analytics', count: '' },
        { id: 'recommendations', label: 'Recommendations', count: '' }
      ]},
      { title: 'Website', icon: SVG.website, items: [
        { id: 'cms_home', label: 'Homepage', count: '' },
        { id: 'cms_nav', label: 'Header & nav', count: '' },
        { id: 'cms_footer', label: 'Footer', count: '' },
        { id: 'cms_contact', label: 'Contact info', count: '' },
        { id: 'cms_about', label: 'About us', count: '' },
        { id: 'cms_faqs', label: 'FAQs', count: '' },
        { id: 'cms_policies', label: 'Policies', count: '' },
        { id: 'cms_seo', label: 'SEO', count: '' }
      ]},
      { title: 'Operations', icon: SVG.operations, items: [
        { id: 'delivery_methods', label: 'Delivery methods', count: (d.deliveryMethods || []).length },
        { id: 'delivery_zones', label: 'Delivery zones', count: '' },
        { id: 'shipping', label: 'Shipping', count: '' },
        { id: 'payments', label: 'Payments', count: '' },
        { id: 'taxes', label: 'Taxes', count: '' },
        { id: 'warehouses', label: 'Warehouses', count: '' },
        { id: 'notifications', label: 'Notifications', count: '' }
      ]},
      { title: 'Settings', icon: SVG.settings, items: [
        { id: 'business_profile', label: 'Business profile', count: '' },
        { id: 'staff', label: 'Staff management', count: '' },
        { id: 'roles', label: 'Roles & permissions', count: '' },
        { id: 'integrations', label: 'Integrations', count: '' },
        { id: 'audit_logs', label: 'Audit logs', count: '' },
        { id: 'backup', label: 'Backup & recovery', count: '' }
      ]}
    ];

    let content = '';
    if (S.module === 'overview') content = renderOverview(d);
    else if (S.module === 'orders') content = renderOrders(d);
    else if (S.module === 'customers') content = renderCustomers(d);
    else if (S.module === 'returns') content = renderReturns(d);
    else if (S.module === 'refunds') content = renderRefunds(d);
    else if (S.module === 'abandoned_carts') content = renderAbandonedCarts(d);
    else if (S.module === 'products') content = renderProducts(d);
    else if (S.module === 'categories') content = renderCategories(d);
    else if (S.module === 'variants') content = renderVariants(d);
    else if (S.module === 'inventory') content = renderInventory(d);
    else if (S.module === 'media') content = renderMedia(d);
    else if (S.module === 'aplus') content = renderAplus(d);
    else if (S.module === 'enquiries') content = renderEnquiries(d);
    else if (S.module === 'leads') content = renderLeads(d, false);
    else if (S.module === 'quotations') content = renderLeads(d, true);
    else if (S.module === 'distributors') content = renderDistributors(d);
    else if (S.module === 'wholesale_orders') content = renderWholesaleOrders(d);
    else if (typeof window.renderAdminOpsModule === 'function') content = window.renderAdminOpsModule(S.module, d);

    const activeLabel = navGroups.flatMap(g => g.items).find(i => i.id === S.module)?.label || 'Overview';

    return `<div class="saas-root">
      <div class="sa-sidebar-shade ${S.mobileSidebarOpen ? 'open' : ''}" onclick="window.saToggleSidebar()"></div>
      <div class="saas-layout ${S.sidebarCollapsed ? 'collapsed' : ''}">
        <aside class="sa-sidebar ${S.mobileSidebarOpen ? 'open' : ''}">
          <div class="sa-brand-bar">
            <div class="sa-logo"><span class="sa-logo-mark">A</span><span class="sa-logo-text">${esc(d.settings?.business?.brandName || 'Amrit')} Console</span></div>
            <button type="button" class="sa-btn icon sm" onclick="window.saToggleSidebar()" aria-label="Toggle sidebar">${SVG.menu}</button>
          </div>
          <nav class="sa-nav" aria-label="Control Centre Navigation">
            ${navGroups.map(g => `
              ${g.title ? `<div class="sa-nav-group">${g.title}</div>` : ''}
              ${g.items.map(it => `
                <button type="button" class="sa-nav-btn ${S.module === it.id ? 'active' : ''}" onclick="window.saSetModule('${it.id}')">
                  ${g.icon}
                  <span class="sa-nav-label">${it.label}</span>
                  ${it.count !== '' ? `<span class="sa-nav-count">${it.count}</span>` : ''}
                </button>
              `).join('')}
            `).join('')}
          </nav>
          <div class="sa-sidebar-foot">
            <div class="sa-user-chip"><span class="sa-avatar">${esc((S.user?.name || 'A')[0].toUpperCase())}</span><div class="sa-user-meta"><b>${esc(S.user?.name || 'Admin')}</b><small>${esc((S.user?.role || '').replace('_', ' '))}</small></div></div>
            <button type="button" class="sa-btn sm" onclick="window.saLogout()">Sign out</button>
          </div>
        </aside>
        <div class="sa-main">
          <header class="sa-topbar">
            <div class="sa-top-left">
              <button type="button" class="sa-btn icon sa-mobile-burger" onclick="window.saToggleSidebar()" aria-label="Open menu">${SVG.menu}</button>
              <div class="sa-breadcrumb"><span>Amrit</span><span>/</span><b>${esc(activeLabel)}</b></div>
            </div>
            <div class="sa-top-right">
              <div class="sa-global-search"><input placeholder="Search orders, SKUs, leads…" value="${esc(S.globalQuery)}" oninput="window.saGlobalSearchInput(this.value)" /><div id="saSearchPopover" class="sa-search-popover" hidden></div></div>
              <select class="sa-select" aria-label="Date range" onchange="window.saSetRange(this.value)">
                <option value="all" ${S.range === 'all' ? 'selected' : ''}>All time</option>
                <option value="7d" ${S.range === '7d' ? 'selected' : ''}>Last 7 days</option>
                <option value="30d" ${S.range === '30d' ? 'selected' : ''}>Last 30 days</option>
                <option value="90d" ${S.range === '90d' ? 'selected' : ''}>Last 90 days</option>
              </select>
              <div class="sa-notif-wrap">
                <button type="button" class="sa-btn icon" onclick="window.saToggleNotif()" aria-label="Notifications">${SVG.bell}${alerts.length ? '<span class="sa-notif-dot"></span>' : ''}</button>
                ${S.notifOpen ? `<div class="sa-notif-popover"><b style="font-size:12px;display:block;padding:4px 8px">Alerts (${alerts.length})</b>${alerts.map(a => `<div class="sa-notif-item" onclick="window.saSetModule('${a.mod}')">${esc(a.text)}</div>`).join('') || `<div class="sa-notif-item" style="color:#64748b">All clear</div>`}</div>` : ''}
              </div>
              <a class="sa-btn" href="#home">Storefront</a>
            </div>
          </header>
          <main class="sa-content">${content}</main>
        </div>
      </div>
    </div>`;
  };

  window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#admin')) S._lastHashWasStorefront = true; });
})();
