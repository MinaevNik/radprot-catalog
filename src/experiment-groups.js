import {readAmounts} from './dose-notation.js';

const decimal = '\\d+(?:\\.\\d+)?';
const timing = /\b\d+(?:[–-]\d+)?\s*(?:h|hours?|days?|min(?:utes?)?)\s+(?:before|after|prior to)\s+(?:irradiation|exposure|implantation)\b/i;
const metrics = {
  drf: {label:'DRF',unit:'1',re:/\b(?:DRF\b\)?|dose reduction factor(?:\s*\(DRF\))?)\s*(?:of|was|is|=|:)?\s*(\d+(?:\.\d+)?)(?!\d|\.\d)/i},
  dmf: {label:'DMF',unit:'1',re:/\b(?:DMF\b\)?|dose modif(?:ication|ying) factor(?:\s*\(DMF\))?)\s*(?:of|was|is|=|:)?\s*(\d+(?:\.\d+)?)(?!\d|\.\d)/i},
  dpf: {label:'DPF',unit:'1',re:/\b(?:DPF\b\)?|dose protection factor(?:\s*\(DPF\))?)\s*(?:of|was|is|=|:)?\s*(\d+(?:\.\d+)?)(?!\d|\.\d)/i},
  fid: {label:'FID',unit:'1',field:'fid',re:/\bFID\s*(?:of|was|is|=|:)?\s*(\d+(?:[.,]\d+)?)(?!\d|\.\d)/i},
  drug_ld50: {label:'LD₅₀ вещества',unit:'mg/kg',field:'ld50_mgkg',re:/\b(LD\s*\(?50\)?|LD₅₀|median lethal dose)\s*(?:of|was|is|=|:)?\s*(\d+(?:[.,]\d+)?)\s*(mg\/kg|mg kg(?:\([-−]1\)|[-−]1))/i},
  radiation_ld50: {label:'Летальная доза облучения',unit:'Gy',re:/\b(LD\s*\(?50(?:\/\d+)?\)?|median lethal dose)\s*(?:of|was|is|=|:)?\s*(\d+(?:\.\d+)?)\s*(Gy|cGy|mGy)\b/i},
};
export const outcomeLabel = type => metrics[type]?.label || ({ drf50: 'DRF50' })[type] || '';

export function scalarResults(text) {
  const results = [];
  for (const [kind,spec] of Object.entries(metrics)) {
    const m = spec.re.exec(text);
    if (!m) continue;
    const tail = text.slice(m.index+m[0].length);
    if (/^(?:[eE][+-]?\d|[a-zA-Z/·])|^\s*(?:[-–±]|(?:to|and|or)\s+\d|,\s*\d|\/)/.test(tail)) continue;
    if (spec.unit === '1' && /^\s*(?:%|Gy\b|mg\b|kg\b|hours?\b)/i.test(tail)) continue;
    const value = m[2] ?? m[1];
    if (kind==='drug_ld50') {
      const start=m.index+m[0].slice(0,-m[3].length).lastIndexOf(value);
      const amount=readAmounts(text.slice(start))[0];
      if (!amount || amount.start!==0 || amount.unit!==m[3]) continue;
    }
    const numeric=Number(value.replace(',','.'));
    if (numeric>0 && Number.isFinite(numeric)) results.push({kind,value,unit:m[3] || spec.unit,endpoint:m[2] ? m[1] : spec.label});
  }
  return results;
}

