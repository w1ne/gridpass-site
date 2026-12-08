// German plant flexibility page: plant picker, sliders, chart, upload. Uses flex.js only.
import * as F from './flex.js';

const D = JSON.parse(document.getElementById('gpf-data').textContent);
const A = D.assumptions, EVENTS = [5, 10, 20], BATTERY_H = [0, 0.1, 0.25, 0.5, 1];
const COLORS = { chp_genset: '#60a5fa', battery: '#34d399', hvac_thermal_storage: '#a78bfa', ev_charging: '#f472b6', staggered_start: '#fb923c' };
const LABELS = Object.fromEntries(A.levers.map((l) => [l.id, l.label]));
const $ = (id) => document.getElementById(id);
const S = { plant: null, kw: [], t0: 0, events: {}, view: null, shaveKey: '', shave: [] };

const kwFmt = (x) => (Math.abs(x) >= 1000 ? `${(x / 1000).toFixed(2)} MW` : `${x.toFixed(x < 10 ? 2 : 0)} kW`);
const kwhFmt = (x) => (x >= 1000 ? `${(x / 1000).toFixed(1)} MWh` : `${x.toFixed(x < 10 ? 2 : 0)} kWh`);
const eur = (x) => (x >= 1e6 ? `€${(x / 1e6).toFixed(2)} M` : x >= 1000 ? `€${Math.round(x / 1000)}k` : `€${Math.round(x)}`);
const when = (i) => { const l = F.local(S.t0 + i * F.STEP_S); return `${l.date} ${String(l.hour).padStart(2, '0')}:${String(l.minute).padStart(2, '0')}`; };
const peak = () => S.kw.reduce((m, k) => (k > m ? k : m), 0);

function params() {
  const n = EVENTS[+$('ev').value], batH = BATTERY_H[+$('bat').value];
  return { firm: +$('firm').value, fee: +$('fee').value, n, batH };
}

function init() {
  const sel = $('plant');
  for (const p of D.plants) {
    const o = document.createElement('option');
    o.value = p.id;
    o.textContent = `${p.id} · peak ${kwFmt(p.peak_kw)} · load factor ${p.load_factor.toFixed(2)}${p.duplicate_of ? ` · same as ${p.duplicate_of}` : ''}`;
    sel.append(o);
  }
  sel.value = 'DE16-02';
  sel.onchange = () => loadPlant(sel.value);
  for (const id of ['firm', 'fee', 'ev', 'bat']) $(id).oninput = () => { S.view = null; render(); };
  $('back').onclick = () => { S.view = null; render(); };
  $('cv').onclick = onChartClick;
  $('file').onchange = onUpload;
  window.addEventListener('resize', () => draw());
  loadPlant(sel.value);
}

async function loadPlant(id) {
  const plantsDir = new URL('../german-plant-flex/data/plants/', import.meta.url);
  const res = await fetch(new URL(`${id}.json`, plantsDir));
  const p = await res.json();
  S.plant = p; S.kw = F.series(p); S.t0 = p.start_s; S.view = null; S.shaveKey = '';
  S.events = Object.fromEntries(Object.entries(p.dso_events).map(([k, v]) => [+k, v]));
  render();
}

function onUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  file.text().then((text) => {
    try {
      const { t0, kw, filled } = F.parseCsv(text);
      S.plant = { id: 'Your site', uploaded: true, measured: null }; S.kw = kw; S.t0 = t0; S.view = null; S.shaveKey = '';
      S.events = Object.fromEntries(EVENTS.map((n) => [n, F.drawEvents(kw, t0, A, Math.min(n, Math.floor(kw.length / 96 / 7 * 5) || 1), n)]));
      $('upMsg').textContent = `${kw.length.toLocaleString('en')} intervals read from ${when(0)}; ${filled} gaps filled with the previous value. Results below use your data (browser calculation, same rules as the replay).`;
      render();
    } catch (err) { $('upMsg').textContent = `Could not read the file: ${err.message}`; }
  });
}

