// Admin extension: one order in full (customer, items, payment, history, internal note) and a printable invoice.
(window.AdminExt = window.AdminExt || []).push((kit) => {
  const { $, esc, t, api, toast, modal, closeModal, num, nm, can, errMsg, st } = kit;

  const dict = {
    fa: {
      ovDetails: 'جزئیات', ovTitle: 'سفارش', ovCustomer: 'مشتری', ovItems: 'اقلام', ovTimeline: 'تاریخچه', ovPayment: 'پرداخت', ovGateway: 'درگاه', ovRef: 'شماره پیگیری', ovCard: 'کارت', ovState: 'وضعیت درگاه', ovError: 'خطا', ovInternal: 'یادداشت داخلی (مشتری نمی‌بیند)', ovPrint: 'چاپ فاکتور', ovSaved: 'ذخیره شد',
      ovCustNote: 'یادداشت مشتری', ovBy_customer: 'مشتری', ovBy_guest: 'مشتری (مهمان)', ovBy_zibal: 'زیبال', ovBy_digipay: 'دیجی‌پی', ovBy_staff: 'کارمند', ovInstallment: 'خرید اقساطی', ovTest: 'آزمایشی', ovPaidAt: 'زمان پرداخت', ovReturn: 'دلیل مرجوعی', ovSubtotal: 'جمع کالاها', ovDiscount: 'تخفیف', ovGrand: 'مبلغ قابل پرداخت', ovInvoice: 'فاکتور فروش', ovInvNo: 'شماره فاکتور', ovSeller: 'فروشنده', ovBuyer: 'خریدار', ovUnit: 'قیمت واحد', ovQty: 'تعداد', ovAmount: 'مبلغ', ovTax: 'شناسه اقتصادی', ovGw_zibal: 'زیبال', ovGw_digipay: 'دیجی‌پی', ovNoPay: 'پرداخت آنلاین انجام نشده',
    },
    en: {
      ovDetails: 'Details', ovTitle: 'Order', ovCustomer: 'Customer', ovItems: 'Items', ovTimeline: 'History', ovPayment: 'Payment', ovGateway: 'Gateway', ovRef: 'Reference no.', ovCard: 'Card', ovState: 'Gateway state', ovError: 'Error', ovInternal: 'Internal note (not visible to the customer)', ovPrint: 'Print invoice', ovSaved: 'Saved',
      ovCustNote: 'Customer note', ovBy_customer: 'Customer', ovBy_guest: 'Customer (guest)', ovBy_zibal: 'Zibal', ovBy_digipay: 'Digipay', ovBy_staff: 'Staff', ovInstallment: 'Installments', ovTest: 'test', ovPaidAt: 'Paid at', ovReturn: 'Return reason', ovSubtotal: 'Subtotal', ovDiscount: 'Discount', ovGrand: 'Total to pay', ovInvoice: 'Invoice', ovInvNo: 'Invoice no.', ovSeller: 'Seller', ovBuyer: 'Buyer', ovUnit: 'Unit price', ovQty: 'Qty', ovAmount: 'Amount', ovTax: 'Tax ID', ovGw_zibal: 'Zibal', ovGw_digipay: 'Digipay', ovNoPay: 'No online payment made',
    },
  };

  const loc = () => (kit.lang === 'fa' ? 'fa-IR' : 'en-GB');
  const dt = (ms) => (ms ? new Date(ms).toLocaleString(loc(), { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const by = (b) => (b === null || b === undefined || b === '' ? '' : typeof b === 'number' ? t('ovBy_staff') : t('ovBy_' + b) === 'ovBy_' + b ? String(b) : t('ovBy_' + b));
  const gw = (p) => (p ? (t('ovGw_' + p.gateway) === 'ovGw_' + p.gateway ? p.gateway : t('ovGw_' + p.gateway)) : '');
  let shopInfo = null;
  const seller = async () => { if (!shopInfo) { try { const s = await api('/settings'); shopInfo = { name: s.storeName || '', ...(s.invoice || {}) }; } catch { shopInfo = {}; } } return shopInfo; };

  const invoiceHtml = (o, sh) => {
    const p = o.payment, rows = o.items.map((i) => `<tr><td>${esc(nm(i.name))}<small>${esc(i.size)}</small></td><td>${num(i.price)}</td><td>${num(i.qty)}</td><td>${num(i.price * i.qty)}</td></tr>`).join('');
    return `<article class="invoice"><header class="ivh"><span class="ivb"><b>${esc(sh.name || 'Armova')}</b></span><span class="ivm"><b>${t('ovInvoice')}</b><small>${t('ovInvNo')}: ${num(o.id)}</small><small>${dt(o.createdAt)}</small></span></header>
      <div class="ivp"><div><h4>${t('ovSeller')}</h4><p>${esc(sh.sellerName || sh.name || '')}${sh.phone ? `<br>${esc(sh.phone)}` : ''}${sh.address ? `<br>${esc(sh.address)}` : ''}${sh.taxId ? `<br>${t('ovTax')}: ${esc(sh.taxId)}` : ''}</p></div>
        <div><h4>${t('ovBuyer')}</h4><p>${esc(o.customer.name)}<br>${esc(o.customer.phone)}<br>${esc(o.customer.address)}</p></div></div>
      <table class="ivt"><thead><tr><th>${t('name')}</th><th>${t('ovUnit')}</th><th>${t('ovQty')}</th><th>${t('ovAmount')}</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="ivs"><div><span>${t('ovSubtotal')}</span><b>${num(o.subtotal)}</b></div>${o.discount ? `<div><span>${t('ovDiscount')}${o.coupon ? ' (' + esc(o.coupon.code) + ')' : ''}</span><b>−${num(o.discount)}</b></div>` : ''}<div class="gt"><span>${t('ovGrand')}</span><b>${num(o.total)} ${t('currency')}</b></div></div>
      ${p ? `<div class="ivpay"><span>${t('ovGateway')}: ${esc(gw(p))}${p.isCredit ? ' · ' + t('ovInstallment') : ''}</span>${p.refNumber ? `<span>${t('ovRef')}: ${esc(p.refNumber)}</span>` : ''}${p.cardNumber ? `<span>${t('ovCard')}: ${esc(p.cardNumber)}</span>` : ''}${p.verifiedAt ? `<span>${t('ovPaidAt')}: ${dt(p.verifiedAt)}</span>` : ''}</div>` : ''}${sh.note ? `<p class="ivn">${esc(sh.note)}</p>` : ''}</article>`;
  };
  const INV_CSS = 'body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#111}.invoice{display:grid;gap:18px;max-width:820px;margin:auto}.ivh{display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:12px}.ivb{font-size:20px}.ivm{display:grid;gap:2px;text-align:end}.ivm small{color:#555}.ivp{display:grid;grid-template-columns:1fr 1fr;gap:18px}.ivp h4{margin:0 0 6px;font-size:12px;color:#666}.ivp p{margin:0;line-height:1.9;font-size:14px}.ivt{width:100%;border-collapse:collapse;font-size:14px}.ivt th,.ivt td{padding:8px;border-bottom:1px solid #ddd;text-align:start}.ivt th{background:#f2f2f2}.ivt small{display:block;color:#777}.ivs{display:grid;gap:6px;margin-inline-start:auto;min-width:260px}.ivs div{display:flex;justify-content:space-between;gap:24px}.ivs .gt{border-top:2px solid #111;padding-top:8px;font-size:17px}.ivpay{display:grid;gap:3px;font-size:13px;color:#444;border-top:1px dashed #bbb;padding-top:10px}.ivn{font-size:12px;color:#666;margin:0}';
  const print = async (o) => {
    const sh = await seller(), w = window.open('', '_blank'); if (!w) return toast(t('error'));
    w.document.write(`<!doctype html><html lang="${kit.lang}" dir="${kit.lang === 'fa' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${t('ovInvoice')} ${o.id}</title><style>${INV_CSS}</style></head><body>${invoiceHtml(o, sh)}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
  };

  async function show(o) {
    const p = o.payment, canManage = can('orders.manage');
    const hist = [...(o.history || [])].filter((h) => h.status || h.payment || h.note).sort((a, b) => b.at - a.at);
    modal(`<h1>${t('ovTitle')} #${num(o.id)} <small class="muted">${dt(o.createdAt)}</small></h1>
      <div class="chips"><span class="pill ${o.status === 'delivered' ? 'ok' : o.status === 'cancelled' ? 'bad' : 'warn'}">${st(o.status)}</span><span class="pill ${o.paymentStatus === 'paid' ? 'ok' : o.paymentStatus === 'unpaid' ? 'warn' : 'bad'}">${t('pay_' + (o.paymentStatus || 'unpaid')) === 'pay_' + (o.paymentStatus || 'unpaid') ? esc(o.paymentStatus || 'unpaid') : t('pay_' + (o.paymentStatus || 'unpaid'))}</span>${o.trackingCode ? `<span class="pill" dir="ltr">${esc(o.trackingCode)}</span>` : ''}</div>
      <h3>${t('ovCustomer')}</h3><dl class="kv"><dt>${t('name')}</dt><dd>${esc(o.customer.name)}</dd><dt>${t('phone')}</dt><dd dir="ltr"><a href="tel:${esc(o.customer.phone)}">${esc(o.customer.phone)}</a></dd><dt>${t('address')}</dt><dd>${esc(o.customer.address)}</dd>${o.customer.note ? `<dt>${t('ovCustNote')}</dt><dd>— ${esc(o.customer.note)}</dd>` : ''}</dl>
      <h3>${t('ovItems')}</h3>${o.items.map((i) => `<div class="citem">${i.image ? `<img src="/uploads/t/${encodeURIComponent(i.image)}?w=480" alt="">` : ''}<span>${esc(nm(i.name))}</span><small class="muted">${esc(i.size)} × ${num(i.qty)}</small><b>${num(i.price * i.qty)}</b></div>`).join('')}
      <dl class="kv"><dt>${t('ovSubtotal')}</dt><dd>${num(o.subtotal)}</dd>${o.discount ? `<dt>${t('ovDiscount')}${o.coupon ? ' · ' + esc(o.coupon.code) : ''}</dt><dd>−${num(o.discount)}</dd>` : ''}<dt>${t('total')}</dt><dd><b>${num(o.total)} ${t('currency')}</b></dd></dl>
      <h3>${t('ovPayment')}</h3>${p ? `<dl class="kv"><dt>${t('ovGateway')}</dt><dd>${esc(gw(p))}${p.isCredit ? ' · ' + t('ovInstallment') : ''}${p.sandbox ? ' · ' + t('ovTest') : ''}</dd><dt>${t('ovState')}</dt><dd dir="ltr">${esc(p.state || '')}${p.reason ? ' (' + esc(p.reason) + ')' : ''}</dd>
        ${p.trackId || p.providerId ? `<dt>ID</dt><dd dir="ltr">${esc(p.trackId || p.providerId)}</dd>` : ''}${p.refNumber ? `<dt>${t('ovRef')}</dt><dd dir="ltr">${esc(p.refNumber)}</dd>` : ''}${p.cardNumber ? `<dt>${t('ovCard')}</dt><dd dir="ltr">${esc(p.cardNumber)}</dd>` : ''}${p.verifiedAt ? `<dt>${t('ovPaidAt')}</dt><dd>${dt(p.verifiedAt)}</dd>` : ''}${p.error || p.lastError ? `<dt>${t('ovError')}</dt><dd dir="ltr">${esc(p.error || p.lastError)}</dd>` : ''}</dl>` : `<p class="muted">${t('ovNoPay')}</p>`}
      ${o.returnReason ? `<h3>${t('ovReturn')}</h3><p>${esc(o.returnReason)}</p>` : ''}
      <h3>${t('ovTimeline')}</h3><div class="tlist">${hist.map((h) => `<div class="citem"><span>${h.status ? st(h.status) : h.payment ? t('payment') + ': ' + (t('pay_' + h.payment) === 'pay_' + h.payment ? esc(h.payment) : t('pay_' + h.payment)) : esc(h.note)}</span><small class="muted">${dt(h.at)}${by(h.by) ? ' · ' + esc(by(h.by)) : ''}</small></div>`).join('')}</div>
      ${canManage ? `<label><span>${t('ovInternal')}</span><textarea id="ovn" rows="3" maxlength="1000">${esc(o.adminNote || '')}</textarea></label>` : (o.adminNote ? `<p class="muted">${esc(o.adminNote)}</p>` : '')}
      <div class="actions sticky"><button class="btn sec" id="x">${t('cancel')}</button><button class="btn sec" id="ovp">${t('ovPrint')}</button>${canManage ? `<button class="btn" id="ok">${t('save')}</button>` : ''}</div>`);
    $('#x').onclick = () => closeModal();
    $('#ovp').onclick = () => print(o);
    if ($('#ok')) $('#ok').onclick = async () => { try { Object.assign(o, await api('/orders/' + o.id, { method: 'PUT', body: { adminNote: $('#ovn').value } })); toast(t('ovSaved')); closeModal(true); } catch (e) { toast(errMsg(e)); } };
  }
  window.AdminOrders = { show, print };
  return { dict };
});
