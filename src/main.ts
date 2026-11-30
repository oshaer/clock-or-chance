// The dashboard: reads the controls, asks the worker to grow plates, plays
// them back, and keeps the charts and the comparison up to date.

import { modelParams, DEFAULT_SCORING, ALPHA } from './defaults';
import type { ModelParams } from './model';
import { type LiveWell, type Settings, replayWell, sampleFromWells } from './live';
import type { Prediction, PowerPoint } from './experiment';
import { compare, ksNullFor } from './experiment';
import { BINS, BIN_LABELS, type ScoredSample, type ScoringParams, doublingBinLabels } from './scoring';
import { PlateView, plateThumb, drawThumb, wellName, binColor, type ModelKey } from './ui/plate';
import { T, setEra } from './ui/theme';
import { ColonyView } from './ui/colony';
import { groupedBars, powerChart, legend, svgToPng, canvasToPng, downloadText } from './ui/charts';
import { parseTally, tallyToCsv } from './ui/csv';
import { Terminal, cloneLine } from './ui/terminal';
import { printoutLines, drawPrintout } from './ui/printout';
import { makeRng, type RngKind } from './rng';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const num = (id: string) => Number(($(id) as HTMLInputElement).value);
const fmt = (x: number) => x.toLocaleString('en-US');
const fmtP = (p: number) => (Number.isNaN(p) ? 'no test' : p < 0.0001 ? '< 0.0001' : p.toFixed(4));
const LAB_SCORING = DEFAULT_SCORING;

// ---------------------------------------------------------------------------
// Workers: one for plates and predictions, one for the slow power analysis.

const simWorker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
const powerWorker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });

// ---------------------------------------------------------------------------
// Settings from the controls.

// Each run gets a fresh seed. It is not shown on the page, but it is kept with
// the run so a clicked well can be grown again from the same numbers, and it
// goes into the name of the CSV export so a run can be reproduced.
function freshSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}
let nextSeed = freshSeed();
let pendingSettings: Settings | null = null;

function readSettings(): Settings {
  const ceilingRaw = ($('ceiling') as HTMLInputElement).value.trim();
  const growth = {
    T: num('days') * 24,
    cycleMean: num('cycMean'),
    cycleSd: num('cycSd'),
    cycleMin: Math.max(1, num('cycMean') - 3 * num('cycSd')),
    cycleMax: num('cycMean') + 3 * num('cycSd'),
    platingEfficiency: num('pe'),
    simCap: num('largeCap'),
  };
  const scoring: ScoringParams = {
    nSmall: num('nSmall'),
    largeCap: num('largeCap'),
    noise: ($('noiseOn') as HTMLInputElement).checked ? num('noise') : 0,
  };
  const lottery = {
    p: num('p'),
    founderMayBeCommitted: ($('founder') as HTMLInputElement).checked,
    ceiling: ceilingRaw === '' ? Infinity : Number(ceilingRaw),
  };
  const clock = { R0: num('R0'), Rsd: num('Rsd') };
  return {
    clock: modelParams('clock', { growth, clock, lottery }),
    lottery: modelParams('lottery', { growth, clock, lottery }),
    scoring,
    wells: Math.max(1, Math.min(2000, Math.round(num('wells')))),
    seed: nextSeed,
    rngKind: ($('rng') as HTMLSelectElement).value as RngKind,
  };
}

// ---------------------------------------------------------------------------
// State.

interface Run {
  id: number;
  settings: Settings;
  wells: Record<ModelKey, LiveWell[]>;
  plates: number;
  plate: number; // index of the plate on screen
  t: number; // hours since plating, on this plate
  phase: 'growing' | 'hold' | 'done';
  hold: number; // seconds left showing the scored plate
  scoredPlates: number;
}

let run: Run | null = null;
let runCounter = 0;
let playing = true;
let predictions: { id: number; clock: Prediction; lottery: Prediction } | null = null;
let tally: { plates: number; sample: ScoredSample }[] = [];
let uploaded: { sample: ScoredSample; hasDoublings: boolean } | null = null;
let selected: { model: ModelKey; index: number } | null = null; // index within the whole run

