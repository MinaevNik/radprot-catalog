import express from 'express';
import dotenv from 'dotenv';
import { pool, query } from './db.js';
import { createAiReviewForRequest } from './reviews.js';
import { extractSubmissionFromUrl } from './ollama.js';
import {
  adminPage,
  catalogPage,
  detailPage,
  submissionThanksPage,
  submitPage
} from './views.js';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(express.urlencoded({ extended: false }));
app.use(express.static('public'));

function toNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function hasMissingRequired(value) {
  const text = String(value || '').trim();
  return !text || text.startsWith('Не удалось определить');
}

function validateRequestFields(values) {
  const errors = [];
  if (hasMissingRequired(values.substance_name)) errors.push('Не указано вещество.');
  if (hasMissingRequired(values.organism_name)) errors.push('Не указан организм/модель.');
  if (hasMissingRequired(values.radiation_type)) errors.push('Не указан тип излучения.');
  if (!String(values.reference || '').trim()) errors.push('Не указан источник.');
  if (values.reference && !/^https?:\/\//i.test(values.reference)) {
    errors.push('Источник должен быть HTTP/HTTPS-ссылкой.');
  }
  return errors;
}

async function findOrCreate(client, table, column, value) {
  const existing = await client.query(`SELECT id FROM ${table} WHERE ${column} = $1 LIMIT 1`, [value]);
  if (existing.rowCount) return existing.rows[0].id;

  const inserted = await client.query(
    `INSERT INTO ${table} (${column}) VALUES ($1) RETURNING id`,
    [value]
  );
  return inserted.rows[0].id;
}

app.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const params = [];
    let where = '';

    if (q) {
      params.push(`%${q}%`);
      where = `WHERE s.name ILIKE $1 OR o.name ILIKE $1 OR c.citation ILIKE $1 OR rt.radiation_name ILIKE $1`;
    }

    const [rowsResult, statsResult] = await Promise.all([
      query(`
        SELECT e.id, s.name AS substance_name, o.name AS organism_name,
               rt.radiation_name, c.citation, e.fid, e.ld50_mgkg,
               e.half_life_hours, e.clearance, e.protector_dose
        FROM experiments e
        LEFT JOIN substances s ON s.id = e.substance_id
        LEFT JOIN organisms o ON o.id = e.organism_id
        LEFT JOIN radiation_types rt ON rt.id = e.radiation_type_id
        LEFT JOIN citations c ON c.id = e.reference_id
        ${where}
        ORDER BY e.composite_score DESC NULLS LAST, s.name ASC
        LIMIT 80
      `, params),
      query(`
        SELECT
          (SELECT count(*) FROM experiments) AS experiments_count,
          (SELECT count(*) FROM substances) AS substances_count
      `)
    ]);

    res.send(catalogPage({ rows: rowsResult.rows, q, stats: statsResult.rows[0] }));
  } catch (error) {
    next(error);
  }
});

