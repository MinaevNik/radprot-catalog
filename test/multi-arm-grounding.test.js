import test from 'node:test';
import assert from 'node:assert/strict';
import {
  armExtractionPrompt, armRepetitionRetryPrompt, completeCombinationArms, expandCollectiveCombinationArms,
  groundedArms,
} from '../src/multi-arm.js';
import { outcomeLabel } from '../src/experiment-groups.js';

const ref = 'https://pubmed.ncbi.nlm.nih.gov/123/';
const scheduleValues = row => row.conditions.filter(c => c.kind === 'schedule').map(c => c.value);
const radiationDoses = row => row.conditions.filter(c => c.kind === 'radiation_dose').map(c => c.value);
const findings = row => row.conditions.filter(c => c.kind === 'finding').map(c => c.value);
const componentDoses = row => row.conditions.filter(c => c.kind === 'component_dose').map(c => c.value);

test('a single arm grounds every field and keeps verbatim supporting quotes', () => {
  const source = 'Male C57BL/6 mice received amifostine at 200 mg/kg 30 min before whole-body gamma irradiation at 7 Gy. Amifostine increased 30-day survival to 80%.';
  const [row, ...rest] = groundedArms([{
    agents: ['amifostine'], dose: '200 mg/kg', organism: 'mice', radiation: 'gamma 7 Gy',
    timing: '30 min before', frequency: '', context: '', result: 'survival to 80%', quote: source,
  }], source, ref);
  assert.equal(rest.length, 0);
  assert.equal(row.reference, ref);
  assert.equal(row.substance_name, 'amifostine');
  assert.equal(row.protector_dose, '200 mg/kg');
  assert.equal(row.organism_name, 'mice');
  assert.equal(row.radiation_type, 'gamma irradiation');
  assert.deepEqual(scheduleValues(row), ['30 min before']);
  assert.deepEqual(radiationDoses(row), ['7 Gy']);
  assert.deepEqual(findings(row), ['survival to 80%']);
  assert.ok(row.evidence.substance_name.quote.includes('Amifostine'));
  assert.equal(row.evidence.protector_dose.quote, source.split('. ')[0] + '.');
  assert.ok(row.evidence.protector_dose.quote.includes('200 mg/kg'));
  assert.equal(row.evidence.organism_name.value, 'mice');
  assert.equal(row.fid, null);
  assert.equal(row.ld50_mgkg, null);
});

test('full name with abbreviation is preserved and abbreviation-only arms resolve to the source', () => {
  const source = 'Vitis vinifera extract (VVE) at 10 mg/kg protected mice from 6 Gy X-rays. VVE reduced mortality.';
  const [row] = groundedArms([{
    agents: ['Vitis vinifera extract (VVE)'], dose: '10 mg/kg', organism: 'mice', radiation: 'X-ray 6 Gy',
    timing: '', frequency: '', context: '', result: 'protected mice', quote: source,
  }], source, ref);
  assert.equal(row.substance_name, 'Vitis vinifera extract (VVE)');
  assert.equal(row.protector_dose, '10 mg/kg');
  assert.deepEqual(radiationDoses(row), ['6 Gy']);
  assert.ok(row.conditions.some(c => c.kind === 'radiation_dose' && c.quote.includes('6 Gy')));
});

test('plural agent names normalize to singular display names and dose series split into rows', () => {
  const source = 'Whole grape juices at 10 and 20 microL/mL were tested in HepG2 cells exposed to 2 Gy X-rays.';
  const rows = groundedArms([{
    agents: ['whole grape juices'], dose: '10 and 20 microL/mL', organism: 'HepG2 cells', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: '', quote: source,
  }], source, ref);
  assert.deepEqual(rows.map(r => [r.substance_name, r.protector_dose]), [
    ['Whole grape juice', '10 microL/mL'],
    ['Whole grape juice', '20 microL/mL'],
  ]);
  for (const row of rows) assert.deepEqual(radiationDoses(row), ['2 Gy']);
});

test('a dose list grounded from the primary sentence also expands into separate dose arms', () => {
  const source = 'Mice received melatonin at 10 and 20 mg/kg before 2 Gy X-ray irradiation.';
  const rows = groundedArms([{
    agents: ['melatonin'], dose: '', organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: '', quote: source,
  }], source, ref);
  assert.deepEqual(rows.map(r => r.protector_dose).sort(), ['10 mg/kg', '20 mg/kg']);
  assert.ok(rows.every(r => r.evidence.protector_dose.quote === source));
});

test('combination arms keep labelled component doses and component_dose conditions', () => {
  const source1 = 'Mice were treated with amifostine (250 mug/mL) and lycopene (5 mug/mL) before 2 Gy gamma irradiation.';
  const [labelled] = groundedArms([{
    agents: ['amifostine + lycopene'], dose: '250 mug/mL amifostine; 5 mug/mL lycopene', organism: 'mice',
    radiation: 'gamma 2 Gy', timing: '', frequency: '', context: 'combination', result: '', quote: source1,
  }], source1, ref);
  assert.equal(labelled.substance_name, 'amifostine + lycopene');
  assert.equal(labelled.protector_dose, 'amifostine — 250 mug/mL + lycopene — 5 mug/mL');
  assert.deepEqual(componentDoses(labelled), ['amifostine — 250 mug/mL', 'lycopene — 5 mug/mL']);
  assert.ok(labelled.conditions.filter(c => c.kind === 'component_dose').every(c => c.quote === source1));

  const source2 = 'Mice received amifostine and lycopene at 5 + 2.5 mug/mL before X-ray 2 Gy.';
  const [shared] = groundedArms([{
    agents: ['amifostine + lycopene'], dose: '5 + 2.5 mug/mL', organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: '', quote: source2,
  }], source2, ref);
  assert.equal(shared.substance_name, 'amifostine + lycopene');
  assert.equal(shared.protector_dose, 'amifostine — 5 mug/mL + lycopene — 2.5 mug/mL');
  assert.deepEqual(componentDoses(shared), ['amifostine — 5 mug/mL', 'lycopene — 2.5 mug/mL']);
});

test('radiation dose series and shared-unit timing series expand factorially and keep plan metadata', () => {
  const source = 'Human blood lymphocytes were treated with melatonin at 10 muM and irradiated with 6 MV X-ray at 1, 2 and 3 Gy. Cells were assayed 1, 2 and 3 hours after administration.';
  const rows = groundedArms([{
    agents: ['melatonin'], dose: '10 muM', organism: 'lymphocytes', radiation: '6 MV X-ray 1, 2 and 3 Gy',
    timing: '1, 2 and 3 hours after administration', frequency: '', context: '', result: '', quote: source,
  }], source, ref);
  assert.equal(rows.length, 9);
  const combos = rows.map(r => radiationDoses(r)[0] + '|' + scheduleValues(r)[0]);
  assert.equal(new Set(combos).size, 9);
  for (const dose of ['1 Gy', '2 Gy', '3 Gy']) {
    for (const time of ['1 hours after administration', '2 hours after administration', '3 hours after administration']) {
      assert.ok(combos.includes(dose + '|' + time), dose + ' ' + time);
    }
  }
  for (const row of rows) {
    assert.equal(row.radiation_type, '6 MV X-ray');
    assert.equal(row.protector_dose, '10 muM');
    assert.equal(row.evidence.protector_dose.quote, source.split('. ')[0] + '.');
  }
});

