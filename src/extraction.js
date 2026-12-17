import { scaled } from './audit.js';

const number = '([+−-]?[0-9][0-9,.]*)';
const amount = '(?:₹|Rs\\.?|INR)?\\s*' + number + '(?![0-9,.])';
const labelEnd = '\\s*[:|]?\\s*';

function pattern(label, suffix = '') {
  return new RegExp('(?:^|[|]\\s*)(' + label + ')' + labelEnd + amount + suffix, 'i');
}

const fields = [
  ['load', pattern('(?:Sanctioned|Applicable|Supply) Load', '\\s*kW\\b'), 3],
  ['units', pattern('Billed (?:Energy|Units)', '\\s*kVAh\\b'), 3],
  ['units', pattern('Industrial', '\\s+' + number + '\\s+' + number), 3],
  ['demand', pattern('Billed Demand', '(?:\\s*kVA\\b|\\s*@|\\s*$)'), 3],
  ['energyCharge', pattern('(?:Base )?Energy Charges?', '(?:\\s*\\||\\s*$)'), 2],
  ['wheelingCharge', pattern('Wheeling Charges?(?:\\s*@\\s*[0-9]+\\.[0-9]+)?', '(?:\\s*\\||\\s*$)'), 2],
  ['demandCharge', pattern('Demand Charges?', '(?:\\s*\\||\\s*$)'), 2],
  ['night', pattern('Night(?: Energy)?', '\\s*kVAh\\b'), 3],
  ['morning', pattern('Morning(?: Energy)?', '\\s*kVAh\\b'), 3],
  ['daytime', pattern('Daytime(?: Energy)?', '\\s*kVAh\\b'), 3],
  ['peak', pattern('Peak(?: Energy)?', '\\s*kVAh\\b'), 3],
  ['dayRate', pattern('Daytime Adjustment', '\\s*(?:Rs/|INR/|₹/)?kVAh\\b'), 4],
  ['peakRate', pattern('Peak Adjustment', '\\s*(?:Rs/|INR/|₹/)?kVAh\\b'), 4],
];
const dateFields = [
  ['start', /(?:^|\|\s*)(?:Billing Start|Period From)\s*[:|]?\s*(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/i],
  ['end', /(?:^|\|\s*)(?:Billing End|Period To)\s*[:|]?\s*(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/i],
];
const slotRows = [
  ['night', '00:00', '06:00'], ['morning', '06:00', '09:00'],
  ['daytime', '09:00', '17:00', 'dayRate'], ['peak', '17:00', '24:00', 'peakRate'],
].map(([key, start, end, rate]) => ({
  key, rate,
  label: new RegExp('^(' + start + '(?:\\s*Hrs)?\\s*[-–]\\s*' + end + '(?:\\s*Hrs)?)(?:\\s*\\||$)', 'i'),
  regex: new RegExp('(?:^|\\|\\s*)(' + start + '(?:\\s*Hrs)?\\s*[-–]\\s*' + end +
    '(?:\\s*Hrs)?)\\s*[|:]?\\s*' + number + '\\s*(?:\\|\\s*|\\s+)' + number, 'i'),
}));
const slotHeader = /^TOD Tariffs?\s*\|\s*Rate\s*\|\s*Units\s*\|\s*Demand\s*\|\s*Charges\b/i;
const slotValues = /^([+−-]?\d+\.\d{4})\s*\|\s*([\d,.]+)\s*\|\s*[\d,.]+\s*\|\s*[+−-]?[\d,]+\.\d{2}(?:\s*\||$)/;

export function extractFields(pages) {
  const candidates = new Map();
  function add(key, candidate, snippet, page, method) {
    if (!candidates.has(key)) candidates.set(key, new Map());
    const values = candidates.get(key);
    if (!values.has(candidate)) values.set(candidate, { candidate, snippet, page, method });
  }

  for (const { page, method, lines } of pages) {
    const rows = lines.map(line => line.normalize('NFKC').replace(/\s+/g, ' ').trim()
      .replace(/\s*\|\s*/g, ' | '));
    let slotHeaderIndex = -1;
    for (const [index, pdfCells] of rows.entries()) {
      const tableText = pdfCells.replace(/\s*\|\s*/g, ' ');
      const utility = pdfCells.match(/^(?:Utility\s*:\s*)?(MSEDCL|Mahavitaran|Maharashtra State Electricity Distribution (?:Co\.|Company))/i);
      const category = pdfCells.match(/(?:^|\|\s*)(?:Tariff|Category)\s*[:|]?\s*(?:[x*]{2,}\s+)?(?:\d+\s+)?(LT\s*[-–]?\s*V\s*\(?\s*B\s*\)?)(?![a-z])/i);
      const unit = pdfCells.match(/^(?:Billing|Energy) Unit\s*[:|]?\s*(kVAh)\b/i)
        ?? pdfCells.match(/^Billed (?:Energy|Units)\s*[:|]?\s*[0-9,.]+\s*(kVAh)\b/i);
      if (utility) add('utility', 'MSEDCL', utility[0], page, method);
      if (category) add('category', 'LT V(B)', category[0].trim(), page, method);
      if (unit) add('energyUnit', 'kVAh', unit[0], page, method);
      for (const [key, regex] of dateFields) {
        const match = pdfCells.match(regex);
        if (match) {
          const value = match[1].includes('/') ? match[1].split('/').reverse().join('-') : match[1];
          add(key, value, match[0].trim(), page, method);
        }
      }

      for (const [key, regex, decimals] of fields) {
        let match = pdfCells.match(regex);
        if (!match && key === 'units' && regex.source.includes('Industrial')) {
          match = tableText.match(regex);
        }
        if (!match && key === 'demand') match = tableText.match(regex);
        if (!match) continue;
        const parsed = scaled(match[2], decimals, { signed: key.endsWith('Rate') });
        if (parsed !== null) add(key, String(parsed / 10 ** decimals), match[0].trim(), page, method);
      }
      if (slotHeader.test(pdfCells)) slotHeaderIndex = index;
      for (const { key, rate, regex, label } of slotRows) {
        const inline = pdfCells.match(regex);
        const nearbyTable = slotHeaderIndex >= 0 && index - slotHeaderIndex <= 18;
        const slot = nearbyTable && pdfCells.match(label);
        const following = slot && rows[index + 1]?.match(slotValues);
        if (!inline && !following) continue;
        const [rateText, unitsText] = inline ? inline.slice(2) : following.slice(1);
        const snippet = (inline ? inline[1] : slot[1]) + ' | Rate ' + rateText + ' | Units ' + unitsText;
        const units = scaled(unitsText, 3);
        const adjustment = scaled(rateText, 4, { signed: true, limit: 100 });
        if (units !== null) add(key, String(units / 1000), snippet, page, method);
        if (rate && adjustment !== null) add(rate, String(adjustment / 10000), snippet, page, method);
      }
    }
  }

  const values = {};
  const evidence = {};
  for (const [key, valuesByCandidate] of candidates) {
    if (valuesByCandidate.size === 1) {
      const item = valuesByCandidate.values().next().value;
      values[key] = item.candidate;
      evidence[key] = { ...item, origin: 'document' };
    } else {
      evidence[key] = { origin: 'reviewer', conflicting: [...valuesByCandidate.values()] };
    }
  }
  return { values, evidence };
}

export function pdfTextRows(items) {
  const rows = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [, , , , x, y] = item.transform;
    const row = rows.find(entry => Math.abs(entry.y - y) < 2);
    const piece = { text: item.str.trim(), x, width: item.width };
    if (row) row.pieces.push(piece);
    else rows.push({ y, pieces: [piece] });
  }
  return rows.sort((a, b) => b.y - a.y).map(({ pieces }) => {
    pieces.sort((a, b) => a.x - b.x);
    return pieces.map((piece, index) => {
      if (!index) return piece.text;
      const previous = pieces[index - 1];
      const gap = piece.x - previous.x - previous.width;
      return (gap > 14 ? ' | ' : ' ') + piece.text;
    }).join('');
  });
}
