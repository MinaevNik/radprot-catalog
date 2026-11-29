import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readAmounts,confirmedDose} from '../src/dose-notation.js';
import {explicitTreatmentArms,reconcileArms,sourceSentences} from '../src/treatment-arms.js';
import {groundedSubmission,groupedDrafts,extractSubmissionFromUrl} from '../src/ollama.js';
import {extractedEvidence,retainEvidence,readEvidence,signEvidence} from '../src/field-evidence.js';

const papers=JSON.parse(readFileSync(new URL('../research/regimens/articles.json',import.meta.url)));
const ref='https://pubmed.ncbi.nlm.nih.gov/123/';
const sample=(id,names)=>explicitTreatmentArms(papers[id].reference,sourceSentences(papers[id].abstract),names);
const base={substance_name:'melatonin',organism_name:'mice',radiation_type:'',protector_dose:'0.1mg/kg',fid:null,ld50_mgkg:null,condition:1,evidence:{substance_name:1,protector_dose:1}};
test('PMID 21782731: daily mass-normalized dose is preserved in both extraction paths',()=>{
  const q='Pre-treatment with melatonin (0.1mg/kg b.w./day) for 15 consecutive days reduced mortality after irradiation in mice.';
  const d=groundedSubmission(base,[q],ref);
  assert.equal(d.protector_dose,'0.1mg/kg b.w./day');
  const [r]=reconcileArms([],groupedDrafts(d,[q]),[q],['melatonin']);
  assert.equal(r.evidence.protector_dose.quote,q);
  assert.equal(r.protector_dose,d.protector_dose);
  assert.ok(r.conditions.some(c=>c.value==='for 15 consecutive days'));
});
test('concentration, unknown denominator, abbreviated administration, units and radiation thresholds',()=>{
  for(const raw of ['20 мкМ','10 mM','1.5 µmol/L','5 мг/кг/сутки','5 mg kg(-1) day(-1)','3 mug/mL','200 mg/m(2)']){
    const [a]=readAmounts(raw);assert.equal(a.raw,raw);assert.equal(a.review,false);
  }
  const unknown='5 mg/kg/matrix';const q='Mice received melatonin at '+unknown+' before irradiation.';
  const r=groundedSubmission({...base,protector_dose:'5 mg/kg'},[q],ref);assert.equal(r.protector_dose,unknown);assert.equal(r.review[0].quote,q);
  assert.ok(readEvidence(signEvidence(extractedEvidence(r))).review.length);
  for(const v of ['4 Gy','200 cGy','1–5 mM','50 mg/kg ± 5','1e-4 mg/kg'])assert.deepEqual(readAmounts(v),[]);
  assert.equal(confirmedDose('50 mg/kg','The drug LD50 was 50 mg/kg.'),null);
  assert.equal(sourceSentences('Controls vs. 20 treated mice. A second group.').length,2);
});
test('separate doses and explicitly assigned mixture preserve their component labels and evidence',()=>{
  const rows=sample('27493911',['selenium','vitamin-E']);
  assert.deepEqual(rows.map(r=>r.protector_dose),['800IU','100mg','selenium — 400IU + vitamin-E — 50mg']);
  assert.deepEqual(rows[2].conditions.filter(c=>c.kind==='component_dose').map(c=>c.value),['selenium — 400IU','vitamin-E — 50mg']);
  for(const r of rows){assert.ok(r.evidence.protector_dose.quote.includes('respectively'));assert.ok(r.conditions.some(c=>c.kind==='radiation_dose'&&c.value==='200cGy'));}
  assert.equal(retainEvidence(extractedEvidence(rows[2]),{...rows[2],protector_dose:'800IU'}),null);
});
test('paired concentration-specific DMF stays out of FID; an incomplete or control list supplies no result',()=>{
  const names=['metformin'];const rows=sample('27692296',names);
  assert.deepEqual(rows.map(r=>[r.protector_dose,r.outcomes.map(o=>[o.kind,o.value]),r.fid]),[['10 muM',[['dmf','1.35']],null],['50 muM',[['dmf','1.42']],null]]);
  const q='Human lymphocytes were treated with metformin at concentrations 10 and 50muM and irradiated with X-rays.';
  for(const finding of ['DMF 1.3 was observed for 10 and 50muM metformin, respectively.',
    'DMF 1.3 and 1.4 were observed for 10 and 50muM metformin in controls, respectively.',
    'DMF 1.3 and 1.4 were observed for 10 and 50muM metformin in mice, respectively.']){
    assert.equal(explicitTreatmentArms(ref,[q,finding],names).flatMap(r=>r.outcomes).length,0);
  }
});
test('reported alternatives do not imply an unreported factorial design',()=>{
  const r=sample('39126544',['copper chlorophyllin','trolox','indralin']);
  assert.equal(r.length,6);assert.ok(r.every(x=>!x.conditions.some(c=>c.kind==='radiation_dose')&&x.review?.length));
  const simple='Mice were treated with melatonin at 2 mg/kg and irradiated at 2 or 4 Gy.';
  assert.deepEqual(explicitTreatmentArms(ref,[simple],['melatonin']).map(x=>x.conditions.find(c=>c.kind==='radiation_dose').value),['2 Gy','4 Gy']);
  const t='Mice were given melatonin at 2 mg/kg 1 or 24 h before irradiation.';
  assert.deepEqual(explicitTreatmentArms(ref,[t],['melatonin']).map(x=>x.conditions.find(c=>c.kind==='schedule').value),['1 h before irradiation','24 h before irradiation']);
});
test('negative and positive observations stay with their specified dose, not with controls or a different model',()=>{
  const s=['Human lymphocytes were treated with melatonin at concentrations 5 and 10 µM and irradiated with X-rays.',
    'At 5 µM melatonin did not reduce radiation damage.','At 10 µM melatonin significantly reduced radiation damage.',
    'At 10 µM melatonin significantly increased survival in rats.','The vehicle control showed no protection at 10 µM.'];
  const rows=explicitTreatmentArms(ref,s,['melatonin']);
  assert.deepEqual(rows.map(r=>r.conditions.filter(c=>c.kind==='finding').map(c=>c.quote)),[[s[1]],[s[2]]]);
});
test('ambiguous dose keeps the original passage for review and never takes a range endpoint',()=>{
  const q='Mice were given melatonin at 1–5 mg/kg before irradiation.';
  const [r]=explicitTreatmentArms(ref,[q],['melatonin']);
  assert.equal(r.protector_dose,'');assert.equal(r.review[0].quote,q);
});
test('source-assigned interventions survive an incomplete Ollama roster on the normal entry point',async t=>{
  const id='16832970';const {reference,abstract}=papers[id];
  const old=process.env.OLLAMA_ENABLED;process.env.OLLAMA_ENABLED='true';
  t.after(()=>{if(old===undefined)delete process.env.OLLAMA_ENABLED;else process.env.OLLAMA_ENABLED=old;});
  const parsed={...base,agents:[],substance_name:'absent',organism_name:'',condition:0,protector_dose:'',half_life_hours:null,clearance:'',evidence:{}};
  for(const field of ['substance_name','organism_name','radiation_type','protector_dose','fid','ld50_mgkg','half_life_hours','clearance'])parsed.evidence[field]=0;
  t.mock.method(globalThis,'fetch',async u=>{
    if(new URL(u).hostname==='eutils.ncbi.nlm.nih.gov')return new Response('PMID- '+id+'\nAB  - '+abstract+'\n',{headers:{'content-type':'text/plain'}});
    assert.equal(new URL(u).pathname,'/api/generate');
    return Response.json({response:JSON.stringify(parsed)});
  });
  const rows=await extractSubmissionFromUrl(reference,{multiple:true});
  assert.deepEqual(rows.map(r=>r.substance_name),['amifostine','melatonin','amifostine + melatonin']);
  assert.ok(rows.every(r=>!r.protector_dose&&r.conditions.some(c=>c.kind==='schedule')&&r.reference===reference));
});
test('an analytical constituent cannot displace the administered extract, and sequential doses are not parallel arms',()=>{
  const rows=sample('26278267',['chlorogenic acid']);
  assert.deepEqual(rows.map(r=>[r.substance_name,r.protector_dose]),[10,50,100,200].map(n=>['MCS',n+' mug/mL']));
  const q='Irradiated mice received melatonin at 1 and 2 mg/kg sequentially.';
  assert.deepEqual(explicitTreatmentArms(ref,[q],['melatonin']),[]);
  assert.equal(readAmounts('5 mg/kg/kg')[0].review,true);
});
test('exposure magnitude and irradiation geometry cannot fill the radiation modality field',()=>{
  for(const proposed of ['4.0-8.0 Gy','200 cGy','total body irradiation','thoracic irradiation']){
    const q='Mice received melatonin before '+proposed+'.';
    const d=groundedSubmission({...base,protector_dose:'',radiation_type:proposed,evidence:{...base.evidence,radiation_type:1}},[q],ref);
    assert.equal(d.radiation_type,'');assert.equal(d.evidence.radiation_type,undefined);
  }
});
test('source-labelled factors and drug and radiation lethal dose use different types',()=>{
  const mk=q=>{const d=groundedSubmission({...base,protector_dose:'',condition:1},[q],ref);return groupedDrafts(d,[q])[0];};
  for(const [claim,kind,value,unit] of [['dose reduction factor (DRF) = 1.4','drf','1.4','1'],['FID was 1.2','fid','1.2','1'],['DPF of 1.1','dpf','1.1','1'],['LD(50/30) was 750 cGy','radiation_ld50','750','cGy'],['LD50 was 90 mg/kg','drug_ld50','90','mg/kg']]){
    const q='For melatonin the '+claim+'.';const r=mk(q);assert.deepEqual(r.outcomes.map(o=>[o.kind,o.value,o.unit,o.quote]),[[kind,value,unit,q]]);
    if(kind!=='drug_ld50')assert.equal(r.ld50_mgkg,null);
    if(kind!=='fid')assert.equal(r.fid,null);
  }
  const q='For melatonin the LD50 was 90 mg/kg b.w./day.';
  const d=groundedSubmission({...base,ld50_mgkg:90,protector_dose:'',evidence:{...base.evidence,ld50_mgkg:1}},[q],ref);
  assert.equal(d.ld50_mgkg,null);assert.deepEqual(mk(q).outcomes??[],[]);
});