const plates: Record<ModelKey, PlateView> = {
  clock: new PlateView($('plateClock') as HTMLCanvasElement, 'clock'),
  lottery: new PlateView($('plateLottery') as HTMLCanvasElement, 'lottery'),
};
const scope = new ColonyView($('scope') as HTMLCanvasElement);
const terminal = new Terminal($('log'));
const is1988 = () => ($('mode1988') as HTMLInputElement).checked;
const RNG_NAMES: Record<RngKind, string> = { mulberry32: 'MULBERRY32', lcg32: '32-BIT LCG', lcg16: '16-BIT LCG' };

// ---------------------------------------------------------------------------
// Starting a run.

function startRun() {
  nextSeed = freshSeed();
  const settings = readSettings();
  pendingSettings = settings;
  const id = ++runCounter;
  run = null;
  predictions = null;
  selected = null;
  scope.setCells(null);
  $('changed').hidden = true;
  $('status').textContent = 'Growing the plates…';
  $('thumbsClock').innerHTML = '';
  $('thumbsLottery').innerHTML = '';
  $('compare').innerHTML = '<p class="small muted">Growing 20,000 wells for each model…</p>';
  for (const k of ['clock', 'lottery'] as const) {
    plates[k].wells = [];
    plates[k].selected = -1;
    plates[k].largeCap = settings.scoring.largeCap;
  }
  simWorker.postMessage({ type: 'live', id, settings });
  simWorker.postMessage({ type: 'predict', id, settings, referenceWells: 20000 });
  updateScopeText();
  drawTallies();
  checkCutoffs(settings.scoring);
  $('rngWarn').hidden = true;
  terminal.clear();
  const c = settings.clock.clock, l = settings.lottery.lottery;
  terminal.print(
    'C:\\KATIE>RUNALL',
    `RUN ${String(id).padStart(4, '0')}   WELLS PER MODEL ${settings.wells}`,
    `RANDOM NUMBERS: ${RNG_NAMES[settings.rngKind]}, PERIOD ${makeRng(settings.rngKind, 1).periodLabel.toUpperCase()}`,
    `CLOCK:   DIVISIONS LEFT ${c.R0} SD ${c.Rsd}`,
    `CHANCE:  P ${l.p}${isFinite(l.ceiling) ? `  CEILING ${l.ceiling}` : ''}`,
    `SCORING: SMALL < ${settings.scoring.nSmall}   LARGE > ${settings.scoring.largeCap}${settings.scoring.noise > 0 ? `   MISTAKES ${settings.scoring.noise}` : ''}`,
    'GROWING COLONIES...',
    '',
  );
}

/** Where a generator's sequence came back to a well it had already grown. */
function repeatInfo(wells: LiveWell[]) {
  const seen = new Map<number, number>();
  let repeatAt = -1, firstSeen = -1;
  wells.forEach((w, i) => {
    if (repeatAt < 0 && seen.has(w.state)) { repeatAt = i; firstSeen = seen.get(w.state)!; }
    if (!seen.has(w.state)) seen.set(w.state, i);
  });
  return { repeatAt, firstSeen, distinct: seen.size };
}

function reportRepeats() {
  if (!run) return;
  const notes: string[] = [];
  const lines: string[] = [];
  for (const k of ['clock', 'lottery'] as const) {
    const r = repeatInfo(run.wells[k]);
    if (r.repeatAt < 0) continue;
    const name = k === 'clock' ? 'clock' : 'chance';
    notes.push(`The ${name} program came back to a well it had already grown at well ${fmt(r.repeatAt + 1)} (a copy of well ${fmt(r.firstSeen + 1)}). Every well after that repeats an earlier one, so ${fmt(run.settings.wells)} wells hold only ${fmt(r.distinct)} different colonies.`);
    lines.push(`NOTE: ${name.toUpperCase()} RANDOM SEQUENCE REPEATS AT CLONE ${r.repeatAt + 1} (SAME AS CLONE ${r.firstSeen + 1})`);
  }
  const warn = $('rngWarn');
  if (notes.length) {
    warn.hidden = false;
    warn.textContent = `The random number generator repeats too soon. ${notes.join(' ')}`;
  } else warn.hidden = true;
  return lines;
}

