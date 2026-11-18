import { readSubmission, webUrl } from './submissions.js';
import { catalogSortOptions } from './catalog-sort.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function hasValue(value) {
  return !['', '-', '—'].includes(String(value ?? '').trim());
}

function showValue(value, unit = '') {
  return hasValue(value)
    ? escapeHtml(value) + (unit ? '&nbsp;<span class="unit">' + escapeHtml(unit) + '</span>' : '')
    : '<span class="missing"><span aria-hidden="true">—</span><span class="visually-hidden">Нет данных</span></span>';
}

function radiationValue(value) {
  return showValue(value).replace(/\(X-ray\)/gi, '<span class="radiation-term">$&</span>');
}

function citationParts(value) {
  return hasValue(value) ? String(value).trim().split(/\s+\+\s+/) : [];
}

function sourceName(url) {
  const names = {
    'pubmed.ncbi.nlm.nih.gov': 'PubMed',
    'pmc.ncbi.nlm.nih.gov': 'PMC',
    'europepmc.org': 'Europe PMC',
    'doi.org': 'DOI',
    'sciencedirect.com': 'ScienceDirect',
    'link.springer.com': 'Springer',
    'researchgate.net': 'ResearchGate',
    'radiation-research.kglmeridian.com': 'Radiation Research',
  };
  const domain = url.hostname.replace(/^www\./, '');
  if (domain.endsWith('.cloudfront.net')) return 'CloudFront';
  return names[domain] || domain;
}

function externalLink(url, label) {
  return `<a href="${escapeHtml(url.href)}" title="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
}

function catalogSource(row) {
  const parts = citationParts(row.citation);
  const firstLink = parts.map(webUrl).find(Boolean);
  if (!firstLink) return parts.length
    ? `<a href="/radioprotectors/${escapeHtml(row.id)}#source">См. запись</a>`
    : showValue(null);
  const more = '+' + (parts.length - 1);
  return externalLink(firstLink, sourceName(firstLink)) + (parts.length > 1
    ? ` <a class="source-more" href="/radioprotectors/${escapeHtml(row.id)}#source" aria-label="${more} — другие источники записи">${more}</a>`
    : '');
}

function fullSource(value) {
  const parts = citationParts(value);
  if (!parts.length) return showValue(null);
  return `<ul class="source-list">${parts.map(part => {
    const url = webUrl(part);
    if (!url) return `<li>${escapeHtml(part)}</li>`;
    const domain = sourceName(url);
    const doi = url.pathname.match(/10\.\d{4,9}\/.+/i)?.[0];
    const pmid = domain === 'PubMed' ? url.pathname.match(/^\/(\d+)\/?$/)?.[1]
      : domain === 'Europe PMC' ? url.pathname.match(/^\/article\/med\/(\d+)\/?$/i)?.[1]
      : domain === 'ncbi.nlm.nih.gov' ? url.pathname.match(/^\/pubmed\/(\d+)\/?$/i)?.[1] : null;
    const pmcid = domain === 'PMC' ? url.pathname.match(/\bPMC\d+\b/i)?.[0] : null;
    const identifier = doi ? 'DOI ' + doi : pmid ? 'PMID ' + pmid : pmcid;
    return `<li>${externalLink(url, identifier && domain !== 'DOI' ? domain + ' · ' + identifier : identifier || domain)}</li>`;
  }).join('')}</ul>`;
}

const navItems = [
  ['catalog', '/', 'Каталог'],
  ['submit', '/submit', 'Подать заявку'],
  ['moderation', '/admin/submissions', 'Модерация'],
];

export function layout(title, body, current, pageClass = '') {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · RadProt Catalog</title>
  <script src="/theme.js"></script>
  <link rel="stylesheet" href="/styles.css">
</head>
<body${pageClass ? ` class="${pageClass}"` : ''}>
  <a href="#main-content" class="skip-link">Перейти к содержанию</a>
  <header class="topbar">
    <div class="site-width topbar-inner">
      <a class="brand" href="/"><span>Rad<span class="brand-accent">Prot</span></span> <span class="brand-caption">Catalog</span></a>
      <nav class="global-nav" aria-label="Разделы">
        ${navItems.map(([section, url, label]) => `<a href="${url}"${section === current ? ' aria-current="location"' : ''}>${label}</a>`).join('')}
      </nav>
      <button class="button-secondary theme-toggle" type="button" aria-pressed="false" hidden>Тёмная тема</button>
    </div>
  </header>
  <main class="site-width" id="main-content" tabindex="-1">${body}</main>
</body>
</html>`;
}

