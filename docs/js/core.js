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
  squats: { label: 'Squat with long bar', note: BAR, main: ['quads', 'glutes'], assist: ['adductors', 'lowerBack'], rest: 180, step: { kg: 5, lb: 10 } },
  deadlift: { label: 'Deadlift with long bar', note: BAR, main: ['glutes', 'hamstrings', 'lowerBack'], assist: ['quads', 'adductors', 'upperBack', 'forearms'], rest: 180, step: { kg: 5, lb: 10 } },
  'overhead-press': { label: 'Overhead press with dumbbells', note: DUMBBELLS, main: ['frontDelts'], assist: ['sideDelts', 'triceps', 'upperBack'], rest: 120, step: { kg: 2.5, lb: 5 } },
  'bench-press': { label: 'Bench press with dumbbells', note: DUMBBELLS, main: ['chest'], assist: ['frontDelts', 'triceps'], rest: 120, step: { kg: 2.5, lb: 5 } },
  'face-pulls': { label: 'Face pull on the cable', note: CABLE, main: ['rearDelts', 'upperBack'], assist: [], rest: 90, step: { kg: 2.5, lb: 5 } },
  'lat-pulls': { label: 'Lat pull, narrow grip', note: CABLE, main: ['lats'], assist: ['upperBack', 'rearDelts', 'biceps', 'forearms'], rest: 90, step: { kg: 5, lb: 7.5 } },
  rowing: { label: 'Rowing with long bar', note: BAR, main: ['lats', 'upperBack'], assist: ['rearDelts', 'biceps', 'lowerBack', 'forearms'], rest: 120, step: { kg: 5, lb: 10 } },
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
// A week has more sets than one workout, so its steps are wider.
export const WEEK_LEVELS = ['0', 'up to 5', 'up to 10', 'up to 15', 'more'];
export const weekLevel = (sets) => (sets <= 0 ? 0 : sets <= 5 ? 1 : sets <= 10 ? 2 : sets <= 15 ? 3 : 4);

// Exercises saved before pictures existed have no field: the built-in ones get theirs by id.
export function pictureOf(exercise) {
  if (exercise.picture !== undefined) return exercise.picture;
  return Object.hasOwn(PICTURES, exercise.id) ? exercise.id : null;
}

// Rest and weight steps: what you chose under Exercises, otherwise a default for the movement.
export const RESTS = [0, 30, 60, 90, 120, 150, 180, 240, 300];
export const STEPS = { kg: [0.5, 1, 1.25, 2, 2.5, 5, 7.5, 10], lb: [1, 2.5, 5, 7.5, 10, 15, 20] };
const STEP_FIELD = { kg: 'stepKg', lb: 'stepLb' };
export const restOf = (exercise) => exercise.rest ?? PICTURES[pictureOf(exercise)]?.rest ?? 120;
export const stepOf = (exercise, unit) => exercise[STEP_FIELD[unit]] ?? PICTURES[pictureOf(exercise)]?.step[unit] ?? (unit === 'lb' ? 5 : 2.5);

export const formatTime = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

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

const heaviestSet = (sets) => sets.filter(Boolean)
  .reduce((best, x) => (!best || x.kg > best.kg || (x.kg === best.kg && x.reps > best.reps) ? x : best), null);

// The next weight up or down (direction 1 or -1) in the given unit. After a change between
// kg and lb it goes to a full step that is a real change, not just rounding.
export function nextWeight(set, step, unit, direction) {
  if (set.unit === unit) return Number((set.value + direction * step).toFixed(3));
  const target = convert(set.value, set.unit, unit) + direction * 0.35 * step;
  const steps = direction > 0 ? Math.ceil(target / step - 1e-9) : Math.floor(target / step + 1e-9);
  return Number((steps * step).toFixed(3));
}

// What to do with the weight next time, based on how the session felt.
// Returns { text, weight? }; weight is only set when it should go up.
export function advice(log, exercise, unit) {
  const set = log?.feel ? heaviestSet(log.sets) : null;
  if (!set) return null;
  const step = stepOf(exercise, unit);
  const now = `${set.unit === unit ? formatNumber(set.value, 3) : formatNumber(convert(set.value, set.unit, unit), 1)} ${unit}`;
  if (log.feel === 'hard') {
    const lower = nextWeight(set, step, unit, -1);
    return { text: `keep ${now}${lower > 0 ? `, or go down to ${formatNumber(lower, 3)} ${unit} if you could not finish your reps` : ''}.` };
  }
  if (log.feel === 'good') return { text: `keep ${now} until it feels easy.` };
  if (setsDone(log) < exercise.sets) return { text: `keep ${now} and finish all ${exercise.sets} sets first.` };
  const weight = nextWeight(set, step, unit, 1);
  return makeSet(weight, unit, 1) ? { text: `go up to ${formatNumber(weight, 3)} ${unit}.`, weight } : null;
}

/* ---------- personal records ---------- */

const allSets = (logs) => logs.flatMap((l) => l.sets.filter(Boolean));

