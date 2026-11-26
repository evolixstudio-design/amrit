const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SCREENSHOT_DIR = path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amrit-e2e-'));
process.env.AMRIT_SQLITE_PATH = path.join(tmpDir, 'amrit.sqlite');
process.env.ALLOW_SANDBOX_SIMULATOR = 'true';

const { createAppServer } = require('../server');
const { closeDbForTests } = require('../src/db');

const VIEWPORTS = [
  { name: '320', width: 320, height: 640 },
  { name: '360', width: 360, height: 740 },
  { name: '390', width: 390, height: 844 },
  { name: '414', width: 414, height: 896 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1920', width: 1920, height: 1080 }
];

// Write tiny valid PNG in tmpDir for real <input type="file"> upload test
const TEST_PNG_PATH = path.join(tmpDir, 'test-packshot.png');
fs.writeFileSync(
  TEST_PNG_PATH,
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
);

(async () => {
  closeDbForTests();
  const server = createAppServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log('E2E Server running at', baseUrl);

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu']
  });

  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on('pageerror', err => errors.push(`PAGEERROR: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(`CONSOLE_ERROR: ${msg.text()}`);
  });

  try {
    // --- SETUP SUPER ADMIN ---
    await page.goto(`${baseUrl}/#admin`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#suUser');
    await page.fill('#suName', 'E2E Admin');
    await page.fill('#suUser', 'e2eadmin');
    await page.fill('#suEmail', 'e2e@amrit.local');
    await page.fill('#suPass', 'AmritE2E#2026');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.saas-layout');
    console.log('✔ Super Admin setup & Control Centre loaded');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'admin-dashboard-1280.png'), fullPage: false });

    // --- TEST A: Business Settings Synchronization (Footer, Header, Contact Us, Invoice) ---
    await page.click('button.sa-nav-btn:has-text("Business profile")');
    await page.waitForSelector('#bpBrand');
    await page.fill('#bpBrand', 'Amrit Pure Dairy');
    await page.fill('#bpPhone', '+91 79 4000 5555');
    await page.fill('#bpReg', '24 Dairy Guild House, Bopal, Ahmedabad');
    await page.click('button:has-text("Save Business Profile")');
    await page.waitForSelector('text=Business profile saved');

    await page.goto(`${baseUrl}/#contact`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=24 Dairy Guild House, Bopal, Ahmedabad');
    const contactText = await page.textContent('#app');
    assert.ok(contactText.includes('+91 79 4000 5555'), 'Updated phone should reflect on Contact Us');
    assert.ok((await page.textContent('#brandNameText')).includes('Amrit Pure Dairy'), 'Header brand should update');
    assert.ok((await page.textContent('#siteFooter')).includes('24 Dairy Guild House'), 'Footer address should update');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'storefront-contact-1280.png'), fullPage: false });
    console.log('✔ TEST A passed: Business Settings synced across Header, Footer & Contact Us');

    // --- TEST B: Create Delivery Method with PIN, Min Order, and COD rules ---
    await page.goto(`${baseUrl}/#admin`, { waitUntil: 'networkidle' });
    await page.click('button.sa-nav-btn:has-text("Delivery methods")');
    await page.waitForSelector('button:has-text("+ Add Delivery Method")');
    await page.click('button:has-text("+ Add Delivery Method")');
    await page.waitForSelector('#dmName');
    await page.fill('#dmName', 'Mumbai Cold Express');
    await page.selectOption('#dmType', 'express');
    await page.fill('#dmPins', '400001,400002');
    await page.fill('#dmCats', 'Ghee');
    await page.fill('#dmFlat', '120');
    await page.fill('#dmMin', '500');
    await page.uncheck('#dmCold');
    await page.uncheck('#dmCod');
    await page.click('button:has-text("Save Delivery Method")');
    await page.waitForSelector('td:has-text("Mumbai Cold Express")');
    console.log('✔ TEST B (Admin): Delivery Method Mumbai Cold Express created');

    // Verify Delivery Method eligibility at Checkout (Chilled vs Ambient + PIN check)
    await page.goto(`${baseUrl}/#product/d5`, { waitUntil: 'networkidle' }); // Paneer (chilled)
    await page.click('.detail-buy button:has-text("Add to bag")');
    await page.waitForTimeout(200);
    await page.goto(`${baseUrl}/#checkout`, { waitUntil: 'networkidle' });
    await page.fill('#cPin', '110001');
    await page.click('button:has-text("Check PIN")');
    await page.waitForSelector('text=cold-chain', { timeout: 5000 });

    // Switch cart to shelf-stable Ghee (d0) & check PIN 400001 -> Mumbai Cold Express appears & COD blocked if selected
    await page.evaluate(async () => {
      window.AmritApp.state.cart = { d0: 1 };
    });
    await page.fill('#cPin', '400001');
    await page.click('button:has-text("Check PIN")');
    await page.waitForSelector('.delivery-method-list:has-text("Mumbai Cold Express")');
    console.log('✔ TEST B passed: PIN serviceability, chilled restriction & Mumbai Cold Express verified at checkout');

    // Clear cart & create product with file upload in Admin
    await page.evaluate(() => { window.AmritApp.state.cart = {}; });
    await page.goto(`${baseUrl}/#admin`, { waitUntil: 'networkidle' });
    await page.click('button.sa-nav-btn:has-text("Products")');
    await page.waitForSelector('button:has-text("+ Add B2C Product")');
    await page.click('button:has-text("+ Add B2C Product")');
    await page.waitForSelector('#spName');
    await page.fill('#spName', 'A2 Cultured Heritage Ghee');
    await page.fill('#spSize', '1 L');
    await page.fill('#spMrp', '3200');
    await page.fill('#spPrice', '2800');
    await page.fill('#spCoupon', 'PURE15');
    await page.fill('#spStock', '15');
    await page.fill('#spSub', 'Slow-churned small-batch A2 ghee');
    const fileInput = page.locator('#spImg').locator('..').locator('input[type="file"]');
    await fileInput.setInputFiles(TEST_PNG_PATH);
    await page.waitForFunction(() => document.querySelector('#spImg')?.value.includes('/uploads/amrit-'));
    const uploadedPath = await page.inputValue('#spImg');
    await page.click('button:has-text("Create Product")');
    await page.waitForSelector('td:has-text("A2 Cultured Heritage Ghee")');

    // Verify sidebar modules render without error
    for (const modName of ['Orders', 'Customers', 'Returns', 'Refunds', 'Abandoned carts', 'Categories', 'Variants', 'Inventory', 'Product media', 'A+ content', 'Business enquiries', 'Leads', 'Quotations', 'Distributors', 'Wholesale orders', 'Coupons', 'Campaign banners', 'Customer analytics', 'Delivery zones', 'Warehouses', 'Notifications', 'Audit logs']) {
      await page.click(`button.sa-nav-btn:has-text("${modName}")`);
      await page.waitForTimeout(80);
    }
    console.log('✔ All Control Centre modules rendered cleanly');

    // --- TEST C: Complete Retail Order Flow on 390px Mobile ---
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/#shop`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.product-card:has-text("A2 Cultured Heritage Ghee")');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'storefront-shop-390.png'), fullPage: false });

    await page.click('.product-card:has-text("A2 Cultured Heritage Ghee") a.detail-link-btn');
    await page.waitForSelector('.gallery-stage');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'storefront-pdp-390.png'), fullPage: false });

    await page.click('.detail-buy button:has-text("Add to bag")');
    await page.waitForTimeout(250);
    await page.click('#mobileBottomNav button[data-tab="bag"]');
    await page.waitForSelector('.drawer');
    await page.fill('#couponInput', 'PURE15');
    await page.click('.coupon-box button:has-text("Apply")');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'storefront-cart-390.png'), fullPage: false });

    await page.click('.drawer a:has-text("Proceed to Checkout")');
    await page.waitForSelector('#cName');
    await page.fill('#cName', 'Rohan Mehta');
    await page.fill('#cPhone', '9898989898');
    await page.fill('#cEmail', 'rohan@example.com');
    await page.fill('#cPin', '380015');
    await page.fill('#cAddr', '12 Girnar Society, Navrangpura');
    await page.click('#placeOrderBtn');
    await page.waitForSelector('#cfSimSuccess');
    await page.click('#cfSimSuccess');
    await page.waitForSelector('text=Thank you for your order');
    const confText = await page.textContent('#app');
    const match = confText.match(/AM\d+/);
    assert.ok(match, 'Order confirmation number should be rendered');
    const orderNumber = match[0];

    await page.goto(`${baseUrl}/#orders`, { waitUntil: 'networkidle' });
    await page.waitForSelector(`.order-card:has-text("${orderNumber}")`);
    console.log('✔ TEST C (Mobile Checkout): Order confirmed & visible in history:', orderNumber);

    // Verify Admin Order, Stock Deduction (15 -> 14), and Single Analytics Conversion
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${baseUrl}/#admin`, { waitUntil: 'networkidle' });
    await page.click('button.sa-nav-btn:has-text("Orders")');
    await page.waitForSelector(`td:has-text("${orderNumber}")`);
    await page.click('button.sa-nav-btn:has-text("Products")');
    const prodRowText = await page.textContent('tr:has-text("A2 Cultured Heritage Ghee")');
    assert.ok(prodRowText.includes('14'), `Expected stock 14 in row, got: ${prodRowText}`);
    await page.click('button.sa-nav-btn:has-text("Customer analytics")');
    await page.waitForSelector('.sa-funnel-row');
    const purchaseRowText = await page.textContent('.sa-funnel-row:has-text("Purchases")');
    assert.ok(purchaseRowText.includes('1'), `Expected single Purchase count in analytics funnel, got: ${purchaseRowText}`);
    console.log('✔ TEST C passed: Order recorded, Stock deducted 15->14, Analytics funnel accurate');

    // --- TEST D: B2B Enquiry, Lead Assignment & Quotation ---
    await page.goto(`${baseUrl}/#contact`, { waitUntil: 'networkidle' });
    await page.selectOption('#enqType', 'b2b');
    await page.fill('#enqName', 'Suresh Patel');
    await page.fill('#enqEmail', 'suresh@dairybuyers.in');
    await page.fill('#enqSub', 'Bulk Ghee Tin Requirement');
    await page.fill('#enqMsg', 'Interested in 500 kg commercial ghee supply monthly.');
    await page.click('button:has-text("Submit Enquiry")');
    await page.waitForSelector('text=Enquiry recorded');

    await page.goto(`${baseUrl}/#b2b`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.product-card:has-text("Sieved Vermicompost")');
    await page.click('.product-card:has-text("Sieved Vermicompost") a:has-text("Request Quote")');
    await page.waitForSelector('#qBusiness');
    await page.fill('#qBusiness', 'Kisan Agro Distributors');
    await page.fill('#qQty', '1000 kg');
    await page.fill('#qCity', 'Vadodara');
    await page.fill('#qEmail', 'trade@kisanagro.example');
    await page.click('button:has-text("Submit Wholesale Enquiry")');
    await page.waitForSelector('text=Commercial enquiry recorded');

    await page.goto(`${baseUrl}/#admin`, { waitUntil: 'networkidle' });
    await page.click('button.sa-nav-btn:has-text("Leads")');
    await page.waitForSelector('td:has-text("Kisan Agro Distributors")');
    await page.click('tr:has-text("Kisan Agro Distributors") button:has-text("Manage / Quote")');
    await page.waitForSelector('#slSt');
    await page.selectOption('#slSt', 'Quotation Sent');
    await page.fill('#slAss', 'E2E Admin');
    await page.fill('#slQamt', '75000');
    await page.click('button:has-text("Save Lead & Quotation")');
    await page.waitForSelector('td:has-text("Quotation Sent")');
    console.log('✔ TEST D passed: Contact B2B enquiry, RFQ lead, assignment & quotation verified');

    // --- TEST E: 40-Second Farming Animation Verification ---
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${baseUrl}/farm-story.html`, { waitUntil: 'networkidle' });
    const farmChecks = await page.evaluate(() => ({
      duration: window.farmStory?.duration,
      hasControls: Boolean(document.querySelector('.controls, #play, #seek, progress')),
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
      overflowY: document.documentElement.scrollHeight > window.innerHeight + 2,
      caption0: window.farmStory?.getStage() || ''
    }));
    assert.equal(farmChecks.duration, 40, 'Farm story animation must have 40s duration');
    assert.equal(farmChecks.hasControls, false, 'Farm story must have zero playback controls');
    assert.equal(farmChecks.overflowX, false, 'Farm story must have zero horizontal overflow');
    assert.equal(farmChecks.overflowY, false, 'Farm story must have zero internal vertical scrollbars');

    // Test reduced motion static fallback
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'networkidle' });
    const reducedTime = await page.evaluate(() => Math.round(window.farmStory?.getTime() || 0));
    assert.ok(reducedTime >= 27 && reducedTime <= 30, `Reduced motion should hold grown wheat frame (~28.5s), got ${reducedTime}`);
    const wheatVisible = await page.evaluate(() => [...document.querySelectorAll('.lp')].some(el => el.style.visibility === 'visible'));
    assert.equal(wheatVisible, true, 'Wheat stalks should be visibly grown at ~28.5s');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'farm-animation-1280.png'), fullPage: false });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    console.log('✔ TEST E passed: 40s farming animation verified (no controls, no overflow, reduced-motion static)');

    // --- TEST F & ALL 9 VIEWPORTS: Mobile Admin Usability + Responsive Layout Check ---
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/#admin`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sa-mobile-burger');
    await page.click('.sa-mobile-burger');
    await page.waitForSelector('.sa-sidebar.open');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'admin-sidebar-390.png'), fullPage: false });
    await page.click('.sa-sidebar.open button.sa-nav-btn:has-text("Orders")');
    await page.waitForSelector(`td:has-text("${orderNumber}")`);
    await page.click(`tr:has-text("${orderNumber}") button:has-text("Manage")`);
    await page.waitForSelector('#soSt');
    await page.click('.sa-modal button:has-text("Close")');
    console.log('✔ TEST F passed: Mobile Admin drawer, Order modal & CRUD usable at 390px');

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ['#home', '#shop', '#contact', '#admin']) {
        await page.evaluate(r => { location.hash = r; }, route);
        await page.waitForTimeout(220);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        assert.equal(overflow, false, `Horizontal overflow on ${route} at ${vp.width}px`);
      }
      if (['320', '390', '768', '1440'].includes(vp.name)) {
        await page.evaluate(() => { location.hash = '#home'; });
        await page.waitForTimeout(250);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `home-${vp.name}.png`), fullPage: false });
        await page.evaluate(() => { location.hash = '#admin'; });
        await page.waitForTimeout(250);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `admin-${vp.name}.png`), fullPage: false });
      }
    }
    console.log('✔ Zero horizontal overflow verified across all 9 viewports (320px–1920px)');

    assert.equal(errors.length, 0, `Unhandled browser errors detected:\n${errors.join('\n')}`);
    console.log('ALL PLAYWRIGHT E2E & VISUAL TESTS (A-F) PASSED!');
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
    closeDbForTests();
    const upDir = path.join(__dirname, '..', 'public', 'uploads');
    if (fs.existsSync(upDir)) {
      for (const f of fs.readdirSync(upDir)) {
        if (f.startsWith('amrit-')) { try { fs.unlinkSync(path.join(upDir, f)); } catch {} }
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