test('radiation-only text and control agents are excluded or kept out of radiation modality', () => {
  const source = 'Mice received melatonin 10 mg/kg before total body irradiation. Vehicle-treated mice received melatonin 10 mg/kg before total body irradiation.';
  const rows = groundedArms([
    { agents: ['vehicle'], dose: '', organism: 'mice', radiation: '', timing: '', frequency: '', context: '', result: '', quote: source },
    { agents: ['melatonin', 'untreated'], dose: '10 mg/kg', organism: 'mice', radiation: 'total body irradiation',
      timing: '', frequency: '', context: '', result: '', quote: source },
  ], source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].substance_name, 'melatonin');
  assert.equal(rows[0].radiation_type, '');
  assert.equal(radiationDoses(rows[0]).length, 0);
  assert.match(rows[0].notes, /total body irradiation/);
});

test('a radiation dose suggested as a substance dose is cleared with a review note', () => {
  const source = 'Mice received melatonin before 2 Gy X-ray irradiation.';
  const [row] = groundedArms([{
    agents: ['melatonin'], dose: '2 Gy', organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: '', quote: source,
  }], source, ref);
  assert.equal(row.protector_dose, '');
  assert.ok(row.review.some(item => /дозу облучения/.test(item.message)));
});

test('an unsupported substance dose is dropped with a review note', () => {
  const source = 'Mice received melatonin before 2 Gy X-ray irradiation.';
  const [row] = groundedArms([{
    agents: ['melatonin'], dose: '50 mg/kg', organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: '', quote: source,
  }], source, ref);
  assert.equal(row.protector_dose, '');
  assert.ok(row.review.some(item => /не подтверждена/.test(item.message)));
  assert.equal(row.evidence.protector_dose, undefined);
});

test('negative results ground to a pronoun-led continuation of the agent sentence', () => {
  const s1 = 'T1023 at 75 mg/kg significantly increased survival after lethal total body irradiation.';
  const s2 = 'Its radioprotective effect was not observed when administered in vitro and in the first 4 h after irradiation.';
  const rows = groundedArms([{
    agents: ['T1023'], dose: '', organism: '', radiation: '', timing: '', frequency: '', context: 'in vitro',
    result: 'not observed in vitro', quote: s2,
  }, {
    agents: ['T1023'], dose: '75 mg/kg', organism: 'mice', radiation: '', timing: '', frequency: '', context: '',
    result: 'increased survival', quote: s1,
  }], [s1, s2], ref);
  assert.equal(rows.length, 2);
  const negative = rows.find(row => row.protector_dose === '');
  const positive = rows.find(row => row.protector_dose === '75 mg/kg');
  assert.ok(negative, 'expected a dose-less negative arm');
  assert.ok(positive, 'expected the 75 mg/kg positive arm');
  assert.equal(findings(negative)[0], 'not observed in vitro');
  assert.equal(negative.conditions.find(c => c.kind === 'finding').quote, s2);
  assert.equal(findings(positive)[0], 'increased survival');
  assert.equal(positive.conditions.find(c => c.kind === 'finding').quote, s1);
});

test('duplicate arms and same-condition endpoint statements merge into one row with all findings and outcomes', () => {
  const s1 = 'Melatonin at 10 mg/kg reduced mortality by 40% after 6 Gy X-ray irradiation.';
  const s2 = 'For melatonin at 10 mg/kg the DRF was 1.5.';
  const duplicate = {
    agents: ['melatonin'], dose: '10 mg/kg', organism: '', radiation: 'X-ray 6 Gy',
    timing: '', frequency: '', context: '', result: 'reduced mortality by 40%', quote: s1,
  };
  const drfArm = {
    agents: ['melatonin'], dose: '10 mg/kg', organism: '', radiation: 'X-ray 6 Gy',
    timing: '', frequency: '', context: '', result: 'DRF was 1.5', quote: s2,
  };
  const rows = groundedArms([duplicate, { ...duplicate }, drfArm], [s1, s2], ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].outcomes.filter(o => o.kind === 'drf').length, 1);
  assert.ok(findings(rows[0]).includes('reduced mortality by 40%'));
  assert.ok(findings(rows[0]).includes('DRF was 1.5'));
  const quotes = rows[0].conditions.filter(c => c.kind === 'finding').map(c => c.quote);
  assert.ok(quotes.includes(s1));
  assert.ok(quotes.includes(s2));
});

test('truncated model replies attach a review warning to every row', () => {
  const source = 'Mice received melatonin 10 mg/kg before 2 Gy X-ray irradiation.';
  const rows = groundedArms([{
    agents: ['melatonin'], dose: '10 mg/kg', organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: '', quote: source,
  }], source, ref, { truncated: true });
  assert.equal(rows.length, 1);
  assert.ok(rows[0].review.some(item => /обрезан/.test(item.message)));
});

test('agent aliases merge full names, abbreviations and production variants into one canonical name', () => {
  const vitaminSource = 'Mice received vitamin E (alpha-tocopherol) at 100 IU/kg before 6 Gy gamma irradiation. Vitamin E improved survival.';
  const [vitamin] = groundedArms([{
    agents: ['vitamin E', 'alpha-tocopherol'], dose: '100 IU/kg', organism: 'mice', radiation: 'gamma 6 Gy',
    timing: '', frequency: '', context: '', result: 'improved survival', quote: 'Vitamin E improved survival.',
  }], vitaminSource, ref);
  assert.equal(vitamin.substance_name, 'vitamin E');

  const rrxSource = 'Mice received RRx-001 (1-bromoacetyl-3,3-dinitroazetidine) at 10 mg/kg 24 h before 9.35 Gy gamma irradiation. RRx-001 reduced mortality.';
  const [rrx] = groundedArms([{
    agents: ['RRx-001', '1-bromoacetyl-3,3-dinitroazetidine'], dose: '10 mg/kg', organism: 'mice', radiation: 'gamma 9.35 Gy',
    timing: '24 h before', frequency: '', context: '', result: 'reduced mortality', quote: 'RRx-001 reduced mortality.',
  }], rrxSource, ref);
  assert.equal(rrx.substance_name, 'RRx-001');

  const grapeSource = 'Whole grape juices manufactured from conventional or organic production systems at 10 microL/mL protected MCR-5 cells from I-131. Whole grape juice protected non-tumor cells.';
  const [grape] = groundedArms([{
    agents: ['grape juice (conventional)', 'grape juice (organic)'], dose: '10 microL/mL', organism: 'MCR-5 cells', radiation: 'I-131',
    timing: '', frequency: '', context: '', result: 'protected non-tumor cells', quote: 'Whole grape juice protected non-tumor cells.',
  }], grapeSource, ref);
  assert.equal(grape.substance_name, 'Whole grape juice');
});

test('a protein and its mutant remain separate agents and everyday combination agents are not merged by parenthetical clauses', () => {
  const source = 'Peroxiredoxin 6 (Prdx6) and its mutant S32A at 10 ug/mL were tested before 4 Gy X-ray. Prdx6 protected cells, while S32A did not protect.';
  const rows = groundedArms([{
    agents: ['Prdx6'], dose: '10 ug/mL', organism: 'cells', radiation: 'X-ray 4 Gy',
    timing: '', frequency: '', context: '', result: 'protected cells', quote: 'Prdx6 protected cells, while S32A did not protect.',
  }, {
    agents: ['S32A'], dose: '10 ug/mL', organism: 'cells', radiation: 'X-ray 4 Gy',
    timing: '', frequency: '', context: '', result: 'did not protect', quote: 'Prdx6 protected cells, while S32A did not protect.',
  }], source, ref);
  assert.deepEqual(rows.map(row => row.substance_name).sort(), ['Prdx6', 'S32A']);

  const comboSource = 'Volunteers ingested melatonin and vitamin C (separately and combined). Blood samples collected 1 hour after melatonin and vitamin C (separately and combined) ingestion were irradiated with 200 cGy of 6 MV x-ray.';
  const [combo] = groundedArms([{
    agents: ['melatonin', 'vitamin C'], dose: '', organism: 'human lymphocytes', radiation: '6 MV x-ray 200 cGy',
    timing: '1 hour after ingestion', frequency: '', context: 'combination', result: '', quote: 'Blood samples collected 1 hour after melatonin and vitamin C (separately and combined) ingestion were irradiated with 200 cGy of 6 MV x-ray.',
  }], comboSource, ref);
  assert.equal(combo.substance_name, 'melatonin + vitamin C');
});

