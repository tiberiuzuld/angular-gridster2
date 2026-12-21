import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig, GridType } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `<gridster [options]="options">
    @for (item of items; track item) {
      <gridster-item [item]="item" />
    }
  </gridster>`
})
class RandomGrid {
  options: GridsterConfig = {
    gridType: GridType.Fixed,
    fixedColWidth: 100,
    fixedRowHeight: 100,
    margin: 0,
    mobileBreakpoint: 0,
    minCols: 5,
    maxCols: 5,
    minRows: 6,
    maxRows: 6,
    pushItems: true,
    draggable: { enabled: true }
  };
  items: GridsterItemConfig[] = [];
}

/** the same numbers for a seed on every run */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** a layout and a drag of its first item from a seed; a description of what went wrong, or null */
export function randomDrag(seed: number, options: GridsterConfig, group = false): string | null {
  const next = random(seed);
  const items: GridsterItemConfig[] = [];
  const taken = (c: GridsterItemConfig): boolean =>
    items.some(i => i.x < c.x + c.cols && i.x + i.cols > c.x && i.y < c.y + c.rows && i.y + i.rows > c.y);
  for (let tries = 0; tries < 40 && items.length < 6; tries++) {
    const cols = 1 + Math.floor(next() * 2);
    const rows = 1 + Math.floor(next() * 2);
    const item: GridsterItemConfig = { x: Math.floor(next() * (6 - cols)), y: Math.floor(next() * (7 - rows)), cols, rows };
    if (item.x + cols <= 5 && item.y + rows <= 6 && !taken(item)) {
      if (items.length && next() < 0.15) {
        item.pushEnabled = false;
      }
      items.push(item);
    }
  }
  if (group && items.length > 1) {
    // the dragged item and another move together
    items[0].group = items[1].group = 'g';
    delete items[1].pushEnabled;
  }
  const validate = options.itemValidateCallback;
  if (validate && items.some(item => !validate(item))) {
    // a layout the app would not have
    return null;
  }
  const saved = (): string => items.map(i => `${i.x},${i.y}`).join(' ');
  const start = saved();
  const fixture = TestBed.createComponent(RandomGrid);
  fixture.componentInstance.items = items;
  Object.assign(fixture.componentInstance.options, options);
  fixture.detectChanges();
  const grid: Gridster = fixture.debugElement.query(By.directive(Gridster)).componentInstance;
  grid.api.calculateLayout();
  const shown = (): string => grid.grid.map(i => `${i.$item().x},${i.$item().y}`).join(' ');
  const overlap = (): boolean => grid.grid.some(i => grid.findItemWithItem(i.$item()));
  const dragged = grid.grid[0];
  const from = { clientX: dragged.left + 10, clientY: dragged.top + 10 };
  dragged.el.dispatchEvent(new MouseEvent('mousedown', from));
  document.dispatchEvent(new MouseEvent('mousemove', from));
  let x = items[0].x;
  let y = items[0].y;
  const log: string[] = [];
  const home = next() < 0.5;
  let error: string | null = null;
  const moves = 3 + Math.floor(next() * 6);
  for (let move = 0; move <= moves && !error; move++) {
    if (move === moves) {
      if (!home) {
        break;
      }
      x = items[0].x;
      y = items[0].y;
    } else if (next() < 0.5) {
      x = Math.max(0, Math.min(4, x + (next() < 0.5 ? -1 : 1)));
    } else {
      y = Math.max(0, Math.min(5, y + (next() < 0.5 ? -1 : 1)));
    }
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: x * 100 + 10, clientY: y * 100 + 10 }));
    log.push(`to ${x},${y}: ${shown()}`);
    if (overlap()) {
      error = 'two items on the same cells during the drag';
    }
  }
  const last = shown();
  document.dispatchEvent(new MouseEvent('mouseup'));
  if (!error && overlap()) {
    error = 'two items saved on the same cells';
  }
  if (!error && validate && items.some(item => !validate(item))) {
    error = 'an item is saved at a place the app does not allow';
  }
  if (!error && shown() !== saved()) {
    error = 'an item is shown at another place than it is saved at';
  }
  if (!error && home && last.split(' ')[0] === start.split(' ')[0] && saved() !== start) {
    error = 'an item is not back at its place after the dragged item is';
  }
  fixture.destroy();
  const layout = JSON.stringify(items.map(i => [i.x, i.y, i.cols, i.rows, i.pushEnabled === false ? 'fixed' : '']));
  return error ? `${error} (seed ${seed})\n  start ${start} ${layout}\n  ${log.join('\n  ')}\n  saved ${saved()}` : null;
}

