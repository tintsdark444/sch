// My shifts: the next shift, and the week as tiles. Coral = working, gray = off. Same look as the Gym Tracker widget.
const PAGE = "https://claude.ai/artifact/1kpMRBFFsJo5ehoHnhCZSh";   // the page where schedules are uploaded
const CORAL = "#FF6B4F", INK = "#F3F4F6", CELL = "#23252B", GROUND = "#0B0C0E", HOUR = 3600000;

// dates, from start.js as they are
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const count = (n, one, many = one + "s") => n + " " + (+n === 1 ? one : many);
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });
const weekOf = (day, firstWeekday = 0) => daysFrom(day - (partsOf(day).weekday - firstWeekday + 7) % 7, 7);

// from parts.js, as it is
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const { t, second, hero, root } = system({ ground: GROUND, well: CELL, ink: INK, gray: "#F3F4F6B3", accent: CORAL, muted: "#F3F4F68C" });
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };

const STARTS = ["Sunday", "Monday", "Saturday"];
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));

// "07:30-15:00 17:00-21:00" on a day -> its shifts, in the iPhone's own clock. An end at or before the start is on the next day.
const shiftsOn = (day, text) => [...String(text).matchAll(/(\d\d):(\d\d)-(?:(\d\d):(\d\d))?/g)].map(m => {
  const p = partsOf(day), at = (h, min, more = 0) => new Date(p.year, p.month - 1, p.n + more, h, min).getTime(), open = m[3] === undefined;
  const a = at(+m[1], +m[2]), same = open ? a : at(+m[3], +m[4]);
  return { day, a, b: open ? a + 6 * HOUR : same > a ? same : at(+m[3], +m[4], 1), open };   // no end time: over after 6 hours
});

function plan(ctx) {
  const today = dayOf(ctx.now, ctx.timeZone), days = new Map(ctx.state.days.map(d => [dayOf(d.date), { note: d.note, shifts: shiftsOn(dayOf(d.date), d.times) }]));
  const all = [...days.values()].flatMap(d => d.shifts).sort((x, y) => x.a - y.a), next = all.find(s => s.b > ctx.now);
  const first = [0, 1, 6][Math.max(0, STARTS.indexOf(settingsOf(ctx).weekStartsOn))];
  let week = weekOf(today, first);                                       // this week, or the week of the next shift once this one is worked
  if (next && next.a > ctx.now && next.day > week[6]) week = weekOf(next.day, first);
  const inWeek = week.flatMap(d => days.get(d)?.shifts ?? []), hours = list => Math.round(list.reduce((n, s) => n + (s.open ? 0 : s.b - s.a), 0) / HOUR * 10) / 10;
  return { today, days, next, on: !!next && next.a <= ctx.now, week, shifts: inWeek.length, total: hours(inWeek), hours, last: Math.max(...days.keys()), any: days.size > 0 };
}

// 7:30 AM, and 3 PM for a full hour. With 24 hours: 15:00
const hm = (ctx, ms, short) => {
  const h12 = ctx.units.hours === 12, full = h12 && new Date(ms).getMinutes() === 0;
  const parts = formatOf(ctx.locale, { hour: "numeric", ...(full ? {} : { minute: "2-digit" }), hour12: h12, timeZone: ctx.timeZone }).formatToParts(new Date(ms));
  return parts.filter(p => !(short && p.type === "dayPeriod")).map(p => p.value).join("").trim().replace(/\s/g, " ");
};
const wd = (ctx, day) => sayDay(day, ctx.locale, { weekday: "short" });
const span = (ctx, s) => hm(ctx, s.a) + (s.open ? "" : " – " + hm(ctx, s.b));
const dayText = (ctx, d) => !d ? "Not added" : !d.shifts.length ? d.note || "Off" : d.shifts.length === 1 ? span(ctx, d.shifts[0])
  : hm(ctx, d.shifts[0].a) + " – " + hm(ctx, d.shifts.at(-1).b) + ", split";
const near = (ctx, p, s) => s.day === p.today ? "today" : s.day === p.today + 1 ? "tomorrow" : s.day - p.today < 7 ? wd(ctx, s.day) : sayDay(s.day, ctx.locale, { month: "short", day: "numeric" });

