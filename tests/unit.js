import * as c from '../docs/js/core.js';

const failures = [];
let count = 0;
const eq = (actual, expected, name) => {
  count++;
  const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== e) failures.push(`${name}: got ${a}, expected ${e}`);
};
const eqMap = (a, b, name) => eq(Object.entries(a).sort(), Object.entries(b).sort(), name);
const rejects = (change, name) => {
  count++;
  const b = JSON.parse(JSON.stringify(good));
  const text = change(b);
  try { c.parseBackup(typeof text === 'string' ? text : JSON.stringify(b)); failures.push(`${name}: was accepted`); }
  catch (err) { if (!(err instanceof c.BackupError)) failures.push(`${name}: wrong error ${err}`); }
};

for (const [t, v] of [['62,5', 62.5], ['62.5', 62.5], [' 60 ', 60], ['0', 0], ['60.', 60], ['', null], ['abc', null],
  ['-5', null], ['1.2.3', null], ['1e3', null], ['NaN', null]]) eq(c.parseWeight(t), v, `weight "${t}"`);
for (const [t, v] of [['10', 10], ['0', null], ['1.5', null], ['', null], ['1000', null]]) eq(c.parseReps(t), v, `reps "${t}"`);

eq(c.formatNumber(c.toKg(135, 'lb'), 2), '61.23', '135 lb in kg');
eq(c.makeSet(3000, 'lb', 5), null, 'absurd weight');
eq(c.makeSet(0, 'kg', 5), { value: 0, unit: 'kg', kg: 0, reps: 5 }, 'bodyweight 0 kg');
const set = (v, u, r) => c.makeSet(v, u, r);
eq(c.compareSets(set(61.2, 'kg', 10), set(135, 'lb', 10)).text, 'Same as last time', 'lb and kg match');
eq(c.compareSets(set(60, 'kg', 10), set(135, 'lb', 10)).met, false, '60 kg is less than 135 lb');
eq(c.compareSets(set(62.5, 'kg', 9), set(60, 'kg', 10)), { kg: 2.5, reps: -1, met: false, text: '+2.5 kg, −1 rep' }, 'mixed');

eq(c.localDate(new Date(2026, 0, 5, 0, 30)), '2026-01-05', 'just after midnight');
eq(c.localDate(new Date(2026, 0, 5, 23, 30)), '2026-01-05', 'just before midnight');
eq([c.isValidDate('2026-02-29'), c.isValidDate('2028-02-29'), c.isValidDate('2026-13-01')], [false, true, false], 'dates');

const log = (date, exerciseId, sets, updatedAt = 1) => ({ id: `${date}_${exerciseId}`, date, exerciseId, sets, updatedAt });
const logs = [log('2026-12-20', 'squats', [set(80, 'kg', 5)], 1), log('2026-12-10', 'squats', [set(70, 'kg', 5)], 9),
  log('2026-12-21', 'rowing', [set(50, 'kg', 8)], 2)];
eq(c.lastSession(logs, 'squats', '2026-12-24').date, '2026-12-20', 'backdated entry is not the last session');
eq(c.lastSession(logs, 'squats', '2026-12-20').date, '2026-12-10', 'same day is excluded');
eq(c.lastSession(logs, 'squats', '2026-12-10'), null, 'first session has no goal');
eq(c.suggestWorkout(logs, c.DEFAULT_EXERCISES, '2026-12-24'), 'A', 'B was last, so A');
eq(c.suggestWorkout(logs, c.DEFAULT_EXERCISES, '2026-12-21'), 'B', 'B already started today');
eq(c.suggestWorkout([], c.DEFAULT_EXERCISES, '2026-12-21'), 'A', 'first use');
const st = c.sessionStats(log('2026-12-20', 'x', [set(60, 'kg', 10), null, set(70, 'kg', 5)]));
eq([st.heaviest, st.volume, st.sets.length], [70, 950, 2], 'session stats');

const D = 86400000;
const at = (t) => [log('2026-01-01', 'squats', [set(1, 'kg', 1)], t)];
eq([c.backupDue([], null, 100 * D), c.backupDue(at(D), null, 5 * D), c.backupDue(at(D), null, 9 * D),
  c.backupDue(at(D), 2 * D, 100 * D), c.backupDue(at(3 * D), 2 * D, 8 * D), c.backupDue(at(3 * D), 2 * D, 10 * D)],
[false, false, true, false, false, true], 'backup reminder');

eq(c.DEFAULT_EXERCISES.map((e) => `${e.workout}:${e.name}`), ['A:Squats', 'A:Deadlift', 'A:Overhead press', 'B:Bench press',
  'B:Face pulls', 'B:Lat pulls', 'B:Rowing'], 'default exercises');

