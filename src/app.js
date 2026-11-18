import express from 'express';
import { fileURLToPath } from 'node:url';
import { pool, query } from './db.js';
import { createAiReviewForRequest } from './reviews.js';
import { aiEnabled, extractSubmissionFromUrl, isSupportedSource, SourceError } from './ollama.js';
import { readSubmission } from './submissions.js';
import { moderatorAuth, rateLimit, requireSameOrigin } from './security.js';
import { catalogSort } from './catalog-sort.js';
import { adminPage, catalogPage, catalogRows, detailPage, experimentPreview, loginPage, submissionThanksPage, submitPage } from './views.js';

const submissionFields = [
  'substance_name', 'organism_name', 'radiation_type', 'reference', 'fid',
  'ld50_mgkg', 'half_life_hours', 'clearance', 'protector_dose', 'notes',
];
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

export function createApp({
  database = { query, connect: () => pool.connect() },
  review = createAiReviewForRequest,
  extract = extractSubmissionFromUrl,
  enabled = aiEnabled,
  moderator = { username: process.env.MODERATOR_USERNAME, passwordHash: process.env.MODERATOR_PASSWORD_HASH },
} = {}) {
  const app = express();
  const auth = moderatorAuth(moderator);
  const limitedLogin = rateLimit({ limit: 8, windowMs: 10 * 60 * 1000 });
  const limitedSubmission = rateLimit({ limit: 10, windowMs: 60 * 1000 });
  const limitedExtraction = rateLimit({ limit: 3, windowMs: 60 * 1000 });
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
  app.use(express.urlencoded({ extended: false, limit: '24kb', parameterLimit: 30 }));
  app.use(express.static(publicPath));

  async function recordReview(request) {
    try {
      await review(request);
    } catch (error) {
      console.error('Не удалось сохранить AI-проверку', error.code || error.name);
    }
  }

  async function submit(values) {
    const result = await run(`
      INSERT INTO experiment_requests
        (substance_name, organism_name, radiation_type, reference, fid, ld50_mgkg,
         half_life_hours, clearance, protector_dose, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *
    `, submissionFields.map(field => values[field]));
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
             o.name AS organism_name, rt.radiation_name, c.citation
      FROM experiments e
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
    const { values, errors } = readSubmission(req.body);
    if (errors.length) return res.status(400).send(submitPage({ errors, values, aiAvailable: enabled() }));
    await submit(values);
    res.redirect(303, '/submit/thanks');
  }));

  app.post('/submit/from-url', requireSameOrigin, limitedExtraction, handle(async (req, res) => {
    const reference = typeof req.body.reference === 'string' ? req.body.reference.trim() : '';
    const render = (status, message, values = { reference }) =>
      res.status(status).send(submitPage({ errors: [message], values, aiAvailable: enabled() }));
    if (!enabled()) return render(503, 'AI-автозаполнение отключено.');
    if (!isSupportedSource(reference)) return render(400, 'Укажите HTTPS-ссылку на PubMed, PMC или NCBI.');
    let result;
    try {
      result = await extract(reference);
    } catch (error) {
      if (error instanceof SourceError) return render(422, error.message);
      console.error('Ошибка извлечения', error.code || error.name);
      return render(502, 'Не удалось обработать источник. Проверьте источник и Ollama или заполните заявку вручную.');
    }
    const { values, errors } = readSubmission({ ...result, reference });
    if (errors.length) {
      return render(422, 'Автозаполнение не нашло все обязательные данные. Проверьте и дополните поля.', values);
    }
    await submit(values);
    res.redirect(303, '/submit/thanks');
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

  app.get('/admin/submissions', auth.requireModerator, handle(async (req, res) => {
    const result = await run(`
      SELECT er.*, ar.decision AS ai_decision, ar.summary AS ai_summary,
             ar.confidence AS ai_confidence, ar.issues AS ai_issues, ar.evidence AS ai_evidence
      FROM experiment_requests er
      LEFT JOIN LATERAL (
        SELECT * FROM ai_reviews WHERE experiment_request_id = er.id
          AND submission_revision = er.revision
        ORDER BY created_at DESC, id DESC LIMIT 1
      ) ar ON true
      ORDER BY (er.status = 'PENDING') DESC, er.created_at DESC, er.id DESC
      LIMIT 100
    `);
    res.send(adminPage(result.rows, req.moderator.csrf));
  }));

  app.post('/admin/submissions/:id/approve', ...requestPost, handle(async (req, res) => {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query('SELECT * FROM experiment_requests WHERE id = $1 FOR UPDATE', [req.params.id]);
      const request = found.rows[0];
      if (!request || request.status !== 'PENDING' || String(request.revision) !== req.body.revision) {
        await client.query('ROLLBACK');
        return res.status(request ? 409 : 404).send(request ? 'Заявка уже изменена или обработана.' : 'Заявка не найдена.');
      }
      const { values, errors } = readSubmission(request);
      if (errors.length) {
        await client.query('ROLLBACK');
        return res.status(400).type('text').send(errors.join(' '));
      }
      const substance = await findOrCreate(client, 'substances', values.substance_name);
      const organism = await findOrCreate(client, 'organisms', values.organism_name);
      const radiation = await findOrCreate(client, 'radiation_types', values.radiation_type);
      const reference = await findOrCreate(client, 'citations', values.reference);
      await client.query(`
        INSERT INTO experiments
          (substance_id, organism_id, radiation_type_id, reference_id, fid,
           ld50_mgkg, half_life_hours, clearance, protector_dose, notes, request_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      `, [substance, organism, radiation, reference, ...submissionFields.slice(4).map(field => values[field]), request.id]);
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
    const { values, errors } = readSubmission(req.body);
    if (errors.length) return res.status(400).type('text').send(errors.join(' '));
    const result = await run(`
      UPDATE experiment_requests SET substance_name = $2, organism_name = $3,
        radiation_type = $4, reference = $5, fid = $6, ld50_mgkg = $7,
        half_life_hours = $8, clearance = $9, protector_dose = $10, notes = $11,
        revision = revision + 1
      WHERE id = $1 AND status = 'PENDING' AND revision = $12
      RETURNING *
    `, [req.params.id, ...submissionFields.map(field => values[field]), req.body.revision]);
    if (!result.rowCount) return res.status(409).send('Заявка отсутствует, уже изменена или обработана.');
    await recordReview(result.rows[0]);
    res.redirect(303, '/admin/submissions');
  }));

  app.post('/admin/submissions/:id/reject', ...requestPost, handle(async (req, res) => {
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length > 2000 || reason.includes('\0')) return res.status(400).send('Неверный формат причины отклонения.');
    const result = await run(`
      UPDATE experiment_requests SET status = 'REJECTED', rejection_reason = $2,
        moderated_by = $3, moderated_at = now()
      WHERE id = $1 AND status = 'PENDING' AND revision = $4
    `, [req.params.id, reason || null, req.moderator.username, req.body.revision]);
    if (!result.rowCount) return res.status(409).send('Заявка отсутствует, уже изменена или обработана.');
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
