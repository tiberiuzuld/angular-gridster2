import { GridsterDraggable } from '../gridsterDraggable';
import { DirTypes } from '../gridsterConfig';

interface DraggableWithPrivate {
  getDirections(e: MouseEvent): string[];
}

function createDraggable(): GridsterDraggable {
  const gridsterEl = document.createElement('div');
  const itemEl = document.createElement('div');
  const removeListener = vi.fn();
  const renderer = {
    addClass: vi.fn(),
    listen: vi.fn(() => removeListener),
    removeClass: vi.fn()
  };
  const item = { cols: 1, rows: 1, x: 0, y: 0 };
  const gridster = {
    $options: () => ({
      dirType: DirTypes.LTR,
      margin: 10,
      outerMarginBottom: null,
      outerMarginLeft: null,
      outerMarginRight: null,
      outerMarginTop: null
    }),
    dragInProgress: false,
    el: gridsterEl,
    options: () => ({
      draggable: {}
    }),
    previewStyle: vi.fn(),
    renderer,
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

  return new GridsterDraggable(gridsterItem as never, gridster as never, zone as never, cdRef as never);
}

describe('GridsterDraggable', () => {
  it('stops an active drag on contextmenu without suppressing the menu event', () => {
    const cleanupByEvent: Record<string, ReturnType<typeof vi.fn>> = {};
    let contextMenuCallback: ((event: MouseEvent) => void) | undefined;

    const renderer = {
      addClass: vi.fn(),
      removeClass: vi.fn(),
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
        scrollWidth: 500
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
});
