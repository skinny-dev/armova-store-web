// Order lifecycle: statuses, payment status, tracking, stock, customer SMS and admin alerts.
const db = require('./db');
const sms = require('./sms');

const STATUSES = ['new', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'ready_pickup', 'delivered', 'cancelled', 'return_requested', 'return_approved', 'return_rejected', 'returned'];
const PAYMENTS = ['unpaid', 'paid', 'failed', 'refunded', 'refund_failed'];
const STATUS_TPL = { confirmed: 'order_confirmed', processing: 'order_processing', shipped: 'order_shipped', out_for_delivery: 'out_for_delivery', ready_pickup: 'ready_pickup', delivered: 'order_delivered', cancelled: 'order_cancelled', return_requested: 'return_requested', return_approved: 'return_approved', return_rejected: 'return_rejected' };
const PAY_TPL = { paid: 'payment_success', failed: 'payment_failed', refunded: 'refund_processed', refund_failed: 'refund_failed' };
const SHIPPED = new Set(['shipped', 'out_for_delivery', 'ready_pickup', 'delivered']);

const settings = () => db.get().settings;
const alerts = () => ({ phones: [], newOrder: true, lowStock: true, lowStockThreshold: 3, highValue: true, highValueThreshold: 20000000, bigQty: 10, ...(settings().alerts || {}) });
const baseUrl = () => String(process.env.PUBLIC_URL || settings().publicUrl || '').replace(/\/$/, '');
const fa = (n) => Number(n || 0).toLocaleString('fa-IR');
const vars = (o) => ({ name: o.customer.name, orderId: fa(o.id), total: fa(o.total), tracking: o.trackingCode || '', link: baseUrl() ? baseUrl() + '/account' : '' });
const fire = (p) => p && p.catch && p.catch((e) => console.error('[sms]', e.message));

// Customer message for an order event: push (and SMS when a line exists) through lib/notify. Events without a push definition keep the plain SMS path.
function notify(o, key, extra = {}) {
  const N = require('./notify'), v = { ...vars(o), ...extra };
  if (!N.EV[key]) { if (sms.configured()) fire(sms.sendTemplate(key, o.customer.phone, v, { customerId: o.customerId, orderId: o.id })); return; }
  const c = db.get().customers.find((x) => x.id === o.customerId) || { id: 0, phone: o.customer.phone };
  N.customer(key, c, v, { order: o, smsMeta: { orderId: o.id } });
}
const gwName = (o) => ({ zibal: 'زیبال', digipay: 'دیجی‌پی' }[(o.payment || {}).gateway] || 'آنلاین');
const orderV = (o) => ({ orderId: fa(o.id), customer: `${o.customer.name} ${o.customer.phone}`.trim(), total: fa(o.total) });
const adminUrl = (o) => `/admin/#orders/${o.id}`;
function notifyStaff(key, v, ctx) { require('./notify').staff(key, v, ctx); }
const gwHit = new Map();
// a payment gateway refused or could not be reached (one alert per gateway per 10 minutes)
function gatewayError(o, gateway, reason) {
  const k = gateway, now = Date.now(); if (now - (gwHit.get(k) || 0) < 600e3) return; gwHit.set(k, now);
  notifyStaff('admin_gateway_error', { orderId: fa(o.id), gateway, reason: String(reason || '').slice(0, 140) }, { url: adminUrl(o), order: o });
}

function restock(o) {
  if (o.restocked) return;
  o.items.forEach((it) => { const p = db.get().products.find((x) => x.id === it.productId); const z = p && p.sizes.find((q) => q.name === it.size); if (z) z.stock += it.qty; });
  o.restocked = true;
  if (o.coupon) { const d = db.get().discounts.find((x) => x.id === o.coupon.id); if (d && d.uses > 0) d.uses--; }
}

// Called after any stock increase: notify customers waiting for a size.
function checkBackInStock() {
  const s = db.get(); s.stockWatch = s.stockWatch || [];
  const keep = [];
  for (const w of s.stockWatch) {
    const p = s.products.find((x) => x.id === w.productId), z = p && p.active && p.sizes.find((q) => q.name === w.size);
    if (z && z.stock > 0) {
      const c = (w.customerId && s.customers.find((x) => x.id === w.customerId)) || sms.findCustomer(w.phone) || { id: 0, phone: w.phone };
      require('./notify').customer('back_in_stock', c, { name: w.name || '', product: p.name.fa, size: w.size, link: baseUrl() ? `${baseUrl()}/product/${p.slug}` : '' }, { url: `/product/${p.slug}`, tag: 'stock-' + p.id, smsMeta: { type: 'back_in_stock' } });
    } else keep.push(w);
  }
  if (keep.length !== s.stockWatch.length) { s.stockWatch = keep; db.save(); }
}

