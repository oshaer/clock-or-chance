// Colors for the canvases and charts, in two looks: the modern paper look and
// the 1988 look, a 16-color PC screen. CSS handles the page itself; this file
// covers what is drawn in code. Switch with setEra().
//
// The 1988 series colors come from the 16-color EGA set: light cyan for the
// clock, light red for the lottery, light gray for the ledger. Checked with
// the palette validator against black: every color has at least 3:1 contrast
// and every pair stays apart under colorblind simulation (worst pair dE 10.9).
// They fail the validator's lightness-band and chroma checks, which is the
// price of a 16-color screen; the legend names every series, so color is
// never the only cue.

type Ramp = [string, string, string];

export interface Theme {
  clock: string; lottery: string; observed: string;
  ramps: { clock: Ramp; lottery: Ramp };
  stopped: string;
  plateBody: string; plateEdge: string; plateRadius: number;
  label: string; labelFont: string;
  wellFill: string; wellEdge: string; wellEdgeEmpty: string;
  selected: string; hover: string;
  thumbBg: string; thumbEmpty: string;
  axis: string; barRadius: number; chartFont: string;
  powerKs: string; powerChi: string; powerRef: string; dotRing: string;
  exportBg: string; rampName: string;
}

const MODERN: Theme = {
  clock: '#2a78d6', lottery: '#eb6834', observed: '#3d3c38',
  ramps: { clock: ['#c6daf5', '#5b97e0', '#1d5aa8'], lottery: ['#f9cdb8', '#ee8a5f', '#b84a1e'] },
  stopped: '#9a988f',
  plateBody: '#f1f0ec', plateEdge: '#d6d5cf', plateRadius: 10,
  label: '#8a8984', labelFont: '10px Menlo, monospace',
  wellFill: '#ffffff', wellEdge: '#cfcec8', wellEdgeEmpty: '#dddcd6',
  selected: '#1a1a18', hover: '#8a8984',
  thumbBg: '#ebeae5', thumbEmpty: '#ffffff',
  axis: '#8a8984', barRadius: 2, chartFont: '-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
  powerKs: '#1a1a18', powerChi: '#8a8984', powerRef: '#a3a29c', dotRing: '#fcfcfb',
  exportBg: '#ffffff', rampName: 'blue',
};

const ERA: Theme = {
  clock: '#55ffff', lottery: '#ff5555', observed: '#aaaaaa',
  // dim to bright: on a black screen a bigger colony glows brighter
  ramps: { clock: ['#005a5a', '#00aaaa', '#55ffff'], lottery: ['#5a0000', '#aa0000', '#ff5555'] },
  stopped: '#aaaaaa',
  plateBody: '#0000aa', plateEdge: '#5555ff', plateRadius: 0,
  label: '#ffff55', labelFont: '12px "Px437 IBM VGA8", "Perfect DOS VGA 437", "Lucida Console", Menlo, monospace',
  wellFill: '#000000', wellEdge: '#5555ff', wellEdgeEmpty: '#5555ff',
  selected: '#ffff55', hover: '#ffffff',
  thumbBg: '#0000aa', thumbEmpty: '#000000',
  axis: '#aaaaaa', barRadius: 0, chartFont: '"Px437 IBM VGA8", "Perfect DOS VGA 437", "Lucida Console", Menlo, monospace',
  powerKs: '#ffff55', powerChi: '#aaaaaa', powerRef: '#5555ff', dotRing: '#000000',
  exportBg: '#000000', rampName: 'cyan',
};

/** The current colors. Read at draw time, so a switch shows on the next draw. */
export const T: Theme = { ...MODERN, ramps: { ...MODERN.ramps } };

export function setEra(on: boolean) {
  Object.assign(T, on ? ERA : MODERN);
}
