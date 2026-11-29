import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationGroups} from '../src/experiment-groups.js';
import {extractedEvidence,retainEvidence} from '../src/field-evidence.js';

const identity='Compound X';
const base={reference:'https://pubmed.ncbi.nlm.nih.gov/123/',substance_name:identity,notes:'',
  evidence:{substance_name:{value:identity,quote:'Compound X was studied.'}}};
const groups=(...sentences)=>publicationGroups(base,sentences,q=>q.includes(identity));
const outcomes=rows=>rows.flatMap(r=>r.outcomes||[]);

test('parallel doses and DRFs use explicit respectively alignment, not proximity',()=>{
  const sentence='A single dose of 15 or 30 mg/kg Compound X given 24 h before irradiation resulted in DRFs of 1.12 and 1.35, respectively.';
  const rows=groups(sentence);
  assert.deepEqual(rows.map(r=>[r.protector_dose,r.outcomes[0].value,r.fid]),[['15 mg/kg','1.12',null],['30 mg/kg','1.35',null]]);
  for (const row of rows) assert.equal(row.outcomes[0].quote,sentence);
  for (const bad of [sentence.replace('respectively','in some animals'),sentence.replace('1.12 and','1.02, 1.12 and'),
    sentence.replace('15 or 30','15 to 30')]) assert.deepEqual(outcomes(groups(bad)),[]);
});

test('matched named groups retain the treated radiation LD50 and never inherit placebo DRF',()=>{
  const quote='LD50/30 was 7.1, 8.6 and 15.4 Gy for the control, placebo (DRF=1.08, p<0.01), and Compound X (DRF=1.77, p<0.01) groups respectively in mice exposed at 2 h.';
  const [r]=groups(quote);
  assert.equal(r.ld50_mgkg,null);assert.equal(r.fid,null);
  assert.deepEqual(r.outcomes.map(o=>[o.kind,o.value,o.unit,o.endpoint]),[
    ['radiation_ld50','15.4','Gy','LD50/30'],['drf','1.77','1','DRF']]);
  assert.deepEqual(outcomes(groups(quote.replace('7.1, 8.6 and 15.4','7.1 and 8.6'))),[]);
});

test('DRF, FID, drug toxicity and lethal irradiation have separate types and source units',()=>{
  for (const [claim,key,value,field] of [
    ['DRF of 1.29','drf','1.29',null],['FID of 1.21','fid','1.21','fid'],
    ['LD50 was 88 mg/kg','drug_ld50','88','ld50_mgkg'],['LD50/30 was 9 Gy','radiation_ld50','9',null],
  ]) {
    const quote='For Compound X the '+claim+'.';
    const [r]=groups(quote);
    assert.equal(r.outcomes[0].kind,key); assert.equal(r.outcomes[0].quote,quote);
    assert.equal(r.outcomes[0].value,value);
    if(field) assert.equal(r[field],Number(value));else {assert.equal(r.fid,null);assert.equal(r.ld50_mgkg,null);}
    if(key==='drug_ld50')assert.equal(r.protector_dose,'');
  }
  for(const claim of ['DRF < 1.2','DRF was 1.2 Gy','LD50 was 2 mg/kg/day','FID was 1.2e-2',
    'DRF was 1.2–1.5','LD50/30 was 9 mg/kg','DRF was not 1.2']) assert.deepEqual(outcomes(groups('Compound X '+claim+'.')),[]);
});

test('a repeated finding is not a new arm and conflicting estimates are withheld',()=>{
  const s='Compound X at 15 mg/kg given 2 h after exposure conferred a DRF of 1.1.';
  const reworded=s.replace('conferred','had');
  assert.equal(groups(s,reworded).length,1);
  assert.deepEqual(outcomes(groups(s,reworded.replace('1.1','1.4'))),[]);
});

test('an unresolved dose or a comparator does not become a second experiment',()=>{
  const experiment='Compound X at 20 mg/kg given 24 h before irradiation reduced mortality.';
  assert.equal(groups(experiment,'Compound X conferred a DRF of 1.3.').length,1);
  assert.deepEqual(outcomes(groups('Compound X served as comparator while agent Y had a DRF of 1.8.')),[]);
  const cell='4 μmol/L Compound X protected IEC-6 cells against irradiation at 6 Gy.';
  const source='Mice were exposed to radiation with or without Compound X.';
  const animal={...base,organism_name:'Mice',evidence:{...base.evidence,organism_name:{value:'Mice',quote:source}}};
  const rows=publicationGroups(animal,[source,cell],t=>t.includes(identity));
  assert.deepEqual(rows.map(r=>r.organism_name),['Mice','IEC-6 cells']);
  assert.equal(rows[1].protector_dose,'4 μmol/L');
  assert.ok(!rows[0].protector_dose);
});

test('shared before/after methods supply metadata only within the same experimental system',()=>{
  const method='CD2F1 mice received Compound X before or after irradiation with gamma rays.';
  const common={...base,organism_name:'CD2F1 mice',radiation_type:'gamma rays',evidence:{...base.evidence,
    organism_name:{value:'CD2F1 mice',quote:method},radiation_type:{value:'gamma rays',quote:method}}};
  const result='Compound X at 15 mg/kg given 2 h after irradiation conferred a DRF of 1.1.';
  const make=sentences=>publicationGroups(common,sentences,t=>t.includes(identity)).find(r=>r.protector_dose);
  const bound=make([method,result]);
  assert.equal(bound.organism_name,'CD2F1 mice');
  assert.equal(bound.evidence.radiation_type.quote,method);
  const switched=make([method,'Subsequent tests used cultured cells.',result]);
  assert.equal(switched.organism_name,'');
  assert.equal(switched.radiation_type,'');
});

test('a changed group cannot retain typed results from its old dose or schedule',()=>{
  const [r]=groups('Compound X at 15 mg/kg given 2 h after exposure conferred a DRF of 1.1.');
  const bundle=extractedEvidence(r);
  assert.equal(retainEvidence(bundle,r).outcomes[0].kind,'drf');
  assert.equal(retainEvidence(bundle,{...r,protector_dose:'30 mg/kg'}),null);
  assert.equal(retainEvidence(bundle,{...r,notes:'before exposure'}),null);
  const [unspecified]=groups('Compound X had a DRF of 1.2.');
  assert.equal(retainEvidence(extractedEvidence(unspecified),{...unspecified,protector_dose:'400 mg/kg'}),null);
});
