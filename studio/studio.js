// GridPass Studio client. All figures come from /api/studio/*; nothing here computes physics.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const C = { cap: '#fbbf24', imp: '#60a5fa', fac: '#8fa3c2', bad: '#f87171', ok: '#34d399', gpu: '#a78bfa', thr: '#34d399', back: '#f472b6', bat: '#38bdf8', soc: '#34d399', grid: '#22385e' };
  const DEFAULT = {
    schema_version: 'gridpass.studio.scenario/1',
    grid: { firm_import_mw: 12, flexible_import_mw: 20 },
    facility: { facility_mw: 20, pue: 1.3 },
    workload: { protected_share: 0.4, gpu_control: true, min_throughput: 0.8 },
    battery: { power_mw: 3, energy_mwh: 6 },
    events: { cap_mw: 12, duration_s: 14400, notice_s: 3600, count: 1 },
    // The starting example is not the visitor's site: every value is an example until they state it.
    assumed: ['grid.firm_import_mw', 'grid.flexible_import_mw', 'facility.facility_mw', 'facility.pue',
              'workload.protected_share', 'workload.gpu_control', 'workload.min_throughput',
              'battery.power_mw', 'battery.energy_mwh', 'events.cap_mw', 'events.duration_s', 'events.notice_s'],
  };
  // Display units for editable fields. Internally everything is MW, MWh and seconds.
  const HOURS = new Set(['events.duration_s', 'events.interval_s', 'events.start_s', 'simulation.post_event_s', 'cooling.max_duration_s', 'generation.max_run_s']);
  const MINUTES = new Set(['events.notice_s', 'cooling.prep_s', 'generation.prep_s']);
  const HIDDEN = new Set(['grid.firm_import_mva', 'grid.flexible_import_mva', 'facility.it_mw', 'economics.currency', 'site.name']);
  const LABELS = { site: 'Site', grid: 'Grid connection', facility: 'Facility', workload: 'IT workload', cooling: 'Cooling', battery: 'Battery', generation: 'On-site generation', events: 'Grid restriction events', simulation: 'Simulation', economics: 'Economics (optional)' };
  const SHORT = { firm_only: 'Firm only', flexible_gpu_cooling: 'GPU + cooling control', battery_only: 'Battery only', combined: 'Combined', combined_generation: 'Combined + generation' };
  const OPEN = new Set(['grid', 'facility', 'battery', 'events']);
  // input: only stated values (sent to the server); full: the normalised scenario used to fill the form.
  const st = { schema: null, input: clone(DEFAULT), full: clone(DEFAULT), stated: new Set(), design: null, result: null, opt: 0, idx: 0, timer: null, preview: null, reviewInputs: null };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids) if (k !== null && k !== undefined) n.append(k.nodeType ? k : document.createTextNode(String(k)));
    return n;
  }
  function svg(tag, attrs) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); return n; }
  const f = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v)) ? 'n/a' : Number(v).toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d });
  const hhmm = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h}:${String(m).padStart(2, '0')}`; };

  function track(event, target) {
    try {
      const body = JSON.stringify({ event, path: location.pathname, target: String(target || '').slice(0, 80), internal: !/^(?:www\.)?gridpass\.(?:co|eu)$/.test(location.hostname) });
      if (!(navigator.sendBeacon && navigator.sendBeacon('/api/t', new Blob([body], { type: 'application/json' }))))
        fetch('/api/t', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'omit' }).catch(() => {});
    } catch (e) { /* telemetry is optional */ }
  }

  async function api(path, body) {
    const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
    let data = null;
    try { data = await r.json(); } catch (e) { data = null; }
    if (!r.ok) {
      const msg = data && (data.message || data.detail) ? (data.message || data.detail) : `Request failed (${r.status})`;
      const err = new Error(msg); err.status = r.status; err.data = data; throw err;
    }
    return data;
  }

  // ---------- parameters form ----------
  function get(path) { const [s, k] = path.split('.'); const sec = st.full[s]; return (Array.isArray(sec) ? sec[0] : sec || {})[k]; }
  function set(obj, path, v) { const [s, k] = path.split('.'); obj[s] = obj[s] && !Array.isArray(obj[s]) ? obj[s] : {}; if (v === null) delete obj[s][k]; else obj[s][k] = v; }
  function toDisplay(path, unit, v) {
    if (v === null || v === undefined) return '';
    if (HOURS.has(path)) return +(v / 3600).toFixed(4);
    if (MINUTES.has(path)) return +(v / 60).toFixed(3);
    if (unit === 'fraction') return +(v * 100).toFixed(3);
    return v;
  }
  function fromDisplay(path, unit, v) {
    if (HOURS.has(path)) return v * 3600;
    if (MINUTES.has(path)) return v * 60;
    if (unit === 'fraction') return v / 100;
    return v;
  }
  function unitLabel(path, unit) { return HOURS.has(path) ? 'h' : MINUTES.has(path) ? 'min' : unit === 'fraction' ? '%' : unit; }

  function buildForm() {
    const host = $('st-fields'); host.textContent = '';
    const props = st.schema.input_schema.properties;
    for (const [section, fields] of Object.entries(st.schema.fields)) {
      const box = el('details', { open: OPEN.has(section) || undefined });
      box.append(el('summary', { text: LABELS[section] || section }));
      const grid = el('div', { class: 'st-fields-grid' });
      const sp = section === 'events' ? props.events.anyOf[0].properties : props[section].properties;
      for (const [key, meta] of Object.entries(fields)) {
        const path = `${section}.${key}`;
        if (HIDDEN.has(path)) continue;
        const spec = sp[key] || {};
        const id = 'f-' + section + '-' + key;
        const wrap = el('div', { class: 'st-field', 'data-path': path });
        const label = el('label', { for: id, text: meta.description + (unitLabel(path, meta.unit) ? ` (${unitLabel(path, meta.unit)})` : '') });
        let input;
        if (spec.type === 'boolean') {
          input = el('select', { id }, el('option', { value: 'true', text: 'Yes' }), el('option', { value: 'false', text: 'No' }));
        } else if (spec.enum) {
          input = el('select', { id }, ...spec.enum.map((v) => el('option', { value: v, text: v.replace(/_/g, ' ') })));
        } else if (spec.type === 'string') {
          input = el('input', { id, maxlength: spec.maxLength || 80 });
        } else {
          input = el('input', { id, type: 'number', inputmode: 'decimal', step: 'any', min: spec.minimum !== undefined ? toDisplay(path, meta.unit, spec.minimum) : undefined, max: spec.maximum !== undefined ? toDisplay(path, meta.unit, spec.maximum) : undefined });
        }
        input.dataset.path = path; input.dataset.unit = meta.unit || ''; input.dataset.kind = spec.type || '';
        input.addEventListener('change', () => { st.stated.add(path); wrap.classList.add('stated'); });
        wrap.append(label, input);
        if (meta.default !== null && meta.default !== undefined && spec.type !== 'string') wrap.append(el('small', { text: 'Default ' + toDisplay(path, meta.unit, meta.default) + ' ' + (unitLabel(path, meta.unit) || '') }));
        grid.append(wrap);
      }
      box.append(grid);
      box.className = 'st-group'; box.dataset.section = section;
      host.append(box);
    }
  }

  function fillForm() {
    document.querySelectorAll('#st-fields [data-path]').forEach((input) => {
      if (!input.dataset.kind && input.tagName !== 'SELECT') return;
      if (input.classList && input.classList.contains('st-field')) return;
      const path = input.dataset.path; const v = get(path);
      if (st.stated.has(path)) return;   // keep an edit the visitor has not submitted yet
      if (input.tagName === 'SELECT' && input.dataset.kind === 'boolean') input.value = v === false ? 'false' : 'true';
      else if (input.tagName === 'SELECT') { if (v !== undefined) input.value = v; }
      else input.value = v === undefined ? '' : toDisplay(path, input.dataset.unit, v);
    });
  }

  function readForm() {
    // Start from what was already stated and add only the fields the visitor edited.
    const out = clone(st.input);
    if (Array.isArray(out.events)) out.events = Object.assign({ count: out.events.length }, out.events[0]);
    document.querySelectorAll('#st-fields input, #st-fields select').forEach((input) => {
      const path = input.dataset.path; const kind = input.dataset.kind;
      if (!st.stated.has(path)) return;
      if (Array.isArray(out.assumed)) out.assumed = out.assumed.filter((p) => p !== path);
      if (kind === 'boolean') { set(out, path, input.value === 'true'); return; }
      if (input.tagName === 'SELECT' || kind === 'string') { set(out, path, input.value || null); return; }
      if (input.value === '') { set(out, path, null); return; }
      const n = Number(input.value);
      if (!Number.isFinite(n)) throw new Error('Check the value of ' + path);
      let v = fromDisplay(path, input.dataset.unit, n);
      if (kind === 'integer') v = Math.round(v);
      set(out, path, v);
      if (path === 'facility.facility_mw') delete out.facility.it_mw;
      if (Array.isArray(out.assumed)) out.assumed = out.assumed.filter((p) => p !== path);
    });
    if (out.events && !Array.isArray(out.events) && out.events.count === 1) delete out.events.interval_s;
    st.input = out;
    return out;
  }

  // ---------- known / assumed / missing ----------
  function renderKnow(design) {
    const host = $('st-know'); host.textContent = '';
    if (!design) return;
    const list = (title, items, cls) => { if (!items.length) return; host.append(el('h4', { text: title })); host.append(el('ul', {}, ...items.map((t) => el('li', { class: cls, text: t })))); };
    const fmt = (x) => `${x.field}: ${typeof x.value === 'number' ? +x.value.toFixed(4) : x.value}`;
    host.append(el('p', { class: 'st-note', text: `Scenario ${design.scenario_id} · ${design.status === 'illustrative' ? 'illustrative draft: some site values are placeholders' : 'draft from stated values and defaults'}` }));
    list('Stated by you', (design.facts || []).map(fmt));
    list('Illustrative placeholders (not your site)', (design.assumptions || []).filter((a) => a.reason.startsWith('illustrative')).map(fmt), 'ill');
    list('Open questions', design.questions || []);
    list('Warnings', design.warnings || [], 'ill');
    const defaults = (design.assumptions || []).filter((a) => !a.reason.startsWith('illustrative'));
    if (defaults.length) {
      const d = el('details', {}, el('summary', { text: `Documented defaults (${defaults.length})` }), el('ul', {}, ...defaults.map((a) => el('li', { text: fmt(a) }))));
      host.append(d);
    }
  }

  // ---------- twin ----------
  function option() { return st.result && st.result.options[st.opt]; }
  function series() { const o = option(); return o ? o.trace.series : null; }

  function renderTabs() {
    const host = $('st-options'); host.textContent = '';
    st.result.options.forEach((o, i) => {
      const b = el('button', { type: 'button', role: 'tab', 'aria-selected': String(i === st.opt), text: (SHORT[o.option] || o.option) + (o.feasible ? ' ✓' : ''), title: o.label });
      b.addEventListener('click', () => { st.opt = i; renderTabs(); drawAll(); renderHeadline(); if (i) track('tool_interact', 'studio:option-' + o.option); });
      host.append(b);
    });
  }

  function node(g, x, y, w, h, title, value, color) {
    g.append(svg('rect', { x, y, width: w, height: h, rx: 10, fill: '#101e35', stroke: color, 'stroke-width': 1.5 }));
    const t = svg('text', { x: x + w / 2, y: y + 20, 'text-anchor': 'middle', fill: '#eaf0f8', 'font-size': 13, 'font-weight': 700 }); t.textContent = title; g.append(t);
    const v = svg('text', { x: x + w / 2, y: y + 40, 'text-anchor': 'middle', fill: color, 'font-size': 13, 'font-family': 'ui-monospace,monospace' }); v.textContent = value; g.append(v);
  }
  function flow(g, x1, y1, x2, y2, mw, color) {
    const active = Math.abs(mw) > 0.01;
    const line = svg('path', { d: `M${x1},${y1} L${x2},${y2}`, stroke: active ? color : '#22385e', 'stroke-width': active ? Math.min(8, 1.5 + Math.abs(mw) / 4) : 1.5, fill: 'none', class: active ? 'st-flow' : '' });
    if (active && mw < 0) line.setAttribute('class', 'st-flow rev');
    g.append(line);
  }
  function drawTwin() {
    const s = series(); const host = $('st-twin');
    host.querySelectorAll('g').forEach((n) => n.remove());
    if (!s) return;
    const i = Math.min(st.idx, s.t_s.length - 1);
    const o = option(); const comp = o.components;
    const g = svg('g', {});
    const v = (k) => s[k][i];
    const cap = v('cap_mw'), imp = v('import_mw'), viol = v('violation_mw');
    const event = v('event') === 1;
    node(g, 10, 120, 120, 56, 'Grid', `${f(imp, 2)} MW in`, viol > 1e-6 ? C.bad : C.imp);
    node(g, 170, 120, 140, 56, 'Meter / ceiling', `cap ${f(cap, 1)} MW`, event ? C.cap : C.fac);
    node(g, 360, 120, 110, 56, 'Site bus', `${f(v('facility_mw'), 2)} MW`, C.fac);
    node(g, 530, 10, 170, 56, 'Protected IT', `${f(v('protected_it_mw'), 2)} MW`, C.ok);
    node(g, 530, 82, 170, 56, 'Flexible GPU racks', `${f(v('flexible_it_mw'), 2)} MW · ${f(100 * v('throughput'), 0)}%`, C.gpu);
    node(g, 530, 154, 170, 56, 'Cooling + aux', `${f(v('cooling_mw') + comp.auxiliary, 2)} MW`, C.fac);
    const socTxt = v('soc') === null ? 'none' : `${f(v('battery_mw'), 2)} MW · ${f(100 * v('soc'), 0)}%`;
    node(g, 530, 226, 170, 56, 'Battery', socTxt, C.bat);
    node(g, 730, 154, 160, 56, 'On-site generation', `${f(v('generation_mw'), 2)} MW`, C.cap);
    flow(g, 130, 148, 170, 148, imp, viol > 1e-6 ? C.bad : C.imp);
    flow(g, 310, 148, 360, 148, imp, C.imp);
    flow(g, 470, 140, 530, 38, v('protected_it_mw'), C.ok);
    flow(g, 470, 144, 530, 110, v('flexible_it_mw'), C.gpu);
    flow(g, 470, 152, 530, 182, v('cooling_mw'), C.fac);
    flow(g, 530, 254, 470, 158, v('battery_mw'), C.bat);
    flow(g, 730, 182, 700, 182, v('generation_mw'), C.cap);
    const status = svg('text', { x: 14, y: 220, fill: viol > 1e-6 ? C.bad : event ? C.cap : C.ok, 'font-size': 14, 'font-weight': 700 });
    status.textContent = event ? (viol > 1e-6 ? `Restriction: ${f(viol, 2)} MW above ceiling` : 'Restriction: within ceiling') : (v('backlog_h') > 1e-6 ? `Recovering: ${f(v('backlog_h'), 2)} h deferred work` : 'Normal operation');
    g.append(status);
    const note = svg('text', { x: 14, y: 244, fill: '#8fa3c2', 'font-size': 11 }); note.textContent = 'Simulated values · GPU cap setpoint ' + f(100 * v('gpu_cap_setpoint'), 0) + '% (draw shown above)'; g.append(note);
    host.append(g);
    send3d(i);
    $('st-time').value = i;
    $('st-clock').textContent = `Scenario time ${hhmm(s.t_s[i])} of ${hhmm(s.t_s[s.t_s.length - 1])}`;
    const badge = $('st-state'); badge.textContent = event ? 'Simulated restriction event' : 'Simulated';
    st.result && drawCursor(i);
  }

  // Drive the shared campus viewer (static/case-study/campus3d.js) through its documented event.
  function send3d(i) {
    const s = series(); const sc = st.full; if (!s || !sc) return;
    const v = (k) => s[k][i];
    const detail = {
      s: { itMw: st.result.options[st.opt].components.it, bessMwh: (sc.battery || {}).energy_mwh || 0,
           solarMw: (sc.solar || {}).mw || 0, windMw: (sc.wind || {}).mw || 0, genMw: (sc.generation || {}).mw || 0,
           company: (sc.site && sc.site.name) || 'Your data centre concept', brandColor: '#54e8bd', animate: !!st.animate },
      peak: (sc.facility || {}).facility_mw || 0,
      row: { grid: v('import_mw'), battery: v('battery_mw'), event: v('event') === 1, violation: v('violation_mw'),
             generation: v('generation_mw'), wind: (sc.wind || {}).mw || 0 },
    };
    window.gridpassCurrentScenario = detail;
    window.dispatchEvent(new CustomEvent('gridpass:scenario', { detail }));
    st.animate = false;
  }

  // ---------- charts ----------
  function chart(id, lines, { yMax, y2Max, y2Label, shadeKey = 'event' } = {}) {
    const host = $(id); host.textContent = '';
    const s = series(); if (!s) return;
    const W = 440, H = 210, L = 34, R = y2Max ? 36 : 8, T = 8, B = 22;
    const n = s.t_s.length; const tMax = s.t_s[n - 1] || 1;
    const x = (t) => L + (W - L - R) * (t / tMax);
    const max = yMax || Math.max(1, ...lines.filter((l) => !l.right).flatMap((l) => l.values.map((v) => v || 0))) * 1.1;
    const min = Math.min(0, ...lines.filter((l) => !l.right).flatMap((l) => l.values.map((v) => v || 0))) * 1.1;
    const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min || 1));
    const y2 = (v) => T + (H - T - B) * (1 - v / (y2Max || 1));
    s[shadeKey].forEach((e, i) => { if (e) host.append(svg('rect', { x: x(s.t_s[i]), y: T, width: Math.max(1, x(s.t_s[Math.min(i + 1, n - 1)]) - x(s.t_s[i])), height: H - T - B, fill: '#fbbf2414' })); });
    for (let k = 0; k <= 4; k++) {
      const v = min + (max - min) * k / 4;
      host.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: C.grid, 'stroke-width': 0.5 }));
      const t = svg('text', { x: L - 4, y: y(v) + 4, 'text-anchor': 'end', fill: '#8fa3c2', 'font-size': 11 }); t.textContent = f(v, max - min < 5 ? 1 : 0); host.append(t);
      if (y2Max) { const t2 = svg('text', { x: W - R + 4, y: y2(y2Max * k / 4) + 4, fill: '#8fa3c2', 'font-size': 11 }); t2.textContent = f(y2Max * k / 4, 0) + (y2Label || ''); host.append(t2); }
    }
    for (let k = 0; k <= 4; k++) { const t = svg('text', { x: x(tMax * k / 4), y: H - 6, 'text-anchor': 'middle', fill: '#8fa3c2', 'font-size': 11 }); t.textContent = hhmm(tMax * k / 4); host.append(t); }
    const fig = host.parentNode; let legend = fig.querySelector('.st-legend');
    if (!legend) { legend = el('div', { class: 'st-legend' }); fig.append(legend); }
    legend.textContent = '';
    for (const l of lines) {
      const pts = l.values.map((v, i) => v === null ? null : `${x(s.t_s[i]).toFixed(1)},${(l.right ? y2(v) : y(v)).toFixed(1)}`).filter(Boolean);
      host.append(svg('polyline', { points: pts.join(' '), fill: 'none', stroke: l.color, 'stroke-width': l.width || 1.8, 'stroke-dasharray': l.dash || '' }));
      legend.append(el('span', {}, el('i', { style: `background:${l.color}` }), l.label + (l.right ? ' (right axis)' : '')));
    }
    host.append(svg('line', { class: 'st-cursor', x1: x(0), x2: x(0), y1: T, y2: H - B, stroke: '#eaf0f8', 'stroke-width': 1, 'stroke-dasharray': '3 3' }));
    host.dataset.l = L; host.dataset.w = W - L - R; host.dataset.tmax = tMax;
  }
  function drawCursor(i) {
    const s = series(); if (!s) return;
    ['st-chart-grid', 'st-chart-gpu', 'st-chart-bat'].forEach((id) => {
      const host = $(id); const c = host.querySelector('.st-cursor'); if (!c) return;
      const X = +host.dataset.l + +host.dataset.w * (s.t_s[i] / (+host.dataset.tmax || 1));
      c.setAttribute('x1', X); c.setAttribute('x2', X);
    });
  }
  function drawCharts() {
    const s = series(); if (!s) return;
    chart('st-chart-grid', [
      { values: s.cap_mw, color: C.cap, label: 'ceiling', dash: '6 3', width: 2 },
      { values: s.facility_mw, color: C.fac, label: 'facility' },
      { values: s.import_mw, color: C.imp, label: 'import', width: 2.2 },
      { values: s.violation_mw, color: C.bad, label: 'above ceiling (bucket max)' },
    ]);
    chart('st-chart-gpu', [
      { values: s.flexible_it_mw, color: C.gpu, label: 'flexible GPU MW', width: 2 },
      { values: s.backlog_h, color: C.back, label: 'deferred work h' },
      { values: s.throughput.map((v) => v * 100), color: C.thr, label: 'throughput %', right: true, dash: '4 2' },
    ], { y2Max: 100, y2Label: '%' });
    chart('st-chart-bat', [
      { values: s.battery_mw, color: C.bat, label: 'battery MW', width: 2 },
      { values: s.soc.map((v) => v === null ? null : v * 100), color: C.soc, label: 'SOC %', right: true, dash: '4 2' },
    ], { y2Max: 100, y2Label: '%' });
  }
  function drawAll() { const s = series(); if (!s) return; $('st-time').max = s.t_s.length - 1; drawCharts(); drawTwin(); }

  // ---------- comparison, brief ----------
  // One simple card per option: plain name, one-line description, verdict, one key figure.
  // Technical detail stays available in a collapsed "Details" block.
  const PLAIN = { firm_only: 'No flexibility: the site must fit the firm connection', flexible_gpu_cooling: 'Briefly slow AI work and cooling, no battery',
                  battery_only: 'A battery covers the gap, workloads untouched', combined: 'Battery plus AI power control',
                  combined_generation: 'Battery, AI power control and on-site generation' };
  function shortIssue(o) {
    const t = o.issues.join(' ');
    if (o.option === 'firm_only' && !o.feasible) return 'The site needs more than the firm connection.';
    if (/runs out before the event ends/.test(t)) return 'The battery runs out before the restriction ends.';
    if (/full power, protected and minimum loads exceed/.test(t)) return 'Not enough flexibility to stay under the limit.';
    if (/Cooling payback/.test(t)) return 'Cooling catch-up after the event goes over the limit.';
    if (/do not cover the full gap/.test(t)) return 'Not enough flexibility for the whole restriction.';
    return '';
  }
  function renderCompare() {
    const r = st.result; const host = $('st-compare'); host.textContent = '';
    const best = r.brief.best_option;
    for (const o of r.options) {
      const m = o.metrics;
      const card = el('article', { class: 'st-opt ' + (o.feasible ? 'ok' : 'bad') + (o.option === best ? ' best' : ''), 'data-option': o.option });
      card.append(el('div', { class: 'st-opt-head' }, el('h3', { text: SHORT[o.option] || o.option }), o.option === best ? el('span', { class: 'st-best', text: 'Recommended' }) : null));
      card.append(el('p', { class: 'st-opt-desc', text: PLAIN[o.option] || o.label }));
      card.append(el('p', { class: 'st-verdict', text: o.feasible ? '✓ Holds the grid limit' : `✗ Up to ${f(m.peak_violation_mw, 1)} MW over the limit` }));
      card.append(el('p', { class: 'st-opt-key' }, el('small', { text: 'Supports up to' }), el('b', { text: f(o.feasible_facility.facility_mw, 0) + ' MW' })));
      const why = o.feasible ? '' : shortIssue(o);
      if (why) card.append(el('p', { class: 'st-opt-why', text: why }));
      const dl = el('dl', { class: 'st-kv' });
      const kv = (k, v) => dl.append(el('dt', { text: k }), el('dd', { text: v }));
      kv('Energy over the limit', f(m.violation_mwh, 1) + ' MWh');
      kv('Lowest AI throughput', f(100 * m.gpu_min_throughput, 0) + ' %');
      kv('Work deferred', f(m.deferred_work_h, 1) + ' h' + (m.remaining_backlog_h > 1e-6 ? ` (${f(m.remaining_backlog_h, 1)} h still open)` : ''));
      kv('Battery used', f(m.battery_discharge_mwh, 1) + ' MWh');
      const details = el('details', { class: 'st-opt-details' }, el('summary', { text: 'Details' }),
        el('p', { class: 'st-note st-mobile-only', text: PLAIN[o.option] || o.label }), dl);
      if (o.issues.length) details.append(el('p', { class: 'st-note', text: o.issues.join(' ') }));
      card.append(details);
      host.append(card);
    }
    const l = r.like_for_like;
    $('st-likeforlike').textContent = `Same site for every option: ${f(l.facility_mw, 0)} MW, ${l.events.length > 1 ? l.events.length + ' restrictions' : 'one restriction'} of ${f(l.events[0].duration_s / 3600, 1)} h. “Supports up to” is a quick screening estimate.`;
  }
  function renderBrief() {
    const r = st.result; const b = r.brief; const host = $('st-brief'); host.textContent = '';
    host.append(el('p', { text: b.summary }));
    const dl = el('dl', { class: 'st-kv' });
    const kv = (k, v) => dl.append(el('dt', { text: k }), el('dd', { text: v }));
    kv('Recommended next assessment', b.recommended_next_assessment);
    kv('Gap to target', f(b.gap_to_target_mw, 1) + ' MW');
    kv('Evidence level', b.evidence_level.replace(/_/g, ' '));
    kv('Status', 'simulated (not measured, not live)');
    kv('Scenario', `${b.scenario_id} · ${b.model_version}`);
    if (r.bess_for_remaining_gap && r.bess_for_remaining_gap.power_mw > 0) kv('Screening battery for the remaining gap', `${f(r.bess_for_remaining_gap.power_mw, 1)} MW / ${f(r.bess_for_remaining_gap.energy_mwh, 1)} MWh delivered`);
    const econ = r.options.find((o) => o.option === (b.best_option || 'combined')) || r.options[0];
    if (econ.economics.status === 'estimated') kv('Economics (your inputs)', Object.entries(econ.economics).filter(([k, v]) => typeof v === 'number').map(([k, v]) => `${k.replace(/_/g, ' ')}: ${f(v, 0)}`).join(' · '));
    kv('Offer', b.offer);
    host.append(dl);
    const lim = $('st-limits'); lim.textContent = '';
    r.limitations.forEach((x) => lim.append(el('li', { text: x })));
    ['st-download', 'st-copy'].forEach((id) => { $(id).disabled = false; });
    const share = $('st-share'); share.hidden = false;
  }
  function anonLink() {
    const sc = clone(st.input); delete sc.site;
    const raw = btoa(unescape(encodeURIComponent(JSON.stringify(sc)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return location.origin + '/gridpass-site/studio/#scenario=' + raw;
  }

  // ---------- headline ----------
  function renderHeadline() {
    const host = $('st-headline'); host.textContent = '';
    const r = st.result; const o = option(); if (!r || !o) return;
    const sc = st.full; const m = o.metrics; const firm = sc.grid.firm_import_mw;
    const target = sc.facility.facility_mw; const unlocked = Math.max(0, Math.min(o.feasible_facility.facility_mw, target) - firm);
    const kpi = (label, value, sub, cls) => host.append(el('div', { class: 'st-kpi ' + (cls || '') }, el('small', { text: label }), el('b', { text: value }), sub ? el('span', { text: sub }) : null));
    kpi('Your data centre', f(target, 0) + ' MW', `on a ${f(firm, 0)} MW firm connection`);
    kpi('Power unlocked beyond firm', '+' + f(unlocked, 1) + ' MW', 'modeled with ' + (SHORT[o.option] || o.option).toLowerCase(), unlocked > 0.05 ? 'ok' : '');
    kpi('Grid limit during restriction', o.feasible ? 'Held' : f(m.peak_violation_mw, 1) + ' MW over', o.feasible ? `${f((m.event_s || 0) / 3600, 1)} h event simulated` : 'see options below', o.feasible ? 'ok' : 'bad');
    kpi('AI throughput kept', f(100 * m.gpu_min_throughput, 0) + ' %', m.deferred_work_h > 0 ? `${f(m.deferred_work_h, 1)} h of work deferred, then recovered` : 'no work deferred');
    const p = st.design && st.design.proposal;
    if (p) host.append(el('p', { class: 'st-proposal', text: '⚡ ' + p.text }));
    const quote = el('a', { class: 'btn p', href: '#contact', id: 'st-quote', 'data-cta': 'studio-quote' }, 'Request a quote for this data centre →');
    quote.addEventListener('click', (e) => {
      e.preventDefault();
      const need = document.querySelector('#st-review select[name=need]'); if (need) need.value = 'quote';
      $('st-review-h').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      setTimeout(() => { const n = document.querySelector('#st-review [name=name]'); if (n) n.focus({ preventScroll: true }); }, 450);
    });
    host.append(el('div', { class: 'st-quote-row' }, quote, el('small', { text: 'Free, no obligation. A GridPass engineer replies with scope and price.' })));
  }

  // ---------- run ----------
  function busy(on) { ['st-run', 'st-apply'].forEach((id) => { $(id).disabled = on; }); }
  async function simulate(designResult, source) {
    stop();
    const sent = new Set(st.stated);   // edits made while this request runs stay pending
    busy(true); $('st-form-error').textContent = '';
    try {
      const d = designResult || await api('/api/studio/design', { scenario: st.input });
      st.design = d; st.input = clone(d.input); st.full = clone(d.scenario);
      sent.forEach((p) => st.stated.delete(p));
      renderKnow(d); fillForm();
      const r = await api('/api/studio/compare', { scenario: st.input, trace_points: 240, channel: 'web', source: source || (designResult ? 'prompt' : 'edit') });
      st.result = r;
      const best = r.options.findIndex((o) => o.option === (r.brief.best_option || 'combined'));
      st.opt = best >= 0 ? best : 0; st.idx = 0;
      st.animate = true;
      renderTabs(); drawAll(); renderCompare(); renderBrief(); renderHeadline();
      if (!st.viewed) { st.viewed = true; observeCompare(); }
    } catch (e) {
      $('st-form-error').textContent = e.message + (e.data && e.data.field ? ` (${e.data.field})` : '');
    } finally { busy(false); }
  }
  function observeCompare() {
    const target = $('st-compare'); let sent = false;
    const fire = () => { if (!sent) { sent = true; track('comparison_viewed', 'web:' + (st.result ? st.result.scenario_id.slice(4, 12) : '')); } };
    if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { fire(); io.disconnect(); } }); io.observe(target); } else fire();
  }
  async function ask() {
    const prompt = $('st-prompt').value.trim();
    if (!prompt) { $('st-reply').textContent = 'Type a short description or pick an example.'; return; }
    busy(true); $('st-reply').textContent = 'Working…';
    try {
      const r = await api('/api/studio/chat', { prompt, scenario: st.result ? st.input : undefined, channel: 'web' });
      $('st-reply').textContent = r.reply + (r.reply_note ? '\n' + r.reply_note : '');
      if (r.design && r.design.status === 'invalid') { $('st-reply').textContent = `${r.design.message}. ${(r.design.questions || []).join(' ')}`; busy(false); return; }
      if (r.scenario) st.input = clone(r.scenario);
      st.stated.clear(); document.querySelectorAll('.st-field.stated').forEach((n) => n.classList.remove('stated'));
      busy(false);
      await simulate(r.design && r.design.status !== 'invalid' ? r.design : null, 'prompt');
      $('st-twin-h').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    } catch (e) { $('st-reply').textContent = e.message; busy(false); }
  }

  // ---------- playback ----------
  function stop() { if (st.timer) { clearInterval(st.timer); st.timer = null; } $('st-play').textContent = '▶ Play'; $('st-play').setAttribute('aria-label', 'Play'); }
  function play() {
    const s = series(); if (!s) return;
    if (st.timer) { stop(); return; }
    if (st.idx >= s.t_s.length - 1) st.idx = 0;
    $('st-play').textContent = '❚❚ Pause'; $('st-play').setAttribute('aria-label', 'Pause');
    track('tool_interact', 'studio:play');
    st.timer = setInterval(() => { const n = series().t_s.length; st.idx += 1; if (st.idx >= n) { st.idx = n - 1; stop(); } drawTwin(); }, 60);
  }

  // ---------- review ----------
  function reviewInputs() {
    const fd = new FormData($('st-review'));
    const v = (k) => String(fd.get(k) || '').trim();
    const params = new URLSearchParams(location.search);
    const utm = ['utm_source', 'utm_medium', 'utm_campaign'].filter((k) => params.get(k)).map((k) => `${k}=${params.get(k)}`).join('&');
    const out = { contact: { name: v('name'), email: v('email'), company: v('company'), role: v('role') },
      project: { location: v('location'), timeline: v('timeline'), need: v('need'), notes: v('notes') }, channel: params.get('utm_source') === 'example' ? 'example' : 'web' };
    if (utm) out.utm = utm.slice(0, 300);
    if (fd.get('attach') && st.result) out.scenario = st.input;
    return out;
  }
  function renderPreview(p) {
    const w = p.will_store; const host = $('st-preview-content'); host.textContent = '';
    const dl = el('dl', { class: 'st-kv' });
    const kv = (k, v) => dl.append(el('dt', { text: k }), el('dd', { text: v || 'not given' }));
    kv('Name', w.contact.name); kv('Email', w.contact.email); kv('Company', w.contact.company); kv('Role', w.contact.role);
    kv('Location', w.project.location); kv('Timeline', w.project.timeline); kv('Need', w.project.need); kv('Notes', w.project.notes);
    if (w.scenario_snapshot) {
      const s = w.scenario_snapshot;
      kv('Scenario', `${s.scenario_id}: ${f(s.facility_mw, 1)} MW facility, ${f(s.firm_import_mw, 1)} MW firm, battery ${f(s.battery_mw, 1)} MW / ${f(s.battery_mwh, 1)} MWh (recomputed by GridPass)`);
      kv('Summary', s.summary);
    } else kv('Scenario', 'not attached');
    if (w.missing_information.length) kv('Missing (optional)', w.missing_information.join(', '));
    host.append(dl);
    $('st-privacy').textContent = p.privacy_notice;
    $('st-preview-box').hidden = false; $('st-consent').checked = false; $('st-confirm').disabled = true;
    $('st-preview-box').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  async function previewReview() {
    $('st-review-error').textContent = ''; $('st-done').textContent = '';
    if (!$('st-review').reportValidity()) return;
    try {
      st.reviewInputs = reviewInputs();
      st.preview = await api('/api/studio/review/preview', { review: st.reviewInputs });
      renderPreview(st.preview);
    } catch (e) { $('st-review-error').textContent = e.message; }
  }
  async function confirmReview() {
    if (!$('st-consent').checked || !st.preview) return;
    $('st-confirm').disabled = true; $('st-review-error').textContent = '';
    try {
      const r = await api('/api/studio/review/confirm', { review: st.reviewInputs, confirmation_token: st.preview.confirmation_token, consent: true });
      $('st-preview-box').hidden = true;
      $('st-done').textContent = `Thank you. Request received (reference ${r.reference}). ${r.next}`;
    } catch (e) {
      $('st-review-error').textContent = e.message + (e.status >= 500 ? ' Your details were not saved; you can retry.' : '');
      $('st-confirm').disabled = !$('st-consent').checked;
    }
  }

  // ---------- boot ----------
  function scenarioFromHash() {
    const m = location.hash.match(/scenario=([A-Za-z0-9_-]{4,8000})/);
    if (!m) return null;
    try { const b = m[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(decodeURIComponent(escape(atob(b + '='.repeat((4 - b.length % 4) % 4))))); } catch (e) { return null; }
  }
  async function boot() {
    const style = document.createElement('style');
    style.textContent = '.st-flow{stroke-dasharray:10 8;animation:stflow 1.2s linear infinite}.st-flow.rev{animation-direction:reverse}@keyframes stflow{to{stroke-dashoffset:-36}}@media (prefers-reduced-motion:reduce){.st-flow{animation:none}}';
    document.head.append(style);
    track('studio_open', new URLSearchParams(location.search).get('utm_source') || 'web');
    if (matchMedia('(max-width: 720px)').matches) $('st-charts-box').open = false;   // phones: charts on request
    // Reasons are hidden on the phone card itself; repeat them inside Details there.
    try { st.schema = await api('/api/studio/schema'); } catch (e) { $('st-planner-note').textContent = 'Studio is unavailable right now: ' + e.message; return; }
    const p = st.schema.planner;
    $('st-planner-note').textContent = p.planner === 'model'
      ? 'An AI assistant reads your text; all figures come from the GridPass simulator.'
      : 'Your figures (MW, MWh, hours) are read from the text; all results come from the GridPass simulator.';
    const ex = $('st-examples');
    const MAIN = ['ai_campus_flexible', 'data_centre_solar', 'data_centre_wind', 'data_centre_gas', 'hybrid_campus'];
    (st.schema.templates || []).filter((t) => MAIN.includes(t.id)).forEach((t) => {
      const b = el('button', { type: 'button', class: 'st-chip', text: t.label, title: t.prompt, 'data-template': t.id });
      b.addEventListener('click', () => { $('st-prompt').value = t.prompt; track('tool_interact', 'studio:template-' + t.id); ask(); });
      ex.append(b);
    });
    buildForm();
    const fromLink = scenarioFromHash();
    if (fromLink) st.input = fromLink;
    fillForm();
    $('st-ask').addEventListener('submit', ask);
    $('st-form').addEventListener('submit', () => { try { readForm(); simulate(); } catch (e) { $('st-form-error').textContent = e.message; } });
    $('st-reset-form').addEventListener('click', () => { st.input = clone(DEFAULT); st.stated.clear(); document.querySelectorAll('.st-field.stated').forEach((n) => n.classList.remove('stated')); fillForm(); simulate(null, 'example'); });
    $('st-play').addEventListener('click', play);
    $('st-reset').addEventListener('click', () => { stop(); st.idx = 0; drawTwin(); });
    $('st-time').addEventListener('input', (e) => { stop(); st.idx = +e.target.value; drawTwin(); });
    $('st-download').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(st.result, null, 2)], { type: 'application/json' });
      const a = el('a', { href: URL.createObjectURL(blob), download: `gridpass-${st.result.scenario_id}.json` }); document.body.append(a); a.click(); a.remove();
      track('tool_interact', 'studio:download');
    });
    $('st-copy').addEventListener('click', async () => {
      const b = st.result.brief;
      const text = `${b.summary}\nNext: ${b.recommended_next_assessment}\nScenario ${b.scenario_id} (${b.model_version}), status: simulated.\n${anonLink()}`;
      try { await navigator.clipboard.writeText(text); $('st-copy').textContent = 'Copied'; } catch (e) { window.prompt('Copy the summary', text); }
      track('tool_interact', 'studio:copy');
    });
    $('st-share').addEventListener('click', async (e) => { e.preventDefault(); const l = anonLink(); try { await navigator.clipboard.writeText(l); $('st-share').textContent = 'Link copied (no contact data)'; } catch (err) { window.prompt('Copy the link', l); } });
    $('st-review').addEventListener('submit', previewReview);
    $('st-consent').addEventListener('change', (e) => { $('st-confirm').disabled = !e.target.checked; });
    $('st-confirm').addEventListener('click', confirmReview);
    $('st-edit').addEventListener('click', () => { $('st-preview-box').hidden = true; st.preview = null; });
    const q = new URLSearchParams(location.search).get('q');
    if (q && q.trim()) { $('st-prompt').value = q.slice(0, 2000); await ask(); } else await simulate(null, 'example');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