// what the hero says in each state
function lead(ctx, p) {
  if (!p.any) return { label: "My shifts", big: "No shifts yet", line: "Add a photo", add: true };
  if (!p.next) return { label: "My shifts", big: "All worked", line: "Saved to " + sayDay(p.last, ctx.locale, { month: "short", day: "numeric" }), add: true };
  const s = p.next;
  if (p.on) return s.open ? { label: "On shift since", big: hm(ctx, s.a), line: "No end time", whole: hm(ctx, s.a) } : { label: "On shift until", big: hm(ctx, s.b), line: "from " + hm(ctx, s.a), whole: hm(ctx, s.b) };
  return { label: "Shift " + near(ctx, p, s), big: hm(ctx, s.a), line: s.open ? "No end time" : "to " + hm(ctx, s.b), whole: span(ctx, s) };
}

const addLink = o => Link(PAGE, HStack({ spacing: 6, clip: "capsule", background: INK, height: 36, padding: { horizontal: 14 }, ...o }, t("Add schedule", 15, "semibold", { color: GROUND, fixedSize: true })));
// 1 day = 1 tile: coral when working, gray when off, a ring on today
const tile = (ctx, p, day, w, h, font = 13) => { const on = !!p.days.get(day)?.shifts.length;
  return t(wd(ctx, day), font, on ? "bold" : "regular", { color: on ? GROUND : INK, width: w, height: h, background: on ? CORAL : CELL, cornerRadius: 10,
    border: day === p.today ? { color: INK, width: 1.5 } : undefined }); };

const head = (ctx, p, l, font) => HStack({ spacing: 8, align: "bottom", maxWidth: "infinity" }, hero(l.label, l.whole ?? l.big, font, { minScale: 0.7 }), Spacer({ minLength: 0 }));
const totals = p => count(p.shifts, "shift") + ", " + p.total + " hours";

const rows = (ctx, p, h) => List({ id: "week", spacing: 0 }, p.week.map(day => { const d = p.days.get(day), on = !!d?.shifts.length, past = day < p.today;
  return HStack({ spacing: 12, height: h, maxWidth: "infinity" }, tile(ctx, p, day, 58, 26, 15), second(sayDay(day, ctx.locale, { month: "short", day: "numeric" }), 15, { fixedSize: true }),
    t(dayText(ctx, d), 15, on && !past ? "semibold" : "regular", { color: on && !past ? INK : "#F3F4F6B3", maxWidth: "infinity", frameAlign: "trailing", textAlign: "trailing" })); }));

// hours of each day as bars that grow out of a dot
const bars = (ctx, p, w, h) => { const col = Math.floor((w - 48) / 7), top = Math.max(8, ...p.week.map(d => p.hours(p.days.get(d)?.shifts ?? [])));
  return VStack({ align: "leading", spacing: 8, maxWidth: "infinity" }, t("Hours each day", 15, "semibold"),
    HStack({ spacing: 8, align: "bottom" }, p.week.map(d => { const n = p.hours(p.days.get(d)?.shifts ?? []);
      return VStack({ spacing: 4, width: col }, second(n || "0", 13), ZStack({ align: "bottom", width: col, height: h, frameAlign: "bottom" }, RoundedRectangle({ radius: 8, fill: n ? CORAL : CELL, width: col, height: Math.max(8, Math.round(n / top * h)) })), second(wd(ctx, d), 13)); }))); };

