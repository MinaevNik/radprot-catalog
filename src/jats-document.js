import { SaxesParser } from 'saxes';
import { buildTableGrid } from './jats-table.js';

const nonProse = new Set(['table-wrap', 'table-wrap-group', 'table', 'fig', 'ref-list', 'back',
  'sub-article', 'supplementary-material', 'boxed-text']);
const tableExcluded = new Set(['front', 'fig', 'ref-list', 'sub-article', 'supplementary-material']);
const normalize = text => text.replace(/\s+/gu, ' ').trim();

function xmlTree(xml) {
  const root = { name: '', attributes: {}, children: [] };
  const stack = [root];
  const parser = new SaxesParser();
  parser.on('opentag', ({name, attributes}) => {
    const node = { name: name.split(':').at(-1), attributes, children: [] };
    stack.at(-1).children.push(node);
    stack.push(node);
  });
  const append = value => stack.at(-1).children.push(value);
  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', () => stack.pop());
  parser.write(xml).close();
  return root;
}

const elements = node => (node?.children || []).filter(child => typeof child !== 'string');
const children = (node, name) => elements(node).filter(child => child.name === name);
const first = (node, name) => children(node, name)[0];
function descendants(node, name, excluded = new Set()) {
  return elements(node).flatMap(child => excluded.has(child.name) ? []
    : child.name === name ? [child] : descendants(child, name, excluded));
}

function text(node, omitMarkers = false) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (omitMarkers && (node.name === 'fn' || (node.name === 'xref' && node.attributes['ref-type'] !== 'table'))) return '';
  const value = node.children.map(child => text(child, omitMarkers)).join('');
  return ['p', 'title', 'break', 'list-item'].includes(node.name) ? ' ' + value + ' ' : value;
}

function proseKind(kind) {
  if (/abstract/i.test(kind)) return 'ABSTRACT';
  if (/result/i.test(kind)) return 'RESULTS';
  if (/methods?|materials?|experimental procedures/i.test(kind)) return 'METHODS';
  if (/discussion|conclusion/i.test(kind)) return 'DISCUSSION';
  return 'OTHER';
}

function proseSections(node, title, kind) {
  const sections = [];
  let paragraphs = [];
  const flush = () => {
    if (paragraphs.length) sections.push({ title, kind, paragraphs });
    paragraphs = [];
  };
  function visit(parent) {
    for (const child of elements(parent)) {
      if (nonProse.has(child.name) || child.name === 'title') continue;
      if (child.name === 'sec') {
        flush();
        const heading = normalize(text(first(child, 'title')));
        const classified = proseKind(child.attributes['sec-type'] || heading);
        sections.push(...proseSections(child, heading || title, classified === 'OTHER' ? kind : classified));
      } else if (child.name === 'p') {
        const value = normalize(text(child, true));
        if (value) paragraphs.push(value);
      } else {
        visit(child);
      }
    }
  }
  visit(node);
  flush();
  return sections;
}

function parseTables(article, pmcid) {
  const wrappers = descendants(article, 'table-wrap', tableExcluded);
  const ids = new Set();
  return wrappers.flatMap((wrapper, index) => {
    const anchor = wrapper.attributes.id || wrapper.attributes['xml:id'] || '';
    const id = anchor && !ids.has(anchor) ? anchor : 'table-' + (index + 1);
    ids.add(id);
    const label = normalize(text(first(wrapper, 'label')));
    const caption = normalize(text(first(wrapper, 'caption')));
    const foot = first(wrapper, 'table-wrap-foot');
    const notes = descendants(wrapper, 'fn').map(fn => ({
      id: fn.attributes.id || '', label: normalize(text(first(fn, 'label'))), text: normalize(text(fn)),
    }));
    const note = normalize(text(foot));
    const url = 'https://pmc.ncbi.nlm.nih.gov/articles/' + pmcid + '/' +
      (id === anchor ? '#' + encodeURIComponent(anchor) : '');
    const metadata = { id, label, caption, notes, note, url, pmcid };
    const table = descendants(wrapper, 'table')[0];
    if (!table || !descendants(table, 'tr').length) return [{ ...metadata, unsupported: true }];
    const rows = [];
    function readRows(node, zone) {
      for (const child of elements(node)) {
        if (child.name === 'tr') {
          rows.push({ zone, cells: elements(child).filter(cell => ['td', 'th'].includes(cell.name)).map(cell => {
            const xrefs = descendants(cell, 'xref').filter(xref => xref.attributes['ref-type'] === 'table-fn');
            return { tag: cell.name, ...cell.attributes, raw: normalize(text(cell)),
              valueText: normalize(text(cell, true)),
              footnotes: xrefs.flatMap(xref => (xref.attributes.rid || '').split(/\s+/).filter(Boolean)) };
          }) });
        } else if (['thead', 'tbody', 'tfoot'].includes(child.name)) {
          readRows(child, child.name);
        }
      }
    }
    readRows(table, 'tbody');
    return [{ ...metadata, ...buildTableGrid(rows) }];
  });
}

export function parseJatsDocument(xml, pmcid) {
  const root = xmlTree(xml);
  const articles = descendants(root, 'article');
  if (articles.length !== 1) throw new Error('В ответе должен быть XML одной статьи.');
  const article = articles[0];
  const meta = first(first(article, 'front'), 'article-meta');
  const matches = children(meta, 'article-id').some(id => ['pmc', 'pmcid', 'pmcaid'].includes(id.attributes['pub-id-type'])
    && normalize(text(id)).replace(/^PMC/i, '') === pmcid.slice(3));
  if (!matches) throw new Error('Полный текст не содержит запрошенный PMCID.');
  const title = normalize(text(first(first(meta, 'title-group'), 'article-title')));
  const abstracts = children(meta, 'abstract').flatMap(node => proseSections(node, normalize(text(first(node, 'title'))), 'ABSTRACT'));
  const body = first(article, 'body');
  return {
    pmcid, title, hasBody: Boolean(body),
    sections: [...abstracts, ...proseSections(body, '', 'OTHER')],
    tables: parseTables(article, pmcid),
  };
}

export function prosePackets(document, limit = 5200) {
  const packets = [];
  for (const {kind, title, paragraphs} of document.sections) {
    const heading = kind + (title ? '\n' + title : '');
    let packet = heading;
    for (const paragraph of paragraphs) {
      const pieces = paragraph.match(/\S+(?:\s+|$)/gu) || [];
      let line = '';
      for (const piece of pieces) {
        if (line && packet.length + line.length + piece.length > limit) {
          packets.push(packet + '\n' + line.trim());
          packet = heading;
          line = '';
        }
        if (!line && packet.length + piece.length > limit && packet !== heading) {
          packets.push(packet);
          packet = heading;
        }
        line += piece;
      }
      if (line) packet += '\n' + line.trim();
    }
    if (packet !== heading) packets.push(packet);
  }
  return packets;
}
