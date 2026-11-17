import dotenv from 'dotenv';

dotenv.config();

const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 120000);

export function aiEnabled() {
  return process.env.OLLAMA_ENABLED === 'true';
}

function jsonFromText(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    return JSON.parse(match[0]);
  }
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

export async function loadSourceText(reference) {
  if (!reference || !/^https?:\/\//i.test(reference)) {
    return '';
  }

  const firstUrl = reference.split(/\s+\+\s+|\s+/).find((part) => /^https?:\/\//i.test(part));
  if (!firstUrl) return '';

  const timeoutMs = Number(process.env.SOURCE_FETCH_TIMEOUT_MS || 12000);
  const response = await fetchWithTimeout(firstUrl, {
    headers: {
      'user-agent': 'RadProtCatalog/0.1 source verifier'
    }
  }, timeoutMs);

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('text')) {
    return `Source URL: ${firstUrl}\nHTTP ${response.status}. Content-Type: ${contentType}.`;
  }

  const text = await response.text();
  return text
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 12000);
}

export async function reviewSubmission(submission) {
  if (!aiEnabled()) {
    return {
      decision: 'needs_human_review',
      confidence: 0,
      summary: 'AI-проверка отключена в настройках.',
      issues: [],
      evidence: [],
      raw: null
    };
  }

  let sourceText = '';
  try {
    sourceText = await loadSourceText(submission.reference);
  } catch (error) {
    sourceText = `Не удалось загрузить источник: ${error.message}`;
  }

  const prompt = `Ты научный модератор базы радиопротекторов.
Проверь заявку только по предоставленному тексту источника. Не придумывай факты.
Верни строго JSON без markdown:
{
  "decision": "approve" | "reject" | "needs_human_review",
  "confidence": number,
  "summary": "короткий вывод на русском",
  "issues": ["проблема 1"],
  "evidence": ["короткий фрагмент/основание из источника"]
}

Заявка:
Название вещества: ${submission.substance_name}
Организм/модель: ${submission.organism_name}
Тип излучения: ${submission.radiation_type}
FID: ${submission.fid ?? ''}
LD50: ${submission.ld50_mgkg ?? ''}
Период полувыведения: ${submission.half_life_hours ?? ''}
Клиренс/класс: ${submission.clearance ?? ''}
Доза протектора: ${submission.protector_dose ?? ''}
Комментарий: ${submission.notes ?? ''}
Источник: ${submission.reference}

Текст источника:
${sourceText || 'Источник не загружен или пуст.'}`;

  const baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
  const model = process.env.OLLAMA_MODEL || 'qwen3:8b';
  const response = await fetchWithTimeout(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      options: {
        temperature: 0.1
      }
    })
  }, OLLAMA_TIMEOUT_MS);

  if (!response.ok) {
    throw new Error(`Ollama returned HTTP ${response.status}`);
  }

  const payload = await response.json();
  const parsed = jsonFromText(payload.response || '');

  if (!parsed) {
    return {
      decision: 'needs_human_review',
      confidence: 0.2,
      summary: 'Модель не вернула корректный JSON.',
      issues: ['Некорректный формат ответа AI'],
      evidence: [],
      raw: payload
    };
  }

  return {
    decision: parsed.decision || 'needs_human_review',
    confidence: Number(parsed.confidence || 0),
    summary: parsed.summary || '',
    issues: Array.isArray(parsed.issues) ? parsed.issues : [],
    evidence: Array.isArray(parsed.evidence) ? parsed.evidence : [],
    raw: payload
  };
}

export async function extractSubmissionFromUrl(reference) {
  if (!aiEnabled()) {
    throw new Error('AI-проверка отключена в настройках.');
  }

  const sourceText = await loadSourceText(reference);
  const prompt = `Ты извлекаешь данные для заявки в базу радиопротекторов.
Используй только текст источника. Если поле не найдено, верни пустую строку или null.
Верни строго JSON без markdown:
{
  "substance_name": "",
  "organism_name": "",
  "radiation_type": "",
  "fid": null,
  "ld50_mgkg": null,
  "half_life_hours": null,
  "clearance": "",
  "protector_dose": "",
  "notes": "краткое русское пояснение, что удалось извлечь"
}

Источник: ${reference}

Текст источника:
${sourceText || 'Источник не загружен или пуст.'}`;

  const baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
  const model = process.env.OLLAMA_MODEL || 'qwen3:8b';
  const response = await fetchWithTimeout(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false,
      options: {
        temperature: 0.1
      }
    })
  }, OLLAMA_TIMEOUT_MS);

  if (!response.ok) {
    throw new Error(`Ollama вернула HTTP ${response.status}`);
  }

  const payload = await response.json();
  const parsed = jsonFromText(payload.response || '');
  if (!parsed) {
    throw new Error('Модель не вернула корректный JSON для автозаполнения.');
  }

  return {
    substance_name: String(parsed.substance_name || '').trim(),
    organism_name: String(parsed.organism_name || '').trim(),
    radiation_type: String(parsed.radiation_type || '').trim(),
    reference,
    fid: parsed.fid === null || parsed.fid === '' ? null : Number(parsed.fid),
    ld50_mgkg: parsed.ld50_mgkg === null || parsed.ld50_mgkg === '' ? null : Number(parsed.ld50_mgkg),
    half_life_hours: parsed.half_life_hours === null || parsed.half_life_hours === '' ? null : Number(parsed.half_life_hours),
    clearance: String(parsed.clearance || '').trim(),
    protector_dose: String(parsed.protector_dose || '').trim(),
    notes: String(parsed.notes || 'Заявка создана автоматически по URL. Проверьте поля перед публикацией.').trim()
  };
}
