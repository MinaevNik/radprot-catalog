import test from 'node:test';
import assert from 'node:assert/strict';
import { groundedQuotes, loadSourceText, parseStructured } from '../src/ollama.js';
import { readSubmission } from '../src/submissions.js';
import { detailPage } from '../src/views.js';

const submission = {
  substance_name: 'Вещество А', organism_name: 'Модель А', radiation_type: 'Гамма',
  reference: 'https://pubmed.ncbi.nlm.nih.gov/123/',
};

test('preserves decimal values and distinguishes missing and invalid measurements', () => {
  const accepted = readSubmission({ ...submission, fid: '1,25' });
  assert.deepEqual(accepted.errors, []);
  assert.equal(accepted.values.fid, '1.25');
  assert.equal(readSubmission({ ...submission, fid: '1.1234567890123456789' }).values.fid, '1.1234567890123456789');
  assert.equal(accepted.values.ld50_mgkg, null);
  for (const fid of ['0', '-1', 'NaN', '0x2', ['1']]) {
    assert.equal(readSubmission({ ...submission, fid }).errors.length, 1);
  }
});

test('a legacy non-web citation renders as text only', () => {
  const result = detailPage({ ...submission, citation: 'data:text/plain,old' });
  assert.match(result, /data:text\/plain,old/);
  assert.doesNotMatch(result, /href="data:/);
});

test('source fetch only contacts official API endpoints and never follows redirects', async () => {
  const hosts = [];
  await assert.rejects(loadSourceText(submission.reference, async (url, options) => {
    hosts.push(url.hostname);
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal);
    return new Response(null, { status: 302, headers: { location: 'https://example.org/' } });
  }), /HTTP 302/);
  assert.deepEqual(hosts, ['eutils.ncbi.nlm.nih.gov','www.ebi.ac.uk']);
});

test('source fetch rejects unsupported and oversized responses', async () => {
  await assert.rejects(loadSourceText(submission.reference, async () => new Response('test', {
    headers: { 'content-type': 'application/pdf' },
  })), /формат/);
  await assert.rejects(loadSourceText(submission.reference, async (_url, options) => new Response('x', {
    headers: { 'content-type': options.headers.accept, 'content-length':'2097153' },
  })), /объём/);
});

test('model results require the expected shape and verbatim quotes', () => {
  const fields = { decision: { enum: ['approve', 'needs_human_review'] } };
  assert.deepEqual(parseStructured('{"decision":"approve"}', fields), { decision: 'approve' });
  assert.throws(() => parseStructured('{"decision":"invalid"}', fields), /схеме/);
  assert.throws(() => parseStructured('{"decision":"approve","extra":1}', fields), /схеме/);
  assert.deepEqual(groundedQuotes(['Верный фрагмент', 'Несуществующий', 'Верный фрагмент'], 'Верный фрагмент источника'), ['Верный фрагмент']);
});
