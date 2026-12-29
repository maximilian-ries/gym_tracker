// Rest timer. It stores the end time, so it stays right when iOS pauses the app in the background.
import { formatTime } from './core.js';
import { setMeta } from './db.js';

const $ = (id) => document.getElementById(id);
const KEEP_MS = 5 * 60000; // how long "Rest is over" stays visible

let timer = null; // { key, name, end, over }
let ticker;
let audio = null;
let lock = null;

// Created during the tap, because iOS only allows sound after one. "ambient" mixes with your music.
function prepareSound() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    audio ||= new AudioContext();
    audio.resume().catch(() => {});
  } catch { audio = null; }
}

function beep() {
  if (audio?.state !== 'running') return;
  for (const at of [0, 0.25, 0.5]) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const t = audio.currentTime + at;
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.3, t);
    volume.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    tone.connect(volume).connect(audio.destination);
    tone.start(t);
    tone.stop(t + 0.2);
  }
}

// Keeps the screen on while resting, where the phone supports it.
async function keepAwake() {
  if (lock || !navigator.wakeLock || document.hidden) return;
  try {
    const got = await navigator.wakeLock.request('screen');
    if (lock || !timer || timer.over) { got.release(); return; }
    lock = got;
    got.addEventListener('release', () => { if (lock === got) lock = null; });
  } catch { /* not allowed, for example in low power mode */ }
}

function letSleep() {
  lock?.release().catch(() => {});
  lock = null;
}

function paint() {
  $('rest').hidden = !timer;
  document.documentElement.classList.toggle('resting', Boolean(timer));
  if (!timer) return;
  const left = timer.end - Date.now();
  if (left <= 0 && !timer.over) {
    timer.over = true;
    if (left > -3000 && !document.hidden) beep(); // no late sound when you come back to the app
    letSleep();
  }
  if (left < -KEEP_MS) { stopRest(); return; }
  $('rest').classList.toggle('over', timer.over);
  $('rest-time').textContent = formatTime(Math.max(0, Math.ceil(left / 1000)));
  const label = timer.over ? 'Rest is over' : `Rest after ${timer.name}`;
  if ($('rest-label').textContent !== label) $('rest-label').textContent = label;
  $('rest-less').hidden = timer.over;
  $('rest-stop').textContent = timer.over ? 'OK' : 'Skip';
}

function run() {
  clearInterval(ticker);
  if (timer) ticker = setInterval(paint, 250);
  paint();
  if (timer && !timer.over) keepAwake();
}

const store = () => setMeta('rest', timer && { key: timer.key, name: timer.name, end: timer.end }).catch(console.error);

export function startRest(key, name, seconds) {
  if (!seconds) { stopRest(); return; }
  prepareSound();
  timer = { key, name, end: Date.now() + seconds * 1000, over: false };
  store();
  run();
}

// With a key, only stops the rest that this set started.
export function stopRest(key) {
  if (!timer || (key && timer.key !== key)) return;
  timer = null;
  letSleep();
  store();
  run();
}

function change(seconds) {
  if (!timer) return;
  prepareSound();
  timer.end = Math.max(timer.end, Date.now()) + seconds * 1000;
  timer.over = false;
  store();
  run();
}

export function setupRest(saved) {
  $('rest-less').addEventListener('click', () => change(-30));
  $('rest-more').addEventListener('click', () => change(30));
  $('rest-stop').addEventListener('click', () => stopRest());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && timer) run(); });
  if (saved && Number.isFinite(saved.end) && saved.end > Date.now() - KEEP_MS) {
    timer = { key: saved.key, name: String(saved.name), end: saved.end, over: false };
    run();
  }
}
