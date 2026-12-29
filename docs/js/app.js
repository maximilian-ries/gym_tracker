import * as core from './core.js';
import * as db from './db.js';
import { drawChart } from './chart.js';
import { drawBody } from './body.js';
import { drawPicture } from './pictures.js';
import { h } from './dom.js';
import { setupRest, startRest, stopRest } from './rest.js';

const $ = (id) => document.getElementById(id);
const main = $('main');

const state = {
  exercises: [], logs: new Map(), drafts: {}, lastBackup: null,
  view: 'log', workout: 'A', date: core.localDate(), progressId: null, metric: 'heaviest', muscles: 'plan', week: null,
};

/* ---------- shared UI ---------- */

let toastTimer;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

function showError(text) {
  $('error').textContent = text;
  $('error').hidden = false;
}

async function save(promise) {
  try {
    await promise;
    $('error').hidden = true;
    return true;
  } catch (err) {
    console.error(err);
    showError('Your last change could not be saved. Close the app, open it again and check the entry.');
    return false;
  }
}

function ask(text, okLabel, cancelLabel = 'Cancel') {
  return new Promise((resolve) => {
    const dialog = $('dialog');
    let answer = false;
    const done = (value) => () => { answer = value; dialog.close(); };
    dialog.replaceChildren(
      h('p', null, text),
      h('div', { class: 'actions' },
        h('button', { type: 'button', id: 'dialog-cancel', onclick: done(false) }, cancelLabel),
        h('button', { type: 'button', id: 'dialog-ok', class: 'primary', onclick: done(true) }, okLabel)),
    );
    dialog.addEventListener('close', () => resolve(answer), { once: true });
    dialog.showModal();
  });
}

function segmented(label, options, selected, onselect) {
  return h('div', { class: 'segmented', role: 'group', 'aria-label': label },
    options.map(([value, text]) => h('button', {
      type: 'button', 'data-value': value, 'aria-pressed': String(value === selected), onclick: () => onselect(value),
    }, text)));
}

const byOrder = (a, b) => a.order - b.order;
const active = (workout) => state.exercises.filter((e) => !e.archived && e.workout === workout).sort(byOrder);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* ---------- Log ---------- */

// Changes one exercise-day. A day without any finished set is not stored.
function updateLog(exercise, changes) {
  const id = core.logId(state.date, exercise.id);
  const old = state.logs.get(id);
  const log = { id, date: state.date, exerciseId: exercise.id, sets: [], ...old, ...changes, updatedAt: Date.now() };
  log.sets = core.trimSets(log.sets);
  if (!log.feel) delete log.feel;
  if (log.sets.length) state.logs.set(id, log); else state.logs.delete(id);
  return save(db.saveLog(id, log.sets.length ? log : null, { ...state.drafts }));
}

