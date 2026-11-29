// Ollama proposes names. Source text must separately establish treatment, membership and exposure.
import {readAmounts} from './dose-notation.js';

const escaped=s=>s.replace(/[.*+?^$\\{}()[\]|]/g,'\\$&');
const terms=s=>new RegExp('(?<![\\p{L}\\d])'+escaped(s)+'(?![\\p{L}\\d])','giu');
const irradiation=/\b(?:irradiat\w*|radiation|[cm]?Gy\b|X-rays?|gamma[- ]rays?)\b/i;
const administration=/\b(?:pre-?treated|treated|incubated|given|received|administered|injected|subjected|exposed|were compared)\b/i;
const background=/\b(?:might|could|previously|planned|hypothesized|future studies|may be|were not treated|without irradiation|non[- ]irradiated|unirradiated)\b/i;
const duration=/\b(?:once|twice|three times)\s+(?:(?:a |per )?(?:day|week)|daily|weekly)|\bevery\s+\d+\s*(?:hours?|h|days?)|\b(?:daily|weekly)(?:\s+for\s+\d+\s+(?:consecutive\s+)?(?:days?|weeks?))?|\bfor\s+\d+\s*(?:consecutive\s+)?(?:hours?|hrs?|days?|weeks?|minutes?|min|h)\b/gi;
const time=/\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|days?|min(?:utes?)?)\s+(?:before|after|prior to)\s+(?:TBI|exposure|irradiation|radiation)/gi;
const modality=/\b(?:(?:\(?60\)?Co|cobalt[- ]60|6\s*MV)\s+)?(?:X[- ]?rays?|gamma[- ](?:radiation|rays?|irradiation)|neutron irradiation)\b/i;
const model=/\b(?:(?:male|female|adult|healthy|cultured|human|peripheral|whole|blood|bone marrow|mouse|ICR|CD2F1|CBA|C57BL\/6|BALB\/c|[A-Z]+\d+[A-Z\d/-]*)\s+)*(?:lymphocytes|blood samples|mice|rats|[A-Z]+[-.]\d+ cells)\b/i;
const exposure=/\b\d+(?:\.\d+)?\s*(?:[cm]?Gy|Gray)\b(?!\s*\/)/g;
export function sourceSentences(text){
  // A decimal, "vs.", "i. m." or "b.w./day" is not a sentence boundary.
  return text.split(/\n+/).flatMap(line=>line.split(/(?<=[.!?])\s+(?=[A-ZΑ-Ω(0-9])/u)
    .reduce((list,s)=>{if(list.length&&/\b(?:vs|e\.g|i\.e|i\.\s*[mpv]|s\.\s*c|b\.\s*w)\.$/i.test(list.at(-1)))list[list.length-1]+=' '+s;else list.push(s);return list;},[])).map(s=>s.trim()).filter(Boolean);
}

function assignedNames(sentences){
  const names=[];
  for(const s of sentences){
    // An assigned name can be absent from the model's list (including an author's local acronym).
    const assignment=/\b(?:incubated|(?:pre-?)?treated|supplemented)\s+with\s+([^,;().]{1,100}?)\s+at\s+(?:(?:different|various|several)\s+)?(?:concentrations?|doses?)\b/i.exec(s);
    if(assignment&&!/\b(?:and|or|plus|either|both|without)\b/i.test(assignment[1]))names.push(assignment[1].trim());
    const list=/\b(?:pre-?)?treated\s+with\s+([^();.]{2,160}?)\s*(?:,\s*|\s+)and\s+(?:their|the)\s+combination\b/i.exec(s);
    if(list){
      const pair=list[1].split(/\s*,\s*|\s+and\s+/i).map(v=>v.trim());
      if(pair.length===2&&pair.every(v=>/^[\p{L}\d][\p{L}\d -]{0,70}$/u.test(v)))names.push(...pair);
    }
  }
  return names;
}
function identities(names,sentences){
  const ids=[];
  for(const raw of [...new Set([...assignedNames(sentences),...names])]){
    const name=raw?.trim();if(!name||name.length>160||/\b(?:controls?|placebo|vehicle|radiation|untreated|combination|mixture|plus)\b|[+,;]/i.test(name))continue;
    const quote=sentences.find(s=>terms(name).test(s)&&s.length<=1500);if(!quote)continue;
    const aliases=new Set([name]);
    const definition=new RegExp(escaped(name)+'\\s*\\(([A-Za-z][\\w-]{0,10})\\)','gi');
    for(const s of sentences)for(const m of s.matchAll(definition))aliases.add(m[1]);
    ids.push({name,aliases:[...aliases],quote});
  }
  return ids.filter((a,i)=>{
    const redundantAlias=ids.some((b,j)=>j!==i&&b.aliases.some(x=>x.toLowerCase()===a.name.toLowerCase())&&(b.name.length>a.name.length||b.name.length===a.name.length&&j<i));
    const aggregate=/\band\b/i.test(a.name)&&ids.filter(b=>b!==a&&terms(b.name).test(a.name)).length>1;
    return !aggregate&&!redundantAlias;
  });
}
function mentions(text,agents){
  const hits=agents.flatMap(agent=>agent.aliases.flatMap(a=>[...text.matchAll(terms(a))].map(m=>({agent,start:m.index,end:m.index+m[0].length}))));
  return hits.sort((a,b)=>a.start-b.start||b.end-a.end).filter((x,i,all)=>!all.slice(0,i).some(o=>o.end>x.start));
}
function linkedExposure(sentences,i){
  const s=sentences[i];
  if(irradiation.test(s)||/\bTBI\b/.test(s))return i;
  for(let j=i+1;j<Math.min(i+5,sentences.length);j++){
    const q=sentences[j];
    if(/^(?:ABSTRACT|RESULTS|METHODS)$|\b(?:another study|separate experiment|other experiments?|in contrast)\b/i.test(q)||background.test(q))break;
    if(/\b(?:samples?|cells|animals|mice|rats|each group|groups? of)\b/i.test(q)&&/\b(?:irradiated|exposed)\b/i.test(q)&&irradiation.test(q))return j;
    if(!/\b(?:controls? were also included|from each group|collected from|at each time|then|after the treatment)\b/i.test(q))break;
  }
  return -1;
}
function parenthesized(s,hit){
  const m=/^\s*\(([^()]{1,90})\)/.exec(s.slice(hit.end));if(!m)return null;
  const chunks=readAmounts(m[1]);
  return chunks.length===1&&chunks[0].raw===m[1].trim()?{...chunks[0],end:hit.end+m[0].length}:null;
}

function treatments(s,hits){
  const unique=[...new Set(hits.map(h=>h.agent))];
  if(!hits.length || /\b(?:sequential(?:ly)?|consecutive doses|dose escalation|followed by|cumulative|instead of)\b/i.test(s) ||
     (/\b(?:respectively|versus)\b/i.test(s) && unique.length<2))return [];
  const assigned=hits.map(h=>({h,d:parenthesized(s,h)}));
  const multi=unique.length>1;
  if(multi && assigned.every(x=>x.d)){
    const list=[];let last;
    for(const {h,d} of assigned){
      const between=last?s.slice(last.end,h.start):'';
      const joint=last&&/^\s*(?:\+|plus|combined with|together with|in combination with)\s*$/i.test(between);
      if(joint){
        const prior=list.at(-1);
        if(!prior||last.values.length!==1||d.values.length!==1)return [];
        prior.agents.push(h.agent);prior.components.push([h.agent.name,d.raw]);
        prior.dose=prior.components.map(([name,value])=>name+' — '+value).join(' + ');prior.review ||= d.review;
      }else{
        if(last&&!/\b(?:compared|groups?|separately|respectively)\b/i.test(s))return [];
        for(const v of d.values)list.push({agents:[h.agent],dose:v,review:d.review,components:[[h.agent.name,v]]});
      }
      last=d;
    }
    return list;
  }
  if(multi){
    // "... treated with A, B and their combination": three assigned arms, no implied component amounts.
    if(readAmounts(s).length||unique.length!==2)return [];
    const explicit=/\b(?:and|or)\s+(?:their|the)\s+combination\b/i.test(s);
    const joined=/^\s*(?:\+|plus|combined with|together with|in combination with)\s*$/i.test(s.slice(hits[0].end,hits.at(-1).start));
    if(explicit)return [...unique.map(a=>({agents:[a],dose:''})),{agents:unique,dose:''}];
    return joined?[{agents:unique,dose:''}]:[];
  }
  const amounts=readAmounts(s);
  if(!amounts.length && /\b(?:given|administered|injected|received)\b/i.test(s) &&
      /\b(?:survival|mortality|lethality|protect\w*)\b/i.test(s) && schedules(s).length)return [{agents:unique,dose:''}];
  if(!amounts.length && /\b(?:incubated|treated|given|administered|received)\b/i.test(s) &&
      /\d[\d.,–−-]*\s*(?:mg|mM|[μµu]M|microM|mug|µg|IU)\b/.test(s) &&
      !/\b(?:control|placebo|vehicle|LD50|IC50)\b/i.test(s))return [{agents:unique,dose:'',review:true}];
  if(amounts.length!==1)return [];
  const [d]=amounts;
  // Exclude a measurement of another drug, a toxicity threshold or a reagent concentration.
  if(/\b(?:LD\s*\(?50|IC\s*50|EC\s*50|vehicle|solvent|medium contained|control|placebo)\b/i.test(s))return [];
  const nextTo=hits.some(h=>{const gap=h.end<=d.start?s.slice(h.end,d.start):d.end<=h.start?s.slice(d.end,h.start):null;
    return gap!==null&&/^[\s,:()]*((?:(?:at|a|an|the|of|different|various|single|oral|daily|concentrations?|dosages?|doses?|levels?|body weight)\s*)*)[\s,:()]*$/i.test(gap);});
  return nextTo?d.values.map(dose=>({agents:unique,dose,review:d.review})):[];
}
function radiationLevels(q){
  if(/LD\s*\(?50|dose rate|\/min|per minute/i.test(q))return [];
  const list=/\b(\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?)*\s*,?\s+(?:or|and)\s+\d+(?:\.\d+)?)\s*(Gy|cGy|mGy|Gray)\b/i.exec(q);
  if(list)return list[1].match(/\d+(?:\.\d+)?/g).map(n=>n+' '+list[2]);
  const levels=[...q.matchAll(exposure)];
  if(levels.some(m=>/[\d.] *(?:[-–−,]|to|±)\s*$/i.test(q.slice(0,m.index))))return [];
  return levels.map(m=>m[0]);
}
function describe(q,index,kind,value){return {kind,value,quote:q,sentence:index+1};}
function schedules(s){
  const list=/\b(\d+(?:\.\d+)?)\s+(?:or|and)\s+(\d+(?:\.\d+)?)\s+(hours?|h|min(?:utes?)?|days?)\s+(before|after|prior to)\s+(irradiation|exposure|TBI)\b/i.exec(s);
  return list?[list[1],list[2]].map(n=>n+' '+list.slice(3).join(' ')):[...s.matchAll(time)].map(m=>m[0]);
}
export function explicitTreatmentArms(reference,sentences,names){
  const agents=identities(names,sentences),rows=[];
  for(const [i,s] of sentences.entries()){
    if(s.length>1500||!administration.test(s)||background.test(s)||/\b(?:aimed|objective|will be|potential use)\b/i.test(s))continue;
    if(/\b(?:whereas|while|in contrast|but not|respectively)\b/i.test(s) &&
       !/\b(?:groups? were given|were compared)\b/i.test(s))continue;
    if(/\b(?:control|placebo|vehicle)\b/i.test(s))continue;
    const j=linkedExposure(sentences,i);if(j<0)continue;
    const hits=mentions(s,agents),arms=treatments(s,hits);if(!arms.length)continue;
    const times=schedules(s);
    const ambiguousTime=times.length>1&&arms.length>1;
    if(ambiguousTime)continue;
    const rad=sentences[j], timing=times.length?times:[''];
    const durations=[...s.matchAll(duration)].map(m=>m[0]);
    const levels=radiationLevels(rad);
    const separateLevels=levels.length>1 && arms.length===1 && timing.length===1 &&
      /\b(?:irradiated|exposed)\s+(?:with|to|at)\s+(?:doses? of\s+)?\d/i.test(rad) &&
      !/\b(?:cumulative|successive|sequential|fractionated|followed by|boost|total of)\b/i.test(rad);
    const radiation=levels.length===1||separateLevels?levels:[''];
    for(const arm of arms)for(const t of timing)for(const gy of radiation){
      const name=arm.agents.map(a=>a.name).join(' + ');if(name.length>250||arm.dose.length>250)continue;
      const conditions=[describe(s,i,'treatment',arm.agents.map(a=>a.name).join(' + '))];
      for(const v of [...durations,t].filter(Boolean))conditions.push(describe(s,i,'schedule',v));
      if(j!==i)conditions.push(describe(rad,j,'exposure',rad));
      if(gy)conditions.push(describe(rad,j,'radiation_dose',gy));
      if(arm.agents.length>1)for(const [name,value] of arm.components??[])conditions.push(describe(s,i,'component_dose',name+' — '+value));
      const notes=[name,arm.dose,t,...durations,gy].filter(Boolean).join(' · ')+'\n'+s;
      const row={reference,substance_name:name,protector_dose:arm.dose,notes,organism_name:'',radiation_type:'',
        fid:null,ld50_mgkg:null,half_life_hours:null,clearance:'',conditions,outcomes:[],evidence:{substance_name:{value:name,quote:s},notes:{value:notes,quote:s}}};
      if(arm.dose)row.evidence.protector_dose={value:arm.dose,quote:s};
      if(arm.review)row.review=[{message:'Проверьте исходное обозначение дозы или концентрации.',quote:s}];
      if(!gy&&levels.length>1)(row.review??=[]).push({message:'Указано несколько доз облучения. Сверьте соответствие опытным группам.',quote:rad});
      for(const [field,re] of [['organism_name',model],['radiation_type',modality]]){
        for(const [quote,idx] of [[s,i],[rad,j]]){
          const value=quote.match(re)?.[0];if(!value)continue;
          row[field]=value;row.evidence[field]={value,quote};break;
        }
      }
      rows.push(row);
    }
  }
  const groups=rows.filter((r,i)=>!rows.slice(0,i).some(o=>signature(o)===signature(r)));
  bindReportedResults(groups,sentences,agents);
  return groups;
}

const doseKey=v=>String(v||'').replace(/\s/g,'').replace(/μ/g,'µ');
function signature(r){
  const conditions=r.conditions.filter(c=>c.kind!=='treatment').map(c=>[c.kind,c.value]);
  return JSON.stringify([r.substance_name.toLowerCase(),doseKey(r.protector_dose),r.organism_name,r.radiation_type,conditions]);
}
function compatibleResult(row,s){
  const normalize=v=>v.toLowerCase().replace(/\s/g,'');
  const localModel=s.match(model)?.[0],localModality=s.match(modality)?.[0];
  if(localModel && (!row.organism_name || !normalize(row.organism_name).includes(normalize(localModel))))return false;
  if(localModality && (!row.radiation_type || !normalize(row.radiation_type).includes(normalize(localModality))))return false;
  const radiation=row.conditions.filter(c=>c.kind==='radiation_dose').map(c=>normalize(c.value));
  if(radiationLevels(s).some(gy=>!radiation.includes(normalize(gy))))return false;
  return schedules(s).every(t=>row.conditions.some(c=>c.kind==='schedule'&&normalize(c.value)===normalize(t)));
}
function bindReportedResults(rows,sentences,agents){
  // Both lists must be explicit, in the same sentence, and resolve to one actual regimen per entry.
  const pair=/\b(DMF|DRF|FID|DPF)s?\)?\s*(?:of|were|=)?\s*(\d+(?:\.\d+)?)\s+and\s+(\d+(?:\.\d+)?)\s+(?:was|were)\s+(?:observed|reported|found|obtained)\s+for\s+/i;
  for(const [i,s] of sentences.entries()){
    if(s.length>1500||background.test(s)||/\b(?:vehicle|placebo|controls?|versus|whereas|another|different regimen)\b/i.test(s))continue;
    const ids=[...new Set(mentions(s,agents).map(h=>h.agent))];
    if(ids.length!==1)continue;
    const owner=ids[0],amounts=readAmounts(s);
    if(amounts.length!==1)continue;
    const eligible=rows.filter(r=>r.substance_name===owner.name&&r.conditions[0].sentence<=i+1&&compatibleResult(r,s));
    const match=d=>eligible.filter(r=>doseKey(r.protector_dose)===doseKey(d));
    const m=pair.exec(s),doses=amounts[0].values;
    if(m && amounts[0].start===m.index+m[0].length && doses.length===2 && /\brespectively\b/i.test(s) && m.slice(2,4).every(x=>Number(x)>0)){
      const targets=doses.map(match);
      if(targets.some(x=>x.length!==1)||targets[0][0]===targets[1][0])continue;
      for(const [j,[r]] of targets.entries()){
        const kind=m[1].toLowerCase(),value=m[2+j];
        r.outcomes.push({kind,endpoint:m[1],value,unit:'1',quote:s,sentence:i+1,group:r.notes});
      }
    } else if(doses.length===1){
      const targets=match(doses[0]);if(targets.length!==1)continue;
      // Keep the observed finding verbatim. No sign inference from an endpoint's name.
      if(!/\b(?:significant(?:ly)?|complete(?:ly)?|did not|failed to|no effect|no protection)\b/i.test(s) ||
         !/\b(?:protect\w*|reduc\w*|increas\w*|decreas\w*|surviv\w*)\b/i.test(s))continue;
      const r=targets[0];if(r.conditions[0].sentence!==i+1)r.conditions.push(describe(s,i,'finding',s));
    }
  }
  for(const r of rows){
    for(const kind of new Set(r.outcomes.map(o=>o.kind))){
      const matches=r.outcomes.filter(o=>o.kind===kind);
      if(new Set(matches.map(o=>o.value)).size>1){
        r.outcomes=r.outcomes.filter(o=>o.kind!==kind);
        (r.review??=[]).push({message:'Для одного условия приведены разные значения показателя.',quote:matches[0].quote});
      }else if(kind==='fid'){
        r.fid=Number(matches[0].value);r.evidence.fid={value:r.fid,quote:matches[0].quote};
      }
    }
  }
}

export function reconcileArms(explicit,legacy,sentences,names){
  const agents=identities(names,sentences);
  const preserved=[];
  for(const row of legacy){
    const q=row.evidence?.notes?.quote || '';
    if(!q){if(!explicit.length)preserved.push(row);continue;}
    // A compound appearing alongside another intervention does not establish ownership of its result.
    const mixed=new Set(mentions(q,agents).map(h=>h.agent)).size>1;
    const summary=/\b(?:in this study.{0,80}(?:investigated|evaluated)|widely prescribed|aim of|objective:)\b/i.test(q);
    if(mixed || summary || /\bin (?:both )?males and females\b/i.test(q)){
      if(!explicit.length&&!preserved.length)preserved.push({reference:row.reference,substance_name:row.substance_name,evidence:{substance_name:row.evidence.substance_name}});
      continue;
    }
    const referenced=explicit.filter(r=>r.conditions.some(c=>c.quote===q));
    if(referenced.length){
      if(referenced.length===1 && !mixed && referenced[0].substance_name.toLowerCase()===row.substance_name.toLowerCase()){
        const r=referenced[0];
        for(const o of row.outcomes??[]){
          if(r.outcomes.some(x=>x.kind===o.kind))continue;
          r.outcomes.push({...o,group:r.notes});
          const field={drug_ld50:'ld50_mgkg',fid:'fid'}[o.kind];
          if(field && row.evidence[field]){r[field]=row[field];r.evidence[field]=row.evidence[field];}
        }
      }
      continue;
    }
    if(explicit.length && (!row.outcomes?.length && !row.protector_dose))continue;
    const same=explicit.filter(r=>r.substance_name.toLowerCase()===row.substance_name.toLowerCase()&&doseKey(r.protector_dose)===doseKey(row.protector_dose));
    if(same.length&&!row.outcomes?.length)continue;
    preserved.push(row);
  }
  for(const row of preserved){
    const q=row.evidence?.notes?.quote;
    if(!q)continue;
    const i=sentences.indexOf(q);
    const values=[...q.matchAll(duration),...q.matchAll(time)].map(m=>m[0]);
    if(values.length)row.conditions=values.map(v=>describe(q,i,'schedule',v));
  }
  return [...explicit,...preserved.filter(r=>r.notes||(!explicit.length&&!preserved.some(p=>p.notes)))];
}
