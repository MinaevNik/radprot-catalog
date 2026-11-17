import { readSubmission, webUrl } from './submissions.js';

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

function citationParts(value) {
  return hasValue(value) ? String(value).trim().split(/\s+\+\s+/) : [];
}

function sourceName(url) {
  const names = {
    'pubmed.ncbi.nlm.nih.gov': 'PubMed',
    'pmc.ncbi.nlm.nih.gov': 'PMC',
    'doi.org': 'DOI',
    'sciencedirect.com': 'ScienceDirect',
    'link.springer.com': 'Springer',
    'researchgate.net': 'ResearchGate',
  };
  const domain = url.hostname.replace(/^www\./, '');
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
    const pmid = domain === 'PubMed' ? url.pathname.match(/^\/(\d+)\/?$/)?.[1] : null;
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

export function layout(title, body, current) {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · RadProt Catalog</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <a href="#main-content" class="skip-link">Перейти к содержанию</a>
  <header class="topbar">
    <div class="site-width topbar-inner">
      <a class="brand" href="/"><span>Rad<span class="brand-accent">Prot</span></span> <span class="brand-caption">Catalog</span></a>
      <nav class="global-nav" aria-label="Разделы">
        ${navItems.map(([section, url, label]) => `<a href="${url}"${section === current ? ' aria-current="location"' : ''}>${label}</a>`).join('')}
      </nav>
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

export function catalogPage({ rows, filters, stats, facets, page, pageSize, total, hasNext }) {
  const { q, substance, model, radiation, metric } = filters;
  const activeFacets = [substance, model, radiation, metric].filter(Boolean).length;
  const urlForPage = number => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    if (number > 1) query.set('page', String(number));
    return query.size ? '/?' + query.toString() : '/';
  };
  const first = (page - 1) * pageSize + 1;
  const resultCount = rows.length ? `${first}–${first + rows.length - 1} из ${total}` : `Найдено: ${total}`;
  const experiments = rows.map(row => `
    <tr class="experiment-row" role="row">
      <th class="compound-cell" scope="row" role="rowheader"><a href="/radioprotectors/${escapeHtml(row.id)}">${escapeHtml(row.substance_name || 'Вещество не указано')}</a></th>
      ${tableCell('Модель', showValue(row.organism_name), 'model-cell')}
      ${tableCell('Излучение', showValue(row.radiation_name), 'radiation-cell')}
      ${tableCell('Доза вещества', showValue(row.protector_dose), 'dose-cell')}
      ${tableCell('FID', showValue(row.fid), 'number-cell')}
      ${tableCell('LD₅₀, мг/кг', showValue(row.ld50_mgkg), 'number-cell')}
      ${tableCell('T½, ч', showValue(row.half_life_hours), 'number-cell')}
      ${tableCell('Источник', catalogSource(row), 'source-cell')}
    </tr>`).join('');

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
    <form class="catalog-search" method="get" action="/" role="search" aria-label="Поиск в каталоге">
      <div class="search-primary">
        <label for="catalog-query" class="visually-hidden">Поиск по каталогу</label>
        <input id="catalog-query" name="q" type="search" maxlength="250" value="${escapeHtml(q)}" placeholder="Вещество, модель, DOI">
        <button type="submit">Найти</button>
      </div>
      <details class="filter-panel"${activeFacets ? ' open' : ''}>
        <summary>Фильтры${activeFacets ? ` <span class="filter-count">· ${activeFacets} активных</span>` : ''}</summary>
        <div class="filter-fields">
          <div class="filter-field"><label for="filter-substance">Вещество</label><input id="filter-substance" name="substance" maxlength="250" value="${escapeHtml(substance)}" placeholder="Часть названия"></div>
          <div class="filter-field"><label for="filter-model">Модель</label><select id="filter-model" name="model">${dropdown(facets.models.map(value => [value, value]), model, 'Все модели')}</select></div>
          <div class="filter-field"><label for="filter-radiation">Излучение</label><select id="filter-radiation" name="radiation">${dropdown(facets.radiation.map(value => [value, value]), radiation, 'Все типы')}</select></div>
          <div class="filter-field"><label for="filter-metric">Есть измерение</label><select id="filter-metric" name="metric">${dropdown(metricOptions, metric, 'Любое')}</select></div>
          <button type="submit" class="button-secondary">Применить</button>
        </div>
      </details>
      ${q || activeFacets ? '<a class="reset-link" href="/">Сбросить поиск и фильтры</a>' : ''}
    </form>
    <section aria-labelledby="results-title">
      <div class="results-heading">
        <h2 id="results-title">Эксперименты</h2>
        <p class="result-count">${resultCount}</p>
      </div>
      ${rows.length ? `
        <table class="experiments-table" role="table" aria-labelledby="results-title" aria-describedby="table-note">
          <thead role="rowgroup"><tr role="row">
            <th scope="col" role="columnheader">Вещество</th>
            <th scope="col" role="columnheader">Модель</th>
            <th scope="col" role="columnheader">Излучение</th>
            <th scope="col" role="columnheader">Доза вещества</th>
            <th scope="col" role="columnheader" class="number-heading">FID</th>
            <th scope="col" role="columnheader" class="number-heading">LD₅₀ <span class="column-unit">мг/кг</span></th>
            <th scope="col" role="columnheader" class="number-heading">T½ <span class="column-unit">ч</span></th>
            <th scope="col" role="columnheader">Источник</th>
          </tr></thead>
          <tbody role="rowgroup">${experiments}</tbody>
        </table>
        <p class="table-note" id="table-note">«—» означает отсутствие данных. Сравнивайте показатели в сопоставимых условиях.</p>
      ` : `<div class="empty-state"><p>${total ? 'На этой странице нет записей.' : 'Ничего не найдено.'}</p>
        <a href="${escapeHtml(total ? urlForPage(1) : '/')}">${total ? 'Перейти на первую страницу' : 'Показать весь каталог'}</a>
      </div>`}
      ${rows.length && (page > 1 || hasNext) ? `<nav class="pagination" aria-label="Страницы результатов">
        ${page > 1 ? `<a class="button button-secondary" rel="prev" href="${escapeHtml(urlForPage(page - 1))}">← Предыдущая</a>` : ''}
        <span>Страница ${page}</span>
        ${hasNext ? `<a class="button button-secondary" rel="next" href="${escapeHtml(urlForPage(page + 1))}">Следующая →</a>` : ''}
      </nav>` : ''}
    </section>
  `, 'catalog');
}

function fact(label, html, className = '') {
  return `<div><dt>${label}</dt><dd${className ? ' class="' + className + '"' : ''}>${html}</dd></div>`;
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
    <div class="detail-grid">
      <section class="fact-section">
        <h2>Условия эксперимента</h2>
        <dl class="facts">
          ${fact('Модель', showValue(row.organism_name))}
          ${fact('Излучение', showValue(row.radiation_name))}
          ${fact('Доза вещества', showValue(row.protector_dose))}
        </dl>
      </section>
      <section class="fact-section">
        <h2>Измерения</h2>
        <dl class="facts">
          ${fact('FID', showValue(row.fid), 'measure')}
          ${fact('LD₅₀', showValue(row.ld50_mgkg, 'мг/кг'), 'measure')}
          ${fact('Период полувыведения, T½', showValue(row.half_life_hours, 'ч'), 'measure')}
          ${fact('Категория клиренса', showValue(row.clearance))}
        </dl>
      </section>
    </div>
    <section class="source-section" id="source">
      <h2>Источник</h2>
      ${fullSource(row.citation)}
    </section>
    ${hasValue(row.notes) ? `<section class="source-section"><h2>Заметки</h2><p class="notes">${escapeHtml(row.notes)}</p></section>` : ''}
    ${hasValue(row.composite_score) ? `<details class="legacy-details"><summary>Поля импорта</summary>
      <dl class="facts">${fact('Импортированный индекс', showValue(row.composite_score), 'measure')}</dl>
      <p class="page-note">Формула индекса в каталоге отсутствует.</p>
    </details>` : ''}
  `, 'catalog');
}

