import test from 'node:test';
import assert from 'node:assert/strict';
import {
  armObject, canonicalDoseText, collapse, containsPhrase, doseSupportedByText, doseUnitSet,
  findModality, fold, includesRadiationUnit, isControlAgent, modalityKey, numbersIn,
  parseArmResponse, parseDoseParts, radiationDoseList, singularizeAgent, splitAgentEntry,
  typedOutcomes,
} from '../src/arm-normalize.js';
import { outcomeLabel } from '../src/experiment-groups.js';

test('normalization helpers fold unicode, decimals and whitespace consistently', () => {
  assert.equal(collapse('  10   µM\t melatonin '), '10 μM melatonin');
  assert.equal(fold('10 µM Melatonin'), '10 um melatonin');
  assert.equal(fold('10 μm Melatonin'), '10 um melatonin');
  assert.deepEqual(numbersIn('DRF 1.53 at 2,5 Gy; 30%'), [1.53, 2.5, 30]);
  assert.deepEqual(numbersIn(''), []);
  assert.equal(containsPhrase('The melatonin group improved.', 'melatonin'), true);
  assert.equal(containsPhrase('Melatonins are not melatonin.', 'melatonin'), true);
  assert.equal(containsPhrase('The word is melatonine.', 'melatonin'), false);
});

test('canonical dose text and unit sets normalize unit spellings', () => {
  assert.equal(canonicalDoseText('250 MICROGRAMS per mL'), '250 ug/ml');
  assert.equal(canonicalDoseText('10 microL/mL'), '10 ul/ml');
  assert.equal(canonicalDoseText('5 micromolar'), '5 um');
  assert.equal(canonicalDoseText('10 mu m'), '10 um');
  assert.equal(canonicalDoseText('200 mg/m(2)'), '200 mg/m2');
  assert.equal(canonicalDoseText('2 millimolar'), '2 mm');
  assert.deepEqual([...doseUnitSet('10 mg/kg b.w./day')], ['mg/kg']);
  assert.deepEqual([...doseUnitSet('200 mug/mL')].sort(), ['ug/ml']);
  assert.equal(includesRadiationUnit('2 Gy'), true);
  assert.equal(includesRadiationUnit('200 cGy'), true);
  assert.equal(includesRadiationUnit('10 mg/kg'), false);
});

test('dose grounding requires matching numbers, compatible units and rejects radiation units', () => {
  const sentence = 'Mice received melatonin at 10 mg/kg before 2 Gy irradiation.';
  assert.equal(doseSupportedByText('10 mg/kg', sentence), true);
  assert.equal(doseSupportedByText('10 mg/kg b.w./day', sentence), true);
  assert.equal(doseSupportedByText('20 mg/kg', sentence), false);
  assert.equal(doseSupportedByText('10 ug/kg', sentence), false);
  assert.equal(doseSupportedByText('2 Gy', sentence), false);
  assert.equal(doseSupportedByText('', sentence), true);
  assert.equal(doseSupportedByText('10 mg/kg', 'Mice received 10 mg/kg of melatonin.'), true);
});

test('agent normalization removes parenthetical doses, descriptors and plus/ampersand separators', () => {
  assert.deepEqual(splitAgentEntry('metformin (0.5 mM)'), ['metformin']);
  assert.deepEqual(splitAgentEntry('Resveratrol (RES)'), ['Resveratrol (RES)']);
  assert.deepEqual(splitAgentEntry('melatonin plus vitamin C'), ['melatonin', 'vitamin C']);
  assert.deepEqual(splitAgentEntry('amifostine & melatonin'), ['amifostine', 'melatonin']);
  assert.deepEqual(splitAgentEntry('amifostine + lycopene'), ['amifostine', 'lycopene']);
  assert.deepEqual(splitAgentEntry('curcumin (50 mg/kg)'), ['curcumin']);
  assert.deepEqual(splitAgentEntry('curcumin (CUR)'), ['curcumin (CUR)']);
  assert.deepEqual(splitAgentEntry('melatonin 10 mg/kg'), ['melatonin']);
  assert.deepEqual(splitAgentEntry('whole grape juice extract prepared from Vitis vinifera'), ['whole grape juice extract']);
  assert.deepEqual(splitAgentEntry(''), []);
  assert.equal(isControlAgent('vehicle'), true);
  assert.equal(isControlAgent('TBI'), true);
  assert.equal(isControlAgent('irradiated control'), true);
  assert.equal(isControlAgent('saline'), true);
  assert.equal(isControlAgent('saline solution'), true);
  assert.equal(isControlAgent('0.9% saline'), true);
  assert.equal(isControlAgent('normal saline'), true);
  assert.equal(isControlAgent('0.9% saline solution'), true);
  assert.equal(isControlAgent('sham'), true);
  assert.equal(isControlAgent('sham-treated'), true);
  assert.equal(isControlAgent('sham-pretreated'), true);
  assert.equal(isControlAgent('sham-operated'), true);
  assert.equal(isControlAgent('vehicle treated'), true);
  assert.equal(isControlAgent('saline plus melatonin'), false);
  assert.equal(isControlAgent('melatonin'), false);
});

