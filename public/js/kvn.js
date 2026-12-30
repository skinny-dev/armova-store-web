/* Loads Kavenegar's web push SDK on the shop. Not on an order page: its address carries the order's private key. */
(function () {
  if (location.pathname.startsWith('/order/')) return;
  const s = document.createElement('script');
  s.src = 'https://cdn.kavenegar.com/sdk/page.js?appId=5f0d4da2-1bcd-4bd0-9865-0a53fa38be49';
  s.defer = true; s.charset = 'utf-8';
  document.head.appendChild(s);
})();
