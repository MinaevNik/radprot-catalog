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

  const preview = document.querySelector('.experiment-preview');
  const title = preview.querySelector('#preview-title');
  const context = preview.querySelector('#preview-context');
  const closeButton = preview.querySelector('.preview-close');
  const scrollArea = preview.querySelector('.preview-scroll');
  const status = preview.querySelector('.preview-status');
  const data = preview.querySelector('.preview-data');
  const full = preview.querySelector('#preview-full');
  const retry = preview.querySelector('.preview-retry');
  const copy = preview.querySelector('.preview-copy');
  const copyUrl = preview.querySelector('.preview-copy-url');
  const copyStatus = preview.querySelector('.preview-copy-status');
  let currentId;
  let triggerId;
  let backgroundScroll = 0;
  let previewRequest;
  let closing = false;
  let pointerOnBackdrop = false;

  const rowLink = id => tableBody?.querySelector(`[data-experiment-id="${id}"]`);
  const hashId = () => location.hash.match(/^#experiment-([1-9]\d{0,18})$/)?.[1];
  const catalogUrl = () => location.pathname + location.search;
  const previewHistory = () => history.state?.radprotPreview || history.state?.radprotDrawer;

  async function fetchJson(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  function rememberPosition() {
    if (restoring) return;
    const scroll = preview.open ? backgroundScroll : window.scrollY;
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
    if (!preview.open) {
      backgroundScroll = window.scrollY;
      triggerId = previewHistory()?.trigger || id;
      document.body.style.paddingInlineEnd = `${window.innerWidth - document.documentElement.clientWidth}px`;
      preview.showModal();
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
        data.querySelector('.preview-select')?.focus({ preventScroll: true });
      }
    } catch {
      if (request.signal.aborted) return;
      status.textContent = 'Не удалось загрузить эксперимент.';
      retry.hidden = false;
    }
  }

  function syncPreview() {
    const id = hashId();
    closing = false;
    if (id) {
      if (!preview.open || id !== currentId) void showExperiment(id);
    } else if (preview.open) {
      previewRequest?.abort();
      preview.close();
      document.body.style.removeProperty('padding-inline-end');
      (rowLink(triggerId) || document.querySelector('main')).focus({ preventScroll: true });
      window.scrollTo(0, backgroundScroll);
    }
  }

  function requestClose() {
    if (closing) return;
    if (previewHistory()) {
      closing = true;
      history.back();
    } else {
      history.replaceState(history.state, '', catalogUrl());
      syncPreview();
    }
  }

  function isPlainClick(event) {
    return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  }

  function clickedBackdrop(event) {
    if (event.target !== preview) return false;
    const { left, top, right, bottom } = preview.getBoundingClientRect();
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
  }

  async function initialize() {
    history.scrollRestoration = 'manual';
    const saved = history.state?.radprotCatalog;
    while (saved && batch < saved.batch && await loadNextBatch()) { /* Restore loaded rows before scrolling. */ }
    if (saved) window.scrollTo(0, saved.scroll);
    restoring = false;
    if (more && !more.hidden) observer?.observe(more);
    syncPreview();
  }

  workspace.addEventListener('click', event => {
    if (!isPlainClick(event)) return;
    const link = event.target.closest('a[data-experiment-id]');
    if (!link || restoring) return;
    event.preventDefault();
    rememberPosition();
    const id = link.dataset.experimentId;
    history.pushState({ ...history.state, radprotPreview: { trigger: id } }, '', `#experiment-${id}`);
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

  preview.addEventListener('cancel', event => {
    event.preventDefault();
    requestClose();
  });
  preview.addEventListener('pointerdown', event => { pointerOnBackdrop = clickedBackdrop(event); });
  preview.addEventListener('click', event => {
    if (pointerOnBackdrop && clickedBackdrop(event)) requestClose();
  });
  preview.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(preview.querySelectorAll('button, a[href], input, select, summary, [tabindex="0"]'))
      .filter(element => !element.disabled && element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable.at(-1);
    const boundary = event.shiftKey ? first : last;
    if (document.activeElement === boundary) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
  preview.addEventListener('change', event => {
    if (!event.target.matches('.preview-select')) return;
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
      if (preview.open && full.href === url) copyStatus.textContent = 'Ссылка скопирована.';
    } catch {
      if (!preview.open || full.href !== url) return;
      copyUrl.value = url;
      copyUrl.hidden = false;
      copyUrl.select();
      copyStatus.textContent = 'Скопируйте выделенную ссылку.';
    }
  });

  window.addEventListener('pagehide', rememberPosition);
  window.addEventListener('popstate', () => { if (!restoring) syncPreview(); });
  void initialize();
})();
