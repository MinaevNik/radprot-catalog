import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSubmissionFromUrl, parseStructured } from '../src/ollama.js';

const id = '99990001';
const reference = `https://pubmed.ncbi.nlm.nih.gov/${id}/`;
const abstract = 'Mice received melatonin at 10 and 20 mg/kg before 2 Gy X-ray irradiation. Both doses reduced mortality by 40%.';
const simpleAbstract = 'Mice received melatonin at 10 mg/kg before 2 Gy X-ray irradiation.';
const medline = text => `PMID- ${id}\nAB  - ${text}\n`;

const legacyParsed = (withAgents, condition = 1) => ({
  substance_name: 'melatonin', organism_name: 'mice', radiation_type: 'X-ray', fid: null, ld50_mgkg: null,
  half_life_hours: null, clearance: '', protector_dose: '10 mg/kg', condition,
  ...(withAgents ? { agents: ['melatonin'] } : {}),
  evidence: { substance_name: condition, organism_name: condition, radiation_type: condition, fid: 0, ld50_mgkg: 0, half_life_hours: 0, clearance: 0, protector_dose: condition },
});

function enableAi(t, extra = {}) {
  const previous = { enabled: process.env.OLLAMA_ENABLED, model: process.env.OLLAMA_MODEL, ...extra.restore };
  process.env.OLLAMA_ENABLED = 'true';
  process.env.OLLAMA_MODEL = 'mock-model';
  t.after(() => {
    if (previous.enabled === undefined) delete process.env.OLLAMA_ENABLED; else process.env.OLLAMA_ENABLED = previous.enabled;
    if (previous.model === undefined) delete process.env.OLLAMA_MODEL; else process.env.OLLAMA_MODEL = previous.model;
    for (const key of Object.keys(extra.env || {})) {
      if (extra.env[key] === undefined) delete process.env[key]; else process.env[key] = extra.env[key];
    }
  });
}

function isArmsPrompt(prompt) { return prompt.includes('Return an object {"arms"'); }

test('multi-arm extraction returns grounded arms from the new schema in a single model call', async t => {
  enableAi(t);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'eutils.ncbi.nlm.nih.gov') {
      return new Response(medline(abstract), { headers: { 'content-type': 'text/plain' } });
    }
    assert.equal(parsed.pathname, '/api/generate');
    const body = JSON.parse(options.body);
    calls.push(body);
    assert.equal(body.model, 'mock-model');
    assert.equal(body.options.temperature, 0);
    assert.equal(body.options.num_predict, 2400);
    assert.ok(isArmsPrompt(body.prompt));
    assert.ok(body.format.properties.arms);
    return Response.json({
      model: 'mock-model',
      done_reason: 'stop',
      response: JSON.stringify({ arms: [{
        agents: ['melatonin'], dose: '10 and 20 mg/kg', organism: 'mice', radiation: 'X-ray 2 Gy',
        timing: 'before irradiation', frequency: '', context: '', result: 'reduced mortality by 40%',
        quote: abstract,
      }] }),
    });
  });
  const rows = await extractSubmissionFromUrl(reference, { multiple: true });
  assert.equal(calls.length, 1);
  assert.deepEqual(rows.map(r => r.protector_dose), ['10 mg/kg', '20 mg/kg']);
  for (const row of rows) {
    assert.equal(row.substance_name, 'melatonin');
    assert.match(row.organism_name, /^mice$/i);
    assert.equal(row.radiation_type, 'X-ray');
    assert.ok(row.conditions.some(c => c.kind === 'radiation_dose' && c.value === '2 Gy'));
    assert.ok(row.conditions.some(c => c.kind === 'finding' && c.value === 'reduced mortality by 40%'));
    assert.equal(row.reference, reference);
  }
});

test('an empty arms list retries once with the reminder prompt and keeps grounded arms', async t => {
  enableAi(t);
  const prompts = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'eutils.ncbi.nlm.nih.gov') {
      return new Response(medline(simpleAbstract), { headers: { 'content-type': 'text/plain' } });
    }
    const body = JSON.parse(options.body);
    prompts.push(body.prompt);
    if (isArmsPrompt(body.prompt) && !body.prompt.includes('Never return an empty arms list')) {
      return Response.json({ model: 'mock-model', done_reason: 'stop', response: JSON.stringify({ arms: [] }) });
    }
    assert.ok(body.prompt.includes('Never return an empty arms list'));
    return Response.json({
      model: 'mock-model', done_reason: 'stop',
      response: JSON.stringify({ arms: [{
        agents: ['melatonin'], dose: '10 mg/kg', organism: 'mice', radiation: 'X-ray 2 Gy',
        timing: '', frequency: '', context: '', result: '', quote: simpleAbstract,
      }] }),
    });
  });
  const rows = await extractSubmissionFromUrl(reference, { multiple: true });
  assert.equal(prompts.length, 2);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].substance_name, 'melatonin');
  assert.equal(rows[0].protector_dose, '10 mg/kg');
});

test('missing arms falls back to the legacy single-arm schema', async t => {
  enableAi(t);
  const prompts = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'eutils.ncbi.nlm.nih.gov') {
      return new Response(medline(simpleAbstract), { headers: { 'content-type': 'text/plain' } });
    }
    const body = JSON.parse(options.body);
    prompts.push(body.prompt);
    if (isArmsPrompt(body.prompt)) return Response.json({ response: JSON.stringify(legacyParsed(false)), done_reason: 'stop' });
    return Response.json({ response: JSON.stringify(legacyParsed(true)), done_reason: 'stop' });
  });
  const rows = await extractSubmissionFromUrl(reference, { multiple: true });
  assert.equal(prompts.length, 2);
  assert.ok(isArmsPrompt(prompts[0]));
  assert.ok(!isArmsPrompt(prompts[1]));
  assert.ok(rows.length >= 1);
  assert.ok(rows.every(r => r.reference === reference));
  assert.ok(rows.some(r => r.protector_dose === '10 mg/kg'));
});

