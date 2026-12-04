import {flowTransform, flowView, guides, sampleAcross} from './flow-curves.mjs';
import {flowFades, flowHeight, flowStyles, flowTop} from './flow-style.mjs';

const length = guides[0][1].length / 2;
const {scale, x: offsetX, y: offsetY} = flowTransform;
const {width, height} = flowView;
const trajectoryScaleY = flowHeight / height;
const trace = v => Array.from({length}, (_, i) => [
  sampleAcross(v, guides.map(([, points]) => points[i * 2])) * scale + offsetX,
  sampleAcross(v, guides.map(([, points]) => points[i * 2 + 1])) * scale + offsetY,
]);
const n = v => Math.round(v * 10) / 10;
// Stretch the paths without scaling their strokes.
const point = ([x, y]) => {
  const fittedY = n(y) * trajectoryScaleY + flowTop;
  return `${n(x)} ${Math.round(fittedY * 1000) / 1000}`;
};
function controls(p, i) {
  const from = p[i], to = p[i + 1];
  const before = p[Math.max(0, i - 1)], after = p[Math.min(length - 1, i + 2)];
  return [from, from.map((x, c) => x + (to[c] - before[c]) / 6),
    to.map((x, c) => x - (after[c] - from[c]) / 6), to];
}
function curve(p) {
  return p.slice(1).reduce((d, _, i) =>
    d + 'C' + controls(p, i).slice(1).map(point).join(' '), 'M' + point(p[0]));
}
function pulse(v, u, span) {
  const p = trace(v);
  return 'M' + Array.from({length: 7}, (_, i) => {
    const t = u + i / 6 * span;
    const k = Math.floor(t);
    const f = t - k;
    const weights = [(1-f)**3, 3*f*(1-f)**2, 3*f*f*(1-f), f**3];
    const c = controls(p, k);
    return point([0, 1].map(axis => c.reduce((sum, item, j) => sum + item[axis]*weights[j], 0)));
  }).join('L');
}
const noise = key => {
  const x = Math.sin(key * 127.1) * 43758.5453;
  return x - Math.floor(x);
};

export function brandFlowSvg(theme, idPrefix = 'flow') {
  if (!/^[a-zA-Z][\w-]*$/.test(idPrefix)) throw new TypeError('Invalid SVG id prefix');
  const id = role => `${idPrefix}-${role}`;
  const style = flowStyles[theme];
  if (!style) throw new RangeError('Theme must be Dark or Light');
  const {paint, ground, opaqueEnd, coolOpacity} = style;
  const dark = theme === 'Dark';
  // Fade the trajectories before the lower margin and footer.
  const defs = Object.entries(paint).map(([role, hex]) =>
    `<linearGradient id="${id(role)}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${flowTop}" y2="${height}">`
    + flowFades.map(([position, alpha]) => `<stop offset="${position}" stop-color="${hex}" stop-opacity="${alpha}"/>`).join('')
    + '</linearGradient>').join('');
  const path = (d, role, stroke, alpha) => {
    const opacity = role === 'accent' || role === 'glow' ? alpha : Math.min(1, alpha * coolOpacity);
    return `<path d="${d}" stroke="url(#${id(role)})" stroke-width="${stroke}" opacity="${Math.round(opacity * 1000) / 1000}"/>`;
  };
  const shadeId = id('top-shade');
  const topShade = `<linearGradient id="${shadeId}" x1="0%" x2="0%" y1="0%" y2="100%"><stop offset="${opaqueEnd}" stop-color="${ground}"/><stop offset="1" stop-color="${ground}" stop-opacity="0"/></linearGradient>`;
  let fibers = '';
  for (let i = 0; i < 21; i++) {
    const v = -1.02 + i / 20 * 1.98;
    const strength = Math.exp(-1.9 * v*v);
    fibers += path(curve(trace(v)), i % 4 === 1 ? 'bright' : 'body',
      n((v < 0 ? 23 : 12) * strength), n((dark ? .29 : .17) * strength));
  }
  for (let i = 0; i < 123; i++) {
    const v = -1.51 + 3.09 * (i + noise(i + 100) * .68) / 123;
    const power = Math.exp(-1.65 * Math.abs(v)**1.68);
    const streak = noise(i + 202);
    const role = power < .38 ? 'edge' : streak > .57 ? 'bright' : 'body';
    const d = curve(trace(v));
    const stroke = n(.55 + 4.7 * noise(i + 310)**2 * (v < 0 ? 1 : .68));
    const alpha = n((.11 + .66 * streak) * power * (dark ? 1 : .63));
    if (alpha > 0) fibers += path(d, role, stroke, alpha);
    if (power > .4 && i % 7 === 0) fibers += path(d, 'body', n(stroke * 3), dark ? .15 : .09);
  }
  for (const [v, stroke, alpha] of [[-.057, 6, .35], [-.029, 4, .55], [0, 5, 1], [.028, 3, .65], [.055, 4, .3]]) {
    fibers += path(curve(trace(v)), 'accent', stroke, alpha);
  }
  const center = curve(trace(.006));
  fibers += path(center, 'glow', dark ? 2 : 1, dark ? .9 : .52);
  // Sparse pulses occupy different tracks; the motion version moves these highlights.
  for (const [v, u, span, role] of [[-.94, 15.8, .36, 'bright'], [-.80, 8.6, .3, 'accent'],
    [-.62, 16.8, .34, 'bright'], [-.48, 12.5, .25, 'bright'], [-.36, 15.6, .44, 'accent'],
    [-.20, 13.5, .20, 'bright'], [.19, 8.8, .22, 'bright'], [.39, 10.1, .30, 'accent'],
    [.56, 14.4, .45, 'bright'], [.81, 11.6, .18, 'bright']]) {
    fibers += path(pulse(v, u, span), role, 3.4, dark ? .95 : .82);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs}${topShade}</defs><g fill="none">${fibers}</g><rect width="${width}" height="${height}" fill="url(#${shadeId})"/></svg>`;
}
