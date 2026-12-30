// SMS via api.ir (default) or Kavenegar + message templates + customer helpers.
// Without an API key everything runs in "dev mode": messages are logged to the console and the SMS log, never sent.
const crypto = require('crypto');
const db = require('./db');
const A = require('./auth');

// ---------- phone ----------
const DIGITS = { '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9, '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9 };
function normPhone(v) {
  let d = String(v || '').replace(/[۰-۹٠-٩]/g, (c) => DIGITS[c]).replace(/\D/g, '');
  if (d.startsWith('0098')) d = '0' + d.slice(4); else if (d.startsWith('98') && d.length === 12) d = '0' + d.slice(2); else if (d.length === 10 && d.startsWith('9')) d = '0' + d;
  return /^09\d{9}$/.test(d) ? d : '';
}

// ---------- config ----------
// Providers: 'apiir' (https://api.ir — default) or 'kavenegar'. Keys live in Settings (or env: APIIR_TOKEN / KAVENEGAR_API_KEY).
const DEMO_SENDER = '0018018949161'; // Kavenegar's public demo line; used only while no sender is set in Settings
const cleanToken = (v) => String(v || '').trim().replace(/^Bearer\s+/i, '');
function config() {
  const s = (db.get().settings || {}).sms || {};
  const provider = process.env.SMS_PROVIDER || s.provider || 'apiir';
  const envKey = provider === 'apiir' ? process.env.APIIR_TOKEN : process.env.KAVENEGAR_API_KEY;
  const own = provider === 'apiir' ? s.apiirToken : (s.kavenegarKey || s.apiKey); // legacy flat apiKey was Kavenegar's
  return { provider, apiKey: cleanToken(envKey || own), sender: process.env.KAVENEGAR_SENDER || s.sender || (provider === 'kavenegar' ? DEMO_SENDER : ''),
    otpTemplate: provider === 'apiir' ? String(s.apiirOtpTemplate ?? '1') : (s.otpTemplate || ''), enabled: s.enabled !== false, fromEnv: !!envKey };
}
const configured = () => { const c = config(); return !!(c.apiKey && c.enabled); };
// Iranian service lines (9982...) may only carry service messages: the line owner signed that no advertising is sent on it.
const isServiceLine = (c) => c.provider === 'kavenegar' && /^(\+?98)?9982/.test(c.sender);
const isPromo = (meta) => !!meta.campaignId || meta.type === 'campaign' || DEFAULT_TEMPLATES.some((t) => t.key === meta.type && t.group === 'marketing');