function setStatus(o, status, { by = null, tracking } = {}) {
  if (!STATUSES.includes(status)) return 'bad_status';
  if (o.status === 'cancelled' && status !== 'cancelled') return 'order_cancelled';
  const prev = o.status, hadTracking = o.trackingCode || '';
  if (tracking !== undefined) o.trackingCode = String(tracking || '').trim().slice(0, 60);
  if (status !== prev) {
    o.status = status; (o.history ||= []).push({ status, at: Date.now(), by });
    if (status === 'cancelled' || status === 'returned') restock(o);
    if (status === 'delivered') o.deliveredAt = Date.now();
    if (SHIPPED.has(status) && o.payment && o.payment.gateway === 'digipay') fire(require('./digipay').deliver(o).then(() => db.save())); // Digipay needs the delivery confirmation for installment orders
    const tpl = STATUS_TPL[status]; if (tpl) notify(o, tpl);
    if (status === 'cancelled' && by === 'customer') notifyStaff('admin_order_cancelled', orderV(o), { url: adminUrl(o), order: o });
    if (status === 'return_requested') notifyStaff('admin_return_requested', { ...orderV(o), reason: o.returnReason || '' }, { url: adminUrl(o), order: o });
    if (status === 'cancelled' || status === 'returned') checkBackInStock();
  } else if (o.trackingCode && o.trackingCode !== hadTracking && SHIPPED.has(o.status)) notify(o, 'tracking_available');
  db.save(); return null;
}
function setTracking(o, code) {
  const prev = o.trackingCode || ''; o.trackingCode = String(code || '').trim().slice(0, 60);
  if (o.trackingCode && o.trackingCode !== prev && SHIPPED.has(o.status)) notify(o, 'tracking_available');
  db.save();
}
function setPayment(o, ps, by = null) {
  if (!PAYMENTS.includes(ps)) return 'bad_payment';
  if (o.paymentStatus === ps) return null;
  o.paymentStatus = ps; (o.history ||= []).push({ payment: ps, at: Date.now(), by });
  if (PAY_TPL[ps]) notify(o, PAY_TPL[ps]);
  if (ps === 'paid') notifyStaff('admin_payment_paid', { ...orderV(o), gateway: gwName(o) }, { url: adminUrl(o), order: o });
  if (ps === 'failed') notifyStaff('admin_payment_failed', { ...orderV(o), reason: (o.payment && (o.payment.reason || o.payment.error)) || '' }, { url: adminUrl(o), order: o });
  db.save(); return null;
}

// After an order is created: customer notification + staff alerts (new order, high-value/suspicious, low and sold-out stock).
function onCreated(o) {
  notify(o, 'order_new');
  const a = alerts(), V = orderV(o), ctx = { url: adminUrl(o), order: o };
  notifyStaff('admin_new_order', V, ctx);
  if (a.highValue) {
    const reasons = [];
    if (o.total >= a.highValueThreshold) reasons.push('مبلغ بالا');
    if (o.items.some((i) => i.qty >= a.bigQty)) reasons.push('تعداد زیاد');
    const recent = db.get().orders.filter((x) => x.id !== o.id && x.customer.phone === o.customer.phone && Date.now() - x.createdAt < 3600e3).length;
    if (recent >= 2) reasons.push('سفارش‌های پشت‌سرهم');
    if (reasons.length) notifyStaff('admin_high_value', { ...V, reason: reasons.join('، ') }, ctx);
  }
  for (const it of o.items) {
    const p = db.get().products.find((x) => x.id === it.productId), z = p && p.sizes.find((q) => q.name === it.size);
    if (!z) continue;
    const sv = { product: p.name.fa, size: z.name, stock: fa(z.stock) };
    if (z.stock <= 0) { if (!z.outAlerted) { z.outAlerted = true; z.alerted = true; notifyStaff('admin_out_of_stock', sv, { url: '/admin/#products', tag: 'stock-' + p.id + z.name }); } }
    else if (z.stock <= a.lowStockThreshold && !z.alerted) { z.alerted = true; notifyStaff('admin_low_stock', sv, { url: '/admin/#products', tag: 'stock-' + p.id + z.name }); }
  }
  db.save();
}
// reset low-stock debounce when restocked above the threshold
function clearLowStockFlags() { const th = alerts().lowStockThreshold; db.get().products.forEach((p) => p.sizes.forEach((z) => { if (z.alerted && z.stock > th) delete z.alerted; if (z.outAlerted && z.stock > 0) delete z.outAlerted; })); }

module.exports = { gatewayError, adminUrl, STATUSES, PAYMENTS, SHIPPED, setStatus, setTracking, setPayment, onCreated, notify, restock, checkBackInStock, clearLowStockFlags, alerts, baseUrl, vars, fa };