describe('random drags with pushItems', () => {
  // RANDOM_FROM=301 RANDOM_COUNT=1200 looks at other layouts, and more of them, than the run of every day.
  // One run holds some 15000 grids before it runs out of memory.
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
  const first = Number(env['RANDOM_FROM'] ?? 1);
  const count = Number(env['RANDOM_COUNT'] ?? 300);
  const sets: [string, GridsterConfig, boolean?][] = [
    ['a dragged group', {}, true],
    ['cells the app does not allow', { itemValidateCallback: item => !(item.x === 2 && item.y === 3) && !(item.x === 1 && item.y === 1) }],
    [
      'cells the app does not allow, pushLine and pushBackPartially',
      { pushLine: true, pushBackPartially: true, itemValidateCallback: item => !(item.x === 2 && item.y === 3) && !(item.x === 1 && item.y === 1) }
    ],
    ['cells the app does not allow and no swap', { swap: false, itemValidateCallback: item => !(item.x === 3 && item.y === 2) && item.y !== 5 }],
    ['a dragged group and pushLine', { pushLine: true, pushBackPartially: true }, true],
    ['the plain push', {}],
    ['pushBackPartially', { pushBackPartially: true }],
    ['pushLine', { pushLine: true }],
    ['pushLine and pushBackPartially', { pushLine: true, pushBackPartially: true }],
    ['no swap', { swap: false }],
    ['pushLine and no swap', { swap: false, pushLine: true }],
    ['pushBackPartially and no swap', { swap: false, pushBackPartially: true }],
    ['push down only', { pushDirections: { north: false, east: false, south: true, west: false } }],
    [
      'pushLine, push down only',
      { pushLine: true, pushBackPartially: true, pushDirections: { north: false, east: false, south: true, west: false } }
    ],
    ['swapMultiple', { swapMultiple: true, pushLine: true }]
  ];
  for (const [name, options, group] of sets.flatMap(
    ([name, options, group]) =>
      [
        [name, options, group],
        [`${name}, newPush`, { ...options, newPush: true }, group]
      ] as [string, GridsterConfig, boolean?][]
  )) {
    it(`keep the items apart and bring them home, with ${name}`, () => {
      const errors: string[] = [];
      for (let seed = first; seed < first + count; seed++) {
        const error = randomDrag(seed, options, group);
        if (error) {
          errors.push(error);
        }
      }
      expect(errors.slice(0, 3).join('\n') + (errors.length > 3 ? `\n and ${errors.length - 3} more` : '')).toBe('');
    }, 600000);
  }

  it('keep the items apart and bring them home in the layouts that once did not', () => {
    // an item that changed places with the dragged one went to its own for a move that was then refused
    expect(randomDrag(375, {})).toBeNull();
    expect(randomDrag(5751, { pushBackPartially: true })).toBeNull();
    // pushed items on the own places of each other, in a ring
    expect(randomDrag(2373, {})).toBeNull();
    expect(randomDrag(3365, {})).toBeNull();
    expect(randomDrag(4362, {})).toBeNull();
    // an item pushed onto the other item of a dragged group
    expect(randomDrag(1651, {}, true)).toBeNull();
    // a move to a cell the app does not allow for the dragged item, after the push for it let an item in behind
    const refuse: GridsterConfig = { itemValidateCallback: item => !(item.x === 2 && item.y === 3) && !(item.x === 1 && item.y === 1) };
    expect(randomDrag(101, { ...refuse, pushLine: true, pushBackPartially: true })).toBeNull();
    expect(randomDrag(3696, { ...refuse, pushLine: true, pushBackPartially: true })).toBeNull();
    expect(randomDrag(3183, { swap: false, itemValidateCallback: item => !(item.x === 3 && item.y === 2) && item.y !== 5 })).toBeNull();
  });
});
