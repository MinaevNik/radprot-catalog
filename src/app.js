import express from 'express';
import { fileURLToPath } from 'node:url';
import { pool, query } from './db.js';
import { createAiReviewForRequest } from './reviews.js';
import { aiEnabled, extractSubmissionFromUrl, isSupportedSource, SourceError } from './ollama.js';
import { readSubmission, submissionFields } from './submissions.js';
import { moderatorAuth, rateLimit, requireSameOrigin } from './security.js';
import { extractedEvidence, readEvidence, retainEvidence, signEvidence } from './field-evidence.js';
import { catalogSort } from './catalog-sort.js';
import { adminPage, catalogPage, catalogRows, detailPage, experimentPreview, loginPage, submissionThanksPage, submitPage } from './views.js';

const dictionaries = {
  substances: ['name', true],
  organisms: ['name', false],
  radiation_types: ['radiation_name', true],
  citations: ['citation', false],
};

async function findOrCreate(client, table, value) {
  const [column, unique] = dictionaries[table];
  if (!unique) {
    // Legacy values can already be duplicated. Serialize new lookups without rewriting them.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [table, value]);
  }
  const existing = await client.query(
    'SELECT id FROM ' + table + ' WHERE ' + column + ' = $1 ORDER BY id LIMIT 1', [value]
  );
  if (existing.rowCount) return existing.rows[0].id;
  const conflict = unique ? ' ON CONFLICT (' + column + ') DO UPDATE SET ' + column + ' = EXCLUDED.' + column : '';
  const result = await client.query(
    'INSERT INTO ' + table + ' (' + column + ') VALUES ($1)' + conflict + ' RETURNING id', [value]
  );
  return result.rows[0].id;
}

function identifier(value) {
  return /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

function requestId(req, res, next) {
  if (!identifier(req.params.id)) return res.status(404).send('Запись не найдена.');
  next();
}

function requireRevision(req, res, next) {
  const value = req.body.revision;
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,9}$/.test(value) || Number(value) > 2147483647) {
    return res.status(400).send('Обновите страницу, чтобы получить текущую версию заявки.');
  }
  next();
}

const publicPath = fileURLToPath(new URL('../public', import.meta.url));
const handle = route => (req, res, next) => Promise.resolve(route(req, res)).catch(next);

// Compare the posted form with the exact saved revision, including PostgreSQL NUMERIC text.
function matchesSavedFields(body, row) {
  return submissionFields.every(name => typeof body[name] === 'string'
    && body[name].replace(/\r\n/g, '\n') === String(row[name] ?? '').replace(/\r\n/g, '\n'));
}

