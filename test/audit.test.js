import test from 'node:test';
import assert from 'node:assert/strict';
import { auditBill, estimateShift, scaled, scenarioBasis } from '../src/audit.js';
import { demoBill } from '../src/demo.js';

test('demo reproduces its stated energy difference and the other charges', () => {
  const audit = auditBill(demoBill);
  assert.deepEqual(audit.lines.map(line => [line.expectedPaise, line.variancePaise, line.status]), [
    [3217200, 75000, 'above'], [638400, 0, 'match'], [1596000, 0, 'match'],
  ]);
  assert.equal(audit.flagged, 1);
  assert.equal(audit.expectedSubtotalPaise, 5451600);
});

test('reconciles MSEDCL public example using its billed kVAh and kVA', () => {
  const audit = auditBill({ ...demoBill, start: '2026-11-01', end: '2026-11-30',
    units: '19316', demand: '68', energyCharge: '147960.56', wheelingCharge: '29360.32', demandCharge: '28560' });
  assert.equal(audit.flagged, 0);
});

test('opposite variances remain visible when the audited subtotal ties', () => {
  const audit = auditBill({ ...demoBill, wheelingCharge: '5634' });
  assert.equal(audit.billedSubtotalPaise, audit.expectedSubtotalPaise);
  assert.deepEqual(audit.lines.map(line => line.status), ['above', 'below', 'match']);
});

test('validates context, calendar dates and mandatory amounts', () => {
  const { errors } = auditBill({ ...demoBill, utility: 'Other', category: 'Other',
    energyUnit: 'kWh', eligible: false, load: '20.000', start: '2026-02-30', end: '2027-04-01', units: '' });
  assert.deepEqual(Object.keys(errors), ['utility', 'category', 'energyUnit', 'eligible', 'load', 'start', 'end', 'units']);
  assert.ok(auditBill({ ...demoBill, start: '2026-12-31', end: '2026-12-01' }).errors.end);
  assert.equal(auditBill({ ...demoBill, start: '2026-04-01', end: '2026-04-30', load: '20.001' }).errors, undefined);
  assert.equal(auditBill({ ...demoBill, start: '2027-03-01', end: '2027-03-31' }).errors, undefined);
});

test('decimal arithmetic rounds half-paise and includes a one-rupee tolerance', () => {
  const audit = auditBill({ ...demoBill, units: '0.25', energyCharge: '2.92', wheelingCharge: '1.39' });
  assert.equal(audit.lines[0].expectedPaise, 192);
  assert.equal(audit.lines[0].status, 'match');
  assert.equal(audit.lines[1].status, 'above');
  assert.equal(scaled(' 1,23,456.50 ', 2), 12345650);
  assert.equal(scaled('1,234,567.50', 2), 123456750);
  assert.equal(scaled('1,2,456', 2), null);
  assert.equal(scaled('-1.0', 2), null);
  assert.equal(scaled('0', 2), 0);
});

test('models only reconciled slots and feasible amounts', () => {
  const basis = scenarioBasis(demoBill, 4200000);
  assert.deepEqual(estimateShift(basis, '300'), { shiftedMilli: 300000, spreadTenThousandths: 30640, savingPaise: 91920 });
  assert.equal(estimateShift(basis, '0').savingPaise, 0);
  assert.equal(estimateShift(basis, '1800').savingPaise, 551520);
  assert.ok(estimateShift(basis, '1800.001').reason);
  assert.ok(scenarioBasis({ ...demoBill, dayRate: '2' }, 4200000).reason);
  assert.ok(scenarioBasis({ ...demoBill, night: '' }, 4200000).reason);
  assert.ok(scenarioBasis(demoBill, 4201001).reason);
  assert.ok(scenarioBasis({ ...demoBill, end: '2026-10-01' }, 4200000).reason);
});

test('rounds a large ToD scenario accurately just below a half-paise', () => {
  const basis = {
    quantitiesMilli: [0, 0, 0, 10_000_000_000],
    rateTenThousandths: { daytime: -999999, peak: 1000000 },
  };
  assert.equal(estimateShift(basis, '9999950.001').savingPaise, 199998900020);
});
