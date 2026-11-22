// Admin extension: notification centre (bell + inbox), push on this device, per-person preferences, SMS mode.
(window.AdminExt = window.AdminExt || []).push((kit) => {
  const { $, esc, t, api, toast, num, errMsg } = kit;
  const P = window.ArmovaPush;

  const dict = {
    fa: {
      notifications: 'اعلان‌ها', nInbox: 'صندوق اعلان‌ها', nEmpty: 'هنوز اعلانی نیامده', nMarkAll: 'همه خوانده شد', nThisDevice: 'اعلان روی این دستگاه', nEnable: 'فعال‌سازی اعلان‌ها', nDisable: 'غیرفعال‌سازی', nTest: 'ارسال اعلان آزمایشی',
      nOn: 'فعال است', nOff: 'غیرفعال است', nDenied: 'در مرورگر مسدود شده؛ از تنظیمات سایت اجازه بدهید.', nUnsupported: 'این مرورگر از اعلان پشتیبانی نمی‌کند.', nIos: 'در آیفون ابتدا سایت را به صفحه اصلی اضافه کنید و از همان‌جا باز کنید.',
      nDevices: 'دستگاه‌های فعال شما', nTestOk: 'اعلان آزمایشی ارسال شد', nNoDevice: 'ابتدا اعلان را روی این دستگاه فعال کنید', nPrefs: 'کدام رویدادها را می‌خواهید؟', nPrefsHint: 'فقط رویدادهایی که دسترسی‌شان را دارید نمایش داده می‌شود. «پیامک» وقتی کار می‌کند که خط پیامک وصل باشد و شماره موبایل شما در حساب ثبت شده باشد.',
      nPush: 'اعلان', nSms: 'پیامک', nSaved: 'ذخیره شد', nChannels: 'کانال‌های ارسال (مدیر)', nSmsStatus: 'وضعیت پیامک', nSmsReady: 'خط پیامک وصل است', nSmsNone: 'خط پیامک هنوز وصل نیست؛ فعلاً فقط اعلان ارسال می‌شود. بعد از ثبت کلید پیامک در تنظیمات، همین رویدادها خودکار پیامک هم می‌شوند.',
      nMode: 'رفتار پیامک', nModeFallback: 'فقط وقتی مشتری اعلان ندارد (پیشنهادی)', nModeAlways: 'همیشه، هم اعلان و هم پیامک', nModeOff: 'خاموش', nQuiet: 'ساعت سکوت پیشنهادها (تهران)', nFrom: 'از', nTo: 'تا', nBannerTitle: 'اعلان سفارش و موجودی را روی این دستگاه فعال کنید', nLater: 'بعداً',
      nGrp_sales: 'فروش', nGrp_stock: 'موجودی', nGrp_system: 'سیستم', nOpen: 'باز کردن', nNew: 'جدید',
      sInvoice: 'اطلاعات فاکتور', sInvoiceHint: 'روی فاکتور سفارش‌ها (سایت و پنل) چاپ می‌شود. خالی‌ها نمایش داده نمی‌شوند.', sSeller: 'نام فروشنده / شرکت', sInvPhone: 'تلفن', sInvAddress: 'آدرس', sTaxId: 'شناسه اقتصادی / ثبت', sInvNote: 'یادداشت پایین فاکتور',
    },
    en: {
      notifications: 'Notifications', nInbox: 'Inbox', nEmpty: 'Nothing yet', nMarkAll: 'Mark all read', nThisDevice: 'Notifications on this device', nEnable: 'Turn on notifications', nDisable: 'Turn off', nTest: 'Send a test',
      nOn: 'On', nOff: 'Off', nDenied: 'Blocked in the browser; allow it in the site settings.', nUnsupported: 'This browser does not support notifications.', nIos: 'On iPhone, add the site to the Home Screen first and open it from there.',
      nDevices: 'Your active devices', nTestOk: 'Test notification sent', nNoDevice: 'Turn notifications on for this device first', nPrefs: 'Which events do you want?', nPrefsHint: 'Only events you have access to are listed. "SMS" works once an SMS line is connected and your mobile number is saved in your account.',
      nPush: 'Push', nSms: 'SMS', nSaved: 'Saved', nChannels: 'Sending channels (admin)', nSmsStatus: 'SMS status', nSmsReady: 'SMS line is connected', nSmsNone: 'No SMS line yet; only push is sent for now. Once an SMS key is saved in Settings, the same events also go out by SMS automatically.',
      nMode: 'SMS behaviour', nModeFallback: 'Only when the customer has no push (recommended)', nModeAlways: 'Always: push and SMS', nModeOff: 'Off', nQuiet: 'Quiet hours for offers (Tehran)', nFrom: 'From', nTo: 'To', nBannerTitle: 'Turn on order and stock notifications on this device', nLater: 'Later',
      nGrp_sales: 'Sales', nGrp_stock: 'Stock', nGrp_system: 'System', nOpen: 'Open', nNew: 'New',
      sInvoice: 'Invoice details', sInvoiceHint: 'Printed on order invoices (shop and admin). Empty fields are left out.', sSeller: 'Seller / company name', sInvPhone: 'Phone', sInvAddress: 'Address', sTaxId: 'Tax / registration ID', sInvNote: 'Invoice footer note',
    },
  };

  const lg = () => (kit.lang === 'en' ? 'en' : 'fa');
  const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const when = (ms) => new Date(ms).toLocaleString(kit.lang === 'fa' ? 'fa-IR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

  // ----- bell badge, polled -----
  let unread = 0, timer = null;
  const decorate = () => document.querySelectorAll('a[href="#notifications"]').forEach((a) => {
    let b = a.querySelector('.nbadge');
    if (!unread) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('b'); b.className = 'nbadge'; a.appendChild(b); }
    b.textContent = unread > 99 ? '99+' : num(unread);
  });
  const poll = async () => { try { const r = await api('/notifications/unread'); if (r.unread !== unread) { unread = r.unread; decorate(); } } catch {} };
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.push) { poll(); if (location.hash.startsWith('#notifications')) notifications(); } });

  // ----- first-visit banner (needs a tap: browsers only allow the permission prompt from a user gesture) -----
  async function banner() {
    const host = $('#main'); if (!host || !P || host.querySelector('.nbanner')) return;
    const st = await P.state(), no = Number(ls.get('anpNo') || 0) > Date.now() - 7 * 864e5;
    if (st !== 'off' || no) return;
    host.insertAdjacentHTML('afterbegin', `<div class="nbanner"><span>🔔 ${t('nBannerTitle')}</span><span><button class="btn sm" id="nbOn">${t('nEnable')}</button> <button class="btn sec sm" id="nbNo">${t('nLater')}</button></span></div>`);
    $('#nbNo').onclick = () => { ls.set('anpNo', Date.now()); $('.nbanner').remove(); };
    $('#nbOn').onclick = async () => { try { const r = await P.enable('/api/admin/push/key', '/api/admin/push/subscribe', { lang: lg() }); toast(r === 'on' ? t('nOn') : t('nDenied')); } catch (e) { toast(errMsg(e)); } $('.nbanner') && $('.nbanner').remove(); };
  }

  (window.AdminHooks = window.AdminHooks || []).push(() => {
    const sp = document.querySelector('.mtop span');
    if (sp && !sp.querySelector('.bell')) sp.insertAdjacentHTML('afterbegin', '<a class="btn sec sm bell" href="#notifications">🔔</a>');
    decorate(); poll(); if (!timer) timer = setInterval(poll, 30000);
    setTimeout(banner, 600);
  });

  // ----- the page -----
  const grpName = (g, groups) => (groups[g] ? groups[g][lg()] : g);
  async function notifications() {
    const d = await api('/notifications'), st = P ? await P.state() : 'unsupported';
    unread = d.unread; decorate();
    const stLine = { on: t('nOn'), off: t('nOff'), denied: t('nDenied'), unsupported: t('nUnsupported'), install: t('nIos') }[st];
    const byGrp = {}; d.events.forEach((e) => (byGrp[e.grp] ||= []).push(e));
    const sh = d.channels;
    $('#main').innerHTML = `<div class="head"><h1>${t('notifications')} ${d.unread ? `<small class="muted">(${num(d.unread)} ${t('nNew')})</small>` : ''}</h1><button class="btn sec" id="nAll">${t('nMarkAll')}</button></div>
      <div class="panel"><h3>${t('nThisDevice')}</h3><p class="muted">${stLine} · ${t('nDevices')}: ${num(d.devices)}</p>
        <div class="actions">${st === 'off' ? `<button class="btn" id="nOn">${t('nEnable')}</button>` : ''}${st === 'on' ? `<button class="btn sec" id="nOffB">${t('nDisable')}</button>` : ''}<button class="btn sec" id="nTest">${t('nTest')}</button></div></div>
      <div class="panel"><h3>${t('nInbox')}</h3><div class="ninbox">${d.items.map((n) => `<a class="nitem ${n.read ? '' : 'unread'}" href="#" data-n="${n.id}" data-u="${esc(n.url)}"><b>${esc(n.title[lg()])}</b><span>${esc(n.body[lg()]).replace(/\n/g, '<br>')}</span><small class="muted">${when(n.at)}</small></a>`).join('') || `<p class="muted">${t('nEmpty')}</p>`}</div></div>
      <div class="panel"><h3>${t('nPrefs')}</h3><p class="muted hint">${t('nPrefsHint')}</p>
        ${Object.keys(byGrp).map((g) => `<h4 class="ngrp">${esc(grpName(g, d.groups))}</h4><table class="rt nprefs"><tbody>${byGrp[g].map((e) => `<tr><td class="c-name">${esc(e.label[lg()])}</td><td data-label="${t('nPush')}"><label class="switchrow"><span>${t('nPush')}</span><input type="checkbox" data-pk="${e.key}" data-ch="push" ${e.push ? 'checked' : ''}></label></td><td data-label="${t('nSms')}"><label class="switchrow"><span>${t('nSms')}</span><input type="checkbox" data-pk="${e.key}" data-ch="sms" ${e.sms ? 'checked' : ''} ${e.hasSms ? '' : 'disabled'}></label></td></tr>`).join('')}</tbody></table>`).join('')}</div>
      <div class="panel"><h3>${t('nChannels')}</h3><p class="muted">${t('nSmsStatus')}: <b>${sh.smsReady ? t('nSmsReady') : t('nSmsNone')}</b></p>
        ${sh.canEdit ? `<div class="grid2"><label><span>${t('nMode')}</span><select id="cm"><option value="fallback" ${sh.smsMode === 'fallback' ? 'selected' : ''}>${t('nModeFallback')}</option><option value="always" ${sh.smsMode === 'always' ? 'selected' : ''}>${t('nModeAlways')}</option><option value="off" ${sh.smsMode === 'off' ? 'selected' : ''}>${t('nModeOff')}</option></select></label>
          <label><span>${t('nQuiet')}</span><div style="display:flex;gap:8px;align-items:center">${t('nFrom')} <input id="cf" type="number" min="0" max="23" value="${sh.quietFrom}" style="width:80px"> ${t('nTo')} <input id="ct" type="number" min="0" max="23" value="${sh.quietTo}" style="width:80px"></div></label></div><div class="actions"><button class="btn" id="cs">${t('save')}</button></div>` : ''}</div>`;

    const guard = (fn) => async () => { try { await fn(); } catch (e) { toast(errMsg(e)); } };
    $('#nAll').onclick = guard(async () => { await api('/notifications/read', { method: 'POST', body: { ids: 'all' } }); notifications(); });
    if ($('#nOn')) $('#nOn').onclick = guard(async () => { const r = await P.enable('/api/admin/push/key', '/api/admin/push/subscribe', { lang: lg() }); toast(r === 'on' ? t('nOn') : t('nDenied')); notifications(); });
    if ($('#nOffB')) $('#nOffB').onclick = guard(async () => { await P.disable('/api/admin/push/unsubscribe'); notifications(); });
    $('#nTest').onclick = guard(async () => { try { await api('/notifications/test', { method: 'POST' }); toast(t('nTestOk')); } catch (e) { toast(e.data && e.data.error === 'no_device' ? t('nNoDevice') : errMsg(e)); } });
    $('#main').onclick = (e) => {
      const a = e.target.closest('a[data-n]'); if (!a) return; e.preventDefault();
      api('/notifications/read', { method: 'POST', body: { ids: [Number(a.dataset.n)] } }).catch(() => {}).then(poll);
      const u = a.dataset.u || ''; if (u.startsWith('/admin/#')) { location.hash = u.slice(8); } else if (u) window.open(u, '_blank');
    };
    const prefs = () => Object.fromEntries(d.events.map((e) => [e.key, { push: !!document.querySelector(`[data-pk="${e.key}"][data-ch=push]`).checked, sms: !!document.querySelector(`[data-pk="${e.key}"][data-ch=sms]`).checked }]));
    document.querySelectorAll('[data-pk]').forEach((c) => (c.onchange = guard(async () => { await api('/notifications/prefs', { method: 'PUT', body: { prefs: prefs() } }); toast(t('nSaved')); })));
    if ($('#cs')) $('#cs').onclick = guard(async () => { await api('/notifications/channels', { method: 'PUT', body: { smsMode: $('#cm').value, quietFrom: $('#cf').value, quietTo: $('#ct').value } }); toast(t('nSaved')); });
  }
  return { dict, pages: { notifications: { fn: notifications, perm: [], icon: '🔔' } } };
});