function dropdown(options, selected, emptyLabel) {
  const entries = options.some(([value]) => value === selected) || !selected
    ? options : [[selected, selected], ...options];
  return `<option value="">${emptyLabel}</option>${entries.map(([value, label]) =>
    `<option value="${escapeHtml(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}`;
}

function tableCell(label, html, className) {
  return `<td class="${className}" role="cell"><span class="cell-label" aria-hidden="true">${label}</span><span class="cell-value">${html}</span></td>`;
}

const metricOptions = [['fid', 'FID'], ['ld50', 'LD₅₀'], ['half_life', 'T½']];

export function catalogRows(rows) {
  return rows.map(row => `
    <tr class="experiment-row" role="row">
      <th class="compound-cell" scope="row" role="rowheader"><a href="/radioprotectors/${escapeHtml(row.id)}" data-experiment-id="${escapeHtml(row.id)}">${escapeHtml(row.substance_name || 'Вещество не указано')}</a></th>
      ${tableCell('Модель', showValue(row.organism_name), 'model-cell')}
      ${tableCell('Излучение', radiationValue(row.radiation_name), 'radiation-cell')}
      ${tableCell('Доза вещества', showValue(row.protector_dose), 'dose-cell')}
      ${tableCell('FID', showValue(row.fid), 'number-cell')}
      ${tableCell('LD₅₀, мг/кг', showValue(row.ld50_mgkg), 'number-cell')}
      ${tableCell('T½, ч', showValue(row.half_life_hours), 'number-cell')}
      ${tableCell('Источник', catalogSource(row), 'source-cell')}
    </tr>`).join('');
}

