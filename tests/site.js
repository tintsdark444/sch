// node tests/site.js : uses the page as a website (served from /sch/web/, as GitHub Pages does) on a phone-sized screen.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), A = require('assert');
const root = path.join(__dirname, '..'), out = process.env.OUT, type = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { let u = q.url.split('?')[0]; if (!u.startsWith('/sch/')) { r.statusCode = 404; return r.end(); } u = u.slice(4); if (u.endsWith('/')) u += 'index.html';
  fs.readFile(path.join(root, u), (e, b) => { r.statusCode = e ? 404 : 200; r.setHeader('content-type', type[path.extname(u)] || 'application/octet-stream'); r.end(b); }); }).listen(0);
(async () => {
  const b = await chromium.launch(), x = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'America/New_York' }), p = await x.newPage(), errs = [], sent = [], missing = [], home = `http://localhost:${srv.address().port}/sch/`;
  p.on('pageerror', e => errs.push(String(e))); p.on('request', r => { if (r.method() !== 'GET' || !/^(http:\/\/localhost|blob:|data:|https:\/\/fonts\.)/.test(r.url())) sent.push(r.method() + ' ' + r.url()); }); p.on('response', r => { if (r.status() >= 400 && r.url().startsWith(home)) missing.push(r.url()); });
  await p.clock.install({ time: new Date('2026-12-25T19:00:00-05:00') }); await p.clock.resume();
  const shot = async n => { if (out) await p.screenshot({ path: path.join(out, n + '.png'), fullPage: true }); A(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' overflows'); };
  const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], rows = [['Lee, Ana', 'OFF', '9-5', '9-5', 'OFF', '12-8', '12-8', '9-1'], ['Rivera, Sam', '7:30-4:30', '7:30-3', 'OFF', '7:30-3', '7:30-3', 'CLOSED', '7:30-12'], ['Okafor, Ben', '1-9', 'OFF', '1-9', '1-9', 'OFF', '10-6', '2-9']];
  const art = await x.newPage(); await art.setContent(`<style>body{margin:0;background:#fff;font:15px Arial}table{border-collapse:collapse}td,th{border:1px solid #222;padding:9px 11px}</style><div id="s" style="width:760px;padding:16px;background:#fff"><h3>Schedule, week of Dec 20, 2026</h3><table><tr><th>Name</th>${D.map((d, i) => `<th>${d} ${20 + i}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`);
  const photo = await art.locator('#s').screenshot(); await art.close();
  const up = (buffer = photo) => p.setInputFiles('#file', { name: 's.png', mimeType: 'image/png', buffer });

  await p.goto(home); await p.waitForURL('**/sch/web/'); await p.getByText('Add your first schedule').waitFor(); A(await p.getByText('never leaves this device').count()); await shot('1-empty');
  await up(); await p.getByText('Which one is you?').waitFor({ timeout: 60000 }); await p.getByRole('button', { name: 'Rivera, Sam' }).click();
  await p.getByText('Check your shifts').waitFor({ timeout: 60000 }); await shot('2-check');
  A.equal(await p.locator('#fd').inputValue(), '2026-12-20'); await p.locator('#keep').click(); await p.getByText('Shifts saved').waitFor(); await shot('3-week');
  A.match(await p.locator('#hero').innerText(), /7:30\sAM – 12:00\sPM[\s\S]*Tomorrow/); A.equal(await p.locator('#total').innerText(), '36h'); A(await p.locator('#where').isVisible());
  console.log('PASS upload, pick a name, check, save');
  await p.reload(); await p.locator('#week').waitFor(); A.equal(await p.locator('#total').innerText(), '36h'); A.equal(await p.locator('#name').inputValue(), 'Rivera, Sam'); console.log('PASS still there after a reload');
  await up(); await p.getByText('Check your shifts').waitFor({ timeout: 60000 }); await p.getByText('Saving replaces').waitFor(); await p.locator('#quit').click(); console.log('PASS the name is remembered');
  const two = await x.newPage(); await two.clock.setFixedTime(new Date('2026-12-25T19:00:00-05:00')); await two.goto(home + 'web/'); await two.locator('#days [data-d="2026-12-22"]').click(); await two.locator('#s0').or(two.locator('#addsh')).first().click(); await two.locator('#s0').fill('10:00'); await two.locator('#e0').fill('12:00'); await two.locator('#dok').click(); await two.getByText('Day saved').waitFor();
  await p.waitForFunction(() => document.getElementById('total').textContent === '38h'); await two.getByRole('button', { name: 'Undo' }).click(); await p.waitForFunction(() => document.getElementById('total').textContent === '36h'); await two.close(); console.log('PASS edit, undo, and a second tab follows');
  await up(); await p.locator('#stop').click(); A(await p.locator('#home').isVisible()); await up(); await p.getByText('Check your shifts').waitFor({ timeout: 60000 }); await p.locator('#quit').click(); console.log('PASS stop, then read again');
  await up(Buffer.from('nope')); await p.getByText('couldn’t be opened').waitFor(); await p.locator('#quit').click();
  await up(await p.locator('header').screenshot()); await p.getByText('No work schedule was found').waitFor({ timeout: 60000 }); await p.locator('#quit').click(); console.log('PASS bad file, and a photo of something else');
  const fresh = await b.newContext(), q = await fresh.newPage(); await q.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } })); await q.goto(home + 'web/'); await q.getByText('blocking storage').waitFor(); console.log('PASS storage blocked: says so');
  A.deepEqual([errs, sent, missing], [[], [], []]); console.log('PASS no page errors, nothing missing, nothing sent anywhere');
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