function exerciseCard(exercise) {
  const id = core.logId(state.date, exercise.id);
  const last = core.lastSession(state.logs.values(), exercise.id, state.date);
  const log = () => state.logs.get(id) || null;
  const sets = () => log()?.sets || [];
  const earlier = core.logsFor(state.logs.values(), exercise.id).filter((l) => l.date < state.date);
  const latest = (list) => list.findLast(Boolean) || null;

  // Fields start with what was typed, else today's latest set, else last session's first set.
  const draft = state.drafts[id];
  let source = latest(sets()) || last?.sets.find(Boolean) || null;
  let typed = Boolean(draft?.typed); // true if you typed this weight, false if it was filled in
  let unit = draft?.unit || latest(sets())?.unit || exercise.unit;
  const filledIn = (u) => (source.unit === u ? core.formatNumber(source.value, 3)
    : core.formatNumber(core.convert(source.value, source.unit, u), 1));
  let shown = exercise.sets;
  let lastTap = { index: -1, time: 0 };

  const weight = h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: 8, class: 'weight',
    'aria-label': `${exercise.name}, weight`, value: draft ? draft.w : source ? filledIn(unit) : '',
  });
  const reps = h('input', {
    type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: 3, class: 'reps',
    'aria-label': `${exercise.name}, reps per set`, value: draft ? draft.r : source ? String(source.reps) : '',
  });
  const unitButton = h('button', { type: 'button', class: 'unit' });
  const compare = h('p', { class: 'compare muted' });
  const buttons = h('div', { class: 'sets', role: 'group', 'aria-label': `${exercise.name}, finished sets` });
  const progress = h('p', { class: 'progress', 'aria-live': 'polite' });
  const record = h('p', { class: 'record', 'aria-live': 'polite', hidden: true });
  const feelBox = h('div', { class: 'feel' });
  const hintBox = h('div');

  const readInput = () => {
    const w = core.parseWeight(weight.value);
    const r = core.parseReps(reps.value);
    return w !== null && r !== null ? core.makeSet(w, unit, r) : null;
  };
  const goalFor = (i) => last?.sets[i] || latest(last?.sets || []);

  function paintInput() {
    const w = core.parseWeight(weight.value);
    const badWeight = weight.value.trim() !== '' && (w === null || !core.makeSet(w, unit, 1));
    const badReps = reps.value.trim() !== '' && core.parseReps(reps.value) === null;
    weight.setAttribute('aria-invalid', String(badWeight));
    reps.setAttribute('aria-invalid', String(badReps));
    unitButton.textContent = unit;
    unitButton.setAttribute('aria-label', `${exercise.name}, unit ${unit}. Tap to switch.`);
    const set = readInput();
    const goal = last?.sets.find(Boolean);
    compare.classList.toggle('open', badWeight || badReps);
    if (badWeight) compare.textContent = 'Check the weight.';
    else if (badReps) compare.textContent = 'Check the reps.';
    else if (!set) compare.textContent = 'Enter weight and reps, then tap a number after each set.';
    else if (goal) {
      const c = core.compareSets(set, goal);
      compare.textContent = c.kg || c.reps ? `${c.text} compared with last time` : c.text;
    } else compare.textContent = 'Tap a number after each set.';
  }

  function paintSets() {
    const list = sets();
    const done = core.setsDone(log());
    shown = Math.max(shown, exercise.sets, list.length);
    const focused = [...buttons.children].indexOf(document.activeElement);
    buttons.replaceChildren(...Array.from({ length: shown }, (_, i) => h('button', {
      type: 'button', class: 'set', 'aria-pressed': String(Boolean(list[i])),
      'aria-label': `Set ${i + 1}${list[i] ? `, done, ${core.formatSet(list[i])}. Tap to undo.` : ', not done'}`,
      onclick: () => toggleSet(i),
    }, h('strong', null, list[i] ? `✓ ${i + 1}` : String(i + 1)),
    h('span', null, list[i] ? core.formatSet(list[i]) : 'Tap when done'))));
    if (focused >= 0) buttons.children[focused]?.focus();

    const goalMet = last && list.filter(Boolean).length >= core.setsDone(last)
      && list.every((q, i) => !q || (core.compareSets(q, goalFor(i)).met));
    const all = done >= exercise.sets;
    progress.textContent = `${done} of ${Math.max(exercise.sets, done)} sets done${all && goalMet ? ' – goal met' : ''}`;
    progress.classList.toggle('met', all);

    const best = core.sessionRecord(log(), earlier);
    record.hidden = !best;
    record.textContent = best ? `★ New record: ${core.formatRecord(best)}` : '';

    const feel = log()?.feel;
    feelBox.hidden = !done;
    const next = done >= exercise.sets ? core.advice(log(), exercise, unit) : null;
    feelBox.replaceChildren(
      h('p', null, 'How did it feel?'),
      segmented(`${exercise.name}, how did it feel?`, Object.entries(core.FEELINGS), feel, async (value) => {
        await updateLog(exercise, { feel: value === feel ? undefined : value });
        paintSets();
      }),
      ...(next ? [h('p', { class: 'advice' }, `Next time: ${next.text}`)] : []));
  }

  // Advice from last time, in the unit that is selected now.
  function paintHint() {
    const hint = core.advice(last, exercise, unit);
    hintBox.replaceChildren(...(hint ? [
      h('p', { class: `advice${hint.weight ? ' up' : ''}` }, `Last time felt ${core.FEELINGS[last.feel].toLowerCase()}: ${hint.text}`),
      hint.weight && h('button', {
        type: 'button', class: 'use',
        onclick: () => {
          weight.value = core.formatNumber(hint.weight, 3);
          typed = true;
          keepDraft();
        },
      }, `Use ${core.formatNumber(hint.weight, 3)} ${unit}`),
    ].filter(Boolean) : []));
  }

  async function toggleSet(i) {
    // An accidental double tap must not undo the set again.
    const now = Date.now();
    if (lastTap.index === i && now - lastTap.time < 600) return;
    lastTap = { index: i, time: now };
    const list = sets().slice();
    while (list.length <= i) list.push(null);
    if (list[i]) {
      list[i] = null;
      stopRest(`${id}_${i}`);
    } else {
      const set = readInput();
      if (!set) {
        paintInput();
        compare.classList.add('open');
        const missing = core.parseWeight(weight.value) === null ? weight : reps;
        missing.focus();
        return;
      }
      list[i] = set;
      source = set;
      navigator.storage?.persist?.().catch(() => {});
      if (state.date === core.localDate()) startRest(`${id}_${i}`, exercise.name, core.restOf(exercise));
    }
    // Typed values stay in the fields for the next set; the saved set takes over after a restart.
    if (list[i] && i === core.trimSets(list).length - 1) {
      delete state.drafts[id];
      typed = false;
    }
    const saving = updateLog(exercise, { sets: list });
    paintSets(); // show the tap at once; a failed save raises the error banner
    refreshMuscles();
    await saving;
  }

  // Unfinished input survives if iOS closes the app.
  const keepDraft = () => {
    if (weight.value.trim() || reps.value.trim()) state.drafts[id] = { w: weight.value, r: reps.value, unit, typed };
    else delete state.drafts[id];
    save(db.setMeta('drafts', { ...state.drafts }));
    paintInput();
  };
  for (const field of [weight, reps]) {
    field.addEventListener('input', () => {
      if (field === weight) typed = true;
      keepDraft();
    });
    field.addEventListener('focus', () => field.select());
  }
  unitButton.addEventListener('click', () => {
    const next = unit === 'kg' ? 'lb' : 'kg';
    // A number you typed stays as it is. A number filled in from last time is converted.
    if (!typed && source) weight.value = filledIn(next);
    unit = next;
    exercise.unit = unit;
    save(db.saveExercises([exercise]));
    keepDraft();
    paintHint();
    paintSets();
  });

  paintInput();
  paintSets();
  paintHint();
  return h('section', { class: 'card', 'data-exercise': exercise.id },
    h('header', null,
      h('h2', null, exercise.name),
      h('span', { class: 'muted' }, last ? `Last: ${core.formatDate(last.date)}` : 'First session')),
    drawPicture(core.pictureOf(exercise)),
    last && h('p', { class: 'goal' }, `Goal: ${core.formatSession(last)}`),
    hintBox,
    h('div', { class: 'entry' }, weight, unitButton, h('span', { class: 'times', 'aria-hidden': 'true' }, '×'), reps,
      h('span', { class: 'muted', 'aria-hidden': 'true' }, 'reps')),
    compare, buttons,
    h('div', { class: 'below' }, progress,
      h('button', { type: 'button', class: 'quiet add-set', onclick: () => { shown += 1; paintSets(); } }, 'Extra set')),
    record, feelBox);
}