app.get('/radioprotectors/:id', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT e.*, s.name AS substance_name, s.description AS substance_description,
             o.name AS organism_name, rt.radiation_name, c.citation
      FROM experiments e
      LEFT JOIN substances s ON s.id = e.substance_id
      LEFT JOIN organisms o ON o.id = e.organism_id
      LEFT JOIN radiation_types rt ON rt.id = e.radiation_type_id
      LEFT JOIN citations c ON c.id = e.reference_id
      WHERE e.id = $1
    `, [req.params.id]);

    if (!result.rowCount) {
      res.status(404).send('Не найдено');
      return;
    }

    res.send(detailPage(result.rows[0]));
  } catch (error) {
    next(error);
  }
});

app.get('/submit', (req, res) => {
  res.send(submitPage());
});

app.post('/submit', async (req, res, next) => {
  try {
    const values = {
      substance_name: String(req.body.substance_name || '').trim(),
      organism_name: String(req.body.organism_name || '').trim(),
      radiation_type: String(req.body.radiation_type || '').trim(),
      reference: String(req.body.reference || '').trim(),
      fid: toNumber(req.body.fid),
      ld50_mgkg: toNumber(req.body.ld50_mgkg),
      half_life_hours: toNumber(req.body.half_life_hours),
      clearance: String(req.body.clearance || '').trim(),
      protector_dose: String(req.body.protector_dose || '').trim(),
      notes: String(req.body.notes || '').trim()
    };

    const errors = [];
    for (const field of ['substance_name', 'organism_name', 'radiation_type', 'reference']) {
      if (!values[field]) errors.push(`Поле "${field}" обязательно.`);
    }

    if (values.reference && !/^https?:\/\//i.test(values.reference)) {
      errors.push('Источник должен быть HTTP/HTTPS-ссылкой.');
    }

    if (errors.length) {
      res.status(400).send(submitPage({ errors, values }));
      return;
    }

    const insert = await query(`
      INSERT INTO experiment_requests
        (substance_name, organism_name, radiation_type, reference, fid, ld50_mgkg,
         half_life_hours, clearance, protector_dose, notes, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'PENDING')
      RETURNING *
    `, [
      values.substance_name,
      values.organism_name,
      values.radiation_type,
      values.reference,
      values.fid,
      values.ld50_mgkg,
      values.half_life_hours,
      values.clearance,
      values.protector_dose,
      values.notes
    ]);

    await createAiReviewForRequest(insert.rows[0]);

    res.redirect('/submit/thanks');
  } catch (error) {
    next(error);
  }
});

app.post('/submit/from-url', async (req, res, next) => {
  try {
    const reference = String(req.body.reference || '').trim();
    if (!/^https?:\/\//i.test(reference)) {
      res.status(400).send(submitPage({
        errors: ['Укажите корректную HTTP/HTTPS-ссылку для автозаполнения.'],
        values: { reference }
      }));
      return;
    }

    const values = await extractSubmissionFromUrl(reference);
    const errors = validateRequestFields(values);
    if (errors.length) {
      res.status(422).send(submitPage({
        errors: [
          'Автозаполнение не нашло все обязательные поля. Проверьте источник или заполните заявку вручную.',
          ...errors
        ],
        values
      }));
      return;
    }
    const insert = await query(`
      INSERT INTO experiment_requests
        (substance_name, organism_name, radiation_type, reference, fid, ld50_mgkg,
         half_life_hours, clearance, protector_dose, notes, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'PENDING')
      RETURNING *
    `, [
      values.substance_name,
      values.organism_name,
      values.radiation_type,
      values.reference,
      Number.isFinite(values.fid) ? values.fid : null,
      Number.isFinite(values.ld50_mgkg) ? values.ld50_mgkg : null,
      Number.isFinite(values.half_life_hours) ? values.half_life_hours : null,
      values.clearance,
      values.protector_dose,
      values.notes
    ]);

    await createAiReviewForRequest(insert.rows[0]);
    res.redirect('/admin/submissions');
  } catch (error) {
    res.status(500).send(submitPage({
      errors: [`Не удалось создать заявку по ссылке: ${error.message}`],
      values: { reference: req.body.reference }
    }));
  }
});

app.get('/submit/thanks', (req, res) => {
  res.send(submissionThanksPage());
});

app.get('/admin/submissions', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT er.*, ar.decision AS ai_decision, ar.summary AS ai_summary,
             ar.confidence AS ai_confidence, ar.issues AS ai_issues,
             ar.evidence AS ai_evidence
      FROM experiment_requests er
      LEFT JOIN LATERAL (
        SELECT *
        FROM ai_reviews
        WHERE experiment_request_id = er.id
        ORDER BY created_at DESC
        LIMIT 1
      ) ar ON true
      ORDER BY er.created_at DESC
      LIMIT 100
    `);

    res.send(adminPage(result.rows));
  } catch (error) {
    next(error);
  }
});

