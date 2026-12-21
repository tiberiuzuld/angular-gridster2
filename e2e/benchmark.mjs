// Times a grid of many items in Chromium: its first render, a drag that pushes and a resize. See README.md.
//   node e2e/benchmark.mjs [label]                      runs it, and saves the result under that label
//   node e2e/benchmark.mjs --compare <before> <after>   compares two saved results
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { chromium } from '@playwright/test';

const ITEMS = Number(process.env.ITEMS || 1000);
const RUNS = Number(process.env.RUNS || 3);
const ONLY = new RegExp(process.env.ONLY || '');
const PORT = Number(process.env.BENCHMARK_PORT || 4399);
// options of the grid for all the scenarios, as JSON: OPTIONS='{"newPush":true}'
const EXTRA = JSON.parse(process.env.OPTIONS || '{}');
const COLUMNS = 25;

const root = path.resolve(import.meta.dirname, '..');
const resultFile = label => path.join(root, 'tmp', `benchmark-${label}.json`);

const options = {
  gridType: 'scrollVertical',
  margin: 4,
  mobileBreakpoint: 0,
  minCols: COLUMNS,
  maxCols: COLUMNS,
  minRows: 10,
  maxRows: Math.max(400, ITEMS),
  displayGrid: 'onDrag&Resize',
  pushItems: true,
  draggable: { enabled: true },
  resizable: { enabled: true },
  // the pointer stays over the same cells
  scrollSpeed: 0,
  ...EXTRA,
  scrollSensitivity: 0
};

// unplaced: the items have no position, the grid finds one for each. gaps: almost half of the cells are free
const scenarios = [
  { name: 'render' },
  { name: 'render, no positions', unplaced: true },
  { name: 'push', act: 'push' },
  { name: 'push, pushLine', act: 'push', options: { pushLine: true, pushBackPartially: true } },
  { name: 'push, compactUp', act: 'push', options: { compactType: 'compactUp' } },
  { name: 'resize', act: 'resize' },
  { name: 'resize, pushResizeItems', act: 'resize', options: { pushResizeItems: true } },
  { name: 'gaps: push', act: 'push', gaps: true },
  { name: 'gaps: push, pushLine', act: 'push', gaps: true, options: { pushLine: true, pushBackPartially: true } },
  { name: 'gaps: push, swap', act: 'push', gaps: true, options: { swap: true } },
  { name: 'gaps: push, itemValidateCallback', act: 'push', gaps: true, validate: true },
  { name: 'gaps: resize', act: 'resize', gaps: true },
  { name: 'gaps: resize, neighbours', act: 'resize', gaps: true, options: { pushResizeItems: true, resizeNeighbours: true } },
  { name: 'big: push', act: 'push', big: true },
  { name: 'big: resize', act: 'resize', big: true },
  { name: 'big, gaps: push', act: 'push', big: true, gaps: true },
  { name: 'big, gaps: resize', act: 'resize', big: true, gaps: true }
];

// big: a grid of 1000 by 1000 cells, of items of 100 by 100; the pointer goes 20 times as far
const BIG = { side: 1000, item: 100, reach: 20 };
const bigOptions = {
  minCols: BIG.side,
  maxCols: BIG.side,
  minRows: BIG.side,
  maxRows: BIG.side,
  maxItemCols: BIG.side,
  maxItemRows: BIG.side,
  maxItemArea: BIG.side * BIG.side,
  margin: 0
};