test('singularizeAgent keeps acronyms and invariant words but fixes plural common nouns', () => {
  assert.equal(singularizeAgent('whole grape juices'), 'whole grape juice');
  assert.equal(singularizeAgent('Vitis vinifera extracts'), 'Vitis vinifera extract');
  assert.equal(singularizeAgent('BJ fibroblasts'), 'BJ fibroblast');
  assert.equal(singularizeAgent('antibodies'), 'antibody');
  assert.equal(singularizeAgent('NSCs'), 'NSCs');
  assert.equal(singularizeAgent('mice'), 'mice');
  assert.equal(singularizeAgent('species'), 'species');
  assert.equal(singularizeAgent('series'), 'series');
});

test('armObject accepts string agents, clamps fields and rejects empty/non-object arms', () => {
  assert.equal(armObject(null), null);
  assert.equal(armObject([]), null);
  assert.deepEqual(armObject({ agents: ['  '] }).agents, ['']);
  assert.equal(armObject({ agents: [] }), null);
  assert.equal(armObject({ dose: '10 mg/kg' }), null);
  const arm = armObject({ agents: 'melatonin', dose: ' 10   mg/kg ', quote: 'x'.repeat(4000), extra: 'ignored' });
  assert.deepEqual(arm.agents, ['melatonin']);
  assert.equal(arm.dose, '10 mg/kg');
  assert.equal(arm.quote.length, 3000);
  assert.equal('extra' in arm, false);
  assert.deepEqual(Object.keys(arm), ['agents', 'dose', 'organism', 'radiation', 'timing', 'frequency', 'context', 'result', 'quote']);
});

test('parseArmResponse parses valid JSON, flags truncation and salvages complete arms', () => {
  const valid = parseArmResponse(JSON.stringify({ arms: [{ agents: ['melatonin'], dose: '10 mg/kg' }] }), 'stop');
  assert.equal(valid.truncated, false);
  assert.equal(valid.arms.length, 1);
  const flagged = parseArmResponse(JSON.stringify({ arms: [{ agents: ['melatonin'] }] }), 'length');
  assert.equal(flagged.truncated, true);
  assert.equal(flagged.arms.length, 1);
  assert.throws(() => parseArmResponse(JSON.stringify({ substance_name: 'melatonin' }), 'stop'), /arms/);
  assert.throws(() => parseArmResponse('not json', 'stop'), /схеме/);
  const truncated = '{"arms":[{"agents":["melatonin"],"dose":"10 mg/kg","organism":"mice","radiation":"X-ray 2 Gy","timing":"pre","frequency":"","context":"","result":"DRF 1.5","quote":"Melatonin 10 mg/kg."},{"agents":["melatonin"],"dose":"20 mg';
  const salvaged = parseArmResponse(truncated, 'length');
  assert.equal(salvaged.truncated, true);
  assert.equal(salvaged.arms.length, 1);
  assert.equal(salvaged.arms[0].dose, '10 mg/kg');
});

test('parseDoseParts labels shared-unit and semicolon combinations and splits series', () => {
  assert.deepEqual(parseDoseParts('5 + 2.5 mug/mL', ['amifostine', 'lycopene']),
    [{ amount: '5 mug/mL', agent: 'amifostine' }, { amount: '2.5 mug/mL', agent: 'lycopene' }]);
  assert.deepEqual(parseDoseParts('250 mug/mL amifostine; 5 mug/mL lycopene', ['amifostine', 'lycopene']),
    [{ amount: '250 mug/mL', agent: 'amifostine' }, { amount: '5 mug/mL', agent: 'lycopene' }]);
  assert.deepEqual(parseDoseParts('10 and 20 mg/kg', ['melatonin']),
    [{ amount: '10 mg/kg', agent: 'melatonin' }, { amount: '20 mg/kg', agent: '' }]);
  assert.deepEqual(parseDoseParts('10 mg/kg', []), [{ amount: '10 mg/kg', agent: '' }]);
  assert.deepEqual(parseDoseParts('', []), []);
});

