import './styles.css';

const byId = id => document.getElementById(id);
const form = byId('bill-form');
const report = byId('report');
const dialog = byId('review-dialog');
const fields = new Map();
const numberFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = value => value == null ? '—' : numberFormat.format(value / 100);
let audit;
let reviewedBill;
let evidence = {};
let billLabel;
let revision = 0;

const groups = {
  'account-fields': [
    ['utility', 'Distribution company', ['BRPL', 'Other'], true],
    ['category', 'Tariff category', ['Industrial LT', 'Other'], true],
    ['start', 'First billed day', 'date', true], ['end', 'Last billed day', 'date', true],
  ],
  'charge-fields': [
    ['total_kvah', 'Metered energy (kVAh)', 'decimal', true],
    ['sanctioned_kva', 'Sanctioned load (kVA)', 'decimal', true],
    ['contract_kva', 'Contract demand (kVA, if specified)'],
    ['measured_kva', 'Maximum demand recorded (kVA)', 'decimal', true],
    ['billed_energy', 'Base energy charge (₹)', 'decimal', true],
    ['billed_fixed', 'Fixed demand charge (₹)', 'decimal', true],
    ['billed_excess', 'Excess surcharge (₹, enter 0 if absent)'],
  ],
  'tod-fields': [
    ['peak_kvah', 'Peak energy (kVAh)'], ['offpeak_kvah', 'Off-peak energy (kVAh)'],
    ['normal_kvah', 'Normal energy (kVAh)'], ['billed_tod', 'Printed net ToD adjustment (₹)'],
    ['shift_kvah', 'Energy to shift from peak (kVAh)'],
    ['shift_destination', 'Move load to', [
      ['offpeak', '04:00–10:00 off-peak'], ['daylight', '10:00–14:00 daylight'],
    ]],
  ],
  'scenario-fields': [
    ['history_kva', 'Previous 12 monthly peaks (kVA, comma-separated)', 'text'],
    ['import_kwh', 'Metered grid import (kWh)'], ['active_kw', 'Measured active load (kW)'],
    ['current_pf', 'Measured lagging power factor'], ['target_pf', 'Target lagging power factor'],
    ['target_billing_pf', 'Target average billing PF for energy scenario'],
  ],
};

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function link(source) {
  const anchor = node('a', source.label + ' ↗');
  anchor.href = source.url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return anchor;
}

for (const [group, entries] of Object.entries(groups)) {
  for (const [key, title, kind = 'decimal', required = false] of entries) {
    const field = node('div', null, 'field');
    const label = node('label', title);
    const input = node(Array.isArray(kind) ? 'select' : 'input');
    const hint = node('span', null, 'field-hint');
    input.id = key;
    input.required = required;
    label.htmlFor = key;
    hint.id = key + '-evidence';
    input.setAttribute('aria-describedby', hint.id);
    if (Array.isArray(kind)) {
      if (required) input.add(new Option('Select…', ''));
      for (const choice of kind) {
        const [value, text] = Array.isArray(choice) ? choice : [choice, choice];
        input.add(new Option(text, value));
      }
    } else {
      input.type = kind === 'date' ? 'date' : 'text';
      if (kind === 'decimal') input.inputMode = 'decimal';
    }
    fields.set(key, { input, hint });
    field.append(label, input, hint);
    byId(group).append(field);
  }
}

function status(message = '', warning = false) {
  byId('activity').textContent = message;
  byId('activity').hidden = !message;
  byId('activity').classList.toggle('warning', warning);
}

function populate(values, candidates = {}) {
  evidence = candidates;
  for (const [key, { input, hint }] of fields) {
    input.value = values[key] ?? (key === 'shift_destination' ? 'offpeak' : '');
    const candidate = candidates[key];
    hint.textContent = candidate ? `Page ${candidate.page} · ${candidate.text}` : '';
  }
  byId('reviewed').checked = false;
  byId('form-error').hidden = true;
}

function review() {
  if (!dialog.open) dialog.showModal();
}

