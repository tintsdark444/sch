// Reads a schedule photo on this device, for the website version (inside Claude, Claude reads it instead).
// Tesseract finds the words; the code below works out the table: which column is which day, which row is
// yours, and what each cell says. The answer has the same shape as Claude's, so the page treats both alike.
const Reader = (() => {
  const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  const letters = t => t.toLowerCase().replace(/[^a-z]/g, '');

  function lev(a, b) {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; }
    return p[b.length];
  }
  // "Mon", "MON,", "Tues", "Wednesday", "Mon12/21" -> 0 to 6, else -1
  function weekday(t) {
    const s = (/^[^a-z0-9]*([a-z]+)/i.exec(t) || [])[1]?.toLowerCase() || '';
    if (s.length < 3) return -1;
    const i = WD.findIndex(d => d.startsWith(s) || (s === 'weds' && d[0] === 'w') || (s.length >= 6 && lev(s, d) <= 1));
    return i;
  }
  // a printed date -> {day, month, year}, or null
  function dateIn(t, bare) {
    let m = /(?<![\d:])(\d{1,2})\s?[\/.-]\s?(\d{1,2})(?:\s?[\/.-]\s?(\d{4}|\d{2}))?(?![\d:])/.exec(t);
    if (m && +m[1] <= 31 && +m[2] <= 31 && (+m[1] <= 12 || +m[2] <= 12) && +m[1] && +m[2]) return +m[1] <= 12 ? { month: +m[1], day: +m[2], year: m[3] ? +m[3] : null } : { month: +m[2], day: +m[1], year: m[3] ? +m[3] : null };
    m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(20\d\d))?(?!\d)/i.exec(t);
    if (m && +m[2] >= 1 && +m[2] <= 31) return { month: MON.indexOf(m[1].toLowerCase()) + 1, day: +m[2], year: m[3] ? +m[3] : null };
    m = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s*(20\d\d))?/i.exec(t);
    if (m && +m[1] >= 1 && +m[1] <= 31) return { month: MON.indexOf(m[2].toLowerCase()) + 1, day: +m[1], year: m[3] ? +m[3] : null };
    m = bare && /^\D{0,12}?(\d{1,2})(?:st|nd|rd|th)?\D?$/i.exec(t.trim());
    return m && +m[1] >= 1 && +m[1] <= 31 ? { month: null, day: +m[1], year: null } : null;
  }

  // ---- times ----
  const tidy = t => ' ' + t.replace(/[–—−~]/g, '-').replace(/\b(?:to|thru|til|until)\b/gi, '-').replace(/(?<=\d)[oO](?![a-z])/g, '0').replace(/(?<![a-z])[oO](?=[:\d])/gi, '0')
    .replace(/(?<![a-z])[lI|!](?=[\d:])/g, '1').replace(/(?<=\d)[lI|!](?![a-z])/g, '1').replace(/(?<![a-z])S(?=:\d\d)/g, '5').replace(/(?<![a-z])B(?=:\d\d)/g, '8')
    .replace(/(\d)\s*([ap])\s?\.?\s?m\b\.?/gi, (_, d, a) => d + a.toLowerCase() + 'm').replace(/(\d)\s*([ap])(?![a-z])/gi, (_, d, a) => d + a.toLowerCase() + 'm')
    .replace(/(\d{1,2})[.;,](\d{2})(?!\d)/g, '$1:$2').replace(/(\d)\s*:\s*(\d{2})/g, '$1:$2').replace(/\s+/g, ' ') + ' ';
  const T = '(\\d{1,2})(?::?(\\d{2}))?(am|pm)?', RANGE = new RegExp(`(?<![\\d:/])${T}\\s*-[\\s-]*${T}(?![\\d:/])`, 'g'), OPEN = new RegExp(`(?<![\\d:/])${T}\\s*-\\s*(close|closing|cl|end|finish)\\b`, 'gi'), ONE = new RegExp(`(?<![\\d:/.])(\\d{1,2})(?::(\\d{2})(am|pm)?|()(am|pm))(?![\\d:/])`, 'g');
  const good = (h, m) => h <= 24 && m <= 59, two = n => String(n).padStart(2, '0'), hm = x => two(Math.floor(x / 60) % 24) + ':' + two(x % 60);
  // 24-hour only if some time of the days says so (13:00 or later). A leading zero alone proves nothing, and 2026 is a year.
  const is24 = texts => { const s = texts.map(tidy).join('|'); return !/\d[ap]m/.test(s) && /(?<![\d:/])(?:(?:1[3-9]|2[0-4]):[0-5]\d|(?!20[2-9]\d)(?:1[3-9]|2[0-4])[0-5]\d)(?![\d/])/.test(s); };
  // With AM or PM missing, take the reading that makes the most ordinary shift.
  function pair(h1, m1, a1, h2, m2, a2, h24) {
    if (!good(h1, m1) || !good(h2, m2)) return null;
    if (h24 || h1 > 12 || h2 > 12 || h1 === 0) { const d = (h2 * 60 + m2 - h1 * 60 - m1 + 1440) % 1440 || 1440; return { start: hm(h1 * 60 + m1), end: hm(h2 * 60 + m2), unsure: d > 960 }; }
    const opts = (h, m, a) => (a ? [a] : ['am', 'pm']).map(x => (h % 12 + (x === 'pm' ? 12 : 0)) * 60 + m), all = [];
    for (const s of opts(h1, m1, a1)) for (const e of opts(h2, m2, a2)) { const d = (e - s + 1440) % 1440 || 1440, h = s / 60;
      all.push({ s, e, cost: Math.abs(d - 480) / 120 + (d < 60 || d > 960 ? 6 : 0) + (h >= 6 && h < 17 ? 0 : h >= 17 && h < 22 ? 0.5 : h >= 5 && h < 6 ? 0.8 : 1.6) }); }
    all.sort((x, y) => x.cost - y.cost);
    return { start: hm(all[0].s), end: hm(all[0].e), unsure: all.length > 1 && all[1].cost - all[0].cost < 0.45 };
  }
  const OFF = /^(?:off|day ?off|rdo|x+|none|n\/?a|[-–—_.,|\s]*)$/i;
  const KNOWN = ['off', 'closed', 'holiday', 'vacation', 'request', 'leave', 'sick', 'training'];
  // the words of one cell -> its shifts and a note
  function cell(textIn, h24) {
    const raw = textIn.trim().toLowerCase().replace(/0/g, 'o').replace(/[^a-z]/g, ''), known = !/\d[:.]?\d/.test(textIn) && KNOWN.find(k => lev(raw, k) <= (k.length > 5 ? 2 : k.length > 3 ? 1 : 0));   // CLOSELC is CLOSED, 0FF is OFF
    if (known) return { shifts: [], note: known === 'off' ? null : known[0].toUpperCase() + known.slice(1), unsure: false };
    const t = tidy(textIn), shifts = []; let rest = t, m;
    for (m of t.matchAll(RANGE)) { const p = pair(+m[1], +(m[2] || 0), m[3], +m[4], +(m[5] || 0), m[6], h24); if (p) { shifts.push({ ...p, label: null }); rest = rest.replace(m[0], ' '); } }
    for (m of rest.matchAll(OPEN)) { const p = pair(+m[1], +(m[2] || 0), m[3], +m[1], +(m[2] || 0), m[3], h24); if (p) { shifts.push({ start: p.start, end: null, label: 'Close', unsure: true }); rest = rest.replace(m[0], ' '); } }
    if (!shifts.length) { const one = [...t.matchAll(ONE)].map(x => [+x[1], +(x[2] || 0), x[3] || x[5]]);
      if (one.length === 2) { const p = pair(...one[0], ...one[1], h24); if (p) { shifts.push({ ...p, label: null }); rest = t.replace(ONE, ' '); } }
      else if (one.length === 1) { const p = pair(...one[0], ...one[0], h24); if (p) { shifts.push({ start: p.start, end: null, label: null, unsure: true }); rest = t.replace(ONE, ' '); } } }
    const word = rest.replace(/[^a-z' ]/gi, ' ').replace(/\s+/g, ' ').trim(), plain = textIn.replace(/\s+/g, ' ').trim();
    if (shifts.length) { if (word.length > 2 && shifts[0].label === null) shifts[0].label = word.slice(0, 40); return { shifts, note: null, unsure: shifts.some(s => s.unsure) }; }
    if (OFF.test(plain) || !word && !/\d/.test(plain)) return { shifts: [], note: null, unsure: false };
    if (word.length === 1 && !/\d/.test(plain)) return { shifts: [], note: word, unsure: true };   // a code such as D, or a smudge
    if (/\d/.test(plain)) return { shifts: [{ start: null, end: null, label: plain.slice(0, 40), unsure: true }], note: null, unsure: true };   // something is there, but it is no time
    return { shifts: [], note: word.slice(0, 40), unsure: !/^(off|req(uest)?|vac|vacation|holiday|closed|pto|sick|leave|annual|training)/i.test(word) };
  }

  // ---- the table ----
  const cx = w => (w.x0 + w.x1) / 2, cy = w => (w.y0 + w.y1) / 2, ht = w => w.y1 - w.y0;
  const join = ws => { const l = lines(ws); return l.map(x => x.words.map(w => w.text).join(' ')).join(' '); };
  function lines(ws) {
    const out = [];
    for (const w of [...ws].sort((a, b) => cy(a) - cy(b))) { const l = out.findLast(o => Math.abs(o.y - cy(w)) < 0.6 * Math.max(o.h, Math.min(ht(w), o.h * 1.5))); if (l) { l.words.push(w); l.y = med(l.words.map(cy)); l.h = med(l.words.map(ht)); } else out.push({ y: cy(w), h: ht(w), words: [w] }); }
    out.forEach(l => l.words.sort((a, b) => a.x0 - b.x0));
    return out.sort((a, b) => a.y - b.y);
  }
  const headLike = w => { const d = weekday(w.text); if (d >= 0) return { ...w, w: d }; return /^\W*\d{1,2}[\/.-]\d{1,2}([\/.-]\d{2,4})?\W*$/.test(w.text) && !/:/.test(w.text) && dateIn(w.text) ? { ...w, w: -1 } : null; };
  // Finds the days: across the top ('grid') or down the side ('list').
  function findDays(words) {
    const all = words.map(headLike).filter(Boolean), runs = [];
    const chain = (list, near) => { for (const s of list) { const r = runs.findLast(r => r.kind === near.kind && near.ok(r.at(-1), s)); if (r) r.push(s); else runs.push(Object.assign([s], { kind: near.kind })); } };
    chain([...all].sort((a, b) => a.x0 - b.x0), { kind: 'grid', ok: (p, s) => Math.abs(cy(p) - cy(s)) < 0.9 * Math.max(ht(p), ht(s)) && s.x0 > p.x1 - 2 && (p.w >= 0) === (s.w >= 0) && !(p.w >= 0 && p.w === s.w) });
    chain([...all].sort((a, b) => a.y0 - b.y0), { kind: 'list', ok: (p, s) => Math.abs(p.x0 - s.x0) < 2.5 * Math.max(ht(p), ht(s)) && s.y0 > p.y1 - 4 && (p.w >= 0) === (s.w >= 0) && !(p.w >= 0 && p.w === s.w) });
    const score = r => Math.min(r.length, 7) * 10 + (r[0].w >= 0 ? 5 : 0) + (r.kind === 'grid' ? 1 : 0);
    return runs.filter(r => r.length >= 3).sort((a, b) => score(b) - score(a))[0] || null;
  }
  function slope(run) {   // how far the photo is turned, from the line of the days
    const g = run.kind === 'grid', u = run.map(g ? cx : cy), v = run.map(g ? cy : w => w.x0), mu = u.reduce((a, b) => a + b) / u.length, mv = v.reduce((a, b) => a + b) / v.length;
    const k = u.reduce((s, x, i) => s + (x - mu) * (v[i] - mv), 0) / (u.reduce((s, x) => s + (x - mu) ** 2, 0) || 1);
    return g ? k : -k;
  }
  // Fills in a day whose heading was not read, from the gap that it leaves.
  function fill(run, pos, words) {
    const steps = run.slice(1).map((s, i) => (pos(s) - pos(run[i])) / (s.w >= 0 && run[i].w >= 0 ? (s.w - run[i].w + 7) % 7 || 7 : 1)), pitch = med(steps), out = [];
    run.forEach((s, i) => { const p = run[i - 1];
      if (p) { const n = Math.round((pos(s) - pos(p)) / pitch), k = s.w >= 0 && p.w >= 0 ? (s.w - p.w + 7) % 7 || 7 : n; if (n > 1 && n < 7 && n === k) for (let j = 1; j < n; j++) out.push({ at: pos(p) + pitch * j, w: p.w < 0 ? -1 : (p.w + j) % 7, made: true }); }
      out.push({ at: pos(s), w: s.w, src: s }); });
    if (run.kind === 'grid') for (const side of [-1, 1]) while (out.length < 7) { const e = side < 0 ? out[0] : out.at(-1), at = e.at + side * pitch;   // an end column with an unread heading
      if (!words.some(w => Math.abs(cx(w) - at) < pitch * 0.3 && Math.abs(cy(w) - cy(run[0])) < ht(run[0]) * 1.2 && !/tot|hour|hrs|name|empl|staff/i.test(w.text) && !/^\W*$/.test(w.text))) break;
      const c = { at, w: e.w < 0 ? -1 : (e.w + side + 7) % 7, made: true }; if (side < 0) out.unshift(c); else out.push(c); }
    return { days: out, pitch };
  }
  const same = (a, b) => { const A = a.toLowerCase().split(/[^a-z]+/).filter(x => x.length > 1), B = b.toLowerCase().split(/[^a-z]+/).filter(x => x.length > 1);   // how well a printed name fits, 0 to 1
    if (!A.length || !B.length) return 0; const hit = A.filter(x => B.some(y => lev(x, y) <= (Math.min(x.length, y.length) >= 5 ? 1 : 0) || (x.length >= 6 && lev(x, y) <= 2))).length; return hit / Math.min(A.length, B.length); };
  function who(people, name) { if (!name) return -1; const s = people.map(p => letters(p.name) === letters(name) ? 2 : same(p.name, name)), top = Math.max(...s, 0); return top >= 0.5 && s.filter(x => x === top).length === 1 ? s.indexOf(top) : -1; }

  // words -> the days, the people, and for each day the box of a person's cell
  function layout(words) {
    const run = findDays(words); if (!run) return null;
    const h = med(run.map(ht)), clean = words.filter(w => !/^\W*$/.test(w.text) || /^[-–—]+$/.test(w.text));
    if (run.kind === 'grid') {
      const { days, pitch } = fill(run, cx, words), y0 = Math.min(...run.map(w => w.y0)), yh = med(run.map(cy));
      days.forEach((d, i) => { d.x0 = i ? (days[i - 1].at + d.at) / 2 : d.at - pitch / 2; d.x1 = i < days.length - 1 ? (d.at + days[i + 1].at) / 2 : d.at + pitch / 2; });
      const dated = days.map(d => { const near = clean.filter(w => cx(w) > d.x0 && cx(w) < d.x1 && Math.abs(cy(w) - yh) < 2.4 * h), own = d.src ? dateIn(d.src.text, true) : null; return own || dateIn(join(near)) || near.map(w => weekday(w.text) < 0 && !/[-:]/.test(w.text) ? dateIn(w.text, true) : null).find(Boolean) || null; });
      const dateRow = clean.filter(w => cy(w) > yh + 0.6 * h && cy(w) < yh + 2.4 * h && cx(w) > days[0].x0 && dateIn(w.text, true) && !/[-:]/.test(w.text)), top = dateRow.length >= 3 ? Math.max(...dateRow.map(w => w.y1)) : Math.max(...run.map(w => w.y1));
      const body = clean.filter(w => cy(w) > top), inCols = body.filter(w => cx(w) > days[0].x0 && cx(w) < days.at(-1).x1);
      const lastRow = Math.max(0, ...inCols.filter(w => /\d|off|x/i.test(w.text)).map(cy)) + h;
      const people = lines(body.filter(w => cx(w) < days[0].x0 && cy(w) < lastRow)).map(l => ({ y: l.y, h: l.h, name: l.words.map(w => w.text).join(' ').replace(/[^\p{L},.' -]/gu, ' ').replace(/\s+/g, ' ').replace(/^[ ,.'-]+|[ ,'-]+$/g, '') }))
        .filter(p => letters(p.name).length >= 2 && !/^(name|names|employee|employees|staff|total|totals|hours|hrs|week|schedule|shift|shifts|position|role|notes?|day|date)$/i.test(p.name.trim()));
      const gaps = people.slice(1).map((p, i) => p.y - people[i].y), rowH = gaps.length ? med(gaps) : 0;
      // Names can stand at the top of their row with the times under them, or in its middle.
      let topped = false;
      if (rowH > 2 * h) { const off = inCols.map(w => { const p = people.findLast(p => p.y <= cy(w) + 0.5 * h); return p ? (cy(w) - p.y) / rowH : null; }).filter(x => x !== null && x < 1); topped = off.length > 3 && off.filter(x => x > 0.62).length < off.length * 0.08 && off.filter(x => x > 0.25).length > off.length * 0.2; }
      people.forEach((p, i) => { const a = people[i - 1], b = people[i + 1];
        p.y0 = Math.max(top, topped ? p.y - 0.8 * h : a ? (a.y + p.y) / 2 : rowH ? p.y - rowH / 2 : top); p.y1 = b ? (topped ? b.y - 0.8 * h : (p.y + b.y) / 2) : p.y + (rowH ? (topped ? rowH - 0.8 * h : rowH / 2) : 1.2 * h); });
      const bottom = lastRow, box = p => days.map(d => ({ x0: d.x0, x1: d.x1, y0: p ? p.y0 : top, y1: p ? p.y1 : bottom }));
      return { kind: 'grid', days, dated, people, box, words: clean, h, title: clean.filter(w => cy(w) < y0 || cy(w) > lastRow) };
    }
    const { days, pitch } = fill(run, cy, words), x1 = Math.max(...run.map(w => w.x1)), right = Math.max(...words.map(w => w.x1)) + h;
    // Rows that start under the day's name (an app's list) or stand beside it.
    const beside = clean.filter(w => w.x0 > x1), low = beside.filter(w => { const d = days.findLast(d => d.at <= cy(w) + 0.5 * h); return d && (cy(w) - d.at) / pitch > 0.6; }).length, topped = beside.length > 3 && low < beside.length * 0.08 && pitch > 2.5 * h;
    days.forEach((d, i) => { const a = days[i - 1]?.at ?? d.at - pitch, b = days[i + 1]?.at ?? d.at + pitch; d.y0 = topped ? d.at - 0.9 * h : (a + d.at) / 2; d.y1 = topped ? b - 0.9 * h : (d.at + b) / 2; });
    const dated = days.map(d => { const row = clean.filter(w => cy(w) > d.y0 && cy(w) < d.y1), left = row.filter(w => w.x0 < x1 + 9 * h); d.used = null;
      for (const l of lines(left)) { const t = l.words.map(w => w.text).join(' ').replace(/\s*(?:\d{1,2}[:.]\d{2}|\d{1,2}\s*[ap]m).*$/i, ''), g = dateIn(t.replace(/^\W*[a-z]+/i, m => weekday(m) >= 0 ? '' : m), false) || dateIn(t, true); if (g) { const n = l.words.findIndex(w => new RegExp(`(^|\\D)0?${g.day}(\\D|$)`).test(w.text)); d.used = n >= 0 ? l.words[n].x1 : null; return g; } } return null; });
    const box = () => days.map(d => ({ x0: Math.max(d.src ? d.src.x1 : x1, d.used ?? 0) + 2, x1: right, y0: d.y0, y1: d.y1 }));
    return { kind: 'list', days, dated, people: [], box, words: clean, h, title: clean.filter(w => cy(w) < days[0].y0) };
  }

  const inside = (w, b) => cx(w) > b.x0 && cx(w) < b.x1 && cy(w) > b.y0 && cy(w) < b.y1;
  // A date in the title ("Week of Dec 21", "12/21/2026 - 12/27/2026") dates the columns that have none.
  function titleDate(L) {
    if (L.dated.some(Boolean)) return; const t = lines(L.title).map(l => l.words.map(w => w.text).join(' ')).find(s => dateIn(s)); if (!t) return;
    const d = dateIn(t), y = d.year ? (d.year < 100 ? 2000 + d.year : d.year) : new Date().getFullYear(), w = new Date(y, d.month - 1, d.day).getDay(), i = /end/i.test(t) ? L.days.length - 1 : 0;
    const k = L.days[i].w === w || L.days[i].w < 0 ? i : L.days.findIndex(x => x.w === w); L.dated[k < 0 ? i : k] = d;
  }

  // ---- pictures ----
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  // Gray, with shadows evened out and the table's ruled lines taken away.
  function prepare(img, W, H, turn) {
    const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.translate(c.width / 2, c.height / 2); g.rotate(-turn); g.drawImage(img, -c.width / 2, -c.height / 2, c.width, c.height); g.setTransform(1, 0, 0, 1, 0, 0);
    const w = c.width, h = c.height, id = g.getImageData(0, 0, w, h), p = id.data, n = w * h, v = new Float32Array(n); let sum = 0;
    for (let i = 0; i < n; i++) sum += v[i] = 0.3 * p[4 * i] + 0.59 * p[4 * i + 1] + 0.11 * p[4 * i + 2];
    if (sum / n < 105) for (let i = 0; i < n; i++) v[i] = 255 - v[i];   // light text on a dark screen
    const S = 24, gw = Math.ceil(w / S), gh = Math.ceil(h / S), bg = new Float32Array(gw * gh);   // the paper's brightness, block by block
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const a = []; for (let j = y * S; j < Math.min(h, y * S + S); j += 3) for (let i = x * S; i < Math.min(w, x * S + S); i += 3) a.push(v[j * w + i]); a.sort((q, r) => q - r); bg[y * gw + x] = a[Math.floor(a.length * 0.85)]; }
    const at = (x, y) => bg[Math.max(0, Math.min(gh - 1, y)) * gw + Math.max(0, Math.min(gw - 1, x))];
    for (let y = 0; y < h; y++) { const fy = y / S - 0.5, y0 = Math.floor(fy), ty = fy - y0; for (let x = 0; x < w; x++) { const fx = x / S - 0.5, x0 = Math.floor(fx), tx = fx - x0;
      const b = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty; v[y * w + x] = Math.max(0, Math.min(255, v[y * w + x] / Math.max(40, b) * 245)); } }
    const LONG = Math.max(70, Math.round(w / 30)), kill = new Uint8Array(n), DARK = 190;
    for (let y = 0; y < h; y++) for (let x = 0, r = 0; x <= w; x++) if (x < w && v[y * w + x] < DARK) r++; else { if (r >= LONG) for (let k = x - r; k < x; k++) kill[y * w + k] = 1; r = 0; }
    for (let x = 0; x < w; x++) for (let y = 0, r = 0; y <= h; y++) if (y < h && v[y * w + x] < DARK) r++; else { if (r >= LONG) for (let k = y - r; k < y; k++) kill[k * w + x] = 1; r = 0; }
    for (let i = 0; i < n; i++) { const q = kill[i] ? 255 : v[i]; p[4 * i] = p[4 * i + 1] = p[4 * i + 2] = q; p[4 * i + 3] = 255; }
    g.putImageData(id, 0, 0); return c;
  }
  function crop(c, b, h) {   // 1 cell, enlarged so that its letters are about 38 pixels tall
    const w = b.x1 - b.x0, t = b.y1 - b.y0, k = Math.max(1, Math.min(4, 38 / h)), o = canvas(w * k + 40, t * k + 40), g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height); g.imageSmoothingQuality = 'high'; g.drawImage(c, b.x0, b.y0, w, t, 20, 20, w * k, t * k); return o;
  }

  // ---- Tesseract ----
  let worker = null, say = () => {}, last = null;
  const here = document.currentScript?.src || location.href, file = f => new URL('ocr/' + f, here).href;
  const script = src => new Promise((ok, no) => { const s = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => no({ code: 'reader_unavailable' }) }); document.head.append(s); });
  async function engine() {
    if (!self.Tesseract) await script(file('tesseract.min.js'));
    return worker ||= await Tesseract.createWorker('eng', 1, { workerPath: file('worker.min.js'), corePath: file('tesseract-core-simd-lstm.wasm.js'), langPath: file('').replace(/\/$/, ''), workerBlobURL: false, logger: m => m.status === 'recognizing text' && say(m.progress) });
  }
  async function scan(c, mode) {
    const w = await engine(); await w.setParameters({ tessedit_pageseg_mode: mode, user_defined_dpi: '200' });
    const { data } = await w.recognize(c, {}, { blocks: true, text: false });
    return (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))).map(w => ({ text: w.text, conf: w.confidence, ...w.bbox }));
  }

  // img: a loaded image. Returns {people, row, days} like Claude's answer; row null and no days = ask who.
  async function read(img, name, { signal, progress = () => {} } = {}) {
    const stop = () => { worker?.terminate(); worker = null; }; signal?.addEventListener('abort', stop, { once: true });
    const check = () => { if (signal?.aborted) throw { code: 'cancelled' }; };
    const work = async () => {
      if (last?.img !== img) {
        const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, k = Math.min(3200 / Math.max(W, H), Math.max(1, 2400 / Math.max(W, H))); let turn = 0, c, words, L;
        for (let i = 0; i < 2; i++) { say = p => progress(i * 0.35 + p * 0.35); c = prepare(img, W * k, H * k, turn); words = (await scan(c, '11')).filter(w => w.conf > 20 || /\d/.test(w.text)); check(); L = layout(words); const s = L ? Math.atan(slope(findDays(words))) : 0; if (Math.abs(s) < 0.006 || Math.abs(s) > 0.35) break; turn += s; }
        last = { img, c, L };
      }
      const { c, L } = last; if (!L) return { people: [], row: null, days: [] };
      const names = L.people.map(p => p.name); let me = L.people[who(L.people, name)] || null;
      if (L.people.length > 1 && !me) return { people: names, row: null, days: [] };
      if (L.people.length === 1) me = L.people[0];
      titleDate(L); const boxes = L.box(me), days = [], first = boxes.map(b => join(L.words.filter(w => inside(w, b)))), h24 = is24((L.kind === 'grid' ? L.words.filter(w => cx(w) > L.days[0].x0 && cx(w) < L.days.at(-1).x1 && cy(w) > (L.people[0]?.y0 ?? 0)) : L.words).map(w => w.text));
      say = () => {};
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i], ws = L.words.filter(w => inside(w, b)), again = await scan(crop(c, b, L.h), '6'); check(); progress(0.7 + 0.3 * (i + 1) / boxes.length);
        const A = cell(first[i], h24), B = cell(join(again), h24), key = r => r.shifts.map(s => s.start + s.end).join(), has = r => r.shifts.some(s => s.start && s.end);
        const conf = Math.min(100, ...(has(B) ? again : ws).filter(w => /\d/.test(w.text)).map(w => w.conf));
        let r = has(B) ? B : has(A) ? A : B.shifts.length ? B : A.shifts.length ? A : B.note ? B : A;
        const agree = key(A) === key(B); r = { ...r, unsure: r.unsure || !agree || (r.shifts.length > 0 && conf < 55 && !agree) };
        const d = L.dated[i] || {}; days.push({ weekday: L.days[i].w >= 0 ? WD[L.days[i].w].slice(0, 3) : null, day: d.day ?? null, month: d.month ?? null, year: d.year ?? null, shifts: r.shifts, note: r.note, unsure: r.unsure });
      }
      return { people: names, row: me ? me.name : null, days };
    };
    try { return await (signal ? Promise.race([work(), new Promise((_, no) => signal.addEventListener('abort', () => no({ code: 'cancelled' }), { once: true }))]) : work()); }
    finally { signal?.removeEventListener('abort', stop); }
  }
  return { read, cell, weekday, dateIn, layout, who, is24, lines };
})();
