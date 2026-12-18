import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { submissionFields } from './submissions.js';

// Drafts have not been submitted yet. Verify the server's original citations on their return from the browser.
const signingKey = randomBytes(32);
const signature = data => createHmac('sha256',signingKey).update(data).digest();
export function signEvidence(bundle) {
  if (!bundle) return '';
  const data = Buffer.from(JSON.stringify(bundle)).toString('base64url');
  return data+'.'+signature(data).toString('base64url');
}
export function readEvidence(token) {
  if (typeof token !== 'string') return null;
  const [data, mac, extra] = token.split('.');
  if (!data || !mac || extra !== undefined) return null;
  const actual = Buffer.from(mac,'base64url');
  const expected = signature(data);
  if (actual.length !== expected.length || !timingSafeEqual(actual,expected)) return null;
  return JSON.parse(Buffer.from(data,'base64url').toString('utf8'));
}

const conditionKeys = ['substance_name','organism_name','radiation_type','protector_dose','notes'];
const clean = v => String(v ?? '').trim().replace(/\r\n/g,'\n');
export function extractedEvidence(result) {
  if (!result.evidence) return null;
  return { reference:result.reference, condition:Object.fromEntries(conditionKeys.map(k => [k,clean(result[k])])),
    fields: result.evidence, ...(result.outcomes?.length ? {outcomes:result.outcomes} : {}),
    ...(result.conditions?.length ? {conditions:result.conditions} : {}), ...(result.review?.length ? {review:result.review} : {}),
    ...(result.tableObservations?.length ? {tableObservations:result.tableObservations, tableCondition:result.tableCondition} : {}) };
}
export function retainEvidence(bundle, values) {
  if (!bundle || clean(values.reference) !== bundle.reference ||
      ((bundle.outcomes?.length || bundle.conditions?.length || bundle.review?.length || bundle.tableObservations?.length)
        && clean(values.protector_dose)!==bundle.condition.protector_dose) ||
      conditionKeys.some(k => bundle.condition[k] && clean(values[k]) !== bundle.condition[k])) return null;
  const fields = {};
  for (const name of submissionFields) {
    const item = bundle.fields[name];
    if (item && clean(item.value) === clean(values[name])) fields[name] = item;
  }
  if (!Object.keys(fields).length) return null;
  const kept = {...bundle,fields};
  if (bundle.outcomes) {
    kept.outcomes = bundle.outcomes.filter(o => o.kind === 'fid' ? Boolean(fields.fid)
      : o.kind === 'drug_ld50' ? Boolean(fields.ld50_mgkg) : true);
  }
  return kept;
}