const describeMuscle = (row) => `${plural(Number(core.formatNumber(row.sets, 1)), 'set')} from ${row.from.join(', ')}`;

// Body map, name of the tapped muscle and table. explain(row or undefined) describes a tapped muscle.
function muscleParts(rows, explain, scale = { names: core.HEAT_LEVELS, level: core.heatLevel }) {
  const picked = h('p', { class: 'picked', 'aria-live': 'polite' }, 'Tap a muscle to see its name.');
  return [
    drawBody(rows, (id) => {
      picked.replaceChildren(h('strong', null, core.MUSCLES[id]), `: ${explain(rows.find((r) => r.id === id))}`);
    }, scale),
    picked,
    rows.length ? h('table', { class: 'muscles' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Muscle'), h('th', { scope: 'col' }, 'From'), h('th', { scope: 'col', class: 'num' }, 'Sets'))),
      h('tbody', null, rows.map((r) => h('tr', null,
        h('td', null, h('i', { class: `swatch heat-${scale.level(r.sets)}` }), core.MUSCLES[r.id]),
        h('td', { class: 'muted' }, r.from.join(', ')),
        h('td', { class: 'num' }, core.formatNumber(r.sets, 1)))))) : null,
  ].filter(Boolean);
}

// Redrawn whenever a set is ticked off.
let refreshMuscles = () => {};

function muscleCard() {
  const box = h('div');
  const paint = () => {
    const list = active(state.workout);
    const planned = state.muscles === 'plan';
    const rows = core.muscleSets(list.map((exercise) => ({
      exercise,
      sets: planned ? exercise.sets : core.setsDone(state.logs.get(core.logId(state.date, exercise.id))),
    })));
    const unknown = list.filter((e) => !core.pictureOf(e)).map((e) => e.name);
    box.replaceChildren(...[
      segmented('Muscle map shows', [['plan', 'Full workout'], ['done', 'Done so far']], state.muscles, (m) => { state.muscles = m; paint(); }),
      ...muscleParts(rows, (row) => row ? describeMuscle(row) : planned ? 'not a main or assisting muscle here' : 'no sets yet'),
      rows.length ? null : h('p', { class: 'muted' }, planned ? 'No exercises with known muscles.' : 'Tick off a set to see it here.'),
      h('p', { class: 'muted small' }, 'Main muscles count as a full set, assisting muscles as half. This is an estimate, not a measurement.'
        + (unknown.length ? ` Not included, because no movement is chosen under Exercises: ${unknown.join(', ')}.` : ''))].filter(Boolean));
  };
  refreshMuscles = paint;
  paint();
  return h('section', { class: 'card', id: 'muscles' },
    h('header', null, h('h2', null, `Muscles in set ${state.workout}`)), box);
}

function renderLog() {
  const date = h('input', {
    type: 'date', id: 'date', value: state.date, 'aria-label': 'Workout date',
    onchange: (ev) => {
      if (core.isValidDate(ev.target.value)) state.date = ev.target.value;
      render();
    },
  });
  const list = active(state.workout);
  const isToday = state.date === core.localDate();
  main.replaceChildren(
    h('div', { class: 'toolbar' },
      segmented('Workout', [['A', 'Set A'], ['B', 'Set B']], state.workout, (w) => { state.workout = w; render(); }),
      date),
    ...[!isToday && h('p', { class: 'note' }, 'You are editing a different day. ',
      h('button', { type: 'button', class: 'link', onclick: () => { state.date = core.localDate(); render(); } }, 'Go to today')),
    core.backupDue(state.logs.values(), state.lastBackup) && h('div', { class: 'note', id: 'backup-due' },
      h('span', null, 'Your workouts have not been backed up for more than 7 days.'),
      h('button', { type: 'button', class: 'primary', onclick: exportBackup }, 'Back up now'))].filter(Boolean),
    ...list.map(exerciseCard),
    ...(list.length ? [muscleCard()] : []),
    ...(list.length ? [] : [h('p', { class: 'empty' }, `Set ${state.workout} has no exercises. Add one under Exercises.`)]),
  );
}

/* ---------- Week ---------- */

function renderWeek() {
  const today = core.localDate();
  const thisWeek = core.weekStart(today);
  const monday = state.week || thisWeek;
  const logs = [...state.logs.values()];
  const week = core.weekSummary(logs, state.exercises, monday);
  const before = core.weekSummary(logs, state.exercises, core.addDays(monday, -7));
  const go = (days) => () => { state.week = core.addDays(monday, days); render(); };
  const trained = new Set(week.days.map((d) => d.date));
  const current = monday === thisWeek;

  // Muscles your exercises could train, but that got nothing this week.
  const planned = core.muscleSets(state.exercises.filter((e) => !e.archived).map((exercise) => ({ exercise, sets: 1 }))).map((r) => r.id);
  const got = new Set(week.muscles.map((r) => r.id));
  const names = (ids) => ids.map((id) => core.MUSCLES[id]).join(', ');
  const missed = planned.filter((id) => !got.has(id));
  const never = Object.keys(core.MUSCLES).filter((id) => !planned.includes(id) && !got.has(id));

  main.replaceChildren(...[
    h('div', { class: 'week-nav' },
      h('button', { type: 'button', id: 'week-back', 'aria-label': 'Week before', onclick: go(-7) }, '‹'),
      h('h2', null, `${core.formatDate(monday, false)} – ${core.formatDate(core.addDays(monday, 6))}`,
        h('span', null, current ? 'This week' : monday === core.addDays(thisWeek, -7) ? 'Last week' : 'Earlier week')),
      h('button', { type: 'button', id: 'week-next', 'aria-label': 'Next week', disabled: monday >= thisWeek, onclick: go(7) }, '›')),
    h('section', { class: 'card', id: 'week-summary' },
      h('ul', { class: 'week-days' }, Array.from({ length: 7 }, (_, i) => {
        const date = core.addDays(monday, i);
        const done = trained.has(date);
        return h('li', { class: `${done ? 'trained' : ''}${date === today ? ' today' : ''}`, 'aria-label': `${core.weekday(date)} ${core.formatDate(date)}${done ? ', trained' : ''}` },
          core.weekday(date), h('strong', null, done ? '✓' : String(Number(date.slice(8)))));
      })),
      h('dl', { class: 'facts' },
        h('div', null, h('dt', null, 'Training days'), h('dd', null, h('strong', null, String(week.days.length)), `week before: ${before.days.length}`)),
        h('div', null, h('dt', null, 'Sets done'), h('dd', null, h('strong', null, String(week.sets)), `week before: ${before.sets}`)))),
    week.records.length && h('section', { class: 'card', id: 'week-records' },
      h('header', null, h('h2', null, 'New records')),
      h('ul', { class: 'list' }, week.records.map((r) => h('li', null, h('strong', null, `★ ${r.exercise.name}: `), core.formatRecord(r.record))))),
    h('section', { class: 'card', id: 'week-muscles' },
      h('header', null, h('h2', null, 'Muscles this week')),
      ...muscleParts(week.muscles, (row) => (row ? describeMuscle(row) : 'no sets in this week'), { names: core.WEEK_LEVELS, level: core.weekLevel }),
      week.days.length && missed.length ? h('p', { id: 'week-missed' }, h('strong', null, current ? 'No sets yet: ' : 'No sets: '), `${names(missed)}.`) : null,
      never.length ? h('p', { class: 'muted small' }, `None of your exercises is set up to train: ${names(never)}.`) : null,
      h('p', { class: 'muted small' }, 'Main muscles count as a full set, assisting muscles as half. This is an estimate, not a measurement.')),
    week.days.length ? h('section', { class: 'card', id: 'week-list' },
      h('header', null, h('h2', null, 'Workouts'), h('span', { class: 'muted' }, 'Tap a date to edit')),
      h('table', null,
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Date'), h('th', { scope: 'col' }, 'Exercises'), h('th', { scope: 'col', class: 'num' }, 'Sets'))),
        h('tbody', null, week.days.map((d) => h('tr', null,
          h('td', null, h('button', { type: 'button', class: 'link', onclick: () => editDay(d.date, d.exercises[0]) }, `${core.weekday(d.date)} ${core.formatDate(d.date, false)}`)),
          h('td', null, d.exercises.map((e) => e.name).join(', ')),
          h('td', { class: 'num' }, String(d.sets)))))))
      : h('p', { class: 'empty' }, current ? 'No workouts this week yet.' : 'No workouts in this week.'),
  ].filter(Boolean));
}

/* ---------- Progress ---------- */

const METRICS = { heaviest: 'Heaviest set', volume: 'Total volume' };

function renderProgress() {
  const options = (list) => list.map((e) => h('option', { value: e.id }, e.name));
  const group = (label, list) => (list.length ? h('optgroup', { label }, options(list)) : null);
  const archived = state.exercises.filter((e) => e.archived).sort(byOrder);
  if (!state.exercises.some((e) => e.id === state.progressId)) {
    state.progressId = (active(state.workout)[0] || state.exercises[0])?.id || null;
  }
  if (!state.progressId) {
    main.replaceChildren(h('p', { class: 'empty' }, 'Add an exercise first.'));
    return;
  }
  const select = h('select', {
    id: 'progress-exercise', 'aria-label': 'Exercise',
    onchange: (ev) => { state.progressId = ev.target.value; render(); },
  }, group('Set A', active('A')), group('Set B', active('B')), group('Archived', archived));
  select.value = state.progressId;

  const sessions = core.logsFor(state.logs.values(), state.progressId).map(core.sessionStats);
  const chart = h('div', { class: 'chart-box' });
  const metric = METRICS[state.metric];
  main.replaceChildren(
    h('div', { class: 'toolbar' }, select,
      segmented('Metric', Object.entries(METRICS), state.metric, (m) => { state.metric = m; render(); })),
    h('section', { class: 'card' },
      h('header', null, h('h2', null, `${metric} per session`), h('span', { class: 'muted' }, 'kg')),
      state.metric === 'volume' ? h('p', { class: 'muted' }, 'Weight × reps, added up over all sets.') : null,
      chart),
  );
  if (!sessions.length) {
    chart.append(h('p', { class: 'empty' }, 'No sessions yet. Log this exercise once to see it here.'));
    return;
  }
  drawChart(chart, sessions.map((x) => ({
    date: x.date, value: x[state.metric], detail: core.formatSession(x) + (x.feel ? ` (${core.FEELINGS[x.feel].toLowerCase()})` : ''),
  })), metric);

  const best = core.records(core.logsFor(state.logs.values(), state.progressId));
  main.append(h('section', { class: 'card', id: 'records' },
    h('header', null, h('h2', null, 'Personal records')),
    h('dl', { class: 'facts' },
      h('div', null, h('dt', null, 'Heaviest set'), h('dd', null,
        h('strong', null, `${core.formatNumber(best.heaviest.set.kg, 1)} kg`), `${core.formatSet(best.heaviest.set)}, ${core.formatDate(best.heaviest.date)}`)),
      best.oneRep && h('div', null, h('dt', null, 'Estimated one-rep max'), h('dd', null,
        h('strong', null, `${core.formatNumber(best.oneRep.kg, 1)} kg`), `from ${core.formatSet(best.oneRep.set)}, ${core.formatDate(best.oneRep.date)}`))),
    h('p', { class: 'muted small' }, best.oneRep ? 'The one-rep max is calculated, not tested. Do not load it without a warm-up and someone to help.'
      : `No one-rep estimate: it needs a set with weight and at most ${core.ONE_REP_LIMIT} reps.`)));

  main.append(h('section', { class: 'card' },
    h('header', null, h('h2', null, 'All sessions'), h('span', { class: 'muted' }, 'Tap a date to edit')),
    h('table', null,
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Date'), h('th', { scope: 'col' }, 'Sets'),
        h('th', { scope: 'col', class: 'num' }, `${metric} (kg)`))),
      h('tbody', null, sessions.slice().reverse().map((x) => h('tr', null,
        h('td', null, h('button', { type: 'button', class: 'link', onclick: () => editDay(x.date) }, core.formatDate(x.date))),
        h('td', null, x.sets.map((q) => h('div', null, core.formatSet(q))),
          x.feel ? h('div', { class: 'muted' }, `Felt ${core.FEELINGS[x.feel].toLowerCase()}`) : null),
        h('td', { class: 'num' }, core.formatNumber(x[state.metric], 1))))))));
}

