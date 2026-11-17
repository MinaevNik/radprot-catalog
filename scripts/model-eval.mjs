import 'dotenv/config';
import { performance } from 'node:perf_hooks';

const cases = [
  {
    id: 'single-measurement',
    source: 'Primary results. With compound R-17, group A showed cell viability of 72 %. Untreated control showed 45 %.',
    expected: [['R-17', 'A', 'cell viability', '72', '%']],
  },
  {
    id: 'two-groups',
    source: 'Primary results. Treatment P-8 in group L gave cell viability of 61 %. Treatment P-8 in group H gave cell viability of 83 %. Viability in untreated group U was 42 %.',
    expected: [['P-8', 'L', 'cell viability', '61', '%'], ['P-8', 'H', 'cell viability', '83', '%']],
  },
  {
    id: 'russian-decimal-comma',
    source: 'Результаты собственного исследования. В группе Д после применения вещества М-21 показатель FID составил 1,35. В группе контроля он не оценивался.',
    expected: [['М-21', 'Д', 'FID', '1,35', null]],
  },
  {
    id: 'table',
    source: 'Primary study results. Columns are compound | group | outcome | value | unit.\nN-4 | T1 | cell viability | 67 | %\nN-4 | T2 | cell viability | 76 | %\nuntreated | C | cell viability | 39 | %',
    expected: [['N-4', 'T1', 'cell viability', '67', '%'], ['N-4', 'T2', 'cell viability', '76', '%']],
  },
  {
    id: 'secondary-source',
    source: 'This literature review summarizes work by other teams. According to Lin et al., compound V-5 gave viability of 88 % in group D. We present no original experiment.',
    expected: [],
  },
  {
    id: 'unreported-result',
    source: 'Primary study. Group S received compound M-4. No quantitative viability or other numerical outcome was reported for group S. The authors suggest measuring it in a future study.',
    expected: [],
  },
];

const fields = ['compound', 'group', 'outcome', 'value', 'unit'];
const schema = {
  type: 'object', additionalProperties: false, required: ['records'],
  properties: {
    records: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: [...fields, 'evidence'],
        properties: {
          compound: { type: 'string' }, group: { type: 'string' },
          outcome: { type: 'string' }, value: { type: 'string' },
          unit: { type: ['string', 'null'] }, evidence: { type: 'string' },
        },
      },
    },
  },
};
const base = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/[/]+$/, '');
const prompt = [
  'Extract every original numerical outcome for a group that received a named compound.',
  'Exclude untreated groups, future plans, and results cited from previous studies.',
  'Copy the compound, group identifier, outcome name, numeric text, and unit exactly.',
  'Use null for a unit that is absent. Keep decimal commas. Evidence must be a verbatim substring.',
  'Return only the requested JSON. If no outcomes qualify, return an empty records array.',
].join(' ');
const normalize = row => JSON.stringify(row.map(v => typeof v === 'string' ? v.trim() : v));

const tags = await fetch(base + '/api/tags', { signal: AbortSignal.timeout(5000) }).then(r => r.json());
for (const model of (process.argv.length > 2 ? process.argv.slice(2) : ['llama3.2:latest'])) {
  const entry = tags.models.find(it => it.name === model);
  if (!entry) {
    console.log(JSON.stringify({ model, error: 'Model not installed' }));
    continue;
  }
  const summary = { model, digest: entry.digest, size: entry.size, exact: 0, predicted: 0, expected: 0, evidence: 0, json: 0, caseCount: cases.length };
  for (const item of cases) {
    const start = performance.now();
    summary.expected += item.expected.length;
    try {
      const request = {
        model, prompt: prompt + '\n\nSOURCE:\n' + item.source, format: schema,
        stream: false, options: { temperature: 0, seed: 17, num_ctx: 4096, num_predict: 700 },
      };
      if (/(^|\/)qwen/i.test(model)) request.think = false;
      const response = await fetch(base + '/api/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request), signal: AbortSignal.timeout(120000),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || String(response.status));
      const { records } = JSON.parse(result.response);
      if (!Array.isArray(records)) throw new Error('Missing records array');
      summary.json++;
      const remaining = item.expected.map(normalize);
      let exact = 0;
      let evidence = 0;
      for (const record of records) {
        const index = remaining.indexOf(normalize(fields.map(field => record[field])));
        if (index >= 0) {
          exact++;
          remaining.splice(index, 1);
        }
        if (typeof record.evidence === 'string' && record.evidence.trim() && item.source.includes(record.evidence)) evidence++;
      }
      summary.exact += exact;
      summary.predicted += records.length;
      summary.evidence += evidence;
      console.log(JSON.stringify({ model, case: item.id, exact, expected: item.expected.length, predicted: records.length, evidence, ms: Math.round(performance.now() - start), loadMs: Math.round(result.load_duration / 1e6), records }));
    } catch (error) {
      console.log(JSON.stringify({ model, case: item.id, error: error.message, ms: Math.round(performance.now() - start) }));
    }
  }
  console.log(JSON.stringify({ summary }));
}
