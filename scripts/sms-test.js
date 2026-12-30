// Send every transactional SMS once to one phone through your own Kavenegar line, then print the delivery reports.
//   node scripts/sms-test.js 09xxxxxxxxx [sender]        (sender defaults to 9982000845)
// The API key is read from KAVENEGAR_API_KEY, or typed at the prompt (hidden). It is not saved anywhere.
// Sample texts are used; no database is read or written. Advertising templates are never sent (service line).
const readline = require('readline');
const sms = require('../lib/sms');

const phone = sms.normPhone(process.argv[2]), sender = process.argv[3] || '9982000845';
const sample = { name: 'تست', orderId: '1001', total: '1,250,000', tracking: '123456789', code: '123456', store: 'آرمووا', product: 'هودی', size: 'M', stock: '2', customer: 'مشتری آزمایشی', reason: 'آزمایش', link: 'https://armovaa.ir' };

function askKey() {
  if (process.env.KAVENEGAR_API_KEY) return Promise.resolve(process.env.KAVENEGAR_API_KEY.trim());
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question('Kavenegar API key (paste with right-click or Ctrl+V, then Enter): ', (v) => { rl.close(); process.stdout.write(`\n${v.trim().length} characters received.\n`); resolve(v.trim()); });
    rl._writeToOutput = (s) => { if (!/[\r\n]/.test(s)) process.stdout.write('*'.repeat(s.length)); }; // show that something arrived, not what
  });
}

async function kv(key, endpoint, params) {
  const r = await fetch(`https://api.kavenegar.com/v1/${encodeURIComponent(key)}/${endpoint}.json`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!j.return || j.return.status !== 200) throw new Error(`${(j.return && j.return.status) || r.status}: ${(j.return && j.return.message) || 'error'}`);
  return [].concat(j.entries || []);
}

(async () => {
  if (!phone) { console.error('Usage: node scripts/sms-test.js 09xxxxxxxxx [sender]'); process.exit(1); }
  const key = await askKey();
  if (!key) { console.error('No API key.'); process.exit(1); }
  const [account] = await kv(key, 'account/info', {});
  console.log(`Account OK. Remaining credit: ${account && account.remaincredit} rial. Sender ${sender} -> ${phone}\n`);
  const list = sms.DEFAULT_TEMPLATES.filter((t) => t.group !== 'marketing'), sent = new Map();
  for (const t of list) {
    try {
      const [e] = await kv(key, 'sms/send', { receptor: phone, sender, message: sms.render(t.text, sample) });
      sent.set(String(e.messageid), t.key); console.log(`sent    ${t.key}`);
    } catch (err) {
      console.log(`FAILED  ${t.key}  ${err.message}`);
      if (!sent.size) { console.log('\nStopped: the first message was refused, the others would be too.'); process.exit(1); }
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  console.log('\nWaiting 60 seconds for delivery reports...');
  await new Promise((r) => setTimeout(r, 60000));
  if (sent.size) for (const r of await kv(key, 'sms/status', { messageid: [...sent.keys()].join(',') })) console.log(`${String(r.status).padStart(3)}  ${sent.get(String(r.messageid))}  ${r.statustext || ''}`);
  console.log('\nStatus 10 = delivered. 4 or 5 = still at the operator. 14 = the number blocks service SMS.');
})().catch((e) => { console.error(e.message); process.exit(1); });
