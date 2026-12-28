// Line chart of one metric over time, drawn as SVG.
import { dayNumber, formatDate, formatNumber, niceTicks } from './core.js';
import { h, s } from './dom.js';

const HEIGHT = 240;
const M = { top: 14, right: 18, bottom: 28, left: 48 };
const axisNumber = (n) => (n >= 10000 ? `${formatNumber(n / 1000, 1)}K` : n.toLocaleString('en-GB'));

// points: [{ date, value, detail }] in date order; label: name of the metric
export function drawChart(container, points, label) {
  const width = Math.max(260, container.clientWidth);
  const values = points.map((p) => p.value);
  const days = points.map((p) => dayNumber(p.date));
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const [y0, y1] = [ticks[0], ticks[ticks.length - 1]];
  let [x0, x1] = [days[0], days[days.length - 1]];
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  const x = (d) => M.left + ((d - x0) / (x1 - x0)) * (width - M.left - M.right);
  const y = (v) => HEIGHT - M.bottom - ((v - y0) / (y1 - y0)) * (HEIGHT - M.top - M.bottom);
  const xs = days.map(x);
  const ys = values.map(y);

  const readValue = h('strong');
  const readDetail = h('span');
  const svg = s('svg', {
    viewBox: `0 0 ${width} ${HEIGHT}`, width, height: HEIGHT, class: 'chart', tabindex: '0', role: 'img',
    'aria-label': `${label} in kg, ${points.length} sessions from ${formatDate(points[0].date)} to `
      + `${formatDate(points[points.length - 1].date)}. All values are in the table below. Use the arrow keys to step through.`,
  });

  for (const t of ticks) {
    svg.append(
      s('line', { class: 'grid', x1: M.left, x2: width - M.right, y1: y(t), y2: y(t) }),
      s('text', { class: 'tick', x: M.left - 8, y: y(t) + 4, 'text-anchor': 'end' }, axisNumber(t)),
    );
  }

  // Date labels at real positions in time, evenly spaced, first and last included.
  const span = days[days.length - 1] - days[0];
  const count = Math.min(width < 300 ? 3 : 4, span + 1);
  const longSpan = span > 300; // days; shorter spans show day and month
  for (let i = 0; i < count; i++) {
    const day = count === 1 ? days[0] : Math.round(days[0] + (span * i) / (count - 1));
    const iso = new Date(day * 86400000).toISOString().slice(0, 10);
    const anchor = count === 1 ? 'middle' : i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle';
    const text = longSpan
      ? new Date(day * 86400000).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
      : formatDate(iso, false);
    svg.append(s('text', { class: 'tick', x: x(day), y: HEIGHT - 8, 'text-anchor': anchor }, text));
  }

  const cross = s('line', { class: 'crosshair', y1: M.top, y2: HEIGHT - M.bottom });
  svg.append(cross);
  if (points.length > 1) {
    svg.append(s('polyline', { class: 'series', points: xs.map((px, i) => `${px},${ys[i]}`).join(' ') }));
  }
  const spacing = (width - M.left - M.right) / points.length;
  if (spacing >= 12) xs.forEach((px, i) => svg.append(s('circle', { class: 'dot', cx: px, cy: ys[i], r: 4 })));
  const marker = s('circle', { class: 'dot', r: 6 });
  svg.append(marker);

  let current = points.length - 1;
  const select = (i) => {
    current = Math.max(0, Math.min(points.length - 1, i));
    cross.setAttribute('x1', xs[current]);
    cross.setAttribute('x2', xs[current]);
    marker.setAttribute('cx', xs[current]);
    marker.setAttribute('cy', ys[current]);
    const p = points[current];
    readValue.textContent = `${axisNumber(Number(formatNumber(p.value, 1)))} kg`;
    readDetail.textContent = `${formatDate(p.date)}: ${p.detail}`;
  };
  const fromPointer = (ev) => {
    const px = ((ev.clientX - svg.getBoundingClientRect().left) / svg.getBoundingClientRect().width) * width;
    let best = 0;
    xs.forEach((v, i) => { if (Math.abs(v - px) < Math.abs(xs[best] - px)) best = i; });
    select(best);
  };
  svg.addEventListener('pointerdown', fromPointer);
  svg.addEventListener('pointermove', fromPointer);
  svg.addEventListener('keydown', (ev) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (step) { ev.preventDefault(); select(current + step); }
  });
  select(current);
  container.replaceChildren(h('p', { class: 'readout', 'aria-live': 'polite' }, readValue, readDetail), svg);
}