function editDay(date, exercise = state.exercises.find((e) => e.id === state.progressId)) {
  if (exercise.archived) { toast('Restore this exercise under Exercises to edit it.'); return; }
  Object.assign(state, { date, workout: exercise.workout, view: 'log' });
  render();
  scrollTo(0, 0);
}

/* ---------- Exercises ---------- */

function moveExercise(exercise, step) {
  const list = active(exercise.workout);
  const i = list.indexOf(exercise);
  const j = i + step;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((e, order) => { e.order = order; });
  save(db.saveExercises(list));
  render();
}

const nextOrder = (workout) => Math.max(-1, ...active(workout).map((e) => e.order)) + 1;

async function removeExercise(exercise) {
  const hasLogs = [...state.logs.values()].some((l) => l.exerciseId === exercise.id);
  if (hasLogs) {
    if (!await ask(`Archive “${exercise.name}”? It disappears from your workout. Its history is kept, and you can restore it.`, 'Archive')) return;
    exercise.archived = true;
    save(db.saveExercises([exercise]));
  } else {
    if (!await ask(`Delete “${exercise.name}”? It has no logged sessions.`, 'Delete')) return;
    state.exercises = state.exercises.filter((e) => e !== exercise);
    save(db.deleteExercise(exercise.id));
  }
  render();
}

