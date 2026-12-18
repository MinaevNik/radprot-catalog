import { readSubmission, submissionFields, webUrl } from './submissions.js';
import { catalogSortOptions } from './catalog-sort.js';
import { outcomeLabel } from './experiment-groups.js';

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

const evidenceLabels = {
  substance_name: 'Вещество', organism_name: 'Модель', radiation_type: 'Излучение',
  protector_dose: 'Доза вещества', fid: 'FID', ld50_mgkg: 'LD₅₀, мг/кг',
  half_life_hours: 'Период полувыведения, ч', clearance: 'Категория клиренса', notes: 'Условия выбранного опыта',
};

function evidenceDetails(evidence) {
  if (!evidence?.fields) return '';
  const items = Object.entries(evidenceLabels).filter(([key]) => evidence.fields[key]).map(([key,label]) => {
    const item = evidence.fields[key];
    const title = key === 'notes' ? label : label + ' · ' + item.value;
    return '<dt>' + escapeHtml(title) + '</dt><dd><q>' + escapeHtml(item.quote) + '</q></dd>';
  });
  const conditionLabels={schedule:'Режим применения',component_dose:'Доза компонента смеси',radiation_dose:'Доза облучения',exposure:'Условия облучения',finding:'Наблюдение'};
  for (const c of evidence.conditions || []) {
    if (!conditionLabels[c.kind]) continue;
    items.push('<dt>'+escapeHtml(conditionLabels[c.kind]+' · '+(c.value===c.quote?'см. фрагмент':c.value))+'</dt><dd><q>'+escapeHtml(c.quote)+'</q></dd>');
  }
  for (const outcome of evidence.outcomes || []) {
    const label=outcomeLabel(outcome.kind);
    if (!label) continue;
    const unit=outcome.unit === '1' ? '' : ' '+outcome.unit;
    const endpoint=outcome.kind === 'radiation_ld50' ? ' ('+outcome.endpoint+')' : '';
    items.push('<dt>'+escapeHtml(label+endpoint+' · '+outcome.value+unit)+'</dt><dd><q>'+escapeHtml(outcome.quote)+'</q></dd>');
  }
  for (const observation of evidence.tableObservations || []) {
    const { origin, group } = observation;
    const source = webUrl(origin.url);
    if (!source || !origin.raw) continue;
    const address = origin.pmcid + ' · ' + origin.tableId + ' · строка ' + origin.row + ', столбец ' + origin.column;
    const headings = [...group.row.map(item => item.text), ...origin.headings].join(' · ');
    const footnotes = (origin.notes || []).map(note => '<p>' + escapeHtml(note.text) + '</p>').join('');
    items.push('<dt>' + escapeHtml(headings + (observation.unit ? ' · ' + observation.unit : '')) +
      '</dt><dd><q>' + escapeHtml(origin.raw) + '</q> · <a href="' + escapeHtml(source.href) + '">' +
      escapeHtml(address) + '</a>' + footnotes + '</dd>');
  }
  if (evidence.tableCondition?.exposure || evidence.tableCondition?.time) {
    const context = [evidence.tableCondition.exposure, evidence.tableCondition.time].filter(Boolean).join(' · ');
    items.push('<dt>Условия по таблице</dt><dd>' + escapeHtml(context) + '</dd>');
  }
  const warnings=(evidence.review || []).map(r=>'<p role="note">'+escapeHtml(r.message)+' <q>'+escapeHtml(r.quote)+'</q></p>').join('');
  return warnings+(items.length ? '<details class="legacy-details"><summary>Цитаты по полям (' + items.length + ')</summary><dl>' + items.join('') + '</dl></details>' : '');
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
      ${evidenceDetails(row.extraction_evidence)}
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


function fieldMessage(id, message) {
  return message ? `<p class="field-error" id="${id}-error">${escapeHtml(message)}</p>` : '';
}

function entryFields(values, { prefix, fieldErrors = {}, showHelp = false }) {
  function field(name, label, attributes = '', hint = '') {
    const id = prefix + '-' + name;
    const message = fieldErrors[name];
    const help = showHelp && hint;
    const describedBy = [help && id + '-help', message && id + '-error'].filter(Boolean).join(' ');
    const common = `id="${id}" name="${name}"${message ? ' aria-invalid="true"' : ''}${describedBy ? ' aria-describedby="' + describedBy + '"' : ''}`;
    const value = escapeHtml(values[name] ?? '');
    const control = name === 'notes'
      ? `<textarea ${common} ${attributes}>\n${value}</textarea>`
      : `<input ${common} ${attributes} value="${value}">`;
    return `<div class="entry-field"><label for="${id}">${label}</label>${control}
      ${fieldMessage(id, message)}${help ? '<p class="field-help" id="' + id + '-help">' + hint + '</p>' : ''}</div>`;
  }
  const numeric = 'type="text" inputmode="decimal"';
  return `
    <fieldset class="entry-group">
      <legend>Условия и источник</legend><p class="group-caption">Обязательные поля</p>
      <div class="form-row form-row-two required-row">
        ${field('substance_name', 'Вещество', 'required maxlength="250"')}
        ${field('organism_name', 'Организм или модель', 'required maxlength="400"')}
      </div>
      <div class="form-row form-row-two required-row">
        ${field('radiation_type', 'Тип излучения', 'required maxlength="250"')}
        ${field('reference', 'Источник', 'type="text" inputmode="url" required maxlength="2048"')}
      </div>
    </fieldset>
    <fieldset class="entry-group">
      <legend>Измерения</legend><p class="group-caption">Необязательные поля</p>
      <div class="form-row">
        ${field('fid', 'FID', numeric, 'Коэффициент из публикации. Его определение можно указать в комментарии.')}
        ${field('ld50_mgkg', 'LD₅₀, мг/кг', numeric, 'Доза из источника в мг/кг. Уточните модель и путь введения, если они описаны.')}
        ${field('half_life_hours', 'Период полувыведения, ч', numeric, 'Период в часах. Условия измерения можно указать в комментарии.')}
      </div>
      <div class="form-row form-row-two">
        ${field('protector_dose', 'Доза вещества', 'maxlength="250"')}
        ${field('clearance', 'Категория клиренса', 'maxlength="250"', 'Текстовая категория по источнику. Оставьте поле пустым, если её нет.')}
      </div>
      ${field('notes', 'Комментарий', 'rows="4" maxlength="4000"')}
    </fieldset>`;
}

function formNotice(message, fieldErrors, prefix) {
  if (!message) return '';
  const links = Object.entries(fieldErrors).map(([field, error]) =>
    `<li><a href="#${prefix}-${field}">${escapeHtml(error)}</a></li>`);
  return `<div class="notice notice-error" role="alert" tabindex="-1" autofocus>
    ${escapeHtml(message)}${links.length ? '<ul>' + links.join('') + '</ul>' : ''}</div>`;
}

function groupChoices(choices) {
  if (!choices.length) return '';
  const rows=choices.map(({row,token}) => {
    const results=(row.outcomes || []).map(o=>outcomeLabel(o.kind)+' '+o.value+(o.unit==='1' ? '' : ' '+o.unit)).join(' · ');
    const label=row.notes || [row.organism_name,row.radiation_type,'Подтверждены только общие сведения'].filter(Boolean).join(' · ');
    return '<li><strong>'+escapeHtml(row.substance_name)+'</strong><p>'+escapeHtml(label)+'</p>'+
      (results ? '<p>'+escapeHtml(results)+'</p>' : '')+
      '<form method="post" action="/submit/draft" target="_blank" rel="noopener"><input type="hidden" name="evidence_token" value="'+
      escapeHtml(token)+'"><button type="submit" class="button-secondary">Проверить черновик в новой вкладке</button></form></li>';
  });
  return '<section class="form-section" aria-labelledby="group-heading"><h2 id="group-heading">Черновики по экспериментальным группам ('+choices.length+
    ')</h2><p>Каждая группа открывается и отправляется на модерацию отдельно. Ручной ввод сохранён ниже.</p><ol>'+rows.join('')+'</ol></section>';
}

export function submitPage({ values = {}, fieldErrors = {}, message = '', draft = false, choices = [],
  publicationUrl = '', extractionError = '', aiAvailable = false, evidence = null, evidenceToken = '', evidenceWarning = '' } = {}) {
  const showDraft = draft || values.draft_stage === 'extracted';
  const previouslyFilled = new Set(String(values.draft_fields ?? '').split(','));
  const draftFields = submissionFields.filter(name => previouslyFilled.has(name)
    || (values[name] != null && values[name] !== ''));
  return layout('Подать заявку', `
    <header class="page-heading">
      <h1>Подать заявку</h1>
      <p class="page-note">Опишите эксперимент и укажите источник. Запись появится после проверки модератором.</p>
      ${aiAvailable ? '<a class="form-jump" href="#submit-from-url">Заполнить по публикации</a>' : ''}
    </header>
    ${formNotice(message, fieldErrors, 'entry')}
    ${groupChoices(choices)}
    <div class="submission-grid">
      <section class="form-section" aria-labelledby="manual-heading">
        <h2 id="manual-heading">${showDraft ? 'Черновик заявки' : 'Ручной ввод'}</h2>
        ${showDraft ? '<p class="notice" role="status">Проверьте значения и источник. Для передачи модератору нажмите «Отправить на модерацию».</p>' : ''}
        ${evidenceWarning ? '<p class="notice" role="status">' + escapeHtml(evidenceWarning) + '</p>' : ''}
        ${evidenceDetails(evidence)}
        <form id="submission" class="entry-form manual-form" method="post" action="/submit" novalidate>
          <!-- Require an explicit decision between extraction and submission on implicit Enter. -->
          ${aiAvailable ? '<button type="submit" hidden disabled></button>' : ''}
          ${showDraft ? '<input type="hidden" name="draft_stage" value="extracted">' : ''}
          ${evidenceToken ? '<input type="hidden" name="evidence_token" value="' + escapeHtml(evidenceToken) + '">' : ''}
          <input name="draft_fields" type="hidden" value="${draftFields.join(',')}">
          ${entryFields(values, { prefix: 'entry', fieldErrors, showHelp: true })}
          <button type="submit">Отправить на модерацию</button>
        </form>
      </section>
      ${aiAvailable ? `<section class="url-section" aria-labelledby="url-heading" id="submit-from-url" tabindex="-1">
        <h2 id="url-heading">Заполнить по публикации</h2>
        <p>Извлечённые значения будут предложены в черновике. При повторном заполнении ваши правки сохранятся.</p>
        <div class="entry-form">
          <label for="publication-url">Ссылка на публикацию</label>
          <input form="submission" id="publication-url" name="publication_url" inputmode="url" maxlength="2048" value="${escapeHtml(publicationUrl)}" placeholder="https://…" aria-describedby="url-source-help${extractionError ? ' publication-url-error' : ''}"${extractionError ? ' aria-invalid="true" autofocus' : ''}>
          ${fieldMessage('publication-url', extractionError)}
          <p class="field-help" id="url-source-help">Поддерживаются ссылки на статьи в PubMed, PMC и Europe PMC. Для других источников доступен ручной ввод.</p>
          <button form="submission" type="submit" formaction="/submit/from-url" class="button-secondary">Заполнить по ссылке</button>
          <p class="field-help" id="extraction-status" role="status" hidden>Обрабатываем публикацию…</p>
        </div>
      </section>` : ''}
    </div>
    <script src="/forms.js" defer></script>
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

export function adminPage(rows, csrf, feedback = null) {
  const csrfInput = `<input type="hidden" name="csrf" value="${escapeHtml(csrf)}">`;
  const reviewItems = rows.map(row => {
    const pending = row.status === 'PENDING';
    const publishable = pending && !feedback?.dirty && row.review_id && readSubmission(row).errors.length === 0;
    const prefix = 'request-' + row.id;
    const formId = prefix + '-form';
    const stale = feedback?.stale;
    const source = webUrl(row.reference);
    const canEdit = pending && !stale;
    const revision = `${csrfInput}<input type="hidden" name="revision" value="${escapeHtml(row.revision)}">`;
    const action = `/admin/submissions/${escapeHtml(row.id)}`;
    return `<article class="review" id="${prefix}">
      <details class="review-entry"${pending || feedback ? ' open' : ''}>
        <summary>
          <span class="review-title"><strong>${escapeHtml(row.substance_name)}</strong>
          <span class="review-context">${showValue(row.organism_name)} · ${showValue(row.radiation_type)}</span></span>
          <span class="review-status status-${escapeHtml(row.status.toLowerCase())}">${escapeHtml(statusLabels[row.status] || row.status)}</span>
        </summary>
        <div class="review-content">
          <div>
            ${pending || feedback ? `<form id="${formId}" class="entry-form" method="post" action="${action}/update" novalidate>
              ${revision}
              ${stale ? '<p>Ваш ввод из предыдущей редакции</p>' : ''}
              <fieldset class="review-fields"${canEdit ? '' : ' disabled'}>
                ${entryFields(feedback?.values ?? row, { prefix, fieldErrors: feedback?.fieldErrors })}
              </fieldset>
              ${canEdit ? '<button type="submit" class="button-secondary">Сохранить и перепроверить</button>' : ''}
            </form>` : `<dl class="facts">
              ${fact('FID', showValue(row.fid), 'measure')}
              ${fact('LD₅₀', showValue(row.ld50_mgkg, 'мг/кг'), 'measure')}
              ${fact('Период полувыведения', showValue(row.half_life_hours, 'ч'), 'measure')}
              ${fact('Доза вещества', showValue(row.protector_dose))}
              ${fact('Источник', fullSource(row.reference))}
            </dl>`}
          </div>
          <section class="review-side">
            <h3>Проверка редакции ${escapeHtml(row.revision)}</h3>
            ${source && pending ? `<p>${externalLink(source, 'Открыть источник')} <span class="field-help">Сохранённая ссылка редакции ${escapeHtml(row.revision)}</span></p>` : ''}
            <p><strong>${escapeHtml(decisions[row.ai_decision] || 'Нет заключения Ollama')}</strong></p>
            ${hasValue(row.ai_confidence) ? `<p class="page-note">Уверенность модели: ${showValue(row.ai_confidence)}</p>` : ''}
            ${row.ai_summary ? `<p>${escapeHtml(row.ai_summary)}</p>` : ''}
            ${evidenceDetails(row.extraction_evidence)}
            ${reviewList('Замечания', row.ai_issues)}
            ${reviewList('Фрагменты источника', row.ai_evidence)}
            ${row.rejection_reason ? `<div class="review-note"><h4>Причина отклонения</h4><p>${escapeHtml(row.rejection_reason)}</p></div>` : ''}
            ${canEdit ? `
              <p class="page-note" role="status" data-revision-note="${formId}">${feedback ? 'Перед публикацией сохраните и перепроверьте поля.' : publishable
                ? 'К публикации доступна сохранённая редакция ' + escapeHtml(row.revision) + '.'
                : 'Для публикации сохраните поля и дождитесь проверки этой редакции.'}</p>
              <button form="${formId}" type="submit" formaction="${action}/approve"${publishable ? '' : ' disabled'}>Опубликовать редакцию ${escapeHtml(row.revision)}</button>
              <div class="entry-form rejection-form">
                <label for="${prefix}-reason">Причина отклонения</label>
                <input form="${formId}" id="${prefix}-reason" name="reason" maxlength="2000" value="${escapeHtml(feedback?.values?.reason ?? '')}"${feedback?.fieldErrors?.reason ? ` aria-invalid="true" aria-describedby="${prefix}-reason-error"` : ''}>
                ${fieldMessage(prefix + '-reason', feedback?.fieldErrors?.reason)}
                <button form="${formId}" type="submit" formaction="${action}/reject" class="button-danger">Отклонить</button>
              </div>` : ''}
          </section>
        </div>
      </details>
    </article>`;
  }).join('');
  return layout('Модерация', `
    <header class="page-heading moderation-heading">
      <div><h1>Модерация</h1>${feedback ? `<p><a href="/admin/submissions#request-${escapeHtml(rows[0]?.id)}">Открыть сохранённую заявку в очереди</a></p>` : `<p class="page-note">${rows.filter(row => row.status === 'PENDING').length} на проверке · ${rows.length} в списке</p>`}</div>
      <form method="post" action="/admin/logout">${csrfInput}<button type="submit" class="button-secondary">Выйти</button></form>
    </header>
    ${feedback ? formNotice(feedback.message, feedback.fieldErrors, 'request-' + rows[0]?.id) : ''}
    <div class="review-list">${reviewItems || '<div class="empty-state">Заявок пока нет.</div>'}</div>
    <script src="/forms.js" defer></script>
  `, 'moderation');
}
