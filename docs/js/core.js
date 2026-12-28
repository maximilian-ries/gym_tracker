// Pure logic: no DOM, no storage. Tested by tests/unit.js.

export const LB_TO_KG = 0.45359237;
export const SCHEMA_VERSION = 1;
export const APP_ID = 'gym-tracker';
export const BACKUP_REMINDER_DAYS = 7;
export const MAX_SETS = 10;
const MAX_KG = 1000;
const SAME_KG = 0.06; // differences below this count as equal (lb/kg rounding)
const DAY_MS = 86400000;

// Drawings are in pictures.js. The note says which weight to enter, so entries stay comparable.
const BAR = 'Long bar. Enter bar and plates together.';
const DUMBBELLS = 'Dumbbells. Enter the weight of one.';
const CABLE = 'Cable machine. Enter the weight shown on the stack.';
export const PICTURES = {
  squats: { label: 'Squat with long bar', note: BAR, main: ['quads', 'glutes'], assist: ['adductors', 'lowerBack'] },
  deadlift: { label: 'Deadlift with long bar', note: BAR, main: ['glutes', 'hamstrings', 'lowerBack'], assist: ['quads', 'adductors', 'upperBack', 'forearms'] },
  'overhead-press': { label: 'Overhead press with dumbbells', note: DUMBBELLS, main: ['frontDelts'], assist: ['sideDelts', 'triceps', 'upperBack'] },
  'bench-press': { label: 'Bench press with dumbbells', note: DUMBBELLS, main: ['chest'], assist: ['frontDelts', 'triceps'] },
  'face-pulls': { label: 'Face pull on the cable', note: CABLE, main: ['rearDelts', 'upperBack'], assist: [] },
  'lat-pulls': { label: 'Lat pull, narrow grip', note: CABLE, main: ['lats'], assist: ['upperBack', 'rearDelts', 'biceps', 'forearms'] },
  rowing: { label: 'Rowing with long bar', note: BAR, main: ['lats', 'upperBack'], assist: ['rearDelts', 'biceps', 'lowerBack', 'forearms'] },
};

export const MUSCLES = {
  chest: 'Chest', frontDelts: 'Front shoulders', sideDelts: 'Side shoulders', rearDelts: 'Rear shoulders',
  upperBack: 'Upper back', lats: 'Lats', lowerBack: 'Lower back', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms',
  abs: 'Abs', glutes: 'Glutes', quads: 'Front thighs', hamstrings: 'Back thighs', adductors: 'Inner thighs', calves: 'Calves',
};

// Main muscles count a full set, assisting muscles half a set.
// items: [{ exercise, sets }] with sets = number of sets. Returns the most trained muscle first.
export function muscleSets(items) {
  const rows = new Map();
  for (const { exercise, sets } of items) {
    const movement = PICTURES[pictureOf(exercise)];
    if (!movement || !sets) continue;
    for (const [ids, weight] of [[movement.main, 1], [movement.assist, 0.5]]) {
      for (const id of ids) {
        const row = rows.get(id) || { id, sets: 0, from: [] };
        row.sets += sets * weight;
        row.from.push(exercise.name);
        rows.set(id, row);
      }
    }
  }
  return [...rows.values()].sort((a, b) => b.sets - a.sets || (MUSCLES[a.id] < MUSCLES[b.id] ? -1 : 1));
}

// Fixed steps, so the same color means the same number of sets on every day.
export const HEAT_LEVELS = ['0', 'up to 2', 'up to 4', 'up to 6', 'more'];
export const heatLevel = (sets) => (sets <= 0 ? 0 : sets <= 2 ? 1 : sets <= 4 ? 2 : sets <= 6 ? 3 : 4);

// Exercises saved before pictures existed have no field: the built-in ones get theirs by id.
export function pictureOf(exercise) {
  if (exercise.picture !== undefined) return exercise.picture;
  return Object.hasOwn(PICTURES, exercise.id) ? exercise.id : null;
}

export const FEELINGS = { easy: 'Easy', good: 'Good', hard: 'Hard' };

export const DEFAULT_EXERCISES = [
  ['squats', 'Squats', 'A'],
  ['deadlift', 'Deadlift', 'A'],
  ['overhead-press', 'Overhead press', 'A'],
  ['bench-press', 'Bench press', 'B'],
  ['face-pulls', 'Face pulls', 'B'],
  ['lat-pulls', 'Lat pulls', 'B'],
  ['rowing', 'Rowing', 'B'],
].map(([id, name, workout], order) => ({
  id, name, workout, order, unit: 'kg', sets: 3, archived: false, picture: id,
}));

