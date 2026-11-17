import { query } from './db.js';
import { reviewSubmission } from './ollama.js';

export async function createAiReviewForRequest(request) {
  let review;

  try {
    review = await reviewSubmission(request);
  } catch {
    review = {
      decision: 'needs_human_review',
      confidence: null,
      summary: 'AI-проверка не завершилась. Заявка требует ручной проверки.',
      issues: [],
      evidence: [],
      raw: null
    };
  }

  await query(`
    INSERT INTO ai_reviews
      (experiment_request_id, decision, confidence, summary, issues, evidence, model, raw_response, submission_revision)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  `, [
    request.id,
    review.decision,
    review.confidence,
    review.summary,
    JSON.stringify(review.issues),
    JSON.stringify(review.evidence),
    review.model || null,
    review.raw ? JSON.stringify(review.raw) : null,
    request.revision
  ]);

  return review;
}
