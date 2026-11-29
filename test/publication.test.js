import test from 'node:test';
import assert from 'node:assert/strict';
import { groundedSubmission, loadSourceText } from '../src/ollama.js';
import { extractedEvidence, readEvidence, retainEvidence, signEvidence } from '../src/field-evidence.js';

const reference = 'https://pubmed.ncbi.nlm.nih.gov/12065057/';
const medline = body => new Response(body, { headers: { 'content-type': 'text/plain' } });
const europe = (id, abstractText) => Response.json({ resultList: {result:[{source:'MED',id,abstractText}]} });

test('only AB from the matching MEDLINE record reaches the model', async () => {
  const source = await loadSourceText(reference, async () => medline(
    'PMID- 12065057\nTI  - Title\nAB  - Results p<0.01.\n      Second sentence.\nFAU - Example, Author'));
  assert.equal(source,'Results p<0.01. Second sentence.');
});

test('cookie challenge falls back to matching Europe PMC abstract and preserves inequalities', async () => {
  const source = await loadSourceText(reference, async url => url.hostname === 'www.ebi.ac.uk'
    ? europe('12065057','<h4>Results</h4> p<0.01 and P &gt; 0.05.')
    : new Response('<html>Cookies must be enabled</html>', {headers:{'content-type':'text/html'}}));
  assert.equal(source,'Results p<0.01 and P > 0.05.');
});

test('wrong identifiers, missing abstracts and challenge text cannot become evidence', async () => {
  for (const [id,abstract] of [['999','Different article.'],['12065057',null],['12065057','Cookies must be enabled.']]) {
    await assert.rejects(loadSourceText(reference, async url => url.hostname === 'www.ebi.ac.uk'
      ? europe(id,abstract) : medline('PMID- 999\nAB  - Incorrect.')), /Не удалось получить научный текст/);
  }
});

test('JATS passages require the matching PMCID and exclude references, tables and other papers', async () => {
  const link = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC123/';
  const xml = '<article><front><article-meta><article-id pub-id-type="pmcid">PMC123</article-id></article-meta></front><body><sec><title>Results</title><p>Specific <italic>result</italic>.</p><table-wrap><p>Other experiment.</p></table-wrap></sec></body><back><ref-list><p>Cited result.</p></ref-list></back></article>';
  const asXml = value => new Response(value,{headers:{'content-type':'text/xml; charset=utf-8'}});
  const source = await loadSourceText(link,async()=>asXml(xml));
  assert.equal(source,'RESULTS\nSpecific result.');
  const viaEurope = await loadSourceText(link,async url=>asXml(url.hostname === 'www.ebi.ac.uk' ? xml : xml.replace('PMC123','PMC999')));
  assert.equal(viaEurope,source);
  await assert.rejects(loadSourceText(link,async()=>asXml(xml.replace('PMC123','PMC999'))),/не содержит запрошенный PMCID/);
});

const parsed = {
  substance_name:'amifostine', organism_name:'mouse',radiation_type:'gamma-radiation',
  fid:null,ld50_mgkg:null,half_life_hours:null,protector_dose:'',clearance:'',
  condition:1, evidence:{substance_name:1,organism_name:1,radiation_type:1},
};

test('radiation Gy, radiation LD50/30, survival time and DRF cannot populate drug fields', () => {
  const text = ['Mice received amifostine before gamma-radiation at 10 Gy; radiation LD50/30 was 16.64 Gy, DRF was 1.79 at 2 h.'];
  const values = {protector_dose:'10 Gy',ld50_mgkg:16.64,half_life_hours:2,fid:1.79,clearance:'before'};
  const row = groundedSubmission({...parsed,...values,evidence:{...parsed.evidence,...Object.fromEntries(Object.keys(values).map(k=>[k,1]))}},text,reference);
  assert.equal(row.organism_name,'Mice');
  assert.equal(row.protector_dose,'');
  assert.equal(row.clearance,'');
  for (const key of ['fid','ld50_mgkg','half_life_hours']) {
    assert.equal(row[key],null);
    assert.equal(row.evidence[key],undefined);
  }
});

