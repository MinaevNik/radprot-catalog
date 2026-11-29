import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {groupedDrafts} from '../src/ollama.js';

if (!process.argv[2]) throw Error('Укажите папку протоколов предыдущего этапа с каталогом after.');
const dir=path.resolve(process.argv[2]);
const gold=JSON.parse(await readFile(new URL('../research/experiment-groups/gold.json',import.meta.url),'utf8'));
const score={};
for(const [id,paper] of Object.entries(gold.papers)) {
  const record=JSON.parse(await readFile(path.join(dir,'after',id+'.json'),'utf8'));
  assert.equal(record.pmid,id);
  const sentences=record.source.split('\n').map(s=>s.replace(/^\[\d+\] /,''));
  const grouped=groupedDrafts(record.draft,sentences);
  function evaluate(rows) {
    const found=new Set();let measured=0;
    for (const row of rows) {
      if (!row.notes) continue;
      const target=paper.groups.find(g=>row.notes.toLowerCase().includes(g.match.toLowerCase())
        && (row.protector_dose||null)===g.dose && sentences[g.sentence-1]===row.evidence.notes.quote);
      assert.ok(target,id+' — неподтверждённая группа: '+row.notes);
      assert.ok(!found.has(target.key),id+' — повтор группы '+target.key);
      found.add(target.key);
      for(const o of row.outcomes||[]) {
        assert.equal(o.value,target.metrics[o.kind],id+' '+target.key+' '+o.kind);
        assert.equal(o.quote,sentences[target.sentence-1]);
        assert.equal(o.sentence,target.sentence);
        assert.equal(o.unit,({drf:'1',fid:'1',drug_ld50:'mg/kg',radiation_ld50:'Gy'})[o.kind]);
        measured++;
      }
    }
    return {groups:[...found],typed:measured};
  }
  score[id]={annotated:paper.groups.length,before:evaluate([record.draft]),after:evaluate(grouped)};
}
assert.equal(Object.values(score).reduce((s,p)=>s+p.after.groups.length,0),8);
assert.equal(Object.values(score).reduce((s,p)=>s+p.after.typed,0),6);
console.log(JSON.stringify(score,null,2));
