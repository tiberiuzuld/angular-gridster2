import { GridsterDraggable } from '../gridsterDraggable';
import { DirTypes } from '../gridsterConfig';
import { cancelScroll } from '../gridsterScroll';

interface DraggableWithPrivate {
  getDirections(e: MouseEvent): string[];
  keepInsideGrid(): void;
  gridster: { el: HTMLElement; curColWidth: number; curRowHeight: number };
  gridsterItem: { renderer: { listen: ReturnType<typeof vi.fn> } };
}

function createDraggable(options: Record<string, unknown> = {}): GridsterDraggable {
  const gridsterEl = document.createElement('div');
  const itemEl = document.createElement('div');
  const removeListener = vi.fn();
  const renderer = {
    addClass: vi.fn(),
    listen: vi.fn(() => removeListener),
    removeClass: vi.fn(),
    setStyle: vi.fn(),
    removeStyle: vi.fn()
  };
  const item = { cols: 1, rows: 1, x: 0, y: 0 };
  const gridster = {
    $options: () => ({
      dirType: DirTypes.LTR,
      margin: 10,
      outerMarginBottom: null,
      outerMarginLeft: null,
      outerMarginRight: null,
      outerMarginTop: null,
      draggable: {},
      ...options
    }),
    dragInProgress: false,
    el: gridsterEl,
    options: () => ({
      draggable: {}
    }),
    previewStyle: vi.fn(),
    renderer,
    settle: (end: () => void) => end(),
    updateGrid: vi.fn()
  };
  const gridsterItem = {
    $item: () => item,
    isMoving: { set: vi.fn() },
    el: itemEl,
    gridster,
    height: 100,
    item: () => item,
    left: 10,
    renderer,
    top: 20,
    width: 100
  };
  const zone = {
    run: (callback: () => void) => callback(),
    runOutsideAngular: (callback: () => void) => callback()
  };
  const cdRef = {
    markForCheck: vi.fn()
  };

  const draggable = new GridsterDraggable(gridsterItem as never, gridster as never, zone as never, cdRef as never);
  created.push(draggable);
  return draggable;
}

// drags the tests leave running would keep listening to scroll events of the next tests
const created: GridsterDraggable[] = [];
afterEach(() => {
  for (const draggable of created.splice(0)) {
    draggable.destroy();
  }
});