test('modality detection resolves written modalities and ignores generic irradiation words', () => {
  assert.equal(findModality('(60)Co gamma rays'), '(60)Co gamma rays');
  assert.equal(modalityKey('(60)Co gamma rays'), 'co60');
  assert.equal(modalityKey('6 MV X-ray'), 'xray');
  assert.equal(modalityKey('X-rays'), 'xray');
  assert.equal(modalityKey('protons'), 'proton');
  assert.equal(modalityKey('GCRsim'), 'gcr');
  assert.equal(modalityKey('Cs-137 gamma'), 'cs137');
  assert.equal(findModality('TBI'), '');
  assert.equal(findModality('total body irradiation'), '');
  assert.equal(modalityKey('TBI'), '');
});

test('radiation dose list extracts series, ranges and dose rates while ignoring LD50 values', () => {
  assert.deepEqual(radiationDoseList('X-ray 2 and 4 Gy').map(x => x.value), ['2 Gy', '4 Gy']);
  assert.deepEqual(radiationDoseList('(60)Co gamma 1, 2, 3 and 4 Gy').map(x => x.value), ['1 Gy', '2 Gy', '3 Gy', '4 Gy']);
  assert.deepEqual(radiationDoseList('proton 1.5 Gy for micronuclei and 8.5 Gy for survival').map(x => x.value), ['1.5 Gy', '8.5 Gy']);
  assert.deepEqual(radiationDoseList('0-500 muM, 4 Gy?').map(x => x.value), ['4 Gy']);
  assert.deepEqual(radiationDoseList('dose of 4-8 Gy and dose rate 80 Gy').map(x => x.value), ['4-8 Gy']);
  assert.deepEqual(radiationDoseList('radiotherapy 60-70 Gy over 5 weeks').map(x => x.value), ['60-70 Gy']);
  assert.deepEqual(radiationDoseList('whole-body gamma 0.35-0.31 Gy/min').map(x => x.value), ['0.35-0.31 Gy/min']);
  assert.deepEqual(radiationDoseList('gamma 0.2 Gy/min').map(x => x.value), ['0.2 Gy/min']);
  assert.deepEqual(radiationDoseList('LD50/30 was 9.35 Gy'), []);
  assert.deepEqual(radiationDoseList('200 cGy').map(x => x.value), ['200 cGy']);
});

test('radiation dose list normalizes between ranges as one dose instead of two', () => {
  assert.deepEqual(radiationDoseList('between 12 Gy and 20 Gy').map(x => x.value), ['12-20 Gy']);
  assert.deepEqual(radiationDoseList('gamma rays between 1.5 Gy and 2.5 Gy').map(x => x.value), ['1.5-2.5 Gy']);
  assert.deepEqual(radiationDoseList('between 200 cGy and 400 cGy').map(x => x.value), ['200-400 cGy']);
});

test('typedOutcomes types factors, lethal doses and DRF50 without duplicates', () => {
  const kinds = list => list.map(o => [o.kind, o.value, o.unit]);
  assert.deepEqual(kinds(typedOutcomes('DRF was 1.53 at 11 Gy.')), [['drf', '1.53', '1']]);
  assert.deepEqual(kinds(typedOutcomes('DMF 1.45; DPF of 1.2; FID was 1.1')), [['dmf', '1.45', '1'], ['dpf', '1.2', '1'], ['fid', '1.1', '1']]);
  assert.deepEqual(kinds(typedOutcomes('LD50 was 90 mg/kg')), [['drug_ld50', '90', 'mg/kg']]);
  assert.deepEqual(kinds(typedOutcomes('LD50/30 was 750 cGy')), [['radiation_ld50', '750', 'cGy']]);
  assert.deepEqual(kinds(typedOutcomes('DRF50 of 6.72 (95% CI 5.1-8.2)')), [['drf50', '6.72', '1']]);
  assert.deepEqual(kinds(typedOutcomes('DRF50 was 3.84 ± 0.2')), [['drf50', '3.84', '1']]);
  assert.deepEqual(kinds(typedOutcomes('DRF 1.07 and DRF 1.07')), [['drf', '1.07', '1']]);
  assert.equal(outcomeLabel('drf50'), 'DRF50');
  assert.equal(outcomeLabel('drf'), 'DRF');
});