test('dose notation m(2) is normalized to m2 and radiation ranges stay intact', () => {
  const source = 'Patients received amifostine 200 mg/m(2) IV before standard radiotherapy 60-70 Gy. Amifostine reduced xerostomia.';
  const [row] = groundedArms([{
    agents: ['amifostine'], dose: '200 mg/m(2)', organism: 'patients', radiation: 'radiotherapy 60-70 Gy',
    timing: '', frequency: '', context: '', result: 'reduced xerostomia', quote: 'Amifostine reduced xerostomia.',
  }], source, ref);
  assert.equal(row.protector_dose, '200 mg/m2');
  assert.deepEqual(radiationDoses(row), ['60-70 Gy']);
  assert.match(row.notes, /60-70 Gy/);
});

test('a verbatim quoted sentence can ground a dose even when it names a single agent or combined drug generically', () => {
  const s1 = 'RESULSTS: MTT results showed that the groups treated with either resveratrol or crocin at concentrations of 5 to 4800 microM had no significant reduction in cell viability.';
  const s2 = 'The most significant reduction occurred in those treated with a single agent at the concentration of 100 microM and a combined drug at the concentration of 50 microM.';
  const source = `${s1} ${s2}`;
  const rows = groundedArms([{
    agents: ['resveratrol'], dose: '100 microM', organism: 'human peripheral blood lymphocytes', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: 'single agent', result: 'significant reduction', quote: s2,
  }, {
    agents: ['resveratrol', 'crocin'], dose: '50 microM', organism: 'human peripheral blood lymphocytes', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: 'combination', result: 'significant reduction', quote: s2,
  }], source, ref);
  assert.deepEqual(rows.map(row => [row.substance_name, row.protector_dose]), [
    ['resveratrol', '100 microM'],
    ['crocin + resveratrol', '50 microM'],
  ].map(([name, dose], index) => [index === 0 ? 'resveratrol' : rows[1].substance_name, dose]));
  assert.ok(rows.every(row => row.evidence.protector_dose.quote === s2));
});

test('source time-point series expand single-timepoint arms with additional unreported timepoints', () => {
  const s1 = 'Peripheral blood samples were collected from each group before, and 1, 2 and 3 hours after melatonin and vitamin C administration (separately and combined).';
  const s2 = 'The blood samples were then irradiated with 200 cGy of 6 MV x-ray.';
  const s3 = 'The samples collected 1 hour after melatonin ingestion exhibited a significant decrease in micronuclei.';
  const source = `${s1} ${s2} ${s3}`;
  const rows = groundedArms([{
    agents: ['melatonin'], dose: '', organism: 'human blood lymphocytes', radiation: '6 MV x-ray 200 cGy',
    timing: '1 hour after ingestion', frequency: '', context: 'in vitro', result: 'significant decrease in micronuclei', quote: s3,
  }], source, ref);
  assert.equal(rows.length, 3);
  const times = rows.map(row => scheduleValues(row).find(value => /hour/.test(value))).sort();
  assert.deepEqual(times, ['1 hour after ingestion', '2 hours after ingestion', '3 hours after ingestion']);
  const later = rows.filter(row => !/^1\b/.test(scheduleValues(row).find(value => /hour/.test(value))));
  for (const row of later) {
    assert.equal(findings(row).length, 0);
    assert.equal(row.conditions.find(c => c.kind === 'treatment').quote, s1);
  }
});

test('context markers keep distinct TBI and tumor-model arms while still collapsing endpoint duplicates', () => {
  const s1 = 'In the accidental total body irradiation (TBI) mice model, tFNAs@AMF pretreated mice were protected from lethal radiation.';
  const s2 = 'In the radiotherapy model of Lewis lung cancer, tFNAs@AMF protected normal organs while maintaining tumor control.';
  const rows = groundedArms([{
    agents: ['tFNAs@AMF'], dose: '', organism: 'mice', radiation: 'accidental total body irradiation (TBI)',
    timing: 'pretreatment', frequency: 'single dose', context: 'multi-organ radioprotection; lethal radiation',
    result: 'protected mice from lethal radiation', quote: s1,
  }, {
    agents: ['tFNAs@AMF'], dose: '', organism: 'mice', radiation: 'radiotherapy model of Lewis lung cancer',
    timing: 'pretreatment', frequency: 'single dose', context: 'selective radioprotection of normal organs; tumor control',
    result: 'protected normal organs', quote: s2,
  }], `${s1} ${s2}`, ref);
  assert.equal(rows.length, 2);
});

test('an extract noun suffix resolves to a source-defined abbreviation alias', () => {
  const source = 'Lycium barbarum pills (LBP) reduced radiation damage. The LBP extract at 10 g/kg protected Balb/c mice from 5.5 Gy X-ray.';
  const rows = groundedArms([{
    agents: ['Lycium barbarum pills extract'], dose: '10 g/kg', organism: 'Balb/c mice', radiation: 'X-ray 5.5 Gy',
    timing: '', frequency: '', context: '', result: 'protected Balb/c mice',
    quote: 'The LBP extract at 10 g/kg protected Balb/c mice from 5.5 Gy X-ray.',
  }], source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].substance_name, 'Lycium barbarum pills (LBP)');
  assert.equal(rows[0].protector_dose, '10 g/kg');
});

test('plural production variants resolve to the whole grape juice agent from the source', () => {
  const source = 'Whole grape juices from conventional or organic production systems at 10 microL/mL protected MCR-5 cells from I-131.';
  const arms = ['whole grape juice (conventional)', 'whole grape juice (organic)'].map(agent => ({
    agents: [agent], dose: '10 microL/mL', organism: 'MCR-5 cells', radiation: 'I-131',
    timing: '', frequency: '', context: 'protected', result: 'protected MCR-5 cells', quote: source,
  }));
  const rows = groundedArms(arms, source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].substance_name.toLowerCase(), 'whole grape juice');
  assert.equal(rows[0].protector_dose, '10 microL/mL');
});

test('a viability-screening range arm is dropped when the same agent also has a named effective dose', () => {
  const s1 = 'The MTT assay showed that resveratrol at 5 to 4800 microM had no significant reduction in cell viability after 2 Gy X-rays.';
  const s2 = 'The most significant reduction occurred at a single agent concentration of 100 microM in irradiated lymphocytes.';
  const source = s1 + ' ' + s2;
  const rangeArm = {
    agents: ['resveratrol'], dose: '5-4800 microM', organism: 'lymphocytes', radiation: 'X-rays 2 Gy',
    timing: '', frequency: '', context: 'in vitro; concentration range',
    result: 'no significant reduction in cell viability', quote: s1,
  };
  const namedArm = {
    agents: ['resveratrol'], dose: '100 microM', organism: 'lymphocytes', radiation: 'X-rays 2 Gy',
    timing: '', frequency: '', context: 'in vitro; single agent',
    result: 'significant reduction', quote: s2,
  };
  const rows = groundedArms([rangeArm, namedArm], source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].protector_dose, '100 microM');
  const kept = groundedArms([rangeArm], source, ref);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].protector_dose, '5-4800 microM');
});