simWorker.onmessage = (ev) => {
  const m = ev.data;
  if (m.type === 'tally') {
    tally = m.tally;
    drawTallies();
    updateComparison();
  } else if (m.type === 'live' && m.id === runCounter && pendingSettings) {
    const settings = pendingSettings;
    run = {
      id: m.id, settings, wells: { clock: m.clock, lottery: m.lottery },
      plates: Math.ceil(settings.wells / 96), plate: 0, t: 0, phase: 'growing', hold: 0, scoredPlates: 0,
    };
    showPlate(0);
    const rep = reportRepeats();
    if (rep?.length) terminal.print(...rep, '');
    updateRngInfo();
    playing = true;
    $('play').textContent = 'Pause';
  } else if (m.type === 'predict' && m.id === runCounter) {
    predictions = { id: m.id, clock: m.clock, lottery: m.lottery };
    updateComparison();
  }
};

function plateWells(model: ModelKey, plate: number): LiveWell[] {
  return run!.wells[model].slice(plate * 96, plate * 96 + 96);
}

function showPlate(i: number) {
  if (!run) return;
  run.plate = i;
  run.t = 0;
  run.phase = 'growing';
  for (const k of ['clock', 'lottery'] as const) {
    plates[k].wells = plateWells(k, i);
    plates[k].scored = false;
    plates[k].t = 0;
    plates[k].selected = selected && selected.model === k && Math.floor(selected.index / 96) === i ? selected.index % 96 : -1;
  }
}

function finishPlate() {
  if (!run) return;
  if (run.plate + 1 > run.scoredPlates) printPlate(run.plate);
  run.scoredPlates = Math.max(run.scoredPlates, run.plate + 1);
  for (const k of ['clock', 'lottery'] as const) {
    plates[k].scored = true;
    const thumbs = $(k === 'clock' ? 'thumbsClock' : 'thumbsLottery');
    if (thumbs.children.length <= run.plate) {
      const p = run.plate;
      const c = plateThumb(k, plateWells(k, p), `Plate ${p + 1}`);
      c.addEventListener('click', () => { if (run) { showPlate(p); run.t = run.settings.clock.growth.T; run.phase = 'done'; for (const kk of ['clock', 'lottery'] as const) { plates[kk].t = run.t; plates[kk].scored = true; } } });
      c.style.cursor = 'pointer';
      thumbs.append(c);
    }
  }
  drawTallies();
}

function printPlate(p: number) {
  if (!run) return;
  const cap = run.settings.scoring.largeCap;
  for (const k of ['clock', 'lottery'] as const) {
    terminal.print(`C:\\KATIE>${k.toUpperCase()} /PLATE:${p + 1}`);
    plateWells(k, p).forEach((w, i) => terminal.print(cloneLine(run!.id, p * 96 + i + 1, w, cap)));
    terminal.print('');
  }
  if (p + 1 === run.plates) {
    for (const k of ['clock', 'lottery'] as const) {
      const s = sampleFromWells(run.wells[k], run.settings.scoring);
      terminal.print(`TOTALS ${k.toUpperCase().padEnd(8)}` + BINS.map((b, i) => `${b} ${s.binCounts[i]}`).join('  '));
    }
    terminal.print('', 'C:\\KATIE>');
  }
}

function finishAll() {
  if (!run) return;
  const T = run.settings.clock.growth.T;
  while (run.scoredPlates < run.plates) {
    if (run.plate < run.scoredPlates) showPlate(run.scoredPlates);
    run.t = T;
    finishPlate();
  }
  run.t = T;
  run.phase = 'done';
  for (const k of ['clock', 'lottery'] as const) { plates[k].t = T; plates[k].scored = true; }
}

// ---------------------------------------------------------------------------
// Playback.

