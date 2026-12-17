import './styles.css';
import { auditBill, estimateShift, scenarioBasis, slots } from './audit.js';
import { demoBill } from './demo.js';
import { tariff } from './tariff.js';

const byId = id => document.getElementById(id);
const dialog = byId('review-dialog');
const form = byId('bill-form');
const report = byId('report');
const activity = byId('activity');
const fileInput = byId('bill-file');
const moneyFormat = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 2,
});
const quantityFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });
const rateFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 });
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const currency = paise => moneyFormat.format(paise / 100);
const quantity = milli => quantityFormat.format(milli / 1000);
const signedCurrency = paise => paise > 0 ? '+' + currency(paise) : currency(paise);
const rate = tenThousandths => (tenThousandths < 0 ? '−₹' : '₹') + rateFormat.format(Math.abs(tenThousandths) / 10000);
const date = iso => dateFormat.format(new Date(iso + 'T00:00:00Z'));

const fieldGroups = [
  ['account-fields', [
    ['utility', 'Utility', [['MSEDCL', 'MSEDCL'], ['other', 'Other utility']]],
    ['category', 'Tariff category', [['LT V(B)', 'LT V(B) industry'], ['other', 'Other category']]],
    ['energyUnit', 'Billed energy unit', [['kVAh', 'kVAh'], ['kWh', 'kWh'], ['other', 'Other unit']]],
    ['load', 'Applicable load (kW)'],
    ['start', 'First billed day', 'date'],
    ['end', 'Last billed day', 'date'],
  ]],
  ['charge-fields', [
    ['units', 'Billed energy (kVAh)'], ['demand', 'Billed demand (kVA)'],
    ['energyCharge', 'Base energy charge (₹)'], ['wheelingCharge', 'Wheeling charge (₹)'],
    ['demandCharge', 'Demand charge (₹)'],
  ]],
  ['tod-fields', [
    ...slots.map(slot => [slot.key, slot.time + ' (kVAh)']),
    ['dayRate', 'Daytime adjustment (₹/kVAh)'], ['peakRate', 'Evening peak adjustment (₹/kVAh)'],
  ]],
  ['eligibility', [
    ['eligible', 'This is an ordinary full monthly cycle on standard supply, with no open access, net metering or special tariff arrangement.', 'checkbox'],
  ]],
];

const fields = new Map();
let draft;
let evidence;
let source;
let result;
let basis;
let shift;
let uploadController;
let reviewTrigger;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function buildFields() {
  for (const [target, specifications] of fieldGroups) {
    for (const [key, name, type] of specifications) {
      const box = element('div', type === 'checkbox' ? 'field confirm' : 'field');
      const label = element('label', '', name);
      const hint = element('span', 'field-hint');
      const error = element('span', 'field-error');
      const choices = Array.isArray(type);
      const input = element(choices ? 'select' : 'input');
      input.id = 'input-' + key;
      input.name = key;
      label.htmlFor = input.id;
      if (choices) {
        input.add(new Option('Select…', ''));
        for (const [value, text] of type) input.add(new Option(text, value));
      } else {
        input.type = type ?? 'text';
        if (!type) input.inputMode = 'decimal';
      }
      hint.id = key + '-hint';
      error.id = key + '-error';
      input.setAttribute('aria-describedby', hint.id + ' ' + error.id);
      if (type === 'checkbox') box.append(input, label, hint, error);
      else box.append(label, input, hint, error);
      byId(target).append(box);
      fields.set(key, { input, hint, error });
    }
  }
}

function clearErrors() {
  byId('form-error').hidden = true;
  for (const { input, error } of fields.values()) {
    input.removeAttribute('aria-invalid');
    error.textContent = '';
  }
}