function exerciseEditor(exercise, index, list) {
  const update = (changes) => { Object.assign(exercise, changes); save(db.saveExercises([exercise])); };
  const select = (label, value, options, onchange) => {
    const el = h('select', { onchange: (ev) => onchange(ev.target.value) },
      options.map(([v, text]) => h('option', { value: v }, text)));
    el.value = String(value);
    return h('label', null, h('span', null, label), el);
  };
  const originalName = exercise.name;
  return h('section', { class: 'card editor', 'data-exercise': exercise.id },
    h('input', {
      type: 'text', maxlength: 60, autocomplete: 'off', value: exercise.name, 'aria-label': 'Exercise name',
      // Saved while typing: iOS may not report the end of an edit when another button is tapped.
      // An empty name goes back to the original one.
      oninput: (ev) => update({ name: ev.target.value.trim() || originalName }),
      onchange: (ev) => {
        if (!ev.target.value.trim()) toast('The name cannot be empty.');
        ev.target.value = exercise.name;
      },
    }),
    h('div', { class: 'fields' },
      select('Workout', exercise.workout, [['A', 'Set A'], ['B', 'Set B']], (workout) => {
        update({ order: nextOrder(workout), workout });
        render();
      }),
      select('Unit', exercise.unit, [['kg', 'kg'], ['lb', 'lb']], (unit) => update({ unit })),
      select('Sets', exercise.sets, Array.from({ length: core.MAX_SETS }, (_, i) => [String(i + 1), String(i + 1)]),
        (n) => update({ sets: Number(n) })),
      select('Rest (min)', core.restOf(exercise), core.RESTS.map((n) => [String(n), n ? core.formatTime(n) : 'Off']), (n) => update({ rest: Number(n) })),
      select('Step in kg', core.stepOf(exercise, 'kg'), core.STEPS.kg.map((n) => [String(n), `${n} kg`]), (n) => update({ stepKg: Number(n) })),
      select('Step in lb', core.stepOf(exercise, 'lb'), core.STEPS.lb.map((n) => [String(n), `${n} lb`]), (n) => update({ stepLb: Number(n) })),
      select('Movement (picture and muscles)', core.pictureOf(exercise) || '', [['', 'None'], ...Object.entries(core.PICTURES).map(([v, x]) => [v, x.label])],
        (picture) => { update({ picture: picture || null }); render(); })),
    h('div', { class: 'actions' },
      h('button', { type: 'button', disabled: index === 0, 'aria-label': `Move ${exercise.name} up`, onclick: () => moveExercise(exercise, -1) }, '↑'),
      h('button', { type: 'button', disabled: index === list.length - 1, 'aria-label': `Move ${exercise.name} down`, onclick: () => moveExercise(exercise, 1) }, '↓'),
      h('button', { type: 'button', class: 'danger', onclick: () => removeExercise(exercise) }, 'Remove')));
}