/** rows of items of one or two cells each way, the same ones on every run */
function layout({ unplaced, gaps, big }) {
  let state = 7;
  const random = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
  const items = [];
  if (big) {
    for (let y = 0; y < BIG.side; y += BIG.item) {
      for (let x = 0; x < BIG.side; x += BIG.item) {
        if (!gaps || random() >= 0.45) {
          items.push({ id: items.length + 1, x, y, cols: BIG.item, rows: BIG.item });
        }
      }
    }
    return items;
  }
  const taken = new Set();
  for (let y = 0; items.length < ITEMS; y++) {
    for (let x = 0; x < COLUMNS && items.length < ITEMS; x++) {
      if (taken.has(`${x},${y}`) || (gaps && random() < 0.45)) {
        continue;
      }
      let cols = 1 + Math.floor(random() * 2);
      const rows = 1 + Math.floor(random() * 2);
      if (x + cols > COLUMNS || taken.has(`${x + 1},${y}`)) {
        cols = 1;
      }
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          taken.add(`${x + i},${y + j}`);
        }
      }
      const id = items.length + 1;
      items.push(unplaced ? { id, cols, rows } : { id, x, y, cols, rows });
    }
  }
  return items;
}

/** in the page: gives the grid of the demo the items, and times it until they are drawn */
async function render({ options, items, validate }) {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const host = ng.getOwningComponent(document.querySelector('gridster'));
  const all = { ...options, api: undefined };
  if (validate) {
    all.itemValidateCallback = item => (item.x + item.y * 3) % 17 !== 5;
  }
  let rendered;
  const ready = new Promise(done => (rendered = done));
  let count = 0;
  all.itemInitCallback = () => ++count === items.length && rendered();
  host.dashboard = [];
  host.options = all;
  ng.applyChanges(host);
  await wait(300);

  const start = performance.now();
  host.dashboard = items;
  ng.applyChanges(host);
  await ready;
  await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
  const time = performance.now() - start;

  const grid = ng.getComponent(document.querySelector('gridster'));
  return { time, places: grid.grid.map(({ $item }) => [$item().x, $item().y, $item().cols, $item().rows].join()).join(' ') };
}

/** in the page: drags or resizes an item in the middle, one pointer move for each frame */
async function edit({ act, reach }) {
  const grid = ng.getComponent(document.querySelector('gridster'));
  const item =
    grid.grid.find(({ $item }) => reach > 1 && $item().x === 300 && $item().y === 300) ??
    grid.grid.find(({ $item }) => $item().x === 10 && $item().y === 4) ??
    grid.grid[Math.floor(grid.grid.length / 9)];
  const box = item.el.getBoundingClientRect();
  const from = act === 'push' ? { x: box.left + 12, y: box.top + 12 } : { x: box.right - 2, y: box.bottom - 2 };
  const fire = (target, type, x, y) =>
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 }));
  const frame = () => new Promise(done => requestAnimationFrame(() => setTimeout(done)));
  let places = '';
  const look = () => {
    places += grid.grid
      .map(({ $item, el }) => [$item().x, $item().y, $item().cols, $item().rows, el.style.transform, el.style.width, el.style.height].join())
      .join(' ');
  };

  // in cells from where the pointer is pressed, with 25 moves between two corners; the last one is the start
  const corners =
    act === 'push'
      ? [[0, 0], [5, 0], [5, 5], [-6, 5], [-6, 1], [0, 0]] // prettier-ignore
      : [[0, 0], [5, 5], [8, 2], [2, 7], [0, 0]]; // prettier-ignore
  const moves = corners.slice(1).flatMap(([x, y], i) => {
    [x, y] = [x * reach, y * reach];
    const [startX, startY] = corners[i].map(at => at * reach);
    return Array.from({ length: 25 }, (_, step) => [
      from.x + (startX + ((x - startX) * (step + 1)) / 25) * grid.curColWidth,
      from.y + (startY + ((y - startY) * (step + 1)) / 25) * grid.curRowHeight
    ]);
  });

  fire(act === 'push' ? item.el : item.el.querySelector('.handle-se'), 'mousedown', from.x, from.y);
  fire(document, 'mousemove', from.x + 1, from.y + 1);
  if (!grid.dragInProgress) {
    throw new Error(`the ${act} did not start`);
  }
  const steps = [];
  const frames = [];
  for (const [x, y] of moves) {
    const start = performance.now();
    fire(document, 'mousemove', x, y);
    steps.push(performance.now() - start);
    await frame();
    frames.push(performance.now() - start);
    look();
  }
  const start = performance.now();
  fire(document, 'mouseup', ...moves.at(-1));
  await frame();
  const drop = performance.now() - start;
  look();
  const p95 = times => times.sort((a, b) => a - b)[Math.floor(times.length * 0.95)];
  return { 'step p95': p95(steps), 'frame p95': p95(frames), drop, places };
}

