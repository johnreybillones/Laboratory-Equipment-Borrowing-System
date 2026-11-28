const DATABASE = 'equipment-desk';
const starterEquipment = [
  { id: 'EQ001', name: 'Keyboard', available: 10 },
  { id: 'EQ002', name: 'Mouse', available: 15 },
  { id: 'EQ003', name: 'HDMI Cable', available: 5 },
  { id: 'EQ004', name: 'Projector', available: 3 },
  { id: 'EQ005', name: 'Headset', available: 8 },
];

function validation(message, field, code) {
  const error = new Error(message);
  error.name = 'ValidationError';
  error.field = field;
  error.code = code;
  return error;
}

let databasePromise;
function database() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const equipment = db.createObjectStore('equipment', { keyPath: 'id' });
        db.createObjectStore('borrowers', { keyPath: 'studentId' });
        db.createObjectStore('transactions', { keyPath: 'id', autoIncrement: true });
        starterEquipment.forEach((item) => equipment.add(item));
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          databasePromise = undefined;
        };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}

async function readAll(store) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const request = tx.objectStore(store).getAll();
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || new Error('Could not read saved records.'));
  });
}

export function listEquipment() {
  return readAll('equipment');
}

export async function listTransactions() {
  return (await readAll('transactions')).reverse();
}

export async function borrow({ studentName, studentId, equipmentId, quantity }) {
  studentName = typeof studentName === 'string' ? studentName.trim().replace(/\s+/g, ' ') : '';
  studentId = typeof studentId === 'string' ? studentId.trim().replace(/\s+/g, ' ') : '';
  equipmentId = typeof equipmentId === 'string' ? equipmentId.trim() : '';
  if (!studentName) throw validation('Enter the student name.', 'studentName');
  if (!studentId) throw validation('Enter the student ID.', 'studentId');
  if (!equipmentId) throw validation('Select equipment.', 'equipmentId');
  const validQuantity =
    (typeof quantity === 'number' || (typeof quantity === 'string' && /^\d+$/.test(quantity.trim()))) &&
    Number.isSafeInteger(Number(quantity)) &&
    Number(quantity) > 0;
  if (!validQuantity) throw validation('Enter a positive whole-number quantity.', 'quantity');
  quantity = Number(quantity);

  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['equipment', 'borrowers', 'transactions'], 'readwrite');
    const equipment = tx.objectStore('equipment');
    let result;
    let domainError;
    const request = equipment.get(equipmentId);
    request.onsuccess = () => {
      const item = request.result;
      if (!item) domainError = validation('Select valid equipment.', 'equipmentId');
      else if (quantity > item.available)
        domainError = validation(`Only ${item.available} available.`, 'quantity', 'insufficient-stock');
      if (domainError) {
        tx.abort();
        return;
      }
      equipment.put({ ...item, available: item.available - quantity });
      tx.objectStore('borrowers').put({ studentId, studentName });
      result = { studentId, studentName, equipmentId, quantity, status: 'Borrowed' };
      const add = tx.objectStore('transactions').add(result);
      add.onsuccess = () => {
        result.id = add.result;
      };
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(domainError || tx.error || new Error('Could not save the loan.'));
  });
}

export async function returnLoan(id) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['equipment', 'transactions'], 'readwrite');
    const transactions = tx.objectStore('transactions');
    const equipment = tx.objectStore('equipment');
    let result;
    let domainError;
    const request = transactions.get(id);
    request.onsuccess = () => {
      const loan = request.result;
      if (!loan)
        domainError = validation('This transaction could not be found.', undefined, 'not-found');
      else if (loan.status !== 'Borrowed')
        domainError = validation(
          'This transaction has already been returned.',
          undefined,
          'already-returned',
        );
      if (domainError) {
        tx.abort();
        return;
      }
      const equipmentRequest = equipment.get(loan.equipmentId);
      equipmentRequest.onsuccess = () => {
        const item = equipmentRequest.result;
        if (!item) {
          domainError = validation(
            'The equipment record could not be found. The return was not saved.',
            undefined,
            'equipment-not-found',
          );
          tx.abort();
          return;
        }
        equipment.put({ ...item, available: item.available + loan.quantity });
        result = { ...loan, status: 'Returned' };
        transactions.put(result);
      };
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(domainError || tx.error || new Error('Could not save the return.'));
  });
}
