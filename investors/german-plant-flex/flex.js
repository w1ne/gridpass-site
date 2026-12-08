// German plant flexibility: browser mirror of gridpass/model/german_plant_flex.py.
// The committed results come from the Python replay engine (replay_facility_event).
// This file repeats the same windows, lever plan and interval-average rule so sliders and
// uploaded meter data can be recomputed in the browser; a pytest runs it under node and
// checks it against the engine results for committed plants. Nothing leaves the browser.
export const STEP_S = 900;
const r3 = (x) => Math.round(x * 1000) / 1000;
const floor3 = (x) => Math.floor(x * 1000 + 1e-6) / 1000;

const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short' });
export function local(t) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(t * 1000)).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute,
    weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday),
    date: `${p.year}-${p.month.padStart(2, '0')}-${p.day.padStart(2, '0')}` };
}

export function series(plant) {
  const q = plant.quantum_kw;
  return plant.kw ?? plant.kw_q.map((v) => Math.round(v * q * 1000) / 1000);
}

export function leverSpecs(a, peak, batteryH, eventN, startHour) {
  const eventS = eventN * STEP_S, out = [];
  for (const lv of a.levers) {
    let kw, dur, charge, reboundKw;
    if (lv.id === 'battery') {
      kw = floor3(batteryH * peak / a.battery_duration_h);
      dur = Math.min(a.battery_duration_h * 3600, eventS);
      charge = Math.ceil(dur / a.battery_recharge_share / a.battery_round_trip / STEP_S) * STEP_S;
      reboundKw = floor3(kw * a.battery_recharge_share);
    } else {
      if (lv.start_hours && !(lv.start_hours[0] <= startHour && startHour < lv.start_hours[1])) continue;
      kw = floor3(lv.share * peak);
      dur = lv.max_h == null ? eventS : Math.min(lv.max_h * 3600, eventS);
      [charge, reboundKw] = lv.rebound ? [dur, kw] : [0, 0];
    }
    if (kw <= 0) continue;
    out.push({ id: lv.id, kw, dur_s: dur, wait_s: charge ? Math.min(eventS - dur, a.max_defer_h * 3600) : 0,
      charge_s: charge, rebound_kw: reboundKw, ramp_kw_per_s: Math.max(0.001, floor3(kw / a.ramp_full_s)) });
  }
  return out;
}

// Hindsight plan: the merit-order prefix (no action included) with the least unserved energy.
export function bestPlan(kw, s, e, capEvent, capAfter, specs, a) {
  let best = null;
  for (let k = 0; k <= specs.length; k++) {
    const plan = placeRecovery(kw, s, e, capAfter, specs.slice(0, k), a);
    const w = Math.min(kw.length, e + recoveryN(plan, e - s));
    const res = replayWindow(kw, s, w, Array.from({ length: w - s }, (_, r) => (r < e - s ? capEvent : capAfter)), plan);
    if (!best || res.shortfall_kwh < best.res.shortfall_kwh ||
      (res.shortfall_kwh === best.res.shortfall_kwh && res.peak_shortfall_kw < best.res.peak_shortfall_kw)) best = { specs: plan, w, res };
    if (best.res.shortfall_kwh === 0) break;
  }
  return best;
}

export function placeRecovery(kw, start, eventEnd, capAfter, specs, a, limit = 96) {
  const late = specs.filter((sp) => sp.charge_s && sp.dur_s + sp.wait_s === (eventEnd - start) * STEP_S);
  if (!late.length) return specs;
  const room = Math.min(limit, ...late.map((sp) => Math.floor((a.max_defer_h * 3600 - sp.wait_s) / STEP_S)));
  const tail = Math.max(...late.map((sp) => sp.charge_s / STEP_S));
  let delay = 0;
  for (let d = 0; d <= Math.max(0, room); d++) {
    let ok = true;
    for (let j = 0; j < tail && ok; j++) {
      const i = eventEnd + d + j;
      if (i >= kw.length) break;
      const reb = late.reduce((x, sp) => x + (j < sp.charge_s / STEP_S ? sp.rebound_kw : 0), 0);
      if (kw[i] + reb > capAfter + 1e-9) ok = false;
    }
    if (ok) { delay = d; break; }
  }
  return specs.map((sp) => (late.includes(sp) ? { ...sp, wait_s: sp.wait_s + delay * STEP_S } : sp));
}

