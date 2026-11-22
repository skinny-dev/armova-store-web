// Public shop API: customer OTP login, account, quote, orders, stock watch.
const express = require('express');
const db = require('../lib/db');
const A = require('../lib/auth');
const sms = require('../lib/sms');
const pricing = require('../lib/pricing');
const orders = require('../lib/orders');
const zibal = require('../lib/zibal');
const digipay = require('../lib/digipay');
const push = require('../lib/push');

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const CUST_MS = 30 * 864e5;
const pubCustomer = (c) => c && ({ id: c.id, phone: c.phone, name: c.name || '', address: c.address || '', marketingOptIn: !!c.marketingOptIn });
const checkout = () => ({ requireLogin: false, ...((db.get().settings || {}).checkout || {}), online: zibal.enabled(), sandbox: zibal.cfg().sandbox, installment: digipay.enabled(), promo: digipay.promo(), installmentMin: digipay.cfg().minTotal, installmentSandbox: digipay.cfg().sandbox });
// Payment return URL base = the address the customer is actually on (Zibal only accepts the domain registered for the merchant, so a
// wrong "public address" setting must not be used here). https behind a TLS proxy such as Runflare; the configured address is only a fallback.
const origin = (req) => {
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  if (!host) return orders.baseUrl();
  const local = /^(localhost|127\.|\[::1\])/.test(host), fwd = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return `${fwd || (local ? req.protocol : 'https')}://${host}`;
};

function startCustomerSession(res, c) {
  c.lastLoginAt = Date.now(); db.save();
  res.cookie('armova_cust', A.makeToken('cust', c.id, CUST_MS, c.tokenVersion || 1), { httpOnly: true, sameSite: 'lax', maxAge: CUST_MS });
}
function loadCustomer(req, res, next) {
  const t = A.readToken(req.cookies && req.cookies.armova_cust, 'cust');
  const c = t && db.get().customers.find((x) => x.id === t.id);
  req.customer = c && (c.tokenVersion || 1) === t.tv && !c.blocked ? c : null; next();
}
const needCustomer = (req, res, next) => (req.customer ? next() : res.status(401).json({ error: 'login_required' }));
const ipHits = new Map();
const ipLimit = (req, n = 20) => { const k = req.ip, now = Date.now(), a = (ipHits.get(k) || []).filter((t) => now - t < 3600e3); a.push(now); ipHits.set(k, a); return a.length > n; };