test('a named dose can be grounded from the quoted following sentence when the primary sentence lacks it', () => {
  const s1 = 'The cytogenetic analysis of irradiated lymphocytes with 2 Gy X-rays revealed a reduction in the frequency of dicentric chromosomes in all treated groups in contrast with the control group.';
  const s2 = 'The most significant reduction occurred in those treated with a single agent at the concentration of 100 microM and a combined drug at the concentration of 50 microM.';
  const source = 'Resveratrol and crocin at concentrations of 5 to 4800 microM had no significant reduction in cell viability after 2 Gy X-rays. ' + s1 + ' ' + s2;
  const rows = groundedArms([{
    agents: ['resveratrol'], dose: '100 microM', organism: 'human lymphocytes', radiation: 'X-rays 2 Gy',
    timing: '', frequency: '', context: 'single agent',
    result: 'reduction in the frequency of dicentric chromosomes',
    quote: s1 + ' The most significant reduction occurred in those treated with a single agent at the concentration of 100 microM',
  }], source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].protector_dose, '100 microM');
  assert.equal(rows[0].evidence.protector_dose.quote, s2);
});

test('generic species and specific cell organism arms merge into one grounded row', () => {
  const source = 'Lip-CUR was tested on human lymphocytes and skin cells against X-irradiation. Lip-CUR was the lowest effect liposome.';
  const arms = [
    { agents: ['Lip-CUR'], dose: '', organism: 'human', radiation: 'X-irradiation', timing: '', frequency: '', context: 'in vitro', result: 'lowest effect', quote: source },
    { agents: ['Lip-CUR'], dose: '', organism: 'skin cells', radiation: 'X-irradiation', timing: '', frequency: '', context: 'in vitro', result: '', quote: source },
  ];
  const rows = groundedArms(arms, source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].organism_name, 'skin cells');
});

test('typed factor and lethal-dose results populate scalar fields and outcomes', () => {
  const fidSource = 'For melatonin the FID was 1.2 and LD50 was 90 mg/kg after 2 Gy X-ray irradiation.';
  const [fidRow] = groundedArms([{
    agents: ['melatonin'], dose: '', organism: '', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: 'FID was 1.2 and LD50 was 90 mg/kg', quote: fidSource,
  }], fidSource, ref);
  assert.equal(fidRow.fid, 1.2);
  assert.equal(fidRow.ld50_mgkg, 90);
  assert.deepEqual(fidRow.outcomes.map(o => [o.kind, o.value]).sort(), [['drug_ld50', '90'], ['fid', '1.2']]);
  assert.equal(fidRow.evidence.fid.quote, fidSource);
  assert.equal(fidRow.evidence.ld50_mgkg.quote, fidSource);

  const drfSource = 'In NSCs the DRF50 of 6.72 was reported after 2 Gy X-ray irradiation.';
  const [drfRow] = groundedArms([{
    agents: ['NSCs'], dose: '', organism: 'NSCs', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: 'DRF50 of 6.72', quote: drfSource,
  }], drfSource, ref);
  assert.deepEqual(drfRow.outcomes.map(o => [o.kind, o.value, o.endpoint]), [['drf50', '6.72', 'DRF50']]);
  assert.equal(outcomeLabel(drfRow.outcomes[0].kind), 'DRF50');
  assert.equal(drfRow.fid, null);
  assert.equal(drfRow.ld50_mgkg, null);
});

test('completeCombinationArms adds a combination arm with the partner single-agent dose', () => {
  const base = { organism: 'lymphocytes', radiation: 'X-ray 2 Gy', timing: '', frequency: '', result: '', quote: 'cells' };
  const arms = [
    { ...base, agents: ['resveratrol'], dose: '100 microM', context: 'single agent' },
    { ...base, agents: ['crocin'], dose: '25 microM', context: 'single agent' },
    { ...base, agents: ['resveratrol'], dose: '50 microM', context: 'combination with crocin', quote: 'resveratrol + crocin' },
  ];
  const out = completeCombinationArms(arms);
  assert.equal(out.length, 4);
  const combo = out.find(arm => arm.agents.length === 2);
  assert.deepEqual(combo.agents, ['resveratrol', 'crocin']);
  assert.equal(combo.dose, '50 microM + 25 microM');

  const alreadyCombined = completeCombinationArms([
    arms[0], arms[1],
    { ...base, agents: ['resveratrol'], dose: '50 + 25 microM', context: 'combination with crocin', quote: 'resveratrol + crocin' },
  ]);
  assert.equal(alreadyCombined.length, 3);
  const noCombo = completeCombinationArms([arms[0], arms[1], { ...base, agents: ['resveratrol'], dose: '50 microM', context: 'single agent' }]);
  assert.equal(noCombo.length, 3);
});

test('expandCollectiveCombinationArms expands an abbreviation to the two other single agents', () => {
  const arms = [
    { agents: ['Cimetidine'], dose: '25.2 ug/mL', context: '', result: '', quote: '' },
    { agents: ['IMOD'], dose: '0.04 mg/mL', context: '', result: '', quote: '' },
    { agents: ['HRPAs'], dose: '', context: 'combination', result: '', quote: '' },
  ];
  const sentences = ['HRPAs are the combination of cimetidine and IMOD.'];
  const out = expandCollectiveCombinationArms(arms, sentences);
  assert.deepEqual(out[2].agents, ['Cimetidine', 'IMOD']);
  assert.deepEqual(out[0].agents, ['Cimetidine']);
  const noContext = expandCollectiveCombinationArms([arms[0], arms[1], { ...arms[2], context: 'single agent' }], sentences);
  assert.deepEqual(noContext[2].agents, ['HRPAs']);
  const threeOthers = expandCollectiveCombinationArms([
    arms[0], arms[1], { agents: ['Amifostine'], dose: '1 mg/mL', context: '', result: '', quote: '' }, arms[2],
  ], sentences);
  assert.deepEqual(threeOthers[3].agents, ['HRPAs']);
});

test('collective combination arms ground into a component pair with both names', () => {
  const source = 'Cimetidine at 25 ug/mL and IMOD at 0.04 mg/mL are components of the combination HRPAs. The HRPAs combination reduced micronuclei after 2 Gy Co-60 gamma irradiation in human lymphocytes.';
  const base = { organism: 'human lymphocytes', radiation: 'Co-60 gamma 2 Gy', timing: '', frequency: '', result: '', quote: source };
  const rows = groundedArms([
    { ...base, agents: ['Cimetidine'], dose: '25 ug/mL', context: '' },
    { ...base, agents: ['IMOD'], dose: '0.04 mg/mL', context: '' },
    { ...base, agents: ['HRPAs'], dose: '', context: 'combination', result: 'reduced micronuclei' },
  ], source, ref);
  assert.ok(rows.some(row => /Cimetidine\s*\+\s*IMOD/i.test(row.substance_name)), rows.map(r => r.substance_name).join(' | '));
});

test('duplicate active reference arms are reduced to one row per agent and dose', () => {
  const s1 = 'Cysteamine was used as an active reference comparator before 8 Gy X-ray irradiation in mice.';
  const s2 = 'Cysteamine reduced micronuclei after 2 Gy X-ray irradiation in mice.';
  const arms = [
    { agents: ['Cysteamine'], dose: '', organism: 'mice', radiation: 'X-ray 8 Gy', timing: '', frequency: '',
      context: 'active reference comparator', result: '', quote: s1 },
    { agents: ['Cysteamine'], dose: '', organism: 'mice', radiation: 'X-ray 2 Gy', timing: '', frequency: '',
      context: 'reference comparator', result: 'reduced micronuclei', quote: s2 },
  ];
  const rows = groundedArms(arms, `${s1} ${s2}`, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].substance_name, 'Cysteamine');
  assert.deepEqual(radiationDoses(rows[0]), ['8 Gy']);
});

