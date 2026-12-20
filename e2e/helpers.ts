import { expect, Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  // Angular's debugging API, in development builds of the demo
  const ng: {
    getOwningComponent(el: Element | null): any;
    getComponent(el: Element | null): any;
    applyChanges(component: any): void;
  };
  interface Window {
    __calls: { name: string; item: any }[];
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ItemState {
  id: number;
  x: number;
  y: number;
  cols: number;
  rows: number;
  zIndex: string;
  moving: boolean;
  rect: Rect;
}

export interface DashboardItem {
  id: number;
  x: number;
  y: number;
  cols: number;
  rows: number;
  [key: string]: unknown;
}

export type Options = Record<string, unknown> & { __record?: string[] };

/** a soft check: the test goes on, and reports every failed check with its details */
export function check(name: string, ok: unknown, detail?: unknown): void {
  expect.soft(!!ok, `${name}: ${JSON.stringify(detail)}`).toBe(true);
}

/**
 * Replaces the options and items of the demo page's grid and waits for the layout.
 * Callbacks named in options.__record record their calls into window.__calls.
 */
export async function setup(
  page: Page,
  options: Options,
  dashboard: DashboardItem[] | null,
  route = '',
  cap: { height?: string; width?: string } | null = null
): Promise<void> {
  // the page whose grid the tests take over; the demo itself is at ''
  await page.goto(route || 'fixture', { waitUntil: 'load' });
  await page.waitForSelector('gridster-item');
  await page.evaluate(
    ([options, dashboard, cap]) => {
      const host = ng.getOwningComponent(document.querySelector('gridster'));
      window.__calls = [];
      const record =
        (name: string) =>
        (...a: unknown[]) =>
          window.__calls.push({ name, item: JSON.parse(JSON.stringify(a[1] ?? a[0] ?? null)) });
      for (const name of options.__record || []) {
        options[name] = record(name);
      }
      delete options.__record;
      host.options = { ...host.options, ...options, api: undefined };
      const el = document.querySelector('gridster') as HTMLElement;
      el.style.maxHeight = cap?.height ?? '';
      el.style.maxWidth = cap?.width ?? '';
      if (dashboard) {
        host.dashboard = dashboard;
      }
      ng.applyChanges(host);
    },
    [options, dashboard, cap] as const
  );
  await page.waitForTimeout(700);
}

export const grid = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('gridster') as HTMLElement;
    const c = ng.getComponent(el);
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      curColWidth: c.curColWidth as number,
      curRowHeight: c.curRowHeight as number,
      curWidth: c.curWidth as number,
      curHeight: c.curHeight as number,
      rows: c.rows as number,
      columns: c.columns as number,
      dragInProgress: c.dragInProgress as boolean,
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      clientWidth: el.clientWidth,
      clientHeight: el.clientHeight,
      offsetWidth: el.offsetWidth,
      offsetHeight: el.offsetHeight,
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(parseFloat),
      border: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(parseFloat)
    };
  });

export type GridState = Awaited<ReturnType<typeof grid>>;

export const items = (page: Page): Promise<ItemState[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('gridster-item')].map(el => {
      const c = ng.getComponent(el);
      const i = c.$item();
      const r = el.getBoundingClientRect();
      return {
        id: c.item().id,
        x: i.x,
        y: i.y,
        cols: i.cols,
        rows: i.rows,
        zIndex: getComputedStyle(el).zIndex,
        moving: el.classList.contains('gridster-item-moving'),
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
      };
    })
  );

export const item = async (page: Page, id: number): Promise<ItemState> => {
  const found = (await items(page)).find(i => i.id === id);
  if (!found) {
    throw new Error('no item ' + id);
  }
  return found;
};

/** presses at an offset inside an item, away from the resize handles and the demo's centred delete button */
export async function press(page: Page, id: number, dx = 18, dy = 18): Promise<{ x: number; y: number }> {
  const it = await item(page, id);
  const x = it.rect.left + dx;
  const y = it.rect.top + dy;
  await page.mouse.move(x, y);
  await page.mouse.down();
  return { x, y };
}

/** the pairs of items that overlap */
export const overlaps = (list: ItemState[]): [number, number][] => {
  const bad: [number, number][] = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.x < b.x + b.cols && a.x + a.cols > b.x && a.y < b.y + b.rows && a.y + a.rows > b.y) {
        bad.push([a.id, b.id]);
      }
    }
  }
  return bad;
};

/** a fixed 6x4 grid of 100px cells with 10px margins, with dragging, resizing and pushing on */
export const fixedGrid = (extra: Options = {}): Options => ({
  gridType: 'fixed',
  fixedColWidth: 100,
  fixedRowHeight: 100,
  margin: 10,
  outerMargin: true,
  outerMarginTop: null,
  outerMarginRight: null,
  outerMarginBottom: null,
  outerMarginLeft: null,
  minCols: 6,
  maxCols: 6,
  minRows: 4,
  maxRows: 4,
  mobileBreakpoint: 0,
  pushItems: true,
  swap: false,
  compactType: 'none',
  displayGrid: 'always',
  setGridSize: false,
  enableBoundaryControl: false,
  disableWindowResize: false,
  draggable: { enabled: true, delayStart: 0, ignoreContent: false },
  resizable: { enabled: true },
  ...extra
});
