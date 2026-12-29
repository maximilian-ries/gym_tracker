// Muscle map: front and back view of a body, colored by the number of sets per muscle.
import { MUSCLES, formatNumber, heatLevel, HEAT_LEVELS } from './core.js';
import { h, s } from './dom.js';

// Right half of each view (center line x = 50); the left half is mirrored.
const OUTLINE = 'M50,21 L55,21 L56,28 C61,32 69,31 73,36 C78,41 78,50 79,59 C82,67 84,77 86,95 C88,99 88,105 86,108 C83,109 81,105 81,97 '
  + 'C78,87 75,80 72,68 C71,62 70,57 69,53 C69,62 67,72 65,81 C66,89 69,95 70,103 C71,120 69,136 67,147 C69,158 67,170 64,181 L64,188 '
  + 'C68,192 69,195 67,196 L57,196 L57,181 C54,168 54,158 56,147 C54,134 52,120 51,108 L50,107 Z';
const FRONT = {
  chest: 'M51,38 C56,36 62,36 66,40 C68,44 68,48 67,51 C62,57 55,56 51,53 Z',
  frontDelts: 'M61,34 C66,32 70,34 72,38 C73,42 73,46 72,49 L69,49 C69,42 67,38 61,35 Z',
  sideDelts: 'M71,35 C76,38 77,45 78,54 C76,54 74,51 73,49 C74,44 73,39 71,35 Z',
  biceps: 'M70,51 L73,51 C76,55 77,60 77,66 L73,67 C71,61 70,56 70,51 Z',
  forearms: 'M73,69 L78,68 C81,75 83,84 85,95 L82,96 C79,87 75,79 73,69 Z',
  abs: 'M51,57 C55,59 60,59 64,57 C64,66 63,74 62,82 C62,88 58,97 51,103 Z',
  adductors: 'M52,109 L56,105 C57,114 58,122 58,132 L56,137 C54,127 52,118 52,109 Z',
  quads: 'M58,103 L68,99 C70,114 69,130 66,145 L59,145 C59,130 60,116 58,103 Z',
};
const BACK = {
  upperBack: 'M51,24 L54,24 C56,30 61,33 66,35 C66,42 65,47 63,51 C59,55 55,60 51,68 Z',
  rearDelts: 'M67,34 C73,34 77,41 77,52 L72,50 C68,48 67,42 67,34 Z',
  triceps: 'M71,52 L77,54 C78,59 78,63 78,67 L74,68 C72,62 71,57 71,52 Z',
  forearms: 'M74,70 L79,69 C81,76 83,85 85,95 L82,96 C79,87 76,79 74,70 Z',
  lats: 'M64,52 L69,51 C69,62 67,72 64,80 C60,82 56,79 54,75 C53,68 58,58 64,52 Z',
  lowerBack: 'M51,71 C53,79 58,83 64,82 L65,92 C60,93 55,95 51,99 Z',
  glutes: 'M51,101 C56,96 63,94 67,96 C70,103 70,111 68,117 C62,120 56,119 52,116 Z',
  hamstrings: 'M53,119 C58,122 64,121 69,119 C69,129 68,138 66,146 L57,146 C55,137 53,128 53,119 Z',
  calves: 'M57,149 L66,149 C68,158 66,168 63,178 L58,178 C55,167 55,157 57,149 Z',
};

const MIRROR = 'translate(100 0) scale(-1 1)';

// rows: [{ id, sets, from: [exercise names] }], most trained first
// scale: names and function of the color steps
export function drawBody(rows, onpick, { names = HEAT_LEVELS, level = heatLevel } = {}) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const view = (name, shapes) => {
    const half = (transform) => s('g', { transform }, s('path', { class: 'body-base', d: OUTLINE }),
      Object.entries(shapes).map(([id, d]) => s('path', {
        class: `muscle heat-${level(byId.get(id)?.sets || 0)}`, 'data-muscle': id, d, onclick: () => onpick(id),
      })));
    return h('div', { class: 'body-view' },
      s('svg', { viewBox: '8 0 84 200', 'aria-hidden': 'true' },
        s('circle', { class: 'body-base', cx: 50, cy: 12, r: 10 }), half(null), half(MIRROR)),
      h('span', { class: 'muted' }, name));
  };
  const summary = rows.map((r) => `${MUSCLES[r.id]} ${formatNumber(r.sets, 1)}`).join(', ') || 'no muscles yet';
  return h('div', null,
    h('div', { class: 'body', role: 'img', 'aria-label': `Muscle map, sets per muscle: ${summary}` },
      view('Front', FRONT), view('Back', BACK)),
    h('p', { class: 'heat-legend muted' }, 'Sets:', names.map((text, i) => h('span', null,
      h('i', { class: `swatch heat-${i}` }), text))));
}