export function createApp({
  database = { query, connect: () => pool.connect() },
  review = createAiReviewForRequest,
  extract = reference => extractSubmissionFromUrl(reference, {multiple:true}),
  enabled = aiEnabled,
  moderator = { username: process.env.MODERATOR_USERNAME, passwordHash: process.env.MODERATOR_PASSWORD_HASH },
} = {}) {
  const app = express();
  const auth = moderatorAuth(moderator);
  const limitedLogin = rateLimit({ limit: 8, windowMs: 10 * 60 * 1000 });
  function renderSubmission(options) {
    const values = options.values || {};
    const original = readEvidence(values.evidence_token);
    const evidence = retainEvidence(original, values);
    const lost = values.evidence_token && (!original || Object.keys(original.fields).length !== Object.keys(evidence?.fields || {}).length);
    const evidenceWarning = lost ? 'После изменения полей или истечения подписи часть цитат больше не привязана к черновику. Проверьте оставшиеся значения перед отправкой.' : '';
    return submitPage({ ...options, evidence, evidenceToken: signEvidence(evidence), evidenceWarning });
  }
  function limitedForm(req, res) {
    return res.status(429).send(renderSubmission({ values: req.body, publicationUrl: req.body.publication_url,
      message: 'Слишком много запросов. Подождите немного и повторите с этой формы.', aiAvailable: enabled() }));
  }
  const limitedSubmission = rateLimit({ limit: 10, windowMs: 60 * 1000, onLimit: limitedForm });
  const limitedExtraction = rateLimit({ limit: 3, windowMs: 60 * 1000, onLimit: limitedForm });
  const protectedPost = [auth.requireModerator, requireSameOrigin, auth.requireCsrf];
  const requestPost = [...protectedPost, requestId, requireRevision];
  const run = (sql, values) => database.query(sql, values);

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: '160kb', parameterLimit: 30 }));
  app.use(express.static(publicPath));

  async function recordReview(request) {
    try {
      await review(request);
    } catch (error) {
      console.error('Не удалось сохранить AI-проверку', error.code || error.name);
    }
  }

  async function submit(values, evidence) {
    const result = await run(`
      INSERT INTO experiment_requests
        (substance_name, organism_name, radiation_type, reference, fid, ld50_mgkg,
         half_life_hours, clearance, protector_dose, notes, extraction_evidence)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
      RETURNING *
    `, [...submissionFields.map(field => values[field]), evidence]);
    await recordReview(result.rows[0]);
  }

  app.get(['/', '/catalog/rows'], handle(async (req, res) => {
    const fragment = req.path !== '/';
    const value = (key, limit) => typeof req.query[key] === 'string' ? req.query[key].trim().slice(0, limit) : '';
    const sort = catalogSort(value('sort', 24));
    const secondaryOrder = sort.id === 'name' ? 'e.id ASC' : 's.name ASC NULLS LAST, e.id ASC';
    const metricColumns = { fid: 'e.fid', ld50: 'e.ld50_mgkg', half_life: 'e.half_life_hours' };
    const metric = value('metric', 20);
    const filters = {
      q: value('q', 250),
      substance: value('substance', 250),
      model: value('model', 400),
      radiation: value('radiation', 250),
      metric: Object.hasOwn(metricColumns, metric) ? metric : '',
    };
    const pageSize = 40;
    const requestedView = fragment ? 'feed' : value('view', 8);
    const storedView = (req.headers.cookie || '').match(/(?:^|;\s*)radprot_view=(pages|feed)(?:;|$)/)?.[1];
    const explicitView = requestedView === 'pages' || requestedView === 'feed';
    const feed = explicitView ? requestedView === 'feed' : !Object.hasOwn(req.query, 'page') && storedView === 'feed';
    const requestedPage = Number(value(feed ? 'batch' : 'page', 20));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      && requestedPage <= Number.MAX_SAFE_INTEGER / pageSize ? requestedPage : 1;
    const params = [];
    const conditions = [];
    if (filters.q) {
      const p = '$' + params.push('%' + filters.q + '%');
      conditions.push(`(s.name ILIKE ${p} OR o.name ILIKE ${p} OR c.citation ILIKE ${p} OR rt.radiation_name ILIKE ${p})`);
    }
    if (filters.substance) conditions.push('s.name ILIKE $' + params.push('%' + filters.substance + '%'));
    if (filters.model) conditions.push('btrim(o.name) = $' + params.push(filters.model));
    if (filters.radiation) conditions.push('btrim(rt.radiation_name) = $' + params.push(filters.radiation));
    if (filters.metric) conditions.push(metricColumns[filters.metric] + ' IS NOT NULL');
    const from = `
      FROM experiments e
      LEFT JOIN substances s ON s.id = e.substance_id
      LEFT JOIN organisms o ON o.id = e.organism_id
      LEFT JOIN radiation_types rt ON rt.id = e.radiation_type_id
      LEFT JOIN citations c ON c.id = e.reference_id
    `;
    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const rowsQuery = run(`
        SELECT e.id, s.name AS substance_name, o.name AS organism_name,
               rt.radiation_name, c.citation, e.fid, e.ld50_mgkg, e.half_life_hours, e.protector_dose
        ${from} ${where}
        ORDER BY ${sort.column} ${sort.direction} NULLS LAST, ${secondaryOrder}
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `, [...params, pageSize + 1, (page - 1) * pageSize]);
    if (fragment) {
      const { rows } = await rowsQuery;
      return res.json({ html: catalogRows(rows.slice(0, pageSize)), hasNext: rows.length > pageSize });
    }
    const [rows, summary, facets, matched] = await Promise.all([
      rowsQuery,
      run(`
        SELECT
          (SELECT count(*) FROM experiments) AS experiments_count,
          (SELECT count(*) FROM substances) AS substances_count
      `),
      run(`
        SELECT
          ARRAY(SELECT DISTINCT btrim(o.name) FROM experiments e JOIN organisms o ON o.id = e.organism_id
            WHERE btrim(o.name) NOT IN ('', '-', '—') ORDER BY 1) AS models,
          ARRAY(SELECT DISTINCT btrim(r.radiation_name) FROM experiments e
            JOIN radiation_types r ON r.id = e.radiation_type_id
            WHERE btrim(r.radiation_name) NOT IN ('', '-', '—') ORDER BY 1) AS radiation
      `),
      conditions.length ? run('SELECT count(*) AS total ' + from + where, params) : null,
    ]);
    const stats = summary.rows[0];
    res.vary('Cookie');
    if (explicitView && requestedView !== storedView) {
      res.cookie('radprot_view', requestedView, {
        httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 365 * 24 * 60 * 60 * 1000,
      });
    }
    res.send(catalogPage({
      rows: rows.rows.slice(0, pageSize), filters, sort, stats, facets: facets.rows[0], page, pageSize, feed,
      total: Number(matched?.rows[0].total ?? stats.experiments_count),
      hasNext: rows.rows.length > pageSize,
    }));
  }));

  app.get('/radioprotectors/:id', requestId, handle(async (req, res) => {
    const result = await run(`
      SELECT e.*, s.name AS substance_name, s.description AS substance_description,
             o.name AS organism_name, rt.radiation_name, c.citation, er.extraction_evidence
      FROM experiments e
      LEFT JOIN experiment_requests er ON er.id = e.request_id
      LEFT JOIN substances s ON s.id = e.substance_id
      LEFT JOIN organisms o ON o.id = e.organism_id
      LEFT JOIN radiation_types rt ON rt.id = e.radiation_type_id
      LEFT JOIN citations c ON c.id = e.reference_id
      WHERE e.id = $1
    `, [req.params.id]);
    if (!result.rowCount) return res.status(404).send('Запись не найдена.');
    const row = result.rows[0];
    if (req.query.preview === '1') {
      const related = row.substance_id === null ? [] : (await run(`
        SELECT e.id, o.name AS organism_name, e.protector_dose
        FROM experiments e LEFT JOIN organisms o ON o.id = e.organism_id
        WHERE e.substance_id = $1 ORDER BY e.id
      `, [row.substance_id])).rows;
      return res.json(experimentPreview(row, related));
    }
    res.send(detailPage(row));
  }));

  app.get('/submit', (req, res) => res.send(submitPage({ aiAvailable: enabled() })));
  app.get('/submit/thanks', (req, res) => res.send(submissionThanksPage()));

  app.post('/submit', requireSameOrigin, limitedSubmission, handle(async (req, res) => {
    const { values, errors, fieldErrors } = readSubmission(req.body);
    if (errors.length) return res.status(400).send(renderSubmission({ fieldErrors, values: req.body,
      publicationUrl: req.body.publication_url, message: 'Исправьте отмеченные поля.', aiAvailable: enabled() }));
    const original = readEvidence(req.body.evidence_token);
    const evidence = retainEvidence(original, values);
    if (req.body.evidence_token && (!original || Object.keys(original.fields).length !== Object.keys(evidence?.fields || {}).length)) {
      return res.status(409).send(submitPage({ values: req.body, publicationUrl: req.body.publication_url,
        draft: true, aiAvailable: enabled(), evidence, evidenceToken: signEvidence(evidence),
        evidenceWarning: 'Привязка части цитат изменилась. Проверьте поля и оставшиеся цитаты, затем подтвердите отправку.' }));
    }
    await submit(values, evidence);
    res.redirect(303, '/submit/thanks');
  }));

  app.post('/submit/draft', requireSameOrigin, (req,res) => {
    const evidence = readEvidence(req.body.evidence_token);
    if (!evidence?.fields || !evidence.condition) return res.status(400).send('Срок действия черновика истёк. Повторите извлечение на исходной вкладке.');
    const values = {reference:evidence.reference,...evidence.condition};
    for (const [key,item] of Object.entries(evidence.fields)) {
      if (submissionFields.includes(key)) values[key]=item.value;
    }
    const {fieldErrors} = readSubmission(values);
    res.set('Cache-Control','no-store');
    res.send(submitPage({values,draft:true,fieldErrors,publicationUrl:values.reference,aiAvailable:enabled(),
      evidence,evidenceToken:req.body.evidence_token}));
  });

  app.post('/submit/from-url', requireSameOrigin, limitedExtraction, handle(async (req, res) => {
    const draft = req.body;
    // Older clients submitted a standalone URL field called reference.
    const publicationUrl = draft.publication_url ?? draft.reference ?? '';
    const reference = typeof publicationUrl === 'string' ? publicationUrl.trim() : '';
    const render = (status, extractionError) => res.status(status).send(renderSubmission({
      values: draft, publicationUrl, extractionError, aiAvailable: true,
    }));
    if (!enabled()) return render(503, 'Автозаполнение отключено. Можно продолжить ручной ввод.');
    if (!isSupportedSource(reference)) return render(400, 'Укажите HTTPS-ссылку на статью в PubMed, PMC или Europe PMC.');
    if (typeof draft.reference === 'string' && draft.reference.trim() && draft.reference.trim() !== reference) {
      return render(409, 'В черновике указан другой источник. Сверьте обе ссылки перед заполнением.');
    }
    let result;
    try {
      result = await extract(reference);
    } catch (error) {
      if (error instanceof SourceError) return render(422, error.message);
      console.error('Ошибка извлечения', error.code || error.name);
      return render(502, 'Не удалось обработать источник. Попробуйте ещё раз или продолжите ручной ввод.');
    }
    if (Array.isArray(result)) {
      const scopeKeys=['substance_name','organism_name','radiation_type','protector_dose','notes'];
      const separate = result.length===1 && scopeKeys.some(k=>typeof draft[k]==='string' && draft[k].trim() &&
        draft[k].trim()!==String(result[0][k]??'').trim());
      if (result.length > 1 || separate) {
        const choices = result.map(row => ({row,token:signEvidence(extractedEvidence(row))}));
        res.set('Cache-Control','no-store');
        return res.send(renderSubmission({values:draft,publicationUrl,aiAvailable:true,choices}));
      }
      result=result[0];
    }
    if (!result) return render(422,'Не удалось выделить подтверждённые условия опыта.');
    const merged = { ...draft };
    const previouslyFilled = new Set(String(draft.draft_fields ?? '').split(','));
    for (const name of submissionFields) {
      if (!previouslyFilled.has(name) && (merged[name] == null || merged[name] === '')) {
        merged[name] = name === 'reference' ? reference : result[name];
      }
    }
    const { errors, fieldErrors } = readSubmission(merged);
    const fresh = retainEvidence(extractedEvidence(result), merged);
    const previous = retainEvidence(readEvidence(draft.evidence_token), merged);
    const evidence = fresh && previous && JSON.stringify(fresh.condition) === JSON.stringify(previous.condition)
      ? { ...fresh, fields: { ...previous.fields, ...fresh.fields } } : previous || fresh;
    let evidenceWarning = '';
    if (result.evidence && !evidence) {
      evidenceWarning = 'Для введённых условий подтверждающие фрагменты не привязаны. Сверьте черновик с публикацией.';
    } else if (evidence && !evidence.fields.notes) {
      evidenceWarning = 'Условия одной опытной группы не удалось подтвердить. Проверьте модель, излучение и показатели по публикации.';
    }
    res.send(submitPage({ evidence, evidenceToken: signEvidence(evidence), evidenceWarning, values: merged, publicationUrl, draft: true, aiAvailable: true, fieldErrors,
      message: errors.length ? 'Дополните или исправьте отмеченные поля черновика.' : '' }));
  }));

  app.get('/admin/login', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.status(auth.configured ? 200 : 503).send(loginPage({ configured: auth.configured }));
  });
  app.post('/admin/login', requireSameOrigin, limitedLogin, handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!auth.configured) return res.status(503).send(loginPage({ configured: false }));
    if (!await auth.login(req, res)) return res.status(401).send(loginPage({ invalid: true }));
    res.redirect(303, '/admin/submissions');
  }));
  app.post('/admin/logout', ...protectedPost, (req, res) => {
    auth.logout(req, res);
    res.redirect(303, '/admin/login');
  });

  async function reviewRows(id) {
    const result = await run(`
      SELECT er.*, ar.id AS review_id, ar.decision AS ai_decision, ar.summary AS ai_summary,
             ar.confidence AS ai_confidence, ar.issues AS ai_issues, ar.evidence AS ai_evidence
      FROM experiment_requests er
      LEFT JOIN LATERAL (
        SELECT * FROM ai_reviews WHERE experiment_request_id = er.id
          AND submission_revision = er.revision
        ORDER BY created_at DESC, id DESC LIMIT 1
      ) ar ON true
      ${id ? 'WHERE er.id = $1' : ''}
      ORDER BY (er.status = 'PENDING') DESC, er.created_at DESC, er.id DESC
      LIMIT 100
    `, id ? [id] : []);
    return result.rows;
  }

  async function reviewProblem(req, res, status, message, fieldErrors = {}) {
    const rows = await reviewRows(req.params.id);
    if (!rows.length) return res.status(404).send('Заявка не найдена.');
    const stale = rows[0].status !== 'PENDING' || String(rows[0].revision) !== req.body.revision;
    return res.status(stale ? 409 : status).send(adminPage(rows, req.moderator.csrf, {
      values: req.body, fieldErrors, stale, dirty: !matchesSavedFields(req.body, rows[0]),
      message: stale ? 'Эта редакция уже изменена или обработана. Ваш ввод приведён ниже. Откройте сохранённую заявку для сверки.' : message,
    }));
  }

  app.get('/admin/submissions', auth.requireModerator, handle(async (req, res) => {
    res.send(adminPage(await reviewRows(), req.moderator.csrf));
  }));

  app.post('/admin/submissions/:id/approve', ...requestPost, handle(async (req, res) => {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query('SELECT * FROM experiment_requests WHERE id = $1 FOR UPDATE', [req.params.id]);
      const request = found.rows[0];
      if (!request || request.status !== 'PENDING' || String(request.revision) !== req.body.revision) {
        await client.query('ROLLBACK');
        return reviewProblem(req, res, 409, 'Откройте актуальную редакцию.');
      }
      const { errors, fieldErrors } = readSubmission(req.body);
      if (errors.length) {
        await client.query('ROLLBACK');
        return reviewProblem(req, res, 400, 'Исправьте отмеченные поля и сохраните редакцию.', fieldErrors);
      }
      if (!matchesSavedFields(req.body, request)) {
        await client.query('ROLLBACK');
        return reviewProblem(req, res, 409, 'Есть несохранённые изменения. Нажмите «Сохранить и перепроверить», затем проверьте новую редакцию.');
      }
      const checked = await client.query(
        'SELECT 1 FROM ai_reviews WHERE experiment_request_id = $1 AND submission_revision = $2 LIMIT 1',
        [request.id, request.revision]
      );
      if (!checked.rowCount) {
        await client.query('ROLLBACK');
        return reviewProblem(req, res, 409, 'Заключение для этой редакции ещё не сохранено. Дождитесь проверки или повторите её.');
      }
      const substance = await findOrCreate(client, 'substances', request.substance_name);
      const organism = await findOrCreate(client, 'organisms', request.organism_name);
      const radiation = await findOrCreate(client, 'radiation_types', request.radiation_type);
      const reference = await findOrCreate(client, 'citations', request.reference);
      await client.query(`
        INSERT INTO experiments
          (substance_id, organism_id, radiation_type_id, reference_id, fid,
           ld50_mgkg, half_life_hours, clearance, protector_dose, notes, request_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      `, [substance, organism, radiation, reference, ...submissionFields.slice(4).map(field => request[field]), request.id]);
      await client.query(`
        UPDATE experiment_requests SET status = 'APPROVED', rejection_reason = NULL,
          moderated_by = $2, moderated_at = now() WHERE id = $1
      `, [req.params.id, req.moderator.username]);
      await client.query('COMMIT');
      res.redirect(303, '/admin/submissions');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post('/admin/submissions/:id/update', ...requestPost, handle(async (req, res) => {
    const { values, errors, fieldErrors } = readSubmission(req.body);
    if (errors.length) return reviewProblem(req, res, 400, 'Исправьте отмеченные поля.', fieldErrors);
    const saved = await run("SELECT extraction_evidence FROM experiment_requests WHERE id = $1 AND revision = $2 AND status = 'PENDING'",
      [req.params.id, req.body.revision]);
    const evidence = retainEvidence(saved.rows[0]?.extraction_evidence, values);
    const result = await run(`
      UPDATE experiment_requests SET substance_name = $2, organism_name = $3,
        radiation_type = $4, reference = $5, fid = $6, ld50_mgkg = $7,
        half_life_hours = $8, clearance = $9, protector_dose = $10, notes = $11,
        extraction_evidence = $13::jsonb, revision = revision + 1
      WHERE id = $1 AND status = 'PENDING' AND revision = $12
      RETURNING *
    `, [req.params.id, ...submissionFields.map(field => values[field]), req.body.revision, evidence]);
    if (!result.rowCount) return reviewProblem(req, res, 409, 'Откройте актуальную редакцию.');
    await recordReview(result.rows[0]);
    res.redirect(303, '/admin/submissions#request-' + req.params.id);
  }));

  app.post('/admin/submissions/:id/reject', ...requestPost, handle(async (req, res) => {
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length > 2000 || reason.includes('\0')) {
      return reviewProblem(req, res, 400, 'Исправьте причину отклонения.', { reason: 'Введите причину длиной до 2000 символов.' });
    }
    const [current] = await reviewRows(req.params.id);
    if (!current || current.status !== 'PENDING' || String(current.revision) !== req.body.revision
        || !matchesSavedFields(req.body, current)) {
      return reviewProblem(req, res, 409, 'Перед решением сохраните изменённые поля заявки.');
    }
    const result = await run(`
      UPDATE experiment_requests SET status = 'REJECTED', rejection_reason = $2,
        moderated_by = $3, moderated_at = now()
      WHERE id = $1 AND status = 'PENDING' AND revision = $4
    `, [req.params.id, reason || null, req.moderator.username, req.body.revision]);
    if (!result.rowCount) return reviewProblem(req, res, 409, 'Откройте актуальную редакцию.');
    res.redirect(303, '/admin/submissions');
  }));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if ([400, 413].includes(error.status)) return res.status(error.status).send('Некорректный запрос.');
    console.error('Ошибка RadProt Catalog', error.code || error.name);
    res.status(500).send('Не удалось выполнить запрос. Попробуйте позже.');
  });
  return app;
}
