// One notification layer for the whole shop. Every event is defined once here (who gets it, texts in both languages, where a tap leads) and goes out through channels:
//   push  - Web Push to the customer's / staff member's devices (works today, free)
//   sms   - the existing SMS templates; used only while an SMS line is configured and the SMS mode allows it (each template's own on/off switch still applies)
//   inbox - staff events are also kept in an in-admin inbox (bell), so nothing is lost when a push is missed
// SMS is intentionally a plug-in: with no line nothing is sent and nothing breaks; once a key is saved in Settings the same events
// start using it (mode "fallback" = only when the customer has no push, "always" = both, "off").
const db = require('./db');
const sms = require('./sms');
const push = require('./push');

const W = (t, b) => ({ t, b });
// pri: essential (default on, SMS fallback) | recommended | marketing (needs the customer's consent) | admin
// c = customer events, s = staff events (perm = who may receive it). sms = key of the existing SMS template.
const EV = {
  // ----- customer: order -----
  order_new: { aud: 'c', grp: 'order', pri: 'essential', sms: 'order_new', fa: W('سفارش شما ثبت شد', 'سفارش {orderId} به مبلغ {total} تومان ثبت شد.'), en: W('Your order was placed', 'Order {orderId} ({total} Toman) was placed.') },
  order_confirmed: { aud: 'c', grp: 'order', pri: 'essential', sms: 'order_confirmed', fa: W('سفارش شما تایید شد', 'سفارش {orderId} تایید شد و به‌زودی آماده می‌شود.'), en: W('Order confirmed', 'Order {orderId} is confirmed and will be prepared soon.') },
  order_processing: { aud: 'c', grp: 'order', pri: 'recommended', sms: 'order_processing', fa: W('در حال آماده‌سازی', 'سفارش {orderId} در حال آماده‌سازی است.'), en: W('Preparing your order', 'Order {orderId} is being prepared.') },
  order_cancelled: { aud: 'c', grp: 'order', pri: 'essential', sms: 'order_cancelled', fa: W('سفارش لغو شد', 'سفارش {orderId} لغو شد.'), en: W('Order cancelled', 'Order {orderId} was cancelled.') },
  // ----- customer: payment -----
  payment_success: { aud: 'c', grp: 'payment', pri: 'essential', sms: 'payment_success', fa: W('پرداخت موفق', 'پرداخت سفارش {orderId} به مبلغ {total} تومان انجام شد.'), en: W('Payment successful', 'Payment of {total} Toman for order {orderId} went through.') },
  payment_failed: { aud: 'c', grp: 'payment', pri: 'essential', sms: 'payment_failed', fa: W('پرداخت کامل نشد', 'پرداخت سفارش {orderId} کامل نشد. برای پرداخت دوباره بزنید.'), en: W('Payment was not completed', 'The payment for order {orderId} was not completed. Tap to pay again.') },
  payment_reminder: { aud: 'c', grp: 'payment', pri: 'recommended', fa: W('سفارش شما منتظر پرداخت است', 'سفارش {orderId} هنوز پرداخت نشده؛ برای نگه‌داشتن موجودی پرداخت را کامل کنید.'), en: W('Your order is waiting for payment', 'Order {orderId} is not paid yet. Complete the payment to keep your items.') },
  refund_processed: { aud: 'c', grp: 'payment', pri: 'essential', sms: 'refund_processed', fa: W('بازگشت وجه انجام شد', 'مبلغ {total} تومان سفارش {orderId} به شما بازگردانده شد.'), en: W('Refund processed', '{total} Toman for order {orderId} was refunded.') },
  refund_failed: { aud: 'c', grp: 'payment', pri: 'recommended', sms: 'refund_failed', fa: W('بازگشت وجه با مشکل روبرو شد', 'بازگشت وجه سفارش {orderId} انجام نشد؛ لطفا با ما تماس بگیرید.'), en: W('Refund problem', 'The refund for order {orderId} could not be completed. Please contact us.') },
  // ----- customer: shipping -----
  order_shipped: { aud: 'c', grp: 'shipping', pri: 'essential', sms: 'order_shipped', fa: W('سفارش شما ارسال شد', 'سفارش {orderId} ارسال شد.\nکد رهگیری: {tracking}'), en: W('Your order is on its way', 'Order {orderId} has shipped.\nTracking code: {tracking}') },
  tracking_available: { aud: 'c', grp: 'shipping', pri: 'essential', sms: 'tracking_available', fa: W('کد رهگیری سفارش', 'کد رهگیری سفارش {orderId}: {tracking}'), en: W('Tracking code', 'Tracking code for order {orderId}: {tracking}') },
  out_for_delivery: { aud: 'c', grp: 'shipping', pri: 'recommended', sms: 'out_for_delivery', fa: W('در مسیر تحویل', 'سفارش {orderId} امروز تحویل داده می‌شود.'), en: W('Out for delivery', 'Order {orderId} is out for delivery today.') },
  order_delivered: { aud: 'c', grp: 'shipping', pri: 'recommended', sms: 'order_delivered', fa: W('سفارش تحویل شد', 'سفارش {orderId} تحویل داده شد. از خرید شما سپاسگزاریم.'), en: W('Order delivered', 'Order {orderId} was delivered. Thank you for shopping with us.') },
  ready_pickup: { aud: 'c', grp: 'shipping', pri: 'recommended', sms: 'ready_pickup', fa: W('آماده تحویل حضوری', 'سفارش {orderId} آماده تحویل حضوری است.'), en: W('Ready for pickup', 'Order {orderId} is ready for pickup.') },
  shipping_delayed: { aud: 'c', grp: 'shipping', pri: 'recommended', sms: 'shipping_delayed', fa: W('تاخیر در ارسال', 'ارسال سفارش {orderId} کمی با تاخیر مواجه شده است. بابت این موضوع پوزش می‌خواهیم.'), en: W('Shipping delayed', 'Shipping of order {orderId} is delayed. We apologise for the inconvenience.') },
  // ----- customer: returns -----
  return_requested: { aud: 'c', grp: 'returns', pri: 'recommended', sms: 'return_requested', fa: W('درخواست مرجوعی ثبت شد', 'درخواست مرجوعی سفارش {orderId} ثبت شد و بررسی می‌شود.'), en: W('Return request received', 'Your return request for order {orderId} is being reviewed.') },
  return_approved: { aud: 'c', grp: 'returns', pri: 'recommended', sms: 'return_approved', fa: W('مرجوعی تایید شد', 'درخواست مرجوعی سفارش {orderId} تایید شد.'), en: W('Return approved', 'Your return request for order {orderId} was approved.') },
  return_rejected: { aud: 'c', grp: 'returns', pri: 'recommended', sms: 'return_rejected', fa: W('مرجوعی تایید نشد', 'درخواست مرجوعی سفارش {orderId} تایید نشد. برای توضیح بیشتر با ما تماس بگیرید.'), en: W('Return not approved', 'Your return request for order {orderId} was not approved. Contact us for details.') },
  // ----- customer: marketing (only with the customer's consent) -----
  back_in_stock: { aud: 'c', grp: 'marketing', pri: 'recommended', sms: 'back_in_stock', fa: W('دوباره موجود شد', '{product} (سایز {size}) موجود شد.'), en: W('Back in stock', '{product} (size {size}) is available again.') },
  abandoned_cart: { aud: 'c', grp: 'marketing', pri: 'marketing', sms: 'abandoned_cart', fa: W('سبد خرید شما منتظر است', 'چند محصول در سبد خرید شما مانده است.'), en: W('Your cart is waiting', 'You left some items in your cart.') },
  coupon_expiring: { aud: 'c', grp: 'marketing', pri: 'marketing', sms: 'coupon_expiring', fa: W('کد تخفیف در حال انقضاست', 'کد {code} ({discount}) تا {endsAt} معتبر است.'), en: W('Coupon expiring soon', 'Code {code} ({discount}) is valid until {endsAt}.') },
  promo: { aud: 'c', grp: 'marketing', pri: 'marketing', sms: 'promo', fa: W('{store}', '{text}'), en: W('{store}', '{text}') },
  review_request: { aud: 'c', grp: 'marketing', pri: 'recommended', sms: 'review_request', fa: W('نظر شما برای ما مهم است', 'نظرتان درباره سفارش {orderId} را بگویید.'), en: W('How was your order?', 'Tell us what you think about order {orderId}.') },
  // ----- staff -----
  admin_new_order: { aud: 's', grp: 'sales', pri: 'admin', perm: 'orders.view', sms: 'admin_new_order', alert: 'newOrder', fa: W('سفارش جدید {orderId}', '{customer}\n{total} تومان'), en: W('New order {orderId}', '{customer}\n{total} Toman') },
  admin_payment_paid: { aud: 's', grp: 'sales', pri: 'admin', perm: 'orders.view', fa: W('پرداخت موفق {orderId}', '{total} تومان از {customer} دریافت شد ({gateway})'), en: W('Payment received {orderId}', '{total} Toman from {customer} ({gateway})') },
  admin_payment_failed: { aud: 's', grp: 'sales', pri: 'admin', perm: 'orders.view', fa: W('پرداخت ناموفق {orderId}', '{customer} · {total} تومان\n{reason}'), en: W('Payment failed {orderId}', '{customer} · {total} Toman\n{reason}') },
  admin_order_cancelled: { aud: 's', grp: 'sales', pri: 'admin', perm: 'orders.view', fa: W('لغو سفارش {orderId}', '{customer} سفارش را لغو کرد.'), en: W('Order cancelled {orderId}', '{customer} cancelled the order.') },
  admin_return_requested: { aud: 's', grp: 'sales', pri: 'admin', perm: 'orders.manage', fa: W('درخواست مرجوعی {orderId}', '{customer}\n{reason}'), en: W('Return request {orderId}', '{customer}\n{reason}') },
  admin_unpaid_stale: { aud: 's', grp: 'sales', pri: 'admin', perm: 'orders.view', fa: W('سفارش پرداخت‌نشده {orderId}', '{customer} · {total} تومان؛ {hours} ساعت است پرداخت نشده.'), en: W('Unpaid order {orderId}', '{customer} · {total} Toman; unpaid for {hours} h.') },
  admin_high_value: { aud: 's', grp: 'sales', pri: 'admin', perm: 'orders.manage', sms: 'admin_high_value', alert: 'highValue', fa: W('سفارش پرمبلغ یا مشکوک {orderId}', '{customer} · {total} تومان\n{reason}'), en: W('High-value / suspicious order {orderId}', '{customer} · {total} Toman\n{reason}') },
  admin_low_stock: { aud: 's', grp: 'stock', pri: 'admin', perm: 'products.view', sms: 'admin_low_stock', alert: 'lowStock', fa: W('موجودی کم', '{product} سایز {size}: فقط {stock} عدد'), en: W('Low stock', '{product} size {size}: only {stock} left') },
  admin_out_of_stock: { aud: 's', grp: 'stock', pri: 'admin', perm: 'products.view', alert: 'lowStock', fa: W('تمام شد', '{product} سایز {size} ناموجود شد.'), en: W('Sold out', '{product} size {size} is sold out.') },
  admin_gateway_error: { aud: 's', grp: 'system', pri: 'admin', perm: 'settings.manage', fa: W('خطای درگاه پرداخت', '{gateway}: {reason}\nسفارش {orderId}'), en: W('Payment gateway error', '{gateway}: {reason}\nOrder {orderId}') },
  admin_daily_report: { aud: 's', grp: 'system', pri: 'admin', perm: 'stats.view', fa: W('گزارش امروز', '{orders} سفارش · {revenue} تومان فروش\n{paid} پرداخت‌شده، {open} در انتظار رسیدگی'), en: W("Today's report", '{orders} orders · {revenue} Toman sales\n{paid} paid, {open} waiting') },
  admin_new_customer: { aud: 's', grp: 'system', pri: 'admin', perm: 'customers.view', def: false, fa: W('مشتری جدید', '{customer}'), en: W('New customer', '{customer}') },
};
const GROUPS = { order: { fa: 'سفارش', en: 'Orders' }, payment: { fa: 'پرداخت', en: 'Payment' }, shipping: { fa: 'ارسال و تحویل', en: 'Shipping & delivery' }, returns: { fa: 'مرجوعی', en: 'Returns' }, marketing: { fa: 'پیشنهادها', en: 'Offers' }, sales: { fa: 'فروش', en: 'Sales' }, stock: { fa: 'موجودی', en: 'Stock' }, system: { fa: 'سیستم', en: 'System' } };

