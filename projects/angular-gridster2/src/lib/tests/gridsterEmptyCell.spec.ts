import { DirTypes } from '../gridsterConfig';
import { GridsterEmptyCell } from '../gridsterEmptyCell';
import { GridsterItemConfig } from '../gridsterItemConfig';

interface ElementMetrics {
  /** bounding rect, in screen pixels */
  rect?: { left: number; top: number; width: number; height: number };
  offsetWidth?: number;
  offsetHeight?: number;
  clientWidth?: number;
  clientHeight?: number;
  clientLeft?: number;
  clientTop?: number;
  scrollLeft?: number;
  scrollTop?: number;
  border?: string;
}

interface Setup {
  emptyCell: GridsterEmptyCell;
  el: HTMLElement;
  gridster: { movingItem: GridsterItemConfig | null; previewStyle: ReturnType<typeof vi.fn> };
  callbacks: {
    emptyCellClickCallback: ReturnType<typeof vi.fn>;
    emptyCellContextMenuCallback: ReturnType<typeof vi.fn>;
    emptyCellDropCallback: ReturnType<typeof vi.fn>;
    emptyCellDragCallback: ReturnType<typeof vi.fn>;
  };
}

const COL = 50;
const ROW = 50;

/** a grid of 50px cells, by default 12 x 12 cells in an element of 600px x 600px at the top left of the screen */
function setup($options: Record<string, unknown> = {}, metrics: ElementMetrics = {}, options: Record<string, unknown> = {}): Setup {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const rect = { left: 0, top: 0, width: 600, height: 600, ...metrics.rect };
  el.getBoundingClientRect = () => ({ ...rect, x: rect.left, y: rect.top, right: rect.left + rect.width, bottom: rect.top + rect.height }) as DOMRect;
  const offsetWidth = metrics.offsetWidth ?? rect.width;
  const offsetHeight = metrics.offsetHeight ?? rect.height;
  const values: Record<string, number> = {
    offsetWidth,
    offsetHeight,
    clientWidth: metrics.clientWidth ?? offsetWidth,
    clientHeight: metrics.clientHeight ?? offsetHeight,
    clientLeft: metrics.clientLeft ?? 0,
    clientTop: metrics.clientTop ?? 0,
    scrollLeft: metrics.scrollLeft ?? 0,
    scrollTop: metrics.scrollTop ?? 0
  };
  Object.keys(values).forEach(key => Object.defineProperty(el, key, { configurable: true, value: values[key] }));
  if (metrics.border) {
    el.style.border = metrics.border;
  }

  const all$options = {
    dirType: DirTypes.LTR,
    margin: 10,
    outerMargin: false,
    outerMarginTop: null,
    outerMarginRight: null,
    outerMarginBottom: null,
    outerMarginLeft: null,
    defaultItemCols: 1,
    defaultItemRows: 1,
    minItemCols: 1,
    minItemRows: 1,
    maxItemCols: 100,
    maxItemRows: 100,
    maxCols: 12,
    maxRows: 12,
    emptyCellDragMaxCols: 50,
    emptyCellDragMaxRows: 50,
    enableOccupiedCellDrop: false,
    draggable: { ignoreContentClass: 'gridster-item-content', dragHandleClass: 'drag-handler' },
    ...$options
  };
  const callbacks = {
    emptyCellClickCallback: vi.fn(),
    emptyCellContextMenuCallback: vi.fn(),
    emptyCellDropCallback: vi.fn(),
    emptyCellDragCallback: vi.fn()
  };
  const leftOrTopMargin = (side: 'outerMarginLeft' | 'outerMarginTop'): number =>
    all$options.outerMargin ? ((all$options[side] as number | null) ?? all$options.margin) : 0;
  const gridster = {
    $options: () => all$options,
    options: () => ({ ...callbacks, ...options }),
    el,
    movingItem: null as GridsterItemConfig | null,
    previewStyle: vi.fn(),
    isInEmptyCellHover: () => false,
    cdRef: { markForCheck: vi.fn() },
    zone: { run: (fn: () => void) => fn(), runOutsideAngular: (fn: () => void) => fn() },
    renderer: { listen: vi.fn(() => vi.fn()) },
    gridRenderer: {
      getLeftMargin: () => leftOrTopMargin('outerMarginLeft'),
      getTopMargin: () => leftOrTopMargin('outerMarginTop')
    },
    curColWidth: COL,
    curRowHeight: ROW,
    pixelsToPositionX: (x: number, round: (n: number) => number) => round(x / COL),
    pixelsToPositionY: (y: number, round: (n: number) => number) => round(y / ROW),
    // the same limits as Gridster.checkGridCollision, the grid has no items
    checkCollision: (item: GridsterItemConfig): boolean =>
      !(
        item.x > -1 &&
        item.y > -1 &&
        item.cols + item.x <= all$options.maxCols &&
        item.rows + item.y <= all$options.maxRows &&
        item.cols >= all$options.minItemCols &&
        item.cols <= all$options.maxItemCols &&
        item.rows >= all$options.minItemRows &&
        item.rows <= all$options.maxItemRows
      )
  };
  return { emptyCell: new GridsterEmptyCell(gridster as never), el, gridster, callbacks };
}