export function catalogPage({ rows, filters, sort, stats, facets, page, pageSize, total, hasNext, feed }) {
  const { q, substance, model, radiation, metric } = filters;
  const currentView = feed ? 'feed' : 'pages';
  const activeFacets = [substance, model, radiation, metric].filter(Boolean).length;
  const catalogUrl = ({ number = 1, order = sort.id, criteria = filters, view = currentView } = {}) => {
    const query = new URLSearchParams(Object.entries(criteria).filter(([, value]) => value));
    if (order !== 'name') query.set('sort', order);
    query.set('view', view);
    if (number > 1) query.set(view === 'feed' ? 'batch' : 'page', String(number));
    return '/?' + query.toString();
  };
  const first = (page - 1) * pageSize + 1;
  const resultCount = feed || !rows.length ? `Найдено: ${total}` : `${first}–${first + rows.length - 1} из ${total}`;
  const activeFilters = [
    ['q', 'Поиск', q], ['substance', 'Вещество', substance], ['model', 'Модель', model],
    ['radiation', 'Излучение', radiation], ['metric', 'Есть измерение', metricOptions.find(([key]) => key === metric)?.[1]],
  ].filter(([, , value]) => value);
  const pageCount = Math.ceil(total / pageSize);
  const pageButtons = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter(number => number >= 1 && number <= pageCount).sort((a, b) => a - b);
  const sortableHeader = (field, label, unit = '') => {
    const active = sort.field === field;
    return `<th scope="col" role="columnheader"${field !== 'substance_name' ? ' class="number-heading"' : ''}
      ${active ? ' aria-sort="' + (sort.direction === 'ASC' ? 'ascending' : 'descending') + '"' : ''}>
      ${label}${active ? ' <span class="sort-marker" aria-hidden="true">' + (sort.direction === 'ASC' ? '↑' : '↓') + '</span>' : ''}
      ${unit ? ' <span class="column-unit">' + unit + '</span>' : ''}</th>`;
  };
  return layout('Каталог радиопротекторов', `
    <section class="catalog-heading" aria-labelledby="catalog-title">
      <div>
        <h1 id="catalog-title">Каталог радиопротекторов</h1>
        <p class="page-note">Каждая строка описывает отдельный эксперимент.</p>
      </div>
      <dl class="catalog-totals" aria-label="Объём каталога">
        <div><dt>Вещества</dt><dd>${escapeHtml(stats.substances_count)}</dd></div>
        <div><dt>Эксперименты</dt><dd>${escapeHtml(stats.experiments_count)}</dd></div>
      </dl>
    </section>
    <section class="catalog-workspace" aria-labelledby="results-title">
    <form class="catalog-search" method="get" action="/" role="search" aria-label="Поиск в каталоге">
      ${sort.id !== 'name' ? `<input type="hidden" name="sort" value="${sort.id}">` : ''}
      <input type="hidden" name="view" value="${currentView}">
      <div class="search-primary">
        <div class="search-input"><label for="catalog-query" class="visually-hidden">Поиск по каталогу</label>
        <input id="catalog-query" name="q" type="search" maxlength="250" value="${escapeHtml(q)}" placeholder="Вещество, модель, DOI"></div>
        <button type="submit">Найти</button>
      </div>
      <details class="filter-panel">
        <summary>Фильтры${activeFacets ? ` <span class="filter-count">${activeFacets}</span>` : ''}</summary>
        <div class="filter-fields">
          <div class="filter-field"><label for="filter-substance">Вещество</label><input id="filter-substance" name="substance" maxlength="250" value="${escapeHtml(substance)}" placeholder="Часть названия"></div>
          <div class="filter-field"><label for="filter-model">Модель</label><select id="filter-model" name="model">${dropdown(facets.models.map(value => [value, value]), model, 'Все модели')}</select></div>
          <div class="filter-field"><label for="filter-radiation">Излучение</label><select id="filter-radiation" name="radiation">${dropdown(facets.radiation.map(value => [value, value]), radiation, 'Все типы')}</select></div>
          <div class="filter-field"><label for="filter-metric">Есть измерение</label><select id="filter-metric" name="metric">${dropdown(metricOptions, metric, 'Любое')}</select></div>
          <button type="submit" class="button-secondary">Применить</button>
        </div>
      </details>
    </form>
    ${activeFilters.length ? `<div class="active-filters">
      <ul aria-label="Применённые фильтры">${activeFilters.map(([key, label, value]) => {
        const text = label + ': ' + value;
        return `<li><a href="${escapeHtml(catalogUrl({ criteria: { ...filters, [key]: '' } }))}"
          aria-label="${escapeHtml(text)} — убрать фильтр">${escapeHtml(text)} <span aria-hidden="true">×</span></a></li>`;
      }).join('')}</ul>
      <a class="reset-link" href="${escapeHtml(catalogUrl({ criteria: {} }))}">Сбросить поиск и фильтры</a>
    </div>` : ''}
      <div class="results-heading">
        <div class="results-total">
          <h2 id="results-title">Эксперименты</h2>
          <p class="result-count">${resultCount}</p>
        </div>
        <nav class="catalog-view" aria-label="Вид каталога">
          <a href="${escapeHtml(catalogUrl({ view: 'pages' }))}"${feed ? '' : ' aria-current="true"'}>Страницы</a>
          <a href="${escapeHtml(catalogUrl({ view: 'feed' }))}"${feed ? ' aria-current="true"' : ''}>Лента</a>
        </nav>
        <details class="sort-menu">
          <summary><span class="sort-prefix">Порядок</span> <strong>${sort.label}</strong></summary>
          <ul aria-label="Варианты сортировки">
            ${catalogSortOptions.map(option => `<li><a href="${escapeHtml(catalogUrl({ order: option.id }))}"${sort.id === option.id ? ' aria-current="true"' : ''}>${option.label}</a></li>`).join('')}
          </ul>
        </details>
      </div>
      ${rows.length ? `
        <table class="experiments-table" role="table" aria-labelledby="results-title" aria-describedby="table-note">
          <thead role="rowgroup"><tr role="row">
            ${sortableHeader('substance_name', 'Вещество')}
            <th scope="col" role="columnheader">Модель</th>
            <th scope="col" role="columnheader">Излучение</th>
            <th scope="col" role="columnheader">Доза вещества</th>
            ${sortableHeader('fid', 'FID')}
            ${sortableHeader('ld50_mgkg', 'LD₅₀', 'мг/кг')}
            ${sortableHeader('half_life_hours', 'T½', 'ч')}
            <th scope="col" role="columnheader">Источник</th>
          </tr></thead>
          <tbody role="rowgroup">${catalogRows(rows)}</tbody>
        </table>
      ` : `<div class="empty-state"><p>${total ? 'На этой странице нет записей.' : 'Ничего не найдено.'}</p>
        <a href="${escapeHtml(total ? catalogUrl() : catalogUrl({ criteria: {} }))}">${total ? 'К началу списка' : 'Показать весь каталог'}</a>
      </div>`}
      ${rows.length ? `<div class="table-footer">
        <p class="table-note" id="table-note">«—» означает отсутствие данных. Сравнивайте показатели в сопоставимых условиях.</p>
        ${!feed && (page > 1 || hasNext) ? `<nav class="pagination" aria-label="Страницы результатов">
          ${page > 1 ? `<a class="button button-secondary" rel="prev" href="${escapeHtml(catalogUrl({ number: page - 1 }))}">← Предыдущая</a>` : ''}
          <div class="page-numbers">${pageButtons.map((number, index) =>
            (index && number > pageButtons[index - 1] + 1 ? '<span aria-hidden="true">…</span>' : '') +
            (number === page ? `<span class="page-number" aria-current="page">${number}</span>`
              : `<a class="page-number" href="${escapeHtml(catalogUrl({ number }))}" aria-label="${number} — страница результатов">${number}</a>`)
          ).join('')}</div>
          ${hasNext ? `<a class="button button-secondary" rel="next" href="${escapeHtml(catalogUrl({ number: page + 1 }))}">Следующая →</a>` : ''}
        </nav>` : ''}
      </div>` : ''}
      ${feed && rows.length ? `<div class="feed-footer" data-feed-batch="${page}" data-feed-total="${total}" data-feed-first="${first}">
        <p class="feed-status" role="status">${hasNext ? `Показано ${first}–${first + rows.length - 1} из ${total}` : 'Конец списка'}</p>
        ${page > 1 ? `<a class="button button-secondary" href="${escapeHtml(catalogUrl({ number: page - 1 }))}">Предыдущие записи</a>` : ''}
        ${hasNext ? `<a class="button button-secondary feed-more" href="${escapeHtml(catalogUrl({ number: page + 1 }))}">Показать ещё</a>` : ''}
      </div>` : ''}
    </section>
    <dialog class="experiment-preview" aria-labelledby="preview-title">
      <header class="preview-header">
        <div>
          <h2 id="preview-title">Эксперимент</h2>
          <p class="preview-context" id="preview-context"></p>
        </div>
        <button class="button-secondary preview-close" type="button" aria-label="Закрыть быстрый просмотр" autofocus><span aria-hidden="true">×</span></button>
      </header>
      <div class="preview-scroll" role="region" aria-label="Данные эксперимента" tabindex="0">
        <p class="preview-status" role="status"></p>
        <button class="button-secondary preview-retry" type="button" hidden>Повторить загрузку</button>
        <div class="preview-data"></div>
      </div>
      <footer class="preview-footer">
        <a class="button" id="preview-full">Полная страница</a>
        <button class="button-secondary preview-copy" type="button">Копировать ссылку</button>
        <input class="preview-copy-url" aria-label="Прямая ссылка на эксперимент" type="url" readonly hidden>
        <p class="preview-copy-status" role="status"></p>
      </footer>
    </dialog>
    <script src="/catalog.js" defer></script>
  `, 'catalog', 'catalog-page');
}

