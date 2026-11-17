import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, closePool } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seedDir = path.resolve(__dirname, '../../db/seed');

const seedFiles = [
  'substances_202603231809.sql',
  'organisms_202603231809.sql',
  'radiation_types_202603231809.sql',
  'citations_202603231808.sql',
  'experiments_202603231809.sql',
  'raw_radioprotectors_202603231809.sql',
  'experiment_requests_202603231809.sql'
];

const tables = [
  'ai_reviews',
  'experiment_requests',
  'raw_radioprotectors',
  'experiments',
  'users',
  'citations',
  'radiation_types',
  'organisms',
  'substances'
];

let client;
try {
  client = await pool.connect();
  await client.query('BEGIN');
  await client.query(`LOCK TABLE ${tables.join(', ')} IN ACCESS EXCLUSIVE MODE`);
  const exists = tables.map(table => `EXISTS (SELECT FROM ${table})`).join(' OR ');
  const loaded = await client.query(`SELECT ${exists} AS has_data`);
  if (loaded.rows[0].has_data) throw new Error('Импорт разрешён только в пустую демонстрационную БД.');

  // The legacy experiment rows reference seed IDs in insertion order.
  for (const table of ['substances', 'organisms', 'citations', 'radiation_types']) {
    const sequence = await client.query(`SELECT last_value, is_called FROM ${table}_id_seq`);
    const state = sequence.rows[0];
    if (state.last_value !== '1' || state.is_called) {
      throw new Error('Справочники должны быть созданы в новой демонстрационной БД.');
    }
  }

  for (const file of seedFiles) {
    const sql = await fs.readFile(path.join(seedDir, file), 'utf8');
    if (sql.trim()) {
      await client.query(sql);
      console.log(`Imported ${file}`);
    }
  }

  await client.query('COMMIT');
  console.log('Seed data imported.');
} catch (error) {
  await client?.query('ROLLBACK').catch(() => {});
  console.error('Seed failed:', error.message);
  process.exitCode = 1;
} finally {
  client?.release();
  await closePool();
}
