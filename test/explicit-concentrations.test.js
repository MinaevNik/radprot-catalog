import { test } from 'node:test';
import assert from 'node:assert/strict';
import { supplementConcentrationDrafts } from '../src/explicit-concentrations.js';

const reference='https://pubmed.ncbi.nlm.nih.gov/99999999/';
const method='Lymphocytes were incubated with Example at various concentrations (5, 10, and 20 muM) for two hours.';
const treatment=source=>supplementConcentrationDrafts([],source,reference);

test('adds explicitly enumerated concentrations and preserves a prior draft and its evidence',()=>{
  const previous={substance_name:'Example',protector_dose:'20 µM',outcomes:[{kind:'drf',value:'1.2'}]};
  // Method and exposure are also accepted when joined by an explicit connective.
  const inline=method.slice(0,-1)+' and then exposed to X-rays at a dose of 2 Gy.';
  const rows=supplementConcentrationDrafts([previous],inline,reference);
  assert.strictEqual(rows[0],previous);
  assert.deepEqual(rows.slice(1).map(x=>x.protector_dose),['5 muM','10 muM']);
  assert(rows.slice(1).every(x=>x.outcomes.length===0&&x.conditions.some(c=>c.kind==='schedule'&&c.value==='for two hours')));
});

test('joins adjacent exposure of the same sample with a literal citation',()=>{
  const source=method+' The whole blood was exposed to X-ray at dose 1.5 Gy.';
  const rows=treatment(source);
  assert.equal(rows.length,3);
  assert(rows.every(x=>x.conditions[0].value==='1.5 Gy'&&source.includes(x.conditions[0].quote)));
});

test('rejects separate or ambiguous exposure and multiple compounds',()=>{
  assert.deepEqual(treatment(method+' Other groups were exposed to 2 Gy.'),[]);
  assert.deepEqual(treatment(method+' The cells were irradiated at 2 and 4 Gy.'),[]);
  assert.deepEqual(treatment(method+' The cells were irradiated at 2 Gy and 4 Gy.'),[]);
  assert.deepEqual(treatment(method+' The cells were irradiated at 2 Gy/min.'),[]);
  assert.deepEqual(treatment(method.replace('with Example','with Example and Comparator')+' The cells were irradiated at 2 Gy.'),[]);
});