function fact(label, html, className = '') {
  return `<div><dt>${label}</dt><dd${className ? ' class="' + className + '"' : ''}>${html}</dd></div>`;
}

function experimentSections(row, heading = 'h2') {
  return `
    <div class="detail-grid">
      <section class="fact-section">
        <${heading}>Условия эксперимента</${heading}>
        <dl class="facts">
          ${fact('Модель', showValue(row.organism_name))}
          ${fact('Излучение', radiationValue(row.radiation_name))}
          ${fact('Доза вещества', showValue(row.protector_dose))}
        </dl>
      </section>
      <section class="fact-section">
        <${heading}>Измерения</${heading}>
        <dl class="facts">
          ${fact('FID', showValue(row.fid), 'measure')}
          ${fact('LD₅₀', showValue(row.ld50_mgkg, 'мг/кг'), 'measure')}
          ${fact('Период полувыведения,&nbsp;T½', showValue(row.half_life_hours, 'ч'), 'measure')}
          ${fact('Категория клиренса', showValue(row.clearance))}
        </dl>
      </section>
    </div>
    <section class="source-section" id="source">
      <${heading}>Источник</${heading}>
      ${fullSource(row.citation)}
    </section>
    ${hasValue(row.notes) ? `<section class="source-section"><${heading}>Заметки</${heading}><p class="notes">${escapeHtml(row.notes)}</p></section>` : ''}
    ${hasValue(row.composite_score) ? `<details class="legacy-details"><summary>Поля импорта</summary>
      <dl class="facts">${fact('Импортированный индекс', showValue(row.composite_score), 'measure')}</dl>
      <p class="page-note">Формула индекса в каталоге отсутствует.</p>
    </details>` : ''}
  `;
}