function fieldHint(key) {
  const item = evidence[key];
  if (item?.conflicting) {
    const alternatives = item.conflicting.map(option => option.candidate + ' (p. ' + option.page + ')');
    return 'Conflicting readings · ' + alternatives.join(' / ');
  }
  if (item?.snippet) {
    const origin = item.origin === 'reviewer' ? 'Edited · original' : item.method === 'ocr' ? 'OCR' : 'PDF';
    return origin + ' · p. ' + item.page + ' · ' + item.snippet;
  }
  if (key === 'load') return 'Use the kW basis from your supply contract or bill.';
  return '';
}

function updateForm() {
  for (const [key, { input, hint }] of fields) {
    if (input.type === 'checkbox') input.checked = Boolean(draft[key]);
    else input.value = draft[key] ?? '';
    hint.textContent = fieldHint(key);
  }
  byId('tod-inputs').open = slots.some(({ key }) => draft[key] !== undefined);
  clearErrors();
}

function status(text = '', warning = false) {
  activity.textContent = text;
  activity.hidden = !text;
  activity.classList.toggle('warning', warning);
}

function openReview(note, trigger) {
  byId('review-note').textContent = note;
  if (!dialog.open) {
    reviewTrigger = trigger;
    dialog.showModal();
  }
}

function replaceBill(values, origins, kind) {
  draft = { ...values };
  evidence = origins;
  source = kind;
  result = null;
  basis = null;
  shift = '0';
  updateForm();
  renderReport();
}

function cancelUpload() {
  uploadController?.abort();
  uploadController = undefined;
  byId('upload').disabled = false;
}

function loadDemo(focus = true) {
  cancelUpload();
  status();
  replaceBill(demoBill, {}, 'demo');
  result = auditBill(draft);
  basis = scenarioBasis(draft, result.unitsMilli);
  shift = '300';
  renderReport();
  if (focus) byId('workspace-title').focus();
}

function renderReport() {
  byId('audit-context').textContent = {
    demo: 'SYNTHETIC DEMO', document: 'IMPORTED BILL', manual: 'MANUAL ENTRY',
  }[source];
  byId('audit-period').textContent = result ? date(draft.start) + ' – ' + date(draft.end) : 'Confirm bill inputs to run the charge checks.';
  byId('export').disabled = !result;
  report.replaceChildren();
  if (!result) {
    const empty = element('div', 'panel empty-state');
    empty.append(element('h3', '', 'Ready when the bill is reviewed'),
      element('p', 'muted', 'Open the bill inputs to confirm the tariff, billed values and printed charges.'));
    report.append(empty);
    return;
  }

  const summaries = element('div', 'summaries');
  const variance = result.billedSubtotalPaise - result.expectedSubtotalPaise;
  for (const [label, value, detail, accent] of [
    ['Audited subtotal', currency(result.billedSubtotalPaise), 'Three printed charge lines'],
    ['Net difference', signedCurrency(variance), 'Billed minus expected', result.flagged ? 'flagged' : ''],
    ['Lines to review', result.flagged + ' of ' + result.lines.length, '₹1.00 tolerance per line'],
  ]) {
    const card = element('div', 'metric ' + (accent ?? ''));
    card.append(element('span', 'metric-label', label), element('strong', 'metric-value', value),
      element('span', 'metric-detail', detail));
    summaries.append(card);
  }
  const columns = element('div', 'report-grid');
  columns.append(renderCharges(), renderScenario());
  report.append(summaries, columns);
}

