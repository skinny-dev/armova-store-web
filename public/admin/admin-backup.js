// Admin extension: full backup (database + images) and restore, e.g. to move local data to the live server.
(window.AdminExt = window.AdminExt || []).push((kit) => {
  const { $, t, toast, num, can } = kit;
  const dict = {
    fa: { bkSeedTitle: 'بارگذاری کاتالوگ آرمووا', bkSeedHint: 'محصولات، دسته‌ها و عکس‌های آماده آرمووا (۵۶ محصول) را بارگذاری می‌کند و محصولات و دسته‌های فعلی را جایگزین می‌کند. کاربران، سفارش‌ها و تنظیمات دست‌نخورده می‌مانند.', bkSeedBtn: 'بارگذاری کاتالوگ', bkSeedOk: 'کاتالوگ بارگذاری شد: {p} محصول، {c} دسته', e_seed_failed: 'بارگذاری ناموفق بود.', backup: 'پشتیبان‌گیری', bkTitle: 'پشتیبان‌گیری و بازیابی', bkDownload: 'دانلود پشتیبان کامل', bkDownloadHint: 'یک فایل فشرده شامل همه محصولات، دسته‌ها، سفارش‌ها، کاربران، تنظیمات و عکس‌ها. این فایل محرمانه است؛ آن را امن نگه دارید.',
      bkRestore: 'بازیابی از فایل پشتیبان', bkRestoreHint: 'بسته به نوع بازیابی، داده‌های فعلی با محتوای فایل جایگزین می‌شود. عکس‌های موجود حذف نمی‌شوند و عکس‌های فایل به آن‌ها اضافه می‌شود.',
      bkPick: 'انتخاب فایل پشتیبان (.tar.gz)', bkMode: 'نوع بازیابی', bkModeCatalog: 'فقط محصولات و دسته‌ها (کاربران، سفارش‌ها و تنظیمات دست‌نخورده می‌مانند)', bkModeFull: 'همه چیز (کاربران، سفارش‌ها، تنظیمات هم جایگزین می‌شود)', bkStart: 'بازیابی', bkConfirm: 'داده‌های فعلی جایگزین می‌شود. ادامه می‌دهید؟', bkUploading: 'در حال آپلود…', bkWorking: 'آپلود کامل شد؛ در حال بازیابی…',
      bkDone: 'بازیابی انجام شد', bkResult: 'محصول: {p} · دسته: {c} · سفارش: {o} · عکس: {f}', bkRelogin: 'کاربران و رمزها هم جایگزین شده‌اند؛ دوباره وارد شوید.', bkRelog: 'ورود دوباره',
      e_bad_archive: 'فایل پشتیبان معتبر نیست.', e_tar_missing: 'ابزار tar روی سرور در دسترس نیست.', e_no_file: 'فایلی انتخاب نشده.', bkNet: 'ارتباط قطع شد یا فایل برای سرور بزرگ است.' },
    en: { bkSeedTitle: 'Load the Armova catalog', bkSeedHint: 'Loads the ready-made Armova products, categories and photos (56 products), replacing current products and categories. Users, orders and settings are kept.', bkSeedBtn: 'Load catalog', bkSeedOk: 'Catalog loaded: {p} products, {c} categories', e_seed_failed: 'Loading failed.', backup: 'Backup', bkTitle: 'Backup & restore', bkDownload: 'Download full backup', bkDownloadHint: 'One compressed file with all products, categories, orders, users, settings and images. It is confidential — keep it safe.',
      bkRestore: 'Restore from a backup file', bkRestoreHint: 'Depending on the restore type, current data is replaced by the file contents. Existing images are kept and the file’s images are added.',
      bkPick: 'Choose backup file (.tar.gz)', bkMode: 'Restore type', bkModeCatalog: 'Products and categories only (users, orders and settings are kept)', bkModeFull: 'Everything (users, orders and settings are replaced too)', bkStart: 'Restore', bkConfirm: 'Current data will be replaced. Continue?', bkUploading: 'Uploading…', bkWorking: 'Upload complete; restoring…',
      bkDone: 'Restore complete', bkResult: 'Products: {p} · Categories: {c} · Orders: {o} · Images: {f}', bkRelogin: 'Users and passwords were replaced too — please log in again.', bkRelog: 'Log in again',
      e_bad_archive: 'This is not a valid backup file.', e_tar_missing: 'The tar tool is not available on the server.', e_no_file: 'No file selected.', bkNet: 'Connection lost, or the file is too large for the server.' },
  };

  async function page() {
    const lang = kit.lang;
    $('#main').innerHTML = `<div class="head"><h1>${t('bkTitle')}</h1></div>
      <div class="panel" style="margin-bottom:12px"><h3>${t('bkDownload')}</h3><p class="muted" style="margin-bottom:12px">${t('bkDownloadHint')}</p><a class="btn" id="bkd" href="/api/admin/backup" download>⬇ ${t('bkDownload')}</a></div>
      <div class="panel" style="margin-bottom:12px"><h3>${t('bkSeedTitle')}</h3><p class="muted" style="margin-bottom:12px">${t('bkSeedHint')}</p><button class="btn" id="bks">${t('bkSeedBtn')}</button><p id="bksm" class="muted" aria-live="polite" style="margin-top:8px"></p></div>
      <div class="panel"><h3>${t('bkRestore')}</h3><p class="muted" style="margin-bottom:12px">${t('bkRestoreHint')}</p>
        <label style="margin-bottom:10px"><span>${t('bkPick')}</span><input type="file" id="bkf" accept=".gz,.tgz,application/gzip,application/x-gzip"></label>
        <label style="margin-bottom:10px"><span>${t('bkMode')}</span><select id="bkmode"><option value="catalog">${t('bkModeCatalog')}</option><option value="full">${t('bkModeFull')}</option></select></label>
        <div id="bkp" class="bkp" hidden><i></i></div><p id="bkm" class="muted" aria-live="polite"></p>
        <button class="btn danger" id="bkr" disabled>${t('bkStart')}</button></div>`;
    $('#bks').onclick = async () => {
      if (!confirm(t('bkConfirm'))) return; const m = $('#bksm'); m.textContent = '';
      try { const j = await kit.api('/seed-catalog', { method: 'POST' }); m.style.color = 'var(--ok)'; m.textContent = t('bkSeedOk').replace('{p}', num(j.products)).replace('{c}', num(j.categories)); }
      catch (e) { m.style.color = 'var(--bad)'; m.textContent = t('e_seed_failed'); }
    };
    const file = $('#bkf'), btn = $('#bkr'), bar = $('#bkp'), msg = $('#bkm');
    file.onchange = () => { btn.disabled = !file.files.length; };
    btn.onclick = () => {
      if (!file.files.length || !confirm(t('bkConfirm'))) return;
      const fd = new FormData(); fd.append('mode', $('#bkmode').value); fd.append('file', file.files[0]);
      btn.disabled = true; file.disabled = true; $('#bkmode').disabled = true; btn.classList.add('is-loading'); bar.hidden = false; msg.textContent = t('bkUploading');
      const x = new XMLHttpRequest(); x.open('POST', '/api/admin/restore'); x.withCredentials = true;
      const fail = (code) => { btn.classList.remove('is-loading'); btn.disabled = false; file.disabled = false; $('#bkmode').disabled = false; bar.hidden = true; msg.style.color = 'var(--bad)'; msg.textContent = t('e_' + code) === 'e_' + code ? t('bkNet') : t('e_' + code); };
      x.upload.onprogress = (e) => { if (e.lengthComputable) { const p = Math.round((e.loaded / e.total) * 100); bar.firstElementChild.style.width = p + '%'; msg.textContent = `${t('bkUploading')} ${num(p)}%`; if (p >= 100) msg.textContent = t('bkWorking'); } };
      x.onerror = x.ontimeout = () => fail('net');
      x.onload = () => {
        let j = {}; try { j = JSON.parse(x.responseText); } catch {}
        if (x.status !== 200 || !j.ok) return fail(j.error || 'net');
        btn.classList.remove('is-loading'); bar.hidden = true; msg.style.color = 'var(--ok)';
        msg.innerHTML = `<b>${t('bkDone')}</b><br>${t('bkResult').replace('{p}', num(j.products)).replace('{c}', num(j.categories)).replace('{o}', num(j.orders)).replace('{f}', num(j.files))}${j.mode === 'full' ? '<br>' + t('bkRelogin') : ''}`;
        btn.textContent = j.mode === 'full' ? t('bkRelog') : t('bkDone'); btn.disabled = false; btn.className = 'btn'; btn.onclick = () => location.reload();
      };
      x.send(fd);
    };
  }
  return { dict, pages: { backup: { fn: page, perm: ['settings.manage'], icon: '💾' } } };
});
