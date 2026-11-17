import { query } from './db.js';
import { reviewSubmission } from './ollama.js';

export async function createAiReviewForRequest(request) {
  let review;

  try {
    review = await reviewSubmission(request);
  } catch (error) {
    review = {
      decision: 'needs_human_review',
      confidence: 0,
      summary: `AI-проверка не завершилась: ${error.message}`,
      issues: [error.message],
      evidence: [],
      raw: null
    };
  }

  await query(`
    INSERT INTO ai_reviews
      (experiment_request_id, decision, confidence, summary, issues, evidence, model, raw_response)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  `, [
    request.id,
    review.decision,
    review.confidence,
    review.summary,
    JSON.stringify(review.issues),
    JSON.stringify(review.evidence),
    process.env.OLLAMA_MODEL || null,
    review.raw ? JSON.stringify(review.raw) : null
  ]);

  return review;
}