export const recoveryN = (specs, eventN) =>
  Math.max(0, ...specs.filter((s) => s.charge_s).map((s) => (s.dur_s + s.wait_s + s.charge_s) / STEP_S - eventN));

// Interval-average rule of the ramp model: each lever ramps to full in kw/ramp seconds from the
// window start, holds until dur_s, then stops; rebound holds over its recovery steps.
export function replayWindow(kw, s, windowEnd, caps, specs) {
  const rows = [];
  let shortKwh = 0, peakShort = 0;
  for (let i = s; i < windowEnd; i++) {
    const r = i - s, load = kw[i], cap = caps[r], by = {};
    let avail = 0, rebound = 0;
    for (const sp of specs) {
      if (r * STEP_S < sp.dur_s) {
        const tFull = sp.kw / sp.ramp_kw_per_s;
        by[sp.id] = r === 0 ? sp.kw - (sp.kw * Math.min(tFull, STEP_S) / 2) / STEP_S : sp.kw;
        avail += by[sp.id];
      }
      const from = (sp.dur_s + sp.wait_s) / STEP_S;
      if (sp.charge_s && r >= from && r < from + sp.charge_s / STEP_S) rebound += sp.rebound_kw;
    }
    const needed = Math.max(0, load + rebound - cap);
    const reduction = Math.min(needed, avail, load);
    const shortfall = needed - reduction > 0.0005 ? needed - reduction : 0;
    shortKwh += shortfall / 4;
    peakShort = Math.max(peakShort, shortfall);
    rows.push({ i, load, cap, rebound, reduction, avail: by, shortfall });
  }
  return { feasible: peakShort <= 0.002, shortfall_kwh: r3(shortKwh), peak_shortfall_kw: r3(peakShort), rows };
}

export function runsAbove(kw, line) {
  const out = [];
  let start = null;
  kw.forEach((k, i) => {
    if (k > line && start === null) start = i;
    else if (k <= line && start !== null) { out.push([start, i]); start = null; }
  });
  if (start !== null) out.push([start, kw.length]);
  return out;
}

const maxOf = (xs) => xs.reduce((m, x) => (x > m ? x : m), -Infinity);

export function peakShaving(kw, t0, a, batteryH, target) {
  const peak = maxOf(kw), line = floor3(peak * (1 - target / 100));
  const merge = Math.max(0, ...leverSpecs(a, peak, batteryH, 10000, 8).map((sp) => sp.charge_s / STEP_S));
  const wins = [];
  for (const [x, y] of runsAbove(kw, line)) {
    const last = wins[wins.length - 1];
    if (last && x < last[2]) { last[1] = y; last[2] = Math.min(kw.length, y + merge); }
    else wins.push([x, y, Math.min(kw.length, y + merge)]);
  }
  let shortKwh = 0, short = 0, kwhAbove = 0;
  const detail = wins.map(([s, e]) => {
    for (let i = s; i < e; i++) kwhAbove += Math.max(0, kw[i] - line) / 4;
    const { specs, w, res } = bestPlan(kw, s, e, line, line, leverSpecs(a, peak, batteryH, e - s, local(t0 + s * STEP_S).hour), a);
    shortKwh += res.shortfall_kwh; short += res.feasible ? 0 : 1;
    return { s, e, w, specs, res };
  });
  return { target_pct: target, line_kw: line, shaved_kw: r3(peak - line), kwh_above: r3(kwhAbove),
    windows: wins.length, windows_short: short, shortfall_kwh: r3(shortKwh), covered: short === 0, detail };
}