widget = {
  layout: 2,
  settings: { weekStartsOn: { title: "Week starts on", type: "list", choices: STARTS, default: "Sunday" } },
  initialState: { days: [], at: "" },
  refreshMinutes: 60,
  async load(ctx) {                                                      // data.json: a copy of the shifts saved on the page
    const d = storage.get("data", null);
    if (!d || !Array.isArray(d.days)) return;
    ctx.state.days = d.days.filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date)).slice(-35).map(x => ({ date: x.date, times: String(x.times ?? "").slice(0, 60), note: String(x.note ?? "").slice(0, 24) }));
    ctx.state.at = String(d.at ?? "");
  },
  timeline(ctx) {
    const ahead = ctx.state.days.flatMap(d => shiftsOn(dayOf(d.date), d.times)).filter(s => s.b > ctx.now).sort((x, y) => x.a - y.a).slice(0, 4).flatMap(s => [s.a - 2 * HOUR, s.a + 1000, s.b + 1000]);
    return [...new Set([...midnights(ctx.now).map(e => e.at), ...ahead])].filter(at => at > ctx.now).sort((x, y) => x - y).map(at => ({ at, state: {} }));
  },
  relevantNow(ctx) { const n = plan(ctx).next; return !!n && n.a > ctx.now && n.a - ctx.now <= 2 * HOUR; },
  actions: {},
  render(ctx) {
    const f = ctx.family, p = plan(ctx), l = lead(ctx, p), W = ctx.width - 40, H = ctx.height - 40, card = { ...root, spacing: 0, align: "leading" };

    if (f === "small") return VStack(card, hero(l.label, l.big, l.add ? 17 : 28, { minScale: 0.8 }), second(l.line, 15, { padding: { top: 4 }, minScale: 0.8 }), Spacer({ minLength: 8 }),
      l.add ? addLink({ maxWidth: "infinity", margin: { horizontal: -4, bottom: -4 } })
        : Dots({ data: p.week.map(d => p.days.get(d)?.shifts.length ? 1 : 0), columns: 7, gap: 0.3, shape: "rounded", color: CORAL, today: p.week.indexOf(p.today), label: "Work days this week", maxWidth: "infinity" }));

    if (f === "medium") { const w = Math.floor((W - 36) / 7);
      return VStack(card, HStack({ spacing: 8, align: "top", maxWidth: "infinity" }, hero(l.label, l.whole ?? l.big, 28, { minScale: 0.8 }), Spacer({ minLength: 0 }), l.add ? addLink() : second(p.total + " hours", 15, { fixedSize: true })), Spacer({ minLength: 8 }),
        HStack({ spacing: 6 }, p.week.map(day => { const d = p.days.get(day), s = d?.shifts[0];
          return VStack({ spacing: 4, width: w }, tile(ctx, p, day, w, 32), second(s ? hm(ctx, s.a, true) : d ? "Off" : "–", 13, { minScale: 0.8 })); }))); }

    const top = VStack({ align: "leading", spacing: 4, height: 82, ...LEFT, frameAlign: "topLeading" }, HStack({ spacing: 8, align: "top", maxWidth: "infinity" }, hero(l.label, l.whole ?? l.big, l.whole ? 34 : 28, { minScale: 0.8 }), Spacer({ minLength: 0 }), l.add ? addLink() : null),
      second(l.add ? l.line : totals(p), 15));
    if (f === "extraWide") { const col = (W - 32) / 2;
      return HStack({ ...card, spacing: 32, align: "top" }, VStack({ align: "leading", spacing: 0, width: col, maxHeight: "infinity" }, top, Spacer({ minLength: 16 }), bars(ctx, p, col, 140)),
        VStack({ width: col, maxHeight: "infinity" }, rows(ctx, p, Math.floor(H / 7)))); }
    if (f === "extraLarge") return VStack(card, top, VStack({ height: 246, maxWidth: "infinity", padding: { top: 8 } }, rows(ctx, p, 34)), Spacer({ minLength: 16 }), bars(ctx, p, W, 100));
    return VStack(card, top, VStack({ ...FULL, padding: { top: 6 } }, rows(ctx, p, Math.floor((H - 90) / 7))));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const p = plan(ctx), s = p.next; return s ? VStack({ spacing: 0 }, Text(p.on ? "Until" : s.day === p.today ? "Today" : wd(ctx, s.day), { font: 13, lineLimit: 1 }), Text(hm(ctx, p.on && !s.open ? s.b : s.a, true), { font: 17, weight: "bold", lineLimit: 1, minScale: 0.6 })) : Icon("briefcase", { font: 24, label: "No shifts ahead" }); },
    rectangular: ctx => { const l = lead(ctx, plan(ctx)); return VStack({ align: "leading", spacing: 0, ...LEFT }, Text(l.label, { font: 15, weight: "semibold", lineLimit: 1 }), Text(l.big, { font: 15, lineLimit: 1, minScale: 0.6 }), Text(l.line, { font: 15, lineLimit: 1, color: "secondary" })); },
    inline: ctx => { const p = plan(ctx), s = p.next; return Text(!s ? "No shifts ahead" : p.on && !s.open ? "On shift until " + hm(ctx, s.b) : "Shift " + (s.day === p.today ? "today" : wd(ctx, s.day)) + " " + hm(ctx, s.a)); },
  },
};