function renderCharges() {
  const section = element('section', 'panel charges');
  const title = element('div', 'panel-head');
  title.append(element('h3', '', 'Charge breakdown'),
    element('p', 'muted', 'Compared with the published component rates.'));
  const table = element('table');
  const row = table.createTHead().insertRow();
  for (const label of ['Charge', 'Billed', 'Expected', 'Difference']) {
    const heading = element('th', '', label);
    heading.scope = 'col';
    row.append(heading);
  }
  const body = table.createTBody();
  for (const line of result.lines) {
    const row = body.insertRow();
    const titleCell = element('th');
    titleCell.scope = 'row';
    titleCell.append(element('strong', '', line.label),
      element('small', 'formula', quantity(line.quantityMilli) + ' ' + line.quantityUnit + ' × ' + currency(line.ratePaise)));
    row.append(titleCell);
    row.insertCell().textContent = currency(line.billedPaise);
    row.insertCell().textContent = currency(line.expectedPaise);
    const variance = row.insertCell();
    variance.append(element('strong', '', signedCurrency(line.variancePaise)),
      element('small', 'chip ' + line.status, { match: 'Within tolerance', above: 'Above expected', below: 'Below expected' }[line.status]));
  }
  section.append(title, table);
  if (result.flagged) {
    const flagged = result.lines.filter(line => line.status !== 'match').map(line => line.label.toLowerCase());
    const note = element('div', 'finding');
    note.append(element('strong', '', 'Follow-up for the utility'),
      element('p', '', 'Confirm the applicable rate and billing basis for ' + flagged.join(', ') + ' using the amounts above.'));
    section.append(note);
  }
  const citedRate = element('a', 'source-link', tariff.source.title + ' ↗');
  citedRate.href = tariff.source.url;
  citedRate.target = '_blank';
  citedRate.rel = 'noopener noreferrer';
  section.append(citedRate);
  return section;
}

function renderScenario() {
  const section = element('section', 'panel scenario');
  const title = element('div', 'panel-head');
  title.append(element('h3', '', 'Shift out of peak hours'),
    element('p', 'muted', 'Move evening usage into the 09:00–17:00 window.'));
  section.append(title);
  if (basis.reason) {
    section.append(element('p', 'scenario-missing', basis.reason));
    return section;
  }

  const graphic = element('div', 'slot-bar');
  graphic.setAttribute('aria-hidden', 'true');
  const legend = element('ul', 'slot-legend');
  for (const [index, slot] of slots.entries()) {
    const segment = element('span', 'slot-' + slot.key);
    segment.style.flexGrow = basis.quantitiesMilli[index];
    graphic.append(segment);
    const item = element('li');
    const name = element('span', 'slot-name');
    name.append(element('i', 'slot-' + slot.key), element('span', '', slot.label));
    item.append(name, element('strong', '', quantity(basis.quantitiesMilli[index]) + ' kVAh'));
    legend.append(item);
  }
  const calculator = element('div', 'calculator');
  const label = element('label', '', 'Energy to shift (kVAh)');
  label.htmlFor = 'shift-quantity';
  const input = element('input');
  input.id = 'shift-quantity';
  input.inputMode = 'decimal';
  input.value = shift;
  input.setAttribute('aria-describedby', 'shift-result');
  const row = element('div', 'shift-row');
  row.append(label, input);
  const estimate = element('div', 'estimate');
  estimate.id = 'shift-result';
  estimate.setAttribute('aria-live', 'polite');

  function updateEstimate() {
    const calculation = estimateShift(basis, shift);
    input.setAttribute('aria-invalid', String(Boolean(calculation.reason)));
    if (calculation.reason) {
      estimate.replaceChildren(element('p', 'field-error', calculation.reason));
      return;
    }
    estimate.replaceChildren(element('div', 'estimate-top'));
    estimate.firstChild.append(element('span', '', 'Modelled bill reduction'),
      element('strong', '', currency(calculation.savingPaise)));
    estimate.append(element('small', '', quantity(calculation.shiftedMilli) + ' kVAh × ' +
      rate(calculation.spreadTenThousandths) + '/kVAh'));
  }
  input.addEventListener('input', () => {
    shift = input.value;
    updateEstimate();
  });
  updateEstimate();
  calculator.append(row, estimate);
  section.append(graphic, legend, calculator,
    element('p', 'scenario-note', 'Uses printed peak (' + rate(basis.rateTenThousandths.peak) +
      ') and daytime (' + rate(basis.rateTenThousandths.daytime) +
      ') rates per kVAh. Keeps demand and total energy constant. Excludes taxes and operating costs.'));
  return section;
}