let lastFrame = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (run && playing) advance(dt);
  render();
  if (is1988()) terminal.tick(dt, 240 / Number(($('speed') as HTMLSelectElement).value) * 6);
  requestAnimationFrame(frame);
}

function advance(dt: number) {
  if (!run) return;
  const T = run.settings.clock.growth.T;
  const plateSeconds = Number(($('speed') as HTMLSelectElement).value);
  if (run.phase === 'growing') {
    run.t += (dt * T) / plateSeconds;
    if (run.t >= T) {
      run.t = T;
      run.phase = 'hold';
      run.hold = Math.min(1.2, plateSeconds * 0.2);
      finishPlate();
    }
  } else if (run.phase === 'hold') {
    run.hold -= dt;
    if (run.hold <= 0) {
      if (run.plate + 1 < run.plates) showPlate(run.plate + 1);
      else run.phase = 'done';
    }
  }
}

function step() {
  if (!run) return;
  playing = false;
  $('play').textContent = 'Play';
  const T = run.settings.clock.growth.T;
  if (run.phase === 'growing') {
    run.t = Math.min(T, run.t + 24);
    if (run.t >= T) { run.phase = 'hold'; run.hold = 0; finishPlate(); }
  } else if (run.phase === 'hold') {
    if (run.plate + 1 < run.plates) showPlate(run.plate + 1);
    else run.phase = 'done';
  }
}

function render() {
  for (const k of ['clock', 'lottery'] as const) {
    if (run) plates[k].t = run.t;
    plates[k].draw();
  }
  if (run) {
    const day = run.t / 24;
    const T = run.settings.clock.growth.T;
    const where = run.phase === 'done' && run.scoredPlates === run.plates
      ? `All ${run.plates} plate${run.plates > 1 ? 's' : ''} scored`
      : `Plate ${run.plate + 1} of ${run.plates}`;
    const when = run.t >= T ? `day ${Math.round(T / 24)}, scored` : `day ${day.toFixed(1)}`;
    $('status').textContent = `${where} · ${when} · ${fmt(run.settings.wells)} wells per model`;
  }
  renderScope();
}

// ---------------------------------------------------------------------------
// The microscope.

let scopeParams: ModelParams | null = null;
let scopeWell: LiveWell | null = null;

function selectWell(model: ModelKey, plateIndex: number) {
  if (!run) return;
  const index = run.plate * 96 + plateIndex;
  selected = { model, index };
  plates.clock.selected = model === 'clock' ? plateIndex : -1;
  plates.lottery.selected = model === 'lottery' ? plateIndex : -1;
  scopeWell = run.wells[model][index];
  scopeParams = run.settings[model];
  const colony = replayWell(scopeParams, run.settings.rngKind, scopeWell.state);
  scope.setCells(colony.attached ? colony.cells! : null);
  updateScopeText();
}

function scopeTime(): number {
  if (!run || !selected) return 0;
  const T = run.settings.clock.growth.T;
  // if the selected well is on the plate shown, follow its clock; otherwise show the end
  return Math.floor(selected.index / 96) === run.plate ? run.t : T;
}

function renderScope() {
  if (!scopeWell) {
    scope.draw(0);
    return;
  }
  const t = scopeTime();
  const r = scope.draw(t);
  const T = run!.settings.clock.growth.T;
  let text: string;
  if (!scopeWell.attached) text = 'The cell did not attach. The well is empty.';
  else {
    const capped = scopeWell.capped && t >= T;
    const alive = capped ? scopeWell.size : r.alive;
    text = `Day ${(t / 24).toFixed(1)}. ${fmt(alive)} cell${alive === 1 ? '' : 's'}`
      + (capped ? ', too many to count (growth not followed further)' : '')
      + `, ${fmt(r.stopped)} stopped.`
      + (r.drawn < r.alive ? ` Showing ${fmt(r.drawn)}.` : '');
  }
  if (t >= T) text += ` Scored as ${BIN_LABELS[scopeWell.bin]}.`;
  $('scopeText').textContent = text;
}