/** tells whether two versions put the items at the same places, without saving them all */
const fingerprint = text => [...text].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0);
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function run(label) {
  const times = {};
  const places = {};
  const add = (name, value) => (times[name] ??= []).push(value);
  const server = spawn(process.execPath, [path.join(root, 'e2e/server.mjs'), path.join(root, 'dist/demo/browser'), String(PORT)], {
    stdio: ['ignore', 'pipe', 'inherit']
  });
  let browser;
  try {
    await new Promise((started, failed) => {
      server.stdout.once('data', started);
      server.once('exit', () => failed(new Error('the server did not start')));
    });
    browser = await chromium.launch({ channel: 'chromium' });
    for (let i = 0; i < RUNS; i++) {
      for (const scenario of scenarios.filter(({ name }) => ONLY.test(name))) {
        const page = await browser.newPage({ viewport: { width: 1400, height: 1300 } });
        page.on('pageerror', error => console.error(`${scenario.name}: ${error.message}`));
        // the warnings of a grid cost more with a debugger attached, as here, than they do for a user
        await page.addInitScript(() => (console.warn = () => undefined));
        await page.goto(`http://127.0.0.1:${PORT}/`);
        await page.waitForSelector('gridster-item');
        const rendered = await page.evaluate(render, {
          options: { ...options, ...(scenario.big ? bigOptions : {}), ...scenario.options },
          items: layout(scenario),
          validate: scenario.validate
        });
        let seen = rendered.places;
        if (scenario.act) {
          await page.waitForTimeout(400);
          const { places: steps, ...result } = await page.evaluate(edit, { act: scenario.act, reach: scenario.big ? BIG.reach : 1 });
          seen += steps;
          Object.entries(result).forEach(([name, value]) => add(`${scenario.name}: ${name}`, value));
        } else {
          add(scenario.name, rendered.time);
        }
        places[scenario.name] = fingerprint(seen);
        await page.close();
      }
    }
  } finally {
    await browser?.close();
    server.kill();
  }
  const result = Object.fromEntries(Object.entries(times).map(([name, values]) => [name, Number(median(values).toFixed(1))]));
  fs.mkdirSync(path.dirname(resultFile(label)), { recursive: true });
  fs.writeFileSync(resultFile(label), JSON.stringify({ items: ITEMS, times: result, places }, null, 2));
  console.log(`${ITEMS} items, median of ${RUNS} runs, in ms`);
  Object.entries(result).forEach(([name, value]) => console.log(name.padEnd(46), String(value).padStart(9)));
}

function compare(before, after) {
  const [a, b] = [before, after].map(label => JSON.parse(fs.readFileSync(resultFile(label), 'utf8')));
  if (a.items !== b.items) {
    throw new Error(`${before} has ${a.items} items and ${after} has ${b.items}`);
  }
  console.log('in ms'.padEnd(46), before.padStart(9), after.padStart(9));
  for (const name of Object.keys(b.times).filter(name => name in a.times)) {
    const ratio = (a.times[name] / b.times[name]).toFixed(1);
    console.log(name.padEnd(46), String(a.times[name]).padStart(9), String(b.times[name]).padStart(9), `${ratio}x`.padStart(7));
  }
  const moved = Object.keys(b.places).filter(name => name in a.places && a.places[name] !== b.places[name]);
  console.log(moved.length ? `The items went to other places in: ${moved.join('; ')}` : 'The items went to the same places.');
}

const [first, ...rest] = process.argv.slice(2);
if (first === '--compare') {
  if (rest.length !== 2) {
    throw new Error('--compare needs the labels of two saved results');
  }
  compare(...rest);
} else {
  await run(first || 'latest');
}
