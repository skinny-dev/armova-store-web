// Staff notifications: push subscriptions of admin devices, the in-admin inbox (bell), per-person preferences, SMS mode.
const db = require('../lib/db');
const A = require('../lib/auth');
const push = require('../lib/push');
const N = require('../lib/notify');

module.exports = function (admin) {
  const own = (req) => (x) => x.aud === 's' && x.userId === req.user.id;
  admin.get('/push/key', (req, res) => res.json({ key: push.publicKey() }));
  admin.post('/push/subscribe', (req, res) => {
    const r = push.subscribe((req.body || {}).subscription, { aud: 's', userId: req.user.id }, { lang: (req.body || {}).lang, ua: req.headers['user-agent'] });
    r ? res.json({ ok: true }) : res.status(400).json({ error: 'bad_subscription' });
  });
  admin.post('/push/unsubscribe', (req, res) => res.json({ ok: true, removed: push.unsubscribe(String((req.body || {}).endpoint || ''), own(req)) }));

  admin.get('/notifications', (req, res) => {
    const items = N.inboxFor(req.user, req.perms), c = N.cfg();
    const mine = N.catalog('s').filter((e) => !e.perm || A.has(req.perms, e.perm)).map((e) => ({ ...e, ...N.prefOf(req.user, e.key) }));
    res.json({ items, unread: items.filter((n) => !n.read).length, events: mine, groups: N.GROUPS, devices: push.forUser(req.user.id).length,
      channels: { smsReady: N.smsReady(), smsMode: c.smsMode, quietFrom: c.quietFrom, quietTo: c.quietTo, canEdit: A.has(req.perms, 'settings.manage') }, phone: req.user.phone || '' });
  });
  admin.get('/notifications/unread', (req, res) => res.json({ unread: N.inboxFor(req.user, req.perms).filter((n) => !n.read).length }));
  admin.post('/notifications/read', (req, res) => res.json({ ok: true, marked: N.markRead(req.user, req.perms, (req.body || {}).ids === 'all' ? 'all' : (req.body || {}).ids) }));
  admin.put('/notifications/prefs', (req, res) => {
    const b = (req.body || {}).prefs || {}, out = req.user.notifyPrefs || {};
    for (const e of N.catalog('s')) if (b[e.key] && typeof b[e.key] === 'object') out[e.key] = { push: !!b[e.key].push, sms: !!b[e.key].sms };
    req.user.notifyPrefs = out; db.save(); res.json({ ok: true });
  });
  admin.put('/notifications/channels', A.can('settings.manage'), (req, res) => {
    const b = req.body || {}, s = db.get().settings, cur = N.cfg();
    if (!['off', 'fallback', 'always'].includes(b.smsMode)) return res.status(400).json({ error: 'bad_mode' });
    const h = (v, d) => { const n = Math.floor(Number(v)); return n >= 0 && n <= 23 ? n : d; };
    s.notify = { smsMode: b.smsMode, quietFrom: h(b.quietFrom, cur.quietFrom), quietTo: h(b.quietTo, cur.quietTo) }; db.save(); res.json({ ok: true });
  });
  // a test message to this person's own devices
  admin.post('/notifications/test', async (req, res) => {
    const subs = push.forUser(req.user.id); if (!subs.length) return res.status(409).json({ error: 'no_device' });
    const ok = await push.send(subs, (sub) => (sub.lang === 'en' ? { title: 'Armova', body: 'Test notification: it works.' } : { title: 'آرمووا', body: 'اعلان آزمایشی: همه‌چیز درست کار می‌کند.' }) , {});
    res.json({ ok: ok > 0, delivered: ok, devices: subs.length });
  });
};
