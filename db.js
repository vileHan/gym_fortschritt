// Minimaler IndexedDB-Wrapper. Alle Daten bleiben lokal auf dem Gerät.
const DB_NAME = 'gym_fortschritt';
const DB_VERSION = 2; // v2: Store „tickets“
export const STORES = {
  exercises: 'id',   // { id, name, cat, lastRest }
  workouts: 'date',  // { date: 'YYYY-MM-DD', items: [{ uid, exId, rest, sets: [{ ...werte, t }] }] }
  presets: 'id',     // { id, name, items: [{ exId, rest }] }
  meta: 'key',       // { key, value }
  tickets: 'id',     // { id, type: 'idea'|'bug', text, created, updated, done }
};

let dbPromise;
function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const [name, keyPath] of Object.entries(STORES)) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const req = fn(tx);
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const getAll = (store) => run(store, 'readonly', (tx) => tx.objectStore(store).getAll());
export const put = (store, value) => run(store, 'readwrite', (tx) => tx.objectStore(store).put(value));
export const del = (store, key) => run(store, 'readwrite', (tx) => tx.objectStore(store).delete(key));

// Ersetzt den gesamten Datenbestand (für Backup-Import) in einer Transaktion.
export function replaceAll(data) {
  const names = Object.keys(STORES);
  return run(names, 'readwrite', (tx) => {
    for (const name of names) {
      const store = tx.objectStore(name);
      store.clear();
      for (const rec of data[name] || []) store.put(rec);
    }
    return null;
  });
}