function addExercise(workout) {
  const id = `ex-${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
  const exercise = { id, name: 'New exercise', workout, order: nextOrder(workout), unit: 'kg', sets: 3, archived: false, picture: null };
  state.exercises.push(exercise);
  save(db.saveExercises([exercise]));
  render();
  const input = main.querySelector(`[data-exercise="${id}"] input`);
  input.focus();
  input.select();
}

function renderExercises() {
  const archived = state.exercises.filter((e) => e.archived).sort(byOrder);
  main.replaceChildren(
    ...['A', 'B'].flatMap((w) => [
      h('h2', { class: 'group' }, `Set ${w}`),
      ...active(w).map(exerciseEditor),
      h('button', { type: 'button', class: 'wide', 'data-add': w, onclick: () => addExercise(w) }, `Add exercise to set ${w}`),
    ]),
    ...(archived.length ? [h('h2', { class: 'group' }, 'Archived'),
      ...archived.map((e) => h('section', { class: 'card archived' }, h('span', null, e.name),
        h('button', {
          type: 'button',
          onclick: () => {
            Object.assign(e, { order: nextOrder(e.workout), archived: false });
            save(db.saveExercises([e]));
            render();
          },
        }, 'Restore')))] : []));
}

/* ---------- Backup ---------- */

async function markBackedUp(time) {
  state.lastBackup = time;
  await save(db.setMeta('lastBackup', time));
  render();
  toast('Backup date updated.');
}

// Everything is already in memory, so the share sheet opens directly from the tap (iOS requires that).
async function exportBackup() {
  const now = Date.now();
  const text = JSON.stringify(core.buildBackup(state.exercises, state.logs.values(), now), null, 1);
  const file = new File([text], `gym-backup-${core.localDate()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      await markBackedUp(now);
      return;
    } catch (err) {
      if (err.name === 'AbortError') { toast('Backup cancelled.'); return; }
      console.error(err); // sharing failed: fall back to a download
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  if (await ask(`Was “${file.name}” saved? The app cannot check this itself.`, 'Yes, saved', 'No')) await markBackedUp(now);
}

async function importBackup(ev) {
  const input = ev.target;
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  let data;
  try {
    if (file.size > 20e6) throw new core.BackupError('This file is too large to be a backup.');
    data = core.parseBackup(await file.text());
  } catch (err) {
    showError(`Nothing was imported. ${err instanceof core.BackupError ? err.message : 'The file could not be read.'}`);
    return;
  }
  const summary = (e, l) => `${plural(e, 'exercise')} and ${plural(l, 'entry', 'entries')}`;
  const ok = await ask(
    `Backup from ${core.formatDate(core.localDate(new Date(data.exportedAt)))}: ${summary(data.exercises.length, data.logs.length)}. `
    + `Importing it replaces everything on this device (${summary(state.exercises.length, state.logs.size)}).`, 'Replace all');
  if (!ok) return;
  if (await save(db.replaceAll({ ...data, lastBackup: data.exportedAt }))) {
    applyData(await db.loadAll());
    render();
    toast('Backup imported.');
  }
}

function renderBackup() {
  const last = state.lastBackup ? core.formatDate(core.localDate(new Date(state.lastBackup))) : 'never';
  main.replaceChildren(
    h('section', { class: 'card' },
      h('header', null, h('h2', null, 'Export'), h('span', { class: 'muted' }, `Last backup: ${last}`)),
      h('p', null, 'Saves all exercises and workouts to a file. On iPhone, choose “Save to Files”.'),
      h('button', { type: 'button', class: 'primary wide', id: 'export', onclick: exportBackup }, 'Export backup')),
    h('section', { class: 'card' },
      h('header', null, h('h2', null, 'Import')),
      h('p', null, 'Replaces everything on this device with a backup file. You are asked before anything changes.'),
      h('label', { class: 'button wide' }, 'Choose backup file',
        h('input', { type: 'file', id: 'import', accept: '.json,application/json', class: 'visually-hidden', onchange: importBackup }))),
    h('section', { class: 'card' },
      h('header', null, h('h2', null, 'Where your data is')),
      h('p', null, `${plural(state.logs.size, 'entry', 'entries')} stored only on this device. `
        + 'If you delete the app or lose the phone, only a backup file can bring them back.')));
}

/* ---------- navigation and start ---------- */

const VIEWS = { log: renderLog, week: renderWeek, progress: renderProgress, exercises: renderExercises, backup: renderBackup };

function render() {
  for (const b of document.querySelectorAll('#nav button')) {
    if (b.dataset.view === state.view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  VIEWS[state.view]();
}

function applyData({ exercises, logs, meta }) {
  state.exercises = exercises;
  state.logs = new Map(logs.map((l) => [l.id, l]));
  // Keep only typed values that belong to an existing exercise.
  state.drafts = Object.fromEntries(Object.entries(meta.drafts || {})
    .filter(([key]) => exercises.some((e) => key === core.logId(key.slice(0, 10), e.id))));
  state.lastBackup = meta.lastBackup || null;
  state.workout = core.suggestWorkout(logs, exercises, core.localDate());
}

function watchDay() {
  let today = core.localDate();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    // Coming back on a new day. The 3 h pause keeps a workout across midnight on one date.
    if (core.localDate() !== today && Date.now() - hiddenAt > 3 * 3600000) {
      const followed = state.date === today;
      today = core.localDate();
      if (followed) {
        state.date = today;
        state.workout = core.suggestWorkout(state.logs.values(), state.exercises, today);
        if (state.view === 'log') render();
      }
    }
  });
}

function installHint() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  $('install').hidden = !ios || Boolean(installed);
}

async function startServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    let reloading = false;
    const offer = (worker) => {
      $('update').hidden = false;
      $('update-now').onclick = () => { reloading = true; worker.postMessage('skip-waiting'); };
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload(); });
    if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });
  } catch (err) {
    console.error('Offline mode is not available', err);
  }
}

async function start() {
  for (const b of document.querySelectorAll('#nav button')) {
    b.addEventListener('click', () => { state.view = b.dataset.view; state.week = null; render(); scrollTo(0, 0); });
  }
  let width = innerWidth;
  addEventListener('resize', () => {
    if (innerWidth !== width) { width = innerWidth; if (state.view === 'progress') render(); }
  });
  installHint();
  startServiceWorker();
  try {
    const data = await db.loadAll();
    applyData(data);
    setupRest(data.meta.rest);
  } catch (err) {
    console.error(err);
    showError('The app cannot open its storage. If this is a private browsing window, use a normal one.');
    return;
  }
  render();
  watchDay();
  document.documentElement.dataset.ready = 'true';
}

start();