function compute() {
  const p = params(), k = `${S.plant.id}|${p.batH}`;
  if (k !== S.shaveKey) { S.shave = D.grid.shave_targets_pct.map((t) => F.peakShaving(S.kw, S.t0, A, p.batH, t)); S.shaveKey = k; }
  return { p, flex: F.flexEvents(S.kw, S.t0, A, p.firm, p.batH, S.events[p.n]), shave: S.shave };
}

function render() {
  const pk = peak(), p = params();
  $('firmV').textContent = `${p.firm}% · ${kwFmt(pk * p.firm / 100)}`;
  $('feeV').textContent = `${p.fee} €/kW/yr`;
  $('evV').textContent = `${p.n} × ${A.dso_event_h} h`;
  $('batV').textContent = p.batH ? `${kwhFmt(p.batH * pk)} · ${kwFmt(p.batH * pk / A.battery_duration_h)}` : 'none';
  const R = compute();
  S.R = R;
  const held = R.flex.detail.length - R.flex.events_short_with;
  const best = [...R.shave].reverse().find((r) => r.covered);
  $('verdicts').innerHTML = [
    [held === R.flex.detail.length ? 'ok' : 'bad', `${held} / ${R.flex.detail.length}`, `DSO events held at the ${p.firm}% firm cap with GridPass`],
    [R.flex.events_short_without ? 'bad' : 'ok', kwhFmt(R.flex.unserved_kwh_without), `above the cap without action (${R.flex.events_short_without} events breach)`],
    [R.flex.unserved_kwh_with ? 'bad' : 'ok', kwhFmt(R.flex.unserved_kwh_with), 'still above the cap with the lever stack'],
    [best ? 'ok' : 'bad', best ? eur(best.shaved_kw * p.fee) : '€0', best ? `a year at ${p.fee} €/kW: ${best.target_pct}% of peak shaved, every window covered` : 'no shave target fully covered'],
  ].map(([c, b, s]) => `<div class="${c}"><b>${b}</b><span>${s}</span></div>`).join('');
  $('chips').innerHTML = R.flex.detail.map((d, j) => `<button data-j="${j}" class="${d.res.feasible ? 'c' : 's'}">${when(d.s)} · ${d.res.feasible ? 'held' : `${kwhFmt(d.res.shortfall_kwh)} unserved`}</button>`).join('');
  for (const b of $('chips').querySelectorAll('button')) b.onclick = () => { S.view = Math.max(0, R.flex.detail[+b.dataset.j].s - 96 * 3); draw(); };
  renderCards(R, p);
  draw();
}