export function experimentPreview(row, related) {
  return {
    title: row.substance_name || 'Вещество не указано',
    html: `
      ${related.length > 1 ? `<label class="preview-switch">Экспериментальная запись
        <select class="preview-select">${related.map(item => {
          const label = [`№ ${item.id}`, ...[item.organism_name, item.protector_dose].filter(hasValue)].join(' · ');
          return `<option value="${escapeHtml(item.id)}"${item.id === row.id ? ' selected' : ''}>${escapeHtml(label)}</option>`;
        }).join('')}</select>
      </label>` : ''}
      ${experimentSections(row, 'h3')}
      ${hasValue(row.substance_description) ? `<section class="source-section"><h3>Описание соединения</h3><p class="notes">${escapeHtml(row.substance_description)}</p></section>` : ''}
    `,
  };
}

export function detailPage(row) {
  const name = row.substance_name || 'Вещество не указано';
  const title = escapeHtml(name).replace(/\)(?=[\p{L}\p{N}])/gu, ')<wbr>');
  return layout(name, `
    <nav class="breadcrumbs" aria-label="Местоположение"><a href="/">Каталог</a><span aria-hidden="true">/</span><span aria-current="page">Эксперимент № ${escapeHtml(row.id)}</span></nav>
    <header class="page-heading">
      <h1 class="compound-title${name.length > 32 ? ' compound-title-long' : ''}">${title}</h1>
      ${hasValue(row.substance_description) ? `<p class="page-note">${escapeHtml(row.substance_description)}</p>` : ''}
    </header>
    ${experimentSections(row)}
  `, 'catalog');
}