test('conclusion rows without a radiation dose merge into the grounded row for the same agent and dose', () => {
  const s1 = 'Melatonin at 10 mg/kg reduced mortality after 2 Gy X-ray irradiation.';
  const s2 = 'In conclusion, melatonin at 10 mg/kg protected mice from radiation.';
  const rows = groundedArms([{
    agents: ['melatonin'], dose: '10 mg/kg', organism: 'mice', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: '', result: 'reduced mortality', quote: s1,
  }, {
    agents: ['melatonin'], dose: '10 mg/kg', organism: 'mice', radiation: '',
    timing: '', frequency: '', context: 'conclusion', result: 'protected mice', quote: s2,
  }], `${s1} ${s2}`, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].protector_dose, '10 mg/kg');
  assert.deepEqual(radiationDoses(rows[0]), ['2 Gy']);
  assert.ok(findings(rows[0]).includes('protected mice'));
});

test('a between-range radiation dose stays one arm with a normalized range value', () => {
  const source = 'Mice received Hoechst 33342 at 80 mg/kg before gamma rays between 12 Gy and 20 Gy. Hoechst 33342 protected mice.';
  const rows = groundedArms([{
    agents: ['Hoechst 33342'], dose: '80 mg/kg', organism: 'mice', radiation: 'gamma rays between 12 Gy and 20 Gy',
    timing: '', frequency: '', context: '', result: 'protected mice', quote: source,
  }], source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].substance_name, 'Hoechst 33342');
  assert.equal(rows[0].protector_dose, '80 mg/kg');
  assert.deepEqual(radiationDoses(rows[0]), ['12-20 Gy']);
});

test('an assay exposure duration is not split into separate time-point arms', () => {
  const source = 'Grape juice at 10 microL/mL was tested after 24 and 48 hours of treatment with I-131 in tumor cells. Grape juice did not interfere with the cytotoxic effect of I-131.';
  const rows = groundedArms([{
    agents: ['grape juice'], dose: '10 microL/mL', organism: 'tumor cells', radiation: 'I-131',
    timing: 'after 24 and 48 hours of treatment', frequency: '', context: '',
    result: 'did not interfere with the cytotoxic effect', quote: source,
  }], source, ref);
  assert.equal(rows.length, 1);
  assert.ok(scheduleValues(rows[0]).some(value => /24 and 48 hours of treatment/i.test(value)));
});

test('a dose is not borrowed from a sentence describing a conflicting radiation dose', () => {
  const s1 = 'Female and male NIH Swiss mice were subjected to TBI at doses of 6.5, 7.5 and 8.5 Gy either with or without a 24 h pretreatment of UTS-1401 given ip.';
  const s2 = 'The radioprotective effect of UTS-1401 was drug-dose dependent for male mice exposed to 8.5 Gy TBI with 150 mg/kg of UTS-1401 as the optimal dose.';
  const rows = groundedArms([{
    agents: ['UTS-1401'], dose: '150 mg/kg', organism: 'NIH Swiss mice', radiation: 'TBI 6.5 Gy',
    timing: '24 h pretreatment', frequency: '', context: '', result: '', quote: s1,
  }, {
    agents: ['UTS-1401'], dose: '150 mg/kg', organism: 'male NIH Swiss mice', radiation: 'TBI 8.5 Gy',
    timing: '24 h pretreatment', frequency: '', context: '', result: 'optimal dose', quote: s2,
  }], `${s1} ${s2}`, ref);
  const lowDose = rows.find(row => radiationDoses(row).includes('6.5 Gy'));
  const highDose = rows.find(row => radiationDoses(row).includes('8.5 Gy'));
  assert.ok(lowDose && highDose);
  assert.equal(lowDose.protector_dose, '');
  assert.equal(highDose.protector_dose, '150 mg/kg');
});

test('a dose is not borrowed from a different irradiation modality experiment', () => {
  const g1 = 'Metformin (200 mg/kg) pre-administration for only 3 days protected wild type 129/sv mice after 10 Gy total body irradiation.';
  const g2 = 'We next pre-treated with metformin and then exposed 129/sv mice to a galactic cosmic rays simulation (GCRsim).';
  const [row] = groundedArms([{
    agents: ['metformin'], dose: '200 mg/kg', organism: '129/sv mice',
    radiation: 'galactic cosmic rays simulation (GCRsim)', timing: 'pre-treated', frequency: '', context: '',
    result: 'decreases micronuclei', quote: g2,
  }], `${g1} ${g2}`, ref);
  assert.equal(row.protector_dose, '');
  assert.match(row.radiation_type || '', /galactic cosmic rays/i);
});

test('a co-treatment arm does not borrow the protectant dose from the single-agent sentence', () => {
  const s1 = 'Amifostine treatment (4 mM) during irradiation reduced apoptosis significantly at 24 hpi and preserved Wnt active cells in the larval brain.';
  const s2 = 'When the 2 Gy irradiation was delivered in combination with cisplatin treatment (0.1 mM), the radioprotective effect of amifostine was also observed.';
  const rows = groundedArms([{
    agents: ['amifostine'], dose: '4 mM', organism: 'zebrafish larvae', radiation: '(137)Cs 2 Gy',
    timing: 'during irradiation', frequency: '', context: 'in vivo', result: 'reduced apoptosis', quote: s1,
  }, {
    agents: ['amifostine'], dose: '4 mM', organism: 'zebrafish larvae', radiation: '(137)Cs 2 Gy + cisplatin 0.1 mM',
    timing: 'during irradiation', frequency: '', context: 'combination with cisplatin',
    result: 'radioprotective effect was also observed', quote: s2,
  }], `${s1} ${s2}`, ref);
  assert.equal(rows.length, 2);
  const single = rows.find(row => !/cisplatin/i.test(String(row.notes)));
  const combo = rows.find(row => /cisplatin/i.test(String(row.notes)));
  assert.ok(single && combo);
  assert.equal(single.protector_dose, '4 mM');
  assert.equal(combo.protector_dose, '');
});

test('non-radiation pharmacology and toxicity assays are filtered while irradiated cytotoxicity is kept', () => {
  const source = [
    'HTLP cytotoxicity cell culture assay showed no toxic effect.',
    'The MTT assay showed enhanced metabolic activity of HTLP.',
    'HTLP vasoactive hemodynamic study was performed.',
    'HTLP IC50 for NOS inhibition was measured.',
    'HTLP LD10 determination estimated acute toxicity.',
    'HTLP at 1/8 LD10 was tested.',
    'HTLP at 50 mg/kg was tested.',
    'HTLP proteomic analysis examined intestinal lipid metabolism.',
    'HTLP control mice dose-response curve was generated.',
    'Cisplatin chemotherapy co-treatment was administered.',
  ].join(' ');
  const arm = (agents, context, result, quote, dose = '') => ({
    agents, dose, organism: 'mice', radiation: '', timing: '', frequency: '', context, result, quote,
  });
  const rows = groundedArms([
    arm(['HTLP'], 'cytotoxicity assay; cell culture', 'no toxic effect', 'HTLP cytotoxicity cell culture assay showed no toxic effect.', '200 ug/ml'),
    arm(['HTLP'], 'MTT assay', 'enhanced metabolic activity', 'The MTT assay showed enhanced metabolic activity of HTLP.', '200 ug/ml'),
    arm(['HTLP'], 'vasoactive hemodynamic study', '', 'HTLP vasoactive hemodynamic study was performed.', '200 ug/ml'),
    arm(['HTLP'], 'IC50; NOS inhibition', '', 'HTLP IC50 for NOS inhibition was measured.', '10 uM'),
    arm(['HTLP'], 'LD10 determination; acute toxicity', '', 'HTLP LD10 determination estimated acute toxicity.', '200 ug/ml'),
    arm(['HTLP'], '', '', 'HTLP at 1/8 LD10 was tested.', '1/8 LD10'),
    arm(['HTLP'], '', '', 'HTLP at 50 mg/kg was tested.', '50 mg/kg'),
    arm(['HTLP'], 'proteomic analysis', 'intestinal lipid metabolism', 'HTLP proteomic analysis examined intestinal lipid metabolism.', '200 ug/ml'),
    arm(['HTLP'], 'control mice dose-response', '', 'HTLP control mice dose-response curve was generated.', '200 ug/ml'),
    arm(['cisplatin'], 'chemotherapy co-treatment', '', 'Cisplatin chemotherapy co-treatment was administered.', '5 mg/kg'),
  ], source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].protector_dose, '50 mg/kg');

  const irradiated = 'HTLP cytotoxicity after X-ray irradiation showed reduced cell viability.';
  const [kept] = groundedArms([{
    agents: ['HTLP'], dose: '200 ug/ml', organism: 'cells', radiation: 'X-ray', timing: '', frequency: '',
    context: 'cytotoxicity', result: 'reduced cell viability', quote: irradiated,
  }], irradiated, ref);
  assert.equal(kept.substance_name, 'HTLP');
});