test('different arms, ranges, substrings and unrelated sentences cannot supply a scalar dose', () => {
  const extract = (dose,condition,sentence,index=1) => groundedSubmission({...parsed,condition,
    protector_dose:dose,evidence:{...parsed.evidence,protector_dose:index}},sentence,reference);
  const one = 'Mice received amifostine at 25 mg/kg before gamma-radiation.';
  const another = 'Animals received 400 mg/kg in another group.';
  assert.equal(extract('400 mg/kg',2,[one,'A different drug was administered at 400 mg/kg.'],2).protector_dose,'');
  assert.equal(extract('25 mg/kg',1,[one.replace('before gamma-radiation','either 24 h or 1 h before gamma-radiation')]).notes,'');
  assert.equal(extract('5 mg/kg',1,[one]).protector_dose,'');
  assert.equal(extract('400 mg/kg',1,[one,another],2).protector_dose,'');
  for (const phrase of ['25 to 400','25, 50 or 400','25–400','25 and 400']) {
    assert.equal(extract('400 mg/kg',1,['Mice received amifostine at '+phrase+' mg/kg.']).protector_dose,'');
  }
  assert.equal(extract('25 mg/kg',1,[one]).evidence.protector_dose.quote,one);
  assert.throws(()=>groundedSubmission({...parsed,substance_name:'absent',evidence:{}},[one],reference),/не подтверждено/);
});

test('an explicitly linked sentence supplies context while cell assay measurements stay out of an animal experiment', () => {
  const sentences = ['Mice received amifostine at 25 mg/kg.','In this case, mice were exposed to X-rays.'];
  const row = groundedSubmission({...parsed,radiation_type:'X-rays',evidence:{...parsed.evidence,radiation_type:1}},sentences,reference);
  assert.equal(row.evidence.radiation_type.quote,sentences[1]);
  const cross = groundedSubmission({...parsed,protector_dose:'4 µM',evidence:{...parsed.evidence,organism_name:2,protector_dose:1}},
    ['Cultured cells received 4 µM amifostine.','Mice were studied separately.'],reference);
  assert.equal(cross.protector_dose,'');
  assert.equal(cross.notes,'');
  const mixed = ['Mice received amifostine.','IEC-6 cells were exposed in vitro.',
    'The amifostine group showed a lower comet count.'];
  assert.equal(groundedSubmission({...parsed,condition:3},mixed,reference).notes,'');
  const repeated = ['The preparation was studied.','The genistein nanosuspension was injected.',
    'The genistein nanosuspension was evaluated.'];
  assert.equal(groundedSubmission({...parsed,condition:0,substance_name:'genistein nanosuspension'},repeated,reference).evidence.substance_name.quote,repeated[1]);
});

test('explicitly labelled measurements retain their own primary-source sentence', () => {
  const cases = [
    ['fid',1.2,'FID was 1.2'],['ld50_mgkg',81,'drug LD50 was 81 mg/kg'],
    ['half_life_hours',2.5,'half-life was 2.5 hours'],['clearance','rapid','clearance was rapid'],
  ];
  for (const [key,value,claim] of cases) {
    const quote = 'In mice given amifostine, '+claim+'.';
    const row = groundedSubmission({...parsed,[key]:value,evidence:{...parsed.evidence,[key]:1}},[quote],reference);
    assert.deepEqual(row.evidence[key],{value,quote});
  }
});

test('evidence survives a round trip and invalidates changed values, source or arm', () => {
  const quote = 'Mice received amifostine at 25 mg/kg before gamma-radiation; FID was 1.2.';
  const row = groundedSubmission({...parsed,protector_dose:'25 mg/kg',fid:1.2,
    evidence:{...parsed.evidence,protector_dose:1,fid:1}},[quote],reference);
  const evidence = extractedEvidence(row);
  const token = signEvidence(evidence);
  assert.deepEqual(readEvidence(token),evidence);
  assert.equal(readEvidence('x'+token),null);
  assert.deepEqual(retainEvidence(evidence,{...row,fid:'1.2'}),evidence);
  assert.equal(retainEvidence(evidence,{...row,fid:'2'}).fields.fid,undefined);
  assert.equal(retainEvidence(evidence,{...row,reference:'https://example.org/'}),null);
  assert.equal(retainEvidence(evidence,{...row,protector_dose:'other'}),null);
});

test('Retry-After skips a throttled provider while Europe PMC continues serving the same PMID', async () => {
  let requests = 0;
  const fetcher = async url => {
    if (url.hostname === 'www.ebi.ac.uk') return europe('12065057','The matched abstract.');
    requests++;
    return new Response(null,{status:429,headers:{'retry-after':'60'}});
  };
  for (let i=0;i<2;i++) assert.equal(await loadSourceText(reference,fetcher),'The matched abstract.');
  assert.equal(requests,1);
});