function exportReport() {
  if (!result) return;
  const provenance = Object.fromEntries([...fields.keys()].filter(key => draft[key] !== undefined && draft[key] !== '')
    .map(key => [key, evidence[key] ?? { origin: source === 'demo' ? 'demo' : 'reviewer' }]));
  const file = {
    schemaVersion: 1,
    source,
    tariff,
    reviewedInputs: draft,
    provenance,
    audit: result,
    scenario: basis.reason ? { unavailable: basis.reason } : {
      calculation: estimateShift(basis, shift),
      basis,
      assumptions: ['Rates from the bill', 'Constant billed demand and total energy', 'Excludes tax and operating costs'],
    },
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' }));
  const link = element('a');
  link.href = url;
  link.download = 'urjalens-audit-' + draft.end + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importBill(file) {
  cancelUpload();
  const controller = new AbortController();
  uploadController = controller;
  byId('upload').disabled = true;
  status('Opening the bill on this device…');
  replaceBill({}, {}, 'document');
  try {
    const { readBill } = await import('./read-bill.js');
    const extraction = await readBill(file, message => {
      if (!controller.signal.aborted) status(message);
    }, controller.signal);
    if (controller.signal.aborted) return;
    replaceBill(extraction.values, extraction.evidence, 'document');
    status();
    const count = Object.keys(extraction.values).length;
    openReview(count ? count + ' values found. Check them against your bill and fill in any gaps.' :
      'No recognised values were found. Enter the bill values below.', byId('upload'));
  } catch (error) {
    if (controller.signal.aborted) return;
    status('The bill could not be imported.', true);
    openReview((error instanceof Error ? error.message : 'Unable to read this file.') +
      ' You can enter the bill values below.', byId('upload'));
  } finally {
    if (uploadController === controller) {
      uploadController = undefined;
      byId('upload').disabled = false;
    }
  }
}

buildFields();
byId('source').href = tariff.source.url;
byId('upload').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (file) importBill(file);
});
byId('manual').addEventListener('click', event => {
  cancelUpload();
  status();
  replaceBill({}, {}, 'manual');
  openReview('Enter the figures as printed on your bill.', event.currentTarget);
});
byId('demo').addEventListener('click', () => loadDemo());
byId('review').addEventListener('click', event => {
  if (uploadController) {
    cancelUpload();
    status();
  }
  openReview(source === 'demo' ? 'These numbers belong to a synthetic workshop bill.' :
    'Confirm the extracted or entered values before running the audit.', event.currentTarget);
});
for (const id of ['close-review', 'dismiss-review']) byId(id).addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => reviewTrigger?.focus());
byId('export').addEventListener('click', exportReport);

form.addEventListener('input', event => {
  const { name, value, type, checked } = event.target;
  if (!fields.has(name)) return;
  draft[name] = type === 'checkbox' ? checked : value;
  evidence[name] = { ...evidence[name], origin: 'reviewer' };
  fields.get(name).hint.textContent = fieldHint(name);
  if (result) {
    result = null;
    basis = null;
    renderReport();
  }
});
form.addEventListener('submit', event => {
  event.preventDefault();
  clearErrors();
  const audit = auditBill(draft);
  if (audit.errors) {
    byId('form-error').textContent = 'Review the marked fields before running the audit.';
    byId('form-error').hidden = false;
    for (const [key, message] of Object.entries(audit.errors)) {
      const { input, error } = fields.get(key);
      input.setAttribute('aria-invalid', 'true');
      error.textContent = message;
    }
    fields.get(Object.keys(audit.errors)[0]).input.focus();
    return;
  }
  result = audit;
  basis = scenarioBasis(draft, audit.unitsMilli);
  shift = source === 'demo' && !basis.reason ? String(Math.min(300, basis.quantitiesMilli[3] / 1000)) : '0';
  status();
  renderReport();
  reviewTrigger = byId('workspace-title');
  dialog.close();
});

loadDemo(false);