function renderCards(R, p) {
  const m = S.plant.measured ?? F.measured(S.kw), pk = peak();
  const rows = [['Annual peak', kwFmt(m.peak_kw)], ['Energy', `${m.energy_mwh.toLocaleString('en')} MWh`], ['Load factor', m.load_factor.toFixed(2)], ['Intervals', m.intervals.toLocaleString('en')]];
  if (m.peak_at_utc) rows.push(['Peak at', when(Math.round((Date.parse(m.peak_at_utc) / 1000 - S.t0) / F.STEP_S))]);
  if (S.plant.source_column) rows.push(['Source', `${S.plant.source_file.replace('LoadProfile_', '')} · ${S.plant.source_column}`]);
  $('meas').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  let hours = m.top1pct_by_local_hour;
  if (!hours) {
    hours = Array(24).fill(0);
    const top = S.kw.map((k, i) => [k, i]).sort((x, y) => y[0] - x[0]).slice(0, Math.max(1, Math.floor(S.kw.length / 100)));
    for (const [, i] of top) hours[F.local(S.t0 + i * F.STEP_S).hour]++;
  }
  const hmax = Math.max(...hours, 1);
  $('bars').innerHTML = hours.map((h, i) => `<i title="${i}:00 · ${h}" style="height:${(h / hmax) * 100}%"></i>`).join('');
  const committed = S.plant.peak_shaving?.['0.0'] ?? [];
  $('shave').innerHTML = '<thead><tr><th>Shave</th><th>kW</th><th>kWh above</th><th>Hours</th><th>Events</th><th>Longest</th><th>Saving/yr</th><th>Covered</th></tr></thead><tbody>' +
    R.shave.map((r, j) => { const c = committed[j]; return `<tr><td>${r.target_pct}%</td><td>${kwFmt(r.shaved_kw)}</td><td>${kwhFmt(r.kwh_above)}</td><td>${c ? c.hours_above : '–'}</td><td>${c ? c.events : r.windows}</td><td>${c ? `${c.longest_event_h} h` : '–'}</td><td>${eur(r.shaved_kw * p.fee)}</td><td>${r.covered ? 'yes' : `no · ${r.windows_short}/${r.windows} windows short`}</td></tr>`; }).join('') + '</tbody>';
  const risk = S.plant.curtailment_peak_risk;
  $('risk').innerHTML = risk ? `<h3>When the DSO curtails on-site generation</h3><p class="note">Assumed: ${kwFmt(risk.generation_kw)} of on-site generation (${A.onsite_generation_share * 100}% of peak) is curtailed ${A.curtailments_per_year} times a year for ${A.curtailment_h} h around midday, Apr–Sep. Its output becomes grid import. ${A.risk_years} seeded years.</p>
    <div class="verdicts"><div class="bad"><b>${Math.round(risk.without.share_of_years_new_peak * 100)}%</b><span>of years a curtailment sets a new annual peak, no control</span></div>
    <div class="bad"><b>${eur(risk.without.expected_new_peak_kw * p.fee)}</b><span>expected extra grid fee a year at ${p.fee} €/kW, no control</span></div>
    <div class="${risk.with_gridpass.share_of_years_new_peak ? 'bad' : 'ok'}"><b>${Math.round(risk.with_gridpass.share_of_years_new_peak * 100)}%</b><span>of years with a new peak, lever stack holds the old peak</span></div>
    <div class="ok"><b>${eur(risk.with_gridpass.expected_new_peak_kw * p.fee)}</b><span>expected extra grid fee a year with GridPass</span></div></div>` :
    '<h3>When the DSO curtails on-site generation</h3><p class="note">Computed for the 50 measured plants only (needs the full replay).</p>';
}

function canvasCtx() {
  const cv = $('cv'), dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = w < 500 ? 240 : 320;
  cv.width = w * dpr; cv.height = h * dpr; cv.style.height = `${h}px`;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h, pad: { l: 52, r: 8, t: 8, b: 22 } };
}

function axes(c, from, to, top) {
  const { g, w, h, pad } = c;
  const x = (i) => pad.l + ((i - from) / (to - from)) * (w - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / top) * (h - pad.t - pad.b);
  g.fillStyle = '#9fb2c8'; g.font = '11px Inter, Arial'; g.strokeStyle = '#1f3550'; g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) { const v = (top * k) / 4; g.beginPath(); g.moveTo(pad.l, y(v)); g.lineTo(w - pad.r, y(v)); g.stroke(); g.fillText(kwFmt(v), 2, y(v) + 4); }
  return { x, y };
}

