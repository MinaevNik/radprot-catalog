import { readAmounts } from './dose-notation.js';
import { sourceSentences } from './treatment-arms.js';

const concentrationList = /\b(?:incubated|(?:pre[- ]?)?treated)\s+with\s+([\p{L}\p{N}. -]{1,65}?)\s+at\s+(?:different|various|several)\s+concentrations?\s*\(([^()]+)\)/iu;
const exposure = /\b(?:irradiated|exposed)\s+(?:to |with |at )?(?:(?:ionizing radiation|IR|X-rays?|gamma[- ](?:radiation|rays?)|radiation)\s*(?:at (?:a )?dose(?: of)?\s*)?\(?\s*)?(\d+(?:\.\d+)?\s*[cm]?Gy)\b(?!\s*\/)/i;
const ambiguous = /\b(?:and\/or|control|vehicle|placebo|combination|mixture|respectively|other (?:groups?|samples?)|whereas|not irradiated|unirradiated|non[- ]irradiated)\b/i;
const competing = /(?:\d+(?:\.\d+)?\s*[cm]?Gy\b|\b(?:and|or)\s*\d+(?:\.\d+)?\s*[cm]?Gy\b)/gi;
const duration = /\bfor\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:minutes?|hours?|days?)\b/i;
const normalize = value => String(value ?? '').toLowerCase().replace(/\bmicro(?=m|g)/g,'µ').replace(/\bmu(?=m|g)/g,'µ').replace(/μ/g,'µ').replace(/\s+/g,'');

function nameVariants(agent, source) {
  const names = new Set([normalize(agent)]);
  // Use an author-provided abbreviation. Keep the name in the treatment sentence in the draft.
  for (const match of source.matchAll(/([\p{L}\p{N}-]+(?:\s+[\p{L}\p{N}-]+){0,3})\s*\(([A-Z][A-Z0-9-]{1,9})\)/gu)) {
    if (normalize(match[2]) !== normalize(agent)) continue;
    const words = match[1].split(/\s+/);
    for (let index = 0; index < words.length; index++) names.add(normalize(words.slice(index).join(' ')));
  }
  // A genus abbreviated in the methods can match its full binomial in the abstract.
  const binomial = /^([A-Z])\.\s+([a-z]+)$/.exec(agent);
  if (binomial) {
    const species = new RegExp('\\b'+binomial[1]+'[a-z]+\\s+'+binomial[2]+'\\b','g');
    for (const match of source.matchAll(species)) names.add(normalize(match[0]));
  }
  return names;
}

export function supplementConcentrationDrafts(drafts, source, reference) {
  const sentences = sourceSentences(source);
  const lists = sentences.flatMap((quote, index) => {
    const match = concentrationList.exec(quote);
    if (!match) return [];
    const agent = match[1];
    if (/\b(?:and|or|plus)\b/i.test(agent)) return [];
    const adjacent = sentences[index+1] ?? '';
    const sameSentence = quote.search(/\b(?:irradiated|exposed)\b/i) > match.index;
    const irradiation = sameSentence ? quote.slice(match.index+match[0].length) : adjacent;
    const radio = exposure.exec(irradiation);
    if (!radio || quote.length>1500 || irradiation.length>1500 || ambiguous.test(quote+' '+irradiation) ||
        [...irradiation.matchAll(competing)].length!==1) return [];
    if (/^\s*(?:[-–−±]|(?:to|and|or)\s+\d|,\s*\d)/i.test(irradiation.slice(radio.index+radio[0].length))) return [];
    if (!sameSentence && !/^(?:then\s+)?(?:the\s+)?(?:(?:whole|peripheral)\s+)?(?:blood|samples?|cultures?|cells?)\b/i.test(adjacent)) return [];
    const list = match[2].replace(/,\s*(and|or)\s+/gi,' $1 ');
    const amounts = readAmounts(list);
    if (amounts.length!==1 || amounts[0].raw!==list.trim() || amounts[0].review || amounts[0].values.length<2) return [];
    return [{index,agent,quote,amounts:amounts[0].values,irradiation:sameSentence?quote:adjacent,radiationDose:radio[1],radioIndex:sameSentence?index:index+1}];
  });
  if (lists.length!==1) return drafts;
  const list=lists[0],names=nameVariants(list.agent,source);
  const results=[...drafts];
  for(const dose of list.amounts){
    const alreadyPresent=results.some(row=>names.has(normalize(row.substance_name))&&normalize(row.protector_dose)===normalize(dose));
    if(alreadyPresent)continue;
    const conditions=[{kind:'radiation_dose',value:list.radiationDose,quote:list.irradiation,sentence:list.radioIndex+1}];
    const schedule=duration.exec(list.quote);
    if(schedule)conditions.push({kind:'schedule',value:schedule[0],quote:list.quote,sentence:list.index+1});
    const notes=[list.agent,dose,list.radiationDose].join(' · ')+'\n'+list.quote;
    results.push({
      reference, substance_name:list.agent, protector_dose:dose, notes, conditions, outcomes:[],
      evidence:{
        substance_name:{value:list.agent,quote:list.quote},
        protector_dose:{value:dose,quote:list.quote},
        notes:{value:notes,quote:list.quote},
      },
    });
  }
  return results;
}
