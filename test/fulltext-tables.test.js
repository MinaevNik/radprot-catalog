import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJatsDocument, prosePackets } from '../src/jats-document.js';
import { tableMeasurements, readTableValue } from '../src/jats-table.js';
import { tableDrafts, mergeFulltextDrafts } from '../src/table-extraction.js';
import { extractedEvidence, readEvidence, retainEvidence, signEvidence } from '../src/field-evidence.js';
import { extractSubmissionFromUrl } from '../src/ollama.js';

const reference = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC99999999/';
const methods = 'The compounds were tested in CD-1 mice with X-rays.';
const xml = `<article><front><article-meta>
  <article-id pub-id-type="pmc">PMC99999999</article-id>
  <title-group><article-title>Source <italic>title</italic></article-title></title-group>
  <abstract><p>First abstract statement.</p></abstract>
  </article-meta></front><body>
  <sec sec-type="methods"><title>Materials and methods</title><p>${methods}</p></sec>
  <sec sec-type="results"><title>Results</title><p>First result from <xref ref-type="table" rid="tbl">Table 1</xref>.</p>
    <table-wrap id="tbl"><label>Table 1</label><caption><p>Mean ± SD (nmol/mg protein) of CD-1 mice after 2 Gy X-rays.</p></caption>
    <table><thead><tr><th rowspan="2" scope="col">Tissue</th><th colspan="2" scope="colgroup">Exposure</th></tr>
    <tr><th>Agent A + 2 Gy</th><th>Vehicle + 2 Gy</th></tr></thead>
    <tbody><tr><th scope="row">Liver</th><td>3.1 ± 0.4<xref ref-type="table-fn" rid="fn-a">a</xref></td><td>4.0 ± 0.5</td></tr>
    <tr><th scope="row">Brain</th><td>ND</td><td>3.7 ± 0.8</td></tr></tbody></table>
    <table-wrap-foot><fn id="fn-a"><label>a</label><p>Adjusted result.</p></fn></table-wrap-foot></table-wrap>
  </sec>
  <sec><title>Discussion</title><p>The observed change was tissue-dependent.</p>
    <sec><title>Limitations</title><p>Distinct animals were sampled.</p></sec></sec>
  </body></article>`;
const modelPlan = {axis:'columns', columns:[2,3], agents:['Agent A'], model:'CD-1 mice',
  radiation:'X-rays', model_ref:1, radiation_ref:1};

test('JATS retains scientific sections and an addressable table with multilevel headers and footnotes', () => {
  const document = parseJatsDocument(xml, 'PMC99999999');
  assert.equal(document.title, 'Source title');
  assert.deepEqual(document.sections.map(section => section.kind), ['ABSTRACT', 'METHODS', 'RESULTS', 'DISCUSSION', 'DISCUSSION']);
  const table = document.tables[0];
  assert.equal(table.grid[0][1], table.grid[0][2]);
  assert.equal(table.grid[0][0], table.grid[1][0]);
  assert.equal(table.grid[3][1].raw, 'ND');
  const values = tableMeasurements(table);
  assert.equal(values.length, 3);
  assert.deepEqual(values[0].origin.headings, ['Exposure','Agent A + 2 Gy']);
  assert.equal(values[0].origin.row, 3);
  assert.equal(values[0].origin.column, 2);
  assert.equal(values[0].origin.raw, '3.1 ± 0.4a');
  assert.equal(values[0].origin.notes[0].id, 'fn-a');
  assert.equal(values[0].statistic, 'SD');
  assert.equal(values[0].unit, 'nmol/mg protein');
  assert.equal(values[0].origin.url, reference + '#tbl');
  assert.throws(() => parseJatsDocument(xml, 'PMC1'), /PMCID/);
});

test('all prose paragraphs reach complete bounded packets, and numeric notation is not treated as missing data', () => {
  const document = parseJatsDocument(xml, 'PMC99999999');
  document.sections[1].paragraphs.push('First sentence. '.repeat(40) + 'End of methods is retained.');
  const packets = prosePackets(document, 140);
  assert.ok(packets.every(packet => packet.length <= 141));
  assert.ok(packets.some(packet => packet.includes('End of methods is retained.')));
  assert.ok(packets.some(packet => packet.includes('Distinct animals were sampled.')));
  assert.equal(readTableValue('*1,416.00 ± 55.10*#', ['mean ± SEM']).spread, '55.10');
  assert.equal(readTableValue('0,001').value, '0.001');
  assert.equal(readTableValue('1,001'), null);
  assert.equal(readTableValue('−0.4').value, '-0.4');
  assert.equal(readTableValue('0.00').value, '0.00');
  assert.equal(readTableValue('ND'), null);
  assert.equal(readTableValue('5.4 (5.3)', ['Mean (SD)']).statistic, 'SD');
});

