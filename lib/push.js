// Web Push (VAPID). Subscriptions live in db.pushSubs: { id, endpoint, p256dh, auth, aud: 'c' (customer) | 's' (staff), customerId, userId, lang, at, lastOk }.
// VAPID keys: env VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, otherwise generated once and kept in settings (so they survive restarts and deploys).
const webpush = require('web-push');
const db = require('./db');

// Only real push services are ever contacted (the endpoint comes from the browser, so it must not be an arbitrary URL).
const PUSH_HOST = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|mozaws\.net|notify\.windows\.com|push\.apple\.com|push\.mozilla\.com)\//i;

let ready = false;
function keys() {
  const e = process.env;
  if (e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY) return { publicKey: e.VAPID_PUBLIC_KEY.trim(), privateKey: e.VAPID_PRIVATE_KEY.trim() };
  const s = db.get().settings; if (!s.vapid || !s.vapid.publicKey) { s.vapid = webpush.generateVAPIDKeys(); db.save(); }
  return s.vapid;
}
function init() {
  if (ready) return;
  const k = keys(), pub = String(process.env.PUBLIC_URL || (db.get().settings || {}).publicUrl || '').replace(/\/$/, '');
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || (/^https:\/\//.test(pub) ? pub : 'https://armovaa.ir'), k.publicKey, k.privateKey);
  ready = true;
}
const publicKey = () => keys().publicKey;

const clip = (v, n) => String(v || '').slice(0, n);
// Save (or re-bind) one browser subscription. owner: { aud: 'c', customerId } or { aud: 's', userId }.
function subscribe(sub, owner, meta = {}) {
  const ep = sub && String(sub.endpoint || ''), k = (sub && sub.keys) || {};
  if (!PUSH_HOST.test(ep) || ep.length > 700 || !k.p256dh || !k.auth || String(k.p256dh).length > 200 || String(k.auth).length > 100) return null;
  const s = db.get(); s.pushSubs ||= [];
  let r = s.pushSubs.find((x) => x.endpoint === ep);
  if (!r) { r = { id: db.nextId(), endpoint: ep, at: Date.now() }; s.pushSubs.push(r); }
  Object.assign(r, { p256dh: clip(k.p256dh, 200), auth: clip(k.auth, 100), aud: owner.aud, customerId: owner.customerId || 0, userId: owner.userId || 0, lang: meta.lang === 'en' ? 'en' : 'fa', ua: clip(meta.ua, 160), updatedAt: Date.now() });
  const mine = s.pushSubs.filter((x) => x.aud === r.aud && (r.aud === 'c' ? x.customerId === r.customerId : x.userId === r.userId));
  if (mine.length > 8) { const drop = new Set(mine.sort((a, b) => a.updatedAt - b.updatedAt).slice(0, mine.length - 8).map((x) => x.id)); s.pushSubs = s.pushSubs.filter((x) => !drop.has(x.id)); } // a person never needs more than a few devices
  db.save(); return r;
}
function unsubscribe(endpoint, match) {
  const s = db.get(), n = (s.pushSubs || []).length;
  s.pushSubs = (s.pushSubs || []).filter((x) => !(x.endpoint === endpoint && (!match || match(x))));
  if (s.pushSubs.length !== n) db.save(); return n - s.pushSubs.length;
}
const forCustomer = (id) => (db.get().pushSubs || []).filter((x) => x.aud === 'c' && x.customerId === id);
const forUser = (id) => (db.get().pushSubs || []).filter((x) => x.aud === 's' && x.userId === id);

// payload(sub) -> { title, body, url, tag, ... } so every device gets its own language. Returns the number of devices that accepted it.
async function send(subs, payload, { urgency = 'normal', ttl = 86400 } = {}) {
  if (!subs.length) return 0;
  init(); let ok = 0, gone = [];
  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(typeof payload === 'function' ? payload(sub) : payload), { TTL: ttl, urgency, timeout: 10000 });
      sub.lastOk = Date.now(); ok++;
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) gone.push(sub.id); // the browser dropped the subscription
      else console.error('[push]', (e && (e.statusCode || e.code)) || '', String((e && e.body) || (e && e.message) || e).slice(0, 120));
    }
  }));
  if (gone.length) { const g = new Set(gone); db.get().pushSubs = db.get().pushSubs.filter((x) => !g.has(x.id)); }
  if (ok || gone.length) db.save();
  return ok;
}
module.exports = { publicKey, subscribe, unsubscribe, forCustomer, forUser, send, PUSH_HOST };
