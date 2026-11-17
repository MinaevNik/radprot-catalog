import { pool, closePool } from '../db.js';
import { migrate } from '../migrations.js';

try {
  await migrate(pool);
  console.log('Миграции PostgreSQL применены.');
} catch (error) {
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
