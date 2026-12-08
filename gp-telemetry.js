// Lightweight, cookieless, zero-PII first-party funnel telemetry for GridPass.
// Emits aggregate events to /api/t (Cloudflare Workers Analytics Engine).
(() => {
  if (window.__gpTelemetryMounted) return;
  window.__gpTelemetryMounted = true;

  const host = (location.hostname || '').toLowerCase();
  // Static mirrors (GitHub Pages etc.) have no /api/t endpoint: stay silent.
  if (!/^(?:www\.)?gridpass\.(?:co|eu)$/.test(host)) return;
  const params = new URLSearchParams(location.search);
  const internal = params.get('gp_internal') === '1'
    || !/^(?:www\.)?gridpass\.(?:co|eu)$/.test(host);

  try {
    if (navigator.webdriver && !internal) return;
    if (localStorage.getItem('gp_ignore') === '1') return;
  } catch {}

  const path = (location.pathname || '/').slice(0, 120);
  const utmSource = (params.get('utm_source') || '').slice(0, 48);
  const utmCampaign = (params.get('utm_campaign') || '').slice(0, 48);

  let refHost = 'direct';
  try {
    if (document.referrer) {
      const rh = new URL(document.referrer).hostname.toLowerCase().replace(/^www\./, '');
      if (rh && rh !== 'gridpass.co' && rh !== 'gridpass.eu') refHost = rh.slice(0, 64);
    }
  } catch {}

  function send(event, target) {
    const body = JSON.stringify({
      event,
      path,
      target: String(target || '').slice(0, 80),
      ref: refHost,
      utm_source: utmSource,
      utm_campaign: utmCampaign,
      internal,
    });
    try {
      if (navigator.sendBeacon) {
        const blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon('/api/t', blob)) return;
      }
      fetch('/api/t', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
        credentials: 'omit',
      }).catch(() => {});
    } catch {}
  }

  // 1. Landing & page visits
  send('page_view', '');

  // 2. CTA & demo/contact/booking clicks
  const ctaSeen = new Set();
  function resolveCtaTarget(el) {
    if (el.dataset && el.dataset.cta) return el.dataset.cta;
    if (el.id === 'tool-send') {
      const form = document.getElementById('tool-form');
      return 'tool-send:' + (form?.dataset?.tool || 'unknown');
    }
    if (el.classList.contains('ttu-fab')) return 'book-call-fab';
    if (el.classList.contains('ttu-link')) return 'book-call-calendar';
    const href = (el.getAttribute('href') || '').trim();
    if (!href) return '';
    if (href.startsWith('mailto:')) return 'mailto';
    if (href === '/meet' || href === '/meet/' || href.endsWith('#book')) return 'book-call';
    if (href.includes('/get-your-gridpass')) return 'get-your-gridpass';
    if (href === '#contact' || href.endsWith('#contact')) return 'jump-contact';
    if (href === '/gridpass-site/dispatch/' || href === '/gridpass-site/dispatch') return 'open-dispatch';
    if (href === '/replay/' || href === '/replay') return 'open-replay';
    if (href === '/gridpass-site/tools/' || href.startsWith('/gridpass-site/tools/')) return 'open-tools';
    if (href.startsWith('/c/')) return 'open-case-study';
    return '';
  }

  document.addEventListener('click', (event) => {
    const el = event.target?.closest?.('a, button');
    if (!el) return;

    const cta = resolveCtaTarget(el);
    if (cta) {
      const key = 'cta:' + cta;
      if (!ctaSeen.has(key)) {
        ctaSeen.add(key);
        send('cta_click', cta);
      }
    }

    // Calculator scenario presets count as a real interaction, keyed by preset.
    if (el.dataset?.toolPreset) {
      const toolForm = el.closest?.('#tool-form');
      trackToolOnce('calculator:' + (toolForm?.dataset?.tool || 'tool') + ':preset-' + el.dataset.toolPreset);
      return;
    }

    // Interactive simulator / replay / case-study action buttons
    if (path.startsWith('/gridpass-site/dispatch')) {
      if (el.id && /^(mode-|preset-|frontier-run|step|apply|reset)/.test(el.id)) {
        trackToolOnce('dispatch:' + el.id);
      } else if (el.dataset?.preset) {
        trackToolOnce('dispatch:preset-' + el.dataset.preset);
      }
    } else if (path.startsWith('/replay')) {
      if (el.id === 'find' || el.id === 'worst') trackToolOnce('replay:' + el.id);
    } else if (path.startsWith('/c/') || path.startsWith('/case-study')) {
      if (el.id === 'play' || el.id === 'jump-event' || el.id === 'export' || el.id === 'copy-link') {
        trackToolOnce('case-study:' + el.id);
      } else if (el.dataset?.preset) {
        trackToolOnce('case-study:preset-' + el.dataset.preset);
      }
    }
  }, { passive: true });

  // 3. Calculator & simulator input interactions (deduplicated per control group per page)
  const toolSeen = new Set();
  const toolTimers = new Map();
  function trackToolOnce(key) {
    if (toolSeen.has(key)) return;
    toolSeen.add(key);
    send('tool_interact', key);
  }
  function scheduleTool(key) {
    if (toolSeen.has(key)) return;
    clearTimeout(toolTimers.get(key));
    toolTimers.set(key, setTimeout(() => trackToolOnce(key), 600));
  }

  document.addEventListener('input', (event) => {
    const target = event.target;
    if (!target) return;
    const toolForm = target.closest?.('#tool-form');
    if (toolForm) {
      // Preset clicks re-dispatch a synthetic input; they are tracked by the click handler instead.
      if (!event.isTrusted) return;
      scheduleTool('calculator:' + (toolForm.dataset.tool || 'tool'));
      return;
    }
    if (path.startsWith('/gridpass-site/dispatch')) {
      scheduleTool('dispatch:input');
    } else if (path.startsWith('/replay')) {
      scheduleTool('replay:input');
    } else if (path.startsWith('/c/') || path.startsWith('/case-study')) {
      scheduleTool('case-study:input');
    }
  }, { passive: true });

  // 4. Contact & site-review form submissions
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!form || !(form instanceof HTMLFormElement)) return;
    if (form.id === 'f' || form.classList.contains('contact-form') || form.classList.contains('tool-brief')) {
      // The brief form uses custom validation; count only submits with a valid email.
      if (form.classList.contains('tool-brief')) {
        const email = form.querySelector('input[type="email"]');
        if (!email || !email.value.trim() || !email.checkValidity()) return;
      }
      const offer = form.dataset?.offer || 'home-contact';
      send('form_submit', offer);
    }
  }, true);
})();
