import { query, closePool } from '../db.js';
import { createAiReviewForRequest } from '../reviews.js';

try {
  const result = await query(`
    SELECT er.*
    FROM experiment_requests er
    WHERE er.status = 'PENDING' AND NOT EXISTS (
      SELECT 1
      FROM ai_reviews ar
      WHERE ar.experiment_request_id = er.id
        AND ar.submission_revision = er.revision
    )
    ORDER BY er.created_at ASC
  `);

  if (!result.rowCount) {
    console.log('No experiment requests need AI review.');
  }

  for (const request of result.rows) {
    console.log(`Reviewing request #${request.id}: ${request.substance_name}`);
    const review = await createAiReviewForRequest(request);
    console.log(` -> ${review.decision} (${review.confidence}): ${review.summary}`);
  }
} catch (error) {
  console.error('AI review batch failed:', error.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