// A record is more weight than ever before, or more reps than before at a weight you already used.
// earlier: all previous sessions of the same exercise. The first session is never a record.
export function sessionRecord(log, earlier) {
  const before = allSets(earlier);
  const sets = log ? log.sets.filter(Boolean) : [];
  if (!before.length || !sets.length) return null;
  const best = heaviestSet(before);
  const top = heaviestSet(sets);
  if (top.kg - best.kg >= SAME_KG) return { type: 'weight', set: top, before: best };
  let found = null;
  for (const x of sets) {
    const same = before.filter((b) => Math.abs(b.kg - x.kg) < SAME_KG);
    if (!same.length || before.some((b) => b.kg > x.kg - SAME_KG && b.reps >= x.reps)) continue;
    if (!found || x.kg > found.set.kg || (x.kg === found.set.kg && x.reps > found.set.reps)) {
      found = { type: 'reps', set: x, before: same.reduce((a, b) => (b.reps > a.reps ? b : a)) };
    }
  }
  return found;
}

export function formatRecord({ type, set, before }) {
  const weight = (x) => `${formatNumber(x.value, 3)} ${x.unit}${x.unit === 'lb' ? ` (${formatNumber(x.kg, 1)} kg)` : ''}`;
  return type === 'weight' ? `${weight(set)}, before ${weight(before)}` : `${set.reps} reps at ${weight(set)}, before ${before.reps}`;
}

// Estimated weight for a single rep (Epley formula). Too inaccurate above 12 reps.
export const ONE_REP_LIMIT = 12;
export function oneRepMax(set) {
  if (set.reps > ONE_REP_LIMIT || !set.kg) return null;
  return set.reps === 1 ? set.kg : set.kg * (1 + set.reps / 30);
}

// Best values of all sessions, each with the day it was reached first.
export function records(logs) {
  let heaviest = null;
  let oneRep = null;
  for (const l of [...logs].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    for (const set of l.sets.filter(Boolean)) {
      const diff = heaviest ? set.kg - heaviest.set.kg : Infinity;
      if (diff >= SAME_KG || (diff > -SAME_KG && set.reps > heaviest.set.reps)) heaviest = { set, date: l.date };
      const kg = oneRepMax(set);
      if (kg !== null && (!oneRep || kg - oneRep.kg >= SAME_KG)) oneRep = { kg, set, date: l.date };
    }
  }
  return { heaviest, oneRep };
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

export const addDays = (date, days) => new Date((dayNumber(date) + days) * DAY_MS).toISOString().slice(0, 10);

// Weeks start on Monday. 1 January 1970 was a Thursday.
export const weekStart = (date) => addDays(date, -((dayNumber(date) + 3) % 7));

export const weekday = (date) => new Date(dayNumber(date) * DAY_MS).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });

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

// Everything done in the week that starts on `monday`.
export function weekSummary(logs, exercises, monday) {
  const all = [...logs];
  const end = addDays(monday, 7);
  const order = new Map([...exercises].sort((a, b) => (a.workout === b.workout ? a.order - b.order : a.workout < b.workout ? -1 : 1))
    .map((e, i) => [e.id, i]));
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const inWeek = all.filter((l) => l.date >= monday && l.date < end && byId.has(l.exerciseId))
    .sort((a, b) => (a.date === b.date ? order.get(a.exerciseId) - order.get(b.exerciseId) : a.date < b.date ? -1 : 1));
  const days = new Map();
  const perExercise = new Map();
  const newRecords = [];
  for (const l of inWeek) {
    const exercise = byId.get(l.exerciseId);
    const day = days.get(l.date) || { date: l.date, exercises: [], sets: 0 };
    day.exercises.push(exercise);
    day.sets += setsDone(l);
    days.set(l.date, day);
    perExercise.set(exercise, (perExercise.get(exercise) || 0) + setsDone(l));
    const record = sessionRecord(l, all.filter((x) => x.exerciseId === l.exerciseId && x.date < l.date));
    if (record) newRecords.push({ exercise, date: l.date, record });
  }
  return {
    days: [...days.values()],
    sets: inWeek.reduce((sum, l) => sum + setsDone(l), 0),
    muscles: muscleSets([...perExercise].map(([exercise, sets]) => ({ exercise, sets }))),
    records: newRecords,
  };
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
    if (e.rest !== undefined && !RESTS.includes(e.rest)) fail(where);
    if (e.stepKg !== undefined && !STEPS.kg.includes(e.stepKg)) fail(where);
    if (e.stepLb !== undefined && !STEPS.lb.includes(e.stepLb)) fail(where);
    ids.add(e.id);
    return {
      id: e.id, name, workout: e.workout, order: e.order,
      unit: e.unit, sets: e.sets, archived: e.archived, picture: pictureOf(e),
      ...(e.rest !== undefined && { rest: e.rest }), ...(e.stepKg !== undefined && { stepKg: e.stepKg }),
      ...(e.stepLb !== undefined && { stepLb: e.stepLb }),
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