// ---------- templates ----------
// priority: essential | recommended | conditional | optional | marketing | admin (also decides the default on/off state)
const T = (key, group, priority, fa, en, when, text, vars) => ({ key, group, priority, label: { fa, en }, when, text, vars, enabled: ['essential', 'recommended', 'admin'].includes(priority) });
const W = (fa, en) => ({ fa, en });
const O = ['name', 'orderId', 'store'];
const DEFAULT_TEMPLATES = [
  T('otp', 'system', 'essential', 'کد ورود (OTP)', 'Login code (OTP)', W('هنگام ورود با پیامک', 'When someone logs in by SMS'), 'کد ورود شما به {store}: {code}\nاین کد را به کسی ندهید.', ['code', 'store']),
  T('welcome', 'system', 'optional', 'خوش‌آمدگویی', 'Welcome', W('بعد از اولین ورود مشتری', 'After a customer first logs in'), '{name} عزیز، به {store} خوش آمدید.', ['name', 'store']),
  T('order_new', 'order', 'essential', 'ثبت سفارش', 'Order placed', W('وقتی سفارش ثبت می‌شود', 'When an order is placed'), '{name} عزیز، سفارش شما با شماره {orderId} ثبت شد.\nمبلغ: {total} تومان\n{store}', [...O, 'total']),
  T('order_confirmed', 'order', 'essential', 'تایید سفارش', 'Order confirmed', W('وضعیت سفارش: تایید شد', 'Order status: confirmed'), '{name} عزیز، سفارش {orderId} تایید شد.\n{store}', O),
  T('order_processing', 'order', 'recommended', 'در حال پردازش', 'Order processing', W('وضعیت سفارش: در حال پردازش', 'Order status: processing'), '{name} عزیز، سفارش {orderId} در حال آماده‌سازی است.\n{store}', O),
  T('order_cancelled', 'order', 'essential', 'لغو سفارش', 'Order cancelled', W('وضعیت سفارش: لغو شد', 'Order status: cancelled'), '{name} عزیز، سفارش {orderId} لغو شد. برای اطلاعات بیشتر با ما تماس بگیرید.\n{store}', O),
  T('payment_success', 'payment', 'essential', 'پرداخت موفق', 'Payment successful', W('وضعیت پرداخت: پرداخت شد', 'Payment status: paid'), '{name} عزیز، پرداخت سفارش {orderId} به مبلغ {total} تومان با موفقیت انجام شد.\n{store}', [...O, 'total']),
  T('payment_failed', 'payment', 'essential', 'پرداخت ناموفق / ناتمام', 'Payment failed / incomplete', W('وضعیت پرداخت: ناموفق', 'Payment status: failed'), '{name} عزیز، پرداخت سفارش {orderId} کامل نشد. لطفا دوباره تلاش کنید یا با ما تماس بگیرید.\n{store}', O),
  T('refund_processed', 'payment', 'essential', 'بازگشت وجه انجام شد', 'Refund processed', W('وضعیت پرداخت: بازپرداخت شد', 'Payment status: refunded'), '{name} عزیز، مبلغ {total} تومان سفارش {orderId} به شما بازگردانده شد.\n{store}', [...O, 'total']),
  T('refund_failed', 'payment', 'recommended', 'بازگشت وجه ناموفق', 'Refund failed', W('وضعیت پرداخت: بازپرداخت ناموفق', 'Payment status: refund failed'), '{name} عزیز، بازگشت وجه سفارش {orderId} با مشکل روبرو شد. لطفا با ما تماس بگیرید.\n{store}', O),
  T('order_shipped', 'shipping', 'essential', 'ارسال سفارش', 'Order shipped', W('وضعیت سفارش: ارسال شد', 'Order status: shipped'), '{name} عزیز، سفارش {orderId} ارسال شد.\nکد رهگیری: {tracking}\n{store}', [...O, 'tracking']),
  T('tracking_available', 'shipping', 'essential', 'کد رهگیری', 'Tracking code available', W('وقتی کد رهگیری بعد از ارسال ثبت می‌شود', 'When a tracking code is added after shipping'), '{name} عزیز، کد رهگیری سفارش {orderId}: {tracking}\n{store}', [...O, 'tracking']),
  T('out_for_delivery', 'shipping', 'recommended', 'در مسیر تحویل', 'Out for delivery', W('وضعیت سفارش: در مسیر تحویل', 'Order status: out for delivery'), '{name} عزیز، سفارش {orderId} امروز تحویل داده می‌شود.\n{store}', O),
  T('order_delivered', 'shipping', 'recommended', 'تحویل سفارش', 'Order delivered', W('وضعیت سفارش: تحویل شد', 'Order status: delivered'), '{name} عزیز، سفارش {orderId} تحویل داده شد. از خرید شما سپاسگزاریم.\n{store}', O),
  T('ready_pickup', 'shipping', 'conditional', 'آماده تحویل حضوری', 'Ready for pickup', W('وضعیت سفارش: آماده تحویل حضوری', 'Order status: ready for pickup'), '{name} عزیز، سفارش {orderId} آماده تحویل حضوری است.\n{store}', O),
  T('shipping_delayed', 'shipping', 'recommended', 'تاخیر در ارسال', 'Shipping delayed', W('با دکمه «اطلاع تاخیر» در صفحه سفارش', 'With the "Notify delay" button on the order'), '{name} عزیز، ارسال سفارش {orderId} با تاخیر مواجه شده است. بابت این موضوع پوزش می‌خواهیم.\n{store}', O),
  T('return_requested', 'returns', 'recommended', 'ثبت درخواست مرجوعی', 'Return request submitted', W('وقتی درخواست مرجوعی ثبت می‌شود', 'When a return request is submitted'), '{name} عزیز، درخواست مرجوعی سفارش {orderId} ثبت شد و بررسی می‌شود.\n{store}', O),
  T('return_approved', 'returns', 'recommended', 'تایید مرجوعی / تعویض', 'Return / exchange approved', W('وضعیت سفارش: مرجوعی تایید شد', 'Order status: return approved'), '{name} عزیز، درخواست مرجوعی سفارش {orderId} تایید شد.\n{store}', O),
  T('return_rejected', 'returns', 'recommended', 'رد مرجوعی / تعویض', 'Return / exchange rejected', W('وضعیت سفارش: مرجوعی رد شد', 'Order status: return rejected'), '{name} عزیز، درخواست مرجوعی سفارش {orderId} تایید نشد. برای توضیح بیشتر با ما تماس بگیرید.\n{store}', O),
  T('back_in_stock', 'marketing', 'optional', 'موجود شدن محصول', 'Back in stock', W('وقتی محصولِ ناموجود دوباره موجود می‌شود', 'When a sold-out product is restocked'), '{name} عزیز، {product} (سایز {size}) دوباره موجود شد.\n{link}', ['name', 'product', 'size', 'link']),
  T('abandoned_cart', 'marketing', 'marketing', 'یادآوری سبد رها شده', 'Abandoned cart reminder', W('چند ساعت بعد از رها شدن سبد خرید (فقط مشتریان با رضایت بازاریابی)', 'Some hours after a cart is abandoned (marketing-consented customers only)'), '{name} عزیز، چند محصول در سبد خرید شما منتظر شماست.\n{link}', ['name', 'link']),
  T('promo', 'marketing', 'marketing', 'کمپین تخفیف / تبلیغاتی', 'Discount or promotional campaign', W('متن پیش‌فرض کمپین‌ها در بخش ارسال پیام', 'Default text for campaigns in the CRM'), '{name} عزیز، تخفیف ویژه {store}!\n{link}', ['name', 'store', 'link']),
  T('coupon_expiring', 'marketing', 'marketing', 'انقضای کد تخفیف', 'Coupon expiring', W('با دکمه «یادآوری» در صفحه تخفیف‌ها', 'With the "Remind" button on a coupon'), '{name} عزیز، کد تخفیف {code} ({discount}) تا {endsAt} معتبر است.\n{link}', ['name', 'code', 'discount', 'endsAt', 'link']),
  T('review_request', 'marketing', 'optional', 'درخواست نظر', 'Review / feedback request', W('چند روز بعد از تحویل سفارش', 'Some days after an order is delivered'), '{name} عزیز، از خرید شما سپاسگزاریم. نظر شما درباره سفارش {orderId} برای ما ارزشمند است.\n{link}', [...O, 'link']),
  T('admin_new_order', 'admin', 'admin', 'سفارش جدید (مدیر)', 'New order (admin)', W('وقتی سفارش جدید ثبت می‌شود', 'When a new order is placed'), 'سفارش جدید {orderId} از {customer} به مبلغ {total} تومان.', ['orderId', 'customer', 'total']),
  T('admin_low_stock', 'admin', 'admin', 'هشدار موجودی کم (مدیر)', 'Low stock (admin)', W('وقتی موجودی یک سایز از حد مجاز کمتر شود', 'When a size drops below the threshold'), 'موجودی کم: {product} سایز {size} فقط {stock} عدد.', ['product', 'size', 'stock']),
  T('admin_high_value', 'admin', 'admin', 'سفارش پرمبلغ یا مشکوک (مدیر)', 'High-value / suspicious order (admin)', W('سفارش بالاتر از سقف، تعداد زیاد یا سفارش‌های پشت‌سرهم از یک شماره', 'Order above the limit, big quantity or repeated orders from one number'), 'هشدار: سفارش {orderId} ({reason}) از {customer} به مبلغ {total} تومان.', ['orderId', 'customer', 'total', 'reason']),
];
function templates() {
  const s = db.get();
  let dirty = false;
  for (const d of DEFAULT_TEMPLATES) {
    const cur = s.templates.find((x) => x.key === d.key);
    if (!cur) { s.templates.push(JSON.parse(JSON.stringify(d))); dirty = true; }
    else if (JSON.stringify([cur.label, cur.when, cur.priority, cur.vars, cur.group]) !== JSON.stringify([d.label, d.when, d.priority, d.vars, d.group])) { Object.assign(cur, { label: d.label, when: d.when, priority: d.priority, vars: d.vars, group: d.group }); dirty = true; }
  }
  const keys = new Set(DEFAULT_TEMPLATES.map((d) => d.key));
  const before = s.templates.length; s.templates = s.templates.filter((x) => keys.has(x.key)); if (s.templates.length !== before) dirty = true;
  s.templates.sort((x, y) => DEFAULT_TEMPLATES.findIndex((d) => d.key === x.key) - DEFAULT_TEMPLATES.findIndex((d) => d.key === y.key));
  if (dirty) db.save();
  return s.templates;
}
const storeName = () => ((db.get().settings || {}).storeName || 'آرمووا');
function render(text, vars = {}) {
  const val = (k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k]));
  return String(text || '').split('\n')
    .filter((line) => { const ks = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]); return !ks.length || ks.every((k) => val(k) !== ''); }) // drop lines whose variables are empty
    .map((line) => line.replace(/\{(\w+)\}/g, (_, k) => val(k)).trimEnd()).join('\n').trim();
}