/* ---------- numbers and units ---------- */

// Accepts "62.5" and "62,5" (German keyboard). Returns null if not a valid number.
export function parseWeight(text) {
  const t = String(text).trim().replace(',', '.');
  if (!/^(\d{1,4}(\.\d{0,3})?|\.\d{1,3})$/.test(t)) return null;
  return Number(t);
}

export function parseReps(text) {
  const t = String(text).trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 ? n : null;
}

export function toKg(value, unit) {
  return unit === 'lb' ? value * LB_TO_KG : value;
}

export function convert(value, from, to) {
  if (from === to) return value;
  return to === 'kg' ? value * LB_TO_KG : value / LB_TO_KG;
}

// Keeps the number exactly as entered, plus its kg value for comparisons.
export function makeSet(value, unit, reps) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  if (unit !== 'kg' && unit !== 'lb') return null;
  if (!Number.isInteger(reps) || reps < 1 || reps > 999) return null;
  const kg = toKg(value, unit);
  if (kg > MAX_KG) return null;
  return { value, unit, kg, reps };
}

export function formatNumber(n, decimals = 2) {
  return String(Number(n.toFixed(decimals)));
}

export function formatSet(s, withKg = false) {
  const kg = withKg && s.unit === 'lb' ? ` (${formatNumber(s.kg, 1)} kg)` : '';
  return `${formatNumber(s.value, 3)} ${s.unit}${kg} × ${s.reps}`;
}

// "3 sets of 60 kg × 10" if all sets are equal, otherwise each set.
export function formatSession(log) {
  const sets = log.sets.filter(Boolean);
  const text = sets.map((s) => formatSet(s, true));
  if (text.every((t) => t === text[0])) return `${sets.length} ${sets.length === 1 ? 'set' : 'sets'} of ${text[0]}`;
  return text.join(', ');
}

export const setsDone = (log) => (log ? log.sets.filter(Boolean).length : 0);

// What to do with the weight next time, based on how the session felt.
export function advice(log, plannedSets) {
  if (!log?.feel) return null;
  if (log.feel === 'hard') return 'keep the weight, or go down a little if you could not finish your reps.';
  if (log.feel === 'good') return 'keep the weight until it feels easy.';
  return setsDone(log) >= plannedSets ? 'go up in weight.' : `keep the weight and finish all ${plannedSets} sets first.`;
}

export function compareSets(set, goal) {
  const rawKg = set.kg - goal.kg;
  const kg = Math.abs(rawKg) < SAME_KG ? 0 : rawKg;
  const reps = set.reps - goal.reps;
  const parts = [];
  const sign = (n) => (n > 0 ? '+' : '−');
  if (kg) parts.push(`${sign(kg)}${formatNumber(Math.abs(kg), 1)} kg`);
  if (reps) parts.push(`${sign(reps)}${Math.abs(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}`);
  return {
    kg, reps,
    met: kg >= 0 && reps >= 0,
    text: parts.length ? parts.join(', ') : 'Same as last time',
  };
}

/* ---------- dates (always local calendar days, as YYYY-MM-DD) ---------- */

export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dayNumber(date) {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function isValidDate(s) {
  if (typeof s !== 'string' || !/^(19|20|21)\d\d-\d\d-\d\d$/.test(s)) return false;
  return new Date(dayNumber(s) * DAY_MS).toISOString().slice(0, 10) === s;
}

export function formatDate(date, withYear = true) {
  return new Date(dayNumber(date) * DAY_MS).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC', ...(withYear ? { year: 'numeric' } : {}),
  });
}

/* ---------- sessions ---------- */
// A log is one exercise on one day: { id, date, exerciseId, sets: [set|null], updatedAt, feel? }

export const logId = (date, exerciseId) => `${date}_${exerciseId}`;

