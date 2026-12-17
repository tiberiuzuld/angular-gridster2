import { Component, NO_ERRORS_SCHEMA, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';
import { GridsterPreview } from '../gridsterPreview';

describe('gridster position helpers', () => {
  let fixture: ComponentFixture<Gridster>;
  let gridsterComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
      imports: [Gridster, GridsterPreview],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(Gridster);
    gridsterComponent = fixture.componentInstance;
    gridsterComponent.options = signal({
      maxCols: 3,
      maxRows: 2
    });

    await fixture.whenStable();

    gridsterComponent.curColWidth = 100;
    gridsterComponent.curRowHeight = 100;
  });

  it('should clamp pixel positions to the configured grid bounds', () => {
    expect(gridsterComponent.pixelsToPositionX(260, Math.round)).toBe(2);
    expect(gridsterComponent.pixelsToPositionY(160, Math.round)).toBe(1);
  });

  it('should allow unlimited pixel positions when noLimit is true', () => {
    expect(gridsterComponent.pixelsToPositionX(260, Math.round, true)).toBe(3);
    expect(gridsterComponent.pixelsToPositionY(160, Math.round, true)).toBe(2);
  });
});

describe('gridster component', () => {
  let fixture: ComponentFixture<Gridster>;
  let gridsterComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
      imports: [Gridster, GridsterItem, GridsterPreview],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();

    fixture = TestBed.createComponent(Gridster);
    gridsterComponent = fixture.componentInstance;
  });

  it('excludes the unused outer margin from fixed grid size', async () => {
    fixture.componentRef.setInput('options', {
      gridType: 'fixed',
      setGridSize: true,
      outerMargin: false,
      minCols: 2,
      minRows: 2,
      fixedColWidth: 100,
      fixedRowHeight: 100,
      mobileBreakpoint: 0,
      margin: 10
    });
    fixture.detectChanges();

    await fixture.whenStable();

    gridsterComponent.api.calculateLayout();

    expect(gridsterComponent.el.style.width).toBe('210px');
    expect(gridsterComponent.el.style.height).toBe('210px');
  });

  it('sizes a grid that sets its own size with its custom outer margins', async () => {
    fixture.componentRef.setInput('options', {
      gridType: 'fixed',
      setGridSize: true,
      outerMargin: true,
      outerMarginLeft: 30,
      outerMarginRight: 5,
      outerMarginTop: 0,
      outerMarginBottom: 40,
      minCols: 2,
      minRows: 2,
      fixedColWidth: 100,
      fixedRowHeight: 100,
      mobileBreakpoint: 0,
      margin: 10
    });
    fixture.detectChanges();
    await fixture.whenStable();

    // two 110px cells less the trailing margin: 210px, plus the outer margins of each side
    expect(gridsterComponent.el.style.width).toBe('245px');
    expect(gridsterComponent.el.style.height).toBe('250px');
  });

  it('does not grow verticalFixed grid width on repeated layout', async () => {
    Object.defineProperty(gridsterComponent.el, 'offsetWidth', {
      configurable: true,
      get: () => Number.parseFloat(gridsterComponent.el.style.width) || 300
    });

    fixture.componentRef.setInput('options', {
      gridType: 'verticalFixed',
      setGridSize: true,
      outerMargin: false,
      minCols: 2,
      minRows: 2,
      fixedRowHeight: 100,
      mobileBreakpoint: 0,
      margin: 10
    });
    fixture.detectChanges();

    await fixture.whenStable();

    gridsterComponent.api.calculateLayout();
    gridsterComponent.api.calculateLayout();

    expect(gridsterComponent.el.style.width).toBe('300px');
  });

  it('settles after one layout when a grid that sets its own size has a border', async () => {
    const el = gridsterComponent.el as HTMLElement;
    // without an explicit size the element is as wide as its parent and has no height
    const size = (style: string, natural: number) => ({
      configurable: true,
      get: () => Number.parseFloat(style ? el.style.getPropertyValue(style) : '') || natural
    });
    Object.defineProperty(el, 'offsetWidth', size('width', 1900));
    // a 1px border: the client size is always 2px smaller than the offset size
    const inner = (property: 'offsetWidth' | 'offsetHeight') => ({ configurable: true, get: () => el[property] - 2 });
    Object.defineProperty(el, 'clientWidth', inner('offsetWidth'));
    Object.defineProperty(el, 'offsetHeight', size('height', 20));
    Object.defineProperty(el, 'clientHeight', inner('offsetHeight'));

    fixture.componentRef.setInput('options', {
      gridType: 'fixed',
      setGridSize: true,
      fixedColWidth: 100,
      fixedRowHeight: 100,
      minCols: 4,
      maxCols: 4,
      minRows: 4,
      maxRows: 10,
      mobileBreakpoint: 0,
      margin: 10
    });
    fixture.detectChanges();
    const onResize = vi.spyOn(gridsterComponent, 'onResize');
    await fixture.whenStable();

    // the size check runs 100ms after every layout; it used to compare the client size with the
    // stored offset size, see a change every time, and lay out again without end
    await new Promise(resolve => setTimeout(resolve, 350));

    expect(el.style.width).toBe('450px');
    expect(onResize).not.toHaveBeenCalled();
  });

  it('does not render grid lines for a grid that never shows them (#483)', async () => {
    const lines = async (displayGrid: string): Promise<number> => {
      fixture.componentRef.setInput('options', { gridType: 'fixed', fixedColWidth: 10, fixedRowHeight: 10, minCols: 3, minRows: 2, displayGrid });
      fixture.detectChanges();
      await fixture.whenStable();
      gridsterComponent.api.calculateLayout();
      fixture.detectChanges();
      return (gridsterComponent.el as HTMLElement).querySelectorAll('.gridster-column, .gridster-row').length;
    };
    expect(await lines('always')).toBeGreaterThan(0);
    expect(await lines('none')).toBe(0);
    expect(await lines('onDrag&Resize')).toBeGreaterThan(0);
  });

  it('does not draw grid lines past maxCols and maxRows', async () => {
    const el = gridsterComponent.el as HTMLElement;
    for (const property of ['offsetWidth', 'clientWidth', 'offsetHeight', 'clientHeight']) {
      Object.defineProperty(el, property, { configurable: true, get: () => 1000 });
    }

    fixture.componentRef.setInput('options', {
      gridType: 'fixed',
      fixedColWidth: 10,
      fixedRowHeight: 10,
      minCols: 5,
      maxCols: 5,
      minRows: 3,
      maxRows: 8,
      mobileBreakpoint: 0,
      margin: 0
    });
    fixture.detectChanges();
    await fixture.whenStable();
    gridsterComponent.api.calculateLayout();

    // the element has room for 100 lines each way
    expect(gridsterComponent.gridColumns.length).toBe(5);
    expect(gridsterComponent.gridRows.length).toBe(8);
  });

  describe('size limits of loaded items', () => {
    /** what the grid calls on its items when it lays out */
    const layoutStubs = () => ({ setSize: vi.fn(), drag: { toggle: vi.fn() }, resize: { toggle: vi.fn() }, keyboard: { toggle: vi.fn() } });

    function add(config: Record<string, unknown>, options: Record<string, unknown> = {}) {
      gridsterComponent.grid.length = 0;
      fixture.componentRef.setInput('options', { minItemCols: 2, maxItemCols: 4, minItemRows: 1, maxItemRows: 3, ...options });
      fixture.detectChanges();
      const item = { x: 0, y: 0, cols: 1, rows: 1, ...config };
      const $item = { ...item };
      const itemComponent = { item: () => item, $item: () => $item, itemChanged: vi.fn(), notPlaced: false, ...layoutStubs() };

      gridsterComponent.addItem(itemComponent);
      return { item, $item, itemComponent };
    }

    it('brings a saved size inside the grid limits and reports the change', () => {
      const { item, $item, itemComponent } = add({ cols: 1, rows: 9 });

      expect([$item.cols, $item.rows]).toEqual([2, 3]);
      expect([item.cols, item.rows]).toEqual([2, 3]);
      expect([$item.x, $item.y]).toEqual([0, 0]);
      expect(itemComponent.itemChanged).toHaveBeenCalledOnce();
      expect(itemComponent.notPlaced).toBe(false);
    });

    it('prefers the limits set on the item, also a limit of 0', () => {
      expect(add({ cols: 1, minItemCols: 3 }).$item.cols).toBe(3);
      expect(add({ cols: 9, maxItemCols: 6 }).$item.cols).toBe(6);
      // the grid minimum is 2, but the item allows 1 column: the size is valid and stays
      const explicitZero = add({ cols: 1, minItemCols: 0 });
      expect(explicitZero.$item.cols).toBe(1);
      expect(explicitZero.itemComponent.itemChanged).not.toHaveBeenCalled();
    });

    it('leaves a limit that is not a number alone', () => {
      expect(add({ cols: 9, maxItemCols: null }).$item.cols).toBe(9);
    });

    it('leaves alone what it cannot fix', () => {
      // -1 asks for the default size
      expect(add({ x: -1, y: -1, cols: -1, rows: -1 }, { defaultItemCols: 3, defaultItemRows: 2 }).$item.cols).toBe(3);
      // a minimum above the maximum has no valid size
      expect(add({ cols: 1, minItemCols: 6 }).$item.cols).toBe(1);
      // the limited size would break the area limit instead
      expect(add({ cols: 1, rows: 1 }, { maxItemArea: 1 }).$item.cols).toBe(1);
      // a size inside the limits is not touched
      const untouched = add({ cols: 3, rows: 2 });
      expect(untouched.itemComponent.itemChanged).not.toHaveBeenCalled();
    });

    it('names the item it could not place in the warning', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      fixture.componentRef.setInput('options', { maxCols: 1, maxRows: 1, minCols: 1, minRows: 1 });
      fixture.detectChanges();
      const first = { x: 0, y: 0, cols: 1, rows: 1 };
      const second = { x: 0, y: 0, cols: 1, rows: 1 };
      for (const item of [first, second]) {
        const $item = { ...item };
        gridsterComponent.addItem({ item: () => item, $item: () => $item, itemChanged: vi.fn(), notPlaced: false, ...layoutStubs() });
      }

      expect(warn).toHaveBeenCalled();
      for (const [message] of warn.mock.calls) {
        expect(message).toContain('\n{"cols":1,"rows":1,"x":0,"y":0}');
      }
      warn.mockRestore();
    });

    it('does not write to a read-only item', () => {
      const item = Object.freeze({ x: 0, y: 0, cols: 1, rows: 1 });
      const $item = { ...item };
      const itemComponent = { item: () => item, $item: () => $item, itemChanged: vi.fn(), notPlaced: false, ...layoutStubs() };
      fixture.componentRef.setInput('options', { minItemCols: 2, disableAutoPositionOnConflict: true, disableWarnings: true });
      fixture.detectChanges();

      expect(() => gridsterComponent.addItem(itemComponent)).not.toThrow();
      expect(gridsterComponent.grid).toContain(itemComponent);
    });
  });
});

