// Charts, drawn with Observable Plot, and PNG export.

import * as Plot from '@observablehq/plot';
import type { PowerPoint } from '../experiment';
import { POWER_NS } from '../defaults';
import { T } from './theme';

export interface Series {
  key: string;
  label: string;
  color: string;
  counts: number[] | null;
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Grouped bars: one group per category, one bar per series, height = share. */
export function groupedBars(el: HTMLElement, categories: string[], series: Series[], width: number, xLabel: string) {
  const rows: { cat: number; key: string; label: string; share: number; count: number; n: number }[] = [];
  const shown = series.filter((s) => s.counts);
  for (const s of shown) {
    const n = s.counts!.reduce((a, b) => a + b, 0);
    s.counts!.forEach((c, i) => rows.push({ cat: i, key: s.key, label: s.label, share: n ? c / n : 0, count: c, n }));
  }
  el.innerHTML = '';
  el.append(Plot.plot({
    width, height: 250, marginLeft: 46, marginBottom: 36,
    style: { fontSize: '11px', fontFamily: T.chartFont },
    fx: { label: xLabel, tickFormat: (i: number) => categories[i], padding: 0.18, labelAnchor: 'center', labelOffset: 32 },
    x: { axis: null, domain: shown.map((s) => s.key), paddingInner: 0.08 },
    y: { label: 'Share of wells', percent: true, grid: true, nice: true },
    color: { domain: series.map((s) => s.key), range: series.map((s) => s.color) },
    marks: [
      Plot.barY(rows, {
        fx: 'cat', x: 'key', y: 'share', fill: 'key', rx: T.barRadius,
        channels: { Series: 'label', Wells: (d: any) => `${d.count} of ${d.n}` },
        tip: { format: { fx: (i: number) => categories[i], x: false, fill: false, y: (v: number) => `${v.toFixed(1)}%` } },
      }),
      Plot.ruleY([0], { stroke: T.axis }),
    ],
  }) as unknown as Node);
}

export function powerChart(el: HTMLElement, points: PowerPoint[], width: number) {
  const rows = points.flatMap((p) => [
    { N: p.N, test: 'KS on the doublings record', power: p.ksPower },
    { N: p.N, test: 'Chi-square on the bins', power: p.chiPower },
  ]);
  el.innerHTML = '';
  el.append(Plot.plot({
    width, height: 300, marginLeft: 46, marginRight: 20,
    style: { fontSize: '11px', fontFamily: T.chartFont },
    x: { type: 'log', label: 'Wells scored', ticks: POWER_NS, tickFormat: (d: number) => String(d) },
    y: { label: 'Repeats that reject the clock', domain: [0, 100], percent: true, grid: true },
    color: { domain: ['KS on the doublings record', 'Chi-square on the bins'], range: [T.powerKs, T.powerChi] },
    marks: [
      Plot.ruleY([0.05], { stroke: T.powerRef, strokeDasharray: '4 3' }),
      Plot.line(rows, { x: 'N', y: 'power', stroke: 'test', strokeWidth: 2 }),
      Plot.dot(rows, {
        x: 'N', y: 'power', fill: 'test', r: 4, stroke: T.dotRing, strokeWidth: 2,
        tip: { format: { fill: false, stroke: false, y: (v: number) => `${v.toFixed(0)}%` } },
        channels: { Test: 'test' },
      }),
    ],
  }) as unknown as Node);
}

export function legend(el: HTMLElement, items: { label: string; color: string; dashed?: boolean }[]) {
  el.innerHTML = items
    .map((i) => `<span><i style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${i.color}"></i>${i.label}</span>`)
    .join('');
}

export { pct };

// ---------------------------------------------------------------------------

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function downloadText(text: string, name: string) {
  download(new Blob([text], { type: 'text/csv' }), name);
}

export function canvasToPng(canvas: HTMLCanvasElement, name: string) {
  canvas.toBlob((b) => b && download(b, name), 'image/png');
}

/** Render a chart's SVG onto a white canvas at 2x and save it. */
export function svgToPng(container: HTMLElement, name: string) {
  const svg = container.querySelector('svg');
  if (!svg) return;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const w = svg.width.baseVal.value || svg.getBoundingClientRect().width;
  const h = svg.height.baseVal.value || svg.getBoundingClientRect().height;
  // Inline the class-based styles Plot uses, so the image looks the same.
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = Array.from(svg.querySelectorAll('style')).map((s) => s.textContent).join('\n');
  clone.prepend(style);
  clone.setAttribute('font-family', T.chartFont);
  clone.setAttribute('color', getComputedStyle(container).color);
  const data = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = w * 2; c.height = h * 2;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = T.exportBg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(2, 2);
    ctx.drawImage(img, 0, 0, w, h);
    canvasToPng(c, name);
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data);
}
