// Preserve native details/summary keyboard access. Close the menu when a link
// is activated, Escape is pressed, or the user clicks outside the menu.
(() => {
  const menus = [...document.querySelectorAll('.mobile-menu')];
  if (!menus.length) return;
  document.addEventListener('click', (event) => {
    for (const menu of menus) {
      if (event.target.closest('.mobile-menu') === menu) {
        if (event.target.closest('.mobile-menu-panel a')) menu.open = false;
      } else if (menu.open) {
        menu.open = false;
      }
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    for (const menu of menus) {
      if (menu.open) {
        menu.open = false;
        menu.querySelector('summary')?.focus();
      }
    }
  });
})();
