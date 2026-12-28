// Own line drawings: start and end position of each exercise. No image files needed.
import { MUSCLES, PICTURES } from './core.js';
import { h, s } from './dom.js';

const line = (cls, ...pts) => s('polyline', { class: cls, points: pts.map((p) => p.join(',')).join(' ') });
const head = ([cx, cy]) => s('circle', { class: 'fig-head', cx, cy, r: 8 });
const plate = ([cx, cy], r = 11) => [s('circle', { class: 'gear-plate', cx, cy, r }), s('circle', { class: 'gear-dot', cx, cy, r: 2.5 })];
const dumbbell = ([x, y]) => [line('gear', [x - 8, y], [x + 8, y]), line('gear-end', [x - 8, y - 4], [x - 8, y + 4]), line('gear-end', [x + 8, y - 4], [x + 8, y + 4])];
const floor = () => line('fig-floor', [6, 104], [104, 104]);

// Person seen from the side; joints are [x, y]
const side = (p) => [
  line('fig-limb', p.hip, p.knee, p.ankle, [p.ankle[0] + 9, p.ankle[1] + 2]),
  line('fig-body', p.shoulder, p.hip), head(p.head), line('fig-arm', p.shoulder, p.elbow, p.hand),
];

const lying = { head: [19, 59], shoulder: [33, 62], hip: [60, 63], knee: [82, 66], ankle: [83, 100] };
const bench = () => [line('fig-prop', [12, 72], [70, 72]), line('fig-prop', [22, 72], [22, 103]), line('fig-prop', [60, 72], [60, 103])];

const bent = { head: [77, 39], shoulder: [64, 47], hip: [40, 60], knee: [54, 78], ankle: [48, 100] };

// Person seen from the front, both arms given for the left side and mirrored
const mirror = ([x, y]) => [110 - x, y];
const front = (y, elbow, hand, legs) => [
  ...[legs, legs.map(mirror)].map((l) => line('fig-limb', ...l)),
  line('fig-torso', [55, y + 3], [55, y + 24]), line('fig-body', [44, y], [66, y]), head([55, y - 16]),
  line('fig-arm', [43, y], elbow, hand), line('fig-arm', mirror([43, y]), mirror(elbow), mirror(hand)),
];
const standing = [[50, 58], [47, 80], [46, 102]];
const seated = [[50, 76], [41, 83], [41, 102]];
// Narrow V-shaped handle
const latMachine = (y) => [line('gear-cable', [55, -8], [55, y - 9]), line('gear', [48, y], [55, y - 9], [62, y])];
const seat = () => [line('fig-prop', [40, 86], [70, 86]), line('fig-prop', [55, 86], [55, 103])];
const cableColumn = (hand) => [line('fig-prop', [102, -4], [102, 103]), line('gear-cable', [101, 17], hand), s('circle', { class: 'gear-dot', cx: 101, cy: 17, r: 3.5 })];
const upright = { head: [37, 12], shoulder: [34, 28], hip: [33, 54], knee: [34, 78], ankle: [33, 100] };

const DRAW = {
  squats: [
    () => [...side({ head: [58, 11], shoulder: [54, 27], hip: [52, 53], knee: [54, 77], ankle: [52, 100], elbow: [47, 39], hand: [50, 28] }), ...plate([49, 25])],
    () => [...side({ head: [67, 39], shoulder: [58, 53], hip: [42, 75], knee: [66, 80], ankle: [52, 100], elbow: [50, 64], hand: [54, 53] }), ...plate([53, 50])],
  ],
  deadlift: [
    () => [...side({ head: [71, 45], shoulder: [59, 56], hip: [36, 70], knee: [59, 80], ankle: [50, 100], elbow: [61, 73], hand: [62, 90] }), ...plate([62, 91])],
    () => [...side({ head: [55, 11], shoulder: [51, 27], hip: [50, 53], knee: [51, 77], ankle: [50, 100], elbow: [53, 43], hand: [57, 58] }), ...plate([57, 58])],
  ],
  rowing: [
    () => [...side({ ...bent, elbow: [64, 63], hand: [64, 79] }), ...plate([64, 80])],
    () => [...side({ ...bent, elbow: [49, 36], hand: [54, 57] }), ...plate([54, 60])],
  ],
  'bench-press': [
    () => [...bench(), ...side({ ...lying, elbow: [47, 65], hand: [46, 48] }), ...dumbbell([46, 46])],
    () => [...bench(), ...side({ ...lying, elbow: [36, 45], hand: [38, 27] }), ...dumbbell([38, 25])],
  ],
  'overhead-press': [
    () => [...front(34, [31, 48], [31, 30], standing), ...dumbbell([31, 28]), ...dumbbell([79, 28])],
    () => [...front(34, [34, 18], [40, 1], standing), ...dumbbell([40, -1]), ...dumbbell([70, -1])],
  ],
  'lat-pulls': [
    () => [...seat(), ...front(52, [38, 31], [48, 10], seated), ...latMachine(10)],
    () => [...seat(), ...front(52, [35, 72], [48, 58], seated), ...latMachine(58)],
  ],
  'face-pulls': [
    () => [...cableColumn([68, 22]), ...side({ ...upright, elbow: [51, 27], hand: [68, 22] })],
    () => [...cableColumn([53, 17]), ...side({ ...upright, elbow: [19, 24], hand: [51, 17] })],
  ],
};

export function drawPicture(id) {
  const frames = DRAW[id];
  if (!frames) return null;
  const frame = (parts) => s('svg', { viewBox: '0 -10 110 118', 'aria-hidden': 'true' }, floor(), ...parts());
  return h('figure', { class: 'picture' },
    h('div', { class: 'frames', role: 'img', 'aria-label': `${PICTURES[id].label}: start and end position` },
      frame(frames[0]), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'), frame(frames[1])),
    h('figcaption', null, PICTURES[id].note, h('br'), `Mainly trains: ${PICTURES[id].main.map((m) => MUSCLES[m].toLowerCase()).join(', ')}`));
}
