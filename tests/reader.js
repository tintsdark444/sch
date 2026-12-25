// node tests/reader.js : draws made-up schedules, reads them in Chromium, compares every day.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const web = path.join(__dirname, '../web'), out = process.env.OUT;
const srv = http.createServer((q, r) => { const f = path.join(web, q.url.split('?')[0]); fs.readFile(f, (e, b) => { r.statusCode = e ? 404 : 200; r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/html'); r.end(b); }); }).listen(0);
const L = require('vm').runInNewContext(fs.readFileSync(path.join(web, 'index.html'), 'utf8').match(/<script id="logic">([\s\S]*?)<\/script>/)[1] + ';({readAnswer})');
const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const team = [['Lee, Ana', ['OFF', '9:00-5:00', '9:00-5:00', 'OFF', '12:00-8:00', '12:00-8:00', '9:00-1:00']], ['Rivera, Sam', ['7:30-4:30', '7:30-3:00', 'OFF', '7:30-3:00', '7:30-3:00', 'CLOSED', '7:30-12:00']], ['Okafor, Ben', ['1:00-9:00', 'OFF', '1:00-9:00', '1:00-9:00', 'OFF', '10:00-6:00', '2:00-9:00']], ['Novak, Mia', ['OFF', 'OFF', '6:00-2:00', '6:00-2:00', '6:00-2:00', '6:00-2:00', '6:00-2:00']]];
const sam = ['07:30-16:30', '07:30-15:00', '', '07:30-15:00', '07:30-15:00', '', '07:30-12:00'];
const table = (css, head = i => `${D[i]}<br>12/${20 + i}`, rows = team) => `<style>body{margin:0;background:#fff;font:22px Arial}#s{padding:40px;width:1500px;background:#fff}table{border-collapse:collapse;width:100%}td,th{padding:14px 10px;text-align:center}td:first-child{text-align:left}${css}</style><div id="s"><h2>Weekly Schedule 2026</h2><table><tr><th>Name</th>${D.map((_, i) => `<th>${head(i)}</th>`).join('')}</tr>${rows.map(([n, c]) => `<tr><td>${n}</td>${c.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>`;
const lined = 'td,th{border:2px solid #222}';
const list = (dark) => `<style>body{margin:0}#s{width:780px;padding:30px;font:30px Arial;background:${dark ? '#111' : '#fff'};color:${dark ? '#eee' : '#111'}}.r{display:flex;gap:40px;padding:26px 0;border-bottom:1px solid ${dark ? '#333' : '#ddd'}}.d{width:150px;font-weight:bold}</style><div id="s"><h3>My Schedule</h3>${D.map((d, i) => `<div class="r"><div class="d">${d}<br>Dec ${20 + i}</div><div>${['7:30 AM - 4:30 PM', '7:30 AM - 3:00 PM', 'Off', '7:30 AM - 3:00 PM', '7:30 AM - 3:00 PM', 'Off', '7:30 AM - 12:00 PM'][i]}</div></div>`).join('')}</div>`;
const H24 = team.map(([n, c]) => [n, n === 'Rivera, Sam' ? sam.map(x => x || 'OFF') : c.map(() => '14:00-22:00')]);
const withTotal = html => html.replace('</th></tr>', '</th><th>Total</th></tr>').replace(/<\/td><\/tr>/g, '</td><td>22.50</td></tr>');
const change = f => team.map(([n, c]) => [n, c.map(f)]);
const ampm = x => { const m = /^(\d+):(\d+)-(\d+):(\d+)$/.exec(x); if (!m) return x; const s = (+m[1] % 12) + (+m[1] === 12 || +m[1] < 6 ? 12 : 0) + m[2] / 60, a = h => (h % 24 < 12 ? 'AM' : 'PM'); let e = +m[3] % 12 + m[4] / 60; while (e <= s) e += 12; return [`${m[1]}:${m[2]} ${a(s)}`, `${m[3]}:${m[4]} ${a(e)}`]; };
const CASES = [
  ['totals column', withTotal(table(lined)), 'Rivera, Sam'],
  ['AM and PM, start over end', table(lined, undefined, change(x => { const a = ampm(x); return Array.isArray(a) ? a.join('<br>') : a; })), 'Rivera, Sam'],
  ['roles under the times', table(lined, undefined, change(x => /\d/.test(x) ? x + '<br>Register' : x)), 'Rivera, Sam'],
  ['empty cells for days off', table(lined, undefined, change(x => /\d/.test(x) ? x : '')), 'Rivera, Sam'],
  ['weekday names only', table(lined, i => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i]).replace('Weekly Schedule 2026', 'Week of Dec 20, 2026'), 'Rivera, Sam'],
  ['ruled table', table(lined), 'Sam Rivera'],
  ['table with no lines', table('tr:nth-child(even){background:#eee}'), 'Rivera, Sam'],
  ['24-hour table', table(lined, i => `${D[i]} ${20 + i}/12`, H24), 'Rivera, Sam'],
  ['tilted phone photo, shadow, blur', table(lined), 'Rivera, Sam', { turn: 2.5, photo: true }],
  ['small photo', table(lined), 'Rivera, Sam', { width: 900, photo: true }],
  ['app list', list(false), ''], ['app list, dark', list(true), ''],
];
(async () => {
  const b = await chromium.launch(), port = srv.address().port; let bad = 0;
  const art = await b.newPage({ viewport: { width: 1700, height: 1200 }, deviceScaleFactor: 2 }), p = await b.newPage(); p.on('pageerror', e => { console.log('page error', e); bad++; });
  await p.route('**/blank', r => r.fulfill({ contentType: 'text/html', body: '<script src="reader.js"></script>' })); await p.goto(`http://localhost:${port}/blank`);
  const run = (src, name, o) => p.evaluate(async ([src, name, o]) => {
    const im = new Image(); im.src = src; await im.decode(); let use = im;
    if (o) { const k = (o.width || im.width) / im.width, c = document.createElement('canvas'); c.width = im.width * k * 1.08; c.height = im.height * k * 1.2; const g = c.getContext('2d'); g.fillStyle = '#6b5a48'; g.fillRect(0, 0, c.width, c.height); g.translate(c.width / 2, c.height / 2); g.rotate((o.turn || 0) * Math.PI / 180); g.filter = 'blur(0.7px)'; g.drawImage(im, -im.width * k / 2, -im.height * k / 2, im.width * k, im.height * k); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'none';
      const s = g.createLinearGradient(0, 0, c.width, c.height); s.addColorStop(0, 'rgba(0,0,0,.05)'); s.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = s; g.fillRect(0, 0, c.width, c.height);
      const u = c.toDataURL('image/jpeg', 0.8); use = new Image(); use.src = u; await use.decode(); }
    const t = performance.now(), r = await Reader.read(use, name); return { r, ms: performance.now() - t, src: use.src };
  }, [src, name, o]);
  for (const [title, html, name, o] of CASES) {
    await art.setContent(html); const src = 'data:image/png;base64,' + (await art.locator('#s').screenshot()).toString('base64');
    const { r, ms, src: used } = await run(src, name, o); if (out) fs.writeFileSync(path.join(out, title.replace(/\W+/g, '-') + '.' + (o ? 'jpg' : 'png')), Buffer.from(used.split(',')[1], 'base64'));
    const got = r.days.map(d => d.shifts.map(s => s.start + '-' + s.end).join('+')), days = L.readAnswer(r, name || 'me', '2026-12-25').days?.map(d => d.date) || [];
    const ok = got.join() === sam.join() && days.join() === D.map((d, i) => '2026-12-' + (20 + i)).join(); if (!ok) bad++;
    console.log(ok ? 'PASS' : 'FAIL', title, Math.round(ms) + ' ms', 'flagged:', r.days.filter(d => d.unsure).length, ok ? '' : JSON.stringify({ got, days, people: r.people, row: r.row }));
  }
  // no name given: it asks, and lists everyone
  await art.setContent(table(lined)); const src = 'data:image/png;base64,' + (await art.locator('#s').screenshot()).toString('base64'), q = (await run(src, '')).r;
  const ask = q.days.length === 0 && q.people.join('|') === team.map(t => t[0]).join('|'); if (!ask) bad++; console.log(ask ? 'PASS' : 'FAIL', 'asks who you are', ask ? '' : JSON.stringify(q));
  await art.setContent('<div id="s" style="width:900px;height:600px;font:40px Arial;padding:40px">Grocery list<br>milk, eggs, bread</div>'); const n = (await run('data:image/png;base64,' + (await art.locator('#s').screenshot()).toString('base64'), '')).r; const none = !n.days.length && !n.people.length; if (!none) bad++; console.log(none ? 'PASS' : 'FAIL', 'not a schedule', none ? '' : JSON.stringify(n));
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
