/* Browser side of Web Push, shared by the shop and the admin: window.ArmovaPush */
(function () {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const toKey = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  // Our worker lives on its own scope, because Kavenegar's push worker owns "/". A scope only limits which pages a
  // worker controls; push messages and notification taps reach it anyway, and it has its own subscription.
  const SCOPE = '/armova-push/';
  const current = async () => { const r = await navigator.serviceWorker.getRegistration(SCOPE); return r && r.scope.endsWith(SCOPE) ? r : null; };
  // serviceWorker.ready would answer for the worker on "/", so wait for our own to become active
  async function registration() {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: SCOPE }), w = reg.installing || reg.waiting;
    if (!reg.active && w) await new Promise((done, fail) => w.addEventListener('statechange', () => { if (w.state === 'activated') done(); else if (w.state === 'redundant') fail(new Error('sw_redundant')); }));
    return reg;
  }

  // 'unsupported' | 'install' (iPhone: add to the Home Screen first) | 'denied' | 'off' | 'on'
  async function state() {
    if (ios && !standalone) return 'install';
    if (!supported) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    try { const r = await current(), s = r && (await r.pushManager.getSubscription()); return s && Notification.permission === 'granted' ? 'on' : 'off'; } catch { return 'off'; }
  }
  // Ask for permission (must be called from a tap), subscribe and hand the subscription to the server.
  async function enable(keyUrl, subUrl, extra) {
    if (!supported) return 'unsupported';
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
    const reg = await registration(), key = (await (await fetch(keyUrl)).json()).key;
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options && sub.options.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== key) { await sub.unsubscribe(); sub = null; } // server keys changed
    sub = sub || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) }));
    const r = await post(subUrl, { subscription: sub.toJSON(), ...(extra || {}) });
    if (!r.ok) throw new Error('subscribe_' + r.status);
    return 'on';
  }
  // Re-send the current subscription (keeps it attached to whoever is logged in now, and refreshes the language).
  async function sync(subUrl, extra) {
    if (!supported || Notification.permission !== 'granted') return;
    const reg = await current(), sub = reg && (await reg.pushManager.getSubscription());
    if (sub) await post(subUrl, { subscription: sub.toJSON(), ...(extra || {}) });
  }
  async function disable(unsubUrl) {
    const reg = await current(), sub = reg && (await reg.pushManager.getSubscription());
    if (sub) { await post(unsubUrl, { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
    return 'off';
  }
  window.ArmovaPush = { supported, ios, standalone, state, enable, sync, disable, register: () => (supported ? registration().catch(() => {}) : null) };
})();