export function flexEvents(kw, t0, a, firmPct, batteryH, events) {
  const peak = maxOf(kw), ev = a.dso_event_h * 4, cap = floor3(peak * firmPct / 100);
  let without = 0, shortWithout = 0, withKwh = 0, shortWith = 0;
  const detail = events.map((s) => {
    const over = kw.slice(s, s + ev).reduce((x, k) => x + Math.max(0, k - cap) / 4, 0);
    without += over; shortWithout += over > 0 ? 1 : 0;
    const { specs, w, res } = bestPlan(kw, s, s + ev, cap, peak, leverSpecs(a, peak, batteryH, ev, local(t0 + s * STEP_S).hour), a);
    withKwh += res.shortfall_kwh; shortWith += res.feasible ? 0 : 1;
    return { s, e: s + ev, w, cap, specs, res };
  });
  return { firm_pct: firmPct, battery_h: batteryH, cap_kw: cap, unserved_kwh_without: r3(without),
    events_short_without: shortWithout, unserved_kwh_with: r3(withKwh), events_short_with: shortWith, detail };
}

// Seeded weekday events for uploaded data (the committed plants carry the Python draw).
export function drawEvents(kw, t0, a, perYear, seed = 1) {
  const ev = a.dso_event_h * 4, byDay = new Map();
  for (let i = 0; i < kw.length - ev - 24; i++) {
    const l = local(t0 + i * STEP_S);
    if (l.minute === 0 && l.weekday < 5 && l.hour >= a.dso_event_start_hours[0] && l.hour < a.dso_event_start_hours[1]) {
      if (!byDay.has(l.date)) byDay.set(l.date, []);
      byDay.get(l.date).push(i);
    }
  }
  let x = seed >>> 0;
  const rnd = () => { x = (x + 0x6d2b79f5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const days = [...byDay.keys()];
  for (let i = days.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [days[i], days[j]] = [days[j], days[i]]; }
  return days.slice(0, perYear).map((d) => { const c = byDay.get(d); return c[Math.floor(rnd() * c.length)]; }).sort((p, q) => p - q);
}

export function measured(kw) {
  const n = kw.length, peak = maxOf(kw), energy = kw.reduce((s, k) => s + k, 0) / 4;
  return { intervals: n, peak_kw: peak, energy_mwh: r3(energy / 1000), load_factor: r3(energy * 4 / n / peak) };
}

// Meter export -> { t0, kw }. Accepts the source format (";" + "dd.mm.yyyy HH:MM:SS" interval
// end, local German time) or "timestamp,kW" (ISO 8601 interval start; no offset = UTC).
export function parseCsv(text) {
  const rows = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const sep = rows.some((l) => l.includes(';')) ? ';' : ',';
  const wall = (t) => { const l = local(t); return Date.UTC(l.year, l.month - 1, l.day, l.hour, l.minute) / 1000; };
  const pts = [];
  for (const line of rows) {
    const [ts, v] = line.split(sep);
    const kwv = parseFloat((v ?? '').replace(',', '.'));
    if (!Number.isFinite(kwv)) continue;
    let t;
    const m = ts.match(/^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)/);
    if (m) {
      const guess = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) / 1000;
      const end = / b$/.test(ts) ? guess - 3600 : [guess - 7200, guess - 3600].find((c) => wall(c) === guess);
      if (end === undefined) continue;
      t = end - STEP_S;
    } else {
      t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts.replace(' ', 'T') + 'Z') / 1000;
    }
    if (Number.isFinite(t)) pts.push([t, kwv]);
  }
  pts.sort((p, q) => p[0] - q[0]);
  if (pts.length < 96 * 7) throw new Error('Need at least one week of 15-minute rows.');
  const t0 = pts[0][0], n = Math.round((pts[pts.length - 1][0] - t0) / STEP_S) + 1;
  if (n > 2 * 35136) throw new Error('Upload at most two years of 15-minute data.');
  const kw = new Array(n).fill(null);
  for (const [t, v] of pts) { const i = Math.round((t - t0) / STEP_S); if (i >= 0 && i < n) kw[i] = Math.max(0, v); }
  let filled = 0;
  for (let i = 0; i < n; i++) if (kw[i] === null) { kw[i] = i ? kw[i - 1] : 0; filled++; }
  return { t0, kw: kw.map((k) => Math.ceil(k * 1000 - 1e-6) / 1000), filled };
}
