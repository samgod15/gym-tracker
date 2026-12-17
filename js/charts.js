// Minimal SVG line chart with crosshair + tooltip (touch: press and drag).
// Follows the dataviz spec: 2px lines, ≥8px markers with a 2px surface ring, hairline grid, one y-axis,
// text in ink tokens (never series colour), legend only for 2+ series.

import { h, svgEl } from './ui.js';

const W = 340;
const H = 190;
const M = { t: 14, r: 40, b: 26, l: 40 };

function niceStep(range, target = 4) {
  const raw = range / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1;
  return step * mag;
}

function ticks(min, max) {
  if (min === max) { min -= 1; max += 1; }
  const step = niceStep(max - min);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

const fmtTick = (v) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000)}K` : Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1));
const fmtDay = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/**
 * series: [{ name, color: 'var(--series-1)', points: [{x: ms, y: number, note?: string}], line=true, dots=true }]
 * fmt: value formatter for labels/tooltip.
 */
export function lineChart({ series, fmt = (v) => String(v), ariaLabel = 'Chart', target = null }) {
  const all = series.flatMap((s) => s.points);
  if (!all.length) return h('div', { class: 'chart-empty' }, 'No data yet — log a session to see the trend.');

  let xMin = Math.min(...all.map((p) => p.x));
  let xMax = Math.max(...all.map((p) => p.x));
  if (xMin === xMax) { xMin -= 86400000 * 3; xMax += 86400000 * 3; }
  const ys = all.map((p) => p.y).concat(target ? [target.value] : []);
  const yT = ticks(Math.min(...ys), Math.max(...ys));
  const yMin = yT[0];
  const yMax = yT[yT.length - 1];

  const px = (x) => M.l + ((x - xMin) / (xMax - xMin)) * (W - M.l - M.r);
  const py = (y) => M.t + (1 - (y - yMin) / (yMax - yMin || 1)) * (H - M.t - M.b);

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img', 'aria-label': ariaLabel });

  // grid + y ticks
  for (const v of yT) {
    svg.appendChild(svgEl('line', { x1: M.l, x2: W - M.r, y1: py(v), y2: py(v), class: 'grid' }));
    svg.appendChild(svgEl('text', { x: M.l - 6, y: py(v) + 4, class: 'tick', 'text-anchor': 'end' }, fmtTick(v)));
  }
  svg.appendChild(svgEl('line', { x1: M.l, x2: W - M.r, y1: H - M.b, y2: H - M.b, class: 'axis' }));

  // x ticks: first, middle, last date
  const xs = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);
  const xt = xs.length <= 3 ? xs : [xs[0], xs[Math.floor(xs.length / 2)], xs[xs.length - 1]];
  xt.forEach((x, i) => {
    const anchor = xt.length > 1 && i === 0 ? 'start' : i === xt.length - 1 && xt.length > 1 ? 'end' : 'middle';
    svg.appendChild(svgEl('text', { x: px(x), y: H - 8, class: 'tick', 'text-anchor': anchor }, fmtDay(x)));
  });

  // goal line: dashed, secondary ink, full width, named at its end (under the data line)
  if (target) {
    svg.appendChild(svgEl('line', { x1: M.l, x2: W - M.r, y1: py(target.value), y2: py(target.value), class: 'target-line' }));
    svg.appendChild(svgEl('text', { x: W - M.r + 4, y: py(target.value) + 4, class: 'target-label' }, target.label || 'Goal'));
  }

  // series
  for (const s of series) {
    const pts = [...s.points].sort((a, b) => a.x - b.x);
    if (s.line !== false && pts.length > 1) {
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ');
      svg.appendChild(svgEl('path', { d, pathLength: 1, class: 'series-line', style: `stroke:${s.color}` }));
    }
    if (s.dots !== false) {
      for (const p of pts) svg.appendChild(svgEl('circle', { cx: px(p.x), cy: py(p.y), r: 4, class: 'series-dot', style: `fill:${s.color}` }));
    }
  }

  // direct label: last value of the first (primary) series
  const prim = [...series[0].points].sort((a, b) => a.x - b.x);
  if (prim.length) {
    const last = prim[prim.length - 1];
    svg.appendChild(svgEl('text', { x: px(last.x) + 7, y: py(last.y) + 4, class: 'end-label' }, fmt(last.y)));
  }

  // hover layer
  const cross = svgEl('line', { y1: M.t, y2: H - M.b, class: 'crosshair', style: 'display:none' });
  const hi = svgEl('circle', { r: 5, class: 'hover-dot', style: 'display:none' });
  svg.appendChild(cross);
  svg.appendChild(hi);
  const hit = svgEl('rect', { x: M.l - 10, y: 0, width: W - M.l - M.r + 20, height: H, fill: 'transparent', class: 'hit' });
  svg.appendChild(hit);

  // Readout sits above the plot (a floating tooltip would cover the title on a phone).
  // It shows the latest point by default and follows your finger / the arrow keys.
  const tip = h('div', { class: 'chart-readout', role: 'status', 'aria-live': 'polite' });
  const wrap = h('div', { class: 'chart-wrap', tabindex: '0', 'aria-label': `${ariaLabel}. Use left and right arrow keys to read values.` }, tip, svg);

  let idx = xs.length - 1;
  const readout = (x) => {
    tip.replaceChildren(h('div', { class: 'tip-date' }, fmtDay(x)));
    let first = null;
    for (const s of series) {
      const p = s.points.find((q) => q.x === x);
      if (!p) continue;
      if (!first) first = p;
      tip.appendChild(h('div', { class: 'tip-row' },
        h('span', { class: 'tip-key', style: { background: s.color } }),
        h('strong', null, fmt(p.y)),
        series.length > 1 ? h('span', { class: 'tip-name' }, s.name) : null));
      if (p.note) tip.appendChild(h('div', { class: 'tip-note' }, p.note));
    }
    if (target && first) tip.appendChild(h('div', { class: 'tip-note' }, first.y >= target.value ? `Goal reached (${fmt(target.value)})` : `${fmt(Math.round((target.value - first.y) * 10) / 10)} to the goal`));
    return first;
  };
  const show = (x) => {
    cross.setAttribute('x1', px(x)); cross.setAttribute('x2', px(x));
    cross.style.display = '';
    const first = readout(x);
    if (first) {
      hi.setAttribute('cx', px(x)); hi.setAttribute('cy', py(first.y));
      hi.style.display = '';
      hi.style.fill = series.find((s) => s.points.includes(first))?.color || '';
    }
  };
  const hide = () => { cross.style.display = 'none'; hi.style.display = 'none'; idx = xs.length - 1; readout(xs[idx]); };
  readout(xs[idx]);
  const nearest = (evt) => {
    const r = svg.getBoundingClientRect();
    const sx = ((evt.clientX - r.left) / r.width) * W;
    let best = 0; let bd = Infinity;
    xs.forEach((x, i) => { const d = Math.abs(px(x) - sx); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  hit.addEventListener('pointerdown', (e) => { idx = nearest(e); show(xs[idx]); });
  hit.addEventListener('pointermove', (e) => { idx = nearest(e); show(xs[idx]); });
  hit.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { idx = Math.max(0, idx - 1); show(xs[idx]); e.preventDefault(); }
    if (e.key === 'ArrowRight') { idx = Math.min(xs.length - 1, idx + 1); show(xs[idx]); e.preventDefault(); }
    if (e.key === 'Escape') hide();
  });
  wrap.addEventListener('blur', hide);

  const legend = series.length > 1
    ? h('div', { class: 'legend' }, series.map((s) => h('span', { class: 'legend-item' },
      h('span', { class: s.line === false ? 'legend-dot' : 'legend-line', style: { background: s.color } }), s.name)))
    : null;

  return h('div', { class: 'chart' }, legend, wrap);
}

/** Tiny trend line for a list row or card. No axes, no hover (the card it sits in is the tap target). */
export function sparkline(points, { target = null, w = 120, hgt = 36, label = 'Trend' } = {}) {
  if (points.length < 2) return h('span', { class: 'spark-empty muted tiny' }, points.length ? '1 session' : '');
  const ys = points.map((p) => p.y).concat(target !== null ? [target] : []);
  const lo = Math.min(...ys); const hi = Math.max(...ys) || 1;
  const x0 = points[0].x; const x1 = points.at(-1).x || x0 + 1;
  const px = (x) => 3 + ((x - x0) / (x1 - x0 || 1)) * (w - 6);
  const py = (y) => 3 + (1 - (y - lo) / (hi - lo || 1)) * (hgt - 6);
  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${hgt}`, class: 'spark', role: 'img', 'aria-label': label, width: w, height: hgt });
  if (target !== null) svg.appendChild(svgEl('line', { x1: 0, x2: w, y1: py(target), y2: py(target), class: 'spark-target' }));
  svg.appendChild(svgEl('path', { d: points.map((p, i) => `${i ? 'L' : 'M'}${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' '), class: 'spark-line' }));
  const last = points.at(-1);
  svg.appendChild(svgEl('circle', { cx: px(last.x), cy: py(last.y), r: 3, class: 'spark-dot' }));
  return svg;
}

/**
 * Columns for a short series of periods (e.g. workouts per week). One hue, value on the selected cap,
 * optional dashed target line. Tap or arrow keys pick a column; the readout above shows it.
 * bars: [{ label, value, note }] oldest first.
 */
export function barChart({ bars, fmt = (v) => String(v), target = null, ariaLabel = 'Chart', unitText = '' }) {
  const BH = 150; const m = { t: 12, r: 34, b: 22, l: 8 };
  const max = Math.max(1, ...bars.map((b) => b.value), target?.value || 0);
  const slot = (W - m.l - m.r) / bars.length;
  const bw = Math.min(24, slot * 0.62);
  const py = (v) => m.t + (1 - v / max) * (BH - m.t - m.b);
  const base = BH - m.b;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${BH}`, class: 'chart-svg bars', role: 'img', 'aria-label': ariaLabel });
  svg.appendChild(svgEl('line', { x1: m.l, x2: W - m.r, y1: base, y2: base, class: 'axis' }));
  const cols = bars.map((b, i) => {
    const cx = m.l + slot * (i + 0.5);
    const top = py(b.value); const hgt = base - top;
    const r = Math.min(4, hgt);
    const d = hgt <= 0 ? '' : `M${cx - bw / 2},${base} V${top + r} Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top} H${cx + bw / 2 - r} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r} V${base} Z`;
    const path = svgEl('path', { d, class: 'bar' });
    svg.appendChild(path);
    if (i === 0 || i === bars.length - 1 || i === Math.floor(bars.length / 2)) svg.appendChild(svgEl('text', { x: cx, y: BH - 6, class: 'tick', 'text-anchor': i === 0 ? 'start' : i === bars.length - 1 ? 'end' : 'middle' }, b.label));
    return { cx, top, path };
  });
  if (target) {
    svg.appendChild(svgEl('line', { x1: m.l, x2: W - m.r, y1: py(target.value), y2: py(target.value), class: 'target-line' }));
    svg.appendChild(svgEl('text', { x: W - m.r + 4, y: py(target.value) + 4, class: 'target-label' }, target.label));
  }
  const cap = svgEl('text', { class: 'end-label', 'text-anchor': 'middle' });
  svg.appendChild(cap);
  const hit = svgEl('rect', { x: 0, y: 0, width: W, height: BH, fill: 'transparent' });
  svg.appendChild(hit);
  const tip = h('div', { class: 'chart-readout', role: 'status', 'aria-live': 'polite' });
  const wrap = h('div', { class: 'chart-wrap', tabindex: '0', 'aria-label': `${ariaLabel}. Use left and right arrow keys to read values.` }, tip, svg);
  let idx = bars.length - 1;
  const show = (i) => {
    idx = i;
    cols.forEach((c, j) => c.path.classList.toggle('on', j === i));
    cap.setAttribute('x', cols[i].cx); cap.setAttribute('y', cols[i].top - 5); cap.textContent = fmt(bars[i].value);
    tip.replaceChildren(h('div', { class: 'tip-date' }, bars[i].note || bars[i].label), h('div', { class: 'tip-row' }, h('strong', null, fmt(bars[i].value)), unitText ? h('span', { class: 'tip-name' }, unitText) : null));
  };
  const pick = (e) => { const r = svg.getBoundingClientRect(); const sx = ((e.clientX - r.left) / r.width) * W; show(Math.max(0, Math.min(bars.length - 1, Math.floor((sx - m.l) / slot)))); };
  hit.addEventListener('pointerdown', pick); hit.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType !== 'mouse') pick(e); });
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { show(Math.max(0, idx - 1)); e.preventDefault(); }
    if (e.key === 'ArrowRight') { show(Math.min(bars.length - 1, idx + 1)); e.preventDefault(); }
  });
  show(idx);
  return h('div', { class: 'chart' }, wrap);
}
