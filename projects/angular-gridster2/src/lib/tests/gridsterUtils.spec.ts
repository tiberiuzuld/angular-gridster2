import { signal } from '@angular/core';
import { GridsterUtils } from '../gridsterUtils';

describe('merge method', () => {
  it('should check if merge is working correctly', () => {
    const obj1 = { key1: 'value1', key2: 'value2' };
    const obj2 = { key1: 'value2', key2: 'value4' };
    const properties = { key1: 'value2', key2: 'value5' };
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).toBe(JSON.stringify(obj2));
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).not.toBe(JSON.stringify(properties));
  });
  it("should check if 'properties' doesn't contain any part of 'obj2", () => {
    const obj1 = { key1: 'value1' };
    const obj2 = { key1: 'value3', key2: 'value4' };
    const properties = { key3: 'value2' };
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).toBe(JSON.stringify(obj1));
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).not.toBe(JSON.stringify(properties));
  });
  it("should check obj1 when typeof obj2['p'] == 'object", () => {
    const obj1 = { key1: 'value1', key3: {} };
    const obj2 = { key1: 'value3', key2: 'value4', key3: { key4: 'value10' } };
    const properties = { key1: 'value3', key3: { key4: 'value11' } };
    const output = { key1: 'value3', key3: { key4: 'value10' } };
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).toBe(JSON.stringify(output));
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).not.toBe(JSON.stringify(obj2));
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).not.toBe(JSON.stringify(properties));
  });
  it("should check obj1 when typeof obj2['p'] == 'object and obj1 does not include 'p'", () => {
    const obj1 = { key1: 'value1' };
    const obj2 = { key1: 'value3', key2: 'value4', key3: { key4: 'value10' } };
    const properties = { key1: 'value3', key3: { key4: 'value11' } };
    const output = { key1: 'value3', key3: { key4: 'value10' } };
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).toBe(JSON.stringify(output));
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).not.toBe(JSON.stringify(obj2));
    expect(JSON.stringify(GridsterUtils.merge(obj1, obj2, properties))).not.toBe(JSON.stringify(properties));
  });
  it('reads properties that are getters and setters of a class (#615)', () => {
    // the geometry of the item is kept in another object; the grid writes the new place back through the setters
    class Geometry {
      readonly size = { cols: 3, rows: 2 };
      get cols(): number {
        return this.size.cols;
      }
      set cols(value: number) {
        this.size.cols = value;
      }
      get rows(): number {
        return this.size.rows;
      }
      set rows(value: number) {
        this.size.rows = value;
      }
      get handles(): { s: boolean } {
        return { s: false };
      }
      x = 1;
    }
    const item = new Geometry();
    const properties = { cols: undefined, rows: undefined, x: undefined, y: undefined, handles: { s: undefined } };
    expect(GridsterUtils.merge({}, item, properties)).toEqual({ cols: 3, rows: 2, x: 1, handles: { s: false } });

    item.cols = 4;
    expect(item.size.cols).toBe(4);
    expect(GridsterUtils.merge({}, item, properties).cols).toBe(4);
  });
  it('keeps obj1 when obj2 has no value or an object where a plain value is expected', () => {
    expect(GridsterUtils.merge({ a: 1 }, null, { a: undefined })).toEqual({ a: 1 });
    expect(GridsterUtils.merge({ a: { b: 1 } }, { a: null }, { a: { b: undefined } })).toEqual({ a: { b: 1 } });
    expect(GridsterUtils.merge({ a: 1 }, { a: { b: 2 } }, { a: 0 })).toEqual({ a: 1 });
  });
});

describe('check touch event', () => {
  it('should check when clientX is present', () => {
    const event = { clientX: 100, clientY: 100 };
    GridsterUtils.checkTouchEvent(event);
    expect(event.clientX).toBe(100);
    expect(event.clientY).toBe(100);
  });

  it('should check when clientX is undefined', () => {
    const event: any = {
      clientX: undefined,
      clientY: undefined,
      touches: [{ clientX: 100, clientY: 100 }]
    };
    GridsterUtils.checkTouchEvent(event);
    expect(event.clientX).not.toBe(undefined);
    expect(event.clientY).not.toBe(undefined);
    expect(event.clientX).toBe(100);
    expect(event.clientY).toBe(100);
  });
});

describe('check content class for event', () => {
  const div = document.createElement('div');
  div.setAttribute('class', 'divClass');
  document.body.appendChild(div);
  const body = document.body;
  body.setAttribute('class', 'body');
  const event: any = document.createEvent('Event');
  event.initEvent('testing', true, true);
  div.addEventListener('testing', function () {});
  div.dispatchEvent(event);

  it('should check when ignoreContent is true and target & currentTarget is same', () => {
    const gridster: any = {
      $options: signal({
        draggable: {
          ignoreContent: true,
          dragHandleClass: 'class1',
          ignoreContentClass: 'class2'
        }
      })
    };
    const e: any = { target: 'element', currentTarget: 'element' };
    expect(GridsterUtils.checkContentClassForEvent(gridster, e)).toBe(true);
  });
  it('should check when ignoreContent is true but target and currentTarget is not same', () => {
    const gridster: any = {
      $options: signal({
        draggable: {
          ignoreContent: true,
          dragHandleClass: 'divClass',
          ignoreContentClass: 'class2'
        }
      })
    };
    expect(GridsterUtils.checkContentClassForEvent(gridster, event)).toBe(false);
  });
  it('should check when draghandleClass is false but ignoreContentClass is true', () => {
    const gridster: any = {
      $options: signal({
        draggable: {
          ignoreContent: false,
          dragHandleClass: 'divClass1',
          ignoreContentClass: 'body'
        }
      })
    };
    expect(GridsterUtils.checkContentClassForEvent(gridster, event)).toBe(true);
  });
});

