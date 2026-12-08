// Floating "Book a call" button: opens the Google Calendar booking page (heregoes.ai Workspace) in a dialog.
(() => {
  if (window.__ttuMounted) return;
  window.__ttuMounted = true;
  const BOOKING = 'https://calendar.google.com/calendar/appointments/schedules/AcZssZ1gwc9FVTghyo3xowpf1Uk7SAP7OQJVZBGeUMmpLtXo8hlyW3piHZpJ-sv_x5eVL6A1mark4syk';

  const css = document.createElement('link');
  const selfBase = (document.currentScript && document.currentScript.src) || location.href;
  css.rel = 'stylesheet'; css.href = new URL('talk-to-us.css?v=1', selfBase).href;
  document.head.appendChild(css);

  const root = document.createElement('div');
  root.className = 'ttu-root';
  root.innerHTML = `
    <button type="button" class="ttu-fab" aria-haspopup="dialog" aria-controls="ttu-dialog" aria-expanded="false">
      <picture><source srcset="/gridpass-site/img/andrii.webp" type="image/webp"><img class="ttu-fab-photo" src="/gridpass-site/img/andrii.jpg" width="48" height="48" alt="" decoding="async"></picture>
      <span class="ttu-fab-label">Book a call</span>
    </button>
    <div class="ttu-overlay" id="ttu-dialog" role="dialog" aria-modal="true" aria-labelledby="ttu-title" hidden data-open="0">
      <div class="ttu-panel">
        <div class="ttu-head">
          <h2 class="ttu-title" id="ttu-title">Book a <span>30 min call</span></h2>
          <a class="ttu-link" href="${BOOKING}" target="_blank" rel="noopener">Open in Google Calendar ↗</a>
          <button type="button" class="ttu-close" aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          </button>
        </div>
        <div class="ttu-body" data-ready="0">
          <div class="ttu-loading">Loading calendar…</div>
          <div class="ttu-cal"></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(root);

  const fab = root.querySelector('.ttu-fab');
  const overlay = root.querySelector('.ttu-overlay');
  const panel = root.querySelector('.ttu-panel');
  const closeBtn = root.querySelector('.ttu-close');
  const body = root.querySelector('.ttu-body');
  const cal = root.querySelector('.ttu-cal');
  let open = false, lastFocus = null;

  function mount() {
    if (cal.firstChild) return;
    const f = document.createElement('iframe');
    f.src = BOOKING + '?gv=true';
    f.title = 'Book a call with GridPass';
    f.addEventListener('load', () => { body.dataset.ready = '1'; });
    cal.appendChild(f);
  }

  function setOpen(next) {
    if (next === open) return;
    open = next;
    fab.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.classList.toggle('ttu-lock', open);
    if (open) {
      lastFocus = document.activeElement;
      overlay.hidden = false; void overlay.offsetWidth; overlay.dataset.open = '1';
      mount(); closeBtn.focus({ preventScroll: true });
    } else {
      overlay.dataset.open = '0';
      setTimeout(() => { overlay.hidden = true; (lastFocus || fab).focus({ preventScroll: true }); }, 220);
    }
  }

  fab.addEventListener('click', () => setOpen(true));
  closeBtn.addEventListener('click', () => setOpen(false));
  overlay.addEventListener('click', (e) => { if (e.target === overlay) setOpen(false); });
  panel.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') { e.preventDefault(); setOpen(false); } });
  document.querySelectorAll('a[href="https://gridpass.co/meet"]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); setOpen(true); }));
  if (location.hash === '#book') setOpen(true);
})();