function updateScopeText() {
  if (!selected || !run) {
    $('scopeTitle').textContent = 'Under the microscope';
    $('scopeText').textContent = 'Click any well on a plate.';
    scopeWell = null;
    return;
  }
  const plate = Math.floor(selected.index / 96) + 1;
  $('scopeTitle').textContent = `${selected.model === 'clock' ? 'Clock' : 'Chance'}, plate ${plate}, well ${wellName(selected.index % 96)}`;
}

for (const k of ['clock', 'lottery'] as const) {
  const pv = plates[k];
  pv.canvas.addEventListener('click', (e) => {
    const i = pv.hit(e.clientX, e.clientY);
    if (i >= 0) selectWell(k, i);
  });
  pv.canvas.addEventListener('mousemove', (e) => {
    const i = pv.hit(e.clientX, e.clientY);
    pv.hover = i;
    if (i >= 0 && run) {
      const w = pv.wells[i];
      const size = w.attached ? w.size : 0;
      pv.canvas.title = `Well ${wellName(i)}` + (pv.scored ? `: ${BIN_LABELS[w.bin]}` + (w.attached ? `, ${size > run.settings.scoring.largeCap ? 'too many to count' : size + ' cells'}` : '') : '');
    } else pv.canvas.title = '';
  });
  pv.canvas.addEventListener('mouseleave', () => { pv.hover = -1; });
}

// ---------------------------------------------------------------------------
// Charts.

function observedSample(): { sample: ScoredSample; label: string; hasDoublings: boolean; lab: boolean } | null {
  const choice = ($('tally') as HTMLSelectElement).value;
  if (choice === 'upload') {
    return uploaded ? { sample: uploaded.sample, label: 'Your counts', hasDoublings: uploaded.hasDoublings, lab: false } : null;
  }
  const t = tally.find((x) => String(x.plates) === choice);
  return t ? { sample: t.sample, label: `The lab's ledger, SYNTHETIC (${t.plates * 96} wells)`, hasDoublings: true, lab: true } : null;
}

function chartWidth(el: HTMLElement) {
  return Math.max(320, Math.min(980, el.clientWidth || 800));
}

function drawTallies() {
  const settings = run?.settings ?? readSettings();
  const scored = run ? run.scoredPlates * 96 : 0;
  const live = (k: ModelKey) => (run && scored > 0 ? sampleFromWells(run.wells[k].slice(0, scored), settings.scoring) : null);
  const clock = live('clock'), lottery = live('lottery');
  const obs = observedSample();
  const n = (s: ScoredSample | null) => (s ? ` (${fmt(s.wells)} wells)` : '');
  legend($('tallyLegend'), [
    { label: `Clock${n(clock)}`, color: T.clock },
    { label: `Chance${n(lottery)}`, color: T.lottery },
    { label: obs ? obs.label : 'Ledger', color: T.observed },
  ]);
  groupedBars($('chartBins'), [...BIN_LABELS], [
    { key: 'clock', label: 'Clock', color: T.clock, counts: clock?.binCounts ?? null },
    { key: 'lottery', label: 'Chance', color: T.lottery, counts: lottery?.binCounts ?? null },
    { key: 'observed', label: 'Ledger', color: T.observed, counts: obs?.sample.binCounts ?? null },
  ], chartWidth($('chartBins')), 'Scored bin');

  const labels = ['empty', ...doublingBinLabels(settings.scoring)];
  const rec = (s: ScoredSample | null) => (s ? [s.wells - s.doublingCounts.reduce((a, b) => a + b, 0), ...s.doublingCounts] : null);
  const obsRec = obs && obs.hasDoublings && obs.sample.doublingCounts.length === labels.length - 1
    ? rec(obs.sample) : null;
  groupedBars($('chartDoublings'), labels, [
    { key: 'clock', label: 'Clock', color: T.clock, counts: rec(clock) },
    { key: 'lottery', label: 'Chance', color: T.lottery, counts: rec(lottery) },
    { key: 'observed', label: 'Ledger', color: T.observed, counts: obsRec },
  ], chartWidth($('chartDoublings')), 'Doublings reached');

  if (is1988()) {
    const c = settings.clock.clock, l = settings.lottery.lottery;
    const lines = printoutLines([
      'CLONE SIZE DISTRIBUTIONS, SCORED AS AT THE MICROSCOPE',
      `RUN ${String(run?.id ?? 0).padStart(4, '0')}   RANDOM NUMBERS ${RNG_NAMES[settings.rngKind]}`,
      `CUTOFFS: SMALL BELOW ${settings.scoring.nSmall} CELLS, LARGE ABOVE ${settings.scoring.largeCap} CELLS`,
      `PLATES SCORED SO FAR: ${run?.scoredPlates ?? 0} OF ${run?.plates ?? 0}`,
    ], [
      { name: `Clock model (divisions left ${c.R0}, sd ${c.Rsd})`, sample: clock },
      { name: `Chance model (p ${l.p})`, sample: lottery },
      { name: obs ? (obs.lab ? `Ledger (synthetic), ${obs.sample.wells} wells` : `Your counts, ${obs.sample.wells} wells`) : 'Ledger', sample: obsRec ? obs!.sample : (obs ? { ...obs.sample, doublingCounts: [] } : null) },
    ], doublingBinLabels(settings.scoring));
    drawPrintout($('printout') as HTMLCanvasElement, lines);
  }
}

