import { SaxesParser } from 'saxes';

// Read article identifiers and primary prose only. References, tables and figure captions
// can describe different experiments. They are deliberately outside the current extractor.
export function jatsPassages(xml, pmcid) {
  const parser = new SaxesParser();
  const stack = [];
  const passages = { ABSTRACT:[], RESULTS:[], METHODS:[] };
  let matching = false;
  let articleFound = false;
  let captured = null;
  const classify = name => /\bresults?\b/i.test(name) ? 'RESULTS'
    : /\b(methods?|materials?|experimental procedures)\b/i.test(name) ? 'METHODS' : '';
  parser.on('opentag', tag => {
    const parent = stack.at(-1);
    const {name,attributes} = tag;
    const excluded = parent?.excluded || ['back','ref-list','fig','table-wrap','sub-article','supplementary-material'].includes(name);
    const frame = {name,excluded,section:parent?.section || ''};
    if (name === 'article') {
      if (articleFound) throw new Error('В ответе присутствует несколько статей.');
      articleFound = true;
    }
    if (name === 'abstract') frame.section = 'ABSTRACT';
    if (name === 'sec') frame.section = classify(attributes['sec-type'] || '') || frame.section;
    stack.push(frame);
    if (excluded || captured) return;
    if (name === 'article-id' && parent?.name === 'article-meta' && ['pmc','pmcid','pmcaid'].includes(attributes['pub-id-type'])) {
      captured = {kind:'id',frame,text:''};
    } else if (name === 'title' && parent?.name === 'sec') {
      captured = {kind:'title',frame,text:''};
    } else if (name === 'p' && passages[frame.section]) {
      captured = {kind:'p',frame,text:''};
    }
  });
  const append = chunk => { if (captured && !stack.at(-1)?.excluded) captured.text += chunk; };
  parser.on('text',append);
  parser.on('cdata',append);
  parser.on('closetag', () => {
    const frame = stack.pop();
    if (captured?.frame !== frame) return;
    const normalized = captured.text.replace(/\s+/gu,' ').trim();
    if (captured.kind === 'id' && normalized.replace(/^PMC/i,'') === pmcid.slice(3)) matching = true;
    if (captured.kind === 'title') {
      const section = stack.at(-1);
      section.section ||= classify(normalized);
    }
    if (captured.kind === 'p' && normalized) passages[frame.section].push(normalized);
    captured = null;
  });
  parser.write(xml).close();
  if (!matching) throw new Error('Полный текст не содержит запрошенный PMCID.');
  // Leave room for results and methods even when the article has a long structured abstract.
  return Object.entries(passages).flatMap(([section,paragraphs]) => {
    const limit = {ABSTRACT:3500,RESULTS:5000,METHODS:3400}[section];
    const text = paragraphs.join('\n');
    const excerpt = text.length <= limit ? text : text.slice(0,limit).replace(/[^.!?\n]+$/u,'').trim();
    return excerpt ? [section+'\n'+excerpt] : [];
  }).join('\n');
}