const cfg = () => ({ smsMode: 'fallback', quietFrom: 21, quietTo: 9, ...(((db.get().settings || {}).notify) || {}) });
const smsReady = () => sms.configured();
const base = () => String(process.env.PUBLIC_URL || (db.get().settings || {}).publicUrl || '').replace(/\/$/, '');
const store = () => sms.storeName();
const fire = (p) => p && p.catch && p.catch((e) => console.error('[notify]', e.message));

const text = (ev, lang, vars) => { const o = ev[lang === 'en' ? 'en' : 'fa'], v = { store: store(), ...vars }; return { title: sms.render(o.t, v) || store(), body: sms.render(o.b, v) }; };
// a customer's link: the order page works for guests too (signed key) and for the logged-in owner
function orderUrl(o) { return o ? `/order/${o.id}?k=${require('./zibal').payToken(o)}` : '/account'; }

// marketing messages are held back overnight (Iran time) so nobody is woken up by an offer
function quiet() {
  const c = cfg(), h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Tehran' }).format(new Date())) % 24;
  return c.quietFrom > c.quietTo ? h >= c.quietFrom || h < c.quietTo : h >= c.quietFrom && h < c.quietTo;
}

// ---------- customers ----------
// c: customer record ({ id, phone, marketingOptIn, blocked }); ctx: { order, url, tag, smsVars, smsMeta }
async function toCustomer(key, c, vars = {}, ctx = {}) {
  const ev = EV[key]; if (!ev || ev.aud !== 'c' || !c || c.blocked) return { push: 0, sms: false };
  if (ev.pri === 'marketing' && ((!c.marketingOptIn && !ctx.force) || (quiet() && !ctx.ignoreQuiet))) return { push: 0, sms: false, skipped: true };
  const url = ctx.url || orderUrl(ctx.order), tag = ctx.tag || (ctx.order ? 'order-' + ctx.order.id : key);
  const delivered = c.id ? await push.send(push.forCustomer(c.id), (sub) => ({ ...text(ev, sub.lang, vars), lang: sub.lang, url, tag, key, aud: 'c' }), { urgency: ev.pri === 'essential' ? 'high' : 'normal' }) : 0;
  let smsSent = false;
  const mode = cfg().smsMode;
  if (ev.sms && smsReady() && c.phone && !ctx.noSms && (mode === 'always' || (mode === 'fallback' && !delivered))) {
    const e = await sms.sendTemplate(ev.sms, c.phone, { ...vars, ...(ctx.smsVars || {}) }, { customerId: c.id, ...(ctx.smsMeta || {}) }); smsSent = !!(e && e.status !== 'failed' && e.status !== 'blocked');
  }
  return { push: delivered, sms: smsSent };
}