// ---------------------------------------------------------------------------
// The comparison.

function checkCutoffs(s: ScoringParams) {
  const obs = observedSample();
  const warn = $('cutoffWarn');
  if (obs?.lab && (s.nSmall !== LAB_SCORING.nSmall || s.largeCap !== LAB_SCORING.largeCap)) {
    warn.hidden = false;
    warn.textContent = `The ledger was scored with the lab's cutoffs (SMALL under ${LAB_SCORING.nSmall} cells, LARGE over ${fmt(LAB_SCORING.largeCap)}). The models are now scored with different ones, so the comparison below is no longer fair.`
      + (s.largeCap !== LAB_SCORING.largeCap ? ' The doublings records no longer line up, so the KS test is skipped.' : '');
  } else warn.hidden = true;
}

function updateComparison() {
  const el = $('compare');
  const obs = observedSample();
  if (!obs) { el.innerHTML = '<p class="small muted">Nothing to compare with yet.</p>'; return; }
  if (!predictions) return;
  const settings = run?.settings ?? readSettings();
  checkCutoffs(settings.scoring);
  const sameRecord = obs.hasDoublings && obs.sample.doublingCounts.length === predictions.clock.sample.doublingCounts.length;
  const rows: string[] = [];
  const verdict: Record<ModelKey, boolean> = { clock: false, lottery: false };
  for (const k of ['clock', 'lottery'] as const) {
    const pred = predictions[k];
    const nullD = ksNullFor(pred, obs.sample.wells, 1000, settings.seed);
    const c = compare(obs.sample, pred, nullD);
    const ksOk = sameRecord;
    verdict[k] = c.rejectChi || (ksOk && c.rejectKs);
    const groups = c.chi.groups.map((g) => g.map((i) => BINS[i]).join('+')).join(' | ');
    rows.push(`<tr>
      <td><span class="swatch ${k}"></span> ${k === 'clock' ? 'Clock' : 'Chance'}</td>
      <td class="num">${Number.isNaN(c.chi.p) ? 'n/a' : c.chi.stat === Infinity ? '∞' : c.chi.stat.toFixed(2)}</td>
      <td class="num">${c.chi.df}</td>
      <td class="num ${c.rejectChi ? 'rej' : ''}">${fmtP(c.chi.p)}</td>
      <td class="num">${ksOk ? c.ksD.toFixed(3) : 'n/a'}</td>
      <td class="num ${ksOk && c.rejectKs ? 'rej' : ''}">${ksOk ? fmtP(c.ksP) : 'n/a'}</td>
      <td class="${verdict[k] ? 'rej' : 'ok'}">${verdict[k] ? 'Rejected' : 'Not rejected'}</td>
    </tr><tr><td></td><td colspan="6" class="small muted" style="text-align:left">Chi-square groups: ${groups}</td></tr>`);
  }
  const one = obs.lab; // "the ledger rejects" but "your counts reject"
  const say = (k: ModelKey) => (verdict[k] ? (one ? 'rejects' : 'reject') : (one ? 'does not reject' : 'do not reject'));
  const sentence = `With ${fmt(obs.sample.wells)} wells, ${one ? 'the ledger' : 'your counts'} ${say('clock')} the clock and ${say('lottery')} the chance rule at the 0.05 level.`
    + (!verdict.clock && !verdict.lottery ? ' Both models fit, so this many wells cannot tell them apart.' : '')
    + (verdict.clock && verdict.lottery ? ' Neither model fits.' : '');
  el.innerHTML = `<p class="verdict">${sentence}</p>
    <table class="cmp"><thead><tr><th>Model</th><th>Chi-square</th><th>df</th><th>p</th><th>KS D</th><th>p</th><th>At ${ALPHA}</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>`
    + (!sameRecord ? '<p class="small muted">No matching doublings record, so only the chi-square test was run.</p>' : '');
}

