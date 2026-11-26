(() => {
  const shared = () => window.AmritAdminShared;

  window.renderAdminOpsModule = (mod, d) => {
    const { app, esc, money, statusPill, syncAndRender, closeSaModal } = shared();
    const biz = d.settings?.business || {};
    const integ = d.settings?.integrations || {};
    const notif = d.settings?.notifications || {};
    const cms = d.cms || {};

    // --- MARKETING: COUPONS, DISCOUNTS, BANNERS, ANALYTICS, RECOMMENDATIONS ---
    if (mod === 'coupons' || mod === 'discounts') {
      return `
        <div class="sa-page-head"><div><h1>${mod === 'discounts' ? 'Discounts & Prepaid Offers' : 'Coupons'}</h1><p>Manage coupon rules, first-order offers, category scopes, and prepaid bonuses.</p></div><button type="button" class="sa-btn primary" onclick="window.saOpenCouponModal()">+ Create Coupon</button></div>
        <div class="sa-panel" style="margin-bottom:16px"><div class="sa-panel-body">
          <form style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap" onsubmit="event.preventDefault(); window.saSavePrepaidPct();">
            <div class="sa-field"><label>Prepaid Bonus Discount (%)</label><input class="sa-input" id="mkPrepaid" type="number" min="0" max="50" value="${biz.prepaidDiscountPct ?? 3}" /></div>
            <button type="submit" class="sa-btn primary">Update Prepaid Discount</button>
          </form>
        </div></div>
        <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th>Code</th><th>Discount</th><th>Scope</th><th>Min Order</th><th>Usage</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${(d.coupons || []).map(c => `<tr><td><b>${esc(c.code)}</b><div style="font-size:11px;color:#64748b">${esc(c.label)}</div></td><td class="sa-num">${c.type === 'flat' ? money(c.value) : `${c.value}%`}</td><td>${esc(c.scope)}${c.scope_value ? `: ${esc(c.scope_value)}` : ''}</td><td class="sa-num">${money(c.min_order)}</td><td class="sa-num">${c.usage_count}${c.usage_limit ? `/${c.usage_limit}` : ''}</td><td>${esc((c.expires_at || '').slice(0, 10) || '—')}</td><td>${statusPill(c.active ? 'published' : 'draft')}</td><td><button type="button" class="sa-btn sm" onclick="window.saToggleCoupon('${esc(c.code)}', ${!c.active})">${c.active ? 'Pause' : 'Activate'}</button> <button type="button" class="sa-btn sm danger" onclick="window.saDelCoupon('${esc(c.code)}')">Delete</button></td></tr>`).join('')}</tbody>
        </table></div></div>`;
    }

    if (mod === 'banners') {
      const p = cms.promoBanner || {};
      return `<div class="sa-page-head"><div><h1>Campaign Banners</h1><p>Manage storefront announcement bar and flagship promotional banner.</p></div></div>
        <div class="sa-panel"><div class="sa-panel-body"><form style="display:grid;gap:12px" onsubmit="event.preventDefault(); window.saSaveBanners();">
          <div class="sa-field"><label>Announcement Bar</label><input class="sa-input" id="bnAnn" value="${esc(cms.announcement || '')}" /></div>
          <div class="sa-form-2"><div class="sa-field"><label>Promo Title</label><input class="sa-input" id="bnTitle" value="${esc(p.title || '')}" /></div><div class="sa-field"><label>Promo CTA Link</label><input class="sa-input" id="bnHref" value="${esc(p.ctaHref || '#product/d0')}" /></div></div>
          <div class="sa-field"><label>Promo Subtitle</label><input class="sa-input" id="bnSub" value="${esc(p.subtitle || '')}" /></div>
          <div><button type="submit" class="sa-btn primary">Publish Banners</button></div>
        </form></div></div>`;
    }

    if (mod === 'analytics') {
      const f = d.analytics?.funnel || {};
      const maxF = Math.max(1, f.pageViews || 0, f.productViews || 0, f.addToCart || 0, f.checkoutStart || 0, f.purchases || 0);
      return `<div class="sa-page-head"><div><h1>Customer Behaviour Analytics</h1><p>Conversion funnel, search queries, and high-traffic low-conversion signals.</p></div></div>
        <div class="sa-kpi-grid"><div class="sa-kpi"><div class="sa-kpi-label">Product Views</div><div class="sa-kpi-val">${f.productViews || 0}</div></div><div class="sa-kpi"><div class="sa-kpi-label">Searches</div><div class="sa-kpi-val">${f.searches || 0}</div></div><div class="sa-kpi"><div class="sa-kpi-label">Add to Carts</div><div class="sa-kpi-val">${f.addToCart || 0}</div></div><div class="sa-kpi"><div class="sa-kpi-label">Abandoned Checkouts</div><div class="sa-kpi-val">${f.abandonedCheckouts || 0}</div></div></div>
        <div class="sa-grid-2">
          <div class="sa-panel" style="margin-bottom:0"><div class="sa-panel-head"><h2>Conversion Funnel</h2></div><div class="sa-panel-body">
            ${[['Page Views', f.pageViews || 0], ['Product Views', f.productViews || 0], ['Add to Cart', f.addToCart || 0], ['Checkout Start', f.checkoutStart || 0], ['Purchases', f.purchases || 0]].map(([l, v]) => `<div class="sa-funnel-row"><span>${l}</span><div class="sa-funnel-track"><div class="sa-funnel-fill" style="width:${Math.round((v / maxF) * 100)}%"></div></div><b class="sa-num" style="text-align:right">${v}</b></div>`).join('')}
          </div></div>
          <div class="sa-panel" style="margin-bottom:0"><div class="sa-panel-head"><h2>Most Viewed &amp; Top Searches</h2></div><div class="sa-table-wrap"><table class="sa-table">
            <thead><tr><th>Product / Search Query</th><th>Count</th></tr></thead>
            <tbody>${(d.analytics?.topViewed || []).map(v => `<tr><td>View: <b>${esc(v.name || v.product_id)}</b></td><td class="sa-num">${v.views}</td></tr>`).join('')}${(d.analytics?.topSearches || []).map(s => `<tr><td>Search: <code>${esc(s.search_query)}</code> (${s.last_results} hits)</td><td class="sa-num">${s.cnt}</td></tr>`).join('') || `<tr><td colspan="2" style="color:#64748b">No activity logged yet.</td></tr>`}</tbody>
          </table></div></div>
        </div>`;
    }

    if (mod === 'recommendations') {
      return `<div class="sa-page-head"><div><h1>Product Recommendations</h1><p>Toggle featured flagship products and category merchandising.</p></div></div>
        <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Product</th><th>Category</th><th>Featured Flagship</th><th>Toggle</th></tr></thead>
        <tbody>${(d.products || []).map(p => `<tr><td><b>${esc(p.name)}</b> (${esc(p.size)})</td><td>${esc(p.cat)}</td><td>${p.featured ? statusPill('published') : statusPill('draft')}</td><td><button type="button" class="sa-btn sm" onclick="window.saToggleFeatured('${p.id}', ${!p.featured})">${p.featured ? 'Unfeature' : 'Make Flagship'}</button></td></tr>`).join('')}</tbody></table></div></div>`;
    }

    // --- WEBSITE CMS ---
    if (mod.startsWith('cms_')) {
      return renderCmsSection(mod, cms, biz, esc);
    }

    // --- OPERATIONS ---
    if (mod === 'delivery_methods') {
      return `<div class="sa-page-head"><div><h1>Delivery Methods</h1><p>Configure local cold-chain, standard, express, pickup, B2B freight, and Shiprocket rules.</p></div><button type="button" class="sa-btn primary" onclick="window.saOpenDeliveryModal()">+ Add Delivery Method</button></div>
        <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th>Method</th><th>Type</th><th>Cold-Chain</th><th>PINs / Regions</th><th>Charges</th><th>Min Order</th><th>COD</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${(d.deliveryMethods || []).map(m => `<tr>
            <td><b>${esc(m.name)}</b><div style="font-size:11px;color:#64748b">${esc(m.estimated_range)}</div></td>
            <td>${esc(m.method_type)}</td>
            <td>${m.cold_chain_supported ? statusPill('published') : 'Ambient'}</td>
            <td style="max-width:180px;font-size:11.5px">${esc(m.serviceable_pins || m.regions || 'All')}</td>
            <td class="sa-num">${money(m.flat_charge)}${m.per_kg_charge ? ` + ${money(m.per_kg_charge)}/kg` : ''}${m.free_threshold ? `<div style="font-size:11px;color:#64748b">Free ≥ ${money(m.free_threshold)}</div>` : ''}</td>
            <td class="sa-num">${money(m.min_order)}</td>
            <td>${m.cod_eligible ? 'Yes' : 'No'}</td>
            <td>${statusPill(m.active ? 'Active' : 'Inactive')}</td>
            <td><button type="button" class="sa-btn sm" onclick="window.saOpenDeliveryModal('${m.id}')">Edit</button> <button type="button" class="sa-btn sm danger" onclick="window.saDeleteDelivery('${m.id}')">Delete</button></td>
          </tr>`).join('')}</tbody>
        </table></div></div>`;
    }

    if (mod === 'delivery_zones') {
      return `<div class="sa-page-head"><div><h1>Delivery Zones &amp; Dairy Cold-Chain Rules</h1><p>Separate shelf-stable vs perishable fresh dairy logistics and mixed-cart strategy.</p></div></div>
        <div class="sa-panel"><div class="sa-panel-body"><form style="display:grid;gap:12px;max-width:720px" onsubmit="event.preventDefault(); window.saSaveZones();">
          <div class="sa-field"><label>Local Cold-Chain Serviceable PIN Codes (comma-separated)</label><textarea class="sa-textarea" id="dzPins">${esc(biz.localDeliveryZones || '')}</textarea></div>
          <div class="sa-form-2">
            <div class="sa-field"><label>Cold-Chain Radius (km)</label><input class="sa-input" id="dzRad" type="number" value="${biz.coldChainRadiusKm ?? 25}" /></div>
            <div class="sa-field"><label>Daily Fresh Dairy Cut-off Time (HH:MM)</label><input class="sa-input" id="dzCut" value="${esc(biz.coldChainCutOff || '20:00')}" /></div>
          </div>
          <div class="sa-form-2">
            <div class="sa-field"><label>Max Cold-Chain Delivery Duration (hours)</label><input class="sa-input" id="dzHrs" type="number" value="${biz.coldChainMaxHours ?? 24}" /></div>
            <div class="sa-field"><label>Mixed Cart Fulfilment Strategy (Outside Zone)</label><select class="sa-select" id="dzMix"><option value="block_chilled_outside_zone" ${biz.mixedCartStrategy === 'block_chilled_outside_zone' ? 'selected' : ''}>Explain &amp; block chilled items outside zone</option><option value="split_shipment" ${biz.mixedCartStrategy === 'split_shipment' ? 'selected' : ''}>Prompt separate shipment for ambient vs local chilled</option></select></div>
          </div>
          <div class="sa-field"><label>Storefront Cold-Chain Notice</label><input class="sa-input" id="dzNote" value="${esc(biz.coldChainNote || '')}" /></div>
          <div><button type="submit" class="sa-btn primary">Save Dairy Zone Rules</button></div>
        </form></div></div>`;
    }

    if (mod === 'shipping') {
      return `<div class="sa-page-head"><div><h1>Shipping &amp; Shiprocket Integration</h1><p>Live integration status and Shiprocket courier configuration.</p></div></div>
        <div class="sa-panel"><div class="sa-panel-body">
          <p><b>Shiprocket Status:</b> ${integ.shiprocketConfigured ? statusPill('Active') + ' Credentials configured' : statusPill('Pending Payment') + ' Credentials required — live courier booking disabled until configured'}</p>
          <p style="font-size:13px;color:#64748b;margin-top:8px">Pickup PIN: <b>${esc(integ.shiprocketPickupPin || 'Not set')}</b></p>
          <button type="button" class="sa-btn" style="margin-top:12px" onclick="window.saSetModule('integrations')">Configure Shiprocket Credentials</button>
        </div></div>`;
    }

    if (mod === 'payments') {
      return `<div class="sa-page-head"><div><h1>Payment Methods &amp; COD Rules</h1><p>Configure Cashfree gateway, Cash on Delivery limits, and prepaid discounts.</p></div></div>
        <div class="sa-panel"><div class="sa-panel-body"><form style="display:grid;gap:12px;max-width:680px" onsubmit="event.preventDefault(); window.saSavePayments();">
          <p><b>Cashfree Gateway:</b> ${integ.cashfreeConfigured ? statusPill('Active') + ` (${esc(integ.cashfreeEnv)})` : statusPill('Pending Payment') + ' API credentials not configured'}</p>
          <div class="sa-form-2">
            <div class="sa-field"><label>Prepaid Bonus Discount (%)</label><input class="sa-input" id="pmPre" type="number" min="0" max="50" value="${biz.prepaidDiscountPct ?? 3}" /></div>
            <div class="sa-field"><label>Max Order Value for COD (₹, 0 = no limit)</label><input class="sa-input" id="pmCodMax" type="number" min="0" value="${biz.codMaxOrder ?? 15000}" /></div>
          </div>
          <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="pmCod" ${biz.codEnabled !== false ? 'checked' : ''} /> Enable Cash on Delivery</label>
          <div style="display:flex;gap:8px"><button type="submit" class="sa-btn primary">Save Payment Rules</button><button type="button" class="sa-btn" onclick="window.saSetModule('integrations')">Cashfree API Keys</button></div>
        </form></div></div>`;
    }

    if (mod === 'taxes') {
      return `<div class="sa-page-head"><div><h1>Taxes &amp; GST Configuration</h1><p>Configure applicable GST rate and invoice tax identifiers.</p></div></div>
        <div class="sa-panel"><div class="sa-panel-body"><form style="display:grid;gap:12px;max-width:520px" onsubmit="event.preventDefault(); window.saSaveTaxes();">
          <div class="sa-field"><label>Tax / GST Rate (%)</label><input class="sa-input" id="txRate" type="number" min="0" max="28" step="0.5" value="${biz.taxRatePct ?? 0}" /></div>
          <div class="sa-field"><label>GSTIN</label><input class="sa-input" id="txGst" value="${esc(biz.gstin || '')}" placeholder="e.g. 24AAAAA0000A1Z5" /></div>
          <div><button type="submit" class="sa-btn primary">Save Tax Settings</button></div>
        </form></div></div>`;
    }

    if (mod === 'warehouses') {
      return `<div class="sa-page-head"><div><h1>Warehouses &amp; Cold Rooms</h1><p>Manage storage hubs and chilling units.</p></div><button type="button" class="sa-btn primary" onclick="window.saOpenWhModal()">+ Add Warehouse</button></div>
        <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Code</th><th>Name</th><th>Address / PIN</th><th>Cold Storage</th><th>Status</th></tr></thead>
        <tbody>${(d.warehouses || []).map(w => `<tr><td><code>${esc(w.code)}</code></td><td><b>${esc(w.name)}</b></td><td>${esc(w.address)} (PIN ${esc(w.pin)})</td><td>${w.cold_storage ? statusPill('published') : 'Ambient'}</td><td>${statusPill(w.active ? 'Active' : 'Inactive')}</td></tr>`).join('')}</tbody></table></div></div>`;
    }

    if (mod === 'notifications') {
      return `<div class="sa-page-head"><div><h1>Notifications &amp; Templates</h1><p>Provider configuration (never claims sent without valid credentials) and editable templates.</p></div></div>
        <div class="sa-panel" style="margin-bottom:16px"><div class="sa-panel-body"><form style="display:grid;gap:10px;max-width:680px" onsubmit="event.preventDefault(); window.saSaveNotifProviders();">
          <div class="sa-form-2"><div class="sa-field"><label>Email Provider</label><select class="sa-select" id="npEm"><option value="none" ${notif.emailProvider === 'none' ? 'selected' : ''}>Not Configured</option><option value="smtp" ${notif.emailProvider === 'smtp' ? 'selected' : ''}>SMTP</option></select></div><div class="sa-field"><label>SMTP Host</label><input class="sa-input" id="npHost" value="${esc(notif.smtpHost || '')}" /></div></div>
          <div class="sa-form-2"><div class="sa-field"><label>SMS Provider</label><select class="sa-select" id="npSms"><option value="none" ${notif.smsProvider === 'none' ? 'selected' : ''}>Not Configured</option><option value="msg91" ${notif.smsProvider === 'msg91' ? 'selected' : ''}>MSG91</option></select></div><div class="sa-field"><label>WhatsApp Provider</label><select class="sa-select" id="npWa"><option value="none" ${notif.whatsappProvider === 'none' ? 'selected' : ''}>Not Configured</option><option value="meta_cloud" ${notif.whatsappProvider === 'meta_cloud' ? 'selected' : ''}>WhatsApp Cloud API</option></select></div></div>
          <div><button type="submit" class="sa-btn primary">Save Provider Settings</button></div>
        </form></div></div>
        <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Event</th><th>Channel</th><th>Template</th><th>Edit</th></tr></thead>
        <tbody>${(d.notificationTemplates || []).map(t => `<tr><td><b>${esc(t.title)}</b><div style="font-size:11px;color:#64748b">${esc(t.event_key)}</div></td><td>${esc(t.channel)}</td><td style="max-width:340px;font-size:12px">${esc(t.body_template)}</td><td><button type="button" class="sa-btn sm" onclick="window.saEditTemplate('${t.id}')">Edit</button></td></tr>`).join('')}</tbody></table></div></div>`;
    }

    // --- SETTINGS ---
    if (mod === 'business_profile') {
      return renderBusinessProfile(biz, esc);
    }

    if (mod === 'staff' || mod === 'roles') {
      return `<div class="sa-page-head"><div><h1>${mod === 'roles' ? 'Roles & Permissions' : 'Staff Management'}</h1><p>Role-based access control across operations, support, warehouse, and super admin.</p></div><button type="button" class="sa-btn primary" onclick="window.saOpenStaffModal()">+ Add Staff Member</button></div>
        <div class="sa-panel" style="margin-bottom:16px"><div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th>Name</th><th>Username / Email</th><th>Role</th><th>Status</th><th>Last Login</th></tr></thead>
          <tbody>${(d.staffUsers || []).map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.username)} · ${esc(u.email)}</td><td><span class="sa-pill blue">${esc(u.role)}</span></td><td>${statusPill(u.active ? 'Active' : 'Inactive')}</td><td>${esc((u.last_login_at || '').slice(0, 16).replace('T', ' ') || '—')}</td></tr>`).join('')}</tbody>
        </table></div></div>
        <div class="sa-panel"><div class="sa-panel-head"><h2>RBAC Permission Matrix</h2></div><div class="sa-table-wrap"><table class="sa-table">
          <thead><tr><th>Role</th><th>Permissions</th></tr></thead>
          <tbody>
            <tr><td><b>super_admin</b></td><td>Full access (*), Staff management, Integration keys, DB Backup/Restore</td></tr>
            <tr><td><b>manager</b></td><td>Dashboard, Products, Inventory, Orders, Refunds, Customers, Analytics, B2B, Marketing, CMS</td></tr>
            <tr><td><b>support</b></td><td>Dashboard (read), Orders (view/update), Customers, B2B Leads &amp; Enquiries</td></tr>
            <tr><td><b>warehouse</b></td><td>Inventory batches, Stock movements, Order packing &amp; Shiprocket dispatch</td></tr>
          </tbody>
        </table></div></div>`;
    }

    if (mod === 'integrations') {
      return `<div class="sa-page-head"><div><h1>Integrations</h1><p>Cashfree Payments, Shiprocket Logistics, Meta Pixel/CAPI, GA4, and Google Ads.</p></div></div>
        <div class="sa-panel"><div class="sa-panel-body"><form style="display:grid;gap:12px;max-width:720px" onsubmit="event.preventDefault(); window.saSaveIntegrations();">
          <b>Cashfree PG (v2023-08-01)</b>
          <div class="sa-form-2"><div class="sa-field"><label>Environment</label><select class="sa-select" id="intCfEnv"><option value="sandbox" ${integ.cashfreeEnv === 'sandbox' ? 'selected' : ''}>Sandbox</option><option value="production" ${integ.cashfreeEnv === 'production' ? 'selected' : ''}>Production</option></select></div><div class="sa-field"><label>App ID</label><input class="sa-input" id="intCfId" value="${esc(integ.cashfreeAppId || '')}" /></div></div>
          <div class="sa-form-2"><div class="sa-field"><label>Secret Key</label><input class="sa-input" id="intCfSec" type="password" value="${esc(integ.cashfreeSecretKey || '')}" /></div><div class="sa-field"><label>Webhook Secret</label><input class="sa-input" id="intCfWh" type="password" value="${esc(integ.cashfreeWebhookSecret || '')}" /></div></div>
          <b>Shiprocket</b>
          <div class="sa-form-2"><div class="sa-field"><label>Email</label><input class="sa-input" id="intSrEm" value="${esc(integ.shiprocketEmail || '')}" /></div><div class="sa-field"><label>Password</label><input class="sa-input" id="intSrPw" type="password" value="${esc(integ.shiprocketPassword || '')}" /></div></div>
          <div class="sa-field"><label>Pickup PIN</label><input class="sa-input" id="intSrPin" value="${esc(integ.shiprocketPickupPin || '')}" /></div>
          <b>Analytics &amp; Conversion Pixels</b>
          <div class="sa-form-2"><div class="sa-field"><label>Meta Pixel ID</label><input class="sa-input" id="intMetaId" value="${esc(integ.metaPixelId || '')}" /></div><div class="sa-field"><label>Meta CAPI Token</label><input class="sa-input" id="intMetaTok" type="password" value="${esc(integ.metaCapiToken || '')}" /></div></div>
          <div class="sa-form-2"><div class="sa-field"><label>GA4 Measurement ID</label><input class="sa-input" id="intGa4" value="${esc(integ.ga4MeasurementId || '')}" /></div><div class="sa-field"><label>Google Ads ID</label><input class="sa-input" id="intGads" value="${esc(integ.googleAdsId || '')}" /></div></div>
          <div><button type="submit" class="sa-btn primary">Save Integrations</button></div>
        </form></div></div>`;
    }

    if (mod === 'audit_logs') {
      return `<div class="sa-page-head"><div><h1>Audit Logs</h1><p>Tamper-evident operational record of staff actions.</p></div></div>
        <div class="sa-panel"><div class="sa-table-wrap"><table class="sa-table"><thead><tr><th>Timestamp</th><th>Actor</th><th>Role</th><th>Action</th><th>Entity</th><th>IP</th></tr></thead>
        <tbody>${(d.auditLogs || []).map(a => `<tr><td>${esc(a.created_at.slice(0, 19).replace('T', ' '))}</td><td><b>${esc(a.actor_name)}</b></td><td>${esc(a.actor_role)}</td><td><code>${esc(a.action)}</code></td><td>${esc(a.entity_type)} ${esc(a.entity_id)}</td><td>${esc(a.ip)}</td></tr>`).join('')}</tbody></table></div></div>`;
    }

    if (mod === 'backup') {
      return `<div class="sa-page-head"><div><h1>Backup &amp; Recovery</h1><p>Export full SQLite database snapshot or restore CMS and coupon records.</p></div></div>
        <div class="sa-panel"><div class="sa-panel-body" style="display:grid;gap:14px;max-width:520px">
          <a class="sa-btn primary" href="/api/admin/backup" target="_blank">Download Full Database Backup (.json)</a>
          <div class="sa-field"><label>Restore CMS &amp; Coupons from Backup JSON</label><input type="file" accept=".json,application/json" onchange="window.saRestoreBackup(this)" /></div>
        </div></div>`;
    }

    return '';
  };

  function renderCmsSection(mod, cms, biz, esc) {
    const hero = cms.hero || {};
    const story = cms.brandStory || {};
    const about = cms.aboutUs || {};
    const pol = cms.policies || {};
    const seo = cms.seo || {};
    const navItems = cms.navigation || [];
    const faqs = cms.faqs || [];

    return `<div class="sa-page-head"><div><h1>Website CMS</h1><p>Published updates immediately reflect on the customer storefront.</p></div></div>
      <div class="sa-panel"><div class="sa-panel-body"><form style="display:grid;gap:12px;max-width:780px" onsubmit="event.preventDefault(); window.saSaveCmsPanel('${mod}');">
        ${mod === 'cms_home' ? `
          <div class="sa-form-2"><div class="sa-field"><label>Hero Eyebrow</label><input class="sa-input" id="cmEyebrow" value="${esc(hero.eyebrow || '')}" /></div><div class="sa-field"><label>Hero Headline</label><input class="sa-input" id="cmH1" value="${esc(hero.headline || '')}" /></div></div>
          <div class="sa-field"><label>Hero Subheadline</label><textarea class="sa-textarea" id="cmSub">${esc(hero.subheadline || '')}</textarea></div>
          <div class="sa-form-2"><div class="sa-field"><label>Primary CTA</label><input class="sa-input" id="cmCta1" value="${esc(hero.primaryCta || 'Shop the range')}" /></div><div class="sa-field"><label>Hero Image URL</label><input class="sa-input" id="cmHeroImg" value="${esc(hero.heroImage || '/assets/images/hero.webp')}" /></div></div>
        ` : ''}
        ${mod === 'cms_nav' ? `
          <div class="sa-field"><label>Header Navigation Items (JSON array of {label, href, visible})</label><textarea class="sa-textarea" id="cmNav" style="min-height:160px">${esc(JSON.stringify(navItems, null, 2))}</textarea></div>
        ` : ''}
        ${mod === 'cms_footer' ? `
          <div class="sa-field"><label>Top Announcement Bar</label><input class="sa-input" id="cmAnn" value="${esc(cms.announcement || '')}" /></div>
          <div class="sa-field"><label>Invoice / Footer Care Note</label><textarea class="sa-textarea" id="cmFootNote">${esc(biz.invoiceFooterNote || '')}</textarea></div>
        ` : ''}
        ${mod === 'cms_contact' ? `
          <p style="font-size:13px;color:#475569">Contact details are managed centrally in Business Profile so Header, Footer, Contact Us, Checkout, and Invoices stay synchronized.</p>
          <button type="button" class="sa-btn" onclick="window.saSetModule('business_profile')">Open Business Profile Settings</button>
        ` : ''}
        ${mod === 'cms_about' ? `
          <div class="sa-field"><label>Brand Story Heading</label><input class="sa-input" id="cmStH" value="${esc(story.heading || '')}" /></div>
          <div class="sa-field"><label>Brand Story Body</label><textarea class="sa-textarea" id="cmStB">${esc(story.body || '')}</textarea></div>
          <div class="sa-field"><label>About Us Heading</label><input class="sa-input" id="cmAbH" value="${esc(about.heading || '')}" /></div>
          <div class="sa-field"><label>About Us Copy</label><textarea class="sa-textarea" id="cmAbB">${esc(about.body || '')}</textarea></div>
        ` : ''}
        ${mod === 'cms_faqs' ? `
          <div class="sa-field"><label>FAQs (JSON array of {q, a})</label><textarea class="sa-textarea" id="cmFaqs" style="min-height:200px">${esc(JSON.stringify(faqs, null, 2))}</textarea></div>
        ` : ''}
        ${mod === 'cms_policies' ? `
          <div class="sa-field"><label>Shipping Policy</label><textarea class="sa-textarea" id="cmPolShip">${esc(pol.shipping || '')}</textarea></div>
          <div class="sa-field"><label>Return Policy</label><textarea class="sa-textarea" id="cmPolRet">${esc(pol.returns || '')}</textarea></div>
          <div class="sa-field"><label>Cancellation Policy</label><textarea class="sa-textarea" id="cmPolCan">${esc(pol.cancellation || '')}</textarea></div>
          <div class="sa-field"><label>Refund Policy</label><textarea class="sa-textarea" id="cmPolRef">${esc(pol.refund || '')}</textarea></div>
          <div class="sa-field"><label>Privacy Policy</label><textarea class="sa-textarea" id="cmPolPriv">${esc(pol.privacy || '')}</textarea></div>
          <div class="sa-field"><label>Terms &amp; Conditions</label><textarea class="sa-textarea" id="cmPolTerms">${esc(pol.terms || '')}</textarea></div>
        ` : ''}
        ${mod === 'cms_seo' ? `
          <div class="sa-field"><label>Site SEO Title</label><input class="sa-input" id="cmSeoT" value="${esc(seo.siteTitle || '')}" /></div>
          <div class="sa-field"><label>Site Meta Description</label><textarea class="sa-textarea" id="cmSeoD">${esc(seo.siteDescription || '')}</textarea></div>
        ` : ''}
        ${mod !== 'cms_contact' ? `<div><button type="submit" class="sa-btn primary">Publish Changes</button></div>` : ''}
      </form></div></div>`;
  }

  function renderBusinessProfile(biz, esc) {
    return `<div class="sa-page-head"><div><h1>Business Profile &amp; Contact Settings</h1><p>Centralized business identity reflected live across Header, Footer, Contact Us, Checkout, and Invoices.</p></div></div>
      <div class="sa-panel"><div class="sa-panel-body"><form style="display:grid;gap:12px;max-width:820px" onsubmit="event.preventDefault(); window.saSaveBizProfile();">
        <div class="sa-form-2"><div class="sa-field"><label>Business Legal Name</label><input class="sa-input" id="bpLegal" value="${esc(biz.businessName || biz.legalName || '')}" /></div><div class="sa-field"><label>Brand Name</label><input class="sa-input" id="bpBrand" value="${esc(biz.brandName || biz.storeName || 'Amrit')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Tagline</label><input class="sa-input" id="bpTag" value="${esc(biz.tagline || '')}" /></div><div class="sa-field"><label>Operating Hours</label><input class="sa-input" id="bpHours" value="${esc(biz.operatingHours || '')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Company Logo URL (optional)</label><input class="sa-input" id="bpLogo" value="${esc(biz.logoUrl || '')}" /></div><div class="sa-field"><label>Favicon URL (optional)</label><input class="sa-input" id="bpFav" value="${esc(biz.faviconUrl || '')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Customer Support Phone</label><input class="sa-input" id="bpPhone" value="${esc(biz.supportPhone || '')}" /></div><div class="sa-field"><label>WhatsApp Number</label><input class="sa-input" id="bpWa" value="${esc(biz.whatsappNumber || '')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Support Email</label><input class="sa-input" id="bpEmail" value="${esc(biz.supportEmail || '')}" /></div><div class="sa-field"><label>Sales / B2B Email</label><input class="sa-input" id="bpSales" value="${esc(biz.salesEmail || '')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>B2B Enquiry Contact</label><input class="sa-input" id="bpB2b" value="${esc(biz.b2bContact || '')}" /></div><div class="sa-field"><label>Google Maps URL</label><input class="sa-input" id="bpMap" value="${esc(biz.googleMapsUrl || '')}" /></div></div>
        <div class="sa-field"><label>Registered Office Address</label><textarea class="sa-textarea" id="bpReg">${esc(biz.registeredAddress || '')}</textarea></div>
        <div class="sa-form-2"><div class="sa-field"><label>Manufacturing Facility Address</label><textarea class="sa-textarea" id="bpMfg">${esc(biz.manufacturingAddress || '')}</textarea></div><div class="sa-field"><label>Warehouse Address</label><textarea class="sa-textarea" id="bpWh">${esc(biz.warehouseAddress || '')}</textarea></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>GSTIN</label><input class="sa-input" id="bpGst" value="${esc(biz.gstin || '')}" /></div><div class="sa-field"><label>Approved FSSAI Info</label><input class="sa-input" id="bpFssai" value="${esc(biz.fssaiInfo || '')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Instagram URL</label><input class="sa-input" id="bpIg" value="${esc(biz.instagramUrl || '')}" /></div><div class="sa-field"><label>Facebook URL</label><input class="sa-input" id="bpFb" value="${esc(biz.facebookUrl || '')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>YouTube URL</label><input class="sa-input" id="bpYt" value="${esc(biz.youtubeUrl || '')}" /></div><div class="sa-field"><label>LinkedIn URL</label><input class="sa-input" id="bpLi" value="${esc(biz.linkedinUrl || '')}" /></div></div>
        <div class="sa-field"><label>Invoice Footer Note</label><textarea class="sa-textarea" id="bpInv">${esc(biz.invoiceFooterNote || '')}</textarea></div>
        <div><button type="submit" class="sa-btn primary">Save Business Profile</button></div>
      </form></div></div>`;
  }

  // --- ACTION HANDLERS ---
  window.saOpenDeliveryModal = (id = null) => {
    const { S, esc } = shared();
    const m = id ? (S.data?.deliveryMethods || []).find(x => x.id === id) : null;
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal"><div class="sa-modal-head"><h3>${m ? `Edit ${esc(m.name)}` : 'Create Delivery Method'}</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div>
      <form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveDelivery('${m ? esc(m.id) : ''}');">
        <div class="sa-form-2"><div class="sa-field"><label>Method Name *</label><input class="sa-input" id="dmName" required value="${esc(m?.name || '')}" /></div><div class="sa-field"><label>Method Type</label><select class="sa-select" id="dmType">${['local', 'standard', 'express', 'pickup', 'scheduled', 'b2b_freight', 'free', 'shiprocket'].map(t => `<option value="${t}" ${m?.method_type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Serviceable PINs (comma-separated, blank=all)</label><input class="sa-input" id="dmPins" value="${esc(m?.serviceable_pins || '')}" placeholder="e.g. 380015,380054" /></div><div class="sa-field"><label>Regions Label</label><input class="sa-input" id="dmReg" value="${esc(m?.regions || '')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Applicable Categories (comma-separated, blank=all)</label><input class="sa-input" id="dmCats" value="${esc((m?.applicableCategories || []).join(','))}" placeholder="Ghee,Fresh Dairy" /></div><div class="sa-field"><label>Estimated Range</label><input class="sa-input" id="dmEst" value="${esc(m?.estimated_range || 'Next day delivery')}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Flat Delivery Charge (₹)</label><input class="sa-input" id="dmFlat" type="number" min="0" value="${m?.flat_charge ?? 40}" /></div><div class="sa-field"><label>Per-kg Charge (₹)</label><input class="sa-input" id="dmKg" type="number" min="0" value="${m?.per_kg_charge ?? 0}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Minimum Order (₹)</label><input class="sa-input" id="dmMin" type="number" min="0" value="${m?.min_order ?? 0}" /></div><div class="sa-field"><label>Free Shipping Above (₹, 0=none)</label><input class="sa-input" id="dmFree" type="number" min="0" value="${m?.free_threshold ?? 0}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Handling Charge (₹)</label><input class="sa-input" id="dmHand" type="number" min="0" value="${m?.handling_charge ?? 0}" /></div><div class="sa-field"><label>Max Weight (kg, 0=no limit)</label><input class="sa-input" id="dmMaxW" type="number" min="0" value="${m?.max_weight_kg ?? 0}" /></div></div>
        <div class="sa-form-2"><div class="sa-field"><label>Cut-off Time (HH:MM)</label><input class="sa-input" id="dmCut" value="${esc(m?.cutoff_time || '20:00')}" /></div><div class="sa-field"><label>Daily Capacity (0=unlimited)</label><input class="sa-input" id="dmCap" type="number" min="0" value="${m?.daily_capacity ?? 0}" /></div></div>
        <div style="display:flex;gap:14px;flex-wrap:wrap">
          <label><input type="checkbox" id="dmAct" ${m?.active !== 0 ? 'checked' : ''} /> Active</label>
          <label><input type="checkbox" id="dmCold" ${m?.cold_chain_supported ? 'checked' : ''} /> Cold-chain supported (Fresh Dairy)</label>
          <label><input type="checkbox" id="dmCod" ${m?.cod_eligible !== 0 ? 'checked' : ''} /> COD Eligible</label>
        </div>
        <button type="submit" class="sa-btn primary">Save Delivery Method</button>
      </form></div>`;
  };

  window.saSaveDelivery = async id => {
    const { app, syncAndRender, closeSaModal } = shared();
    const cats = document.querySelector('#dmCats').value.split(',').map(s => s.trim()).filter(Boolean);
    const body = {
      name: document.querySelector('#dmName').value.trim(),
      methodType: document.querySelector('#dmType').value,
      serviceablePins: document.querySelector('#dmPins').value.trim(),
      regions: document.querySelector('#dmReg').value.trim(),
      applicableCategories: cats,
      estimatedRange: document.querySelector('#dmEst').value.trim(),
      flatCharge: Number(document.querySelector('#dmFlat').value),
      perKgCharge: Number(document.querySelector('#dmKg').value),
      minOrder: Number(document.querySelector('#dmMin').value),
      freeThreshold: Number(document.querySelector('#dmFree').value),
      handlingCharge: Number(document.querySelector('#dmHand').value),
      maxWeightKg: Number(document.querySelector('#dmMaxW').value),
      cutoffTime: document.querySelector('#dmCut').value.trim(),
      dailyCapacity: Number(document.querySelector('#dmCap').value),
      active: document.querySelector('#dmAct').checked,
      coldChainSupported: document.querySelector('#dmCold').checked,
      codEligible: document.querySelector('#dmCod').checked
    };
    try {
      if (id) await app().api(`/api/admin/delivery-methods/${id}`, { method: 'PUT', body });
      else await app().api('/api/admin/delivery-methods', { method: 'POST', body });
      closeSaModal(); await syncAndRender(); app().toast('Delivery method saved');
    } catch (err) { app().toast(err.message, true); }
  };

  window.saDeleteDelivery = async id => {
    if (!confirm('Delete this delivery method?')) return;
    await shared().app().api(`/api/admin/delivery-methods/${id}`, { method: 'DELETE' });
    await shared().syncAndRender();
  };

  window.saSaveBizProfile = async () => {
    const { app, syncAndRender } = shared();
    try {
      await app().api('/api/admin/settings', {
        method: 'PUT',
        body: {
          business: {
            businessName: document.querySelector('#bpLegal').value.trim(),
            legalName: document.querySelector('#bpLegal').value.trim(),
            brandName: document.querySelector('#bpBrand').value.trim(),
            storeName: document.querySelector('#bpBrand').value.trim(),
            tagline: document.querySelector('#bpTag').value.trim(),
            operatingHours: document.querySelector('#bpHours').value.trim(),
            logoUrl: document.querySelector('#bpLogo').value.trim(),
            faviconUrl: document.querySelector('#bpFav').value.trim(),
            supportPhone: document.querySelector('#bpPhone').value.trim(),
            whatsappNumber: document.querySelector('#bpWa').value.trim(),
            supportEmail: document.querySelector('#bpEmail').value.trim(),
            salesEmail: document.querySelector('#bpSales').value.trim(),
            b2bContact: document.querySelector('#bpB2b').value.trim(),
            googleMapsUrl: document.querySelector('#bpMap').value.trim(),
            registeredAddress: document.querySelector('#bpReg').value.trim(),
            manufacturingAddress: document.querySelector('#bpMfg').value.trim(),
            warehouseAddress: document.querySelector('#bpWh').value.trim(),
            gstin: document.querySelector('#bpGst').value.trim(),
            fssaiInfo: document.querySelector('#bpFssai').value.trim(),
            instagramUrl: document.querySelector('#bpIg').value.trim(),
            facebookUrl: document.querySelector('#bpFb').value.trim(),
            youtubeUrl: document.querySelector('#bpYt').value.trim(),
            linkedinUrl: document.querySelector('#bpLi').value.trim(),
            invoiceFooterNote: document.querySelector('#bpInv').value.trim()
          }
        }
      });
      await syncAndRender(); app().toast('Business profile saved');
    } catch (err) { app().toast(err.message, true); }
  };

  window.saSaveZones = async () => {
    const { app, syncAndRender } = shared();
    try {
      await app().api('/api/admin/settings', {
        method: 'PUT',
        body: {
          business: {
            localDeliveryZones: document.querySelector('#dzPins').value.trim(),
            coldChainRadiusKm: Number(document.querySelector('#dzRad').value),
            coldChainCutOff: document.querySelector('#dzCut').value.trim(),
            coldChainMaxHours: Number(document.querySelector('#dzHrs').value),
            mixedCartStrategy: document.querySelector('#dzMix').value,
            coldChainNote: document.querySelector('#dzNote').value.trim()
          }
        }
      });
      await syncAndRender(); app().toast('Cold-chain zones saved');
    } catch (err) { app().toast(err.message, true); }
  };

  window.saSavePayments = async () => {
    const { app, syncAndRender } = shared();
    try {
      await app().api('/api/admin/settings', {
        method: 'PUT',
        body: { business: { prepaidDiscountPct: Number(document.querySelector('#pmPre').value), codMaxOrder: Number(document.querySelector('#pmCodMax').value), codEnabled: document.querySelector('#pmCod').checked } }
      });
      await syncAndRender(); app().toast('Payment rules saved');
    } catch (err) { app().toast(err.message, true); }
  };

  window.saSavePrepaidPct = async () => {
    const { app, syncAndRender } = shared();
    try { await app().api('/api/admin/settings', { method: 'PUT', body: { business: { prepaidDiscountPct: Number(document.querySelector('#mkPrepaid').value) } } }); await syncAndRender(); app().toast('Prepaid discount updated'); }
    catch (err) { app().toast(err.message, true); }
  };

  window.saSaveTaxes = async () => {
    const { app, syncAndRender } = shared();
    try { await app().api('/api/admin/settings', { method: 'PUT', body: { business: { taxRatePct: Number(document.querySelector('#txRate').value), gstin: document.querySelector('#txGst').value.trim() } } }); await syncAndRender(); app().toast('Tax settings saved'); }
    catch (err) { app().toast(err.message, true); }
  };

  window.saSaveBanners = async () => {
    const { S, app, syncAndRender } = shared();
    const p = S.data?.cms?.promoBanner || {};
    try { await app().api('/api/admin/cms', { method: 'PUT', body: { announcement: document.querySelector('#bnAnn').value.trim(), promoBanner: { ...p, title: document.querySelector('#bnTitle').value.trim(), subtitle: document.querySelector('#bnSub').value.trim(), ctaHref: document.querySelector('#bnHref').value.trim() } } }); await syncAndRender(); app().toast('Banners published'); }
    catch (err) { app().toast(err.message, true); }
  };

  window.saSaveCmsPanel = async mod => {
    const { S, app, syncAndRender } = shared();
    const cur = S.data?.cms || {};
    const body = {};
    try {
      if (mod === 'cms_home') body.hero = { ...(cur.hero || {}), eyebrow: document.querySelector('#cmEyebrow').value.trim(), headline: document.querySelector('#cmH1').value.trim(), subheadline: document.querySelector('#cmSub').value.trim(), primaryCta: document.querySelector('#cmCta1').value.trim(), heroImage: document.querySelector('#cmHeroImg').value.trim() };
      if (mod === 'cms_nav') body.navigation = JSON.parse(document.querySelector('#cmNav').value);
      if (mod === 'cms_footer') { body.announcement = document.querySelector('#cmAnn').value.trim(); await app().api('/api/admin/settings', { method: 'PUT', body: { business: { invoiceFooterNote: document.querySelector('#cmFootNote').value.trim() } } }); }
      if (mod === 'cms_about') { body.brandStory = { heading: document.querySelector('#cmStH').value.trim(), body: document.querySelector('#cmStB').value.trim() }; body.aboutUs = { heading: document.querySelector('#cmAbH').value.trim(), body: document.querySelector('#cmAbB').value.trim() }; }
      if (mod === 'cms_faqs') body.faqs = JSON.parse(document.querySelector('#cmFaqs').value);
      if (mod === 'cms_policies') body.policies = { shipping: document.querySelector('#cmPolShip').value.trim(), returns: document.querySelector('#cmPolRet').value.trim(), cancellation: document.querySelector('#cmPolCan').value.trim(), refund: document.querySelector('#cmPolRef').value.trim(), privacy: document.querySelector('#cmPolPriv').value.trim(), terms: document.querySelector('#cmPolTerms').value.trim() };
      if (mod === 'cms_seo') body.seo = { siteTitle: document.querySelector('#cmSeoT').value.trim(), siteDescription: document.querySelector('#cmSeoD').value.trim() };
      if (Object.keys(body).length) await app().api('/api/admin/cms', { method: 'PUT', body });
      await syncAndRender(); app().toast('CMS published');
    } catch (err) { app().toast(err.message, true); }
  };

  window.saToggleFeatured = async (id, featured) => { try { await shared().app().api(`/api/admin/products/${id}`, { method: 'PUT', body: { featured } }); await shared().syncAndRender(); } catch (err) { shared().app().toast(err.message, true); } };
  window.saOpenCouponModal = () => {
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal" style="width:min(500px,calc(100vw - 24px))"><div class="sa-modal-head"><h3>Create Coupon</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div><form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveCoupon();"><div class="sa-form-2"><div class="sa-field"><label>Code *</label><input class="sa-input" id="scCode" required style="text-transform:uppercase" /></div><div class="sa-field"><label>Label</label><input class="sa-input" id="scLabel" /></div></div><div class="sa-form-2"><div class="sa-field"><label>Type</label><select class="sa-select" id="scType"><option value="percent">Percent (%)</option><option value="flat">Flat (₹)</option></select></div><div class="sa-field"><label>Value *</label><input class="sa-input" id="scVal" type="number" min="1" required value="10" /></div></div><div class="sa-form-2"><div class="sa-field"><label>Scope</label><select class="sa-select" id="scScope"><option value="all">All Store</option><option value="first_order">First Order</option><option value="category">Category</option><option value="product">Product ID</option></select></div><div class="sa-field"><label>Scope Value</label><input class="sa-input" id="scScopeVal" /></div></div><div class="sa-form-2"><div class="sa-field"><label>Min Order (₹)</label><input class="sa-input" id="scMin" type="number" min="0" value="0" /></div><div class="sa-field"><label>Usage Limit</label><input class="sa-input" id="scLim" type="number" min="0" value="0" /></div></div><button type="submit" class="sa-btn primary">Create</button></form></div>`;
  };
  window.saSaveCoupon = async () => { try { await shared().app().api('/api/admin/coupons', { method: 'POST', body: { code: document.querySelector('#scCode').value.trim().toUpperCase(), label: document.querySelector('#scLabel').value.trim(), type: document.querySelector('#scType').value, value: Number(document.querySelector('#scVal').value), scope: document.querySelector('#scScope').value, scopeValue: document.querySelector('#scScopeVal').value.trim(), minOrder: Number(document.querySelector('#scMin').value), usageLimit: Number(document.querySelector('#scLim').value) } }); shared().closeSaModal(); await shared().syncAndRender(); } catch (err) { shared().app().toast(err.message, true); } };
  window.saToggleCoupon = async (c, active) => { await shared().app().api(`/api/admin/coupons/${c}`, { method: 'PUT', body: { active } }); await shared().syncAndRender(); };
  window.saDelCoupon = async c => { if (!confirm(`Delete ${c}?`)) return; await shared().app().api(`/api/admin/coupons/${c}`, { method: 'DELETE' }); await shared().syncAndRender(); };

  window.saOpenWhModal = () => {
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal" style="width:min(460px,calc(100vw - 24px))"><div class="sa-modal-head"><h3>Add Warehouse</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div><form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveWh();"><div class="sa-field"><label>Name *</label><input class="sa-input" id="whN" required /></div><div class="sa-form-2"><div class="sa-field"><label>Code *</label><input class="sa-input" id="whC" required /></div><div class="sa-field"><label>PIN *</label><input class="sa-input" id="whP" required /></div></div><div class="sa-field"><label>Address</label><input class="sa-input" id="whA" /></div><label><input type="checkbox" id="whCold" /> Cold Storage Facility</label><button type="submit" class="sa-btn primary">Save</button></form></div>`;
  };
  window.saSaveWh = async () => { try { await shared().app().api('/api/admin/warehouses', { method: 'POST', body: { name: document.querySelector('#whN').value.trim(), code: document.querySelector('#whC').value.trim(), pin: document.querySelector('#whP').value.trim(), address: document.querySelector('#whA').value.trim(), coldStorage: document.querySelector('#whCold').checked } }); shared().closeSaModal(); await shared().syncAndRender(); } catch (err) { shared().app().toast(err.message, true); } };

  window.saSaveNotifProviders = async () => { try { await shared().app().api('/api/admin/settings', { method: 'PUT', body: { notifications: { emailProvider: document.querySelector('#npEm').value, smtpHost: document.querySelector('#npHost').value.trim(), smsProvider: document.querySelector('#npSms').value, whatsappProvider: document.querySelector('#npWa').value } } }); await shared().syncAndRender(); shared().app().toast('Notification providers saved'); } catch (err) { shared().app().toast(err.message, true); } };
  window.saEditTemplate = id => {
    const t = (shared().S.data?.notificationTemplates || []).find(x => x.id === id);
    if (!t) return;
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal" style="width:min(500px,calc(100vw - 24px))"><div class="sa-modal-head"><h3>Edit ${shared().esc(t.title)}</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div><form class="sa-modal-body" onsubmit="event.preventDefault(); window.saSaveTpl('${t.id}');"><div class="sa-field"><label>Subject</label><input class="sa-input" id="tpSub" value="${shared().esc(t.subject || '')}" /></div><div class="sa-field"><label>Body Template</label><textarea class="sa-textarea" id="tpBody">${shared().esc(t.body_template)}</textarea></div><button type="submit" class="sa-btn primary">Save Template</button></form></div>`;
  };
  window.saSaveTpl = async id => { try { await shared().app().api(`/api/admin/notifications/templates/${id}`, { method: 'PUT', body: { subject: document.querySelector('#tpSub').value.trim(), bodyTemplate: document.querySelector('#tpBody').value.trim() } }); shared().closeSaModal(); await shared().syncAndRender(); } catch (err) { shared().app().toast(err.message, true); } };

  window.saOpenStaffModal = () => {
    document.querySelector('#overlay').innerHTML = `<div class="sa-modal-backdrop" onclick="window.saCloseModal()"></div><div class="sa-modal" style="width:min(440px,calc(100vw - 24px))"><div class="sa-modal-head"><h3>Add Staff</h3><button type="button" class="sa-btn sm" onclick="window.saCloseModal()">Close</button></div><form class="sa-modal-body" onsubmit="event.preventDefault(); window.saCreateStaff();"><div class="sa-field"><label>Name</label><input class="sa-input" id="stfName" required /></div><div class="sa-field"><label>Username</label><input class="sa-input" id="stfUser" required /></div><div class="sa-field"><label>Email</label><input class="sa-input" id="stfEmail" type="email" required /></div><div class="sa-field"><label>Role</label><select class="sa-select" id="stfRole"><option value="manager">manager</option><option value="support">support</option><option value="warehouse">warehouse</option><option value="super_admin">super_admin</option></select></div><div class="sa-field"><label>Password (8+ chars)</label><input class="sa-input" id="stfPass" type="password" minlength="8" required /></div><button type="submit" class="sa-btn primary">Create Staff</button></form></div>`;
  };
  window.saCreateStaff = async () => { try { await shared().app().api('/api/admin/staff', { method: 'POST', body: { name: document.querySelector('#stfName').value.trim(), username: document.querySelector('#stfUser').value.trim(), email: document.querySelector('#stfEmail').value.trim(), role: document.querySelector('#stfRole').value, password: document.querySelector('#stfPass').value } }); shared().closeSaModal(); await shared().syncAndRender(); } catch (err) { shared().app().toast(err.message, true); } };
  window.saSaveIntegrations = async () => { try { await shared().app().api('/api/admin/settings', { method: 'PUT', body: { integrations: { cashfreeEnv: document.querySelector('#intCfEnv').value, cashfreeAppId: document.querySelector('#intCfId').value.trim(), cashfreeSecretKey: document.querySelector('#intCfSec').value, cashfreeWebhookSecret: document.querySelector('#intCfWh').value, shiprocketEmail: document.querySelector('#intSrEm').value.trim(), shiprocketPassword: document.querySelector('#intSrPw').value, shiprocketPickupPin: document.querySelector('#intSrPin').value.trim(), metaPixelId: document.querySelector('#intMetaId').value.trim(), metaCapiToken: document.querySelector('#intMetaTok').value, ga4MeasurementId: document.querySelector('#intGa4').value.trim(), googleAdsId: document.querySelector('#intGads').value.trim() } } }); await shared().syncAndRender(); shared().app().toast('Integrations saved'); } catch (err) { shared().app().toast(err.message, true); } };
  window.saRestoreBackup = async input => { const f = input.files?.[0]; if (!f) return; try { await shared().app().api('/api/admin/restore', { method: 'POST', body: JSON.parse(await f.text()) }); await shared().syncAndRender(); shared().app().toast('Backup restored'); } catch (err) { shared().app().toast(err.message, true); } };
})();