function clearReport(message = 'Review the bill inputs to run an audit.') {
  audit = undefined;
  reviewedBill = undefined;
  byId('audit-period').textContent = billLabel ?? '';
  byId('export').disabled = true;
  report.replaceChildren(node('p', message, 'panel empty-state muted'));
}

async function api(path, options) {
  let response;
  try {
    response = await fetch('./api/' + path, options);
  } catch {
    throw new Error('The local UrjaLens API is not reachable.');
  }
  if (response.ok) return response.json();
  const data = await response.json().catch(() => ({}));
  const details = data.detail;
  const message = Array.isArray(details) ? details.map(item => {
    const field = item.loc?.at(-1);
    const name = field && fields.has(field) ? fields.get(field).input.labels[0].textContent + ' · ' : '';
    return name + item.msg.replace(/^Value error, /, '');
  }).join(' ') : details;
  throw new Error(typeof message === 'string' ? message : 'The local UrjaLens API could not complete this request.');
}

function runAudit(bill, useGemini = false) {
  return api('audit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bill, use_gemini: useGemini }),
  });
}

function dateText(iso) {
  const formatter = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return formatter.format(new Date(iso + 'T00:00:00Z'));
}

function render(nextReport, bill) {
  audit = nextReport;
  reviewedBill = bill;
  byId('export').disabled = false;
  byId('audit-period').textContent = `${billLabel} · ${dateText(bill.start)} – ${dateText(bill.end)}`;
  const chargePanel = node('section', null, 'panel charges');
  const heading = node('div', null, 'panel-head');
  const flagged = audit.lines.filter(line => line.status === 'review');
  heading.append(node('h3', 'Charge comparison'), node('p', flagged.length
    ? `${flagged.length} ${flagged.length === 1 ? 'charge needs' : 'charges need'} review. Differences up to ₹1 are within tolerance.`
    : 'No differences above ₹1 among the supplied charge amounts.', 'muted'));
  const table = node('table');
  const header = node('thead');
  const headerRow = node('tr');
  for (const title of ['Charge', 'Billed', 'Expected', 'Difference']) {
    const th = node('th', title);
    th.scope = 'col';
    headerRow.append(th);
  }
  header.append(headerRow);
  const body = node('tbody');
  for (const line of audit.lines) {
    const row = node('tr');
    const label = node('th', line.label);
    label.scope = 'row';
    label.append(node('span', line.formula, 'formula'));
    const source = link(line.source);
    source.className = 'formula';
    source.textContent = 'Tariff clause ↗';
    label.append(source);
    const delta = node('td', money(line.delta_paise));
    delta.append(node('span', { review: 'Review', match: 'Within tolerance', missing: 'Amount needed' }[line.status],
      line.status === 'review' ? 'chip above' : 'chip'));
    row.append(label, node('td', money(line.billed_paise)), node('td', money(line.expected_paise)), delta);
    body.append(row);
  }
  table.append(header, body);
  chargePanel.append(heading, table);

  const scenarios = node('section', null, 'panel delhi-stack');
  scenarios.append(node('h3', 'Savings and emissions'));
  if (!audit.opportunities.length) {
    scenarios.append(node('p', 'Add optional inputs in the bill review to model scenarios.', 'muted'));
  }
  for (const item of audit.opportunities) {
    const line = node('article');
    line.append(node('h4', item.label), node('strong', item.value ?? money(item.saving_paise)),
      node('p', item.detail, 'muted'), link(item.source));
    scenarios.append(line);
  }
  const grid = node('div', null, 'report-grid');
  grid.append(chargePanel, scenarios);

  const explanations = node('section', null, 'panel delhi-stack delhi-followup');
  const generate = node('button', 'Explain with Gemini', 'button outline');
  generate.type = 'button';
  generate.addEventListener('click', async () => {
    const active = revision;
    generate.disabled = true;
    status('Requesting Gemini explanations of the public tariff sources.');
    try {
      const explained = await runAudit(bill, true);
      if (active !== revision || audit !== nextReport) return;
      render(explained, bill);
      status(explained.explanation_mode);
    } catch (error) {
      if (active === revision) status(error.message, true);
    } finally {
      generate.disabled = false;
    }
  });
  explanations.append(node('h3', 'Cited explanations'), node('p', audit.explanation_mode, 'muted'), generate,
    node('p', 'Gemini receives public rule summaries. Bill details stay with the local app.', 'muted'));
  const clauses = node('ul', null, 'clause-list');
  for (const item of audit.explanations) {
    const entry = node('li', item.text + ' ');
    entry.append(link(item.source));
    if (item.source.related_url) {
      entry.append(' · ', link({ label: 'DERC Supply Code', url: item.source.related_url }));
    }
    clauses.append(entry);
  }
  explanations.append(clauses);
  report.replaceChildren(grid, explanations);
  if (audit.complaint) {
    const complaint = node('section', null, 'panel delhi-stack delhi-followup');
    const draft = node('textarea');
    draft.value = audit.complaint;
    draft.rows = 10;
    draft.setAttribute('aria-label', 'Editable CGRF complaint draft');
    const download = node('button', 'Download complaint draft', 'button outline');
    download.addEventListener('click', () => save(draft.value, 'urjalens-cgrf-draft.txt', 'text/plain'));
    complaint.append(node('h3', 'CGRF complaint draft'),
      node('p', 'Fill in your details and verify the bill and references before filing.', 'muted'), draft, download);
    report.append(complaint);
  }
}