function entryFields(values, showHelp = false) {
  const field = name => escapeHtml(values[name] ?? '');
  const help = (name, text) => showHelp ? `<p class="field-help" id="help-${name}">${text}</p>` : '';
  const description = name => showHelp ? ` aria-describedby="help-${name}"` : '';
  return `
    <fieldset class="entry-group">
    <legend>Условия и источник</legend>
    <p class="group-caption">Обязательные поля</p>
    <div class="form-row form-row-two required-row">
      <label>Вещество<input required name="substance_name" maxlength="250" value="${field('substance_name')}"></label>
      <label>Организм или модель<input required name="organism_name" maxlength="400" value="${field('organism_name')}"></label>
    </div>
    <div class="form-row form-row-two required-row">
      <label>Тип излучения<input required name="radiation_type" maxlength="250" value="${field('radiation_type')}"></label>
      <label>Источник<input required name="reference" type="url" maxlength="2048" value="${field('reference')}"></label>
    </div>
    </fieldset>
    <fieldset class="entry-group">
    <legend>Измерения</legend>
    <p class="group-caption">Необязательные поля</p>
    <div class="form-row">
      <div class="entry-field"><label>FID<input name="fid" type="number" step="any" value="${field('fid')}"${description('fid')}></label>
        ${help('fid', 'Коэффициент из публикации. Его определение можно указать в комментарии.')}</div>
      <div class="entry-field"><label>LD₅₀, мг/кг<input name="ld50_mgkg" type="number" step="any" value="${field('ld50_mgkg')}"${description('ld50')}></label>
        ${help('ld50', 'Доза из источника в мг/кг. Уточните модель и путь введения, если они описаны.')}</div>
      <div class="entry-field"><label>Период полувыведения, ч<input name="half_life_hours" type="number" step="any" value="${field('half_life_hours')}"${description('half-life')}></label>
        ${help('half-life', 'Период в часах. Условия измерения можно указать в комментарии.')}</div>
    </div>
    <div class="form-row form-row-two">
      <label>Доза вещества<input name="protector_dose" maxlength="250" value="${field('protector_dose')}"></label>
      <div class="entry-field"><label>Категория клиренса<input name="clearance" maxlength="250" value="${field('clearance')}"${description('clearance')}></label>
        ${help('clearance', 'Текстовая категория по источнику. Оставьте поле пустым, если её нет.')}</div>
    </div>
    <label>Комментарий<textarea name="notes" rows="4" maxlength="4000">${field('notes')}</textarea></label>
    </fieldset>
  `;
}

export function submitPage({ errors = [], values = {}, aiAvailable = false } = {}) {
  return layout('Подать заявку', `
    <header class="page-heading">
      <h1>Подать заявку</h1>
      <p class="page-note">Опишите эксперимент и укажите источник. Запись появится после проверки модератором.</p>
      ${aiAvailable ? '<a class="form-jump" href="#submit-from-url">Заполнить по публикации</a>' : ''}
    </header>
    ${errors.length ? `<div class="notice notice-error" role="alert"><ul>${errors.map(error => `<li>${escapeHtml(error)}</li>`).join('')}</ul></div>` : ''}
    <div class="submission-grid">
      <section class="form-section" aria-labelledby="manual-heading">
        <h2 id="manual-heading">Ручной ввод</h2>
        <form class="entry-form manual-form" method="post" action="/submit">
          ${entryFields(values, true)}
          <button type="submit">Отправить на модерацию</button>
        </form>
      </section>
      ${aiAvailable ? `<section class="url-section" aria-labelledby="url-heading" id="submit-from-url" tabindex="-1">
        <h2 id="url-heading">Заполнить по публикации</h2>
        <p>Ollama попытается извлечь значения из доступного текста публикации. Черновик проверит модератор.</p>
        <form class="entry-form" method="post" action="/submit/from-url">
          <label>Ссылка на публикацию<input required name="reference" type="url" maxlength="2048" value="${escapeHtml(values.reference)}" placeholder="https://…" aria-describedby="url-source-help"></label>
          <p class="field-help" id="url-source-help">Поддерживаются HTTPS-ссылки PubMed, PMC и www.ncbi.nlm.nih.gov. Для других источников доступен ручной ввод.</p>
          <button type="submit" class="button-secondary">Заполнить по ссылке</button>
        </form>
      </section>` : ''}
    </div>
  `, 'submit', 'submission-page');
}

export function submissionThanksPage() {
  return layout('Заявка принята', `
    <section class="success-panel">
      <h1>Заявка принята</h1>
      <p class="page-note">Запись сохранена и ожидает решения модератора.</p>
      <a class="button button-secondary" href="/">Вернуться в каталог</a>
    </section>
  `, 'submit');
}

export function loginPage({ configured = true, invalid = false } = {}) {
  return layout('Вход модератора', `
    <section class="login-section">
      <header><h1>Вход модератора</h1><p class="page-note">Войдите, чтобы открыть очередь заявок.</p></header>
      ${invalid ? '<p class="notice notice-error" role="alert">Неверное имя пользователя или пароль.</p>' : ''}
      ${configured ? `<form class="entry-form" method="post" action="/admin/login">
        <label>Имя пользователя<input name="username" required autocomplete="username"></label>
        <label>Пароль<input name="password" type="password" required autocomplete="current-password"></label>
        <button type="submit">Войти</button>
      </form>` : '<p class="notice">Учётная запись модератора пока не настроена.</p>'}
    </section>
  `, 'moderation');
}

