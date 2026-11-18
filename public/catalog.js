(() => {
  const workspace = document.querySelector('.catalog-workspace');
  const tableBody = workspace.querySelector('tbody');
  const sortMenu = workspace.querySelector('.sort-menu');
  const feed = workspace.querySelector('.feed-footer');
  const more = feed?.querySelector('.feed-more');
  const feedStatus = feed?.querySelector('.feed-status');
  const feedFirst = Number(feed?.dataset.feedFirst);
  let batch = Number(feed?.dataset.feedBatch || 1);
  let loadingBatch;
  let automaticLoadPaused = false;
  let restoring = true;

  const drawer = document.querySelector('.experiment-drawer');
  const title = drawer.querySelector('#drawer-title');
  const context = drawer.querySelector('#drawer-context');
  const closeButton = drawer.querySelector('.drawer-close');
  const scrollArea = drawer.querySelector('.drawer-scroll');
  const status = drawer.querySelector('.drawer-status');
  const data = drawer.querySelector('.drawer-data');
  const full = drawer.querySelector('#drawer-full');
  const retry = drawer.querySelector('.drawer-retry');
  const copy = drawer.querySelector('.drawer-copy');
  const copyUrl = drawer.querySelector('.drawer-copy-url');
  const copyStatus = drawer.querySelector('.drawer-copy-status');
  let currentId;
  let triggerId;
  let backgroundScroll = 0;
  let previewRequest;
  let closing = false;
  let pointerOnBackdrop = false;

  const rowLink = id => tableBody?.querySelector(`[data-experiment-id="${id}"]`);
  const hashId = () => location.hash.match(/^#experiment-([1-9]\d{0,18})$/)?.[1];
  const catalogUrl = () => location.pathname + location.search;

  async function fetchJson(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  function rememberPosition() {
    if (restoring) return;
    const scroll = drawer.open ? backgroundScroll : window.scrollY;
    history.replaceState({ ...history.state, radprotCatalog: { batch, scroll } }, '');
  }

  function loadNextBatch() {
    if (!more || more.hidden) return Promise.resolve(false);
    if (loadingBatch) return loadingBatch;
    const nextUrl = new URL(more.href);
    const requestUrl = new URL(nextUrl);
    requestUrl.pathname = '/catalog/rows';
    feedStatus.textContent = 'Загружаем эксперименты…';
    more.setAttribute('aria-disabled', 'true');
    loadingBatch = fetchJson(requestUrl).then(result => {
      const oldCount = tableBody.rows.length;
      tableBody.insertAdjacentHTML('beforeend', result.html);
      batch = Number(nextUrl.searchParams.get('batch'));
      nextUrl.searchParams.set('batch', String(batch + 1));
      more.href = nextUrl.href;
      if (document.activeElement === more) {
        tableBody.rows[oldCount]?.querySelector('a')?.focus();
      }
      more.hidden = !result.hasNext;
      if (!result.hasNext) observer?.disconnect();
      const last = feedFirst + tableBody.rows.length - 1;
      const range = `Показано ${feedFirst}–${last} из ${feed.dataset.feedTotal}`;
      feedStatus.textContent = result.hasNext ? range : `Конец списка. ${range}.`;
      more.textContent = 'Показать ещё';
      automaticLoadPaused = false;
      return true;
    }).catch(() => {
      feedStatus.textContent = 'Не удалось загрузить следующие записи.';
      more.textContent = 'Повторить загрузку';
      automaticLoadPaused = true;
      return false;
    }).finally(() => {
      more.removeAttribute('aria-disabled');
      loadingBatch = null;
    });
    return loadingBatch;
  }

  const observer = more && 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    if (!automaticLoadPaused && entries.some(entry => entry.isIntersecting)) void loadNextBatch();
  }, { rootMargin: '0px 0px 280px' }) : null;

  async function showExperiment(id, restoreSelector = false) {
    context.textContent = `Эксперимент № ${id}`;
    title.textContent = rowLink(id)?.textContent || 'Быстрый просмотр';
    if (!drawer.open) {
      backgroundScroll = window.scrollY;
      triggerId = history.state?.radprotDrawer?.trigger || id;
      document.body.style.paddingInlineEnd = `${window.innerWidth - document.documentElement.clientWidth}px`;
      drawer.showModal();
    }
    currentId = id;
    previewRequest?.abort();
    const request = new AbortController();
    previewRequest = request;
    full.href = `/radioprotectors/${id}`;
    copyStatus.textContent = '';
    copyUrl.hidden = true;
    if (data.contains(document.activeElement) || document.activeElement === retry) closeButton.focus();
    data.replaceChildren();
    retry.hidden = true;
    scrollArea.scrollTop = 0;
    status.textContent = 'Загружаем эксперимент…';
    try {
      const result = await fetchJson(full.href + '?preview=1', { signal: request.signal });
      if (request.signal.aborted) return;
      title.textContent = result.title;
      data.innerHTML = result.html;
      status.textContent = '';
      if (restoreSelector && document.activeElement === closeButton) {
        data.querySelector('.drawer-select')?.focus({ preventScroll: true });
      }
    } catch {
      if (request.signal.aborted) return;
      status.textContent = 'Не удалось загрузить эксперимент.';
      retry.hidden = false;
    }
  }

  function syncDrawer() {
    const id = hashId();
    closing = false;
    if (id) {
      if (!drawer.open || id !== currentId) void showExperiment(id);
    } else if (drawer.open) {
      previewRequest?.abort();
      drawer.close();
      document.body.style.removeProperty('padding-inline-end');
      (rowLink(triggerId) || document.querySelector('main')).focus({ preventScroll: true });
      window.scrollTo(0, backgroundScroll);
    }
  }

  function requestClose() {
    if (closing) return;
    if (history.state?.radprotDrawer) {
      closing = true;
      history.back();
    } else {
      history.replaceState(history.state, '', catalogUrl());
      syncDrawer();
    }
  }

  function isPlainClick(event) {
    return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  }

  async function initialize() {
    history.scrollRestoration = 'manual';
    const saved = history.state?.radprotCatalog;
    while (saved && batch < saved.batch && await loadNextBatch()) { /* Restore loaded rows before scrolling. */ }
    if (saved) window.scrollTo(0, saved.scroll);
    restoring = false;
    if (more && !more.hidden) observer?.observe(more);
    syncDrawer();
  }

  workspace.addEventListener('click', event => {
    if (!isPlainClick(event)) return;
    const link = event.target.closest('a[data-experiment-id]');
    if (!link || restoring) return;
    event.preventDefault();
    rememberPosition();
    const id = link.dataset.experimentId;
    history.pushState({ ...history.state, radprotDrawer: { trigger: id } }, '', `#experiment-${id}`);
    void showExperiment(id);
  });
  more?.addEventListener('click', event => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    void loadNextBatch();
  });

  document.addEventListener('click', event => {
    if (!sortMenu.contains(event.target)) sortMenu.open = false;
  });
  sortMenu.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !sortMenu.open) return;
    sortMenu.open = false;
    sortMenu.querySelector('summary').focus();
  });

  drawer.addEventListener('cancel', event => {
    event.preventDefault();
    requestClose();
  });
  drawer.addEventListener('pointerdown', event => { pointerOnBackdrop = event.target === drawer; });
  drawer.addEventListener('click', event => {
    if (pointerOnBackdrop && event.target === drawer) requestClose();
  });
  drawer.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(drawer.querySelectorAll('button, a[href], input, select, summary'))
      .filter(element => !element.disabled && element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable.at(-1);
    const boundary = event.shiftKey ? first : last;
    if (document.activeElement === boundary) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
  drawer.addEventListener('change', event => {
    if (!event.target.matches('.drawer-select')) return;
    const id = event.target.value;
    history.replaceState(history.state, '', `#experiment-${id}`);
    void showExperiment(id, true);
  });
  closeButton.addEventListener('click', requestClose);
  retry.addEventListener('click', () => { void showExperiment(currentId); });
  full.addEventListener('click', rememberPosition);
  copy.addEventListener('click', async () => {
    const url = full.href;
    try {
      await navigator.clipboard.writeText(url);
      if (drawer.open && full.href === url) copyStatus.textContent = 'Ссылка скопирована.';
    } catch {
      if (!drawer.open || full.href !== url) return;
      copyUrl.value = url;
      copyUrl.hidden = false;
      copyUrl.select();
      copyStatus.textContent = 'Скопируйте выделенную ссылку.';
    }
  });

  window.addEventListener('pagehide', rememberPosition);
  window.addEventListener('popstate', () => { if (!restoring) syncDrawer(); });
  void initialize();
})();
