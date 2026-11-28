import { borrow, listEquipment, listTransactions, returnLoan } from './storage.js';

const byId = (id) => document.getElementById(id);
const views = [...document.querySelectorAll('[data-view]')];
const navigation = [...document.querySelectorAll('nav a[href^="#"]')];
const form = byId('borrow-form');
const fields = form.elements;
const submit = byId('borrow-submit');
const review = byId('return-review');
const cancel = byId('return-cancel');
const confirm = byId('return-confirm');

let currentView;
let equipment = [];
let returnSelection;
let loadNumber = 0;
let nextNotice = '';

const equipmentShapes = {
  EQ001: 'M3 6h18v12H3zM6 10h.1m4 0h.1m4 0h.1m4 0h.1M6 14h.1m4 0h8',
  EQ002: 'M6 9a6 6 0 1 1 12 0v6a6 6 0 0 1-12 0zM12 5v4',
  EQ003: 'M8 3v4m4-4v4M5 7h10v2a5 5 0 0 1-10 0zm5 7v4a2 2 0 0 0 2 2h6',
  EQ004: 'M3 6h18v11H3zM6 17v2m12-2v2M6 11h4m8 1a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  EQ005: 'M3 13v-2a9 9 0 0 1 18 0v2M3 12h4v7H6a3 3 0 0 1-3-3zm18 0h-4v7h1a3 3 0 0 0 3-3z',
};

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function equipmentIcon(id) {
  const badge = element('span', '', 'equipment-icon');
  badge.setAttribute('aria-hidden', 'true');
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(icon.namespaceURI, 'path');
  path.setAttribute('d', equipmentShapes[id] || equipmentShapes.EQ001);
  icon.append(path);
  badge.append(icon);
  return badge;
}

function message(id, text = '') {
  const node = byId(id);
  node.textContent = text;
  node.hidden = !text;
}