test('JATS floats outside the body are included, but same-name group columns are not assigned a time', () => {
  const content = xml.replace(/<table-wrap id="tbl"[\s\S]*?<\/table-wrap>/, '')
    .replace('</article>', `<floats-group><table-wrap id="float">
      <caption><p>Percentage of marker after administration of Agent A, 2 Gy X-rays.</p></caption>
      <table><thead><tr><th>Subject</th><th>Irradiated</th><th>Irradiated</th></tr></thead>
      <tbody><tr><td>1</td><td>11</td><td>17</td></tr></tbody></table>
      </table-wrap></floats-group></article>`);
  const [table] = parseJatsDocument(content, 'PMC99999999').tables;
  assert.equal(table.id, 'float');
  assert.equal(tableMeasurements(table).length, 2);
  assert.deepEqual(tableDrafts(reference, table, modelPlan, [methods]), []);
});

test('table plans cannot transfer a comparator or ungrounded metadata into a treated draft', () => {
  const table = parseJatsDocument(xml, 'PMC99999999').tables[0];
  const drafts = tableDrafts(reference, table, modelPlan, [methods]);
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].tableObservations.length, 1);
  assert.equal(drafts[0].tableObservations[0].value, '3.1');
  assert.equal(drafts[0].organism_name, 'CD-1 mice');
  assert.equal(drafts[0].protector_dose, '');
  const unsupported = tableDrafts(reference, table, {...modelPlan, model:'rats', radiation:'2 Gy'}, [methods]);
  assert.equal(unsupported[0].organism_name, '');
  assert.equal(unsupported[0].radiation_type, '');
  assert.deepEqual(tableDrafts(reference, table, {...modelPlan, agents:['Agent B']}, [methods]), []);
});

test('verified identical prose and table regimes are merged and evidence is invalidated on a change of exposure group', () => {
  const table = parseJatsDocument(xml, 'PMC99999999').tables[0];
  const [draft] = tableDrafts(reference, table, modelPlan, [methods]);
  draft.protector_dose = '5 mg/kg';
  draft.evidence.protector_dose = {value:'5 mg/kg', quote:'Agent A, 5 mg/kg'};
  const prose = {...draft, notes: 'Agent A, 5 mg/kg, was followed by 2 Gy X-rays.'};
  delete prose.tableObservations;
  delete prose.tableCondition;
  const rows = mergeFulltextDrafts([prose], [draft, {...draft}]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tableObservations.length, 1);
  const saved = readEvidence(signEvidence(extractedEvidence(draft)));
  assert.equal(retainEvidence(saved, draft).tableObservations[0].origin.column, 2);
  assert.equal(retainEvidence(saved, {...draft, protector_dose:'10 mg/kg'}), null);
});

test('one explicit cohort may share results across tables but conflicting models keep distinct drafts', () => {
  const document = parseJatsDocument(xml.replaceAll('Agent A + 2 Gy', 'Group A Agent A + 2 Gy'), 'PMC99999999');
  const first = tableDrafts(reference, document.tables[0], modelPlan, [methods])[0];
  const second = {...first, organism_name:'', tableObservations:first.tableObservations.map(item => ({
    ...item, origin:{...item.origin, tableId:'same-cohort-other-endpoint'},
  }))};
  const same = mergeFulltextDrafts([], [first, second]);
  assert.equal(same.length, 1);
  assert.equal(same[0].organism_name, 'CD-1 mice');
  assert.equal(same[0].tableObservations.length, 2);
  assert.equal(mergeFulltextDrafts([], [first, {...second, organism_name:'rats'}]).length, 2);
});

test('PMC fulltext reaches the table-enabled extraction route using the configured model', async t => {
  const original = globalThis.fetch;
  const enabled = process.env.OLLAMA_ENABLED;
  const options = [];
  process.env.OLLAMA_ENABLED = 'true';
  t.after(() => {
    globalThis.fetch = original;
    if (enabled === undefined) delete process.env.OLLAMA_ENABLED;
    else process.env.OLLAMA_ENABLED = enabled;
  });
  globalThis.fetch = async (target, init) => {
    const url = new URL(target);
    if (url.hostname === 'eutils.ncbi.nlm.nih.gov') return new Response(xml, {headers:{'content-type':'application/xml'}});
    const body = JSON.parse(init.body);
    options.push(body);
    if (body.format.properties.axis) {
      return Response.json({response:JSON.stringify(modelPlan)});
    }
    return Response.json({response:'{}'});
  };
  const rows = await extractSubmissionFromUrl(reference, {multiple:true});
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tableObservations[0].origin.tableId, 'tbl');
  assert.equal(options.find(body => body.format.properties.axis).think, false);
  assert.equal(options.find(body => body.format.properties.axis).model, options.find(body => !body.format.properties.axis).model);
});