// ---------------------------------------------------------------------------
// Power.

let powerId = 0;
function runPower() {
  const id = ++powerId;
  $('powerStatus').textContent = 'Running…';
  powerWorker.postMessage({ type: 'power', id, settings: readSettings(), M: Math.max(20, Math.round(num('powerM'))) });
}
let lastPower: PowerPoint[] | null = null;
powerWorker.onmessage = (ev) => {
  const m = ev.data;
  if (m.id !== powerId) return;
  if (m.type === 'powerProgress') $('powerStatus').textContent = `Running… ${(m.frac * 100).toFixed(0)}%`;
  if (m.type === 'power') {
    lastPower = m.points;
    const s = readSettings();
    $('powerStatus').textContent = `Chance p ${s.lottery.lottery.p} against clock ${s.clock.clock.R0} ± ${s.clock.clock.Rsd}. ${num('powerM')} repeats per point.`;
    drawPower();
  }
};
function drawPower() {
  legend($('powerLegend'), [
    { label: 'KS on the doublings record', color: T.powerKs },
    { label: 'Chi-square on the bins', color: T.powerChi },
  ]);
  if (lastPower) powerChart($('chartPower'), lastPower, chartWidth($('chartPower')));
}

// ---------------------------------------------------------------------------
// Controls.

$('start').addEventListener('click', () => {
  $('dash').scrollIntoView({ behavior: 'smooth' });
  startRun();
});
$('run').addEventListener('click', startRun);
$('play').addEventListener('click', () => {
  playing = !playing;
  $('play').textContent = playing ? 'Pause' : 'Play';
});
$('step').addEventListener('click', step);
$('instant').addEventListener('click', finishAll);
$('powerRun').addEventListener('click', runPower);

function updateRngInfo() {
  const kind = ($('rng') as HTMLSelectElement).value as RngKind;
  const r = makeRng(kind, 1);
  let text = `Period: ${r.periodLabel} draws.`;
  if (kind === 'lcg16') text += ' One large colony uses several thousand draws, so the sequence comes around again within a few hundred wells.';
  if (kind === 'lcg32') text += ' The form of generator built into Borland Pascal compilers.';
  $('rngInfo').textContent = text;
}
$('rng').addEventListener('change', () => { updateRngInfo(); $('changed').hidden = false; });
updateRngInfo();

function set1988(on: boolean) {
  document.body.classList.toggle('era-1988', on);
  setEra(on);
  $('logSection').hidden = !on;
  $('printSection').hidden = !on;
  // everything drawn in code picks up the new colors
  for (const id of ['thumbsClock', 'thumbsLottery']) for (const c of $(id).children) drawThumb(c as HTMLCanvasElement);
  drawPlateLegend();
  drawTallies();
  drawPower();
  if (on) terminal.tick(0, 1);
}
$('mode1988').addEventListener('change', () => set1988(is1988()));