test('a negative in vitro arm does not inherit an in vivo dose while a negative in vivo arm does', () => {
  const s1 = 'In mice, T1023 at 75 mg/kg significantly increased survival after 6 Gy TBI.';
  const s2 = 'In vitro, T1023 showed no protection in cells after 2 Gy X-ray.';
  const s3 = 'In mice, T1023 was not observed in the first 4 h after irradiation.';
  const rows = groundedArms([{
    agents: ['T1023'], dose: '75 mg/kg', organism: 'mice', radiation: 'TBI 6 Gy',
    timing: '', frequency: '', context: '', result: 'increased survival', quote: s1,
  }, {
    agents: ['T1023'], dose: '', organism: 'cells', radiation: 'X-ray 2 Gy',
    timing: '', frequency: '', context: 'in vitro', result: 'no protection', quote: s2,
  }, {
    agents: ['T1023'], dose: '', organism: 'mice', radiation: '',
    timing: 'first 4 h after', frequency: '', context: 'in vivo', result: 'not observed', quote: s3,
  }], `${s1} ${s2} ${s3}`, ref);
  assert.equal(rows.length, 3);
  const inVitro = rows.find(row => /cells/i.test(row.organism_name));
  const inVivoNegative = rows.find(row => /mice/i.test(row.organism_name) && /not observed/i.test(String(row.notes)));
  const positive = rows.find(row => /increased survival/i.test(String(row.notes)));
  assert.ok(inVitro && inVivoNegative && positive);
  assert.equal(inVitro.protector_dose, '');
  assert.equal(inVivoNegative.protector_dose, '75 mg/kg');
  assert.equal(positive.protector_dose, '75 mg/kg');
});

test('a borrowed dose duplicate is dropped and a dual ip/iv route arm splits into two route rows', () => {
  const s1 = 'Both the ip and iv route for UTS-1401 were similarly effective for male mice exposed to 8 Gy TBI.';
  const s2 = 'Weight changes after UTS-1401 alone showed a significant body weight increase at 150 mg/kg.';
  const base = {
    agents: ['UTS-1401'], organism: 'male NIH Swiss mice', radiation: 'TBI 8 Gy',
    timing: '24 h pretreatment', frequency: 'single dose', result: 'similarly effective', quote: s1,
  };
  const rows = groundedArms([
    { ...base, dose: '150 mg/kg', context: 'ip and iv route comparison' },
    { ...base, dose: '', context: 'ip and iv route comparison' },
  ], `${s1} ${s2}`, ref);
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.equal(row.protector_dose, '');
    assert.ok(!/150 mg\/kg/.test(String(row.notes).split('\n')[0]));
  }
  const headers = rows.map(row => String(row.notes).split('\n')[0]).sort();
  assert.match(headers[0], /\bip route\b/);
  assert.match(headers[1], /\biv route\b/);
});

test('a dose-unstated duplicate row is removed when a dose-qualified arm covers the same radiation dose', () => {
  const s1 = 'Melatonin at 10 mg/kg reduced mortality after 6 Gy X-ray irradiation in mice.';
  const s2 = 'Survival was increased in mice treated with melatonin after 6 Gy X-ray.';
  const rows = groundedArms([
    { agents: ['melatonin'], dose: '10 mg/kg', organism: 'mice', radiation: 'X-ray 6 Gy',
      timing: 'pre', frequency: 'single dose', context: '', result: 'reduced mortality', quote: s1 },
    { agents: ['melatonin'], dose: '', organism: 'mice', radiation: 'X-ray 6 Gy',
      timing: 'pre', frequency: 'single dose', context: 'survival study; no specific dose stated for this arm',
      result: 'increased survival', quote: s2 },
  ], `${s1} ${s2}`, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].protector_dose, '10 mg/kg');
});

test('a negative arm attributed to the protected model is dropped when the quote says without affecting the other model', () => {
  const drfSentence = 'Moreover, a significant increase of DRF50 was found at 2 uM of AA (6.72 +/- 2.35) and AS (3.84 +/- 1.41) in NSCs-hSCAPs whereas it did not show in SH-SY5Y.';
  const conclusion = 'CONCLUSION: AA and AS had a specific radioprotective effect on NSCs-hSCAPs without affecting SH-SY5Y.';
  const source = `The effects of asiaticoside (AS) and asiatic acid (AA) were tested after X-ray irradiation at 4 Gy. ${drfSentence} ${conclusion}`;
  const negativeNas = {
    organism: 'NSCs-hSCAPs', radiation: 'X-ray', timing: 'pretreatment', frequency: 'single dose',
    context: 'no protection', result: 'no stated result for other doses', quote: conclusion,
  };
  const rows = groundedArms([
    { agents: ['AA'], dose: '2 uM', organism: 'NSCs-hSCAPs', radiation: 'X-ray 4 Gy', timing: 'pretreatment',
      frequency: 'single dose', context: '', result: 'increased DRF50', quote: drfSentence },
    { agents: ['AS'], dose: '2 uM', organism: 'NSCs-hSCAPs', radiation: 'X-ray 4 Gy', timing: 'pretreatment',
      frequency: 'single dose', context: '', result: 'increased DRF50', quote: drfSentence },
    { agents: ['AA'], dose: '2 uM', organism: 'SH-SY5Y', radiation: 'X-ray', timing: 'pretreatment',
      frequency: 'single dose', context: 'no protection', result: 'did not show', quote: drfSentence },
    { agents: ['AS'], dose: '2 uM', organism: 'SH-SY5Y', radiation: 'X-ray', timing: 'pretreatment',
      frequency: 'single dose', context: 'no protection', result: 'did not show', quote: drfSentence },
    { agents: ['AA'], dose: '2 uM', ...negativeNas },
    { agents: ['AS'], dose: '2 uM', ...negativeNas },
  ], source, ref);
  assert.equal(rows.length, 4);
  const header = row => String(row.notes).split('\n')[0];
  assert.equal(rows.filter(row => /no protection/i.test(header(row)) && /NSCs-hSCAPs/i.test(row.organism_name)).length, 0);
  assert.equal(rows.filter(row => /no protection/i.test(header(row)) && /SH-SY5Y/i.test(row.organism_name)).length, 2);
});