test('an Ollama HTTP failure during multi-arm extraction falls back to the legacy path', async t => {
  enableAi(t);
  let generateCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'eutils.ncbi.nlm.nih.gov') {
      return new Response(medline(simpleAbstract), { headers: { 'content-type': 'text/plain' } });
    }
    generateCalls++;
    const body = JSON.parse(options.body);
    if (isArmsPrompt(body.prompt)) return new Response('unavailable', { status: 500 });
    return Response.json({ response: JSON.stringify(legacyParsed(true)), done_reason: 'stop' });
  });
  const rows = await extractSubmissionFromUrl(reference, { multiple: true });
  assert.equal(generateCalls, 2);
  assert.ok(rows.length >= 1);
  assert.ok(rows.every(r => r.protector_dose));
});

test('a truncated multi-arm reply is salvaged and marked for review without retrying', async t => {
  enableAi(t);
  let calls = 0;
  const firstArm = {
    agents: ['melatonin'], dose: '10 mg/kg', organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: '', quote: abstract,
  };
  const truncated = '{"arms":[' + JSON.stringify(firstArm) + ',{"agents":["melatonin"],"dose":"20 mg';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'eutils.ncbi.nlm.nih.gov') {
      return new Response(medline(abstract), { headers: { 'content-type': 'text/plain' } });
    }
    calls++;
    return Response.json({ response: truncated, done_reason: 'length' });
  });
  const rows = await extractSubmissionFromUrl(reference, { multiple: true });
  assert.equal(calls, 1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].protector_dose, '10 mg/kg');
  assert.ok(rows[0].review.some(item => /обрезан/.test(item.message)));
});

test('single-condition mode never requests the multi-arm schema', async t => {
  enableAi(t);
  const prompts = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'eutils.ncbi.nlm.nih.gov') {
      return new Response(medline(simpleAbstract), { headers: { 'content-type': 'text/plain' } });
    }
    const body = JSON.parse(options.body);
    prompts.push(body.prompt);
    return Response.json({ response: JSON.stringify(legacyParsed(false)), done_reason: 'stop' });
  });
  const draft = await extractSubmissionFromUrl(reference, { multiple: false });
  assert.equal(prompts.length, 1);
  assert.ok(!isArmsPrompt(prompts[0]));
  assert.equal(draft.substance_name, 'melatonin');
  assert.equal(draft.protector_dose, '10 mg/kg');
});

test('a truncated reply made of repeated identical arms retries once with the no-repetition prompt', async t => {
  enableAi(t);
  const prompts = [];
  const firstArm = {
    agents: ['melatonin'], dose: '10 mg/kg', organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: '', quote: abstract,
  };
  const repeated = '{"arms":[' + [firstArm, firstArm, firstArm, firstArm].map(arm => JSON.stringify(arm)).join(',')
    + ',{"agents":["melatonin"],"dose":"20 mg';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'eutils.ncbi.nlm.nih.gov') {
      return new Response(medline(abstract), { headers: { 'content-type': 'text/plain' } });
    }
    const body = JSON.parse(options.body);
    prompts.push(body.prompt);
    if (!body.prompt.includes('Do NOT repeat any arm')) {
      return Response.json({ model: 'mock-model', done_reason: 'length', response: repeated });
    }
    return Response.json({
      model: 'mock-model', done_reason: 'stop',
      response: JSON.stringify({ arms: [{ ...firstArm, dose: '10 mg/kg' }] }),
    });
  });
  const rows = await extractSubmissionFromUrl(reference, { multiple: true });
  assert.equal(prompts.length, 2);
  assert.ok(prompts[1].includes('cut off before listing all experiments'));
  assert.ok(rows.some(row => row.protector_dose === '10 mg/kg'));
  assert.ok(rows.every(row => !(row.review || []).some(item => /обрезан/.test(item.message))));
});

test('a truncated reply with distinct arms is salvaged without a retry', async t => {
  enableAi(t);
  let calls = 0;
  const distinct = [10, 20, 30, 40].map(dose => ({
    agents: ['melatonin'], dose: `${dose} mg/kg`, organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: `result ${dose}`, quote: abstract,
  }));
  const truncated = '{"arms":[' + distinct.map(arm => JSON.stringify(arm)).join(',')
    + ',{"agents":["melatonin"],"dose":"50 mg';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'eutils.ncbi.nlm.nih.gov') {
      return new Response(medline(abstract), { headers: { 'content-type': 'text/plain' } });
    }
    calls++;
    return Response.json({ model: 'mock-model', done_reason: 'length', response: truncated });
  });
  const rows = await extractSubmissionFromUrl(reference, { multiple: true });
  assert.equal(calls, 1);
  assert.ok(rows.length >= 1);
  assert.ok(rows.every(row => row.review.some(item => /обрезан/.test(item.message))));
});

test('parseStructured still rejects replies that do not match the requested fields', () => {
  const fields = { a: { type: 'string', maxLength: 5 } };
  assert.deepEqual(parseStructured('{"a":"ok"}', fields), { a: 'ok' });
  assert.throws(() => parseStructured('{"a":"toolong"}', fields), /схеме/);
  assert.throws(() => parseStructured('{"a":"ok","b":1}', fields), /схеме/);
  assert.throws(() => parseStructured('[]', fields), /схеме/);
});
