// Preserve the author's spelling. A shared unit may be distributed only across an explicit list.
const number = String.raw`\d+(?:[.,]\d+)?`;
const separator = String.raw`(?:\s*,\s+(?:(?:and|or)\s+)?|\s+(?:and|or)\s+|,\s*(?=\d+(?:\.\d+)?\s*,))`;
const atom = String.raw`(?:micrograms?|milligrams?|microg|mug|[µμunmk]?g|IU|I\.U\.|пеллет[а-я]*|pellets?|мкг|мг|г|(?:micro|mu|[µμunmp])?M|(?:[µμunmp]|mu|micro)?mol|мкМ|мМ|нМ|мкмоль|ммоль|(?:micro|mu|[µμu])?[lL])`;
const denominator = String.raw`(?:\/\s*[\p{L}µμ]+(?:\(\d+\)|[²³0-9]+)?|(?:per\s+(?:kg|day|dose|ml|mL|litre|week)|(?:kg|g|mL|ml|L|day|d|h|кг|сут)\s*(?:\([-−]1\)|[-−]1|⁻¹)))`;
const weight = String.raw`(?:b\.\s*w\.|BW\b|bw\b|body\s+(?:wt\.?|weight))`;
const expression = new RegExp('(?<![\\p{L}\\d.,–−+/-])(?<numbers>'+number+'(?:'+separator+number+')*)\\s*(?<unit>'+atom+'(?:\\s*(?:'+weight+'|'+denominator+'))*)(?![\\p{L}\\d])','gu');
const known = /^(?:(?:mg|g|micrograms?|milligrams?|microg|mug|[µμunmk]g|IU|I\.U\.|мкг|мг|г)(?:\/(?:kg|g|ml|mL|L|ul|µl|μl|m2|m²|m\(2\)|кг|мл|animal))?(?:\/(?:day|dose|week|сутки|сут|день))?|(?:micro|mu|[µμunmp])?M|(?:micro|mu|[µμunmp])?mol\/(?:L|l|mL)|мкМ|мМ|нМ|(?:мк|м)моль\/л|pellets?|(?:(?:micro|mu|[µμu])?[lL])(?:\/(?:mL|ml|L|l|kg|g|animal))?)$/u;
export function readAmounts(text) {
  const found=[];
  for(const m of text.matchAll(expression)){
    const start=m.index,end=start+m[0].length;
    const preceding=text.slice(0,start), tail=text.slice(end);
    if(/[\d.]\s*(?:[-–−±]|to|through|up to|less than|more than|[<>≤≥])\s*$/i.test(preceding) ||
       /(?:[<>≤≥±~]|[-–−]\s*|\b(?:up to|less than|more than|approximately|about)\s*)$/i.test(preceding) ||
       /^\s*(?:[-–−±](?=\s*\d)|to\s+\d|[\/·⋅^⁻²³]|per\s+\w|(?:kg|mL|g|day|h)\s*(?:[-−(⁻]|\bof\b))/u.test(tail))continue;
    const values=m.groups.numbers.split(new RegExp(separator,'u'));
    if(values.some(v=>!(Number(v.replace(',','.'))>0)))continue;
    const unit=m.groups.unit;
    const canonical=unit.replace(/b\.\s*w\.|\bbw\b|body\s+(?:weight|wt\.?)/gi,'')
      .replace(/(kg|g|ml|mL|L|day|d|h|кг|сут)\s*(?:\([-−]1\)|[-−]1|⁻¹)/g,'/$1')
      .replace(/per\s+/g,'/').replace(/\s+/g,'');
    found.push({start,end,raw:m[0],unit,review:!known.test(canonical),
      values:values.length===1?[m[0]]:values.map(v=>v+' '+unit)});
  }
  return found;
}

export function confirmedDose(proposed,quote){
  if(!proposed||!quote||/(?:\b(?:LD|IC|EC)\s*[\s(]*(?:50|₅₀)|median lethal dose)/i.test(quote))return null;
  const amounts=readAmounts(quote);
  if(amounts.length!==1||amounts[0].values.length!==1)return null;
  const [dose]=amounts;
  if(dose.raw===proposed || (dose.raw.startsWith(proposed)&&/^[\s/]/.test(dose.raw.slice(proposed.length))))return dose;
  return null;
}