// ---------- staff ----------
const staffWith = (perm) => db.get().users.filter((u) => u.active && (!perm || require('./auth').has(require('./auth').permsOf(u), perm)));
const prefOf = (u, key) => { const ev = EV[key], p = (u.notifyPrefs || {})[key] || {}; return { push: p.push === undefined ? ev.def !== false : !!p.push, sms: !!p.sms }; };
async function toStaff(key, vars = {}, ctx = {}) {
  const ev = EV[key]; if (!ev || ev.aud !== 's') return;
  const s = db.get(), a = require('./orders').alerts();
  if (ev.alert && a[ev.alert] === false) return;
  const url = ctx.url || '/admin/#orders', users = staffWith(ev.perm), fa = text(ev, 'fa', vars), en = text(ev, 'en', vars);
  (s.notifications ||= []).push({ id: db.nextId(), at: Date.now(), key, grp: ev.grp, perm: ev.perm || '', title: { fa: fa.title, en: en.title }, body: { fa: fa.body, en: en.body }, url, readBy: [] });
  if (s.notifications.length > 300) s.notifications.splice(0, s.notifications.length - 300);
  db.save();
  const tag = ctx.tag || 'adm-' + key + (ctx.order ? '-' + ctx.order.id : '');
  await Promise.all(users.filter((u) => prefOf(u, key).push).map((u) => push.send(push.forUser(u.id), (sub) => ({ ...text(ev, sub.lang, vars), lang: sub.lang, url, tag, key, aud: 's' }), { urgency: 'high' })));
  // SMS (needs a line): the old "alert phones" list plus staff who ticked SMS for this event
  if (ev.sms && smsReady() && cfg().smsMode !== 'off') {
    const phones = new Set([...(a.phones || []), ...users.filter((u) => prefOf(u, key).sms && u.phone).map((u) => u.phone)].map((p) => sms.normPhone(p)).filter(Boolean));
    for (const ph of phones) await sms.sendTemplate(ev.sms, ph, vars, { type: key });
  }
}
// fire-and-forget helpers used all over the code base
const customer = (key, c, vars, ctx) => fire(toCustomer(key, c, vars, ctx));
const staff = (key, vars, ctx) => fire(toStaff(key, vars, ctx));