const statusLabels = { PENDING: 'На проверке', APPROVED: 'Опубликовано', REJECTED: 'Отклонено' };
const decisions = {
  approve: 'Рекомендует опубликовать',
  reject: 'Рекомендует отклонить',
  needs_human_review: 'Требуется ручная проверка',
};

function reviewList(title, items) {
  return Array.isArray(items) && items.length
    ? `<div class="review-note"><h4>${title}</h4><ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul></div>`
    : '';
}

export function adminPage(rows, csrf) {
  const csrfInput = `<input type="hidden" name="csrf" value="${escapeHtml(csrf)}">`;
  const reviewItems = rows.map(row => {
    const pending = row.status === 'PENDING';
    const publishable = pending && readSubmission(row).errors.length === 0;
    const revision = `${csrfInput}<input type="hidden" name="revision" value="${escapeHtml(row.revision)}">`;
    const action = `/admin/submissions/${escapeHtml(row.id)}`;
    return `<article class="review">
      <details class="review-entry"${pending ? ' open' : ''}>
        <summary>
          <span class="review-title"><strong>${escapeHtml(row.substance_name)}</strong>
          <span class="review-context">${showValue(row.organism_name)} · ${showValue(row.radiation_type)}</span></span>
          <span class="review-status status-${escapeHtml(row.status.toLowerCase())}">${escapeHtml(statusLabels[row.status] || row.status)}</span>
        </summary>
        <div class="review-content">
          <div>
            ${pending ? `<form class="entry-form" method="post" action="${action}/update">
              ${revision}${entryFields(row)}
              <button type="submit" class="button-secondary">Сохранить и перепроверить</button>
            </form>` : `<dl class="facts">
              ${fact('FID', showValue(row.fid), 'measure')}
              ${fact('LD₅₀', showValue(row.ld50_mgkg, 'мг/кг'), 'measure')}
              ${fact('Период полувыведения', showValue(row.half_life_hours, 'ч'), 'measure')}
              ${fact('Доза вещества', showValue(row.protector_dose))}
              ${fact('Источник', fullSource(row.reference))}
            </dl>`}
          </div>
          <section class="review-side">
            <h3>Проверка</h3>
            <p><strong>${escapeHtml(decisions[row.ai_decision] || 'Нет заключения Ollama')}</strong></p>
            ${hasValue(row.ai_confidence) ? `<p class="page-note">Уверенность модели: ${showValue(row.ai_confidence)}</p>` : ''}
            ${row.ai_summary ? `<p>${escapeHtml(row.ai_summary)}</p>` : ''}
            ${reviewList('Замечания', row.ai_issues)}
            ${reviewList('Фрагменты источника', row.ai_evidence)}
            ${row.rejection_reason ? `<div class="review-note"><h4>Причина отклонения</h4><p>${escapeHtml(row.rejection_reason)}</p></div>` : ''}
            ${pending ? `
              ${publishable ? '' : '<p class="notice notice-error">Проверьте поля заявки перед публикацией.</p>'}
              <form method="post" action="${action}/approve">
                ${revision}<button type="submit"${publishable ? '' : ' disabled'}>Опубликовать</button>
              </form>
              <form class="entry-form rejection-form" method="post" action="${action}/reject">
                ${revision}<label>Причина отклонения<input name="reason" maxlength="2000"></label>
                <button type="submit" class="button-danger">Отклонить</button>
              </form>` : ''}
          </section>
        </div>
      </details>
    </article>`;
  }).join('');
  return layout('Модерация', `
    <header class="page-heading moderation-heading">
      <div><h1>Модерация</h1><p class="page-note">${rows.filter(row => row.status === 'PENDING').length} на проверке · ${rows.length} в списке</p></div>
      <form method="post" action="/admin/logout">${csrfInput}<button type="submit" class="button-secondary">Выйти</button></form>
    </header>
    <div class="review-list">${reviewItems || '<div class="empty-state">Заявок пока нет.</div>'}</div>
  `, 'moderation');
}