describe('GridsterDraggable', () => {
  it('stops an active drag on contextmenu without suppressing the menu event', () => {
    const cleanupByEvent: Record<string, ReturnType<typeof vi.fn>> = {};
    let contextMenuCallback: ((event: MouseEvent) => void) | undefined;

    const renderer = {
      addClass: vi.fn(),
      removeClass: vi.fn(),
      setStyle: vi.fn(),
      removeStyle: vi.fn(),
      listen: vi.fn((target: unknown, eventName: string, callback: (event: MouseEvent) => void) => {
        if (target === 'document' && eventName === 'contextmenu') {
          contextMenuCallback = callback;
        }
        const cleanup = vi.fn();
        cleanupByEvent[eventName] = cleanup;
        return cleanup;
      })
    };
    const item = { x: 0, y: 0, cols: 1, rows: 1 };
    const $item = { ...item };
    const gridster = {
      dragInProgress: false,
      movingItem: null,
      el: {
        offsetLeft: 0,
        offsetTop: 0,
        scrollLeft: 0,
        scrollTop: 0,
        scrollWidth: 500,
        getBoundingClientRect: () => ({ left: 0, top: 0 })
      },
      options: vi.fn(() => ({
        draggable: {
          enabled: true
        }
      })),
      $options: vi.fn(() => ({
        margin: 0,
        outerMarginTop: null,
        outerMarginRight: null,
        outerMarginBottom: null,
        outerMarginLeft: null,
        dirType: DirTypes.LTR,
        draggable: {
          dropOverItems: false
        },
        disablePushOnDrag: false,
        pushItems: false,
        pushDirections: { north: true, east: true, south: true, west: true },
        swap: false
      })),
      previewStyle: vi.fn(),
      settle: (end: () => void) => end(),
      updateGrid: vi.fn(),
      checkGridCollision: vi.fn(() => false),
      checkCollision: vi.fn(() => false),
      findItemsWithItem: vi.fn(() => []),
      renderer
    };
    const gridsterItem = {
      isMoving: { set: vi.fn() },
      gridster,
      renderer,
      el: document.createElement('div'),
      left: 0,
      top: 0,
      width: 100,
      height: 100,
      item: vi.fn(() => item),
      $item: vi.fn(() => $item),
      setSize: vi.fn(),
      checkItemChanges: vi.fn()
    };
    const zone = {
      runOutsideAngular: (callback: () => void) => callback(),
      run: (callback: () => void) => callback()
    };
    const cdRef = { markForCheck: vi.fn() };
    const draggable = new GridsterDraggable(gridsterItem as never, gridster as never, zone as never, cdRef as never);
    const dragStartEvent = {
      which: 1,
      clientX: 10,
      clientY: 10,
      stopPropagation: vi.fn(),
      preventDefault: vi.fn()
    } as unknown as MouseEvent;
    const contextMenuEvent = {
      stopPropagation: vi.fn(),
      preventDefault: vi.fn()
    } as unknown as MouseEvent;

    draggable.dragStart(dragStartEvent);
    contextMenuCallback?.(contextMenuEvent);

    expect(contextMenuCallback).toBeDefined();
    expect(contextMenuEvent.stopPropagation).not.toHaveBeenCalled();
    expect(contextMenuEvent.preventDefault).not.toHaveBeenCalled();
    expect(gridster.dragInProgress).toBe(false);
    expect(cleanupByEvent.contextmenu).toHaveBeenCalledOnce();
    expect(cleanupByEvent.mousemove).toHaveBeenCalledOnce();
    expect(cleanupByEvent.mouseup).toHaveBeenCalledOnce();
    expect(renderer.removeClass).toHaveBeenCalledWith(gridsterItem.el, 'gridster-item-moving');
    expect(gridsterItem.checkItemChanges).toHaveBeenCalledWith($item, item);
  });

  it('starts each drag with the current pointer as the direction baseline', () => {
    const draggable = createDraggable();
    const draggablePrivate = draggable as unknown as DraggableWithPrivate;
    draggable.lastMouse.clientX = 1000;
    draggable.lastMouse.clientY = 600;

    draggable.dragStart(
      new MouseEvent('mousedown', {
        button: 0,
        clientX: 1100,
        clientY: 700
      })
    );

    expect(draggable.lastMouse).toEqual({
      clientX: 1100,
      clientY: 700
    });
    expect(
      draggablePrivate.getDirections(
        new MouseEvent('mousemove', {
          clientX: 1090,
          clientY: 700
        })
      )
    ).toEqual(['LEFT']);
  });

  it('should reset drag position fields when a drag is cancelled', () => {
    const renderedItem = { x: 4, y: 5 };
    const sourceItem = { x: 1, y: 2 };
    const gridsterItem = {
      $item: () => renderedItem,
      item: () => sourceItem,
      setSize: vi.fn()
    };

    const draggable = new GridsterDraggable(gridsterItem as never, {} as never, {} as never, {} as never);
    draggable.positionX = 4;
    draggable.positionY = 5;
    draggable.positionXBackup = 4;
    draggable.positionYBackup = 5;

    draggable.cancelDrag();

    expect(renderedItem).toEqual(sourceItem);
    expect(draggable.positionX).toBe(1);
    expect(draggable.positionY).toBe(2);
    expect(draggable.positionXBackup).toBe(1);
    expect(draggable.positionYBackup).toBe(2);
    expect(gridsterItem.setSize).toHaveBeenCalled();
  });

  it('keeps the browser from dragging selected text while an item is dragged', () => {
    const draggable = createDraggable();
    draggable.dragStart(new MouseEvent('mousedown', { button: 0, clientX: 150, clientY: 150 }));
    const listen = (draggable as unknown as DraggableWithPrivate).gridsterItem.renderer.listen;
    const handlers = listen.mock.calls.filter(call => call[0] === 'document' && call[1] === 'dragstart');
    expect(handlers).toHaveLength(1);

    const nativeDrag = new Event('dragstart', { cancelable: true });
    handlers[0][2](nativeDrag);
    expect(nativeDrag.defaultPrevented).toBe(true);
  });

  describe('auto-scroll', () => {
    afterEach(() => {
      cancelScroll();
      vi.unstubAllGlobals();
    });

    it('starts scrolling on the move that brings the item to the edge of the grid', () => {
      const frames = vi.fn(() => 1);
      vi.stubGlobal('requestAnimationFrame', frames);
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      const draggable = createDraggable({ scrollSensitivity: 10, scrollSpeed: 20, maxRows: 100, disableScrollHorizontal: true });
      const internals = draggable as unknown as DraggableWithPrivate & { gridster: { curRowHeight: number } };
      internals.gridster.curRowHeight = 110;
      Object.defineProperty(internals.gridster.el, 'offsetHeight', { get: () => 600 });
      draggable.dragStart(new MouseEvent('mousedown', { button: 0, clientX: 150, clientY: 150 }));
      // the item follows the pointer; it is 100px high and the grid shows 600px
      draggable.calculateItemPositionFromMousePosition = (e: MouseEvent) => {
        draggable.top = e.clientY - 140;
        draggable.lastMouse.clientX = e.clientX;
        draggable.lastMouse.clientY = e.clientY;
      };

      // one move puts the bottom of the item 10px past the visible grid
      draggable.dragMove(new MouseEvent('mousemove', { clientX: 150, clientY: 650 }));

      expect(frames).toHaveBeenCalled();
    });
  });

  describe('scrolling during a drag (#735)', () => {
    afterEach(() => {
      cancelScroll();
      vi.unstubAllGlobals();
    });

    function start(options: Record<string, unknown> = {}): GridsterDraggable {
      const draggable = createDraggable(options);
      // the grid cells are not part of this
      (draggable as unknown as { calculateItemPosition(): void }).calculateItemPosition = vi.fn();
      draggable.dragStart(new MouseEvent('mousedown', { button: 0, clientX: 150, clientY: 150 }));
      return draggable;
    }

    it('places the item under the pointer again when the grid scrolls', () => {
      const draggable = start();
      const el = (draggable as unknown as DraggableWithPrivate).gridster.el;
      // the listener is on the document, which only sees elements inside it
      document.body.appendChild(el);
      draggable.dragMove(new MouseEvent('mousemove', { clientX: 152, clientY: 153 }));
      const top = draggable.top;

      el.scrollTop = 200;
      el.dispatchEvent(new Event('scroll'));

      expect(draggable.top).toBe(top + 200);
      draggable.destroy();
      el.remove();
    });

    it('stops listening when the drag ends', () => {
      const draggable = start();
      const remove = vi.spyOn(document, 'removeEventListener');

      draggable.destroy();

      expect(remove).toHaveBeenCalledWith('scroll', expect.any(Function), { capture: true });
      remove.mockRestore();
    });

    it('places the item from the real pointer while the auto-scroll runs', () => {
      vi.stubGlobal(
        'requestAnimationFrame',
        vi.fn(() => 1)
      );
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      const draggable = start({ scrollSensitivity: 10, scrollSpeed: 20, maxRows: 100, disableScrollHorizontal: true });
      const internals = draggable as unknown as DraggableWithPrivate;
      internals.gridster.curRowHeight = 110;
      Object.defineProperty(internals.gridster.el, 'offsetHeight', { get: () => 600 });
      const el = internals.gridster.el;
      document.body.appendChild(el);
      draggable.dragMove(new MouseEvent('mousemove', { clientX: 150, clientY: 700 }));
      const recalculate = vi.spyOn(draggable, 'calculateItemPositionFromMousePosition');

      internals.gridster.el.dispatchEvent(new Event('scroll'));

      // from the real pointer, not from where the auto-scroll had moved it
      expect(recalculate).toHaveBeenCalledWith({ clientX: 150, clientY: 700 });
      draggable.destroy();
      el.remove();
    });
  });

  it('only cancels move events that can be cancelled', () => {
    const draggable = createDraggable();
    draggable.dragStart(new MouseEvent('mousedown', { button: 0, clientX: 150, clientY: 150 }));
    // same position as the start, so the move itself does nothing
    const move = (cancelable: boolean) => ({ clientX: 150, clientY: 150, cancelable, stopPropagation: vi.fn(), preventDefault: vi.fn() });

    // a touchmove of a scroll that is already running: cancelling it only logs a browser warning
    const scrolling = move(false);
    draggable.dragMove(scrolling as unknown as MouseEvent);
    expect(scrolling.preventDefault).not.toHaveBeenCalled();

    const normal = move(true);
    draggable.dragMove(normal as unknown as MouseEvent);
    expect(normal.preventDefault).toHaveBeenCalledOnce();
  });

  describe('delayed start', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    /** presses on an item and returns the listeners that wait for the delay to end */
    function press() {
      const draggable = createDraggable({ draggable: { delayStart: 200 } });
      const dragStart = vi.spyOn(draggable, 'dragStart').mockImplementation(() => undefined);
      const el = document.createElement('div');
      const listen = (draggable as unknown as DraggableWithPrivate).gridsterItem.renderer.listen;
      draggable.dragStartDelay({ target: el, currentTarget: el, clientX: 150, clientY: 150 } as unknown as MouseEvent);
      const fire = (name: string): void => listen.mock.calls.filter(call => call[1] === name).forEach(call => call[2](new Event(name)));
      return { dragStart, fire };
    }

    it('starts the drag when the delay has passed', () => {
      const { dragStart } = press();

      vi.advanceTimersByTime(200);
      expect(dragStart).toHaveBeenCalledOnce();
    });

    it('does not start the drag when the browser starts dragging the selected text', () => {
      const { dragStart, fire } = press();

      fire('dragstart');
      vi.advanceTimersByTime(200);
      expect(dragStart).not.toHaveBeenCalled();
    });
  });

  describe('boundary control', () => {
    /** a 100x100 item dragged to a position in a grid that shows 500x400 and has 110px cells */
    it('scrolls and grows the grid along one axis only from the pointer along it', () => {
      const draggable = createDraggable({ draggable: { axis: 'y' } });
      const gridster = (draggable as unknown as DraggableWithPrivate).gridster as unknown as Record<string, unknown>;
      gridster['positionXToPixels'] = (x: number) => x * 110;
      draggable.calculateItemPosition = vi.fn();
      draggable.dragStart(new MouseEvent('mousedown', { button: 0, clientX: 150, clientY: 150 }));
      draggable.dragMove(new MouseEvent('mousemove', { clientX: 900, clientY: 300, cancelable: true }));
      expect((draggable as unknown as { pointer: unknown }).pointer).toEqual({ clientX: 150, clientY: 300 });
    });

    it('keeps a drag along one axis in its column also where the limit to the grid would move it', () => {
      const draggable = createDraggable({ draggable: { axis: 'y' }, enableBoundaryControl: true, gridType: 'fixed', maxCols: 20, maxRows: 10 });
      const gridster = (draggable as unknown as DraggableWithPrivate).gridster as unknown as Record<string, unknown>;
      const el = gridster['el'] as HTMLElement;
      Object.defineProperty(el, 'clientWidth', { get: () => 500 });
      Object.defineProperty(el, 'clientHeight', { get: () => 400 });
      // scrolled sideways: the column of the item is partly out of view
      el.scrollLeft = 300;
      gridster['curColWidth'] = 110;
      gridster['curRowHeight'] = 110;
      gridster['positionXToPixels'] = (x: number) => x * 110;
      gridster['positionYToPixels'] = (y: number) => y * 110;
      draggable.calculateItemPosition = vi.fn();
      draggable.dragStart(new MouseEvent('mousedown', { button: 0, clientX: 150, clientY: 150 }));
      draggable.calculateItemPositionFromMousePosition(new MouseEvent('mousemove', { clientX: 150, clientY: 300 }));
      expect(draggable.left).toBe(0);
    });

    it('keeps a drag along one axis in the column it started from, also when the columns change size', () => {
      const draggable = createDraggable({ draggable: { axis: 'y' } });
      const gridster = (draggable as unknown as DraggableWithPrivate).gridster as unknown as Record<string, unknown>;
      const item = (draggable as unknown as { gridsterItem: { $item: () => { x: number } } }).gridsterItem.$item();
      item.x = 2;
      gridster['curColWidth'] = 110;
      gridster['positionXToPixels'] = (x: number) => x * (gridster['curColWidth'] as number);
      draggable.calculateItemPosition = vi.fn();
      draggable.dragStart(new MouseEvent('mousedown', { button: 0, clientX: 150, clientY: 150 }));
      // a scrollbar shows during the drag: the columns get narrower
      gridster['curColWidth'] = 90;
      draggable.calculateItemPositionFromMousePosition(new MouseEvent('mousemove', { clientX: 900, clientY: 400 }));
      expect(draggable.left).toBe(180);
    });

    function dragTo(left: number, top: number, options: Record<string, unknown>): GridsterDraggable {
      const draggable = createDraggable({ enableBoundaryControl: true, gridType: 'fit', maxCols: 20, maxRows: 10, ...options });
      const gridster = (draggable as unknown as DraggableWithPrivate).gridster;
      Object.defineProperty(gridster.el, 'clientWidth', { get: () => 500 });
      Object.defineProperty(gridster.el, 'clientHeight', { get: () => 400 });
      gridster.el.scrollTop = (options['scrollTop'] as number) ?? 0;
      gridster.curColWidth = 110;
      gridster.curRowHeight = 110;
      draggable.dragStart(new MouseEvent('mousedown', { button: 0, clientX: 150, clientY: 150 }));
      draggable.left = left;
      draggable.top = top;

      (draggable as unknown as DraggableWithPrivate).keepInsideGrid();
      return draggable;
    }

    it('keeps the item inside the outer margin however far one move carries it', () => {
      const pastBottomRight = dragTo(5000, 5000, { outerMargin: true });
      expect([pastBottomRight.left, pastBottomRight.top]).toEqual([380, 280]);

      const pastTopLeft = dragTo(-5000, -5000, { outerMargin: true });
      expect([pastTopLeft.left, pastTopLeft.top]).toEqual([0, 0]);
    });

    it('uses the custom outer margins', () => {
      const draggable = dragTo(5000, 5000, { outerMargin: true, outerMarginRight: 50, outerMarginBottom: 0 });

      expect([draggable.left, draggable.top]).toEqual([340, 290]);
    });

    it('lets the item reach the grid edge when there is no outer margin', () => {
      const draggable = dragTo(5000, 5000, { outerMargin: false });

      expect([draggable.left, draggable.top]).toEqual([400, 300]);
    });

    it('lets the item reach the last possible row on the axis the grid scrolls along', () => {
      const draggable = dragTo(5000, 5000, { outerMargin: true, gridType: 'scrollVertical' });

      // 10 rows of 110px end at 1090px; sideways the visible grid is still the limit
      expect([draggable.left, draggable.top]).toEqual([380, 990]);
    });

    it('keeps the item in view on the scroll axis when the grid cannot auto-scroll', () => {
      const sizesItself = dragTo(5000, 5000, { outerMargin: true, gridType: 'fixed', setGridSize: true });
      expect([sizesItself.left, sizesItself.top]).toEqual([380, 280]);

      const scrolled = { outerMargin: true, gridType: 'scrollVertical', disableScrollVertical: true, scrollTop: 200 };
      expect(dragTo(100, 5000, scrolled).top).toBe(480);
      expect(dragTo(100, 0, scrolled).top).toBe(200);
    });

    it('leaves positions inside the grid untouched', () => {
      const draggable = dragTo(123, 45, { outerMargin: true });

      expect([draggable.left, draggable.top]).toEqual([123, 45]);
    });
  });
});
