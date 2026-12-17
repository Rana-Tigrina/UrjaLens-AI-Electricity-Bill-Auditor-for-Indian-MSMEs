import { readFileSync, writeFileSync } from 'node:fs';
import { demoBill as bill } from '../src/demo.js';

const delhi = process.argv.includes('--delhi');
const delhiBill = delhi ? JSON.parse(readFileSync(new URL('../urjalens/demo.json', import.meta.url), 'utf8')) : null;

const commands = [];
const escape = value => String(value).replace(/[\\()]/g, '\\$&');
function text(x, y, size, value, bold = false) {
  commands.push('BT /' + (bold ? 'Bold' : 'Body') + ' ' + size + ' Tf ' + x + ' ' + y +
    ' Td (' + escape(value) + ') Tj ET');
}
function section(y, heading, lines) {
  commands.push('0.92 0.95 0.88 rg 44 ' + (y - 10) + ' 524 23 re f', '0.10 0.22 0.17 rg');
  text(53, y - 2, 11, heading, true);
  for (const [index, line] of lines.entries()) text(54, y - 30 - 20 * index, 12, line);
}

commands.push('0.10 0.23 0.18 rg 0 680 612 112 re f', '1 1 1 rg');
text(44, 750, 24, 'UrjaLens | Sample electricity bill', true);
text(44, 722, 13, 'Synthetic workshop account for demonstrating the audit.');
text(44, 702, 11, 'Demonstration only. No payment is due.');

if (delhi) {
  section(650, 'Delhi account and billing period', [
    'Utility: ' + delhiBill.utility, 'Tariff: ' + delhiBill.category,
    'Billing Start: ' + delhiBill.start, 'Billing End: ' + delhiBill.end,
  ]);
  section(525, 'Metered energy and printed charges', [
    'Metered Energy: ' + delhiBill.total_kvah + ' kVAh',
    'Grid Import: ' + delhiBill.import_kwh + ' kWh',
    'Sanctioned Load: ' + delhiBill.sanctioned_kva + ' kVA',
    'Contract Demand: ' + delhiBill.contract_kva + ' kVA',
    'Maximum Demand: ' + delhiBill.measured_kva + ' kVA',
    'Energy Charges: INR ' + delhiBill.billed_energy,
    'Fixed Charges: INR ' + delhiBill.billed_fixed,
    'Excess Demand Surcharge: INR ' + delhiBill.billed_excess,
  ]);
  section(325, 'Summer time-of-day readings', [
    'Peak Energy: ' + delhiBill.peak_kvah + ' kVAh',
    'Off-Peak Energy: ' + delhiBill.offpeak_kvah + ' kVAh',
    'Normal Energy: ' + delhiBill.normal_kvah + ' kVAh',
    'Net ToD Adjustment: INR ' + delhiBill.billed_tod,
  ]);
} else {
  section(650, 'Connection and billing period', [
    'Utility: ' + bill.utility, 'Tariff: ' + bill.category, 'Applicable Load: ' + bill.load + ' kW',
    'Billing Unit: ' + bill.energyUnit, 'Billing Start: ' + bill.start, 'Billing End: ' + bill.end,
  ]);
  section(492, 'Billed readings and component charges', [
    'Billed Energy: ' + bill.units + ' kVAh', 'Billed Demand: ' + bill.demand + ' kVA',
    'Energy Charges: INR ' + bill.energyCharge, 'Wheeling Charge: INR ' + bill.wheelingCharge,
    'Demand Charges: INR ' + bill.demandCharge,
  ]);
  section(350, 'Time-of-day readings and printed adjustments', [
    'Night Energy: ' + bill.night + ' kVAh', 'Morning Energy: ' + bill.morning + ' kVAh',
    'Daytime Energy: ' + bill.daytime + ' kVAh', 'Peak Energy: ' + bill.peak + ' kVAh',
    'Daytime Adjustment: ' + bill.dayRate + ' INR/kVAh', 'Peak Adjustment: ' + bill.peakRate + ' INR/kVAh',
  ]);
}
text(44, 160, 10, 'The base energy charge contains an intentional discrepancy for the demo.');
text(44, 142, 10, 'This document uses invented consumption and contains no customer data.');

const stream = commands.join('\n') + '\n';
const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /Body 4 0 R /Bold 5 0 R >> >> /Contents 6 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  '<< /Length ' + Buffer.byteLength(stream) + ' >>\nstream\n' + stream + 'endstream',
];
let pdf = '%PDF-1.4\n';
const offsets = ['0000000000 65535 f \n'];
for (const [index, object] of objects.entries()) {
  offsets.push(String(Buffer.byteLength(pdf)).padStart(10, '0') + ' 00000 n \n');
  pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
}
const xref = Buffer.byteLength(pdf);
pdf += 'xref\n0 ' + offsets.length + '\n' + offsets.join('') +
  'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
writeFileSync(new URL(delhi ? '../public/urjalens-delhi-demo.pdf' : '../public/urjalens-synthetic-bill.pdf', import.meta.url), pdf);