app.post('/admin/submissions/:id/approve', async (req, res, next) => {
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    const requestResult = await connection.query(
      'SELECT * FROM experiment_requests WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );

    if (!requestResult.rowCount) {
      await connection.query('ROLLBACK');
      res.status(404).send('Заявка не найдена');
      return;
    }

    const request = requestResult.rows[0];
    const errors = validateRequestFields(request);
    if (errors.length) {
      await connection.query('ROLLBACK');
      res.status(400).send(`Заявку нельзя опубликовать: ${errors.join(' ')}`);
      return;
    }

    const substanceId = await findOrCreate(connection, 'substances', 'name', request.substance_name);
    const organismId = await findOrCreate(connection, 'organisms', 'name', request.organism_name);
    const radiationTypeId = await findOrCreate(connection, 'radiation_types', 'radiation_name', request.radiation_type);
    const referenceId = await findOrCreate(connection, 'citations', 'citation', request.reference);

    await connection.query(`
      INSERT INTO experiments
        (substance_id, organism_id, radiation_type_id, reference_id, fid, ld50_mgkg,
         half_life_hours, clearance, protector_dose, notes)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    `, [
      substanceId,
      organismId,
      radiationTypeId,
      referenceId,
      request.fid,
      request.ld50_mgkg,
      request.half_life_hours,
      request.clearance,
      request.protector_dose,
      request.notes
    ]);

    await connection.query(
      "UPDATE experiment_requests SET status = 'APPROVED', rejection_reason = NULL WHERE id = $1",
      [req.params.id]
    );

    await connection.query('COMMIT');
    res.redirect('/admin/submissions');
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    connection.release();
  }
});

app.post('/admin/submissions/:id/update', async (req, res, next) => {
  try {
    const values = {
      substance_name: String(req.body.substance_name || '').trim(),
      organism_name: String(req.body.organism_name || '').trim(),
      radiation_type: String(req.body.radiation_type || '').trim(),
      reference: String(req.body.reference || '').trim(),
      fid: toNumber(req.body.fid),
      ld50_mgkg: toNumber(req.body.ld50_mgkg),
      half_life_hours: toNumber(req.body.half_life_hours),
      clearance: String(req.body.clearance || '').trim(),
      protector_dose: String(req.body.protector_dose || '').trim(),
      notes: String(req.body.notes || '').trim()
    };

    await query(`
      UPDATE experiment_requests
      SET substance_name = $2,
          organism_name = $3,
          radiation_type = $4,
          reference = $5,
          fid = $6,
          ld50_mgkg = $7,
          half_life_hours = $8,
          clearance = $9,
          protector_dose = $10,
          notes = $11,
          rejection_reason = NULL
      WHERE id = $1 AND status = 'PENDING'
    `, [
      req.params.id,
      values.substance_name,
      values.organism_name,
      values.radiation_type,
      values.reference,
      values.fid,
      values.ld50_mgkg,
      values.half_life_hours,
      values.clearance,
      values.protector_dose,
      values.notes
    ]);

    const updated = await query('SELECT * FROM experiment_requests WHERE id = $1', [req.params.id]);
    if (updated.rowCount) {
      await createAiReviewForRequest(updated.rows[0]);
    }

    res.redirect('/admin/submissions');
  } catch (error) {
    next(error);
  }
});

app.post('/admin/submissions/:id/reject', async (req, res, next) => {
  try {
    await query(`
      UPDATE experiment_requests
      SET status = 'REJECTED', rejection_reason = $2
      WHERE id = $1
    `, [req.params.id, String(req.body.reason || '').trim() || null]);
    res.redirect('/admin/submissions');
  } catch (error) {
    next(error);
  }
});

app.use((error, req, res, _next) => {
  console.error(error);
  res.status(500).send('Ошибка сервера: ' + error.message);
});

app.listen(port, () => {
  console.log(`RadProt catalog is running on http://localhost:${port}`);
});