function fieldError(name, text = '') {
  const input = fields.namedItem(name);
  byId(name + '-error').textContent = text;
  if (text) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

function clearErrors() {
  ['studentName', 'studentId', 'equipmentId', 'quantity'].forEach((name) => fieldError(name));
  message('problem');
}

function updateLoanPreview() {
  const item = equipment.find((record) => record.id === fields.equipmentId.value);
  byId('available-stock').textContent = item ? item.available + ' available' : '';
  const preview = byId('loan-preview');

  if (!item) {
    preview.textContent = 'Select equipment to see available stock.';
    return;
  }

  const borrower = fields.studentName.value.trim() || 'Student name pending';
  const quantity = Number(fields.quantity.value);
  const validQuantity = Number.isSafeInteger(quantity) && quantity > 0;
  const parts = [
    ['Borrower', borrower],
    ['Quantity', validQuantity ? String(quantity) + ' units' : '—'],
    ['Available stock', String(item.available) + ' units'],
  ];

  if (validQuantity && quantity <= item.available) {
    parts.push(['Available after loan', String(item.available - quantity)]);
  }

  const details = element('dl', '');
  for (const [label, value] of parts) {
    const line = element('div', '', 'stat-row');
    line.append(element('dt', label), element('dd', value));
    details.append(line);
  }
  const reference = element('p', item.name + ' / ' + item.id, 'preview-equipment');
  const art =
    item.id === 'EQ001'
      ? byId('inventory').querySelector('.keyboard-art').cloneNode(true)
      : equipmentIcon(item.id);
  preview.replaceChildren(reference, art, details);
}

function renderEquipment(records, loans) {
  equipment = records;
  const selected = fields.equipmentId.value;
  fields.equipmentId.replaceChildren(new Option('Select equipment', ''));
  for (const item of records)
    fields.equipmentId.add(new Option(item.name + ' (' + item.id + ')', item.id));
  if (records.some((item) => item.id === selected)) fields.equipmentId.value = selected;
  updateLoanPreview();

  const rows = records.map((item) => {
    const row = element('tr', '');
    const name = element('th', item.name);
    name.scope = 'row';
    const identity = element('td', '', 'equipment-id');
    identity.append(equipmentIcon(item.id), element('span', item.id));
    row.append(identity, name, element('td', item.available, 'number'));
    return row;
  });
  byId('inventory-rows').replaceChildren(...rows);

  const keyboard = records.find((item) => item.id === 'EQ001');
  if (keyboard) byId('stock-card-count').textContent = keyboard.available;
  byId('inventory-summary').textContent =
    records.length +
    ' equipment types · ' +
    records.reduce((sum, item) => sum + item.available, 0) +
    ' units available';
  if (loans) {
    byId('stock-card-loaned').textContent = loans
      .filter((loan) => loan.equipmentId === 'EQ001' && loan.status === 'Borrowed')
      .reduce((sum, loan) => sum + loan.quantity, 0);
  }
}

function renderTransactions(records) {
  byId('transaction-empty').hidden = records.length > 0;
  byId('transactions-summary').textContent =
    records.length +
    (records.length === 1 ? ' transaction · ' : ' transactions · ') +
    records.filter((loan) => loan.status === 'Borrowed').length +
    ' borrowed';
  const rows = records.map((loan) => {
    const row = element('tr', '');
    row.dataset.transactionId = loan.id;
    const name = element('th', loan.studentName);
    name.scope = 'row';
    const item = equipment.find((record) => record.id === loan.equipmentId);
    const status = element('td', '');
    status.append(element('span', loan.status, 'status-badge ' + loan.status.toLowerCase()));
    const action = element('td', '');

    if (loan.status === 'Borrowed') {
      const button = element('button', 'Return', 'button button-outline row-return');
      button.type = 'button';
      button.addEventListener('click', () => openReturn(loan, button));
      action.append(button);
    } else {
      action.textContent = '—';
    }

    row.append(
      name,
      element('td', loan.studentId, 'student-id'),
      element('td', item?.name ?? loan.equipmentId),
      element('td', loan.quantity, 'number'),
      status,
      action,
    );
    return row;
  });
  byId('transaction-rows').replaceChildren(...rows);
}

async function refresh() {
  const request = ++loadNumber;
  const route = currentView;

  try {
    const [items, loans] = await Promise.all([
      listEquipment(),
      route === 'borrow' ? null : listTransactions(),
    ]);
    if (request !== loadNumber) return;
    renderEquipment(items, loans);
    if (route === 'transactions') renderTransactions(loans);
  } catch {
    if (request === loadNumber)
      message('problem', 'Saved records could not be loaded. Reload the page and try again.');
  }
}

function showView() {
  const route = location.hash.slice(1);
  currentView = views.some((view) => view.id === route) ? route : 'inventory';
  views.forEach((view) => {
    view.hidden = view.id !== currentView;
  });
  for (const link of navigation) {
    if (link.hash === '#' + currentView) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  closeReturn();
  message('problem');
  message('notice', nextNotice);
  nextNotice = '';
  return refresh();
}

function openReturn(loan, trigger) {
  if (confirm.disabled) return;
  closeReturn();
  message('problem');
  message('notice');
  returnSelection = { loan, trigger };
  const item = equipment.find((record) => record.id === loan.equipmentId);
  const name = item?.name ?? loan.equipmentId;
  byId('return-heading').textContent = 'Confirm return';
  const detail = byId('return-detail');
  detail.replaceChildren(
    element('p', loan.studentName + ' · ' + loan.studentId),
    element('p', loan.quantity + ' × ' + name),
  );
  if (item) {
    const before = element('div', '', 'stat-row');
    before.append(element('span', 'Available now'), element('strong', item.available));
    const after = element('div', '', 'stat-row');
    after.append(
      element('span', 'Available after return'),
      element('strong', item.available + loan.quantity),
    );
    detail.append(before, after);
  }
  byId('return-instructions').hidden = true;
  review.hidden = false;
  trigger.disabled = true;
  confirm.focus();
}

function closeReturn(restoreFocus = false) {
  if (returnSelection) {
    returnSelection.trigger.disabled = false;
    if (restoreFocus) returnSelection.trigger.focus();
  }
  returnSelection = undefined;
  review.hidden = true;
  byId('return-instructions').hidden = false;
}

form.addEventListener('input', (event) => {
  if (event.target.name) fieldError(event.target.name);
  if (event.target.name === 'equipmentId') fieldError('quantity');
  updateLoanPreview();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  clearErrors();
  message('notice');
  submit.disabled = true;

  try {
    const loan = await borrow(Object.fromEntries(new FormData(form)));
    const item = equipment.find((record) => record.id === loan.equipmentId);
    form.reset();
    const receipt =
      'Loan recorded for ' +
      loan.studentName +
      '. ' +
      loan.quantity +
      ' × ' +
      (item?.name ?? loan.equipmentId) +
      '.';
    if (currentView === 'borrow') {
      nextNotice = receipt;
      location.hash = 'transactions';
    } else {
      message('notice', receipt);
      await refresh();
    }
  } catch (error) {
    if (error.name === 'ValidationError' && error.field) {
      fieldError(error.field, error.message);
      fields.namedItem(error.field).focus();
    } else {
      message('problem', 'The loan could not be saved. Your form entries are still here.');
    }
    if (error.code === 'insufficient-stock') await refresh();
  } finally {
    submit.disabled = false;
  }
});

cancel.addEventListener('click', () => closeReturn(true));

confirm.addEventListener('click', async () => {
  if (!returnSelection || confirm.disabled) return;
  const { loan } = returnSelection;
  confirm.disabled = true;
  cancel.disabled = true;
  message('problem');
  message('notice');

  try {
    await returnLoan(loan.id);
    message('notice', 'Return recorded for ' + loan.studentName + '.');
    closeReturn();
    await refresh();
  } catch (error) {
    const text =
      error.name === 'ValidationError' ? error.message : 'The return could not be saved. Try again.';
    if (error.name === 'ValidationError') {
      closeReturn();
      await refresh();
    }
    message('problem', text);
  } finally {
    confirm.disabled = false;
    cancel.disabled = false;
  }
});

window.addEventListener('hashchange', showView);

void showView();