function entryFields(values) {
  const field = name => escapeHtml(values[name] ?? '');
  return `
    <div class="form-row form-row-two required-row">
      <label>Вещество<input required name="substance_name" maxlength="250" value="${field('substance_name')}"></label>
      <label>Организм или модель<input required name="organism_name" maxlength="400" value="${field('organism_name')}"></label>
    </div>
    <div class="form-row form-row-two required-row">
      <label>Тип излучения<input required name="radiation_type" maxlength="250" value="${field('radiation_type')}"></label>
      <label>Источник<input required name="reference" type="url" maxlength="2048" value="${field('reference')}"></label>
    </div>
    <div class="form-row">
      <label>FID<input name="fid" type="number" step="any" value="${field('fid')}"></label>
      <label>LD₅₀, мг/кг<input name="ld50_mgkg" type="number" step="any" value="${field('ld50_mgkg')}"></label>
      <label>Период полувыведения, ч<input name="half_life_hours" type="number" step="any" value="${field('half_life_hours')}"></label>
    </div>
    <div class="form-row form-row-two">
      <label>Доза вещества<input name="protector_dose" maxlength="250" value="${field('protector_dose')}"></label>
      <label>Категория клиренса<input name="clearance" maxlength="250" value="${field('clearance')}"></label>
    </div>
    <label>Комментарий<textarea name="notes" rows="4" maxlength="4000">${field('notes')}</textarea></label>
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
        <h2 id="manual-heading">Данные эксперимента</h2>
        <form class="entry-form" method="post" action="/submit">
          ${entryFields(values)}
          <button type="submit">Отправить на модерацию</button>
        </form>
      </section>
      ${aiAvailable ? `<section class="url-section" aria-labelledby="url-heading" id="submit-from-url" tabindex="-1">
        <h2 id="url-heading">Заполнить по публикации</h2>
        <p>Ollama подготовит черновик по публикации в PubMed, PMC или NCBI.</p>
        <form class="entry-form" method="post" action="/submit/from-url">
          <label>Ссылка на публикацию<input required name="reference" type="url" maxlength="2048" value="${escapeHtml(values.reference)}" placeholder="https://…"></label>
          <button type="submit" class="button-secondary">Заполнить по ссылке</button>
        </form>
      </section>` : ''}
    </div>
  `, 'submit');
}

export function submissionThanksPage() {
  return layout('Заявка принята', `
    <header class="page-heading">
      <h1>Заявка принята</h1>
      <p class="page-note">Запись сохранена и ожидает решения модератора.</p>
    </header>
    <a class="button button-secondary" href="/">Вернуться в каталог</a>
  `, 'submit');
}

export function loginPage({ configured = true, invalid = false } = {}) {
  return layout('Вход модератора', `
    <section class="login-section">
      <header class="page-heading"><h1>Вход модератора</h1></header>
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
