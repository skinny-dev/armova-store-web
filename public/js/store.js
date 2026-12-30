(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

  let lang = ls.get('lang', 'fa'); if (!I18N[lang]) lang = 'fa';
  let data = { categories: [], products: [] };
  let cart = ls.get('cart', []);
  let ui = { kind: 'product', cols: 8, sort: 'newest' }; // the 3x3 (dense) grid is the default on every screen
  const t = (k) => I18N[lang][k] ?? k;
  const L = (o) => (o && (o[lang] || o.fa || o.en)) || '';
  const nf = () => new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US');
  const num = (n) => nf().format(n);
  const money = (n) => `${num(n)} ${t('currency')}`;
  const unit = (p) => (p.sale ? p.sale.price : p.price);
  const szl = (n) => (String(n).toLowerCase() === 'free' ? t('freeSize') : n); // the size name "Free" is shown as فری سایز / Free size
  const kids = (id) => data.categories.filter((c) => (c.parentId || null) === id).sort((a, b) => a.order - b.order);
  const descIds = (id) => { const s = new Set([id]); const w = (x) => kids(x).forEach((c) => { s.add(c.id); w(c.id); }); w(id); return s; };
  const catPath = (id) => { const out = []; let c = data.categories.find((x) => x.id === id), g = 0; while (c && g++ < 6) { out.unshift(c); c = data.categories.find((x) => x.id === c.parentId); } return out; };
  const img = (p, kind, dir = 'uploads') => { const im = p.images.find((i) => i.kind === kind) || p.images[0]; return im ? `/${dir}/` + encodeURIComponent(im.file) : ''; };
  const track = (type, productId) => fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, productId }) }).catch(() => {});
  const toast = (m) => { const el = $('#toast'); el.textContent = m; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200); };

  // ---------- chrome ----------
  function chrome() {
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    $('#logo').innerHTML = `<img class="mk" src="/img/brand/armova-mark.svg" alt="" width="258" height="178"><span>${esc(t('brand'))}</span>`;
    $('#nav').innerHTML = `<button class="menubtn" id="menuBtn" aria-label="${t('menu')}" aria-haspopup="dialog"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><a href="/" data-link>${t('shop')}</a><a href="/about" data-link>${t('about')}</a><a href="/contact" data-link>${t('contact')}</a>`;
    $('#menuBtn').onclick = () => drawer(`<div class="dh"><b class="mbrand"><img class="mk" src="/img/brand/armova-mark.svg" alt="" width="258" height="178">${esc(t('brand'))}</b><button data-close aria-label="${t('close')}">✕</button></div><div class="db mnav">
      <button class="msearch" type="button" data-search><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg><span>${t('searchPh')}</span></button>
      <div class="mgroup"><div class="mh">${t('shop')}</div><a class="row" data-link href="/"><span>${t('allProducts')}</span><small>${num(data.products.length)}</small></a>${(function walk(pid, depth) { return kids(pid).map((c) => `<a class="row sub" style="padding-inline-start:${20 + depth * 18}px" data-link href="/category/${encodeURIComponent(c.slug)}"><span>${depth ? '└ ' : ''}${esc(L(c.name))}</span><small>${num(data.products.filter((p) => descIds(c.id).has(p.categoryId)).length)}</small></a>${walk(c.id, depth + 1)}`).join(''); })(null, 0)}</div>
      <div class="mgroup"><a class="row" data-link href="/account"><span>${me ? esc(me.name || t('account')) : t('login')}</span></a><a class="row" data-link href="/about"><span>${t('about')}</span></a><a class="row" data-link href="/contact"><span>${t('contact')}</span></a></div>
      <div class="mgroup"><button class="row" data-lang><span>${t('language')}</span><b>${t('otherLang')}</b></button></div></div>`, 'side');
    $('#lang').textContent = t('langBtn');
    { const sb = $('#searchBtn'); if (sb) { sb.setAttribute('aria-label', t('search')); sb.title = t('search') + '  ( / )'; } }
    const ab = $('#acctBtn'); if (ab) { const nm = me ? (me.name || t('account')) : t('login'); ab.innerHTML = `<svg class="ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg><span class="lb">${esc(nm)}</span>`; ab.setAttribute('aria-label', nm); ab.onclick = () => (me ? go('/account') : authDrawer()); }
    const n = cart.reduce((a, i) => a + i.qty, 0);
    $('#cartBtn').innerHTML = `<svg class="ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg><span class="lb">${t('cart')} (${num(n)})</span>${n ? `<span class="cnt" aria-hidden="true">${n > 99 ? '99+' : num(n)}</span>` : ''}`; $('#cartBtn').setAttribute('aria-label', `${t('cart')} (${num(n)})`);
    $('#foot').innerHTML = `<span>© ${num(new Date().getFullYear())} ${t('brand')}. ${t('rights')}</span><span class="fseals" id="fseals"></span><span class="fbrand"><img class="mk" src="/img/brand/armova-mark-black.svg" alt="" width="258" height="178">${t('brand')}</span>`;
    paintSeals();
  }
  // trust seal (Enamad): its id and Code are set in Admin -> Settings; only shown when both are valid
  function paintSeals() {
    const el = $('#fseals'); if (!el) return; const e = ((data && data.trust) || {}).enamad;
    el.innerHTML = e ? `<a class="fseal" href="https://trustseal.enamad.ir/?id=${encodeURIComponent(e.id)}&amp;Code=${encodeURIComponent(e.code)}" target="_blank" rel="noopener" referrerpolicy="origin" aria-label="${lang === 'fa' ? 'نماد اعتماد الکترونیکی' : 'Electronic trust seal'}"><img referrerpolicy="origin" src="https://trustseal.enamad.ir/logo.aspx?id=${encodeURIComponent(e.id)}&amp;Code=${encodeURIComponent(e.code)}" alt="${lang === 'fa' ? 'نماد اعتماد الکترونیکی' : 'Electronic trust seal'}" width="72" height="80" loading="lazy"></a>` : '';
  }
  const toggleLang = () => { lang = lang === 'fa' ? 'en' : 'fa'; ls.set('lang', lang); pushSync(); chrome(); route(); if (drawerOpen) openCart(); };
  $('#lang').onclick = toggleLang;

  // ---------- router ----------
  function go(url) { history.pushState({}, '', url); route(); window.scrollTo(0, 0); }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-link]');
    if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); closeDrawer(); go(a.getAttribute('href')); }
  });
  addEventListener('popstate', route);

  // <title>, description and canonical per page (the server renders the same for crawlers; this keeps them right while navigating inside the app)
  const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/[\s،,؛;:-]+\S*$/, '') + '…');
  function seo(title, desc, noindex) {
    document.title = clip(title, 60);
    const set = (sel, make, attr, val) => { let el = document.head.querySelector(sel); if (!el) { el = document.createElement(make); document.head.appendChild(el); } el.setAttribute(attr, val); return el; };
    if (desc) { set('meta[name=description]', 'meta', 'content', clip(desc, 160)).setAttribute('name', 'description'); set('meta[property="og:description"]', 'meta', 'content', clip(desc, 160)).setAttribute('property', 'og:description'); }
    set('meta[property="og:title"]', 'meta', 'content', document.title).setAttribute('property', 'og:title');
    set('meta[name=robots]', 'meta', 'content', noindex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large').setAttribute('name', 'robots');
    const c = set('link[rel=canonical]', 'link', 'href', location.origin + (noindex ? '' : location.pathname.replace(/\/$/, '') || '/')); c.setAttribute('rel', 'canonical'); if (noindex) c.remove();
  }
  function route() {
    const path = decodeURIComponent(location.pathname), q = new URLSearchParams(location.search);
    let m;
    if ((m = path.match(/^\/category\/([^/]+)$/))) shopPage(m[1]);
    else if (path === '/' || path === '') shopPage(q.get('cat'));
    else if ((m = path.match(/^\/product\/(.+)$/))) productPage(m[1]);
    else if (path === '/search') searchPage(q.get('q'));
    else if ((m = path.match(/^\/order\/(\d+)$/))) { seo(t('orderDetails'), '', true); orderPage(Number(m[1]), q.get('k') || ''); }
    else if (path === '/account') { seo(t('seoAccount'), '', true); accountPage(); }
    else if (path === '/about') { seo(t('seoAbout'), t('aboutText')); staticPage(t('about'), t('aboutText'), true); }
    else if (path === '/contact') { seo(t('seoContact'), t('contactText')); staticPage(t('contact'), t('contactText')); }
    else { seo(t('seoNotFound'), t('notFound'), true); staticPage('404', t('notFound')); }
  }
  const staticPage = (h, body, faq) => {
    $('#app').innerHTML = `<section class="static"><h1 class="display">${esc(h)}</h1><p>${esc(body)}</p>${faq ? '<div id="faq"></div>' : ''}</section>`;
    if (faq) fetch('/api/faq').then((r) => r.json()).then((list) => { const el = $('#faq'); if (el) el.innerHTML = `<h2>${t('faqTitle')}</h2>` + list.map((f) => `<details class="acc"><summary>${esc(L(f.q))}</summary><p>${esc(L(f.a))}</p></details>`).join(''); }).catch(() => {});
  };

  const cardHtml = (p, withAlt = true) => {
      const out = p.sizes.length && p.sizes.every((s) => s.stock === 0);
      const gw = innerWidth < 900 ? 480 : 720, main = img(p, ui.kind, 'uploads/t') + '?w=' + gw, alt2 = p.images.map((i) => '/uploads/t/' + encodeURIComponent(i.file) + '?w=' + gw).find((u) => u !== main);
      return `<a class="card" data-link aria-label="${esc(L(p.name))}" href="/product/${encodeURIComponent(p.slug)}"><img loading="lazy" decoding="async" width="720" height="900" src="${main}" alt="${esc(L(p.name))}">${withAlt && alt2 ? `<img class="alt" decoding="async" data-src="${alt2}" alt="">` : ''}
        ${out ? `<span class="badge">${t('soldOut')}</span>` : p.sale ? `<span class="badge sale">−${num(p.sale.percent)}${lang === 'fa' ? '٪' : '%'}</span>` : ''}</a>`;
  };
  // ---------- shop ----------
  function shopPage(catSlug) {
    const cat = data.categories.find((c) => c.slug === catSlug);
    const inCat = cat ? descIds(cat.id) : null;
    seo(cat ? `${L(cat.name)} | ${t('seoCat')}` : t('seoHome'), cat ? `${L(cat.name)} — ${t('seoCat')}. ${lang === 'fa' ? 'سایزها و قیمت‌ها را ببینید و همین حالا سفارش دهید.' : 'See sizes and prices and order now.'}` : (lang === 'fa' ? 'آرمووا؛ پوشاک زنانه و مردانه با طراحی ساده، جنس باکیفیت و دوخت دقیق. همین حالا آنلاین سفارش دهید.' : 'Armova: women’s and men’s clothing with simple design, quality fabrics and precise construction. Order online now.'));
    let list = data.products.filter((p) => !cat || inCat.has(p.categoryId));
    if (ui.sort === 'priceAsc') list.sort((a, b) => unit(a) - unit(b)); else if (ui.sort === 'priceDesc') list.sort((a, b) => unit(b) - unit(a));
    const href = (c) => (c.slug ? '/category/' + encodeURIComponent(c.slug) : '/');
    const tab = (c, on) => `<a class="tab ${on ? 'on' : ''}" data-link href="${href(c)}">${esc(c.name)}</a>`;
    const path = cat ? catPath(cat.id) : [], root = path[0] || null;
    const tabs = [{ slug: '', name: t('all') }, ...kids(null).map((c) => ({ slug: c.slug, name: L(c.name), id: c.id }))].map((c) => tab(c, root ? c.id === root.id : !c.slug)).join('');
    // second row: children of the selected category, or its siblings when it is a leaf
    const parent = cat ? (kids(cat.id).length ? cat : data.categories.find((x) => x.id === cat.parentId)) : null;
    const subs = parent ? [{ slug: parent.slug, name: t('allIn').replace('{c}', L(parent.name)), id: parent.id }, ...kids(parent.id).map((c) => ({ slug: c.slug, name: L(c.name), id: c.id }))] : [];
    const subTabs = subs.length > 1 ? `<div class="tabs sub">${subs.map((c) => tab(c, cat && c.id === cat.id)).join('')}</div>` : '';
    const cards = list.map((p) => cardHtml(p)).join('');
    // grid-density icons: n x n rounded squares (inline SVG, inherits the text color)
    const gb = (c, n) => { const g = n === 2 ? 3 : 2, s = (17 - g * (n - 1)) / n; let r = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) r += `<rect x="${(1.5 + x * (s + g)).toFixed(2)}" y="${(1.5 + y * (s + g)).toFixed(2)}" width="${s.toFixed(2)}" height="${s.toFixed(2)}" rx="1.2"/>`; return `<button class="gridbtn ${ui.cols === c ? 'on' : ''}" data-cols="${c}" aria-label="${n}×${n}" aria-pressed="${ui.cols === c}"><svg viewBox="0 0 20 20" aria-hidden="true">${r}</svg></button>`; };
    $('#app').innerHTML = `
      <h1 class="page-title display">${esc(cat ? L(cat.name) : t('allProducts'))}</h1>
      <div class="tabs">${tabs}</div>${subTabs}
      ${!cat || promo().strip !== false ? dpBanner(cat ? list : undefined) : ''}
      <div class="bar">
        <select id="sort">${['newest', 'priceAsc', 'priceDesc'].map((k) => `<option value="${k}" ${ui.sort === k ? 'selected' : ''}>${t(k)}</option>`).join('')}</select>
        <span class="count">${num(list.length)} ${t('products')}</span>
        <span class="seg">${gb(8, 3)}${gb(4, 2)}
          <button data-kind="product" class="${ui.kind === 'product' ? 'on' : ''}">${t('product')}</button><button data-kind="model" class="${ui.kind === 'model' ? 'on' : ''}">${t('model')}</button></span>
      </div>
      ${list.length ? `<div class="grid ${ui.cols >= 8 ? 'dense' : ''}" style="--cols:${ui.cols}">${cards}</div>` : `<p class="empty">${t('noProducts')}</p>`}`;
    // touch: pause a finger on a card (also in the middle of a scroll) to see the other photo (product <-> model); lifting goes back.
    // Uses touch events because pointer events are cancelled as soon as the browser starts scrolling.
    if (!window.__peek) {
      window.__peek = true; let timer, cur = null, x = 0, y = 0, lx = 0, ly = 0, held = false;
      const off = () => { if (cur) cur.classList.remove('peek'); cur = null; };
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => {
        const c = (document.elementFromPoint(x, y) || document.body).closest('.card'), a = c && c.querySelector('img.alt'); if (!a) return;
        if (a.dataset.src) { a.src = a.dataset.src; delete a.dataset.src; }
        off(); cur = c; held = true; c.classList.add('peek'); if (navigator.vibrate) navigator.vibrate(8);
      }, 200); };
      addEventListener('touchstart', (e) => { const p = e.touches[0]; x = lx = p.clientX; y = ly = p.clientY; held = false; arm(); }, { passive: true });
      addEventListener('touchmove', (e) => { const p = e.touches[0]; x = p.clientX; y = p.clientY; if (Math.hypot(x - lx, y - ly) > 6) { lx = x; ly = y; off(); arm(); } }, { passive: true }); // moving: back to normal, re-arm for the next pause
      ['touchend', 'touchcancel'].forEach((n) => addEventListener(n, () => { clearTimeout(timer); off(); if (held) setTimeout(() => { held = false; }, 350); }, { passive: true }));
      addEventListener('click', (e) => { if (held && e.target.closest && e.target.closest('.card')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
      addEventListener('contextmenu', (e) => { if (held && e.target.closest && e.target.closest('.card')) e.preventDefault(); });
    }
    document.querySelectorAll('.card').forEach((c) => { const a = c.querySelector('img.alt'); if (a) c.addEventListener('pointerenter', () => { if (a.dataset.src) { a.src = a.dataset.src; delete a.dataset.src; } }, { once: true }); });
    $('#sort').onchange = (e) => { ui.sort = e.target.value; shopPage(catSlug); };
    document.querySelectorAll('.dpb-ico, .dpb-word').forEach((im) => im.addEventListener('error', () => { if (im.classList.contains('dpb-word')) { const b = document.createElement('b'); b.textContent = t('dpName'); b.style.cssText = 'color:#1034e8;font-size:inherit'; im.replaceWith(b); } else im.remove(); }, { once: true }));
    if ($('#dpGo')) $('#dpGo').onclick = () => { const g = document.querySelector('.tabs') || document.querySelector('.grid'); if (g) g.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    document.querySelectorAll('[data-cols]').forEach((b) => (b.onclick = () => { ui.cols = +b.dataset.cols; shopPage(catSlug); }));
    document.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => { ui.kind = b.dataset.kind; shopPage(catSlug); }));
  }

  // ---------- product ----------
  let pick = null;
  const thumb = (p, w = 480) => { const im = p.images.find((i) => i.kind === 'product') || p.images[0]; return im ? `/uploads/t/${encodeURIComponent(im.file)}?w=${w}` : ''; };
  const soldOut = (p) => p.sizes.length && p.sizes.every((s) => s.stock === 0);
  let galApi = null;
  addEventListener('keydown', (e) => {
    if (!galApi || !document.querySelector('#gal') || zEl || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName) || document.body.classList.contains('lock') || document.querySelector('#srch')) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); const rtl = document.documentElement.dir === 'rtl'; galApi.step((e.key === 'ArrowLeft') === rtl ? 1 : -1);
  });
  // full-screen photo viewer for the product gallery
  let zEl = null;
  function openZoom(p, start = 0) {
    if (zEl) return;
    zEl = document.createElement('div'); zEl.className = 'zoom'; zEl.setAttribute('role', 'dialog'); zEl.setAttribute('aria-modal', 'true'); zEl.setAttribute('aria-label', L(p.name));
    zEl.innerHTML = `<div class="zbar"><span class="zcount">${num(start + 1)} / ${num(p.images.length)}</span><button type="button" class="zx" aria-label="${t('close')}">✕</button></div><div class="zscroll">${p.images.map((i, k) => `<div class="zslide"><img src="/uploads/${encodeURIComponent(i.file)}" alt="${esc(L(p.name))} ${k + 1}/${p.images.length}" decoding="async"></div>`).join('')}</div>`;
    document.body.appendChild(zEl); document.body.classList.add('lock');
    const sc = zEl.querySelector('.zscroll'), cnt = zEl.querySelector('.zcount');
    sc.children[start].scrollIntoView({ inline: 'start', block: 'nearest' });
    sc.addEventListener('scroll', () => { cnt.textContent = `${num(Math.round(Math.abs(sc.scrollLeft) / sc.clientWidth) + 1)} / ${num(p.images.length)}`; }, { passive: true });
    const close = () => { if (!zEl) return; zEl.remove(); zEl = null; document.body.classList.remove('lock'); removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', onKey); zEl.querySelector('.zx').onclick = close; zEl.querySelector('.zx').focus();
  }
  function productPage(slug) {
    const p = data.products.find((x) => x.slug === slug);
    if (!p) return staticPage('404', t('notFound'));
    pick = null; track('product', p.id);
    const cat = data.categories.find((c) => c.id === p.categoryId), cpath = catPath(p.categoryId);
    { const pc = L(cat ? cat.name : ''), pt = `${L(p.name)} | ${pc ? pc + ' | ' : ''}${t('brand')}`; seo(pt.length <= 60 ? pt : `${L(p.name)} | ${t('brand')}`, `${L(p.description) ? clip(L(p.description), 90) + ' ' : ''}${L(p.name)}${pc ? ' — ' + pc : ''}: ${money(unit(p))}. ${lang === 'fa' ? 'سایزها و موجودی را ببینید و آنلاین سفارش دهید.' : 'See sizes and stock, then order online.'}`); }
    const sibs = p.group ? data.products.filter((x) => x.group === p.group).sort((a, b) => a.id - b.id) : [];
    const colorName = p.color ? L(p.color) : '';
    const cdot = p.color && p.color.hex ? `<i class="cdot" style="background:${esc(p.color.hex)}"></i>` : '';
    const swatches = sibs.length > 1
      ? `<div class="og"><div class="olabel">${t('color')}: <b>${esc(colorName)}</b></div><div class="sw-row">${sibs.map((x) => `<a class="swatch ${x.id === p.id ? 'on' : ''} ${soldOut(x) ? 'out' : ''}" data-link href="/product/${encodeURIComponent(x.slug)}" title="${esc(x.color ? L(x.color) : L(x.name))}" aria-label="${esc(x.color ? L(x.color) : L(x.name))}"><img src="${thumb(x, 120)}" alt="" loading="lazy"></a>`).join('')}</div></div>`
      : colorName ? `<div class="og"><div class="olabel">${t('color')}: <b>${esc(colorName)}</b>${cdot}</div></div>` : '';
    const rows = (p.properties || []).filter((r) => !(colorName && (r.label.en === 'Color' || r.label.fa === 'رنگ'))).map((r) => `<div><dt>${esc(L(r.label))}</dt><dd>${esc(L(r.value))}</dd></div>`).join('');
    const sizeChips = p.sizes.length
      ? `<div class="og"><div class="olabel">${t('size')}: <b id="sizeLbl">—</b><span class="low" id="sizeHint"></span></div>
          <div class="chips" role="radiogroup" aria-label="${t('size')}">${p.sizes.map((s) => `<button type="button" role="radio" aria-checked="false" class="chip ${s.stock <= 0 ? 'out' : ''}" data-size="${esc(s.name)}">${esc(szl(s.name))}</button>`).join('')}</div>
          <div class="notifybox" id="notifyBox" hidden><span id="notifyMsg"></span><button class="link" id="notifyBtn" type="button">${t('notifyMe')}</button></div></div>` : '';
    const allOut = p.sizes.length === 0 || p.sizes.every((s) => s.stock <= 0);
    const peers = data.products.filter((x) => x.categoryId === p.categoryId && x.id !== p.id && (!p.group || x.group !== p.group));
    const start = peers.length ? p.id % peers.length : 0;
    const rel = [...peers.slice(start), ...peers.slice(0, start)].slice(0, 10);
    const order = data.products.filter((x) => x.categoryId === p.categoryId), at = order.findIndex((x) => x.id === p.id);
    const pn = order.length > 1 ? [order[(at - 1 + order.length) % order.length], order[(at + 1) % order.length]] : null;
    const acc = (title, body) => body ? `<details><summary>${title}</summary><div class="body">${esc(body)}</div></details>` : '';
    $('#app').innerHTML = `<div class="pdp">
      <div class="gwrap"><div class="gallery" id="gal" role="group" aria-roledescription="carousel" aria-label="${esc(L(p.name))}">${p.images.map((i, k) => `<img src="/uploads/${encodeURIComponent(i.file)}" alt="${esc(L(p.name))} ${k + 1}/${p.images.length}" data-i="${k}" draggable="false" width="720" height="900" decoding="async" ${k ? 'loading="lazy"' : 'fetchpriority="high"'}>`).join('')}</div>${p.images.length > 1 ? `<span class="gcount" id="gcount" aria-hidden="true">${num(1)} / ${num(p.images.length)}</span><button class="gnav gprev" type="button" aria-label="${t('prev')}" data-g="-1">${lang === 'fa' ? '›' : '‹'}</button><button class="gnav gnext" type="button" aria-label="${t('next')}" data-g="1">${lang === 'fa' ? '‹' : '›'}</button><div class="gdots" id="gdots">${p.images.map((_, k) => `<button type="button" class="${k ? '' : 'on'}" data-k="${k}" aria-label="${num(k + 1)} / ${num(p.images.length)}"></button>`).join('')}</div><div class="gthumbs" id="gthumbs">${p.images.map((im, k) => `<button type="button" class="gth${k ? '' : ' on'}" data-k="${k}" aria-label="${num(k + 1)} / ${num(p.images.length)}"><img src="/uploads/t/${encodeURIComponent(im.file)}?w=480" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>` : ''}</div>
      <div class="info">
        <div class="crumbs"><a data-link href="/">${t('shopCrumb')}</a>${cpath.map((c) => ` › <a data-link href="/?cat=${encodeURIComponent(c.slug)}">${esc(L(c.name))}</a>`).join('')}</div>
        <h1 class="display">${esc(L(p.name))}</h1>
        ${p.sale ? `<div class="salebar"><b>−${num(p.sale.percent)}${lang === 'fa' ? '٪' : '%'}</b> ${t('onSale')}${p.sale.endsAt ? ` · ${t('until')} ${new Date(p.sale.endsAt).toLocaleDateString(lang === 'fa' ? 'fa-IR' : 'en-GB')}` : ''}</div>` : ''}
        ${swatches}${sizeChips}
        <div class="buy"><button class="addbtn needs" id="addBtn" ${allOut ? 'disabled' : ''}><span id="addLbl">${allOut ? t('soldOut') : t('selectSize')}</span><span>${p.sale ? `<s class="price-old">${num(p.price)}</s>` : p.comparePrice ? `<s class="price-old">${num(p.comparePrice)}</s>` : ''}${money(unit(p))}</span></button></div>
        ${dpBox(unit(p))}
        <p class="desc">${esc(L(p.description))}</p>
        <div class="acc">${rows ? `<details open><summary>${t('props')}</summary><dl class="props">${rows}</dl></details>` : ''}${acc(t('specs'), L(p.details))}</div>
        ${pn ? `<div class="pn"><a data-link href="/product/${encodeURIComponent(pn[0].slug)}">‹ ${t('prev')}</a><a data-link href="/product/${encodeURIComponent(pn[1].slug)}">${t('next')} ›</a></div>` : ''}
      </div></div>
      ${rel.length ? `<section class="related"><h2>${t('related')}</h2><div class="rrow">${rel.map((x) => `<a class="rcard" data-link href="/product/${encodeURIComponent(x.slug)}"><span class="rimg"><img src="${thumb(x)}" alt="${esc(L(x.name))}" loading="lazy" decoding="async"></span><span class="rn">${esc(L(x.name))}</span><span class="rp">${x.sale ? `<s class="price-old">${num(x.price)}</s>` : ''}${money(unit(x))}</span></a>`).join('')}</div></section>` : ''}`;
    galApi = null;
    const gal = $('#gal'), dots = [...document.querySelectorAll('#gdots button')], thumbs = [...document.querySelectorAll('#gthumbs button')], gcount = $('#gcount'), slideTo = (k) => { const n = p.images.length; gal.children[(k + n) % n].scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' }); };
    if (dots.length) {
      let cur = 0;
      gal.addEventListener('scroll', () => { const k = Math.round(Math.abs(gal.scrollLeft) / gal.clientWidth); if (k === cur) return; cur = k; dots.forEach((d, n) => d.classList.toggle('on', n === k)); thumbs.forEach((d, n) => d.classList.toggle('on', n === k)); if (thumbs[k]) thumbs[k].scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (gcount) gcount.textContent = `${num(k + 1)} / ${num(p.images.length)}`; }, { passive: true });
      dots.concat(thumbs).forEach((d) => (d.onclick = () => slideTo(+d.dataset.k)));
      galApi = { step: (d) => slideTo(cur + d) };
      document.querySelectorAll('.gnav').forEach((b) => (b.onclick = () => slideTo(cur + +b.dataset.g)));
    }
    let drag = null, moved = false;
    const endDrag = () => {
      if (!drag) return; const n = p.images.length, w = gal.clientWidth, rtl = document.documentElement.dir === 'rtl', dx = drag.dx * (rtl ? -1 : 1), fast = Date.now() - drag.t < 350;
      const k = Math.min(n - 1, Math.max(0, drag.k0 + (dx < -(fast ? 18 : 40) ? 1 : dx > (fast ? 18 : 40) ? -1 : 0)));
      drag = null; gal.classList.remove('drag'); gal.children[k].scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' }); setTimeout(() => { moved = false; }, 60);
    };
    gal.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || p.images.length < 2) return;
      drag = { x: e.clientX, left: gal.scrollLeft, dx: 0, t: Date.now(), k0: Math.round(Math.abs(gal.scrollLeft) / gal.clientWidth) }; moved = false;
      try { gal.setPointerCapture(e.pointerId); } catch {}
    });
    gal.addEventListener('pointermove', (e) => { if (!drag) return; drag.dx = e.clientX - drag.x; if (!moved && Math.abs(drag.dx) > 4) { moved = true; gal.classList.add('drag'); } if (moved) gal.scrollLeft = drag.left - drag.dx; });
    gal.addEventListener('pointerup', endDrag); gal.addEventListener('pointercancel', endDrag); gal.addEventListener('lostpointercapture', endDrag);
    gal.addEventListener('click', (e) => { if (moved) return; const im = e.target.closest('img[data-i]'); if (im) openZoom(p, +im.dataset.i); });
    const chips = [...document.querySelectorAll('.chip[data-size]')], sizeOf = (n) => p.sizes.find((s) => s.name === n), nb = $('#notifyBox');
    const refresh = () => {
      chips.forEach((c) => { const on = c.dataset.size === pick; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); });
      const s = pick && sizeOf(pick);
      if ($('#sizeLbl')) $('#sizeLbl').textContent = pick || '—';
      if ($('#sizeHint')) $('#sizeHint').textContent = s && s.stock <= 3 ? t('fewLeft') : '';
      if (!allOut) { $('#addLbl').textContent = pick ? t('addToCart') : t('selectSize'); $('#addBtn').classList.toggle('needs', !pick); }
    };
    chips.forEach((c) => (c.onclick = () => {
      const s = sizeOf(c.dataset.size);
      if (s.stock <= 0) { pick = null; nb.hidden = false; nb.dataset.size = s.name; $('#notifyMsg').textContent = `${szl(s.name)} — ${t('soldOut')}`; refresh(); return; }
      nb.hidden = true; pick = pick === s.name ? null : s.name; refresh();
    }));
    if ($('#notifyBtn')) $('#notifyBtn').onclick = async () => {
      let phone; if (!me) { phone = prompt(t('notifyPhone')); if (!phone) return; }
      try { await jsonApi('/api/stock-watch', { method: 'POST', body: { productId: p.id, size: nb.dataset.size, phone } }); $('#notifyBtn').textContent = t('notifyDone'); $('#notifyBtn').disabled = true; }
      catch (er) { toast((er.data || {}).error === 'invalid_phone' ? t('invalidPhone') : t('errGeneric')); }
    };
    const avail = p.sizes.filter((s) => s.stock > 0); if (avail.length === 1) pick = avail[0].name; // only one size left: preselect it
    refresh();
    $('#addBtn').onclick = () => {
      if (!pick) { // guide the customer to the size row instead of opening another dialog
        const g = $('.chips'); if (g) { g.classList.remove('need'); void g.offsetWidth; g.classList.add('need'); g.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        return toast(t('pickSize'));
      }
      addToCart(p, pick); openCart();
    };
  }

  // ---------- cart ----------
  const jsonApi = async (path, opts = {}) => {
    const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json' }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'error'), { status: r.status, data: j });
    return j;
  };
  let cartSync, coupon = ls.get('coupon', '');
  const saveCart = () => {
    ls.set('cart', cart); chrome(); clearTimeout(cartSync);
    if (me) cartSync = setTimeout(() => jsonApi('/api/auth/cart', { method: 'PUT', body: { items: cart } }).catch(() => {}), 1500);
  };
  function addToCart(p, size) {
    const s = p.sizes.find((z) => z.name === size); if (!s) return;
    const line = cart.find((i) => i.productId === p.id && i.size === size);
    if (line) line.qty = Math.min(s.stock, line.qty + 1); else cart.push({ productId: p.id, size, qty: 1 });
    saveCart(); track('cart');
  }
  const cartLines = () => cart.map((i) => { const p = data.products.find((x) => x.id === i.productId); const s = p && p.sizes.find((z) => z.name === i.size); return p && s ? { ...i, p, max: s.stock } : null; }).filter(Boolean);
  const couponErr = (e, d = {}) => (e === 'coupon_min_order' ? t('couponMinOrder').replace('{n}', money(d.min || 0)) : t(e) !== e ? t(e) : t('errGeneric'));
  // Server-priced totals (sale prices + coupon). Updates the summary rows in the open drawer.
  async function refreshTotals(prefix = 's') {
    const msg = $('#cpnMsg');
    try {
      const q = await jsonApi('/api/cart/quote', { method: 'POST', body: { items: cart, coupon } });
      if ($('#' + prefix + 'Sub')) $('#' + prefix + 'Sub').textContent = money(q.subtotal);
      const row = $('#' + prefix + 'DiscRow'); if (row) { row.hidden = !q.discount; $('#' + prefix + 'Disc').textContent = '−' + money(q.discount); }
      if ($('#' + prefix + 'Tot')) $('#' + prefix + 'Tot').textContent = money(q.total);
      if (msg) { msg.style.color = q.error ? '#c00' : '#1a7f4b'; msg.textContent = q.error ? couponErr(q.error, q) : coupon ? t('couponApplied') : ''; }
      return q;
    } catch (e) { return null; }
  }
  function openCart() {
    cart = cartLines().map(({ productId, size, qty, max }) => ({ productId, size, qty: Math.min(qty, max) })).filter((i) => i.qty > 0); saveCart();
    const lines = cartLines(), est = lines.reduce((a, l) => a + unit(l.p) * l.qty, 0), count = lines.reduce((a, l) => a + l.qty, 0);
    drawer(`<div class="dh"><b>${t('cart')}</b><button data-close aria-label="${t('close')}">✕</button></div>
      <div class="db">${lines.length ? lines.map((l, i) => `<div class="line"><a data-link href="/product/${encodeURIComponent(l.p.slug)}"><img src="${img(l.p, 'product', 'uploads/t')}?w=480" alt=""></a>
        <div class="lc"><div class="top2"><span>${esc(L(l.p.name))}</span><span>${l.p.sale ? `<s class="price-old">${num(l.p.price)}</s>` : ''}${money(unit(l.p))}</span></div><span>${t('size')}: ${esc(szl(l.size))}</span>
        <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:auto"><div class="qty"><button data-q="${i}:-1">−</button><span>${num(l.qty)}</span><button data-q="${i}:1">+</button></div>
        <button class="link" data-rm="${i}">${t('remove')}</button></div></div></div>`).join('') : `<p class="empty">${t('emptyCart')}</p>`}</div>
      ${lines.length ? `<div class="df"><div class="coupon"><input id="cpn" dir="ltr" autocomplete="off" placeholder="${t('couponCode')}" value="${esc(coupon)}"><button class="btn ghost" id="cpnBtn">${t('apply')}</button></div><div id="cpnMsg" class="err"></div>
        <div class="sumrow"><span>${t('subtotal')} (${num(count)} ${t('items')})</span><span id="sSub">${money(est)}</span></div><div class="sumrow" id="sDiscRow" hidden><span>${t('discount')}</span><span id="sDisc"></span></div>
        <div class="sumrow total"><b>${t('total')}</b><b id="sTot">${money(est)}</b></div>${dpBox(est)}<button class="btn" id="goCheckout">${t('checkout')}</button></div>` : ''}`);
    const lines2 = cartLines();
    document.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { const [i, d] = b.dataset.q.split(':').map(Number); const l = lines2[i]; const it = cart.find((c) => c.productId === l.productId && c.size === l.size); it.qty = Math.max(1, Math.min(l.max, it.qty + d)); saveCart(); openCart(); }));
    document.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { const l = lines2[+b.dataset.rm]; cart = cart.filter((c) => !(c.productId === l.productId && c.size === l.size)); saveCart(); openCart(); }));
    const g = $('#goCheckout'); if (g) g.onclick = checkoutForm;
    if (lines.length) {
      const apply = () => { coupon = $('#cpn').value.trim(); ls.set('coupon', coupon); refreshTotals(); };
      $('#cpnBtn').onclick = apply; $('#cpn').onkeydown = (e) => e.key === 'Enter' && apply();
      refreshTotals();
    }
  }
  $('#cartBtn').onclick = openCart;

  // payment methods as a plain radio list: title, one line of detail, the brand mark at the end; sandbox notices in one muted line below
  const CARD_SVG = '<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><rect x="3" y="6.5" width="22" height="15"/><path d="M3 11.5h22"/><path d="M7 17h5"/></svg>';
  function payMethods() {
    const both = checkoutCfg.online && checkoutCfg.installment; let first = true;
    const row = (value, title, sub, mark) => { const on = first; first = false; return `<label class="pmopt${value === 'digipay' ? ' pmdp' : ''}"><input type="radio" name="pm" value="${value}" ${on ? 'checked' : ''}><span class="pmdot" aria-hidden="true"></span><span class="pmtx"><b>${title}</b><small>${sub}</small></span><span class="pmmark">${mark}</span></label>`; };
    const parts = [], notes = [];
    if (checkoutCfg.online) { parts.push(row('zibal', both ? t('payCard') : t('payOnline'), t('payCardSub'), CARD_SVG)); if (checkoutCfg.sandbox) notes.push(t('paySandbox')); }
    if (checkoutCfg.installment) { parts.push(row('digipay', t('payInstallment'), `<span id="dpSub">${t(promo().estimate === false ? 'dpPartsNo' : 'dpParts').replace('{c}', num(dpN())).replace('{n}', '…')}</span>`, `<img src="/img/digipay/wordmark-${lang === 'fa' ? 'fa' : 'en'}.png" alt="${t('dpName')}">`)); if (checkoutCfg.installmentSandbox) notes.push(t('payInstallmentSandbox')); }
    return parts.length ? `<fieldset class="paym"><legend>${t('payMethod')}</legend>${parts.join('')}${notes.length ? `<p class="pmnote">${notes.join(' ')}</p>` : ''}</fieldset>` : '';
  }
  function checkoutForm() {
    if (checkoutCfg.requireLogin && !me) return authDrawer(() => checkoutForm());
    drawer(`<div class="dh"><b>${t('checkout')}</b><button data-close aria-label="${t('close')}">✕</button></div><form class="form db" id="co">
      <label>${t('name')}<input name="name" required maxlength="100" autocomplete="name" value="${esc(me ? me.name : '')}"></label>
      ${me ? `<div class="sumrow"><span>${t('phone')}</span><b dir="ltr">${esc(me.phone)}</b></div>` : `<label>${t('phone')}<input name="phone" required inputmode="tel" dir="ltr" autocomplete="tel" placeholder="09xxxxxxxxx"></label>${checkoutCfg.requireLogin ? '' : `<button class="link" type="button" id="coLogin">${t('loginFaster')}</button>`}`}
      <label>${t('address')}<textarea name="address" rows="3" required maxlength="500" autocomplete="street-address">${esc(me ? me.address : '')}</textarea></label>
      <label>${t('note')}<textarea name="note" rows="2" maxlength="500"></textarea></label>
      ${payMethods()}
      <label class="check"><input type="checkbox" name="opt" ${me && me.marketingOptIn ? 'checked' : ''}> <span>${t('optInSms')}</span></label>
      <div class="sumrow"><span>${t('subtotal')}</span><span id="cSub"></span></div><div class="sumrow" id="cDiscRow" hidden><span>${t('discount')}</span><span id="cDisc"></span></div><div class="sumrow total"><b>${t('total')}</b><b id="cTot"></b></div>
      <div class="err" id="coErr"></div><button class="btn" type="submit" id="coSubmit">${t('placeOrder')}</button><button class="btn ghost" type="button" id="coBack">${t('back')}</button></form>`);
    $('#coBack').onclick = openCart; if ($('#coLogin')) $('#coLogin').onclick = () => authDrawer(() => checkoutForm());
    refreshTotals('c').then((q) => {
      const opt = document.querySelector('.pmdp'); if (!q || !opt) return;
      const sub = $('#dpSub'); if (sub && promo().estimate !== false) sub.textContent = t('dpParts').replace('{c}', num(dpN())).replace('{n}', money(Math.ceil(q.total / dpN())));
      const low = (checkoutCfg.installmentMin || 0) > q.total, inp = opt.querySelector('input');
      opt.classList.toggle('off', low); inp.disabled = low;
      if (low) { const z = document.querySelector('input[name=pm][value=zibal]'); if (z) z.checked = true; if (sub) sub.textContent = t('payInstallmentMin') + ': ' + money(checkoutCfg.installmentMin); }
    });
    if (checkoutCfg.online || checkoutCfg.installment) $('#coSubmit').textContent = t('payAndOrder');
    $('#co').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target, btn = f.querySelector('[type=submit]'); btn.disabled = true; $('#coErr').textContent = '';
      try {
        const j = await jsonApi('/api/orders', { method: 'POST', body: { name: f.name.value, phone: f.phone ? f.phone.value : undefined, address: f.address.value, note: f.note.value, items: cart, coupon, marketingOptIn: f.opt.checked, payOnline: !!(checkoutCfg.online || checkoutCfg.installment), method: f.pm ? f.pm.value : (checkoutCfg.online ? 'zibal' : 'digipay') } });
        cart = []; coupon = ''; ls.set('coupon', ''); saveCart(); await load(); if (me) await loadMe();
        if (j.payUrl) { drawer(`<div class="dh"><b>${t('checkout')}</b></div><div class="done"><p>${t('payRedirect')}</p></div>`); location.href = j.payUrl; return; }
        if (j.payError) return payResult('failed', j.orderId, j.payKey, (j.payError === 'installment_min' ? t('payInstallmentMin') + ': ' + money(j.min) : t('payErrGate')) + (j.payDetail && j.payError !== 'installment_min' ? ' (' + j.payDetail + ')' : ''));
        drawer(`<div class="dh"><b>${t('cart')}</b><button data-close aria-label="${t('close')}">✕</button></div><div class="done"><h2 class="display">${t('orderDone')}</h2><p>${t('orderNum')}: <b>${num(j.orderId)}</b></p><p>${t('orderMsg')}</p><div id="pushbox"></div><a class="btn ghost" data-link href="/order/${j.orderId}?k=${encodeURIComponent(j.payKey || '')}">${t('viewOrder')}</a><button class="btn" data-close>${t('continue')}</button></div>`);
        mountPush($('#pushbox'), { orderId: j.orderId, k: j.payKey });
      } catch (er) {
        const d = er.data || {}, c = d.error;
        if (er.status === 401) { btn.disabled = false; return authDrawer(() => checkoutForm()); }
        $('#coErr').textContent = er.status === 409 ? t('errStock') : c === 'invalid_customer' ? t('errInvalid') : c && c.startsWith('coupon_') ? couponErr(c, d) : t('errGeneric');
        if (er.status === 409) await load(); btn.disabled = false;
      }
    };
  }

  // ---------- customer login (SMS code) & account ----------
  let me = null, checkoutCfg = { requireLogin: false };
  // Digipay installments: shown only while the service is switched on (and the amount reaches the minimum)
  const promo = () => checkoutCfg.promo || {};
  const dpt = (k, fallbackKey) => { const v = (promo().text || {})[k] || {}; return (lang === 'fa' ? v.fa : v.en) || t(fallbackKey); }; // text set in the admin, else the built-in one
  const dpN = () => promo().count || 4;
  const dpOk = (price) => !!checkoutCfg.installment && price >= (checkoutCfg.installmentMin || 0);
  // banner for the shop front: the photos are real products picked at random on every visit (in stock, with a model photo, one per group)
  const dpPics = (src = data.products) => {
    const seen = new Set(), pool = src.filter((p) => p.images.some((i) => i.kind === 'model') && (!p.sizes.length || p.sizes.some((z) => z.stock > 0)));
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return pool.filter((p) => { const k = p.group || 'p' + p.id; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
  };
  const dpBanner = (src) => {
    if (!checkoutCfg.installment || promo().banner === false) return '';
    const pics = dpPics(src).map((p) => { const im = p.images.find((i) => i.kind === 'model'); return `<a class="dpb-pic" data-link href="/product/${encodeURIComponent(p.slug)}" aria-label="${esc(L(p.name))}"><img src="/uploads/t/${encodeURIComponent(im.file)}?w=480" alt="${esc(L(p.name))}" decoding="async"></a>`; }).join('');
    return `<div class="dpbwrap"><section class="dpban" aria-label="${t('dpTitle')}"><div class="dpb-text">
      <div class="dpb-lock"><span class="dpb-armova" data-slot="armova-logo"><img src="/img/brand/armova-mark-white.svg" alt="" width="258" height="178">${t('brand')}</span><i aria-hidden="true">×</i><span class="dpb-dp"><img class="dpb-ico" src="/img/digipay/icon.png" alt=""><img class="dpb-word" src="/img/digipay/wordmark-${lang === 'fa' ? 'fa' : 'en'}.png" alt="${t('dpName')}"></span></div>
      <h2 class="dpb-h">${esc(dpt('headline', 'dpBannerH'))}</h2>
      <div class="dpb-row"><p>${esc(dpt('sub', 'dpBannerP'))}</p><button class="dpb-cta" type="button" id="dpGo">${esc(dpt('cta', 'dpCta'))}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${lang === 'fa' ? 'M19 12H5M11 6l-6 6 6 6' : 'M5 12h14M13 6l6 6-6 6'}"/></svg></button></div>
    </div><div class="dpb-pics">${pics}<span class="dpb-four" aria-hidden="true"><b>${num(dpN())}</b><small>${t('dpInst')}</small></span></div></section></div>`;
  };
  const dpBox = (price) => (dpOk(price) && promo().product !== false ? `<div class="dpbox"><div class="dpb-top"><span>${t('dpTitle')}</span><img class="dpb-logo" src="/img/digipay/wordmark-${lang === 'fa' ? 'fa' : 'en'}.png" alt="${t('dpName')}"></div><b>${t(promo().estimate === false ? 'dpPartsNo' : 'dpParts').replace('{c}', num(dpN())).replace('{n}', money(Math.ceil(price / dpN())))}</b><small>${esc(dpt('fine', 'dpFine'))}</small></div>` : '');
  // back from the payment page (?pay=paid|failed|pending&order=ID&k=KEY) or a gateway error at checkout
  function payResult(state, id, key, note) {
    const ok = state === 'paid', wait = state === 'pending';
    drawer(`<div class="dh"><b>${t('cart')}</b><button data-close aria-label="${t('close')}">✕</button></div><div class="done payres ${ok ? 'ok' : wait ? 'wait' : 'bad'}"><span class="payico" aria-hidden="true">${ok ? '✓' : wait ? '…' : '✕'}</span><h2 class="display">${t(ok ? 'payPaidTitle' : wait ? 'payPendingTitle' : 'payFailTitle')}</h2>
      <p>${t('payRef')}: <b>${num(id)}</b></p><p>${esc(note || t(ok ? 'payPaidMsg' : wait ? 'payPendingMsg' : 'payFailMsg'))}</p><div id="pushbox"></div>${id && key ? `<a class="btn ghost" data-link href="/order/${id}?k=${encodeURIComponent(key)}">${t('viewOrder')}</a>` : ''}
      ${ok ? '' : `<button class="btn" id="payAgain">${t('payRetry')}</button>`}${me ? `<a class="btn ghost" data-link href="/account">${t('myOrders')}</a>` : ''}<button class="btn ${ok ? '' : 'ghost'}" data-close>${t('continue')}</button></div>`);
    mountPush($('#pushbox'), { orderId: id, k: key });
    const b = $('#payAgain'); if (b) b.onclick = async () => { b.disabled = true; try { const r = await jsonApi(`/api/orders/${id}/pay`, { method: 'POST', body: { key } }); location.href = r.payUrl; } catch { b.disabled = false; $('.done p:last-of-type').textContent = t('errGeneric'); } };
  }
  function payReturn() {
    const q = new URLSearchParams(location.search), st = q.get('pay'); if (!st) return;
    history.replaceState({}, '', location.pathname);
    payResult(['paid', 'pending'].includes(st) ? st : 'failed', Number(q.get('order')), q.get('k') || '');
  }
  async function loadMe() { try { const j = await jsonApi('/api/auth/me'); me = j.customer; checkoutCfg = j.checkout || checkoutCfg; } catch {} chrome(); pushSync(); }
  function authDrawer(after) {
    let phone = '', timer;
    const stepPhone = () => {
      drawer(`<div class="dh"><b>${t('login')}</b><button data-close aria-label="${t('close')}">✕</button></div><form class="form db" id="lf"><p class="muted">${t('loginHint')}</p>
        <label>${t('phone')}<input name="phone" required inputmode="tel" dir="ltr" autocomplete="tel" placeholder="09xxxxxxxxx" value="${esc(phone)}" autofocus></label><div class="err" id="lerr"></div><button class="btn" type="submit">${t('sendCode')}</button></form>`);
      $('#lf').onsubmit = async (e) => {
        e.preventDefault(); phone = e.target.phone.value; const btn = e.target.querySelector('button'); btn.disabled = true;
        try { const r = await jsonApi('/api/auth/otp/request', { method: 'POST', body: { phone } }); stepCode(r.dev || r.smsFailed, r.devCode, r.smsFailed); }
        catch (er) { const c = (er.data || {}).error; if (c === 'wait') return stepCode(false, undefined, false, er.data.retryIn); // a code was just sent and is still valid: go on to the code field
          $('#lerr').textContent = c === 'invalid_phone' ? t('invalidPhone') : c === 'wait' ? t('waitCode').replace('{n}', num(er.data.retryIn)) : c === 'too_many' ? t('tooManyCodes') : c === 'sms_failed' ? t('smsFailedCustomer') : t('errGeneric'); btn.disabled = false; }
      };
    };
    const stepCode = (dev, devCode, failed, wait) => {
      drawer(`<div class="dh"><b>${t('login')}</b><button data-close aria-label="${t('close')}">✕</button></div><form class="form db" id="vf"><p class="muted">${wait ? t('codeAlready') + ' ' : ''}${t('codeSentTo')} <b dir="ltr">${esc(phone)}</b></p>${dev ? `<p class="err" style="color:#8a5a00">${devCode ? `${failed ? t('smsFailedLocal') : t('devCodeIs')} <b dir="ltr">${devCode}</b>` : t('devOtpHint')}</p>` : ''}
        <label>${t('otpCode')}<input name="code" required inputmode="numeric" dir="ltr" autocomplete="one-time-code" maxlength="6" value="${devCode || ''}" autofocus></label>
        <label>${t('nameOptional')}<input name="name" maxlength="100" autocomplete="name"></label><div class="err" id="lerr"></div>
        <button class="btn" type="submit">${t('verify')}</button><button class="btn ghost" type="button" id="chg">${t('changeNumber')}</button><button class="link" type="button" id="rs" disabled></button></form>`);
      let left = wait || 60; const tick = () => { const b = $('#rs'); if (!b) return clearInterval(timer); b.disabled = left > 0; b.textContent = left > 0 ? t('resendIn').replace('{n}', num(left)) : t('resend'); left--; };
      clearInterval(timer); tick(); timer = setInterval(tick, 1000);
      $('#chg').onclick = stepPhone; $('#rs').onclick = async () => { try { await jsonApi('/api/auth/otp/request', { method: 'POST', body: { phone } }); left = 60; toast(t('codeResent')); } catch (er) { $('#lerr').textContent = t('errGeneric'); } };
      $('#vf').onsubmit = async (e) => {
        e.preventDefault(); const f = e.target, btn = f.querySelector('[type=submit]'); btn.disabled = true;
        try { const r = await jsonApi('/api/auth/otp/verify', { method: 'POST', body: { phone, code: f.code.value, name: f.name.value } }); me = r.customer; clearInterval(timer); chrome(); toast(t('welcomeBack')); if (after) after(); else { closeDrawer(); route(); } }
        catch (er) { $('#lerr').textContent = (er.data || {}).error === 'blocked' ? t('errGeneric') : t('wrongCode'); btn.disabled = false; }
      };
    };
    stepPhone();
  }
  const stepIdx = (s) => ({ new: 0, confirmed: 1, processing: 1, shipped: 2, out_for_delivery: 2, ready_pickup: 2, delivered: 3 }[s]);
  // ---------- push notifications (customer devices) ----------
  const P = window.ArmovaPush;
  const pushSync = () => { if (P && me) P.sync('/api/push/subscribe', { lang }).catch(() => {}); };
  // Fills `el` with the right thing for this device: the permission prompt, a status line, or a hint. always = account page (status is always shown).
  async function mountPush(el, ctx = {}, always = false) {
    if (!el || !P) return;
    const st = await P.state(), no = Number(ls.get('pushNo', 0)) > Date.now() - 14 * 864e5;
    let h = '';
    if (st === 'off' && (always || !no)) h = `<div class="pushc"><b>${t('pushTitle')}</b><p>${t('pushText')}</p><div class="prow"><button class="btn sm" type="button" data-pon>${t('pushEnable')}</button>${always ? '' : `<button class="link" type="button" data-pno>${t('pushLater')}</button>`}</div></div>`;
    else if (st === 'on' && always) h = `<div class="pushc on"><span>✓ ${t('pushOn')}</span><button class="link" type="button" data-poff>${t('pushOff')}</button></div>`;
    else if (st === 'denied' && always) h = `<div class="pushc"><p>${t('pushDenied')}</p></div>`;
    else if (st === 'install' && (always || !no)) h = `<div class="pushc"><b>${t('pushTitle')}</b><p>${t('pushIos')}</p>${always ? '' : `<div class="prow"><button class="link" type="button" data-pno>${t('pushLater')}</button></div>`}</div>`;
    else if (st === 'unsupported' && always) h = `<div class="pushc"><p>${t('pushUnsupported')}</p></div>`;
    el.innerHTML = h;
    const on = el.querySelector('[data-pon]'), nope = el.querySelector('[data-pno]'), off = el.querySelector('[data-poff]');
    if (on) on.onclick = async () => { on.disabled = true; try { const r = await P.enable('/api/push/key', '/api/push/subscribe', { lang, orderId: ctx.orderId, k: ctx.k }); if (r === 'on') toast(t('pushDone')); } catch { toast(t('errGeneric')); } mountPush(el, ctx, always); };
    if (nope) nope.onclick = () => { ls.set('pushNo', Date.now()); el.innerHTML = ''; };
    if (off) off.onclick = async () => { await P.disable('/api/push/unsubscribe'); mountPush(el, ctx, always); };
  }

  // ---------- one order: tracking, details and invoice ----------
  async function orderPage(id, k) {
    $('#app').innerHTML = `<section class="ordp"><p class="muted">…</p></section>`;
    let o; try { o = await jsonApi(`/api/orders/${id}${k ? '?k=' + encodeURIComponent(k) : ''}`); } catch {
      $('#app').innerHTML = `<section class="static"><h1 class="display">${t('orderDetails')}</h1><p>${t('orderNotFound')}</p>${me ? '' : `<button class="btn" id="ol" style="max-width:240px">${t('login')}</button>`}</section>`;
      const lb = $('#ol'); if (lb) lb.onclick = () => authDrawer(() => { closeDrawer(); orderPage(id, k); }); return;
    }
    const loc = lang === 'fa' ? 'fa-IR' : 'en-GB', dt = (ms) => new Date(ms).toLocaleString(loc, { dateStyle: 'medium', timeStyle: 'short' }), idx = stepIdx(o.status);
    const bad = ['cancelled', 'return_requested', 'return_approved', 'return_rejected', 'returned'].includes(o.status), p = o.payment, sh = o.shop || {};
    const steps = ['stPlaced', 'stConfirmed', 'stShipped', 'stDelivered'], gw = p ? (t('gw_' + p.gateway) === 'gw_' + p.gateway ? p.gateway : t('gw_' + p.gateway)) : '';
    const rows = o.items.map((i) => `<tr><td>${esc(L(i.name))}<small>${esc(szl(i.size))}</small></td><td>${money(i.price)}</td><td>${num(i.qty)}</td><td>${money(i.price * i.qty)}</td></tr>`).join('');
    $('#app').innerHTML = `<section class="ordp"><div class="ordtop"><h1 class="display">${t('orderNum')} ${num(o.id)}</h1><span class="stb ${bad ? 'bad' : ''}">${t('st_' + o.status)}</span><span class="paypill ${o.paymentStatus === 'paid' ? 'ok' : o.paymentStatus === 'unpaid' ? 'wait' : 'bad'}">${t('pay_' + o.paymentStatus)}</span></div>
      ${idx !== undefined && !bad ? `<div class="steps">${steps.map((s, i) => `<span class="${i <= idx ? 'on' : ''}">${t(s)}</span>`).join('')}</div>` : ''}
      ${o.trackingCode ? `<div class="oi"><span>${t('trackingCode')}</span><b dir="ltr">${esc(o.trackingCode)}</b></div>` : ''}
      <div class="oa">${o.canPay && (checkoutCfg.online || checkoutCfg.installment) ? `<button class="btn sm" id="opay">${t('payNow')}</button>` : ''}<button class="btn sm ghost" id="oprint">${t('printInvoice')}</button>${me ? `<a class="link" data-link href="/account">${t('myOrders')}</a>` : ''}</div>
      <div id="pushbox"></div>
      <h2>${t('orderTimeline')}</h2><ol class="tl">${[...o.history].sort((a, b) => b.at - a.at).map((h) => `<li><b>${h.status ? t('st_' + h.status) : t('payment') + ': ' + t('pay_' + h.payment)}</b><small>${dt(h.at)}</small></li>`).join('')}</ol>
      ${o.returnReason ? `<p class="muted">${t('returnReason')}: ${esc(o.returnReason)}</p>` : ''}
      <article class="invoice" id="invoice"><header class="ivh"><span class="ivb"><img src="/img/brand/armova-mark-black.svg" alt="" width="52" height="36"><b>${esc(sh.name || t('brand'))}</b></span><span class="ivm"><b>${t('invoice')}</b><small>${t('invoiceNo')}: ${num(o.id)}</small><small>${dt(o.createdAt)}</small></span></header>
        <div class="ivp"><div><h4>${t('seller')}</h4><p>${esc(sh.seller || sh.name || '')}${sh.phone ? `<br><span dir="ltr">${esc(sh.phone)}</span>` : ''}${sh.address ? `<br>${esc(sh.address)}` : ''}${sh.taxId ? `<br>${t('taxId')}: <span dir="ltr">${esc(sh.taxId)}</span>` : ''}</p></div>
          <div><h4>${t('buyer')}</h4><p>${esc(o.customer.name)}<br><span dir="ltr">${esc(o.customer.phone)}</span><br>${esc(o.customer.address)}${o.customer.note ? `<br><small>${t('note')}: ${esc(o.customer.note)}</small>` : ''}</p></div></div>
        <table class="ivt"><thead><tr><th>${t('product')}</th><th>${t('unitPrice')}</th><th>${t('qty')}</th><th>${t('rowTotal')}</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="ivs"><div><span>${t('subtotal')}</span><b>${money(o.subtotal)}</b></div>${o.discount ? `<div><span>${t('discountLbl')}${o.coupon ? ` (${esc(o.coupon)})` : ''}</span><b>−${money(o.discount)}</b></div>` : ''}<div class="gt"><span>${t('grandTotal')}</span><b>${money(o.total)}</b></div></div>
        ${p ? `<div class="ivpay"><b>${t('payInfo')}</b><span>${t('gateway')}: ${esc(gw)}${p.installment ? ` · ${t('installmentLbl')}` : ''}${p.test ? ` · ${t('testPay')}` : ''}</span>${p.ref ? `<span>${t('refNo')}: <bdi dir="ltr">${esc(p.ref)}</bdi></span>` : ''}${p.card ? `<span>${t('cardNo')}: <bdi dir="ltr">${esc(p.card)}</bdi></span>` : ''}${p.paidAt ? `<span>${t('paidAt')}: ${dt(p.paidAt)}</span>` : ''}</div>` : ''}
        ${sh.note ? `<p class="ivn">${esc(sh.note)}</p>` : ''}</article></section>`;
    $('#oprint').onclick = () => window.print();
    const pb = $('#opay'); if (pb) pb.onclick = async () => { pb.disabled = true; try { const r = await jsonApi(`/api/orders/${o.id}/pay`, { method: 'POST', body: { key: o.payKey } }); location.href = r.payUrl; } catch { pb.disabled = false; toast(t('payErrGate')); } };
    mountPush($('#pushbox'), { orderId: o.id, k: o.payKey });
  }

  async function accountPage() {
    if (!me) { $('#app').innerHTML = `<section class="static"><h1 class="display">${t('account')}</h1><p>${t('loginToSee')}</p><button class="btn" id="al" style="max-width:240px">${t('login')}</button></section>`; $('#al').onclick = () => authDrawer(() => { closeDrawer(); accountPage(); }); return; }
    let orders = []; try { orders = await jsonApi('/api/auth/orders'); } catch {}
    const steps = ['stPlaced', 'stConfirmed', 'stShipped', 'stDelivered'];
    $('#app').innerHTML = `<section class="acct"><h1 class="display">${t('account')}</h1>
      <form class="form prof" id="pf"><h2>${t('profile')}</h2><label>${t('name')}<input name="name" maxlength="100" value="${esc(me.name)}"></label><div class="sumrow"><span>${t('phone')}</span><b dir="ltr">${esc(me.phone)}</b></div>
        <label>${t('address')}<textarea name="address" rows="2" maxlength="500">${esc(me.address)}</textarea></label><label class="check"><input type="checkbox" name="opt" ${me.marketingOptIn ? 'checked' : ''}> <span>${t('optInSms')}</span></label>
        <div class="err" id="pe"></div><button class="btn" type="submit">${t('save')}</button><button class="btn ghost" type="button" id="lo">${t('logout')}</button></form>
      <div id="pushbox"></div>
      <h2>${t('myOrders')}</h2>${orders.map((o) => { const idx = stepIdx(o.status), bad = ['cancelled', 'return_requested', 'return_approved', 'return_rejected', 'returned'].includes(o.status); return `<div class="ord">
        <div class="oh"><b>${t('orderNum')} ${num(o.id)}</b><span>${new Date(o.createdAt).toLocaleDateString(lang === 'fa' ? 'fa-IR' : 'en-GB')}</span><span class="stb ${bad ? 'bad' : ''}">${t('st_' + o.status)}</span></div>
        ${idx !== undefined && !bad ? `<div class="steps">${steps.map((s, i) => `<span class="${i <= idx ? 'on' : ''}">${t(s)}</span>`).join('')}</div>` : ''}
        ${o.items.map((i) => `<div class="oi"><span>${esc(L(i.name))} · ${esc(szl(i.size))} ×${num(i.qty)}</span><span>${money(i.price * i.qty)}</span></div>`).join('')}
        <div class="oi tot"><b>${t('total')}</b><b>${money(o.total)}${o.discount ? ` <small>(−${num(o.discount)})</small>` : ''}</b></div>
        <div class="oi"><span>${t('payment')}</span><span class="paypill ${o.paymentStatus === 'paid' ? 'ok' : o.paymentStatus === 'unpaid' ? 'wait' : 'bad'}">${t('pay_' + o.paymentStatus)}</span></div>
        ${o.trackingCode ? `<div class="oi"><span>${t('trackingCode')}</span><b dir="ltr">${esc(o.trackingCode)}</b></div>` : ''}
        <div class="oa"><a class="link" data-link href="/order/${o.id}">${t('viewOrder')}</a>${(checkoutCfg.online || checkoutCfg.installment) && ['unpaid', 'failed'].includes(o.paymentStatus) && !['cancelled', 'returned'].includes(o.status) ? `<button class="btn sm" data-pay="${o.id}">${t('payNow')}</button>` : ''}${['new', 'confirmed'].includes(o.status) ? `<button class="link" data-cancel="${o.id}">${t('cancelOrder')}</button>` : ''}${o.status === 'delivered' ? `<button class="link" data-return="${o.id}">${t('returnOrder')}</button>` : ''}</div></div>`; }).join('') || `<p class="empty">${t('noOrders')}</p>`}</section>`;
    mountPush($('#pushbox'), {}, true);
    $('#lo').onclick = async () => { await jsonApi('/api/auth/logout', { method: 'POST' }).catch(() => {}); me = null; cart = cart; chrome(); go('/'); };
    $('#pf').onsubmit = async (e) => { e.preventDefault(); const f = e.target; try { const r = await jsonApi('/api/auth/me', { method: 'PUT', body: { name: f.name.value, address: f.address.value, marketingOptIn: f.opt.checked } }); me = r.customer; chrome(); toast(t('saved')); } catch { $('#pe').textContent = t('errGeneric'); } };
    $('#app').onclick = async (e) => {
      const pb = e.target.closest('[data-pay]');
      if (pb) { pb.disabled = true; try { const r = await jsonApi(`/api/orders/${pb.dataset.pay}/pay`, { method: 'POST', body: {} }); location.href = r.payUrl; } catch { pb.disabled = false; toast(t('payErrGate')); } return; }
      const b = e.target.closest('[data-cancel],[data-return]'); if (!b) return;
      try {
        if (b.dataset.cancel) { if (!confirm(t('confirmCancelOrder'))) return; await jsonApi(`/api/auth/orders/${b.dataset.cancel}/cancel`, { method: 'POST' }); }
        else { const reason = prompt(t('returnReason')); if (reason === null) return; await jsonApi(`/api/auth/orders/${b.dataset.return}/return`, { method: 'POST', body: { reason } }); }
        toast(t('saved')); accountPage();
      } catch { toast(t('errGeneric')); }
    };
  }

  // ---------- drawer ----------
  let drawerOpen = false;
  function drawer(html, cls = '') { const d = $('#drawer'); d.innerHTML = html; d.className = 'drawer on ' + cls; document.body.classList.add('lock'); $('#overlay').classList.add('on'); d.setAttribute('aria-hidden', 'false'); drawerOpen = true; }
  function closeDrawer() { document.body.classList.remove('lock'); $('#drawer').classList.remove('on'); $('#overlay').classList.remove('on'); $('#drawer').setAttribute('aria-hidden', 'true'); drawerOpen = false; }
  $('#overlay').onclick = closeDrawer;
  $('#drawer').addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeDrawer(); else if (e.target.closest('[data-lang]')) { closeDrawer(); toggleLang(); } else if (e.target.closest('[data-search]')) { closeDrawer(); openSearch(); } });
  addEventListener('keydown', (e) => e.key === 'Escape' && closeDrawer());

  // ---------- boot ----------
  async function load() {
    try { data = await (await fetch('/api/store')).json(); } catch { toast(t('errGeneric')); }
    paintSeals();
  }
  // ---------- search ----------
  // Matches products (name, colour, category, code, properties), categories and pages/FAQ; Persian and Arabic letter forms, digits and half-spaces are normalised.
  const norm = (v) => String(v || '').toLowerCase().replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[أإآ]/g, 'ا').replace(/ؤ/g, 'و').replace(/[ۀة]/g, 'ه').replace(/[\u064B-\u065F\u0670\u0640\u200c\u200d]/g, '').replace(/\s+/g, ' ').trim();
  const hl = (text, q) => { const words = String(q).trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); const e = esc(text); return words.length ? e.replace(new RegExp('(' + words.join('|') + ')', 'gi'), '<mark>$1</mark>') : e; };
  let sIdx = null, faqList = null;
  const sIndex = () => {
    if (sIdx && sIdx.src === data.products) return sIdx;
    const items = data.products.map((p) => {
      const name = norm(`${(p.name || {}).fa || ''} ${(p.name || {}).en || ''}`);
      const extra = norm([p.color && `${p.color.fa || ''} ${p.color.en || ''}`, p.sku, ...catPath(p.categoryId).map((c) => `${(c.name || {}).fa || ''} ${(c.name || {}).en || ''}`), ...(p.properties || []).map((r) => `${(r.value || {}).fa || ''} ${(r.value || {}).en || ''}`), L(p.description)].filter(Boolean).join(' '));
      return { p, name, extra, words: name.split(' ') };
    });
    return (sIdx = { src: data.products, items, cats: data.categories.map((c) => ({ c, name: norm(`${(c.name || {}).fa || ''} ${(c.name || {}).en || ''}`) })) });
  };
  const pageIndex = () => [
    { title: t('shop'), href: '/', n: norm(`${t('shop')} ${t('allProducts')}`) }, { title: t('about'), href: '/about', n: norm(`${t('about')} ${t('aboutText')}`) },
    { title: t('contact'), href: '/contact', n: norm(`${t('contact')} ${t('contactText')}`) }, { title: t('account'), href: '/account', n: norm(`${t('account')} ${t('myOrders')} ${t('login')}`) },
    ...(faqList || []).map((f) => ({ title: L(f.q), href: '/about', n: norm(`${L(f.q)} ${L(f.a)}`), faq: true })),
  ];
  function runSearch(q) {
    const tk = norm(q).split(' ').filter(Boolean); if (!tk.length) return { tk, products: [], cats: [], pages: [] };
    const ix = sIndex(), hits = [];
    for (const it of ix.items) {
      let sc = 0, ok = true;
      for (const w of tk) { if (it.words.some((x) => x.startsWith(w))) sc += 10; else if (it.name.includes(w)) sc += 6; else if (it.extra.includes(w)) sc += 2; else { ok = false; break; } }
      if (ok) hits.push({ p: it.p, sc: sc + (it.p.sizes.length && it.p.sizes.every((z) => z.stock === 0) ? 0 : 1) });
    }
    hits.sort((a, b) => b.sc - a.sc || b.p.createdAt - a.p.createdAt);
    return { tk, products: hits.map((x) => x.p), cats: ix.cats.filter((x) => tk.every((w) => x.name.includes(w))).map((x) => x.c).slice(0, 5), pages: pageIndex().filter((x) => tk.every((w) => x.n.includes(w))).slice(0, 5) };
  }
  const recents = () => ls.get('recentSearches', []);
  const saveRecent = (q) => { q = String(q || '').trim(); if (q.length > 1) ls.set('recentSearches', [q, ...recents().filter((x) => x !== q)].slice(0, 6)); };
  const catCount = (c) => data.products.filter((p) => descIds(c.id).has(p.categoryId)).length;
  const srItem = (p, q) => {
    const im = p.images.find((i) => i.kind === 'product') || p.images[0], out = p.sizes.length && p.sizes.every((z) => z.stock === 0), cat = data.categories.find((c) => c.id === p.categoryId);
    return `<a class="sr-item" data-link role="option" href="/product/${encodeURIComponent(p.slug)}"><span class="sr-img">${im ? `<img src="/uploads/t/${encodeURIComponent(im.file)}?w=120" alt="" decoding="async">` : ''}</span><span class="sr-tx"><b>${hl(L(p.name), q)}</b><small>${esc(cat ? L(cat.name) : '')}${p.color ? ' · ' + esc(L(p.color)) : ''}</small></span><span class="sr-pr${out ? ' out' : ''}">${out ? t('soldOut') : p.sale ? `<s>${num(p.price)}</s> ${money(unit(p))}` : money(unit(p))}</span></a>`;
  };
  const srChip = (c) => `<a class="sr-chip" data-link role="option" href="/category/${encodeURIComponent(c.slug)}">${esc(L(c.name))} <small>${num(catCount(c))}</small></a>`;
  let sEl = null, sQ = '', sAct = -1;
  const sItems = () => [...sEl.querySelectorAll('#srchOut .sr-item, #srchOut .sr-chip, #srchOut .sr-page')];
  const sSetAct = (n) => { const els = sItems(); if (!els.length) return; sAct = (n + els.length) % els.length; els.forEach((e, k) => { e.classList.toggle('act', k === sAct); e.setAttribute('aria-selected', k === sAct); }); els[sAct].scrollIntoView({ block: 'nearest' }); };
  function paintSearch() {
    const out = $('#srchOut'), q = sQ.trim(); sAct = -1;
    if (!q) {
      const rec = recents(), top = kids(null), fresh = data.products.slice(0, 4);
      out.innerHTML = `${rec.length ? `<div class="sr-sec"><div class="sr-h"><span>${t('searchRecent')}</span><button type="button" class="sr-link" data-clear>${t('searchClear')}</button></div><div class="sr-chips">${rec.map((r) => `<button type="button" class="sr-chip" data-q="${esc(r)}">${esc(r)}</button>`).join('')}</div></div>` : ''}
        <div class="sr-sec"><div class="sr-h"><span>${t('searchBrowse')}</span></div><div class="sr-chips">${top.map(srChip).join('')}</div></div>
        <div class="sr-sec"><div class="sr-h"><span>${t('searchNew')}</span></div><div class="sr-list" role="listbox">${fresh.map((p) => srItem(p, '')).join('')}</div></div>`;
      return;
    }
    const r = runSearch(q);
    if (!r.products.length && !r.cats.length && !r.pages.length) {
      out.innerHTML = `<div class="sr-none"><b>${esc(t('searchNone').replace('{q}', q))}</b><p>${t('searchTry')}</p><div class="sr-chips">${kids(null).map(srChip).join('')}</div></div>`; return;
    }
    out.innerHTML = `<div class="sr-cols"><div class="sr-sec">${r.products.length ? `<div class="sr-h"><span>${t('searchProducts')}</span><span>${num(r.products.length)}</span></div><div class="sr-list" role="listbox">${r.products.slice(0, 7).map((p) => srItem(p, q)).join('')}</div>${r.products.length > 7 ? `<a class="sr-all" data-link href="/search?q=${encodeURIComponent(q)}">${t('searchAll').replace('{n}', num(r.products.length))} →</a>` : ''}` : `<p class="sr-empty">${t('searchNone').replace('{q}', esc(q))}</p>`}</div>
      <div class="sr-side">${r.cats.length ? `<div class="sr-sec"><div class="sr-h"><span>${t('searchCats')}</span></div><div class="sr-chips">${r.cats.map(srChip).join('')}</div></div>` : ''}${r.pages.length ? `<div class="sr-sec"><div class="sr-h"><span>${t('searchPages')}</span></div><div class="sr-pages">${r.pages.map((x) => `<a class="sr-page" data-link role="option" href="${x.href}">${hl(x.title, q)}</a>`).join('')}</div></div>` : ''}</div></div>`;
    sSetAct(0);
  }
  const closeSearch = () => { if (!sEl) return; sEl.remove(); sEl = null; document.body.classList.remove('srch-lock'); const b = $('#searchBtn'); if (b) b.focus({ preventScroll: true }); };
  function openSearch(prefill = '') {
    if (sEl) { $('#srchIn').focus(); return; }
    closeDrawer && closeDrawer();
    if (!faqList) fetch('/api/faq').then((r) => r.json()).then((l) => { faqList = l; if (sEl && sQ.trim()) paintSearch(); }).catch(() => { faqList = []; });
    sEl = document.createElement('div'); sEl.id = 'srch'; sEl.className = 'srch'; sQ = prefill;
    sEl.innerHTML = `<div class="srch-bg" data-sx></div><div class="srch-panel" role="dialog" aria-modal="true" aria-label="${t('search')}"><div class="srch-in">
      <form class="srch-bar" id="srchForm" role="search"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>
        <input id="srchIn" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="${t('searchPh')}" aria-label="${t('search')}" aria-controls="srchOut" value="${esc(prefill)}">
        <button type="button" class="srch-x" data-sx aria-label="${t('close')}">✕</button></form>
      <div id="srchOut" aria-live="polite"></div><p class="srch-keys">${t('searchKeys')}</p></div></div>`;
    document.body.appendChild(sEl); document.body.classList.add('srch-lock');
    const inp = $('#srchIn'); paintSearch(); inp.focus();
    inp.addEventListener('input', () => { sQ = inp.value; paintSearch(); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sSetAct(sAct + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); sSetAct(sAct - 1); }
    });
    $('#srchForm').addEventListener('submit', (e) => {
      e.preventDefault(); const q = sQ.trim(), els = sItems();
      if (sAct >= 0 && els[sAct]) { saveRecent(q); els[sAct].click(); return; }
      if (q) { saveRecent(q); closeSearch(); go('/search?q=' + encodeURIComponent(q)); }
    });
    sEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-sx]')) return closeSearch();
      const rq = e.target.closest('[data-q]'); if (rq) { inp.value = sQ = rq.dataset.q; paintSearch(); inp.focus(); return; }
      if (e.target.closest('[data-clear]')) { ls.set('recentSearches', []); paintSearch(); return; }
      if (e.target.closest('a[data-link]')) { saveRecent(sQ); closeSearch(); } // the router (document click) takes it from here
    });
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sEl) { e.preventDefault(); closeSearch(); return; }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName) || (e.target && e.target.isContentEditable);
    if (((e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) && !sEl) { e.preventDefault(); openSearch(); }
  });
  $('#searchBtn').onclick = () => openSearch();
  function searchPage(q) {
    q = String(q || '').trim(); seo(t('seoSearch'), '', true);
    const r = runSearch(q);
    $('#app').innerHTML = `<section class="sp"><h1 class="display sp-title">${q ? esc(t('searchResultsFor').replace('{q}', q)) : t('search')}</h1>
      <form class="sp-bar" id="spForm" role="search"><input id="spIn" type="search" autocomplete="off" value="${esc(q)}" placeholder="${t('searchPh')}" aria-label="${t('search')}"><button class="btn" type="submit">${t('search')}</button></form>
      ${q ? `<p class="sp-count">${t('searchCount').replace('{n}', num(r.products.length))}</p>` : ''}
      ${r.products.length ? `<div class="grid ${ui.cols >= 8 ? 'dense' : ''}" style="--cols:${ui.cols}">${r.products.map((p) => cardHtml(p, false)).join('')}</div>`
        : q ? `<div class="sr-none sp-none"><b>${esc(t('searchNone').replace('{q}', q))}</b><p>${t('searchTry')}</p><div class="sr-chips">${kids(null).map(srChip).join('')}</div></div>` : `<div class="sr-chips sp-none">${kids(null).map(srChip).join('')}</div>`}</section>`;
    $('#spForm').onsubmit = (e) => { e.preventDefault(); const v = $('#spIn').value.trim(); if (v) { saveRecent(v); history.replaceState({}, '', '/search?q=' + encodeURIComponent(v)); route(); } };
    if (!q) $('#spIn').focus();
  }

  // ---------- connection hint ----------
  // Photos that fail to load (or a very slow round trip) are reported to /api/netreport; if the server confirms (the files exist, or the delay is real) a small notice suggests turning the VPN off. At most once a day.
  function showNetHint() {
    ls.set('netHint', Date.now());
    const el = document.createElement('div'); el.className = 'nethint'; el.setAttribute('role', 'status');
    el.innerHTML = `<span class="nh-ic" aria-hidden="true">!</span><p><b>${t('netTitle')}</b><span>${t('netBody')}</span></p><button type="button" aria-label="${t('close')}">✕</button>`;
    document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('on'));
    const close = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 300); };
    el.querySelector('button').onclick = close; setTimeout(close, 16000);
  }
  function netWatch() {
    if (ls.get('netHint', 0) > Date.now() - 864e5) return;
    const bad = new Set(); let timer = null, done = false;
    const name = (u) => { try { return decodeURIComponent(String(u).split('?')[0].split('/').pop()); } catch { return ''; } };
    const report = async (kind, rtt) => {
      if (done) return;
      try {
        const r = await fetch('/api/netreport', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, files: [...bad].slice(0, 6), rtt: rtt || 0 }) });
        if ((await r.json()).show) { done = true; showNetHint(); }
      } catch { if (kind === 'slow' && navigator.onLine !== false) { done = true; showNetHint(); } }
    };
    document.addEventListener('error', (e) => {
      const el = e.target; if (!el || el.tagName !== 'IMG') return;
      const u = el.currentSrc || el.src || ''; if (!/\/uploads\//.test(u)) return;
      bad.add(name(u)); clearTimeout(timer); timer = setTimeout(() => report('images'), 2500);
    }, true);
    addEventListener('load', async () => {
      const t0 = performance.now();
      try { await fetch('/api/netcheck?t=' + Date.now(), { cache: 'no-store' }); const rtt = Math.round(performance.now() - t0); if (rtt > 3500) report('slow', rtt); } catch { report('slow', 99999); }
    });
  }
  netWatch();

  (async () => { chrome(); if (window.UX) $('#app').innerHTML = `<div class="page-title display ux-skel" style="margin:70px 20px 60px;height:90px;width:40%"></div>${UX.skeletonGrid(8, ui.cols)}`; await Promise.all([load(), loadMe()]); route(); payReturn(); track('view'); })();
})();
