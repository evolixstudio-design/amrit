const { getSetting } = require('./db');

function escapeXml(str) {
  return String(str ?? '').replace(/[<>&'"]/g, c => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
  }[c]));
}

function buildRobotsTxt(baseUrl) {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /uploads/*.tmp',
    'Disallow: /#admin',
    'Disallow: /#checkout',
    'Disallow: /#orders',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`
  ].join('\n');
}

function buildSitemapXml(db, baseUrl) {
  const prods = db.prepare("SELECT id, slug, updated_at FROM products WHERE status = 'published'").all();
  const b2bs = db.prepare("SELECT id, slug, updated_at FROM b2b_products WHERE status = 'published'").all();
  const urls = [
    { loc: `${baseUrl}/`, priority: '1.0' },
    { loc: `${baseUrl}/#shop`, priority: '0.9' },
    { loc: `${baseUrl}/#story`, priority: '0.7' },
    { loc: `${baseUrl}/#b2b`, priority: '0.8' },
    ...prods.map(p => ({ loc: `${baseUrl}/#product/${p.slug || p.id}`, lastmod: (p.updated_at || '').slice(0, 10), priority: '0.8' })),
    ...b2bs.map(b => ({ loc: `${baseUrl}/#b2b/${b.slug || b.id}`, lastmod: (b.updated_at || '').slice(0, 10), priority: '0.7' }))
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ''}
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>`;
}

function buildGoogleMerchantFeed(db, baseUrl) {
  const rows = db.prepare(`
    SELECT p.*, COALESCE((SELECT SUM(MAX(0, qty - reserved_qty)) FROM inventory_batches b WHERE b.product_id = p.id), 0) AS avail
    FROM products p
    WHERE p.status = 'published'
  `).all();

  const itemsXml = rows.map(p => {
    const link = `${baseUrl}/#product/${p.slug || p.id}`;
    const img = p.img.startsWith('http') ? p.img : `${baseUrl}${p.img}`;
    const avail = p.avail > 0 ? 'in_stock' : 'out_of_stock';
    return `    <item>
      <g:id>${escapeXml(p.sku)}</g:id>
      <g:title>${escapeXml(`Amrit ${p.name} - ${p.size}`)}</g:title>
      <g:description>${escapeXml(p.description || p.subtitle)}</g:description>
      <g:link>${escapeXml(link)}</g:link>
      <g:image_link>${escapeXml(img)}</g:image_link>
      <g:condition>new</g:condition>
      <g:availability>${avail}</g:availability>
      <g:price>${p.price}.00 INR</g:price>
      <g:brand>Amrit</g:brand>
      <g:google_product_category>Food, Beverages &amp; Tobacco &gt; Food Items &gt; Dairy Products</g:google_product_category>
    </item>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>Amrit Farm-Fresh Dairy Catalog</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>Retail dairy feed for Google Merchant Center</description>
${itemsXml}
  </channel>
</rss>`;
}

async function sendMetaCapiEvent(db, eventName, eventId, customData = {}, userData = {}) {
  const integ = getSetting(db, 'integrations', {});
  const pixelId = process.env.META_PIXEL_ID || integ.metaPixelId;
  const token = process.env.META_CAPI_TOKEN || integ.metaCapiToken;
  if (!pixelId || !token) return { sent: false, reason: 'not_configured' };

  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [{
          event_name: eventName,
          event_time: Math.floor(Date.now() / 1000),
          event_id: eventId,
          action_source: 'website',
          user_data: userData,
          custom_data: customData
        }]
      })
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    return { sent: false, error: err.message };
  }
}

module.exports = {
  buildRobotsTxt,
  buildSitemapXml,
  buildGoogleMerchantFeed,
  sendMetaCapiEvent
};