function save(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = node('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function loadDemo(moveFocus = false) {
  const active = ++revision;
  billLabel = 'Synthetic demo';
  clearReport('Loading the example…');
  status();
  try {
    const bill = await api('demo');
    const result = await runAudit(bill);
    if (active !== revision) return;
    populate(bill);
    render(result, bill);
    if (moveFocus) byId('workspace-title').focus();
  } catch (error) {
    if (active !== revision) return;
    clearReport();
    status(error.message, true);
  }
}

byId('demo').addEventListener('click', () => loadDemo(true));
byId('manual').addEventListener('click', () => {
  revision++;
  billLabel = 'Manual entry';
  populate({});
  clearReport();
  status();
  review();
});
byId('review').addEventListener('click', review);
for (const id of ['close-review', 'dismiss-review']) byId(id).addEventListener('click', () => dialog.close());
byId('upload').addEventListener('click', () => byId('bill-file').click());
byId('bill-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const active = ++revision;
  billLabel = 'Uploaded bill';
  populate({});
  clearReport('Review the extracted values before running the audit.');
  status('Reading the bill with local Docling OCR. First-time model setup can take a few minutes.');
  const payload = new FormData();
  payload.append('file', file);
  try {
    const extraction = await api('extract', { method: 'POST', body: payload });
    if (active !== revision) return;
    populate(Object.fromEntries(Object.entries(extraction.fields).map(([key, item]) => [key, item.value])), extraction.fields);
    const count = Object.keys(extraction.fields).length;
    status(`${count} proposed fields. Review them and fill any blanks.` +
      (extraction.conflicts.length ? ' Conflicting fields were left blank.' : ''));
  } catch (error) {
    if (active !== revision) return;
    status(error.message, true);
  }
  review();
});

form.addEventListener('input', () => {
  revision++;
  if (audit) clearReport();
  byId('form-error').hidden = true;
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  const active = ++revision;
  const bill = { reviewed: byId('reviewed').checked };
  for (const [key, { input }] of fields) {
    const value = input.value.trim();
    if (value) bill[key] = key === 'history_kva' ? value.split(',').map(item => item.trim()) : value.replaceAll(',', '');
  }
  byId('run').disabled = true;
  byId('form-error').hidden = true;
  try {
    const result = await runAudit(bill);
    if (active !== revision) return;
    render(result, bill);
    dialog.close();
    byId('workspace-title').focus();
  } catch (error) {
    if (active !== revision) return;
    byId('form-error').textContent = error.message;
    byId('form-error').hidden = false;
  } finally {
    byId('run').disabled = false;
  }
});
byId('export').addEventListener('click', () => {
  if (audit) save(JSON.stringify({ schema: 1, bill: reviewedBill, evidence, audit }, null, 2), 'urjalens-delhi-audit.json', 'application/json');
});

loadDemo();
