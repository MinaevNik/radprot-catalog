const maxColumns = 160;
const maxRows = 4000;
const maxSlots = 80_000;

function span(value, remaining) {
  if (value == null || value === '1') return 1;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > remaining) return 0;
  return Number(value);
}

export function buildTableGrid(rows) {
  const grid = [];
  const cells = [];
  let slots = 0;
  if (rows.length > maxRows) return { unsupported: true };
  for (const [r, row] of rows.entries()) {
    grid[r] ||= [];
    let c = 0;
    for (const raw of row.cells) {
      while (grid[r][c]) c++;
      const height = span(raw.rowspan, rows.length - r);
      const width = span(raw.colspan, maxColumns - c);
      slots += height * width;
      if (!height || !width || c >= maxColumns || slots > maxSlots) return { unsupported: true };
      const cell = { ...raw, row: r + 1, column: c + 1, rowspan: height, colspan: width, zone: row.zone,
        width, height };
      for (let i = r; i < r + height; i++) {
        grid[i] ||= [];
        for (let j = c; j < c + width; j++) {
          if (grid[i][j]) return { unsupported: true };
          grid[i][j] = cell;
        }
      }
      cells.push(cell);
      c += width;
    }
  }
  return { grid, cells };
}

const sign = '[+−-]?';
const number = sign + '(?:\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|(?:\\d+(?:[.,]\\d+)?|[.,]\\d+))(?:[eE][+−-]?\\d+)?';
const numeric = new RegExp('^([<>≤≥~≈]?)\\s*(' + number + ')(?:\\s*(±|\\+/-)\\s*(' + number +
  '))?(?:\\s*(%|[cm]?Gy|mGy|µM|μM|mM|nm|µg|μg|mg|g))?\\s*([*#†‡§¶a-z, ]*)$', 'iu');
const range = new RegExp('^(' + number + ')\\s*\\(\\s*(' + number + ')\\s*(?:[,;–—]|\\s-\\s|\\bto\\b)\\s*(' + number + ')\\s*\\)\\s*([*†‡§¶]*)$', 'iu');

const parenthetical = new RegExp('^(' + number + ')\\s*\\(\\s*(' + number + ')\\s*\\)\\s*([*†‡§¶]*)$', 'iu');