function pairedFactors(sentence,hasAgent) {
  if (!/\brespectively\b/i.test(sentence) || /\b(?:placebo|control|versus)\b/i.test(sentence)) return [];
  // Require two explicit lists of equal length and a shared unit. Reject ranges and extra factors.
  const list = decimal+'(?:\\s*,\\s*'+decimal+')*\\s*,?\\s*(?:or|and)\\s+'+decimal;
  const re = new RegExp('(?:^|\\b(?:doses? of|given|received|at)\\s+)('+list+')\\s+(mg/kg|µg/kg|μg/kg)\\s+([^,;]+?)\\s+(?:resul(?:t|ted) in|produced|yielded)\\s+(?:a\\s+)?(dose reduction factors?(?:\\s*\\(DRFs?\\))?|DRFs?|FIDs?)\\s+(?:of\\s+)?('+list+')\\s*,?\\s*respectively\\b','i');
  const m = re.exec(sentence);
  if (!m || !hasAgent(m[3]) || /\b(?:versus|whereas|either|after.+before|before.+after)\b/i.test(m[3])) return [];
  const doses = m[1].match(/\d+(?:\.\d+)?/g), values = m[5].match(/\d+(?:\.\d+)?/g);
  if (doses.length !== values.length || doses.length > 8 || new Set(doses).size !== doses.length ||
      [...doses,...values].some(v=>!(Number(v)>0 && Number.isFinite(Number(v))))) return [];
  const kind = /^FID/i.test(m[4]) ? 'fid':'drf';
  const amounts=readAmounts(sentence);
  if(amounts.length!==1 || amounts[0].values.length!==doses.length)return [];
  return amounts[0].values.map((dose,i) => ({dose, label:dose+' · '+m[3],review:amounts[0].review,
    results:[{kind,value:values[i],unit:'1',endpoint:metrics[kind].label}]}));
}

function namedLethalDoses(sentence,hasAgent) {
  if (!/\brespectively\b/i.test(sentence)) return [];
  const match = /\b(LD\(?50(?:\/\d+)?\)?)\s+(?:was|were)\s+([\d.,\sand]+?)\s+Gy\s+for\s+(?:the\s+)?(.+?)\s+groups?\s+respectively\b(.*)/i.exec(sentence);
  const orderedNumbers = new RegExp('^'+decimal+'(?:\\s*,\\s*'+decimal+')*\\s*,?\\s+and\\s+'+decimal+'$','i');
  if (!match || !orderedNumbers.test(match[2].trim())) return [];
  const doses = match[2].match(/\d+(?:\.\d+)?/g);
  // Commas inside a group's parenthesis belong to that group.
  const names = match[3].split(/,\s*(?:and\s+)?(?![^()]*\))|\s+and\s+(?![^()]*\))/i).map(s=>s.trim()).filter(Boolean);
  if (names.length !== doses.length || names.length<2 || names.some(s=>/\([^)]*$/.test(s)) ||
      doses.some(v=>!(Number(v)>0 && Number.isFinite(Number(v))))) return [];
  const rows = [];
  for (const [i,group] of names.entries()) {
    const label = group.split('(')[0].trim();
    if (!hasAgent(label) || /\b(?:control|placebo|untreated|vehicle|without)\b/i.test(label)) continue;
    const results = [{kind:'radiation_ld50',endpoint:match[1],value:doses[i],unit:'Gy'},...scalarResults(group)];
    rows.push({dose:'',label:label+' · '+(match[4].trim().replace(/\.$/,'') || match[1]),results});
  }
  return rows;
}

