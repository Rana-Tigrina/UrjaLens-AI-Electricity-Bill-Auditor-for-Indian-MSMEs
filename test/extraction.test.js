import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFields, pdfTextRows } from '../src/extraction.js';

const page = lines => ({ page: 2, method: 'pdf-text', lines });

test('keeps a page reference and handles utility columns without retaining adjacent data', () => {
  const result = extractFields([page([
    'Maharashtra State Electricity Distribution Co. Ltd.',
    'Tariff | 36 LT-V B II | Consumer | XXX',
    'Billed Demand | 23 | @ Rs. | 420.00',
    'Industrial | 4068.00 | 7.66 | 31160.88',
    'Meter | XXX | Energy Charges | 31160.88',
    'Wheeling Charge @ 1.52 | 6183.36',
    'Demand Charges | 9660.00',
    '09:00 Hrs - 17:00 Hrs | -1.1490 | 1249 | 32 | -1435.10',
    '17:00 Hrs - 24:00 Hrs | 1.9150 | 1264 | 35 | 2420.56',
  ])]);
  assert.deepEqual(result.values, {
    utility: 'MSEDCL', category: 'LT V(B)', demand: '23', units: '4068', energyCharge: '31160.88',
    wheelingCharge: '6183.36', demandCharge: '9660', daytime: '1249', dayRate: '-1.149',
    peak: '1264', peakRate: '1.915',
  });
  assert.equal(result.evidence.energyCharge.page, 2);
  assert.ok(!result.evidence.energyCharge.snippet.includes('XXX'));
});

test('reads common dates and leaves conflicting or malformed fields for review', () => {
  const result = extractFields([page([
    'Billing Start: 01/09/2026', 'Billing End: 2026-09-30', 'Billing Unit: kVAh',
    'Billed Energy: 4,200 kVAh', 'Billed Energy: 4100 kVAh', 'Billed Demand: 2,2 kVA',
    'Charges For Excess Demand 5400.00', 'Demand Charges 15,960.00',
  ])]);
  assert.deepEqual(result.values, {
    start: '2026-09-01', end: '2026-09-30', energyUnit: 'kVAh', demandCharge: '15960',
  });
  assert.equal(result.evidence.units.conflicting.length, 2);
});

test('orders PDF text visually and preserves gutters between columns', () => {
  const span = (str, x, y, width) => ({ str, transform: [1, 0, 0, 1, x, y], width });
  assert.deepEqual(pdfTextRows([
    span('23', 200, 80, 10), span('Billing details', 10, 100, 70), span('Billed', 10, 80, 25),
    span('Demand', 40, 81, 41),
  ]), ['Billing details', 'Billed Demand | 23']);
});