describe('size of the grid element', () => {
  let observers: { callback: () => void; observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[];
  let width: number;
  let fixture: ComponentFixture<Gridster>;
  let gridsterComponent;

  beforeEach(async () => {
    observers = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
        constructor(public callback: () => void) {
          observers.push(this);
        }
      }
    );
    await TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
      imports: [Gridster, GridsterItem, GridsterPreview],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();
    fixture = TestBed.createComponent(Gridster);
    gridsterComponent = fixture.componentInstance;
    const el = gridsterComponent.el as HTMLElement;
    width = 0;
    for (const property of ['offsetWidth', 'clientWidth']) {
      Object.defineProperty(el, property, { configurable: true, get: () => width });
    }
    for (const property of ['offsetHeight', 'clientHeight']) {
      Object.defineProperty(el, property, { configurable: true, get: () => 400 });
    }
  });

  afterEach(() => vi.unstubAllGlobals());

  const settle = () => new Promise(resolve => setTimeout(resolve, 150));

  it('lays out again when a hidden grid becomes visible without a window resize', async () => {
    // created in a hidden tab: no width, so nothing can be laid out
    fixture.componentRef.setInput('options', { gridType: 'fit', minCols: 4, maxCols: 4, margin: 10, mobileBreakpoint: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(observers[0].observe).toHaveBeenCalledWith(gridsterComponent.el);
    expect(gridsterComponent.curWidth).toBe(0);

    width = 830;
    observers[0].callback();
    await settle();

    expect(gridsterComponent.curWidth).toBe(830);
    expect(gridsterComponent.curColWidth).toBe(205);
  });

  it('does not lay out again when the size it is told about is the one it already has', async () => {
    width = 830;
    fixture.componentRef.setInput('options', { gridType: 'fit', minCols: 4, maxCols: 4, margin: 10, mobileBreakpoint: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    await settle();
    const onResize = vi.spyOn(gridsterComponent, 'onResize');

    // an observer reports the current size once when it starts observing
    observers[0].callback();
    await settle();

    expect(onResize).not.toHaveBeenCalled();
  });

  it('does not watch the element with disableWindowResize, and stops when it is switched on', async () => {
    fixture.componentRef.setInput('options', { disableWindowResize: true });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(observers).toHaveLength(0);

    fixture.componentRef.setInput('options', { disableWindowResize: false });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(observers).toHaveLength(1);

    fixture.componentRef.setInput('options', { disableWindowResize: true });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(observers[0].disconnect).toHaveBeenCalledOnce();
  });

  it('waits for a drag or resize to end before it lays out for a new size', async () => {
    width = 830;
    fixture.componentRef.setInput('options', { gridType: 'fit', minCols: 4, maxCols: 4, margin: 10, mobileBreakpoint: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    await settle();
    const onResize = vi.spyOn(gridsterComponent, 'onResize');

    gridsterComponent.dragInProgress = true;
    const checks = vi.spyOn(gridsterComponent.resize$, 'next');
    width = 600;
    observers[0].callback();
    await settle();
    await settle();
    expect(onResize).not.toHaveBeenCalled();
    // it waits for the end of the drag instead of checking again every 100ms
    expect(checks).toHaveBeenCalledOnce();

    gridsterComponent.dragInProgress = false;
    await settle();
    expect(onResize).toHaveBeenCalledOnce();
    expect(gridsterComponent.curWidth).toBe(600);
  });

  it('does not lay out a fit grid that collapsed to its outer margins', async () => {
    width = 830;
    let height = 400;
    for (const property of ['offsetHeight', 'clientHeight']) {
      Object.defineProperty(gridsterComponent.el, property, { configurable: true, get: () => height });
    }
    fixture.componentRef.setInput('options', { gridType: 'fit', minCols: 4, maxCols: 4, margin: 10, mobileBreakpoint: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    await settle();
    const onResize = vi.spyOn(gridsterComponent, 'onResize');

    // a collapsed container leaves the grid only as high as its 10px outer margins
    height = 20;
    observers[0].callback();
    await settle();
    expect(onResize).not.toHaveBeenCalled();

    height = 400;
    width = 600;
    observers[0].callback();
    await settle();
    expect(onResize).toHaveBeenCalledOnce();
  });

  it('still follows the width of a grid with no height whose rows do not depend on it', async () => {
    width = 830;
    for (const property of ['offsetHeight', 'clientHeight']) {
      Object.defineProperty(gridsterComponent.el, property, { configurable: true, get: () => 0 });
    }
    fixture.componentRef.setInput('options', { gridType: 'scrollVertical', minCols: 4, maxCols: 4, margin: 10, mobileBreakpoint: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    await settle();

    width = 600;
    observers[0].callback();
    await settle();

    expect(gridsterComponent.curWidth).toBe(600);
  });

  it('checks the size without computed styles, as on the server', async () => {
    width = 830;
    fixture.componentRef.setInput('options', { gridType: 'fit', minCols: 4, maxCols: 4, margin: 10, mobileBreakpoint: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    await settle();
    // server rendering has no getComputedStyle
    vi.stubGlobal('getComputedStyle', undefined);

    width = 600;
    observers[0].callback();
    await settle();

    expect(gridsterComponent.curWidth).toBe(600);
  });

  describe('a scrollbar that comes and goes with the layout (#669, #899)', () => {
    beforeEach(async () => {
      // the element keeps its size: a scrollbar takes its width from the inside
      Object.defineProperty(gridsterComponent.el, 'offsetWidth', { configurable: true, get: () => 830 });
      // the content overflows the 400px of the element whenever a scrollbar shows
      Object.defineProperty(gridsterComponent.el, 'scrollHeight', { configurable: true, get: () => (width < 830 ? 415 : 400) });
      width = 830;
      fixture.componentRef.setInput('options', {
        gridType: 'scrollVertical',
        minCols: 4,
        maxCols: 4,
        minRows: 4,
        margin: 10,
        mobileBreakpoint: 0
      });
      fixture.detectChanges();
      await fixture.whenStable();
      await settle();
    });

    /** the element reports a new width, as when a layout shows or hides its scrollbar */
    const sizeTo = async (next: number) => {
      width = next;
      observers[0].callback();
      await settle();
    };
    /** the layout for 830 shows a scrollbar, the one for 815 hides it again */
    const bounce = async () => {
      await sizeTo(815);
      await sizeTo(830);
      await sizeTo(815);
    };
    const gutter = () => (gridsterComponent.el as HTMLElement).style.getPropertyValue('scrollbar-gutter');
    /** an item that makes the grid 10 rows high */
    const tallItem = () => ({
      notPlaced: false,
      $item: () => ({ x: 0, y: 0, cols: 1, rows: 10 }),
      setSize: vi.fn(),
      drag: { toggle: vi.fn() },
      resize: { toggle: vi.fn() },
      keyboard: { toggle: vi.fn() }
    });

    it('keeps the space of the scrollbar, so the grid stays at the smaller width', async () => {
      await sizeTo(815);
      await sizeTo(830);
      expect(gutter()).toBe('');

      await sizeTo(815);

      expect(gutter()).toBe('stable');
      expect(gridsterComponent.curWidth).toBe(815);
      expect(gridsterComponent.curColWidth).toBe((815 - 10) / 4);
    });

    it('follows a container that is made smaller and larger again quickly', async () => {
      // a side panel opened and closed twice: the element itself changes size, no scrollbar involved
      Object.defineProperty(gridsterComponent.el, 'offsetWidth', { configurable: true, get: () => width });
      await sizeTo(600);
      await sizeTo(830);
      await sizeTo(600);
      await sizeTo(830);

      expect(gutter()).toBe('');
      expect(gridsterComponent.curWidth).toBe(830);
    });

    it('follows a container that keeps a scrollbar and changes by the width of one', async () => {
      // a grid that always shows its 15px scrollbar, in a container that loses and gets back 15px
      Object.defineProperty(gridsterComponent.el, 'offsetWidth', { configurable: true, get: () => width + 15 });
      await sizeTo(815);
      await sizeTo(800);
      await sizeTo(815);
      await sizeTo(800);
      await sizeTo(815);

      expect(gutter()).toBe('');
      expect(gridsterComponent.curWidth).toBe(815);
    });

    it('does not keep space for a scrollbar when the content does not overflow', async () => {
      // a border or padding that comes and goes takes the width, not a scrollbar
      Object.defineProperty(gridsterComponent.el, 'scrollHeight', { configurable: true, get: () => 400 });
      await bounce();

      expect(gutter()).toBe('');
      expect(gridsterComponent.curWidth).toBe(815);
    });

    it('lets go of the space once the number of rows changes, and lays out again', async () => {
      await bounce();

      gridsterComponent.grid = [tallItem()];
      gridsterComponent.calculateLayout();
      // this layout keeps the space, so its width, cells and mode go together
      expect(gutter()).toBe('stable');
      expect(gridsterComponent.rows).toBe(10);
      expect(gridsterComponent.curWidth).toBe(815);
      expect(gridsterComponent.curColWidth).toBe((815 - 10) / 4);

      // the next layout lets go of it: the element is then as wide as it is
      width = 830;
      await settle();
      expect(gutter()).toBe('');
      expect(gridsterComponent.curWidth).toBe(830);
      expect(gridsterComponent.curColWidth).toBe((830 - 10) / 4);
      gridsterComponent.grid = [];
    });

    it('keeps the space while an item is dragged, even when it adds rows', async () => {
      await bounce();

      gridsterComponent.dragInProgress = true;
      gridsterComponent.grid = [tallItem()];
      gridsterComponent.calculateLayout();
      expect(gutter()).toBe('stable');
      expect(gridsterComponent.curWidth).toBe(815);

      gridsterComponent.dragInProgress = false;
      gridsterComponent.calculateLayout();
      await settle();
      expect(gutter()).toBe('');
      gridsterComponent.grid = [];
    });

    it('keeps the space through a drag that starts before the layout which lets go of it', async () => {
      await bounce();
      gridsterComponent.grid = [tallItem()];
      gridsterComponent.calculateLayout();

      gridsterComponent.dragInProgress = true;
      await settle();
      expect(gutter()).toBe('stable');
      expect(gridsterComponent.curWidth).toBe(815);

      // a drag that ends without a layout of its own, as one dropped where it started: the stop handlers
      // update the grid at once, with the space still kept
      gridsterComponent.dragInProgress = false;
      gridsterComponent.updateGrid();
      expect(gridsterComponent.curWidth).toBe(815);

      // the size check after it lets go of the space, and lays out for the width without it
      width = 830;
      await settle();
      expect(gutter()).toBe('');
      expect(gridsterComponent.curColWidth).toBe((830 - 10) / 4);
      expect(gridsterComponent.curWidth).toBe(830);
      gridsterComponent.grid = [];
    });

    it('lets go of the space when the element changes size', async () => {
      await bounce();

      Object.defineProperty(gridsterComponent.el, 'offsetWidth', { configurable: true, get: () => 1000 });
      // the window listener lays out at once
      width = 1000;
      gridsterComponent.onResize();
      await settle();

      expect(gutter()).toBe('');
      expect(gridsterComponent.curWidth).toBe(1000);
    });

    it('keeps the space when the api asks to measure again, or options change, with the same content', async () => {
      await bounce();

      gridsterComponent.api.resize();
      await settle();
      expect(gutter()).toBe('stable');

      // dragging turned off: the content stays as it is
      fixture.componentRef.setInput('options', {
        gridType: 'scrollVertical',
        minCols: 4,
        maxCols: 4,
        minRows: 4,
        margin: 10,
        mobileBreakpoint: 0,
        draggable: { enabled: false }
      });
      fixture.detectChanges();
      await fixture.whenStable();
      await settle();
      expect(gutter()).toBe('stable');
      expect(gridsterComponent.curWidth).toBe(815);
    });

    it('does not keep the space in the mobile layout, and lets go of it there', async () => {
      await bounce();
      expect(gutter()).toBe('stable');

      fixture.componentRef.setInput('options', {
        gridType: 'scrollVertical',
        minCols: 4,
        maxCols: 4,
        minRows: 4,
        margin: 10,
        mobileBreakpoint: 2000
      });
      fixture.detectChanges();
      await fixture.whenStable();
      await settle();
      expect(gridsterComponent.mobile).toBe(true);
      expect(gutter()).toBe('');

      await sizeTo(830);
      await bounce();
      expect(gutter()).toBe('');
    });

    it('keeps the space again at once when the scrollbar comes back after it let go', async () => {
      await bounce();
      gridsterComponent.grid = [tallItem()];
      gridsterComponent.calculateLayout();
      // the release layout grows to 830, where the scrollbar shows again
      width = 830;
      await settle();
      expect(gutter()).toBe('');

      await sizeTo(815);

      expect(gutter()).toBe('stable');
      gridsterComponent.grid = [];
    });

    it('leaves a scrollbar-gutter of the app alone', async () => {
      (gridsterComponent.el as HTMLElement).style.setProperty('scrollbar-gutter', 'stable both-edges');
      await bounce();

      expect(gutter()).toBe('stable both-edges');
    });

    it('lets go of the space with options that change the content', async () => {
      await bounce();

      fixture.componentRef.setInput('options', { gridType: 'scrollVertical', minCols: 4, maxCols: 4, minRows: 4, margin: 5, mobileBreakpoint: 0 });
      fixture.detectChanges();
      await fixture.whenStable();
      await settle();
      expect(gutter()).toBe('');

      // rows without their margin
      await sizeTo(830);
      await bounce();
      expect(gutter()).toBe('stable');
      fixture.componentRef.setInput('options', {
        gridType: 'scrollVertical',
        minCols: 4,
        maxCols: 4,
        minRows: 4,
        margin: 5,
        mobileBreakpoint: 0,
        ignoreMarginInRow: true
      });
      fixture.detectChanges();
      await fixture.whenStable();
      await settle();
      expect(gutter()).toBe('');
    });
  });

  it('stops watching when the grid is destroyed', async () => {
    fixture.componentRef.setInput('options', {});
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.destroy();
    expect(observers[0].disconnect).toHaveBeenCalledOnce();
  });
});

describe('gridster initCallback', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
      imports: [Gridster, GridsterPreview],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();
  });

  it('runs once before the first layout, so options changed there still apply to it', async () => {
    const fixture = TestBed.createComponent(Gridster);
    const initCallback = vi.fn((gridster: Gridster) => {
      gridster.options().minCols = 7;
    });
    fixture.componentRef.setInput('options', { gridType: 'fit', minCols: 2, initCallback });
    await fixture.whenStable();
    fixture.componentInstance.calculateLayout();

    expect(initCallback).toHaveBeenCalledOnce();
    expect(initCallback).toHaveBeenCalledWith(fixture.componentInstance, fixture.componentInstance.api);
    expect(fixture.componentInstance.columns).toBe(7);
  });
});

describe('gridster size during a drag', () => {
  it('does not shrink while an item is dragged or resized, and shrinks when it ends (#794)', async () => {
    await TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
      imports: [Gridster, GridsterPreview],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();
    const fixture = TestBed.createComponent(Gridster);
    fixture.componentRef.setInput('options', { gridType: 'scrollVertical', minRows: 2, minCols: 2 });
    await fixture.whenStable();
    const gridster = fixture.componentInstance;
    const position = { x: 0, y: 8, cols: 1, rows: 2 };
    gridster.grid.push({ notPlaced: false, $item: () => position } as never);
    gridster.setGridDimensions();
    expect(gridster.rows).toBe(10);

    gridster.dragInProgress = true;
    position.y = 3;
    gridster.setGridDimensions();
    expect(gridster.rows).toBe(10);
    position.y = 12;
    gridster.setGridDimensions();
    expect(gridster.rows).toBe(14);
    // rows added during the drag stay until it ends
    position.y = 5;
    gridster.setGridDimensions();
    expect(gridster.rows).toBe(14);

    gridster.dragInProgress = false;
    position.y = 3;
    gridster.setGridDimensions();
    expect(gridster.rows).toBe(5);
  });

  it('shrinks during a drag along the axes the grid does not scroll', async () => {
    await TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
      imports: [Gridster, GridsterPreview],
      schemas: [NO_ERRORS_SCHEMA]
    }).compileComponents();
    const fixture = TestBed.createComponent(Gridster);
    fixture.componentRef.setInput('options', { gridType: 'fit', minRows: 2, minCols: 2 });
    await fixture.whenStable();
    const gridster = fixture.componentInstance;
    const position = { x: 0, y: 8, cols: 1, rows: 2 };
    gridster.grid.push({ notPlaced: false, $item: () => position } as never);
    gridster.setGridDimensions();

    gridster.dragInProgress = true;
    position.y = 3;
    gridster.setGridDimensions();
    expect(gridster.rows).toBe(5);
    gridster.dragInProgress = false;
  });
});

describe('items of a new layout', () => {
  @Component({
    template: `<gridster [options]="options">
      @for (item of dashboard(); track item.id) {
        <gridster-item [item]="item"></gridster-item>
      }
    </gridster>`,
    imports: [Gridster, GridsterItem]
  })
  class Layouts {
    options: GridsterConfig = { gridType: 'fixed', fixedColWidth: 100, fixedRowHeight: 100, minCols: 2, maxCols: 2, minRows: 2, maxRows: 2 };
    dashboard = signal<GridsterItemConfig[]>([]);
  }

  async function show(fixture: ComponentFixture<Layouts>, items: number[][]): Promise<string[]> {
    fixture.componentInstance.dashboard.set(items.map(([id, x, y, cols = 1]) => ({ id, x, y, cols, rows: 1 })));
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.debugElement
      .queryAll(By.directive(GridsterItem))
      .map(d => d.componentInstance as GridsterItem)
      .map(c => `${c.item().id}:${c.$item().x},${c.$item().y}`)
      .sort();
  }

  it('places new items in their places when an item they would overlap moves away in the same update (#702)', async () => {
    await TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] }).compileComponents();
    const fixture = TestBed.createComponent(Layouts);
    const all = [
      [1, 0, 0],
      [2, 1, 0],
      [3, 0, 1],
      [4, 1, 1]
    ];
    await show(fixture, all);
    // item 3 moves to the top left, and back to its place when the others come back
    expect(await show(fixture, [[3, 0, 0]])).toEqual(['3:0,0']);
    expect(await show(fixture, all)).toEqual(['1:0,0', '2:1,0', '3:0,1', '4:1,1']);
  });

  it('puts every new item on its place when another new item first took it around an old position', async () => {
    await TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] }).compileComponents();
    const fixture = TestBed.createComponent(Layouts);
    await show(fixture, [
      [5, 0, 0],
      [6, 1, 0]
    ]);
    expect(
      await show(fixture, [
        [1, 0, 0],
        [5, 1, 1],
        [2, 1, 0],
        [6, 0, 1]
      ])
    ).toEqual(['1:0,0', '2:1,0', '5:1,1', '6:0,1']);
  });

  it('places a new item that had no room when other items make room in the same update', async () => {
    await TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] }).compileComponents();
    const fixture = TestBed.createComponent(Layouts);
    await show(fixture, [
      [1, 0, 0, 2],
      [2, 0, 1, 2]
    ]);
    // the place it asks for stays taken, but item 1 leaves room next to it
    expect(
      await show(fixture, [
        [3, 1, 0],
        [1, 1, 0],
        [2, 0, 1, 2]
      ])
    ).toEqual(['1:1,0', '2:0,1', '3:0,0']);
  });

  it('places a new item with no position when the same update makes room, even when conflicts are not moved', async () => {
    await TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] }).compileComponents();
    const fixture = TestBed.createComponent(Layouts);
    fixture.componentInstance.options = { ...fixture.componentInstance.options, disableAutoPositionOnConflict: true, disableWarnings: true };
    await show(fixture, [
      [1, 0, 0, 2],
      [2, 0, 1, 2]
    ]);
    expect(
      await show(fixture, [
        [3, -1, -1],
        [1, 0, 0],
        [2, 0, 1, 2]
      ])
    ).toEqual(['1:0,0', '2:0,1', '3:1,0']);
  });

  it('tells the app of a new place once the grid holds all its items again', async () => {
    await TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] }).compileComponents();
    const fixture = TestBed.createComponent(Layouts);
    const sizes: number[] = [];
    let grid: Gridster | undefined;
    fixture.componentInstance.options = {
      ...fixture.componentInstance.options,
      initCallback: g => (grid = g),
      // the moves of the recheck: items 1 and 2 back on the places they asked for
      itemChangeCallback: item => {
        if ((item.id === 1 && item.x === 0 && item.y === 0) || (item.id === 2 && item.x === 1 && item.y === 0)) {
          sizes.push(grid!.grid.length);
        }
      }
    };
    await show(fixture, [
      [5, 0, 0],
      [6, 1, 0]
    ]);
    sizes.length = 0;
    await show(fixture, [
      [1, 0, 0],
      [5, 1, 1],
      [2, 1, 0],
      [6, 0, 1]
    ]);
    expect(sizes).toEqual([4, 4]);
  });

  it('gives a place two new items ask for to the first one', async () => {
    await TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] }).compileComponents();
    const fixture = TestBed.createComponent(Layouts);
    expect(
      await show(fixture, [
        [1, 1, 1],
        [2, 1, 1]
      ])
    ).toEqual(['1:1,1', '2:0,0']);
  });
});