// Any change to a model, growth, or scoring setting needs a new run.
for (const id of ['wells', 'R0', 'Rsd', 'p', 'founder', 'ceiling', 'days', 'cycMean', 'cycSd', 'pe', 'nSmall', 'largeCap', 'noiseOn', 'noise']) {
  $(id).addEventListener('change', () => { $('changed').hidden = false; });
}
$('tally').addEventListener('change', () => {
  $('uploadBox').hidden = ($('tally') as HTMLSelectElement).value !== 'upload';
  drawTallies();
  updateComparison();
});
$('csvFile').addEventListener('change', async () => {
  const f = ($('csvFile') as HTMLInputElement).files?.[0];
  if (f) ($('csvText') as HTMLTextAreaElement).value = await f.text();
});
$('csvUse').addEventListener('click', () => {
  const err = $('csvError');
  try {
    const parsed = parseTally(($('csvText') as HTMLTextAreaElement).value, (run?.settings ?? readSettings()).scoring);
    uploaded = parsed;
    err.textContent = parsed.warnings.join(' ');
    drawTallies();
    updateComparison();
  } catch (e) {
    err.textContent = (e as Error).message;
  }
});
$('csvTemplate').addEventListener('click', (e) => {
  e.preventDefault();
  const t = tally.find((x) => x.plates === 10);
  if (t) downloadText(tallyToCsv(t.sample), 'ledger-template.csv');
});

// Exports.
document.querySelectorAll<HTMLButtonElement>('[data-png]').forEach((b) =>
  b.addEventListener('click', () => canvasToPng($(b.dataset.png!) as HTMLCanvasElement, `${b.dataset.png}.png`)));
document.querySelectorAll<HTMLButtonElement>('[data-svg]').forEach((b) =>
  b.addEventListener('click', () => svgToPng($(b.dataset.svg!), `${b.dataset.svg}.png`)));
$('csvExport').addEventListener('click', () => {
  if (!run) return;
  const rows = ['model,plate,well,attached,cells,doublings,all_stopped,bin'];
  const cap = run.settings.scoring.largeCap;
  for (const k of ['clock', 'lottery'] as const) {
    run.wells[k].slice(0, run.scoredPlates * 96).forEach((w, i) => {
      const cells = !w.attached ? 0 : w.size > cap ? `>${cap}` : w.size;
      const d = !w.attached ? '' : w.size > cap ? `>${Math.log2(cap).toFixed(2)}` : Math.log2(w.size).toFixed(2);
      rows.push(`${k},${Math.floor(i / 96) + 1},${wellName(i % 96)},${w.attached ? 1 : 0},${cells},${d},${w.allStopped ? 1 : 0},${BINS[w.bin]}`);
    });
  }
  downloadText(rows.join('\n') + '\n', `scored-wells-seed${run.settings.seed}.csv`);
});

// Plate legend.
function drawPlateLegend() {
$('plateLegend').innerHTML = [
  ['Growing', `linear-gradient(90deg, ${T.ramps.lottery[0]}, ${T.ramps.lottery[2]})`],
  ['STOPPED', T.stopped],
  ['SMALL', binColor('lottery', 2)!],
  ['MEDIUM (still growing)', binColor('lottery', 3)!],
  ['LARGE', binColor('lottery', 4)!],
].map(([l, c]) => `<span><i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${c}"></i>${l}</span>`).join('')
  + `<span class="muted">Clock wells use the same steps in ${T.rampName}.</span>`;
}

window.addEventListener('resize', () => {
  plates.clock.resize(); plates.lottery.resize(); scope.resize();
  drawTallies(); drawPower();
});

// ---------------------------------------------------------------------------
// Go.

set1988(is1988()); // the 1988 look is on by default
simWorker.postMessage({ type: 'tally' });
const initial = readSettings();
simWorker.postMessage({ type: 'predict', id: runCounter, settings: initial, referenceWells: 20000 });
drawTallies();
runPower();
requestAnimationFrame(frame);