test('a combined sub-lethal and lethal dose arm splits into lethal and sub-lethal rows', () => {
  const source = 'Metformin (200 mg/kg) pre-administration for 3 days in mice decreased micronuclei at sub-lethal and lethal doses, increasing survival by 37% after 10 Gy total body irradiation.';
  const rows = groundedArms([{
    agents: ['metformin'], dose: '200 mg/kg', organism: 'mice',
    radiation: 'sub-lethal and lethal doses; 10 Gy total body irradiation',
    timing: '', frequency: '', context: 'bone marrow; overall survival',
    result: 'decreased micronuclei and increased survival by 37%', quote: source,
  }], source, ref);
  assert.equal(rows.length, 2);
  const headers = rows.map(row => String(row.notes).split('\n')[0]);
  assert.ok(headers.some(header => /\blethal doses\b/.test(header) && !/sub-lethal/i.test(header)), headers.join(' | '));
  assert.ok(headers.some(header => /\bsub-lethal doses\b/.test(header)), headers.join(' | '));
  assert.ok(headers.every(header => !/sub-lethal and lethal/i.test(header)));
  assert.ok(headers.every(header => !/doses doses/i.test(header)));
  assert.ok(rows.every(row => row.protector_dose === '200 mg/kg'));
});

test('a radiation cytotoxicity viability arm is kept while non-radiation vitality and dose-less cytotoxic arms are filtered', () => {
  const keepQuote = 'Interestingly, 20 muM AA could reduce SH-SY5Y cell viability (mean 25.22 +/- 1.53 compared to 30.22 +/- 1.46 in the control group).';
  const keepSource = `X-ray reduced SH-SY5Y cell viability. ${keepQuote}`;
  const kept = groundedArms([{
    agents: ['AA'], dose: '20 muM', organism: 'SH-SY5Y cells', radiation: 'X-ray',
    timing: '', frequency: '', context: 'in vitro, SH-SY5Y, cytotoxicity',
    result: 'reduced cell viability', quote: keepQuote,
  }], keepSource, ref);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].protector_dose, '20 muM');

  const vitalityQuote = 'Vitality test showed no significant differences between the control group and cells treated with HTLP solution.';
  const vitalitySource = `${vitalityQuote} Whole body X-ray irradiation was conducted.`;
  const vitality = groundedArms([{
    agents: ['HTLP'], dose: '200 mug/ml', organism: 'RAW 264.7 cells',
    radiation: 'Whole body X-ray irradiation 1.5 Gy', timing: '24 h after adding', frequency: '',
    context: 'vitality test, no significant differences',
    result: 'no significant differences between control and HTLP-treated cells', quote: vitalityQuote,
  }], vitalitySource, ref);
  assert.equal(vitality.length, 0);

  const cytotoxQuote = 'All concentrations were cytotoxic to non-tumor human lung fibroblast cells after 48 hours.';
  const doseLess = groundedArms([{
    agents: ['grape juice'], dose: '', organism: 'MCR-5 cells',
    radiation: 'I-131 0.0037 to 7.40 MBq/mL', timing: 'after 48 hours', frequency: '',
    context: 'no protection; all concentrations cytotoxic', result: 'all concentrations were cytotoxic',
    quote: cytotoxQuote,
  }], cytotoxQuote, ref);
  assert.equal(doseLess.length, 0);
});

test('a dose-unstated survival duplicate is dropped when it shares a specific context marker with a dosed row', () => {
  const s1 = 'UTS-1401 at 50 and 100 mg/kg was radioprotective in female mice exposed to 8.5 Gy TBI, with no dose response relationship noted.';
  const s2 = 'Survival rates were significantly increased when female mice were treated with UTS-1401 after 8.5 Gy TBI.';
  const base = {
    agents: ['UTS-1401'], organism: 'female mice', radiation: 'TBI 8.5 Gy', timing: '', frequency: '',
    context: 'no dose response relationship noted', result: 'radioprotective effect observed', quote: s1,
  };
  const rows = groundedArms([
    { ...base, dose: '50 mg/kg' },
    { ...base, dose: '100 mg/kg' },
    { agents: ['UTS-1401'], dose: '', organism: 'female mice', radiation: 'TBI 8.5 Gy', timing: '', frequency: '',
      context: 'survival study; no dose response relationship noted', result: 'survival rates significantly increased', quote: s2 },
  ], `${s1} ${s2}`, ref);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => row.protector_dose).sort(), ['100 mg/kg', '50 mg/kg']);

  const spleen = groundedArms([
    { ...base, dose: '50 mg/kg' },
    { agents: ['UTS-1401'], dose: '', organism: 'female mice', radiation: 'TBI 8.5 Gy', timing: 'up to 72 h pre',
      frequency: '', context: 'spleen colony assay', result: 'protected spleen cells', quote: s2 },
  ], `${s1} ${s2}`, ref);
  assert.equal(spleen.length, 2);
});

test('route-specific timing without route in the supporting quote and LD50 comparisons are filtered', () => {
  const s1 = 'Further analysis using a spleen colony assay showed that pretreatment of UTS-1401 protected hematopoietic stem cells.';
  const s2 = 'Female mice were more radioresistant than male mice with LD50/30 values of 7.8 Gy vs 6.8 Gy, respectively.';
  const rows = groundedArms([
    { agents: ['UTS-1401'], dose: '', organism: 'mice', radiation: 'TBI 8 Gy', timing: 'ip pretreatment',
      frequency: 'single dose', context: 'spleen colony assay', result: 'protected hematopoietic stem cells', quote: s1 },
    { agents: ['UTS-1401'], dose: '', organism: 'mice', radiation: 'TBI 8.5 Gy', timing: '', frequency: '',
      context: 'LD50/30 comparison; female more radioresistant',
      result: 'female mice more radioresistant than male mice', quote: s2 },
  ], `${s1} ${s2}`, ref);
  assert.equal(rows.length, 0);
});

test('non-human primates are grounded to the source abbreviation NHPs', () => {
  const survival = 'Interestingly, 100% survival was observed with irradiated NHPs (6.5 Gy) that were pretreated with L-NAT (37.5 mg/kg).';
  const source = 'The radioprotective activity of L-NAT was evaluated in mice and non-human primate (NHP) models. ' + survival;
  const rows = groundedArms([{
    agents: ['L-NAT'], dose: '37.5 mg/kg', organism: 'non-human primates', radiation: '6.5 Gy',
    timing: '', frequency: '', context: '', result: '100% survival', quote: survival,
  }], source, ref);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].organism_name, 'NHPs');
  assert.equal(rows[0].substance_name, 'L-NAT');

  const expanded = groundedArms([{
    agents: ['L-N-acetyl-L-tryptophan'], dose: '37.5 mg/kg', organism: 'non-human primates', radiation: '6.5 Gy',
    timing: '', frequency: '', context: '', result: '100% survival', quote: survival,
  }], 'The radioprotective activity of N-acetyl-L-tryptophan (L-NAT) was evaluated in non-human primate models. ' + survival, ref);
  assert.equal(expanded.length, 1);
  assert.equal(expanded[0].organism_name, 'NHPs');
  assert.match(expanded[0].substance_name, /N-acetyl-L-tryptophan \(L-NAT\)/);
});

