import { tariff, tolerancePaise } from './tariff.js';

const inputLimit = 10_000_000;
const grouping = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/;

export const slots = [
  { key: 'night', time: '00:00–06:00', label: 'Night' },
  { key: 'morning', time: '06:00–09:00', label: 'Morning' },
  { key: 'daytime', time: '09:00–17:00', label: 'Daytime' },
  { key: 'peak', time: '17:00–24:00', label: 'Evening peak' },
];

export function scaled(value, decimals, { signed = false, limit = inputLimit } = {}) {
  const text = String(value ?? '').trim().replace(/−/g, '-');
  const negative = text.startsWith('-');
  const magnitude = signed ? text.replace(/^[+-]/, '') : text;
  if (!grouping.test(magnitude)) return null;
  const [whole, fraction = ''] = magnitude.replaceAll(',', '').split('.');
  if (fraction.length > decimals) return null;
  const number = Number(whole) * 10 ** decimals + Number(fraction.padEnd(decimals, '0'));
  if (!Number.isSafeInteger(number) || number > limit * 10 ** decimals) return null;
  return negative && number ? -number : number;
}

function calendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function multiplyAndRound(quantity, rate, denominator) {
  const divisor = BigInt(denominator);
  const product = BigInt(quantity) * BigInt(Math.abs(rate));
  const magnitude = Number((product + divisor / 2n) / divisor);
  return rate < 0 && magnitude ? -magnitude : magnitude;
}

function compare(key, label, quantityMilli, quantityUnit, ratePaise, billedPaise) {
  const expectedPaise = multiplyAndRound(quantityMilli, ratePaise, 1000);
  const variancePaise = billedPaise - expectedPaise;
  let status = 'match';
  if (variancePaise > tolerancePaise) status = 'above';
  if (variancePaise < -tolerancePaise) status = 'below';
  return { key, label, quantityMilli, quantityUnit, ratePaise, billedPaise, expectedPaise, variancePaise, status };
}

export function auditBill(input) {
  const errors = {};
  if (input.utility !== tariff.utility) errors.utility = 'This tariff version covers MSEDCL bills only.';
  if (input.category !== tariff.category) errors.category = 'Select LT V(B) general industry if it applies to the bill.';
  if (input.energyUnit !== tariff.energyUnit) errors.energyUnit = 'This audit requires billed energy in kVAh.';
  if (!input.eligible) errors.eligible = 'Confirm the billing and connection conditions to continue.';
  const loadMilli = scaled(input.load, 3);
  if (loadMilli === null || loadMilli <= 20000) errors.load = 'Enter the applicable load above 20 kW.';

  if (!calendarDate(input.start) || input.start < tariff.effectiveFrom || input.start > tariff.effectiveTo) {
    errors.start = 'Enter a start date within FY 2026–27.';
  }
  if (!calendarDate(input.end) || input.end > tariff.effectiveTo || input.end < tariff.effectiveFrom) {
    errors.end = 'Enter an end date within FY 2026–27.';
  } else if (!errors.start && input.end < input.start) {
    errors.end = 'The end date must be on or after the start date.';
  }

  const fields = { units: 3, demand: 3, energyCharge: 2, wheelingCharge: 2, demandCharge: 2 };
  const values = {};
  for (const [key, decimals] of Object.entries(fields)) {
    values[key] = scaled(input[key], decimals);
    if (values[key] === null) {
      errors[key] = 'Enter a nonnegative value with up to ' + decimals + ' decimal places.';
    }
  }
  if (Object.keys(errors).length) return { errors };

  const lines = [
    compare('energyCharge', 'Base energy', values.units, 'kVAh', tariff.energyPaisePerKvah, values.energyCharge),
    compare('wheelingCharge', 'Wheeling', values.units, 'kVAh', tariff.wheelingPaisePerKvah, values.wheelingCharge),
    compare('demandCharge', 'Demand', values.demand, 'kVA', tariff.demandPaisePerKvaMonth, values.demandCharge),
  ];
  return {
    tariffId: tariff.id,
    unitsMilli: values.units,
    tolerancePaise,
    lines,
    flagged: lines.filter(line => line.status !== 'match').length,
    billedSubtotalPaise: lines.reduce((sum, line) => sum + line.billedPaise, 0),
    expectedSubtotalPaise: lines.reduce((sum, line) => sum + line.expectedPaise, 0),
  };
}

function season(iso) {
  return Number(iso.slice(5, 7)) >= 4 && Number(iso.slice(5, 7)) <= 9 ? 'april-september' : 'october-march';
}

export function scenarioBasis(input, unitsMilli) {
  const quantities = slots.map(({ key }) => scaled(input[key], 3));
  const rates = { daytime: scaled(input.dayRate, 4, { signed: true, limit: 100 }),
    peak: scaled(input.peakRate, 4, { signed: true, limit: 100 }) };
  if (quantities.includes(null) || Object.values(rates).includes(null)) {
    return { reason: 'Enter all four slot quantities and both signed adjustments to model a shift.' };
  }
  if (Math.abs(quantities.reduce((sum, value) => sum + value, 0) - unitsMilli) > 1000) {
    return { reason: 'The four slot quantities must add up to billed energy within 1 kVAh.' };
  }
  if (season(input.start) !== season(input.end)) {
    return { reason: 'The billing period spans two ToD seasons. Use a bill within one season.' };
  }
  if (rates.daytime >= rates.peak) return { reason: 'Daytime needs a lower printed adjustment than evening peak.' };
  if (!quantities[3]) return { reason: 'The bill shows no evening peak usage to shift.' };
  return { quantitiesMilli: quantities, rateTenThousandths: rates };
}

export function estimateShift(basis, quantity) {
  if (basis.reason) return basis;
  const shiftedMilli = scaled(quantity, 3);
  if (shiftedMilli === null || shiftedMilli > basis.quantitiesMilli[3]) {
    return { reason: 'Enter an amount from zero up to the billed peak usage.' };
  }
  const spreadTenThousandths = basis.rateTenThousandths.peak - basis.rateTenThousandths.daytime;
  const savingPaise = multiplyAndRound(shiftedMilli, spreadTenThousandths, 100000);
  return { shiftedMilli, spreadTenThousandths, savingPaise };
}