// ---------- inbox (staff) ----------
function inboxFor(user, perms) {
  const A = require('./auth');
  return (db.get().notifications || []).filter((n) => !n.perm || A.has(perms, n.perm)).sort((x, y) => y.at - x.at).slice(0, 100)
    .map((n) => ({ id: n.id, at: n.at, key: n.key, grp: n.grp, title: n.title, body: n.body, url: n.url, read: (n.readBy || []).includes(user.id) }));
}
function markRead(user, perms, ids) {
  const A = require('./auth'); let n = 0, all = ids === 'all', set = new Set(Array.isArray(ids) ? ids.map(Number) : []);
  for (const x of db.get().notifications || []) {
    if (x.perm && !A.has(perms, x.perm)) continue;
    if ((all || set.has(x.id)) && !(x.readBy ||= []).includes(user.id)) { x.readBy.push(user.id); n++; }
  }
  if (n) db.save(); return n;
}
const catalog = (aud) => Object.entries(EV).filter(([, e]) => e.aud === aud).map(([key, e]) => ({ key, grp: e.grp, pri: e.pri, perm: e.perm || '', hasSms: !!e.sms, def: e.def !== false, label: { fa: e.fa.t.replace(/\s*\{\w+\}/g, '').trim() || e.fa.t, en: e.en.t.replace(/\s*\{\w+\}/g, '').trim() || e.en.t } }));

module.exports = { EV, GROUPS, cfg, smsReady, toCustomer, toStaff, customer, staff, inboxFor, markRead, catalog, prefOf, orderUrl, text, quiet, base };
