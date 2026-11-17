import { readSubmission, webUrl } from './submissions.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function numberCell(value) {
  if (value === null || value === undefined || value === '') return '—';
  return escapeHtml(value);
}

function statusLabel(status) {
  const labels = {
    PENDING: 'Ожидает модерации',
    APPROVED: 'Опубликовано',
    REJECTED: 'Отклонено'
  };
  return labels[status] || status || 'Неизвестно';
}

function aiDecisionLabel(decision) {
  const labels = {
    approve: 'AI: можно публиковать',
    reject: 'AI: отказать',
    needs_human_review: 'AI: нужна ручная проверка'
  };
  return labels[decision] || 'AI еще не запускался';
}

function asArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function listBlock(title, values) {
  const items = asArray(values).filter(Boolean);
  if (!items.length) return '';
  return `
    <div class="review-note">
      <b>${escapeHtml(title)}</b>
      <ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
    </div>
  `;
}

function sourceLink(value, label) {
  const url = webUrl(typeof value === 'string' ? value.trim() : '');
  return url
    ? `<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`
    : escapeHtml(value || '—');
}

export function layout(title, body) {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header class="topbar">
    <a class="brand" href="/">RadProt</a>
    <nav>
      <a href="/">Каталог</a>
      <a href="/submit">Добавить</a>
      <a href="/admin/submissions">Модерация</a>
    </nav>
  </header>
  <main>${body}</main>
</body>
</html>`;
}

export function catalogPage({ rows, q, stats, page, hasNext }) {
  const pageUrl = target => '/?' + new URLSearchParams({ q, page: String(target) });
  const cards = rows.map((row) => `
    <article class="card">
      <div class="card-head">
        <h2><a href="/radioprotectors/${row.id}">${escapeHtml(row.substance_name)}</a></h2>
        <span class="badge">${escapeHtml(row.clearance || 'категория не указана')}</span>
      </div>
      <dl class="metrics">
        <div><dt>FID</dt><dd>${numberCell(row.fid)}</dd></div>
        <div><dt>LD50</dt><dd>${numberCell(row.ld50_mgkg)} мг/кг</dd></div>
        <div><dt>T1/2</dt><dd>${numberCell(row.half_life_hours)} ч</dd></div>
      </dl>
      <p>${escapeHtml(row.organism_name || 'Организм не указан')}</p>
      <p class="muted">${escapeHtml(row.radiation_name || 'Тип излучения не указан')} · ${escapeHtml(row.protector_dose || 'доза не указана')}</p>
    </article>
  `).join('');

  return layout('Каталог радиопротекторов', `
    <section class="hero">
      <div>
        <p class="eyebrow">База экспериментов</p>
        <h1>Каталог радиопротекторов</h1>
      </div>
      <div class="stats">
        <strong>${Number(stats.experiments_count || 0)}</strong>
        <span>экспериментов</span>
        <strong>${Number(stats.substances_count || 0)}</strong>
        <span>веществ</span>
      </div>
    </section>
    <form class="search" method="get" action="/">
      <input name="q" value="${escapeHtml(q)}" placeholder="Поиск по веществу, организму, источнику">
      <button type="submit">Найти</button>
    </form>
    <section class="grid">${cards || '<p class="empty">Ничего не найдено.</p>'}</section>
    ${page > 1 || hasNext ? `<nav class="actions" aria-label="Страницы каталога">
      ${page > 1 ? `<a class="button-link" rel="prev" href="${escapeHtml(pageUrl(page - 1))}">Предыдущая</a>` : ''}
      <span>Страница ${page}</span>
      ${hasNext ? `<a class="button-link" rel="next" href="${escapeHtml(pageUrl(page + 1))}">Следующая</a>` : ''}
    </nav>` : ''}
  `);
}

export function detailPage(row) {
  return layout(row.substance_name, `
    <section class="detail">
      <a class="back" href="/">Назад к каталогу</a>
      <h1>${escapeHtml(row.substance_name)}</h1>
      <div class="detail-grid">
        <div>
          <h2>Параметры</h2>
          <dl class="table">
            <div><dt>FID</dt><dd>${numberCell(row.fid)}</dd></div>
            <div><dt>LD50</dt><dd>${numberCell(row.ld50_mgkg)} мг/кг</dd></div>
            <div><dt>Период полувыведения</dt><dd>${numberCell(row.half_life_hours)} ч</dd></div>
            <div><dt>Клиренс/класс</dt><dd>${escapeHtml(row.clearance || '—')}</dd></div>
            <div><dt>Доза протектора</dt><dd>${escapeHtml(row.protector_dose || '—')}</dd></div>
            <div><dt>Импортированный индекс</dt><dd>${numberCell(row.composite_score)}</dd></div>
          </dl>
        </div>
        <div>
          <h2>Эксперимент</h2>
          <dl class="table">
            <div><dt>Организм/модель</dt><dd>${escapeHtml(row.organism_name || '—')}</dd></div>
            <div><dt>Тип излучения</dt><dd>${escapeHtml(row.radiation_name || '—')}</dd></div>
            <div><dt>Источник</dt><dd>${sourceLink(row.citation, 'Открыть источник')}</dd></div>
            <div><dt>Заметки</dt><dd>${escapeHtml(row.notes || '—')}</dd></div>
          </dl>
        </div>
      </div>
    </section>
  `);
}

export function submitPage({ errors = [], values = {}, aiAvailable = false } = {}) {
  const field = (name) => escapeHtml(values[name] ?? '');
  return layout('Добавить радиопротектор', `
    <section class="form-wrap">
      <h1>Добавить радиопротектор</h1>
      ${errors.length ? `<div class="alert">${errors.map(escapeHtml).join('<br>')}</div>` : ''}
      ${aiAvailable ? `<form class="url-form" method="post" action="/submit/from-url">
        <label>Создать заявку по ссылке
          <span>Вставьте HTTPS-ссылку на PubMed, PMC или NCBI. Ollama заполнит черновик для модератора.</span>
          <div>
            <input required name="reference" type="url" value="${field('reference')}" placeholder="https://...">
            <button type="submit">Заполнить автоматически</button>
          </div>
        </label>
      </form>` : ''}
      <form class="form" method="post" action="/submit">
        <label>Название вещества<input required name="substance_name" value="${field('substance_name')}"></label>
        <label>Организм/модель<input required name="organism_name" value="${field('organism_name')}"></label>
        <label>Тип излучения<input required name="radiation_type" value="${field('radiation_type')}"></label>
        <label>Источник<input required name="reference" type="url" value="${field('reference')}"></label>
        <div class="form-row">
          <label>FID<input name="fid" type="number" step="any" value="${field('fid')}"></label>
          <label>LD50, мг/кг<input name="ld50_mgkg" type="number" step="any" value="${field('ld50_mgkg')}"></label>
          <label>T1/2, часы<input name="half_life_hours" type="number" step="any" value="${field('half_life_hours')}"></label>
        </div>
        <label>Клиренс/класс<input name="clearance" value="${field('clearance')}"></label>
        <label>Доза протектора<input name="protector_dose" value="${field('protector_dose')}"></label>
        <label>Комментарий<textarea name="notes" rows="5">${field('notes')}</textarea></label>
        <button type="submit">Отправить на модерацию</button>
      </form>
    </section>
  `);
}

export function submissionThanksPage() {
  return layout('Заявка принята', `
    <section class="form-wrap">
      <h1>Заявка принята</h1>
      <p>Запись сохранена и ожидает решения модератора.</p>
      <a class="button-link" href="/">Вернуться в каталог</a>
    </section>
  `);
}

export function loginPage({ configured = true, invalid = false } = {}) {
  return layout('Вход модератора', `
    <section class="form-wrap">
      <h1>Вход модератора</h1>
      ${invalid ? '<p class="alert">Неверное имя пользователя или пароль.</p>' : ''}
      ${configured ? `<form class="form" method="post" action="/admin/login">
        <label>Имя пользователя<input name="username" required autocomplete="username"></label>
        <label>Пароль<input name="password" type="password" required autocomplete="current-password"></label>
        <button type="submit">Войти</button>
      </form>` : '<p>Учётная запись модератора пока не настроена.</p>'}
    </section>
  `);
}

export function adminPage(rows, csrf) {
  const csrfInput = `<input type="hidden" name="csrf" value="${escapeHtml(csrf)}">`;
  const items = rows.map((row) => {
    const publishable = readSubmission(row).errors.length === 0;
    const revisionInput = `<input type="hidden" name="revision" value="${escapeHtml(row.revision)}">`;
    return `
    <article class="review">
      <div>
        <h2>${escapeHtml(row.substance_name)}</h2>
        <p>${escapeHtml(row.organism_name)} · ${escapeHtml(row.radiation_type)} · ${escapeHtml(row.protector_dose || 'доза не указана')}</p>
        ${sourceLink(row.reference, row.reference || 'Источник не указан')}
        ${row.status === 'PENDING' ? `
          <form class="edit-request" method="post" action="/admin/submissions/${row.id}/update">
            ${csrfInput}
            ${revisionInput}
            <label>Вещество<input name="substance_name" value="${escapeHtml(row.substance_name)}"></label>
            <label>Организм/модель<input name="organism_name" value="${escapeHtml(row.organism_name)}"></label>
            <label>Тип излучения<input name="radiation_type" value="${escapeHtml(row.radiation_type)}"></label>
            <label>Источник<input name="reference" type="url" value="${escapeHtml(row.reference)}"></label>
            <div class="edit-grid">
              <label>FID<input name="fid" type="number" step="any" value="${escapeHtml(row.fid ?? '')}"></label>
              <label>LD50<input name="ld50_mgkg" type="number" step="any" value="${escapeHtml(row.ld50_mgkg ?? '')}"></label>
              <label>T1/2<input name="half_life_hours" type="number" step="any" value="${escapeHtml(row.half_life_hours ?? '')}"></label>
            </div>
            <label>Клиренс/класс<input name="clearance" value="${escapeHtml(row.clearance || '')}"></label>
            <label>Доза<input name="protector_dose" value="${escapeHtml(row.protector_dose || '')}"></label>
            <label>Заметки<textarea name="notes" rows="3">${escapeHtml(row.notes || '')}</textarea></label>
            <button type="submit">Сохранить и перепроверить AI</button>
          </form>
        ` : ''}
      </div>
      <div class="review-side">
        <span class="status status-${escapeHtml(String(row.status || '').toLowerCase())}">${escapeHtml(statusLabel(row.status))}</span>
        <strong>${escapeHtml(aiDecisionLabel(row.ai_decision))}</strong>
        ${row.ai_confidence !== null && row.ai_confidence !== undefined ? `<p class="muted">Уверенность: ${escapeHtml(row.ai_confidence)}</p>` : ''}
        ${row.status === 'PENDING' && !publishable ? `<div class="review-note danger-note"><b>Требуется исправление заявки</b><p>Проверьте поля перед публикацией.</p></div>` : ''}
        ${row.rejection_reason ? `<div class="review-note danger-note"><b>Причина отказа</b><p>${escapeHtml(row.rejection_reason)}</p></div>` : ''}
        ${row.ai_summary ? `<div class="review-note"><b>Комментарий AI</b><p>${escapeHtml(row.ai_summary)}</p></div>` : ''}
        ${listBlock('Ошибки и замечания AI', row.ai_issues)}
        ${listBlock('Подтверждения из источника', row.ai_evidence)}
        ${row.status === 'PENDING' ? `
          <form class="actions" method="post" action="/admin/submissions/${row.id}/approve">
            ${csrfInput}
            ${revisionInput}
            <button type="submit" ${publishable ? '' : 'disabled'}>Опубликовать</button>
          </form>
          <form class="actions" method="post" action="/admin/submissions/${row.id}/reject">
            ${csrfInput}
            ${revisionInput}
            <input name="reason" placeholder="Причина отказа">
            <button class="danger" type="submit">Отклонить</button>
          </form>
        ` : ''}
      </div>
    </article>
  `;
  }).join('');

  return layout('Модерация', `
    <section class="detail">
      <h1>Очередь модерации</h1>
      <form class="actions" method="post" action="/admin/logout">${csrfInput}<button type="submit">Выйти</button></form>
      <div class="reviews">${items || '<p class="empty">Заявок пока нет.</p>'}</div>
    </section>
  `);
}