function draw() {
  if (!S.R) return;
  const c = canvasCtx(), { g, w, h, pad } = c, R = S.R, pk = peak(), top = pk * 1.08, cap = R.flex.cap_kw;
  if (S.view === null) {
    $('chartTitle').textContent = 'Year · tap a spot or an event to zoom to its week'; $('back').hidden = true; $('levkey').innerHTML = '';
    const n = S.kw.length, { x, y } = axes(c, 0, n, top), cols = Math.max(1, Math.floor(w - pad.l - pad.r));
    for (const d of R.flex.detail) { g.fillStyle = d.res.feasible ? 'rgba(52,211,153,.25)' : 'rgba(248,113,113,.45)'; g.fillRect(x(d.s) - 1.5, pad.t, Math.max(3, x(d.e) - x(d.s)), h - pad.t - pad.b); }
    g.strokeStyle = '#7b8da6';
    for (let cx = 0; cx < cols; cx++) {
      const a = Math.floor((cx / cols) * n), b = Math.max(a + 1, Math.floor(((cx + 1) / cols) * n));
      let lo = Infinity, hi = -Infinity;
      for (let i = a; i < b; i++) { lo = Math.min(lo, S.kw[i]); hi = Math.max(hi, S.kw[i]); }
      g.beginPath(); g.moveTo(pad.l + cx + 0.5, y(lo)); g.lineTo(pad.l + cx + 0.5, y(hi)); g.stroke();
    }
    hline(g, y(cap), pad.l, w - pad.r, '#fbbf24', [6, 4]);
    for (let mth = 0; mth < 12; mth++) { const i = Math.round((mth / 12) * n); g.fillStyle = '#9fb2c8'; g.fillText(when(i).slice(0, 7), x(i) + 2, h - 6); if (w < 500) mth++; }
    return;
  }
  const from = S.view, to = Math.min(S.kw.length, from + 96 * 7), { x, y } = axes(c, from, to, top), bw = Math.max(1, x(from + 1) - x(from));
  $('chartTitle').textContent = `Week from ${when(from).slice(0, 10)}`; $('back').hidden = false;
  const imp = S.kw.slice(from, to), caps = Array(to - from).fill(null), used = new Set();
  for (const d of R.flex.detail) {
    if (d.w <= from || d.s >= to) continue;
    for (const row of d.res.rows) {
      if (row.i < from || row.i >= to) continue;
      const j = row.i - from;
      caps[j] = row.i < d.e ? row.cap : null;
      imp[j] = row.load - row.reduction + row.rebound;
      let base = imp[j] - row.rebound, left = row.reduction;
      for (const sp of d.specs) {
        const part = Math.min(left, row.avail[sp.id] ?? 0);
        if (part > 0) { g.fillStyle = COLORS[sp.id]; g.fillRect(x(row.i), y(base + part), bw, y(base) - y(base + part)); base += part; left -= part; used.add(sp.id); }
      }
      if (row.rebound > 0) { g.fillStyle = 'rgba(251,191,36,.55)'; g.fillRect(x(row.i), y(row.load + row.rebound), bw, y(row.load) - y(row.load + row.rebound)); used.add('rebound'); }
      if (row.shortfall > 0) { g.fillStyle = '#f87171'; g.fillRect(x(row.i), y(imp[j]), bw, y(imp[j] - row.shortfall) - y(imp[j])); }
    }
  }
  line(g, S.kw.slice(from, to).map((v, j) => [x(from + j), y(v)]), '#7b8da6', 1);
  line(g, imp.map((v, j) => [x(from + j) + bw / 2, y(v)]), '#e2e8f0', 1.6);
  g.strokeStyle = '#fbbf24'; g.lineWidth = 2; g.setLineDash([]);
  caps.forEach((cv, j) => { if (cv !== null) { g.beginPath(); g.moveTo(x(from + j), y(cv)); g.lineTo(x(from + j) + bw, y(cv)); g.stroke(); } });
  hline(g, y(pk), pad.l, w - pad.r, '#475569', [3, 4]);
  for (let d = 0; d < 7; d++) { const i = from + d * 96; if (i < to) { g.fillStyle = '#9fb2c8'; g.fillText(when(i).slice(5, 10), x(i) + 2, h - 6); } }
  $('levkey').innerHTML = [...used].map((id) => id === 'rebound' ? '<span><i style="background:#fbbf24"></i>deferred load and recharge returning</span>' : `<span><i style="background:${COLORS[id]}"></i>${LABELS[id]}</span>`).join('') + '<span><i style="background:#475569"></i>connection = measured peak</span>';
}

function line(g, pts, color, width) { g.strokeStyle = color; g.lineWidth = width; g.setLineDash([]); g.beginPath(); pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke(); }
function hline(g, yy, x0, x1, color, dash) { g.strokeStyle = color; g.lineWidth = 1.5; g.setLineDash(dash); g.beginPath(); g.moveTo(x0, yy); g.lineTo(x1, yy); g.stroke(); g.setLineDash([]); }

function onChartClick(e) {
  if (S.view !== null) return;
  const r = $('cv').getBoundingClientRect(), pad = 52, frac = (e.clientX - r.left - pad) / (r.width - pad - 8);
  if (frac < 0 || frac > 1) return;
  S.view = Math.max(0, Math.min(S.kw.length - 96 * 7, Math.round(frac * S.kw.length) - 96 * 3));
  draw();
}

init();