export function trimSets(sets) {
  const out = sets.slice();
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

export function logsFor(logs, exerciseId) {
  return [...logs].filter((l) => l.exerciseId === exerciseId)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

// The latest session strictly before `date`, whatever order it was entered in.
export function lastSession(logs, exerciseId, date) {
  let best = null;
  for (const l of logs) {
    if (l.exerciseId === exerciseId && l.date < date && (!best || l.date > best.date)) best = l;
  }
  return best;
}

export function sessionStats(log) {
  const sets = log.sets.filter(Boolean);
  return {
    date: log.date,
    feel: log.feel,
    sets,
    heaviest: Math.max(...sets.map((s) => s.kg)),
    volume: sets.reduce((sum, s) => sum + s.kg * s.reps, 0),
  };
}

// Today's workout if already started, otherwise the one not done last time.
export function suggestWorkout(logs, exercises, today) {
  const workoutOf = new Map(exercises.map((e) => [e.id, e.workout]));
  let last = null;
  for (const l of logs) {
    if (l.date > today) continue;
    if (!last || l.date > last.date || (l.date === last.date && l.updatedAt > last.updatedAt)) last = l;
  }
  if (!last) return 'A';
  const w = workoutOf.get(last.exerciseId) || 'A';
  if (last.date === today) return w;
  return w === 'A' ? 'B' : 'A';
}

/* ---------- backup ---------- */

export function backupDue(logs, lastBackup, now = Date.now()) {
  const times = [...logs].map((l) => l.updatedAt);
  if (!times.length) return false;
  if (lastBackup && !times.some((t) => t > lastBackup)) return false;
  const since = lastBackup || Math.min(...times);
  return now - since > BACKUP_REMINDER_DAYS * DAY_MS;
}

export function buildBackup(exercises, logs, now = Date.now()) {
  return {
    app: APP_ID,
    schema: SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    exercises: [...exercises],
    logs: [...logs].sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}

export class BackupError extends Error {}

// Treats the file as untrusted: checks everything and copies only known fields.
export function parseBackup(text) {
  const fail = (msg) => { throw new BackupError(msg); };
  const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const validTime = (t) => Number.isFinite(t) && t > 0 && t < 8.64e15;

  let raw;
  try { raw = JSON.parse(text); } catch { fail('This file is not a readable backup.'); }
  if (!isObject(raw) || raw.app !== APP_ID) fail('This file is not a Gym Tracker backup.');
  if (raw.schema !== SCHEMA_VERSION) fail('This backup was made by a different app version.');
  if (!Array.isArray(raw.exercises) || !Array.isArray(raw.logs)) fail('The backup is incomplete.');
  const exportedAt = Date.parse(raw.exportedAt);
  if (!validTime(exportedAt)) fail('The backup has no valid export date.');

  const ids = new Set();
  const exercises = raw.exercises.map((e, i) => {
    const where = `Exercise ${i + 1} in the backup is invalid.`;
    if (!isObject(e)) fail(where);
    if (typeof e.id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(e.id) || ids.has(e.id)) fail(where);
    const name = typeof e.name === 'string' ? e.name.trim() : '';
    if (!name || name.length > 60) fail(where);
    if (!['A', 'B'].includes(e.workout) || !['kg', 'lb'].includes(e.unit)) fail(where);
    if (!Number.isInteger(e.sets) || e.sets < 1 || e.sets > MAX_SETS) fail(where);
    if (!Number.isInteger(e.order) || typeof e.archived !== 'boolean') fail(where);
    if (e.picture !== undefined && e.picture !== null && !(typeof e.picture === 'string' && Object.hasOwn(PICTURES, e.picture))) fail(where);
    ids.add(e.id);
    return {
      id: e.id, name, workout: e.workout, order: e.order,
      unit: e.unit, sets: e.sets, archived: e.archived, picture: pictureOf(e),
    };
  });

  const seen = new Set();
  const logs = raw.logs.map((l, i) => {
    const where = `Entry ${i + 1} in the backup is invalid.`;
    if (!isObject(l) || !isValidDate(l.date) || !ids.has(l.exerciseId)) fail(where);
    if (!Array.isArray(l.sets) || l.sets.length > 50 || !validTime(l.updatedAt)) fail(where);
    const id = logId(l.date, l.exerciseId);
    if (seen.has(id)) fail(where);
    seen.add(id);
    const sets = trimSets(l.sets.map((s) => {
      if (s === null) return null;
      const set = isObject(s) ? makeSet(s.value, s.unit, s.reps) : null; // kg is recalculated
      return set || fail(where);
    }));
    if (!sets.length) fail(where);
    if (l.feel !== undefined && !(typeof l.feel === 'string' && Object.hasOwn(FEELINGS, l.feel))) fail(where);
    return {
      id, date: l.date, exerciseId: l.exerciseId, sets, updatedAt: l.updatedAt, ...(l.feel ? { feel: l.feel } : {}),
    };
  });
  return { exercises, logs, exportedAt };
}

/* ---------- chart scale ---------- */

export function niceTicks(min, max, count = 4) {
  if (min === max) { const pad = Math.max(1, min * 0.05); min = Math.max(0, min - pad); max += pad; }
  const rough = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough);
  const ticks = [];
  for (let i = Math.floor(min / step + 1e-9); ; i++) {
    ticks.push(Number((i * step).toFixed(6)));
    if (i * step >= max - step * 1e-9) return ticks;
  }
}