test('a missing combination radiation dose is completed from the single-agent dose series', () => {
  const qA = 'Amifostine reduced the frequency of radiation-induced dicentrics by 15%, 20%, 10%, and 12%.';
  const qL = 'Lycopene reduced the dicentrics by 17%, 3%, 2%, and 16%.';
  const qC = 'The combination treatment reduced the frequency by 28%, 24%, 9%, and 31% with radiation doses of 1, 2, 3, and 4 Gy, respectively.';
  const source = [
    'Cells were pretreated with amifostine (250 mug/mL) and lycopene (5 mug/mL) and irradiated with Co-60 gamma rays at 1, 2, 3, and 4 Gy.',
    qA, qL, qC,
  ].join(' ');
  const base = { organism: 'cells', timing: 'pretreatment', frequency: 'single dose', context: 'in vitro' };
  const arms = [];
  for (const dose of ['1', '2', '3', '4']) {
    arms.push({ ...base, agents: ['amifostine'], dose: '250 mug/mL', radiation: `Co-60 gamma rays ${dose} Gy`, result: 'reduced dicentrics', quote: qA });
    arms.push({ ...base, agents: ['lycopene'], dose: '5 mug/mL', radiation: `Co-60 gamma rays ${dose} Gy`, result: 'reduced dicentrics', quote: qL });
  }
  for (const dose of ['1', '2', '3']) {
    arms.push({ ...base, agents: ['amifostine', 'lycopene'], dose: '250 mug/mL + 5 mug/mL', radiation: `Co-60 gamma rays ${dose} Gy`, result: 'reduced dicentrics', quote: qC });
  }
  const rows = groundedArms(arms, source, ref);
  const combos = rows.filter(row => / \+ /.test(row.substance_name));
  assert.equal(combos.length, 4);
  const radDoses = combos.map(row => row.conditions.find(item => item.kind === 'radiation_dose')?.value).sort();
  assert.deepEqual(radDoses, ['1 Gy', '2 Gy', '3 Gy', '4 Gy']);
  assert.ok(combos.every(row => row.protector_dose.includes('250 mug/mL') && row.protector_dose.includes('5 mug/mL')));
});

test('a combination dose grid from a generic combination quote is collapsed to unstated-dose rows while explicit doses are kept', () => {
  const qSingles = 'The reduction in micronucleus frequency was obtained for Cimetidine at 2 Gy and 4 Gy and for IMOD at 2 Gy and 4 Gy.';
  const qGeneric = 'RESULTS: The micronucleus frequencies were significantly reduced (p < 0.05) in irradiated groups when the non-toxic concentrations of Cimetidine, IMOD, and HRPAs were used.';
  const source = [
    'Blood samples were treated with Cimetidine (12.6 and 25.2 mug/mL) and IMOD (0.04 and 0.08 mg/mL), and also a combination of these agents (HRPAs).',
    'The irradiated groups were exposed to 2 and 4 Gy of Co-60 gamma irradiation.',
    qSingles, qGeneric,
  ].join(' ');
  const base = { organism: 'human lymphocytes', timing: 'pretreatment', frequency: 'single dose', context: 'in vitro' };
  const arms = [];
  for (const rad of ['2', '4']) {
    for (const dose of ['12.6 mug/mL', '25.2 mug/mL']) arms.push({ ...base, agents: ['Cimetidine'], dose, radiation: `Co-60 gamma ${rad} Gy`, result: 'micronucleus frequencies reduced', quote: qSingles });
    for (const dose of ['0.04 mg/mL', '0.08 mg/mL']) arms.push({ ...base, agents: ['IMOD'], dose, radiation: `Co-60 gamma ${rad} Gy`, result: 'micronucleus frequencies reduced', quote: qSingles });
  }
  for (const c of ['12.6 mug/mL', '25.2 mug/mL']) {
    for (const m of ['0.04 mg/mL', '0.08 mg/mL']) {
      arms.push({ ...base, agents: ['Cimetidine', 'IMOD'], dose: `${c} + ${m}`, radiation: 'Co-60 gamma 2 Gy', result: 'higher radioprotective effect', quote: qGeneric, context: 'combination' });
    }
  }
  arms.push({ ...base, agents: ['Cimetidine', 'IMOD'], dose: '12.6 mug/mL + 0.04 mg/mL', radiation: 'Co-60 gamma 4 Gy', result: 'higher radioprotective effect', quote: qGeneric, context: 'combination' });
  const rows = groundedArms(arms, source, ref);
  const combos = rows.filter(row => / \+ /.test(row.substance_name));
  assert.equal(combos.length, 2);
  assert.ok(combos.every(row => row.protector_dose === ''));
  assert.deepEqual(combos.map(row => row.conditions.find(item => item.kind === 'radiation_dose')?.value).sort(), ['2 Gy', '4 Gy']);

  const qExplicit = 'Combination of Cimetidine and IMOD at 12.6 and 25.2 mug/mL was tested in irradiated cells.';
  const explicitSource = `${source} ${qExplicit}`;
  const explicitArms = arms.map(arm => (/ \+ /.test(arm.agents.join(' + ')) ? { ...arm, quote: qExplicit } : arm));
  const explicitRows = groundedArms(explicitArms, explicitSource, ref);
  const explicitCombos = explicitRows.filter(row => / \+ /.test(row.substance_name));
  assert.equal(explicitCombos.length, 5);
  assert.ok(explicitCombos.every(row => row.protector_dose !== ''));
});

test('toxicity comparisons and untreated control-group negatives are dropped as non-arm comparisons', () => {
  const toxicity = 'MTT results revealed that AA was more toxic than AS in both cells.';
  const toxicitySource = `X-ray was used. ${toxicity}`;
  const toxicityRows = groundedArms([{
    agents: ['AA'], dose: '', organism: 'NSCs-hSCAPs', radiation: 'X-ray 0-8 Gy',
    timing: 'pretreatment', frequency: 'single dose', context: 'toxicity comparison',
    result: 'more toxic than AS', quote: toxicity,
  }], toxicitySource, ref);
  assert.equal(toxicityRows.length, 0);

  const controlQuote = 'METHODS: The control group did not receive any dosage of piperine and radiation (6 Gy).';
  const controlSource = `Male mice were used. ${controlQuote}`;
  const controlRows = groundedArms([{
    agents: ['piperine'], dose: '', organism: 'male mice', radiation: '6 Gy',
    timing: 'pretreatment', frequency: '', context: 'no protection (control group)',
    result: 'no protection (control group)', quote: controlQuote,
  }], controlSource, ref);
  assert.equal(controlRows.length, 0);

  const negativeQuote = 'Piperine at 10 mg/kg did not protect irradiated male mice.';
  const negativeSource = `Male mice were used. ${negativeQuote}`;
  const negativeRows = groundedArms([{
    agents: ['piperine'], dose: '10 mg/kg', organism: 'male mice', radiation: '',
    timing: '', frequency: '', context: '', result: 'did not protect', quote: negativeQuote,
  }], negativeSource, ref);
  assert.equal(negativeRows.length, 1);
});

test('the extraction prompt describes the multi-arm, uniqueness and pharmacology rules', () => {
  const prompt = armExtractionPrompt('abstract');
  assert.match(prompt, /never repeat an identical arm/i);
  assert.match(prompt, /whereas it did not show in SH-SY5Y/i);
  assert.match(prompt, /never copy a dose from another experiment/i);
  assert.match(prompt, /AA always means asiatic acid/i);
  assert.match(prompt, /HRPAs.*Cimetidine \+ IMOD/s);
  assert.match(prompt, /A at X and\/or B|every single agent tested|combination arm for EACH dose/i);
  assert.match(prompt, /enzyme IC50/i);
  assert.match(prompt, /LD10\/LD50 determination/i);
  assert.match(prompt, /vasoactive\/hemodynamic/i);
  assert.match(prompt, /proteomic\/mechanistic/i);
  assert.match(prompt, /cytotoxicity\/MTT\/vitality/i);
  assert.match(armRepetitionRetryPrompt('abstract'), /Do NOT repeat any arm/i);
  assert.match(armRepetitionRetryPrompt('abstract'), /cut off before listing all experiments/i);
});
