// Periodic background jobs: abandoned-cart reminders and review requests.
// Both only send when their template is enabled in Messages → Templates.
const db = require('./db');
const sms = require('./sms');
const orders = require('./orders');

const cfg = () => ({ abandonedHours: 3, reviewDays: 3, ...((db.get().settings || {}).automation || {}) });
const on = (key) => { const t = sms.templates().find((x) => x.key === key); return !!(t && t.enabled); };

async function abandonedCarts() {
  if (!on('abandoned_cart')) return;
  const s = db.get(), c = cfg(), now = Date.now(); let n = 0;
  for (const cu of s.customers) {
    if (n >= 50) break;
    if (!cu.marketingOptIn || cu.blocked || !cu.cart || !cu.cart.length || !cu.cartAt) continue;
    const age = now - cu.cartAt;
    if (age < c.abandonedHours * 3600e3 || age > 72 * 3600e3 || cu.cartRemindedAt === cu.cartAt) continue;
    if (sms.ordersOf(cu).some((o) => o.createdAt > cu.cartAt)) continue;
    cu.cartRemindedAt = cu.cartAt; n++;
    await require('./notify').toCustomer('abandoned_cart', cu, { name: cu.name, link: orders.baseUrl() ? orders.baseUrl() + '/' : '' }, { url: '/', tag: 'cart', smsMeta: {} });
  }
  if (n) db.save();
}
async function reviewRequests() {
  if (!on('review_request')) return;
  const s = db.get(), c = cfg(), now = Date.now(); let n = 0;
  for (const o of s.orders) {
    if (n >= 50) break;
    if (o.status !== 'delivered' || o.reviewRequested || !o.deliveredAt || now - o.deliveredAt < c.reviewDays * 864e5) continue;
    o.reviewRequested = true; n++;
    orders.notify(o, 'review_request');
  }
  if (n) db.save();
}
const N = () => require('./notify');
const fa = (n) => Number(n || 0).toLocaleString('fa-IR');
// Orders still unpaid: nudge the customer once after ~45 minutes, tell the staff once after the configured hours.
async function unpaidOrders() {
  const s = db.get(), now = Date.now(), staffH = Number(cfg().unpaidStaffHours) || 3; let n = 0;
  for (const o of s.orders) {
    if (n >= 40) break;
    if ((o.paymentStatus || 'unpaid') !== 'unpaid' && o.paymentStatus !== 'failed') continue;
    if (['cancelled', 'returned'].includes(o.status) || !o.payment || now - o.createdAt > 5 * 864e5) continue; // only orders that went to a payment gateway
    const age = now - o.createdAt;
    if (!o.payRemindedAt && age >= 45 * 60e3) { o.payRemindedAt = now; n++; orders.notify(o, 'payment_reminder'); }
    if (!o.staffUnpaidAt && age >= staffH * 3600e3) { o.staffUnpaidAt = now; n++; N().staff('admin_unpaid_stale', { orderId: fa(o.id), customer: `${o.customer.name} ${o.customer.phone}`.trim(), total: fa(o.total), hours: fa(Math.round(age / 3600e3)) }, { url: orders.adminUrl(o), order: o }); }
  }
  if (n) db.save();
}
// Once a day (21:00 Tehran): a short sales summary for the staff.
async function dailyReport() {
  const s = db.get(), parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', hour12: false }).formatToParts(new Date()), g = (k) => parts.find((p) => p.type === k).value;
  const day = `${g('year')}-${g('month')}-${g('day')}`;
  if (Number(g('hour')) % 24 < 21 || (s.settings.lastDailyReport || '') === day) return;
  s.settings.lastDailyReport = day;
  const since = Date.now() - 24 * 3600e3, today = s.orders.filter((o) => o.createdAt >= since && o.status !== 'cancelled');
  N().staff('admin_daily_report', { orders: fa(today.length), revenue: fa(today.filter((o) => o.paymentStatus === 'paid').reduce((a, o) => a + o.total, 0)), paid: fa(today.filter((o) => o.paymentStatus === 'paid').length), open: fa(s.orders.filter((o) => ['new', 'confirmed', 'processing'].includes(o.status)).length) }, { url: '/admin/#dashboard', tag: 'daily-' + day });
  db.save();
}
function start() {
  setInterval(() => { sms.refreshDelivery().catch((e) => console.error('[sms status]', e.message)); }, 5 * 60e3).unref(); // Kavenegar delivery reports
  const tick = () => Promise.all([abandonedCarts(), reviewRequests(), unpaidOrders(), dailyReport()]).catch((e) => console.error('[jobs]', e.message));
  setTimeout(tick, 30e3); setInterval(tick, 10 * 60e3).unref();
}
module.exports = { start, abandonedCarts, reviewRequests, unpaidOrders, dailyReport };