function numberText(value) {
  const raw = value.replace(/−/g, '-');
  return /^[+-]?[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(raw) && /\..|,\d{3},/.test(raw)
    ? raw.replace(/,/g, '') : raw.replace(',', '.');
}

function statisticalContext(labels) {
  const text = labels.join(' ');
  const types = [
    [/\b(?:SEM|SE|standard error)\b/i, 'SE'],
    [/\b(?:SD|standard deviation)\b/i, 'SD'],
    [/\b(?:IQR|interquartile range)\b/i, 'IQR'],
    [/\b(?:CI|confidence interval)\b/i, 'CI'],
  ].filter(([rule]) => rule.test(text));
  return types.length === 1 ? types[0][1] : '';
}

export function readTableValue(raw, labels = []) {
  const stats = statisticalContext(labels);
  const interval = range.exec(raw);
  if (interval) return { value: numberText(interval[1]), interval: interval.slice(2, 4).map(numberText),
    statistic: stats || 'interval', marker: interval[4] };
  const companion = parenthetical.exec(raw);
  if (companion && ['SE', 'SD'].includes(stats)) return { value: numberText(companion[1]),
    spread: numberText(companion[2]), statistic: stats, marker: companion[3] };
  const leading = raw.match(/^[*#†‡§¶]+/)?.[0] || '';
  const match = numeric.exec(raw.slice(leading.length).trim());
  if (!match) return null;
  const [, comparator, value, operator, spread, unit, marker] = match;
  // Only short conventional significance markers are accepted after a number.
  if (marker.trim() && !/^(?:[*#†‡§¶]+|[a-z](?:[, ]+[a-z])*)$/u.test(marker.trim())) return null;
  if ([value, spread].some(token => /^[+−-]?[1-9]\d{0,2},\d{3}$/.test(token || ''))) return null;
  const result = { value: numberText(value), comparator, explicitUnit: unit || '', marker: leading + marker.trim() };
  if (operator) Object.assign(result, { spread: numberText(spread), statistic: stats || 'unspecified' });
  return result;
}

function unitIn(label) {
  const withoutExposure = label.replace(/\b\d+(?:[.,]\d+)?\s*[cm]?Gy\b/gi, '');
  const units = [...withoutExposure.matchAll(/(?<![\p{L}\d])(?:[×x]\s*10(?:\^?\+?\d+|[²³⁶⁹])\s*)?(?:[a-zµμ]+(?:\/[a-zµμ]+)+(?: protein| tissue)?|(?:n|m|µ|μ)M|(?:c|m)?Gy)(?![\p{L}\d])|%/giu)]
    .map(match => match[0]);
  return [...new Set(units)].length === 1 ? units[0] : '';
}

function rowUnit(row, note) {
  for (const cell of [...row].reverse()) {
    const label = cell.raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const explicit = new RegExp(label + '\\s+(?:(?:is|are)\\s+)?expressed\\s+(?:as|in)\\s+([^.;)]+)', 'iu').exec(note);
    if (explicit) return unitIn(explicit[1]);
  }
  return '';
}

export const located = cell => ({ row: cell.row, column: cell.column, text: cell.raw });
const across = cell => cell && cell.width > 1 && cell.column === 1;

function tableAxes(table) {
  const headers = new Set(table.cells.filter(cell => cell.zone === 'thead'
    || cell.scope === 'col' || cell.scope === 'colgroup'));
  if (!headers.size) {
    for (const row of table.grid) {
      const unique = [...new Set(row.filter(Boolean))];
      if (unique.length < 2) continue;
      if (unique.some(cell => readTableValue(cell.valueText))) break;
      unique.forEach(cell => headers.add(cell));
    }
  }
  const headerIds = new Map(table.cells.filter(cell => cell.id).map(cell => [cell.id, cell]));
  return { headers, headerIds };
}

export function tableMeasurements(table) {
  if (!table.grid) return [];
  const { headers, headerIds } = tableAxes(table);
  const width = Math.max(...table.grid.map(row => row.length));
  const byColumn = Array.from({length: width}, (_, index) => [...headers]
    .filter(cell => cell.column - 1 <= index && cell.column - 1 + cell.width > index && cell.raw));
  const activeSection = new Map();
  let section = null;
  for (const [index, row] of table.grid.entries()) {
    if (row[0]?.raw && !headers.has(row[0]) && (across(row[0]) && row[0].width === width
        || row.length > 1 && row.slice(1).every(cell => !cell?.raw))) section = row[0];
    activeSection.set(index + 1, section);
  }
  return table.cells.flatMap(cell => {
    if (headers.has(cell) || cell.zone === 'tfoot' || cell.scope === 'row' || cell.scope === 'rowgroup'
        || cell.width !== 1 || cell.height !== 1 || cell.column === 1) return [];
    const linked = (cell.headers || '').split(/\s+/).map(id => headerIds.get(id)).filter(Boolean);
    const column = [...new Set([...byColumn[cell.column - 1], ...linked.filter(h => headers.has(h))])]
      .filter(header => header.row < cell.row);
    // A row's first column can be a numeric dose or subject identifier. Further descriptors
    // are leading text cells up to the first number, or explicit row header references.
    const left = [...new Set(table.grid[cell.row - 1].slice(0, cell.column - 1).filter(Boolean))];
    const firstValue = left.findIndex((entry, i) => i > 0 && readTableValue(entry.valueText));
    const leading = left.slice(0, firstValue < 0 ? left.length : firstValue)
      .filter(entry => entry.raw && !headers.has(entry));
    const row = [...new Set([activeSection.get(cell.row), ...leading, ...linked.filter(h => !headers.has(h))])]
      .filter(Boolean);
    if (!row.length || !column.length) return [];
    const columnTexts = column.map(entry => entry.raw);
    const stats = [columnTexts.join(' '), table.caption, table.note];
    const value = readTableValue(cell.valueText, stats);
    if (!value) return [];
    const columnUnit = unitIn(columnTexts.at(-1));
    const sharedUnit = unitIn(table.caption);
    const unit = value.explicitUnit || columnUnit || rowUnit(row, table.note) || sharedUnit ||
      (/\bpercentage\b/i.test(columnTexts.at(-1)) || /\bpercentage of\b/i.test(table.caption) ? '%' : '');
    const notes = table.notes.filter(note => cell.footnotes.includes(note.id));
    return [{ ...value, unit, group: { row: row.map(located), column: column.map(located) }, origin: {
      pmcid: table.pmcid, tableId: table.id, url: table.url, row: cell.row, column: cell.column,
      headings: columnTexts, raw: cell.raw, label: table.label, caption: table.caption,
      ...(notes.length ? { notes } : {}),
    } }];
  });
}
