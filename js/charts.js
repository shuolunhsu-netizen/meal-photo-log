import { h, s, kcal, dateLabel } from './ui.js';
import { daysBetween } from './calc.js';

const W = 340, H = 190, L = 40, R = 8, T = 12, B = 24;
const niceStep = (x) => { const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 5, 10].map((k) => k * p).find((k) => k >= x); };

function frame(label, ticks, y, fmt) {
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label });
  for (const t of ticks) {
    svg.append(s('line', { class: 'grid', x1: L, x2: W - R, y1: y(t), y2: y(t) }), s('text', { x: L - 6, y: y(t) + 4, 'text-anchor': 'end' }, fmt(t)));
  }
  return svg;
}

/** 每日熱量長條圖。days: [{ date, label, kcal|null, target|null, status }]；點選長條會在下方顯示數值。 */
export function calorieChart(days) {
  const max = Math.max(500, ...days.map((d) => Math.max(d.kcal ?? 0, d.target ?? 0))) * 1.05;
  const step = niceStep(max / 4);
  const top = Math.ceil(max / step) * step;
  const y = (v) => H - B - (v / top) * (H - T - B);
  const slot = (W - L - R) / days.length;
  const bw = Math.min(24, slot - 2);
  const ticks = []; for (let t = 0; t <= top; t += step) ticks.push(t);
  const rec = days.filter((d) => d.kcal != null).length;
  const svg = frame(`每日熱量長條圖，共 ${rec} 天有記錄，詳細數字列在下方清單`, ticks, y, (t) => t.toLocaleString());
  const out = h('p', { class: 'readout num' }, rec ? '點一下長條看數字' : '這段期間還沒有記錄');
  const bars = [];
  const show = (i) => {
    bars.forEach((b, j) => b?.classList.toggle('sel', i === j));
    const d = days[i];
    out.replaceChildren(d.kcal == null ? `${dateLabel(d.date)}：未記錄` : h('span', {}, h('b', {}, `${kcal(d.kcal)} 大卡`), ` ${dateLabel(d.date)}${d.target ? `・目標 ${kcal(d.target)}` : ''}・${d.status}`));
  };
  let path = '';
  days.forEach((d, i) => {
    const x = L + slot * i;
    if (d.kcal > 0) {
      const yy = y(d.kcal), x0 = x + (slot - bw) / 2, r = Math.min(4, bw / 2, H - B - yy);
      bars[i] = s('path', { class: 'bar', d: `M${x0} ${H - B}V${yy + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${H - B}z` });
      svg.append(bars[i]);
    }
    if (d.label) svg.append(s('text', { x: x + slot / 2, y: H - 7, 'text-anchor': 'middle' }, d.label));
    if (d.target) path += `${days[i - 1]?.target ? 'L' : 'M'}${x} ${y(d.target)}H${x + slot}`;
  });
  if (path) svg.append(s('path', { class: 'target', d: path }));
  svg.addEventListener('pointermove', pick);
  svg.addEventListener('pointerdown', pick);
  function pick(e) {
    const b = svg.getBoundingClientRect();
    const i = Math.floor((((e.clientX - b.left) / b.width) * W - L) / slot);
    if (i >= 0 && i < days.length) show(i);
  }
  const last = [...days].reverse().find((d) => d.target);
  return h('div', {}, h('div', { class: 'keys' }, h('span', {}, h('i', { class: 'b' }), '每日熱量'), last ? h('span', {}, h('i', { class: 't' }), `目標 ${kcal(last.target)} 大卡`) : null), svg, out);
}

/** 體重曲線。points: 每日體重；avgs: 7 天平均（同順序）；target: 目標體重。 */
export function weightChart(points, avgs, target) {
  const vals = [...points.map((p) => p.kg), ...(target ? [target] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 2) { lo -= 1; hi += 1; }
  const step = niceStep((hi - lo) / 3);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const y = (v) => H - B - ((v - lo) / (hi - lo)) * (H - T - B);
  const first = points[0].date, span = Math.max(1, daysBetween(first, points.at(-1).date));
  const x = (d) => (points.length === 1 ? (L + W - R) / 2 : L + 8 + (daysBetween(first, d) / span) * (W - L - R - 16));
  const ticks = []; for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(t);
  const svg = frame(`體重曲線，${first} 到 ${points.at(-1).date}，最新 ${points.at(-1).kg} 公斤，詳細數字列在下方`, ticks, y, (t) => (step < 1 ? t.toFixed(1) : String(Math.round(t))));
  if (target) svg.append(s('line', { class: 'target', x1: L, x2: W - R, y1: y(target), y2: y(target) }));
  for (const p of points) svg.append(s('circle', { class: 'dot', cx: x(p.date), cy: y(p.kg), r: points.length > 60 ? 3 : 4.5 }));
  svg.append(s('path', { class: 'avg', d: avgs.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.kg)}`).join('') }));
  svg.append(s('text', { x: x(first), y: H - 7, 'text-anchor': points.length === 1 ? 'middle' : 'start' }, first.slice(5)));
  if (points.length > 1) svg.append(s('text', { x: W - R, y: H - 7, 'text-anchor': 'end' }, points.at(-1).date.slice(5)));
  const cross = s('line', { class: 'cross', y1: T, y2: H - B, x1: -9, x2: -9 });
  svg.append(cross);
  const out = h('p', { class: 'readout num' });
  const show = (i) => {
    const p = points[i];
    cross.setAttribute('x1', x(p.date)); cross.setAttribute('x2', x(p.date));
    out.replaceChildren(h('b', {}, `${p.kg} 公斤`), ` ${dateLabel(p.date)}・7 天平均 ${avgs[i].kg.toFixed(1)}`);
  };
  const pick = (e) => {
    const b = svg.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * W;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i; });
    show(best);
  };
  svg.addEventListener('pointermove', pick);
  svg.addEventListener('pointerdown', pick);
  show(points.length - 1);
  return h('div', {}, h('div', { class: 'keys' }, h('span', {}, h('i', { class: 'd' }), '每日體重'), h('span', {}, h('i'), '7 天平均'), target ? h('span', {}, h('i', { class: 't' }), `目標 ${target} 公斤`) : null), svg, out);
}