describe('check content class', () => {
  const div = document.createElement('div');
  div.setAttribute('class', 'divClass');
  document.body.appendChild(div);
  const body = document.body;
  body.setAttribute('class', 'body');
  const event: any = document.createEvent('Event');
  event.initEvent('testing', true, true);
  div.addEventListener('testing', function () {});
  div.dispatchEvent(event);

  it('should check target == current', () => {
    const target = 'element';
    const current = 'element';
    const contentClass = 'class1';
    // expect(GridsterUtils.checkContentClass(target, current, contentClass)).toBe(false);
  });
  it('should check in classList', () => {
    expect(GridsterUtils.checkContentClass(event.target, event.currentTarget, 'divClass')).toBe(true);
    expect(GridsterUtils.checkContentClass(event.target, event.currentTarget, 'body')).toBe(true);
  });
});

describe('check compare items', () => {
  it('should return -1, when the first item is further away from origin based on y-value', () => {
    const firstItem = { x: 2, y: 2 };
    const secondItem = { x: 1, y: 1 };
    expect(-1).toBe(GridsterUtils.compareItems(firstItem, secondItem));
  });
  it('should return -1, when the first item is further away from origin based on x-value', () => {
    const firstItem = { x: 2, y: 2 };
    const secondItem = { x: 1, y: 2 };
    expect(-1).toBe(GridsterUtils.compareItems(firstItem, secondItem));
  });
  it('should return 1, when the second item is further away from origin based on y-value', () => {
    const firstItem = { x: 1, y: 1 };
    const secondItem = { x: 2, y: 2 };
    expect(1).toBe(GridsterUtils.compareItems(firstItem, secondItem));
  });
  it('should return 1, when the second item further away from origin based on x-value', () => {
    const firstItem = { x: 1, y: 2 };
    const secondItem = { x: 2, y: 2 };
    expect(1).toBe(GridsterUtils.compareItems(firstItem, secondItem));
  });
});

describe('contentOffset', () => {
  function offset(dirType: string, scrollLeft: number, scrollTop = 0, rect = { left: 30, right: 530, top: 50 }) {
    const gridster = { $options: () => ({ dirType }), el: { scrollLeft, scrollTop, getBoundingClientRect: () => rect } };
    return GridsterUtils.contentOffset(gridster as never);
  }

  it('adds the scrolled distance and takes off the position of the grid on screen', () => {
    expect(offset('ltr', 200, 100)).toEqual({ left: 170, top: 50 });
  });

  it('mirrors the horizontal offset in RTL, where scrollLeft is negative toward the far end', () => {
    // scrolled 200px toward the far end: positions from the right grow by 200
    expect(offset('rtl', -200).left - offset('rtl', 0).left).toBe(200);
  });

  it('follows the grid when the page scrolls', () => {
    // the page scrolled 80px down: the grid moved up on screen, the content under a pointer moved down
    expect(offset('ltr', 0, 0, { left: 30, right: 530, top: -30 }).top - offset('ltr', 0, 0).top).toBe(80);
  });

  it('measures RTL from the right edge, which stays when the grid widens to the left', () => {
    const before = offset('rtl', 0, 0, { left: 30, right: 530, top: 50 } as never);
    const wider = offset('rtl', 0, 0, { left: -70, right: 530, top: 50 } as never);
    expect(wider.left).toBe(before.left);
  });
});

describe('listenToScroll', () => {
  it('calls back for scrolls of the grid, its containers and the page, not of other elements', () => {
    const container = document.createElement('div');
    const el = document.createElement('div');
    const other = document.createElement('div');
    container.appendChild(el);
    document.body.append(container, other);
    const callback = vi.fn();
    const remove = GridsterUtils.listenToScroll(el, callback);
    try {
      other.dispatchEvent(new Event('scroll'));
      expect(callback).not.toHaveBeenCalled();
      for (const target of [el, container, document]) {
        target.dispatchEvent(new Event('scroll'));
      }
      expect(callback).toHaveBeenCalledTimes(3);
    } finally {
      remove();
      container.remove();
      other.remove();
    }
  });
});

describe('listenToScroll', () => {
  let host: HTMLElement;
  afterEach(() => host.remove());

  it('sees a container of the grid scroll inside a shadow root, where scroll events do not leave', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    const scroller = document.createElement('div');
    const grid = document.createElement('div');
    const other = document.createElement('div');
    host.attachShadow({ mode: 'open' }).append(scroller, other);
    scroller.appendChild(grid);
    const callback = vi.fn();
    const stop = GridsterUtils.listenToScroll(grid, callback);
    other.dispatchEvent(new Event('scroll'));
    expect(callback).not.toHaveBeenCalled();
    scroller.dispatchEvent(new Event('scroll'));
    expect(callback).toHaveBeenCalledTimes(1);
    stop();
    scroller.dispatchEvent(new Event('scroll'));
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('sees the scroller of a component the grid is slotted into', () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    const scroller = document.createElement('div');
    scroller.appendChild(document.createElement('slot'));
    host.attachShadow({ mode: 'open' }).appendChild(scroller);
    const grid = document.createElement('div');
    host.appendChild(grid);
    const callback = vi.fn();
    const stop = GridsterUtils.listenToScroll(grid, callback);
    scroller.dispatchEvent(new Event('scroll'));
    expect(callback).toHaveBeenCalledTimes(1);
    stop();
  });
});
