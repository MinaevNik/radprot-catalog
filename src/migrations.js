import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const migrations = [
  ['001_initial', new URL('../db/schema.sql', import.meta.url)],
  ['002_moderation', new URL('../db/migrations/002_moderation.sql', import.meta.url)],
  ['003_extraction_evidence', new URL('../db/migrations/003_extraction_evidence.sql', import.meta.url)],
];

export async function migrate(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(1422220583)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    const result = await client.query('SELECT version, checksum FROM schema_migrations');
    const applied = new Map(result.rows.map(row => [row.version, row.checksum]));
    if (result.rows.some(row => !migrations.some(([version]) => version === row.version))) {
      throw new Error('База содержит миграции из другой версии RadProt Catalog.');
    }
    for (const [version, file] of migrations) {
      const sql = (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');
      const checksum = createHash('sha256').update(sql).digest('hex');
      if (applied.has(version)) {
        if (applied.get(version) !== checksum) throw new Error('Изменена применённая миграция ' + version);
        continue;
      }
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [version, checksum]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
