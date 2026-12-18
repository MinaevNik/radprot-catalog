import { setTimeout as delay } from 'node:timers/promises';
import { jatsPassages } from './jats.js';
import { parseJatsDocument } from './jats-document.js';
import { webUrl } from './submissions.js';

export class SourceError extends Error {}

export function publicationId(value) {
  const u = webUrl(value);
  if (!u || u.protocol !== 'https:' || u.port) return null;
  const med = u.hostname === 'pubmed.ncbi.nlm.nih.gov' ? /^\/(\d+)\/?$/ :
    u.hostname === 'www.ncbi.nlm.nih.gov' ? /^\/pubmed\/(\d+)\/?$/i :
    u.hostname === 'europepmc.org' ? /^\/article\/MED\/(\d+)\/?$/i : null;
  const pmid = med?.exec(u.pathname)?.[1];
  if (pmid) return { kind: 'PMID', id: pmid };
  const pmc = u.hostname === 'pmc.ncbi.nlm.nih.gov' ? /^\/articles\/(PMC\d+)\/?$/i :
    u.hostname === 'www.ncbi.nlm.nih.gov' ? /^\/pmc\/articles\/(PMC\d+)\/?$/i :
    u.hostname === 'europepmc.org' ? /^\/(?:articles|article\/PMC)\/(PMC\d+)\/?$/i : null;
  const pmcid = pmc?.exec(u.pathname)?.[1];
  return pmcid ? { kind: 'PMCID', id: pmcid.toUpperCase() } : null;
}

// Space starts across requests in this application process; respect a provider's Retry-After.
const schedule = new Map();
const retryAfter = new Map();
async function request(url, fetcher, accept, readBody, signal) {
  const host = url.hostname;
  const now = Date.now();
  const start = Math.max(schedule.get(host) || 0, now);
  if (start - now > 2000) throw new SourceError('API просит повторить запрос позднее.');
  schedule.set(host, start + 400);
  await delay(start - now, undefined, { signal });
  if ((retryAfter.get(host) || 0) > Date.now()) throw new SourceError('API просит повторить запрос позднее.');
  const response = await fetcher(url, { redirect: 'manual', signal, headers: {accept} });
  if (response.status === 429 || response.status === 503) {
    const retry = response.headers.get('retry-after') || '5';
    const until = /^\d+$/.test(retry) ? Date.now() + Number(retry)*1000 : Date.parse(retry);
    retryAfter.set(host, until || Date.now()+5000);
    schedule.set(host, Math.max(schedule.get(host), retryAfter.get(host)));
  }
  const type = response.headers.get('content-type') || '';
  const supported = type.toLowerCase().includes(accept) || (accept === 'application/xml' && /^text\/xml\b/i.test(type));
  if (!response.ok || !supported) {
    await response.body?.cancel();
    throw new SourceError('API источника вернул HTTP ' + response.status + ' или неподдерживаемый формат.');
  }
  return readBody(response, 2097152, () => new SourceError('Публикация превышает допустимый объём.'));
}

function normalize(text) {
  return String(text ?? '').replace(/\s+/gu,' ').trim();
}

function europeAbstract(html) {
  // Remove bibliographic markup only. A comparison such as p<0.01 is scientific text.
  return normalize(html?.replace(/<\/?(?:h[1-6]|p|br|div|li)\b[^>]*>/gi,' ')
    .replace(/<\/?(?:sub|sup|b|i|strong|em|italic|bold)\b[^>]*>/gi,'')
    .replace(/&(lt|gt|amp|nbsp|quot|apos);/g, (_, key) => ({lt:'<',gt:'>',amp:'&',nbsp:' ',quot:'"',apos:"'"}[key]))
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) => {
      const code = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1),16) : Number(n);
      return code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }));
}

function usable(text) {
  if (!text || /cookies must be enabled|checking your browser|captcha challenge/i.test(text)) {
    throw new SourceError('Научный текст недоступен: аннотация отсутствует или получена служебная страница.');
  }
  if (text.length <= 12000) return text;
  const prefix = text.slice(0,12000);
  const end = [...prefix.matchAll(/[.!?](?=\s|$)|\n/g)].at(-1)?.index;
  if (end === undefined) throw new SourceError('В доступном фрагменте нет законченного предложения.');
  return prefix.slice(0,end+1).trim();
}

export async function publicationText(reference, fetcher, readBody, makeSignal, { structured = false } = {}) {
  const article = publicationId(reference);
  if (!article) throw new SourceError('Укажите ссылку на конкретную статью PubMed или PMC с PMID или PMCID.');
  const {id, kind} = article;
  let firstFailure;
  let ncbiAbstract;
  try {
    if (kind === 'PMID') {
      const url = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi');
      url.search = new URLSearchParams({db:'pubmed', id, rettype:'medline', retmode:'text', tool:'RadProtCatalog'});
      const record = await request(url, fetcher, 'text/plain', readBody, makeSignal());
      if (record.match(/^PMID- +(\d+)\s*$/m)?.[1] !== id) throw new SourceError('Ответ NCBI не содержит запрошенный PMID.');
      const abstract = record.match(/^AB  - ([^\r\n]*(?:\r?\n {6}[^\r\n]*)*)/m)?.[1];
      return usable(normalize(abstract));
    }
    const url = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi');
    url.search = new URLSearchParams({db:'pmc',id:id.slice(3),retmode:'xml',tool:'RadProtCatalog'});
    const xml = await request(url, fetcher, 'application/xml', readBody, makeSignal());
    const document = structured ? parseJatsDocument(xml, id) : null;
    if (document?.hasBody && (document.sections.length || document.tables.length)) return document;
    const primary = usable(jatsPassages(xml,id));
    if (/^(?:METHODS|RESULTS)$/m.test(primary)) return primary;
    ncbiAbstract = primary;
  } catch (error) { firstFailure = error; }

  if (kind === 'PMCID') {
    try {
      const fullText = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/'+id+'/fullTextXML');
      const xml = await request(fullText, fetcher, 'application/xml', readBody, makeSignal());
      const document = structured ? parseJatsDocument(xml, id) : null;
      if (document?.hasBody && (document.sections.length || document.tables.length)) return document;
      return usable(jatsPassages(xml,id));
    } catch (error) {
      if (ncbiAbstract) return ncbiAbstract;
      firstFailure = new SourceError(firstFailure.message+'; Europe PMC (полный текст): '+error.message);
    }
  }
  try {
    const url = new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
    url.search = new URLSearchParams({query:kind === 'PMID' ? 'SRC:MED AND EXT_ID:'+id : 'PMCID:'+id,
      resultType:'core', format:'json', pageSize:'2'});
    const data = JSON.parse(await request(url, fetcher, 'application/json', readBody, makeSignal()));
    const row = data.resultList?.result?.find(r => kind === 'PMID' ? r.source === 'MED' && r.id === id : r.pmcid === id);
    return usable(europeAbstract(row?.abstractText));
  } catch (error) {
    throw new SourceError('Не удалось получить научный текст ('+kind+' '+id+'). NCBI: '+
      firstFailure.message+' Europe PMC: '+error.message);
  }
}