function singleArm(clause,hasAgent,legacyAnchor) {
  if (!hasAgent(clause) || !legacyAnchor && /\b(previously|earlier work|aimed|conclusion|we aimed|control group|vehicle alone)\b/i.test(clause)) return null;
  if (/\b(?:respectively|versus|whereas|either|versus|co-administered|in combination)\b|\b(?:and|or|to)\s+\d+(?:\.\d+)?\s*(?:mg|[µμu]g|h\b)|\d+\s*[-–]\s*\d+\s*(?:mg|[µμu]g)/i.test(clause)) return null;
  if (/\b(?:without|instead of|rather than|estimated to be|might|could be|hypothesized|would be)\s+/i.test(clause)) return null;
  if (/\b(?:vehicle|placebo|untreated|control(?:s| group)?)\b/i.test(clause) &&
      !/\bcompared (?:to|with) (?:irradiated )?controls?\s*(?:[.(]|$)/i.test(clause)) return null;
  if (/\b(?:combined with|together with|in addition to|plus|co-treatment)\b/i.test(clause)) return null;
  const results = scalarResults(clause);
  if (results.length && /\b(?:and(?!\s+(?:increased|reduced|improved|decreased)\b)|but|while|unlike|whereas|versus|comparator|compared)\b/i.test(clause)) return null;
  const amounts = readAmounts(clause);
  if (amounts.some(a=>a.values.length>1)) return null;
  const doses = amounts.map(a=>a.raw);
  const dose = results.some(r=>r.kind==='drug_ld50') ? '' : doses.length===1 ? doses[0] : '';
  const time = timing.exec(clause)?.[0];
  const outcome = /\b(?:pancytopenia|survival|lethality|mortality|protected|protection|efficacy|effective|half-life|recovery)\b/i.test(clause);
  if (!legacyAnchor && !results.length && !(outcome && (dose || time || /\bat \d+(?:\.\d+)? Gy\b/i.test(clause)))) return null;
  if (doses.length>1 || /\b(?:before or after|after or before)\b/i.test(clause)) return null;
  if (!legacyAnchor && !results.length && !/\b(?:irradiat\w*|radiation|Gy)\b/i.test(clause)) return null;
  return {label:clause,dose,results,review:amounts.some(a=>a.review)};
}

function sameSetting(base,scope,sentence,preceding,hasAgent) {
  // Reuse a model or irradiation field only when the quoted statement itself supplies it.
  const evidence = {};
  for (const key of ['organism_name','radiation_type']) {
    const item=base.evidence?.[key];
    if (item && scope.toLowerCase().includes(String(item.value).toLowerCase())) evidence[key]={value:item.value,quote:sentence};
  }
  if (!evidence.organism_name) {
    const cell=scope.match(/\b[A-Z][A-Za-z0-9.-]*\d[A-Za-z0-9.-]* cells\b/);
    const animal=scope.match(/\b(?:(?:[A-Z]+\d[A-Za-z0-9/-]*)\s+)?(?:mice|rats|mouse)\b/i);
    if (Boolean(cell)!==Boolean(animal)) evidence.organism_name={value:(cell||animal)[0],quote:sentence};
  }
  // A shared methods statement can explicitly cover both prophylaxis and mitigation.
  const model=base.evidence?.organism_name, radiation=base.evidence?.radiation_type;
  const shared=model?.quote;
  const start=shared ? preceding.lastIndexOf(shared) : -1;
  if (start>=0 && radiation?.quote===shared && hasAgent(shared) && timing.test(scope) &&
      /\bbefore (?:or|and) after irradiation\b/i.test(shared) && !/\b(?:in vitro|cells?|cell line|microsomes)\b/i.test(scope) &&
      !preceding.slice(start+1).some(s=>/\b(?:mice|rats|cells?|in vitro|in vivo|METHODS|RESULTS)\b/i.test(s))) {
    const different=Object.entries(evidence).some(([key,item])=>item.value.toLowerCase()!==base[key]?.toLowerCase());
    if (!different) {evidence.organism_name=model;evidence.radiation_type=radiation;}
  }
  return evidence;
}

function hasRegimen(label,dose) {
  return Boolean(dose || /\b\d+(?:[.-]\d+)?\s*(?:Gy|h|hours?|days?|min(?:utes?)?)\b|\b(?:implanted|placebo|control) group\b/i.test(label));
}

export function publicationGroups(base,sentences,hasAgent) {
  const entries=[];
  const seen=new Map();
  const disputed=new Set();
  for (const [index,sentence] of sentences.entries()) {
    if (!sentence || sentence.length>1500 || !hasAgent(sentence)) continue;
    let arms = namedLethalDoses(sentence,hasAgent);
    if (!arms.length) arms=pairedFactors(sentence,hasAgent);
    if (!arms.length && !/\brespectively\b/i.test(sentence)) {
      // Split independent result clauses before validation; do not distribute numbers across the comma.
      const clauses=sentence.split(/;\s+|,\s+(?:and|but)\s+(?=\d+(?:\.\d+)?\s*(?:mg|µg|μg)\/kg\b)/i);
      arms=clauses.map(c=>singleArm(c,hasAgent,base.notes===sentence && clauses.length===1)).filter(Boolean);
    }
    for (const arm of arms) {
      const identity=base.evidence?.substance_name;
      if (!identity) continue;
      const original = sentence===base.notes && arms.length===1 && arm.label===sentence;
      const preceding=sentences.slice(Math.max(0,index-4),index);
      const context = original ? {...base.evidence} : {substance_name:identity,...sameSetting(base,arm.label,sentence,preceding,hasAgent)};
      if (original) {
        for (const field of ['fid','ld50_mgkg']) {
          if (!arm.results.some(r=>metrics[r.kind].field===field)) delete context[field];
        }
      }
      if (!original && !arm.results.length && /\b(?:cells?|cell line|microsomes|in vitro)\b/i.test(arm.label) &&
          !/\b(?:given|irradiated|irradiation)\b/i.test(arm.label)) continue;
      const time=timing.exec(arm.label)?.[0];
      const irradiation=arm.label.match(/\b\d+(?:\.\d+)?\s*Gy\b/i)?.[0];
      // A repeated dose, schedule and endpoint is one observation even if the authors rephrase it.
      const key=(arm.dose && time && arm.results.length
        ? [arm.dose,time,irradiation||'',context.organism_name?.value||'',...arm.results.map(r=>r.kind)]
        : [arm.label,arm.dose,...arm.results.map(r=>r.kind)]).join('|').toLowerCase();
      const signature=JSON.stringify(arm.results.map(r=>[r.kind,r.value,r.endpoint]));
      if (seen.has(key)) {
        if (seen.get(key)!==signature) disputed.add(key);
        continue;
      }
      seen.set(key,signature);
      const row = {reference:base.reference, substance_name:base.substance_name,organism_name:'',radiation_type:'',
        fid:null,ld50_mgkg:null,half_life_hours:null,clearance:'',protector_dose:'',notes:arm.label};
      for (const [k,item] of Object.entries(context)) row[k]=item.value;
      row.notes=arm.label;
      context.notes={value:row.notes,quote:sentence};
      if (arm.dose) { row.protector_dose=arm.dose;context.protector_dose={value:arm.dose,quote:sentence}; }
      const outcomes=arm.results.map(r=>({...r,quote:sentence,sentence:index+1,group:arm.label}));
      for (const result of outcomes) {
        const field=metrics[result.kind].field;
        if (field) {row[field]=Number(result.value.replace(',','.'));context[field]={value:row[field],quote:sentence};}
      }
      const review=arm.review ? [{message:'Сверьте исходное обозначение дозы или концентрации.',quote:sentence}] : original ? base.review : null;
      entries.push({key,row:{...row,evidence:context,outcomes,...(review?.length?{review}:{})}});
    }
  }
  if (!entries.length) return [base];
  let confirmed=entries.filter(e=>!disputed.has(e.key)).map(e=>e.row);
  if (confirmed.some(r=>hasRegimen(r.notes,r.protector_dose))) {
    // A separate result sentence without a distinguishing regimen might describe the same animals.
    confirmed=confirmed.filter(r=>hasRegimen(r.notes,r.protector_dose) || r.notes===base.notes);
  }
  if (!base.notes && base.evidence?.organism_name && confirmed.length &&
      confirmed.every(r=>r.organism_name && /\bcells\b/i.test(r.organism_name)!==/\bcells\b/i.test(base.organism_name))) {
    confirmed.unshift(base);
  }
  if (base.notes && !entries.some(e=>e.row.evidence.notes.quote===base.notes)) confirmed.unshift(base);
  if (!confirmed.length) {
    const evidence={substance_name:base.evidence.substance_name};
    return [{reference:base.reference,substance_name:base.substance_name,evidence}];
  }
  return confirmed;
}