const good = c.buildBackup(c.DEFAULT_EXERCISES, [log('2026-12-20', 'squats', [set(135, 'lb', 5), null, set(60, 'kg', 5)], 5)], 1.7e12);
const back = c.parseBackup(JSON.stringify(good));
eq([back.exercises, back.logs, back.exportedAt], [good.exercises, good.logs, 1.7e12], 'export and import round trip');
const tampered = JSON.parse(JSON.stringify(good));
tampered.logs[0].sets[0].kg = 9999; tampered.logs[0].id = 'x'; tampered.logs[0].extra = '<img>';
eq(c.parseBackup(JSON.stringify(tampered)).logs, good.logs, 'kg and id recalculated, unknown fields dropped');
const old = JSON.parse(JSON.stringify(good));
old.exercises.forEach((e) => { delete e.picture; });
old.exercises.push({ ...old.exercises[0], id: 'ex-1' });
eq(c.parseBackup(JSON.stringify(old)).exercises.map((e) => e.picture), [...c.DEFAULT_EXERCISES.map((e) => e.id), null], 'older backup gets its pictures');
const felt = JSON.parse(JSON.stringify(good)); felt.logs[0].feel = 'hard';
eq(c.parseBackup(JSON.stringify(felt)).logs[0].feel, 'hard', 'feeling survives export and import');
rejects((b) => { b.logs[0].feel = 'toString'; }, 'unknown feeling');
rejects((b) => { b.exercises[0].picture = '<svg>'; }, 'unknown picture');
const three = [set(60, 'kg', 10), set(60, 'kg', 10), set(60, 'kg', 10)];
eq([c.formatSession({ sets: three }), c.formatSession({ sets: three.slice(0, 1) }), c.formatSession({ sets: [three[0], null, set(60, 'kg', 8)] })],
  ['3 sets of 60 kg × 10', '1 set of 60 kg × 10', '60 kg × 10, 60 kg × 8'], 'session text');
eq([c.advice({ sets: three }, 3), c.advice(null, 3), c.advice({ sets: three, feel: 'easy' }, 3)], [null, null, 'go up in weight.'], 'advice');
const plan = (w) => Object.fromEntries(c.muscleSets(c.DEFAULT_EXERCISES.filter((e) => e.workout === w)
  .map((exercise) => ({ exercise, sets: 3 }))).map((r) => [r.id, r.sets]));
eqMap(plan('A'), { glutes: 6, quads: 4.5, lowerBack: 4.5, frontDelts: 3, hamstrings: 3, upperBack: 3, forearms: 1.5, adductors: 3, sideDelts: 1.5, triceps: 1.5 },
  'muscles in set A');
eqMap(plan('B'), { upperBack: 7.5, lats: 6, rearDelts: 6, biceps: 3, chest: 3, forearms: 3, frontDelts: 1.5, lowerBack: 1.5, triceps: 1.5 }, 'muscles in set B');
eq(c.muscleSets([{ exercise: { id: 'ex-1', name: 'X', picture: null }, sets: 3 }]), [], 'exercise without movement');
eq([0, 0.5, 2, 2.5, 4, 6, 6.5].map(c.heatLevel), [0, 1, 1, 2, 2, 3, 4], 'color steps');
eq(Object.values(c.PICTURES).flatMap((x) => [...x.main, ...x.assist]).filter((m) => !c.MUSCLES[m]), [], 'all muscles have a name');
rejects(() => 'not json', 'not JSON');
rejects(() => 'null', 'null');
rejects((b) => { b.app = 'other'; }, 'other app');
rejects((b) => { b.schema = 2; }, 'other schema');
rejects((b) => { b.logs = {}; }, 'logs not a list');
rejects((b) => { b.exportedAt = 'x'; }, 'bad export date');
rejects((b) => { b.exercises.push(b.exercises[0]); }, 'duplicate exercise');
rejects((b) => { b.exercises[0].name = ' '; }, 'empty name');
rejects((b) => { b.exercises[0].unit = 'st'; }, 'bad unit');
rejects((b) => { b.exercises.shift(); }, 'entry for unknown exercise');
rejects((b) => { b.logs.push(b.logs[0]); }, 'duplicate entry');
rejects((b) => { b.logs[0].date = '2026-02-30'; }, 'bad date');
rejects((b) => { b.logs[0].sets[0].value = -1; }, 'negative weight');
rejects((b) => { b.logs[0].sets[0].reps = '5'; }, 'reps as text');
rejects((b) => { b.logs[0].sets = []; }, 'empty entry');

for (const [a, b] of [[60, 80], [60, 60], [0, 0], [61.2, 61.3], [900, 12500]]) {
  const t = c.niceTicks(a, b);
  eq(t[0] <= a && t[t.length - 1] >= b && t.length >= 2 && t.length <= 8 && t[0] >= 0, true, `ticks ${a}-${b}: ${t}`);
}

document.getElementById('out').textContent = JSON.stringify({ count, failures });
