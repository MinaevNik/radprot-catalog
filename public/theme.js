(() => {
  const storageKey = 'radprot-theme';
  const root = document.documentElement;

  try {
    if (localStorage.getItem(storageKey) === 'dark') root.dataset.theme = 'dark';
  } catch {
    // The theme can still be changed on this page when storage is unavailable.
  }

  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('.theme-toggle');
    const setTheme = theme => {
      root.dataset.theme = theme;
      toggle.setAttribute('aria-pressed', String(theme === 'dark'));
    };
    setTheme(root.dataset.theme || 'light');
    toggle.hidden = false;

    toggle.addEventListener('click', () => {
      const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      setTheme(theme);
      try {
        localStorage.setItem(storageKey, theme);
      } catch {
        // Keep the chosen theme active for the current page.
      }
    });

    window.addEventListener('storage', event => {
      if (event.key === storageKey || event.key === null) {
        setTheme(event.newValue === 'dark' ? 'dark' : 'light');
      }
    });
  });
})();