// ---------- log ----------
function log(entry) {
  const s = db.get(), e = { id: db.nextId(), at: Date.now(), ...entry };
  s.smsLog.push(e); if (s.smsLog.length > 3000) s.smsLog.splice(0, s.smsLog.length - 3000);
  db.save(); return e;
}

// ---------- providers ----------
async function kavenegar(endpoint, params, all = false) {
  const c = config();
  const r = await fetch(`https://api.kavenegar.com/v1/${encodeURIComponent(c.apiKey)}/${endpoint}.json`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(12000),
  });
  const j = await r.json().catch(() => ({}));
  const st = j.return && j.return.status;
  if (st !== 200) throw new Error(`kavenegar ${st || r.status}: ${(j.return && j.return.message) || 'error'}`);
  return all ? [].concat(j.entries || []) : j.entries && (Array.isArray(j.entries) ? j.entries[0] : j.entries);
}
// api.ir: POST https://s.api.ir/api/sw1/<SendSms|SmsOTP>, Bearer token, JSON in/out { success, code, message, data }.
async function apiir(endpoint, body) {
  const c = config();
  const r = await fetch(`https://s.api.ir/api/sw1/${endpoint}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.apiKey}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(12000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw new Error(`api.ir ${j.code || r.status}: ${j.message || 'error'}`);
  return j;
}
const errText = (err) => String((err && err.message) || err).slice(0, 200);

// Send a plain SMS. meta: { type, customerId, campaignId, by }
async function send(to, text, meta = {}) {
  const phone = normPhone(to);
  if (!phone) return log({ to: String(to || ''), text, status: 'failed', error: 'invalid_phone', ...meta });
  const c = config();
  if (!c.apiKey || !c.enabled) {
    console.log(`[SMS dev → ${phone}] ${text.replace(/\n/g, ' | ')}`);
    return log({ to: phone, text, status: 'dev', ...meta });
  }
  if (isServiceLine(c) && isPromo(meta)) return log({ to: phone, text, status: 'blocked', error: 'promo_on_service_line', ...meta });
  try {
    let providerId;
    if (c.provider === 'apiir') providerId = (await apiir('SendSms', { message: text, mobiles: [phone] })).data;
    else { const p = { receptor: phone, message: text }; if (c.sender) p.sender = c.sender; const e = await kavenegar('sms/send', p); providerId = e && e.messageid; }
    return log({ to: phone, text, status: 'sent', providerId, provider: c.provider, ...meta });
  } catch (err) { return log({ to: phone, text, status: 'failed', error: errText(err), provider: c.provider, ...meta }); }
}

// Send a template-based message (checks the template is enabled).
// Kavenegar: when the template has a Kavenegar template name (registered in their panel), it goes out through verify/lookup (no sender line needed);
// the variables listed in kvTokens fill %token, %token2, %token3, %token10, %token20 in that order. Otherwise it is a normal SMS.
const KV_SLOTS = ['token', 'token2', 'token3', 'token10', 'token20'];
function kvParams(t, phone, vars) {
  const p = { receptor: phone, template: t.kvTemplate }, names = (t.kvTokens && t.kvTokens.length ? t.kvTokens : t.vars).slice(0, KV_SLOTS.length);
  names.forEach((n, i) => {
    const v = String(vars[n] === undefined || vars[n] === null ? '' : vars[n]).replace(/\s+/g, i < 3 ? '_' : ' ').trim(); // token/2/3 may not contain spaces
    p[KV_SLOTS[i]] = v || '-';
  });
  return p;
}
async function sendTemplate(key, to, vars = {}, meta = {}, { force = false } = {}) {
  const t = templates().find((x) => x.key === key);
  if (!t || (!t.enabled && !force)) return null;
  const all = { store: storeName(), ...vars }, text = render(t.text, all), c = config(), phone = normPhone(to);
  if (phone && t.kvTemplate && c.provider === 'kavenegar' && c.apiKey && c.enabled && !(isServiceLine(c) && isPromo({ type: key, ...meta }))) {
    try {
      const e = await kavenegar('verify/lookup', kvParams(t, phone, all));
      return log({ to: phone, text, status: 'sent', providerId: e && e.messageid, provider: 'kavenegar', via: 'lookup', type: key, ...meta });
    } catch (err) { return log({ to: phone, text, status: 'failed', error: errText(err), provider: 'kavenegar', via: 'lookup', type: key, ...meta }); }
  }
  return send(to, text, { type: key, ...meta });
}

// ---------- Kavenegar delivery reports + account ----------
// sms/status codes: 1 queued, 2 scheduled, 4/5 sent to the operator, 6 failed, 10 delivered, 11 not delivered, 13 cancelled, 14 blocked, 100 unknown id
const KV_STATUS = { 1: 'queued', 2: 'queued', 4: 'transit', 5: 'transit', 6: 'failed', 10: 'delivered', 11: 'undelivered', 13: 'failed', 14: 'failed', 100: 'unknown' };
const FINAL = new Set(['delivered', 'undelivered', 'failed']);
async function refreshDelivery() {
  const c = config(); if (c.provider !== 'kavenegar' || !c.apiKey) return { checked: 0, updated: 0, provider: c.provider };
  const todo = db.get().smsLog.filter((m) => m.provider === 'kavenegar' && m.providerId && m.status === 'sent' && Date.now() - m.at < 72 * 3600e3 && !(m.delivery && FINAL.has(m.delivery.state)));
  let updated = 0;
  for (let i = 0; i < todo.length; i += 100) {
    const batch = todo.slice(i, i + 100), byId = new Map(batch.map((m) => [String(m.providerId), m]));
    const rows = await kavenegar('sms/status', { messageid: [...byId.keys()].join(',') }, true);
    for (const r of rows) {
      const m = byId.get(String(r.messageid)); if (!m) continue;
      const d = { state: KV_STATUS[r.status] || 'transit', code: r.status, text: r.statustext || '', at: Date.now() };
      if (!m.delivery || m.delivery.code !== d.code) { m.delivery = d; updated++; }
    }
  }
  if (updated) db.save();
  return { checked: todo.length, updated, provider: 'kavenegar' };
}
async function balance() {
  const c = config(); if (c.provider !== 'kavenegar' || !c.apiKey) return null;
  const e = await kavenegar('account/info', {});
  return e ? { credit: Number(e.remaincredit) || 0, expires: e.expiredate ? e.expiredate * 1000 : 0, type: e.type || '' } : null;
}
// per-state counts for a set of log entries (campaign report)
function breakdown(list) {
  const r = { total: list.length, delivered: 0, undelivered: 0, failed: 0, pending: 0, dev: 0 };
  for (const m of list) {
    if (m.status === 'blocked') r.blocked = (r.blocked || 0) + 1;
    else if (m.status === 'failed') r.failed++;
    else if (m.status === 'dev') r.dev++;
    else if (m.delivery && m.delivery.state === 'delivered') r.delivered++;
    else if (m.delivery && (m.delivery.state === 'undelivered' || m.delivery.state === 'failed')) r.undelivered++;
    else r.pending++;
  }
  return r;
}

// OTP. api.ir: the dedicated SmsOTP line (template 0-4, default 1 = login code); if that fails the code is sent as a normal SMS
// using the editable "otp" template so logins keep working. Kavenegar: verify/lookup when a template is set, else a normal SMS.
async function sendOtp(phone, code, meta = {}) {
  const c = config();
  if (c.apiKey && c.enabled && c.provider === 'apiir') {
    const body = { code: String(code), mobile: phone, template: Number(c.otpTemplate) >= 0 && c.otpTemplate !== '' ? Number(c.otpTemplate) : 1 };
    try {
      try { await apiir('SmsOTP', body); }
      catch (e1) { if (!/fetch failed|timeout|aborted|ECONN|ETIMEDOUT|ENOTFOUND/i.test(String(e1.message || e1))) throw e1; await new Promise((r) => setTimeout(r, 800)); await apiir('SmsOTP', body); } // one retry on network errors
      return log({ to: phone, text: '[OTP]', status: 'sent', type: 'otp', provider: 'apiir', ...meta });
    } catch (err) { log({ to: phone, text: '[OTP line failed — sending as a normal SMS]', status: 'failed', error: errText(err), type: 'otp', provider: 'apiir', ...meta }); }
  } else if (c.apiKey && c.enabled && c.provider === 'kavenegar' && c.otpTemplate) {
    try {
      await kavenegar('verify/lookup', { receptor: phone, token: code, template: c.otpTemplate });
      return log({ to: phone, text: '[OTP]', status: 'sent', type: 'otp', provider: 'kavenegar', ...meta });
    } catch (err) { return log({ to: phone, text: '[OTP]', status: 'failed', error: errText(err), type: 'otp', provider: 'kavenegar', ...meta }); }
  }
  const e = await sendTemplate('otp', phone, { code }, meta);
  if (e && e.status === 'dev') console.log(`[OTP dev] ${phone} → ${code}`);
  return e || send(phone, `${code}`, { type: 'otp', ...meta });
}

// ---------- OTP codes (in memory) ----------
const otps = new Map();
const hashCode = (phone, code) => crypto.createHmac('sha256', A.sign('otp')).update(phone + ':' + code).digest('hex');
const failReason = (msg) => (/403|trust level|not allowed/i.test(msg || '') ? 'not_allowed' : /fetch failed|timeout|aborted|ECONN|ETIMEDOUT|ENOTFOUND/i.test(msg || '') ? 'network' : /401/.test(msg || '') ? 'bad_token' : 'provider');
async function requestOtp(phone, purpose) {
  const now = Date.now(), k = purpose + ':' + phone, o = otps.get(k) || { sent: [] };
  o.sent = o.sent.filter((t) => now - t < 3600e3);
  if (o.last && now - o.last < 60e3) return { error: 'wait', retryIn: Math.ceil((60e3 - (now - o.last)) / 1000) };
  if (o.sent.length >= 5) return { error: 'too_many' };
  const code = String(crypto.randomInt(100000, 1000000));
  Object.assign(o, { hash: hashCode(phone, code), exp: now + 120e3, tries: 0, last: now }); o.sent.push(now); otps.set(k, o);
  const e = await sendOtp(phone, code);
  if (e && e.status === 'failed') return { error: 'sms_failed', reason: failReason(e.error), devCode: code }; // code stays valid so a local owner can still log in (see otpReply)
  const dev = !!(e && e.status === 'dev');
  return { ok: true, dev, expiresIn: 120, ...(dev ? { devCode: code } : {}) };
}
function verifyOtp(phone, purpose, code) {
  const k = purpose + ':' + phone, o = otps.get(k);
  if (!o || o.exp < Date.now()) return false;
  if (++o.tries > 5) { otps.delete(k); return false; }
  const ok = A.safeEq(hashCode(phone, String(code || '').replace(/[۰-۹٠-٩]/g, (c) => DIGITS[c]).trim()), o.hash);
  if (ok) otps.delete(k);
  return ok;
}

// Dev mode only (no API key): the code may be shown on screen, but only to requests coming from this machine.
const isLocal = (req) => ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.ip) && !req.headers['x-forwarded-for'];
const exposeDev = (req, r) => {  if (r && r.devCode && !isLocal(req)) { const { devCode, ...rest } = r; return rest; } return r; };

// HTTP reply for an OTP request. If the SMS could not be delivered, the code is only shown to requests from this machine
// (never in production), so a local owner is not locked out while the provider account is being sorted out.
function otpReply(req, r) {
  if (r.error === 'sms_failed') {
    if (isLocal(req) && process.env.NODE_ENV !== 'production') return [200, { ok: true, smsFailed: true, reason: r.reason, expiresIn: 120, devCode: r.devCode }];
    return [502, { error: 'sms_failed', reason: r.reason }];
  }
  if (r.error) return [429, r];
  return [200, exposeDev(req, r)];
}
// Most recent delivery failure in the last 24h (shown on the Settings page).
const lastFailure = () => { const s = db.get().smsLog; for (let i = s.length - 1; i >= 0; i--) { if (Date.now() - s[i].at > 864e5) break; if (s[i].status === 'failed' && s[i].error && s[i].error !== 'invalid_phone') return { at: s[i].at, error: s[i].error, reason: failReason(s[i].error) }; } return null; };

// ---------- customers ----------
function findCustomer(phone) { return db.get().customers.find((c) => c.phone === phone); }
function upsertCustomer(phone, patch = {}, { verified = false } = {}) {
  const s = db.get(); let c = findCustomer(phone), created = false;
  if (!c) { c = { id: db.nextId(), phone, name: '', address: '', tags: [], notes: '', marketingOptIn: false, verified: false, createdAt: Date.now(), lastLoginAt: 0 }; s.customers.push(c); created = true; }
  for (const [k, v] of Object.entries(patch)) if (v !== undefined && v !== '' && v !== null) c[k] = v;
  if (verified) c.verified = true;
  db.save(); return { customer: c, created };
}
function ordersOf(c) { return db.get().orders.filter((o) => o.customerId === c.id || normPhone(o.customer && o.customer.phone) === c.phone); }
function statsOf(c) {
  const os = ordersOf(c), live = os.filter((o) => o.status !== 'cancelled' && o.status !== 'returned');
  return { orders: os.length, spent: live.reduce((a, o) => a + (o.total || 0), 0), lastOrderAt: os.reduce((a, o) => Math.max(a, o.createdAt), 0) };
}
// Create customers for orders placed before the CRM existed.
function syncCustomersFromOrders() {
  let n = 0;
  for (const o of db.get().orders) {
    const phone = normPhone(o.customer && o.customer.phone); if (!phone) continue;
    const { customer, created } = upsertCustomer(phone, { name: o.customer.name, address: o.customer.address });
    if (!o.customerId) o.customerId = customer.id;
    if (created) n++;
  }
  if (n) db.save();
  return n;
}

module.exports = { refreshDelivery, balance, breakdown, otpReply, lastFailure, exposeDev, apiir, normPhone, config, configured, templates, render, storeName, log, send, sendTemplate, sendOtp, requestOtp, verifyOtp, findCustomer, upsertCustomer, ordersOf, statsOf, syncCustomersFromOrders, DEFAULT_TEMPLATES };