function mouse(type: string, clientX: number, clientY: number, target?: HTMLElement): MouseEvent {
  const event = new MouseEvent(type, { clientX, clientY, buttons: 1, bubbles: true, cancelable: true });
  if (target) {
    Object.defineProperty(event, 'target', { value: target });
    Object.defineProperty(event, 'currentTarget', { value: target });
  }
  return event;
}

/** pointer in the middle of a cell of the default grid */
function at(type: string, col: number, row: number, s: Setup): MouseEvent {
  return mouse(type, col * COL + COL / 2, row * ROW + ROW / 2, s.el);
}

describe('GridsterEmptyCell', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  describe('cell under the pointer', () => {
    it('finds the cell in a LTR grid with outer margins and scroll', () => {
      const s = setup(
        { outerMargin: true, outerMarginLeft: 20, outerMarginTop: 30 },
        { rect: { left: 100, top: 200, width: 600, height: 600 }, scrollLeft: 50, scrollTop: 100 }
      );
      // x: 330 - 100 + 50 - 20 = 260 -> 5, y: 440 - 200 + 100 - 30 = 310 -> 6
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 330, 440))).toEqual({ x: 5, y: 6, cols: 1, rows: 1 });
    });

    it('divides the pointer distance by the scale', () => {
      const s = setup({}, { rect: { left: 100, top: 100, width: 300, height: 300 }, offsetWidth: 600, offsetHeight: 600 }, { scale: 0.5 });
      // (230 - 100) / 0.5 = 260 -> 5, (180 - 100) / 0.5 = 160 -> 3
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 230, 180))).toEqual({ x: 5, y: 3, cols: 1, rows: 1 });
    });

    it('does not count the border of the grid as part of the first cell', () => {
      const s = setup({}, { offsetWidth: 620, offsetHeight: 620, clientWidth: 600, clientHeight: 600, clientLeft: 10, clientTop: 10 });
      // 5px before the end of the first cell, which starts after the 10px border
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 55, 55))).toEqual({ x: 0, y: 0, cols: 1, rows: 1 });
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 65, 65))).toEqual({ x: 1, y: 1, cols: 1, rows: 1 });
    });
  });

  describe('RTL (#909)', () => {
    it('counts the columns from the right edge of the grid', () => {
      const s = setup({ dirType: DirTypes.RTL }, { rect: { left: 100, top: 0, width: 600, height: 600 } });
      // 25px from the right edge
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 675, 25))).toEqual({ x: 0, y: 0, cols: 1, rows: 1 });
      // 25px from the left edge
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 125, 75))).toEqual({ x: 11, y: 1, cols: 1, rows: 1 });
    });

    it('uses the same column for click, context menu, drop and drag', () => {
      vi.useFakeTimers();
      const s = setup({ dirType: DirTypes.RTL });
      const expected = { x: 1, y: 0, cols: 1, rows: 1 };
      s.emptyCell.emptyCellClickCb(mouse('click', 525, 25, s.el));
      expect(s.callbacks.emptyCellClickCallback.mock.calls[0][1]).toEqual(expected);
      s.emptyCell.emptyCellContextMenuCb(mouse('contextmenu', 525, 25, s.el));
      expect(s.callbacks.emptyCellContextMenuCallback.mock.calls[0][1]).toEqual(expected);
      s.emptyCell.emptyCellDragDrop(mouse('drop', 525, 25, s.el) as DragEvent);
      expect(s.callbacks.emptyCellDropCallback.mock.calls[0][1]).toEqual(expected);
      s.emptyCell.emptyCellDragOver(mouse('dragover', 525, 25, s.el) as DragEvent);
      expect(s.gridster.movingItem).toEqual(expected);
      s.gridster.movingItem = null;
      s.emptyCell.emptyCellMouseDown(mouse('mousedown', 525, 25, s.el));
      // dragging to the left of the screen goes to higher columns
      s.emptyCell.emptyCellMouseUp(mouse('mouseup', 425, 75, s.el));
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toEqual({ x: 1, y: 0, cols: 3, rows: 2 });
      vi.runAllTimers();
    });

    it('subtracts the right outer margin, not the left one', () => {
      const s = setup({ dirType: DirTypes.RTL, outerMargin: true, outerMarginLeft: 0, outerMarginRight: 40 });
      // 45px from the right edge: 5px into the first column, which starts after the 40px right margin
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 555, 25))?.x).toBe(0);
      // 95px from the right edge: 55px after the margin
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 505, 25))?.x).toBe(1);
      // inside the right margin there is no cell
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 580, 25))).toBeUndefined();
    });

    it('falls back to the margin for the right side when there is no right outer margin', () => {
      const s = setup({ dirType: DirTypes.RTL, outerMargin: true, outerMarginLeft: 200, margin: 10 });
      // 55px from the right edge: 45px after the 10px margin
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 545, 25))?.x).toBe(0);
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 535, 25))?.x).toBe(1);
    });

    it('does not subtract a margin when the outer margin is off', () => {
      const s = setup({ dirType: DirTypes.RTL, outerMargin: false, outerMarginLeft: 30, outerMarginRight: 30 });
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 595, 25))?.x).toBe(0);
    });

    it('adds the scrolled distance, which is a negative scrollLeft in RTL', () => {
      const s = setup({ dirType: DirTypes.RTL, maxCols: 100 }, { scrollLeft: -500 });
      // 25px from the right edge of the view, 525px from the right edge of the content
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 575, 25))?.x).toBe(10);
      // the left edge of the view
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 25, 25))?.x).toBe(21);
    });

    it('uses the scale and skips the right border, with the scrollbar on the left', () => {
      // 10px borders and a 15px scrollbar on the left, everything drawn at half size
      const s = setup(
        { dirType: DirTypes.RTL },
        {
          rect: { left: 0, top: 0, width: 310, height: 310 },
          offsetWidth: 620,
          offsetHeight: 620,
          clientWidth: 585,
          clientHeight: 600,
          clientLeft: 25,
          clientTop: 10
        },
        { scale: 0.5 }
      );
      // (310 - 290) / 0.5 = 40 from the right edge, 30 after the border
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 290, 20))).toEqual({ x: 0, y: 0, cols: 1, rows: 1 });
      // (310 - 270) / 0.5 = 80 from the right edge, 70 after the border
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 270, 40))).toEqual({ x: 1, y: 1, cols: 1, rows: 1 });
    });
  });

  describe('tap on an empty cell', () => {
    it('cancels the touchend of a tap, so no click follows to call the callback again', () => {
      const s = setup();
      const point = { clientX: 2 * COL + COL / 2, clientY: ROW / 2 };
      const tap = Object.assign(new Event('touchend', { cancelable: true }), { touches: [], changedTouches: [point] });
      Object.defineProperty(tap, 'target', { value: s.el });
      Object.defineProperty(tap, 'currentTarget', { value: s.el });
      s.emptyCell.emptyCellClickCb(tap as unknown as MouseEvent);
      expect(s.callbacks.emptyCellClickCallback).toHaveBeenCalledTimes(1);
      expect(s.callbacks.emptyCellClickCallback.mock.calls[0][1]).toMatchObject({ x: 2, y: 0 });
      expect(tap.defaultPrevented).toBe(true);
    });
  });

  describe('default item bigger than a cell (#912)', () => {
    const defaults = { defaultItemCols: 6, defaultItemRows: 3 };

    it('moves the item back when it does not fit from the clicked cell to the right edge', () => {
      const s = setup(defaults);
      s.emptyCell.emptyCellClickCb(at('click', 9, 0, s));
      expect(s.callbacks.emptyCellClickCallback.mock.calls[0][1]).toEqual({ x: 6, y: 0, cols: 6, rows: 3 });
    });

    it('moves the item back when it does not fit from the cell to the bottom edge, on drop and context menu', () => {
      const s = setup(defaults);
      s.emptyCell.emptyCellDragDrop(at('drop', 2, 11, s) as DragEvent);
      expect(s.callbacks.emptyCellDropCallback.mock.calls[0][1]).toEqual({ x: 2, y: 9, cols: 6, rows: 3 });
      s.emptyCell.emptyCellContextMenuCb(at('contextmenu', 11, 11, s));
      expect(s.callbacks.emptyCellContextMenuCallback.mock.calls[0][1]).toEqual({ x: 6, y: 9, cols: 6, rows: 3 });
      s.emptyCell.emptyCellDragOver(at('dragover', 7, 10, s) as DragEvent);
      expect(s.gridster.movingItem).toEqual({ x: 6, y: 9, cols: 6, rows: 3 });
    });

    it('leaves an item that fits where it was clicked', () => {
      const s = setup(defaults);
      expect(s.emptyCell.getValidItemFromEvent(at('click', 6, 9, s))).toEqual({ x: 6, y: 9, cols: 6, rows: 3 });
      expect(s.emptyCell.getValidItemFromEvent(at('click', 3, 4, s))).toEqual({ x: 3, y: 4, cols: 6, rows: 3 });
    });

    it('still rejects a pointer that is on a cell outside the limits of the grid', () => {
      // the element is wider and taller than the 12 x 12 cells
      const s = setup(defaults, { rect: { left: 0, top: 0, width: 1000, height: 1000 } });
      expect(s.emptyCell.getValidItemFromEvent(at('click', 12, 0, s))).toBeUndefined();
      expect(s.emptyCell.getValidItemFromEvent(at('click', 0, 12, s))).toBeUndefined();
      expect(s.emptyCell.getValidItemFromEvent(at('click', 15, 15, s))).toBeUndefined();
      // column inside but row outside: the column must not be the reason to accept it
      expect(s.emptyCell.getValidItemFromEvent(at('click', 9, 13, s))).toBeUndefined();
      s.emptyCell.emptyCellClickCb(at('click', 12, 0, s));
      s.emptyCell.emptyCellDragDrop(at('drop', 0, 12, s) as DragEvent);
      expect(s.callbacks.emptyCellClickCallback).not.toHaveBeenCalled();
      expect(s.callbacks.emptyCellDropCallback).not.toHaveBeenCalled();
    });

    it('still rejects a pointer before the first cell', () => {
      const s = setup({ ...defaults, outerMargin: true, outerMarginLeft: 60, outerMarginTop: 60 });
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 30, 100))).toBeUndefined();
      expect(s.emptyCell.getValidItemFromEvent(mouse('click', 100, 30))).toBeUndefined();
    });

    it('still rejects a default item that is bigger than the grid', () => {
      const s = setup({ defaultItemCols: 13, defaultItemRows: 1 });
      expect(s.emptyCell.getValidItemFromEvent(at('click', 5, 0, s))).toBeUndefined();
    });

    it('starts a drag near the edge with the pressed cell as the anchor, not the moved item', () => {
      vi.useFakeTimers();
      const s = setup(defaults);
      s.emptyCell.emptyCellMouseDown(at('mousedown', 10, 11, s));
      // the preview is what a release right away creates: the pressed cell
      expect(s.gridster.movingItem).toEqual({ x: 10, y: 11, cols: 1, rows: 1 });
      expect(s.emptyCell.initialItem).toMatchObject({ x: 10, y: 11 });
      // dragging over the pressed cell and the next one selects only those
      s.emptyCell.emptyCellMouseMove(at('mousemove', 11, 11, s));
      expect(s.gridster.movingItem).toEqual({ x: 10, y: 11, cols: 2, rows: 1 });
      s.emptyCell.emptyCellMouseMove(at('mousemove', 8, 10, s));
      expect(s.gridster.movingItem).toEqual({ x: 8, y: 10, cols: 3, rows: 2 });
      s.emptyCell.emptyCellMouseUp(at('mouseup', 8, 10, s));
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toEqual({ x: 8, y: 10, cols: 3, rows: 2 });
      vi.runAllTimers();
    });

    it('creates the previewed item when released without moving', () => {
      vi.useFakeTimers();
      for (const options of [defaults, { minItemCols: 3, minItemRows: 2 }]) {
        const s = setup(options);
        s.emptyCell.emptyCellMouseDown(at('mousedown', 10, 11, s));
        const preview = { ...s.gridster.movingItem };
        s.emptyCell.emptyCellMouseUp(at('mouseup', 10, 11, s));
        expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toEqual(preview);
        vi.runAllTimers();
      }
    });

    it('does not slide a drag selection back over cells that were not dragged over', () => {
      const s = setup(defaults);
      const pressed = { x: 9, y: 9, cols: 1, rows: 1 };
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 11, 11, s), pressed)).toEqual({ x: 9, y: 9, cols: 3, rows: 3 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 9, 9, s), pressed)).toEqual({ x: 9, y: 9, cols: 1, rows: 1 });
    });
  });

  describe('drag with a minimum item size (#417)', () => {
    const min = { minItemCols: 3, minItemRows: 2 };
    const pressed = { x: 5, y: 5, cols: 3, rows: 2 };

    it('starts the drag with the smallest allowed item on the pressed cell', () => {
      const s = setup(min);
      s.emptyCell.emptyCellMouseDown(at('mousedown', 5, 5, s));
      expect(s.gridster.movingItem).toEqual({ x: 5, y: 5, cols: 3, rows: 2 });
      expect(s.emptyCell.initialItem).toMatchObject({ x: 5, y: 5 });
    });

    it('grows when dragging only to the right or only down', () => {
      const s = setup(min);
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 9, 5, s), pressed)).toEqual({ x: 5, y: 5, cols: 5, rows: 2 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 5, 9, s), pressed)).toEqual({ x: 5, y: 5, cols: 3, rows: 5 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 9, 9, s), pressed)).toEqual({ x: 5, y: 5, cols: 5, rows: 5 });
    });

    it('keeps the smallest item in place while the pointer is inside it', () => {
      const s = setup(min);
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 5, 5, s), pressed)).toEqual(pressed);
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 7, 6, s), pressed)).toEqual(pressed);
    });

    it('grows to the left and up without flipping to the other side of the pressed cell', () => {
      const s = setup(min);
      // one cell left: the item still covers the pressed cell and the cells it had on the right
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 4, 5, s), pressed)).toEqual({ x: 4, y: 5, cols: 4, rows: 2 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 5, 4, s), pressed)).toEqual({ x: 5, y: 4, cols: 3, rows: 3 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 2, 1, s), pressed)).toEqual({ x: 2, y: 1, cols: 6, rows: 6 });
    });

    it('never gives a negative position when dragging left and up next to the edge', () => {
      const s = setup(min);
      const corner = { x: 1, y: 0, cols: 3, rows: 2 };
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 0, 0, s), corner)).toEqual({ x: 0, y: 0, cols: 4, rows: 2 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 1, 0, s), corner)).toEqual({ x: 1, y: 0, cols: 3, rows: 2 });
    });

    it('calls the callback with the item under the pointer, not a stale one, after dragging left at the left edge', () => {
      vi.useFakeTimers();
      const s = setup(min);
      s.emptyCell.emptyCellMouseDown(at('mousedown', 1, 1, s));
      s.emptyCell.emptyCellMouseMove(at('mousemove', 0, 0, s));
      expect(s.gridster.movingItem).toEqual({ x: 0, y: 0, cols: 4, rows: 3 });
      s.emptyCell.emptyCellMouseUp(at('mouseup', 0, 0, s));
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toEqual({ x: 0, y: 0, cols: 4, rows: 3 });
      vi.runAllTimers();
    });

    it('starts a drag from the last columns and rows, with the item moved back to fit', () => {
      vi.useFakeTimers();
      const s = setup(min);
      s.emptyCell.emptyCellMouseDown(at('mousedown', 11, 11, s));
      expect(s.gridster.movingItem).toEqual({ x: 9, y: 10, cols: 3, rows: 2 });
      expect(s.emptyCell.initialItem).toMatchObject({ x: 11, y: 11 });
      // a press and release without moving creates that item
      s.emptyCell.emptyCellMouseUp(at('mouseup', 11, 11, s));
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toEqual({ x: 9, y: 10, cols: 3, rows: 2 });
      vi.runAllTimers();
    });

    it('grows from the moved back item when dragging from the last columns and rows', () => {
      const s = setup(min);
      const last = { x: 10, y: 11, cols: 3, rows: 2 };
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 11, 11, s), last)).toEqual({ x: 9, y: 10, cols: 3, rows: 2 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 9, 10, s), last)).toEqual({ x: 9, y: 10, cols: 3, rows: 2 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 7, 8, s), last)).toEqual({ x: 7, y: 8, cols: 5, rows: 4 });
    });

    it('never exceeds the limits of the grid', () => {
      const s = setup(min, { rect: { left: 0, top: 0, width: 1000, height: 1000 } });
      // the pointer is past the last column: the move is not accepted
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 13, 5, s), pressed)).toBeUndefined();
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 11, 11, s), pressed)).toEqual({ x: 5, y: 5, cols: 7, rows: 7 });
    });

    it('makes a click give an item of the minimum size, also in the last columns and rows', () => {
      const s = setup(min);
      expect(s.emptyCell.getValidItemFromEvent(at('click', 4, 4, s))).toEqual({ x: 4, y: 4, cols: 3, rows: 2 });
      expect(s.emptyCell.getValidItemFromEvent(at('click', 11, 11, s))).toEqual({ x: 9, y: 10, cols: 3, rows: 2 });
    });

    it('limits the drag to emptyCellDragMaxCols and emptyCellDragMaxRows in both directions', () => {
      const s = setup({ ...min, emptyCellDragMaxCols: 4, emptyCellDragMaxRows: 3 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 11, 11, s), pressed)).toEqual({ x: 5, y: 5, cols: 4, rows: 3 });
      // to the left and up the item keeps the cells of the smallest item and ends there
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 0, 0, s), pressed)).toEqual({ x: 4, y: 4, cols: 4, rows: 3 });
    });

    it('keeps the drag without a minimum size as it was', () => {
      const s = setup({ emptyCellDragMaxCols: 4, emptyCellDragMaxRows: 4 });
      const cell = { x: 5, y: 5, cols: 1, rows: 1 };
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 7, 6, s), cell)).toEqual({ x: 5, y: 5, cols: 3, rows: 2 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 3, 4, s), cell)).toEqual({ x: 3, y: 4, cols: 3, rows: 2 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 11, 11, s), cell)).toEqual({ x: 5, y: 5, cols: 4, rows: 4 });
      expect(s.emptyCell.getValidItemFromEvent(at('mousemove', 0, 0, s), cell)).toEqual({ x: 2, y: 2, cols: 4, rows: 4 });
    });
  });

  describe('scrollbars of the grid (#894)', () => {
    // 600px grid with a 15px vertical scrollbar on the right and a 15px horizontal one at the bottom
    const scrollbars: ElementMetrics = { clientWidth: 585, clientHeight: 585 };

    function pressed(s: Setup, clientX: number, clientY: number): boolean {
      // ends the drag a previous press started
      s.emptyCell.emptyCellDragCancel();
      const event = mouse('mousedown', clientX, clientY, s.el);
      s.emptyCell.emptyCellMouseDown(event);
      return !!s.emptyCell.initialItem;
    }

    it('does not start a drag from the vertical or the horizontal scrollbar', () => {
      const s = setup({}, scrollbars);
      expect(pressed(s, 590, 100)).toBe(false);
      expect(pressed(s, 100, 590)).toBe(false);
      expect(s.gridster.movingItem).toBeNull();
      expect(s.gridster.previewStyle).not.toHaveBeenCalled();
    });

    it('leaves the mousedown on a scrollbar to the browser', () => {
      const s = setup({}, scrollbars);
      const event = mouse('mousedown', 590, 100, s.el);
      s.emptyCell.emptyCellMouseDown(event);
      expect(event.defaultPrevented).toBe(false);
    });

    it('starts a drag next to the scrollbars', () => {
      const s = setup({}, scrollbars);
      expect(pressed(s, 580, 100)).toBe(true);
      expect(pressed(s, 100, 580)).toBe(true);
    });

    it('starts a drag anywhere when there are no scrollbars', () => {
      const s = setup();
      expect(pressed(s, 598, 100)).toBe(true);
      expect(pressed(s, 100, 598)).toBe(true);
    });

    it('does not call the click and context menu callbacks for a scrollbar', () => {
      const s = setup({}, scrollbars);
      s.emptyCell.emptyCellClickCb(mouse('click', 590, 100, s.el));
      s.emptyCell.emptyCellContextMenuCb(mouse('contextmenu', 100, 590, s.el));
      expect(s.callbacks.emptyCellClickCallback).not.toHaveBeenCalled();
      expect(s.callbacks.emptyCellContextMenuCallback).not.toHaveBeenCalled();
      s.emptyCell.emptyCellClickCb(mouse('click', 580, 100, s.el));
      expect(s.callbacks.emptyCellClickCallback).toHaveBeenCalledTimes(1);
    });

    it('finds the scrollbars of a scaled grid, whatever the scale option says', () => {
      // drawn at half size: 300 screen pixels, scrollbars in the last 7.5 screen pixels
      const metrics = { ...scrollbars, rect: { left: 100, top: 100, width: 300, height: 300 }, offsetWidth: 600, offsetHeight: 600 };
      [{ scale: 0.5 }, {}].forEach(options => {
        const s = setup({}, metrics, options);
        // 296 screen pixels from the left is 592 layout pixels: scrollbar
        expect(pressed(s, 396, 150)).toBe(false);
        expect(pressed(s, 150, 396)).toBe(false);
      });
      const s = setup({}, metrics, { scale: 0.5 });
      // 290 screen pixels is 580 layout pixels: last cell
      expect(pressed(s, 390, 150)).toBe(true);
      expect(pressed(s, 150, 390)).toBe(true);
    });

    it('finds the scrollbars of a grid that is scaled up', () => {
      const s = setup({}, { ...scrollbars, rect: { left: 0, top: 0, width: 1200, height: 1200 }, offsetWidth: 600, offsetHeight: 600 }, { scale: 2 });
      // 590 screen pixels is 295 layout pixels: a cell in the middle, not the scrollbar
      expect(pressed(s, 590, 100)).toBe(true);
      // 1180 screen pixels is 590 layout pixels: scrollbar
      expect(pressed(s, 1180, 100)).toBe(false);
    });

    it('does not take the borders of a grid without scrollbars for scrollbars', () => {
      const s = setup(
        {},
        {
          border: '10px solid black',
          offsetWidth: 620,
          offsetHeight: 620,
          clientWidth: 600,
          clientHeight: 600,
          clientLeft: 10,
          clientTop: 10,
          rect: { left: 0, top: 0, width: 620, height: 620 }
        }
      );
      // last cells, right before the right and the bottom border
      expect(pressed(s, 605, 100)).toBe(true);
      expect(pressed(s, 100, 605)).toBe(true);
      expect(s.emptyCell.initialItem).toMatchObject({ x: 1, y: 11 });
    });

    it('finds the scrollbars between the cells and the borders of a bordered grid', () => {
      // 10px borders, 15px scrollbars: cells 10..595, scrollbars 595..610, border 610..620
      const s = setup(
        {},
        {
          border: '10px solid black',
          offsetWidth: 620,
          offsetHeight: 620,
          clientWidth: 585,
          clientHeight: 585,
          clientLeft: 10,
          clientTop: 10,
          rect: { left: 0, top: 0, width: 620, height: 620 }
        }
      );
      expect(pressed(s, 590, 100)).toBe(true);
      expect(pressed(s, 600, 100)).toBe(false);
      expect(pressed(s, 100, 600)).toBe(false);
      expect(pressed(s, 100, 590)).toBe(true);
    });

    it('finds the vertical scrollbar on the left in RTL', () => {
      // clientLeft is the scrollbar, the cells are in 15..600
      const s = setup({ dirType: DirTypes.RTL }, { clientWidth: 585, clientLeft: 15 });
      expect(pressed(s, 5, 100)).toBe(false);
      expect(pressed(s, 20, 100)).toBe(true);
      // the right side has no scrollbar
      expect(pressed(s, 595, 100)).toBe(true);
    });

    it('finds the left scrollbar after the left border in RTL', () => {
      // 10px borders, scrollbar in 10..25
      const s = setup(
        { dirType: DirTypes.RTL },
        {
          border: '10px solid black',
          offsetWidth: 620,
          offsetHeight: 620,
          clientWidth: 585,
          clientHeight: 600,
          clientLeft: 25,
          clientTop: 10,
          rect: { left: 0, top: 0, width: 620, height: 620 }
        }
      );
      expect(pressed(s, 15, 100)).toBe(false);
      expect(pressed(s, 30, 100)).toBe(true);
      expect(pressed(s, 605, 100)).toBe(true);
    });

    it('does not fail on a touch without a position', () => {
      const s = setup({}, scrollbars);
      const event = new Event('touchend', { cancelable: true });
      Object.defineProperty(event, 'target', { value: s.el });
      Object.defineProperty(event, 'currentTarget', { value: s.el });
      Object.defineProperty(event, 'changedTouches', { value: [{ clientX: 25, clientY: 25 }] });
      Object.defineProperty(event, 'touches', { value: [] });
      s.emptyCell.emptyCellClickCb(event as MouseEvent);
      expect(s.callbacks.emptyCellClickCallback.mock.calls[0][1]).toEqual({ x: 0, y: 0, cols: 1, rows: 1 });
    });
  });

  describe('window listeners of a drag', () => {
    /** the listeners the drag added, by event, with the function that removes each */
    function windowListeners(s: Setup): { type: string; options: unknown; remove: ReturnType<typeof vi.fn> }[] {
      const listen = (s.gridster as unknown as { renderer: { listen: ReturnType<typeof vi.fn> } }).renderer.listen;
      return listen.mock.calls
        .map((call, i) => ({ target: call[0], type: call[1] as string, options: call[3], remove: listen.mock.results[i].value }))
        .filter(l => l.target === 'window');
    }

    it('cancels scrolling while dragging, and removes the listeners when the browser cancels the touch', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(at('mousedown', 2, 2, s));
      const listeners = windowListeners(s);
      expect(listeners.find(l => l.type === 'touchmove')!.options).toEqual({ passive: false });
      expect(listeners.map(l => l.type)).toContain('touchcancel');

      s.emptyCell.emptyCellDragCancel();
      expect(listeners.every(l => l.remove.mock.calls.length === 1)).toBe(true);
      expect(s.gridster.movingItem).toBeNull();
      expect(s.callbacks.emptyCellDragCallback).not.toHaveBeenCalled();
    });

    /** a touch event of one finger, at the middle of a cell */
    /** @param others fingers already on the screen */
    function touch(s: Setup, identifier: number, col: number, row: number, ended = false, others: Touch[] = []): TouchEvent {
      const point = { identifier, clientX: col * COL + COL / 2, clientY: row * ROW + ROW / 2 };
      return {
        cancelable: true,
        preventDefault: () => undefined,
        stopPropagation: () => undefined,
        target: s.el,
        currentTarget: s.el,
        touches: ended ? others : [...others, point],
        changedTouches: [point]
      } as unknown as TouchEvent;
    }

    it('ends a touch drag only when its own finger lifts', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(touch(s, 1, 2, 2) as unknown as MouseEvent);
      // a second finger comes and goes
      s.emptyCell.emptyCellMouseDown(touch(s, 2, 6, 6, false, [{ identifier: 1, clientX: 125, clientY: 125 } as Touch]) as unknown as MouseEvent);
      s.emptyCell.emptyCellTouchEnd(touch(s, 2, 6, 6, true, [{ identifier: 1, clientX: 125, clientY: 125 } as Touch]));
      s.emptyCell.emptyCellTouchCancel(touch(s, 2, 6, 6, true, [{ identifier: 1, clientX: 125, clientY: 125 } as Touch]));
      expect(s.callbacks.emptyCellDragCallback).not.toHaveBeenCalled();

      s.emptyCell.emptyCellTouchEnd(touch(s, 1, 3, 2, true));
      expect(s.callbacks.emptyCellDragCallback).toHaveBeenCalledTimes(1);
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toMatchObject({ x: 2, y: 2, cols: 2, rows: 1 });
    });

    it('starts a touch drag at the finger that touched, not one already on the screen', () => {
      const s = setup();
      const event = touch(s, 2, 4, 4);
      Object.assign(event, { touches: [{ identifier: 1, clientX: 25, clientY: 25 }, ...Array.from(event.changedTouches)] });
      s.emptyCell.emptyCellMouseDown(event as unknown as MouseEvent);
      expect(s.emptyCell.initialItem).toMatchObject({ x: 4, y: 4 });
    });

    it('starts a new touch drag when the finger of the last one is not on the screen anymore', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(touch(s, 1, 2, 2) as unknown as MouseEvent);
      // its touchend never reached the window
      s.emptyCell.emptyCellMouseDown(touch(s, 2, 6, 6) as unknown as MouseEvent);
      s.emptyCell.emptyCellTouchEnd(touch(s, 2, 7, 6, true));
      expect(s.callbacks.emptyCellDragCallback).toHaveBeenCalledTimes(1);
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toMatchObject({ x: 6, y: 6, cols: 2 });
    });

    it('keeps a mouse drag when another button is pressed', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(at('mousedown', 2, 2, s));
      const other = new MouseEvent('mousedown', { clientX: 300, clientY: 300, buttons: 3, bubbles: true, cancelable: true });
      Object.defineProperty(other, 'target', { value: s.el });
      Object.defineProperty(other, 'currentTarget', { value: s.el });
      s.emptyCell.emptyCellMouseDown(other);
      s.emptyCell.emptyCellMouseUp(at('mouseup', 3, 2, s));
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toMatchObject({ x: 2, y: 2, cols: 2 });
    });

    it('does not let the mouse move, end or restart a touch drag', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(touch(s, 1, 2, 2) as unknown as MouseEvent);
      s.emptyCell.emptyCellMouseMove(at('mousemove', 8, 8, s));
      s.emptyCell.emptyCellMouseUp(at('mouseup', 8, 8, s));
      expect(s.callbacks.emptyCellDragCallback).not.toHaveBeenCalled();
      s.emptyCell.emptyCellMouseDown(at('mousedown', 6, 6, s));
      s.emptyCell.emptyCellTouchEnd(touch(s, 1, 2, 2, true));
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toMatchObject({ x: 2, y: 2 });
    });

    it('does not start a second drag for a second finger', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(touch(s, 1, 2, 2) as unknown as MouseEvent);
      s.emptyCell.emptyCellMouseDown(touch(s, 2, 6, 6, false, [{ identifier: 1, clientX: 125, clientY: 125 } as Touch]) as unknown as MouseEvent);
      expect(windowListeners(s).filter(l => l.type === 'touchmove')).toHaveLength(1);

      s.emptyCell.emptyCellTouchEnd(touch(s, 1, 3, 2, true));
      expect(s.callbacks.emptyCellDragCallback).toHaveBeenCalledTimes(1);
      expect(windowListeners(s).every(l => l.remove.mock.calls.length === 1)).toBe(true);
    });

    it('starts a new drag on a mouse press after a release the window did not get', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(at('mousedown', 2, 2, s));
      const first = windowListeners(s);
      s.emptyCell.emptyCellMouseDown(at('mousedown', 6, 6, s));
      expect(first.every(l => l.remove.mock.calls.length === 1)).toBe(true);

      s.emptyCell.emptyCellMouseUp(at('mouseup', 7, 6, s));
      expect(s.callbacks.emptyCellDragCallback).toHaveBeenCalledTimes(1);
      expect(s.callbacks.emptyCellDragCallback.mock.calls[0][1]).toMatchObject({ x: 6, y: 6, cols: 2, rows: 1 });
    });

    it('cancels the drag when the window loses focus', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(at('mousedown', 2, 2, s));
      expect(windowListeners(s).map(l => l.type)).toContain('blur');
    });

    it('removes the listeners when the grid is destroyed during a drag', () => {
      const s = setup();
      s.emptyCell.emptyCellMouseDown(at('mousedown', 2, 2, s));
      const listeners = windowListeners(s);
      s.emptyCell.destroy();
      expect(listeners.every(l => l.remove.mock.calls.length === 1)).toBe(true);
    });
  });
});
