// Pure normalization and grounding helpers for multi-arm extraction.
import { readAmounts } from './dose-notation.js';
import { scalarResults } from './experiment-groups.js';

export const collapse = value => String(value ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim();

export function fold(value) {
  return collapse(value).toLowerCase().replace(/[µμ]/g, 'u');
}

export function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function containsPhrase(text, phrase) {
  const needle = fold(phrase);
  if (!needle) return false;
  const pattern = new RegExp('(?<![\\p{L}\\p{N}])' + escapeRegExp(needle) + '(?![\\p{L}\\p{N}])', 'u');
  return pattern.test(fold(text));
}

export function numbersIn(value) {
  return [...String(value ?? '').matchAll(/\d+(?:[.,]\d+)?/g)]
    .map(match => Number(match[0].replace(',', '.')))
    .filter(Number.isFinite);
}

export function canonicalDoseText(value) {
  return fold(value)
    .replace(/\bmicrograms?\b|\bmcg\b/g, 'ug')
    .replace(/\bmilligrams?\b/g, 'mg')
    .replace(/\bkilograms?\b/g, 'kg')
    .replace(/\bmillilit(?:er|re)s?\b/g, 'ml')
    .replace(/\bmicrolit(?:er|re)s?\b|\bmicrol\b|\bmul\b/g, 'ul')
    .replace(/\blit(?:er|re)s?\b/g, 'l')
    .replace(/\bmicro\s*molar\b|\bmicromolar\b/g, 'um')
    .replace(/\bmicro\s*m\b/g, 'um')
    .replace(/\bmu\s*m\b/g, 'um')
    .replace(/\bmilli\s*molar\b|\bmillimolar\b/g, 'mm')
    .replace(/\bnanomolar\b/g, 'nm')
    .replace(/\bmug\b/g, 'ug')
    .replace(/m\(2\)/g, 'm2')
    .replace(/\bper\s+/g, '/')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

export function doseUnitSet(value) {
  const text = canonicalDoseText(value);
  const units = new Set();
  const pattern = /\b(?:mg|ug|g|kg|ml|ul|l|m2|m\(2\)|m²|um|mm|nm|mol|mmol|umol|iu|i\.u\.|pellets?)(?:\/(?:kg|g|ml|ul|l|m2|m\(2\)|m²|day|dose|week|d|h|animal|cell|kg))*/g;
  for (const match of text.matchAll(pattern)) units.add(match[0]);
  return units;
}

export const includesRadiationUnit = value => /\b\d+(?:[.,]\d+)?\s*(?:cgy|mgy|gy|gray)\b/i.test(String(value ?? ''));

export function doseSupportedByText(dose, text) {
  if (!dose) return true;
  if (includesRadiationUnit(dose)) return false;
  const wanted = numbersIn(dose);
  if (!wanted.length) return false;
  const available = new Set(numbersIn(text).map(String));
  if (!wanted.every(number => available.has(String(number)))) return false;
  const wantedUnits = doseUnitSet(dose);
  if (!wantedUnits.size) return true;
  const availableUnits = doseUnitSet(text);
  return [...wantedUnits].every(unit => [...availableUnits].some(candidate =>
    candidate === unit || candidate.startsWith(unit + '/') || unit.startsWith(candidate + '/')));
}

const PAREN_DOSE = /\(\s*(?:[<>≤≥~]?\s*\d[\d.,\s–−-]*\s*(?:mg|mcg|µg|μg|mug|ug|kg|g|mM|µM|μM|uM|nM|M|IU|I\.U\.|units?|pellets?|microL|µL|μL|mL|L|ml)(?:\s*\/\s*[\p{L}\d().²³-]+)?(?:\s*(?:b\.\s*w\.|bw|body\s*(?:wt\.?|weight)))?)\s*\)/giu;
const TRAILING_DOSE = /\s+(?:at\s+)?(?:a\s+dose\s+of\s+)?[<>≤≥~]?\d+(?:\.\d+)?(?:\s*[-–−]\s*\d+(?:\.\d+)?)?\s*(?:mg|mcg|µg|μg|mug|ug|kg|g|mM|µM|μM|uM|nM|IU|I\.U\.)(?:\s*\/\s*[\p{L}\d().²³-]+)?\s*$/iu;
const AGENT_DESCRIPTOR = /\s+(?:manufactured|produced|prepared|obtained|derived|extracted|made|formulated|encapsulating)\b.*$/i;

export function singularizeAgent(name) {
  const words = collapse(name).split(' ');
  if (!words.length) return '';
  const last = words.at(-1);
  if (last.length > 3 && !/[A-Z0-9]{2,}s?$/.test(last) && /[a-z]s$/i.test(last) && !/(?:ss|us|is|as)$/i.test(last)) {
    if (/[a-z]ies$/i.test(last) && !/(?:species|series)$/i.test(last)) {
      words[words.length - 1] = last.slice(0, -3) + 'y';
    } else if (!/(?:species|series)$/i.test(last)) {
      words[words.length - 1] = last.slice(0, -1);
    }
  }
  return words.join(' ');
}

export function splitAgentEntry(entry) {
  let value = collapse(entry).replace(/^["'“”]+|["'“”]+$/g, '');
  if (!value) return [];
  value = value.replace(PAREN_DOSE, ' ').replace(AGENT_DESCRIPTOR, ' ').replace(TRAILING_DOSE, ' ').trim();
  value = value.replace(/\s+plus\s+/gi, ' + ').replace(/\s*&\s*/g, ' + ');
  const plusParts = value.split(/\s*\+\s*|\s*;\s*/).map(part => part.trim()).filter(Boolean);
  const parts = plusParts.flatMap(part => /\s+and\s+/i.test(part) ? part.split(/\s+and\s+/i) : [part]);
  return parts.map(part => collapse(part).replace(/[,;:]+$/g, ''))
    .filter(part => part.length >= 2 && part.length <= 160);
}

const CONTROL_AGENT = /^(?:untreated|vehicle(?:[- ]treated)?|placebo|sham(?:[- ](?:treated|pretreated|operated))?|control(?:s| group)?|radiation(?:[- ]only)?|irradiation|irradiated(?: control)?|tbi|total[- ]body irradiation|ir|(?:normal\s+|0\.9%\s+)?saline(?:\s+solution)?|negative control|positive control)$/i;

export function isControlAgent(name) {
  return !name || CONTROL_AGENT.test(name);
}

export function armObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const agents = Array.isArray(value.agents) ? value.agents.filter(item => typeof item === 'string')
    : typeof value.agents === 'string' ? [value.agents] : [];
  if (!agents.length) return null;
  const field = (key, max = 2000) => typeof value[key] === 'string' ? collapse(value[key]).slice(0, max) : '';
  return {
    agents: agents.slice(0, 6).map(agent => collapse(agent).slice(0, 160)),
    dose: field('dose').slice(0, 300),
    organism: field('organism').slice(0, 300),
    radiation: field('radiation').slice(0, 300),
    timing: field('timing').slice(0, 300),
    frequency: field('frequency').slice(0, 300),
    context: field('context').slice(0, 300),
    result: field('result').slice(0, 1000),
    quote: field('quote', 3000),
  };
}

function salvageArmObjects(raw) {
  const marker = /"arms"\s*:\s*\[/.exec(raw);
  if (!marker) return [];
  let index = marker.index + marker[0].length;
  const arms = [];
  while (index < raw.length) {
    while (index < raw.length && /[\s,]/.test(raw[index])) index++;
    if (raw[index] !== '{') break;
    const start = index;
    let depth = 0, inString = false, escaped = false;
    for (; index < raw.length; index++) {
      const char = raw[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === '{') depth++;
      else if (char === '}') {
        depth--;
        if (depth === 0) {
          index++;
          try { arms.push(JSON.parse(raw.slice(start, index))); } catch { /* skip malformed */ }
          break;
        }
      }
    }
    if (index >= raw.length && depth !== 0) break;
  }
  return arms;
}

export function parseArmResponse(textResponse, doneReason) {
  const raw = typeof textResponse === 'string' ? textResponse : String(textResponse ?? '');
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch { parsed = null; }
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.arms)) {
    return { arms: parsed.arms.map(armObject).filter(Boolean), truncated: doneReason === 'length' };
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    throw new Error('Ответ Ollama не содержит список arms.');
  }
  const salvaged = salvageArmObjects(raw).map(armObject).filter(Boolean);
  if (salvaged.length) return { arms: salvaged, truncated: true };
  throw new Error('Ответ Ollama не соответствует схеме.');
}

export function parseDoseParts(dose, agents = []) {
  const value = collapse(dose);
  if (!value) return [];
  const shared = /^((?:\d+(?:\.\d+)?\s*\+\s*)+\d+(?:\.\d+)?)\s*([\p{L}µμ][\p{L}µμ0-9/²³().-]*)$/u.exec(value);
  if (shared) {
    const amounts = shared[1].split(/\s*\+\s*/).map(number => number + ' ' + shared[2]);
    return amounts.map((amount, index) => ({ amount, agent: agents[index] || '' }));
  }
  const segments = value.split(/\s*;\s*|\s+\+\s+/).map(part => part.trim()).filter(Boolean);
  if (segments.length > 1) {
    const parts = [];
    for (const segment of segments) {
      const amounts = readAmounts(segment);
      if (!amounts.length) return [{ amount: value, agent: '' }];
      const hint = agents.find(agent => containsPhrase(segment, agent));
      for (const amount of amounts) parts.push({ amount: amount.raw, agent: hint || '' });
    }
    return parts;
  }
  const amounts = readAmounts(value);
  if (amounts.length === 1 && amounts[0].values.length > 1 && amounts[0].raw === value) {
    return amounts[0].values.map((amount, index) => ({ amount, agent: agents[index] || '' }));
  }
  if (amounts.length === 1) return [{ amount: amounts[0].raw, agent: agents[0] || '' }];
  if (amounts.length >= 1 && amounts[0].raw === value) return [{ amount: amounts[0].raw, agent: agents[0] || '' }];
  return [{ amount: value, agent: '' }];
}

export function normalizeAgentPair(entry, agents) {
  const amount = collapse(entry);
  if (!amount) return '';
  return amount;
}

const MODALITY_PATTERNS = [
  [/(?:\(\s*60\s*\)\s*Co|60\s*Co|Co-?60|cobalt-?60)\s*(?:gamma(?:\s*(?:rays?|radiation|irradiation))?|γ(?:\s*(?:rays?|radiation))?)?/i],
  [/(?:6\s*MV\s*)?X[- ]?(?:rays?|irradiation|radiation)\b/i],
  [/\bX\s+rays?\b/i],
  [/\bgamma[- ](?:rays?|radiation|irradiation)\b|\bgamma\s+rays?\b|γ[- ]?(?:radiation|rays?)/i],
  [/\b(?:simulated\s+)?galactic\s+cosmic\s+rays?(?:\s+simulation)?\b|\bGCRsim\b/i],
  [/\bprotons?(?:\s+(?:beam|irradiation|radiation))?\b/i],
  [/\bneutrons?(?:\s+(?:beam|irradiation|radiation))?\b/i],
  [/\belectrons?(?:\s+(?:beam|irradiation|radiation))?\b/i],
  [/\b(?:ionizing|ionising)\s+(?:radiation|irradiation)\b/i],
  [/\biodine-?131\b|\bI-?131\b|\(\s*131\s*\)\s*I|131\s*I\b/i],
  [/\b(?:Cs-?137|cesium-?137|caesium-?137)\b|\(\s*137\s*\)\s*Cs|137\s*Cs\b/i],
  [/\b(?:60\s*Co|Co-?60|cobalt-?60)\b/i],
  [/\bIR\b/],
];

export function findModality(text) {
  const value = collapse(text);
  if (!value) return '';
  const generic = /^(?:total[- ]body\s+irradiation(?:\s*\(TBI\))?|TBI|radiotherapy|thoracic\s+irradiation|whole[- ]body\s+irradiation|local\s+irradiation|irradiation)$/i;
  if (generic.test(value)) return '';
  for (const [pattern] of MODALITY_PATTERNS) {
    const match = pattern.exec(value);
    if (match) return match[0].trim();
  }
  return '';
}

export function modalityKey(value) {
  const text = fold(findModality(value) || value);
  if (/co-?60|\(\s*60\s*\)\s*co|60\s*co|cobalt-?60/.test(text)) return 'co60';
  if (/x[- ]?ray|x\s+ray|x[- ]irrad/.test(text)) return 'xray';
  if (/gamma|γ/.test(text)) return 'gamma';
  if (/galactic|gcr/.test(text)) return 'gcr';
  if (/proton/.test(text)) return 'proton';
  if (/neutron/.test(text)) return 'neutron';
  if (/electron/.test(text)) return 'electron';
  if (/ioniz|ionis/.test(text)) return 'ionizing';
  if (/131/.test(text)) return 'i131';
  if (/137|cesium|caesium/.test(text)) return 'cs137';
  if (/^ir$/.test(text)) return 'ir';
  return '';
}

export function radiationDoseList(text) {
  const value = collapse(text)
    .replace(/\bbetween\s+(\d+(?:\.\d+)?)\s*(cGy|mGy|Gy|Gray)\s+and\s+(\d+(?:\.\d+)?)\s*\2\b/giu, '$1-$3 $2');
  if (!value) return [];
  // A shared unit list such as "1, 2, 3, and 4 Gy" or "2 and 4 Gy".
  const listPattern = /(?<![\p{L}\d.])(\d+(?:\.\d+)?(?:\s*(?:,\s*(?:and\s+|or\s+)?|and\s+|or\s+)\d+(?:\.\d+)?)+)\s*(cGy|mGy|Gy|Gray)\b/giu;
  // An explicit range such as "60-70 Gy" or a dose-rate range such as "0.35-0.31 Gy/min".
  const rangePattern = /(?<![\p{L}\d.])(\d+(?:\.\d+)?)\s*[-–−]\s*(\d+(?:\.\d+)?)\s*(cGy|mGy|Gy|Gray)(?:\s*\/\s*(min|h|s|fraction|day))?(?![A-Za-z])/giu;
  // A single dose rate or fraction dose such as "0.2 Gy/min", "2 Gy/fraction".
  const ratePattern = /(?<![\p{L}\d.])(\d+(?:\.\d+)?)\s*(cGy|mGy|Gy|Gray)\s*\/\s*(min|h|s|fraction|day)\b/giu;
  const found = [];
  const spans = [];
  for (const match of value.matchAll(listPattern)) {
    const prefix = value.slice(0, match.index);
    if (/\bbetween\s+$/i.test(prefix) || /[-–−]\s*$/.test(prefix) || /\bLD\s*\(?50/i.test(prefix.slice(-30))) continue;
    const numbers = match[1].match(/\d+(?:\.\d+)?/g) || [];
    const tail = value.slice(match.index + match[0].length);
    if (/^\s*\//.test(tail)) continue;
    for (const number of numbers) found.push({ value: number + ' ' + match[2], start: match.index, end: match.index + match[0].length });
    spans.push([match.index, match.index + match[0].length]);
  }
  for (const match of value.matchAll(rangePattern)) {
    const prefix = value.slice(0, match.index);
    if (/\bLD\s*\(?50/i.test(prefix.slice(-30))) continue;
    const suffix = match[4] ? '/' + match[4] : '';
    found.push({ value: `${match[1]}-${match[2]} ${match[3]}${suffix}`, start: match.index, end: match.index + match[0].length });
    spans.push([match.index, match.index + match[0].length]);
  }
  for (const match of value.matchAll(ratePattern)) {
    if (spans.some(([start, end]) => match.index >= start && match.index < end)) continue;
    const prefix = value.slice(0, match.index);
    if (/\bLD\s*\(?50/i.test(prefix.slice(-30))) continue;
    const item = { value: `${match[1]} ${match[2]}/${match[3]}`, start: match.index, end: match.index + match[0].length };
    found.push(item);
    spans.push([match.index, match.index + match[0].length]);
  }
  const single = /(?<![\p{L}\d.])(\d+(?:\.\d+)?)\s*(cGy|mGy|Gy|Gray)\b/giu;
  for (const match of value.matchAll(single)) {
    if (spans.some(([start, end]) => match.index >= start && match.index < end)) continue;
    const before = value.slice(0, match.index);
    const after = value.slice(match.index + match[0].length);
    if (/[-–−]\s*$/.test(before) || /\bLD\s*\(?50[^.]*$/i.test(before.slice(-30)) || /^\s*\//.test(after)) continue;
    if (/\b(?:up to|less than|more than|dose rate)\s*$/i.test(before)) continue;
    const item = { value: match[1] + ' ' + match[2], start: match.index, end: match.index + match[0].length };
    if (!found.some(existing => existing.value.toLowerCase() === item.value.toLowerCase())) found.push(item);
  }
  return [...new Map(found.sort((a, b) => a.start - b.start).map(item => [item.value.toLowerCase(), item])).values()];
}

function parseDrf50(text) {
  const results = [];
  for (const match of String(text ?? '').matchAll(/\bDRF\s*\(?50\)?\s*(?:of|was|is|=|:)?\s*(?:found\s+)?(?:at\s+[^()]{0,90}?\(\s*)?(\d+(?:\.\d+)?)(?!\d)/gi)) {
    const tail = String(text).slice(match.index + match[0].length);
    if (/^\s*(?:%|muM|µM|μM|mg|hours?)/i.test(tail)) continue;
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > 0) results.push({ kind: 'drf50', value: match[1], unit: '1', endpoint: 'DRF50' });
  }
  for (const match of String(text ?? '').matchAll(/\bDRF\s*\(?50\)?[^.;]{0,120}?\(\s*(\d+(?:\.\d+)?)\s*(?:\+\/-|±)/gi)) {
    results.push({ kind: 'drf50', value: match[1], unit: '1', endpoint: 'DRF50' });
  }
  return results;
}

export function typedOutcomes(text) {
  const value = String(text ?? '');
  const results = [];
  const seen = new Set();
  for (const item of [...scalarResults(value), ...parseDrf50(value)]) {
    const key = [item.kind, item.value, item.unit, item.endpoint].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(item);
  }
  return results;
}