module.exports = function (app) {
  app.use('/api', loadCustomer);

  // ----- OTP login (customers) -----
  app.post('/api/auth/otp/request', async (req, res) => {
    const phone = sms.normPhone(req.body.phone);
    if (!phone) return res.status(400).json({ error: 'invalid_phone' });
    if (ipLimit(req)) return res.status(429).json({ error: 'too_many' });
    const r = await sms.requestOtp(phone, 'cust');
    const [code, body] = sms.otpReply(req, r); res.status(code).json(body);
  });
  app.post('/api/auth/otp/verify', (req, res) => {
    const phone = sms.normPhone(req.body.phone);
    if (!phone || !sms.verifyOtp(phone, 'cust', req.body.code)) return res.status(401).json({ error: 'bad_code' });
    const { customer, created } = sms.upsertCustomer(phone, { name: str(req.body.name, 100) }, { verified: true });
    if (customer.blocked) return res.status(403).json({ error: 'blocked' });
    startCustomerSession(res, customer);
    if (created) require('../lib/orders').notify({ customer, customerId: customer.id, id: 0, total: 0 }, 'welcome');
    if (created) require('../lib/notify').staff('admin_new_customer', { customer: `${customer.name || ''} ${customer.phone}`.trim() }, { url: '/admin/#customers', tag: 'cust-' + customer.id });
    res.json({ ok: true, customer: pubCustomer(customer), created });
  });
  app.get('/api/auth/me', (req, res) => res.json({ customer: pubCustomer(req.customer), checkout: checkout() }));
  app.post('/api/auth/logout', (req, res) => { res.clearCookie('armova_cust'); res.json({ ok: true }); });
  app.put('/api/auth/me', needCustomer, (req, res) => {
    const c = req.customer, b = req.body || {};
    if (b.name !== undefined) c.name = str(b.name, 100);
    if (b.address !== undefined) c.address = str(b.address, 500);
    if (b.marketingOptIn !== undefined) c.marketingOptIn = !!b.marketingOptIn;
    db.save(); res.json({ customer: pubCustomer(c) });
  });
  app.get('/api/auth/orders', needCustomer, (req, res) => {
    res.json(sms.ordersOf(req.customer).sort((a, b) => b.createdAt - a.createdAt).map((o) => ({ id: o.id, status: o.status, paymentStatus: o.paymentStatus || 'unpaid', trackingCode: o.trackingCode || '', total: o.total, discount: o.discount || 0, createdAt: o.createdAt, items: o.items })));
  });
  const ownOrder = (req) => sms.ordersOf(req.customer).find((o) => o.id === Number(req.params.id));
  app.post('/api/auth/orders/:id/cancel', needCustomer, (req, res) => {
    const o = ownOrder(req); if (!o) return res.status(404).end();
    if (!['new', 'confirmed'].includes(o.status)) return res.status(409).json({ error: 'not_cancellable' });
    orders.setStatus(o, 'cancelled', { by: 'customer' }); res.json({ ok: true });
  });
  app.post('/api/auth/orders/:id/return', needCustomer, (req, res) => {
    const o = ownOrder(req); if (!o) return res.status(404).end();
    if (o.status !== 'delivered') return res.status(409).json({ error: 'not_returnable' });
    o.returnReason = str(req.body.reason, 300); orders.setStatus(o, 'return_requested', { by: 'customer' }); res.json({ ok: true });
  });
  // cart snapshot for abandoned-cart reminders
  app.put('/api/auth/cart', needCustomer, (req, res) => {
    const items = (Array.isArray(req.body.items) ? req.body.items : []).slice(0, 50).map((i) => ({ productId: Number(i.productId), size: str(i.size, 20), qty: Math.max(1, Math.floor(Number(i.qty)) || 1) }));
    req.customer.cart = items; req.customer.cartAt = items.length ? Date.now() : 0; db.save(); res.json({ ok: true });
  });

  // ----- stock watch ("notify me when back in stock") -----
  app.post('/api/stock-watch', (req, res) => {
    const s = db.get(), phone = req.customer ? req.customer.phone : sms.normPhone(req.body.phone);
    const p = s.products.find((x) => x.id === Number(req.body.productId) && x.active), size = str(req.body.size, 20);
    if (!phone) return res.status(400).json({ error: 'invalid_phone' });
    if (!p || !p.sizes.some((z) => z.name === size)) return res.status(404).end();
    if (ipLimit(req, 30)) return res.status(429).json({ error: 'too_many' });
    if (s.stockWatch.filter((w) => w.phone === phone).length >= 20) return res.status(429).json({ error: 'too_many' });
    if (!s.stockWatch.some((w) => w.phone === phone && w.productId === p.id && w.size === size))
      s.stockWatch.push({ id: db.nextId(), productId: p.id, size, phone, name: req.customer ? req.customer.name : '', customerId: req.customer ? req.customer.id : 0, at: Date.now() });
    db.save(); res.json({ ok: true });
  });

  // ----- quote + orders -----
  function priceLines(items) {
    const s = db.get(), lines = [];
    if (!Array.isArray(items) || !items.length || items.length > 50) return { error: 'empty_cart' };
    for (const it of items) {
      const p = s.products.find((x) => x.id === Number(it.productId) && x.active), size = p && p.sizes.find((z) => z.name === it.size), qty = Math.floor(Number(it.qty));
      if (!p || !size || !(qty > 0) || qty > size.stock) return { error: 'unavailable', productId: it.productId };
      lines.push({ product: p, size: size.name, qty });
    }
    return { lines };
  }
  app.post('/api/cart/quote', (req, res) => {
    const r = priceLines(req.body.items); if (r.error) return res.status(409).json(r);
    const phone = req.customer ? req.customer.phone : sms.normPhone(req.body.phone);
    const q = pricing.quote(r.lines, str(req.body.coupon, 40), phone);
    res.json({ subtotal: q.subtotal, discount: q.discount, total: q.total, coupon: q.coupon, error: q.error, min: q.min,
      lines: q.lines.map((l) => ({ productId: l.product.id, size: l.size, qty: l.qty, price: l.price, base: l.base, onSale: l.onSale })) });
  });

  app.post('/api/orders', async (req, res) => {
    const s = db.get(), b = req.body || {};
    if (checkout().requireLogin && !req.customer) return res.status(401).json({ error: 'login_required' });
    const phone = req.customer ? req.customer.phone : sms.normPhone(b.phone);
    const customer = { name: str(b.name, 100) || (req.customer && req.customer.name) || '', phone, address: str(b.address, 500), note: str(b.note, 500) };
    if (!customer.name || !phone || !customer.address) return res.status(400).json({ error: 'invalid_customer' });
    const r = priceLines(b.items); if (r.error) return res.status(r.error === 'empty_cart' ? 400 : 409).json(r);
    const q = pricing.quote(r.lines, str(b.coupon, 40), phone);
    if (q.error) return res.status(400).json({ error: q.error, min: q.min });
    const items = q.lines.map((l) => ({ productId: l.product.id, name: l.product.name, size: l.size, qty: l.qty, price: l.price, base: l.base, image: (l.product.images[0] || {}).file || '' }));
    for (const l of q.lines) l.product.sizes.find((z) => z.name === l.size).stock -= l.qty;
    const { customer: cust } = sms.upsertCustomer(phone, { name: customer.name, address: customer.address, ...(b.marketingOptIn === true ? { marketingOptIn: true } : {}) });
    cust.cart = []; cust.cartAt = 0;
    const order = { id: db.nextId(), items, customer, customerId: cust.id, subtotal: q.subtotal, discount: q.discount, coupon: q.coupon ? { id: q.coupon.id, code: q.coupon.code } : null, total: q.total,
      status: 'new', paymentStatus: 'unpaid', history: [{ status: 'new', at: Date.now(), by: req.customer ? 'customer' : 'guest' }], createdAt: Date.now() };
    if (q.coupon) { const d = s.discounts.find((x) => x.id === q.coupon.id); if (d) d.uses = (d.uses || 0) + 1; }
    s.orders.push(order); db.bump('orders'); db.bump('revenue', order.total); db.save();
    orders.onCreated(order);
    const out = { ok: true, orderId: order.id, total: order.total, payKey: zibal.payToken(order) };
    const gw = b.method === 'digipay' && digipay.enabled() ? 'digipay' : zibal.enabled() ? 'zibal' : digipay.enabled() ? 'digipay' : null;
    if (gw) { // online payment is on: every web order is paid online (Zibal card payment, or Digipay installments); the order stays unpaid until it is verified
      const p = gw === 'digipay' ? await digipay.start(order, origin(req) + '/pay/digipay/callback') : await zibal.start(order, origin(req) + '/pay/zibal/callback'); db.save();
      if (p.payUrl) out.payUrl = p.payUrl; else { orders.gatewayError(order, gw, p.message || p.code || p.error); out.payError = p.error; out.payDetail = String(p.message || p.code || '').slice(0, 160); if (p.min) out.min = p.min; }
      out.payKey = zibal.payToken(order);
    }
    res.json(out);
  });


  // ----- push notifications (customer devices) -----
  app.get('/api/push/key', (req, res) => res.json({ key: push.publicKey() }));
  // the owner is the logged-in customer, or - right after a guest checkout - the person holding that order's signed key
  const pushOwner = (req) => {
    if (req.customer) return req.customer.id;
    const o = db.get().orders.find((x) => x.id === Number((req.body || {}).orderId)); return o && o.customerId && zibal.tokenOk(o, (req.body || {}).k) ? o.customerId : 0;
  };
  app.post('/api/push/subscribe', (req, res) => {
    if (ipLimit(req, 60)) return res.status(429).json({ error: 'too_many' });
    const id = pushOwner(req); if (!id) return res.status(401).json({ error: 'login_required' });
    const r = push.subscribe((req.body || {}).subscription, { aud: 'c', customerId: id }, { lang: (req.body || {}).lang, ua: req.headers['user-agent'] });
    r ? res.json({ ok: true }) : res.status(400).json({ error: 'bad_subscription' });
  });
  app.post('/api/push/unsubscribe', (req, res) => res.json({ ok: true, removed: push.unsubscribe(String((req.body || {}).endpoint || ''), (x) => x.aud === 'c') }));

  // ----- one order: details, timeline and invoice data. Open to its owner, or to whoever holds the order's signed link (guest checkout, notifications) -----
  const orderDetail = (o) => {
    const p = o.payment || null, inv = (db.get().settings || {}).invoice || {};
    return { id: o.id, createdAt: o.createdAt, status: o.status, paymentStatus: o.paymentStatus || 'unpaid', trackingCode: o.trackingCode || '', deliveredAt: o.deliveredAt || 0, returnReason: o.returnReason || '',
      items: o.items.map((i) => ({ productId: i.productId, name: i.name, size: i.size, qty: i.qty, price: i.price, base: i.base || i.price, image: i.image || '' })),
      subtotal: o.subtotal, discount: o.discount || 0, coupon: o.coupon ? o.coupon.code : '', total: o.total,
      customer: { name: o.customer.name, phone: o.customer.phone, address: o.customer.address, note: o.customer.note || '' },
      history: (o.history || []).filter((h) => h.status || h.payment).map((h) => ({ status: h.status || '', payment: h.payment || '', at: h.at })),
      payment: p ? { gateway: p.gateway, state: p.state || '', ref: p.refNumber || p.trackingCode || '', card: String(p.cardNumber || '').slice(0, 24), paidAt: p.verifiedAt || 0, installment: !!p.isCredit, test: !!p.sandbox } : null,
      shop: { name: sms.storeName(), seller: inv.sellerName || '', phone: inv.phone || '', address: inv.address || '', taxId: inv.taxId || '', note: inv.note || '' } };
  };
  app.get('/api/orders/:id', (req, res) => {
    const o = db.get().orders.find((x) => x.id === Number(req.params.id));
    const mine = o && req.customer && (o.customerId === req.customer.id || sms.normPhone(o.customer.phone) === req.customer.phone);
    if (!o || !(mine || zibal.tokenOk(o, req.query.k))) return res.status(404).json({ error: 'not_found' });
    res.set('Cache-Control', 'no-store'); res.json({ ...orderDetail(o), payKey: zibal.payToken(o), canPay: ['unpaid', 'failed'].includes(o.paymentStatus || 'unpaid') && !['cancelled', 'returned'].includes(o.status) });
  });

  // pay (again) for an unpaid order: the signed key from checkout, or the logged-in owner of the order
  app.post('/api/orders/:id/pay', async (req, res) => {
    const o = db.get().orders.find((x) => x.id === Number(req.params.id));
    const mine = o && req.customer && (o.customerId === req.customer.id || sms.normPhone(o.customer.phone) === req.customer.phone);
    if (!o || !(mine || zibal.tokenOk(o, (req.body || {}).key))) return res.status(404).json({ error: 'not_found' });
    const want = (req.body || {}).method === 'digipay' ? 'digipay' : (req.body || {}).method === 'zibal' ? 'zibal' : (o.payment && o.payment.gateway) || (zibal.enabled() ? 'zibal' : 'digipay');
    if (!(want === 'digipay' ? digipay.enabled() : zibal.enabled())) return res.status(409).json({ error: 'gateway_off' });
    if (o.paymentStatus === 'paid') return res.status(409).json({ error: 'already_paid' });
    if (['cancelled', 'returned'].includes(o.status)) return res.status(409).json({ error: 'order_closed' });
    const p = want === 'digipay' ? await digipay.start(o, origin(req) + '/pay/digipay/callback') : await zibal.start(o, origin(req) + '/pay/zibal/callback'); db.save();
    if (!p.payUrl) orders.gatewayError(o, want, p.message || p.code || p.error);
    p.payUrl ? res.json({ ok: true, payUrl: p.payUrl }) : res.status(502).json({ error: p.error });
  });

  // the customer comes back from Zibal (success=1&status=2 means paid; it is always verified server-side before the order is marked paid)
  app.get('/pay/zibal/callback', async (req, res) => {
    const track = String(req.query.trackId || ''), o = db.get().orders.find((x) => x.payment && x.payment.gateway === 'zibal' && x.payment.trackId === track);
    if (!o) return res.redirect('/');
    const r = await zibal.settle(o, req.query); db.save();
    const state = r.state === 'paid' ? 'paid' : r.state === 'pending' ? 'pending' : 'failed';
    res.redirect(`/?pay=${state}&order=${o.id}&k=${zibal.payToken(o)}`);
  });
  // Digipay posts the result to the callback URL (form or JSON); the browser lands here, we verify with Digipay and send the customer on
  app.all('/pay/digipay/callback', express.urlencoded({ extended: false }), async (req, res) => {
    const cb = { ...req.query, ...(req.body || {}) }, pid = String(cb.providerId || ''), o = db.get().orders.find((x) => x.payment && x.payment.gateway === 'digipay' && x.payment.providerId === pid);
    if (!o) return res.redirect('/');
    const r = await digipay.settle(o, cb); db.save();
    const state = r.state === 'paid' ? 'paid' : r.state === 'pending' ? 'pending' : 'failed';
    res.redirect(303, `/?pay=${state}&order=${o.id}&k=${digipay.payToken(o)}`);
  });
  // lets the result screen read the outcome without exposing the order
  app.get('/api/orders/:id/pay-state', (req, res) => {
    const o = db.get().orders.find((x) => x.id === Number(req.params.id));
    if (!o || !zibal.tokenOk(o, req.query.k)) return res.status(404).json({ error: 'not_found' });
    res.json({ orderId: o.id, total: o.total, paymentStatus: o.paymentStatus || 'unpaid', online: zibal.enabled() });
  });
};
