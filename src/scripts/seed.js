import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, closePool } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seedDir = path.resolve(__dirname, '../../db/seed');

const seedFiles = [
  'substances_202603231809.sql',
  'organisms_202603231809.sql',
  'radiation_types_202603231809.sql',
  'citations_202603231808.sql',
  'users_202603231809.sql',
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

try {
  await query('BEGIN');
  await query(`TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`);

  for (const file of seedFiles) {
    const sql = await fs.readFile(path.join(seedDir, file), 'utf8');
    if (sql.trim()) {
      await query(sql);
      console.log(`Imported ${file}`);
    }
  }

  await query('COMMIT');
  console.log('Seed data imported.');
} catch (error) {
  await query('ROLLBACK').catch(() => {});
  console.error('Seed failed:', error.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
