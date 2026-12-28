// IndexedDB storage. The name is specific to this app because all GitHub Pages
// sites of one user share the same origin.
import { DEFAULT_EXERCISES } from './core.js';

const DB_NAME = 'gym-tracker';
let connection = null;

function open() {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      const exercises = db.createObjectStore('exercises', { keyPath: 'id' });
      db.createObjectStore('logs', { keyPath: 'id' });
      db.createObjectStore('meta', { keyPath: 'key' });
      for (const e of DEFAULT_EXERCISES) exercises.put(e);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { connection = null; };
      db.onversionchange = () => { db.close(); connection = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  connection.catch(() => { connection = null; });
  return connection;
}

async function runOnce(stores, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(typeof result === 'function' ? result() : result);
    tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    try { result = work(tx); } catch (err) { tx.abort(); reject(err); }
  });
}

// iOS can drop the connection while the app is in the background: reconnect and retry once.
async function run(stores, mode, work) {
  try {
    return await runOnce(stores, mode, work);
  } catch (err) {
    if (err && err.name === 'QuotaExceededError') throw err;
    connection = null;
    return runOnce(stores, mode, work);
  }
}

export function loadAll() {
  return run(['exercises', 'logs', 'meta'], 'readonly', (tx) => {
    const exercises = tx.objectStore('exercises').getAll();
    const logs = tx.objectStore('logs').getAll();
    const meta = tx.objectStore('meta').getAll();
    return () => ({
      exercises: exercises.result,
      logs: logs.result,
      meta: Object.fromEntries(meta.result.map((m) => [m.key, m.value])),
    });
  });
}

// Saves one exercise-day and the unfinished inputs together. log = null deletes the day.
export function saveLog(id, log, drafts) {
  return run(['logs', 'meta'], 'readwrite', (tx) => {
    if (log) tx.objectStore('logs').put(log); else tx.objectStore('logs').delete(id);
    tx.objectStore('meta').put({ key: 'drafts', value: drafts });
  });
}

export function saveExercises(list) {
  return run(['exercises'], 'readwrite', (tx) => {
    for (const e of list) tx.objectStore('exercises').put(e);
  });
}

export function deleteExercise(id) {
  return run(['exercises'], 'readwrite', (tx) => { tx.objectStore('exercises').delete(id); });
}

export function setMeta(key, value) {
  return run(['meta'], 'readwrite', (tx) => { tx.objectStore('meta').put({ key, value }); });
}

// One transaction: either everything is replaced or nothing changes.
export function replaceAll({ exercises, logs, lastBackup }) {
  return run(['exercises', 'logs', 'meta'], 'readwrite', (tx) => {
    for (const name of ['exercises', 'logs', 'meta']) tx.objectStore(name).clear();
    for (const e of exercises) tx.objectStore('exercises').put(e);
    for (const l of logs) tx.objectStore('logs').put(l);
    tx.objectStore('meta').put({ key: 'lastBackup', value: lastBackup });
  });
}
