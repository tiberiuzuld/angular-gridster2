import { cancelScroll, pushedPointer, scroll, updateScrollPush } from '../gridsterScroll';

describe('gridsterScroll', () => {
  let frames: ((timestamp: number) => void)[];

  function makeGridster(scrollTop: number, maxRows = 100) {
    return {
      $options: () => ({
        scrollSensitivity: 10,
        scrollSpeed: 20,
        gridType: 'scrollVertical',
        disableScrollVertical: false,
        disableScrollHorizontal: true,
        dirType: 'ltr',
        maxRows,
        margin: 10
      }),
      curRowHeight: 100,
      curColWidth: 100,
      rows: 10,
      columns: 5,
      el: { offsetWidth: 500, offsetHeight: 500, clientWidth: 500, clientHeight: 500, clientTop: 0, clientLeft: 0, scrollLeft: 0, scrollTop }
    };
  }

  /** runs the queued animation frame, 40ms (one scrollSpeed step) after the previous one */
  function runFrame(timestamp: number): void {
    const frame = frames.shift();
    expect(frame).toBeDefined();
    frame!(timestamp);
  }

  beforeEach(() => {
    frames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cancelScroll();
    vi.restoreAllMocks();
  });

  it('does not scroll along the axis a drag does not move along', () => {
    const base = makeGridster(30);
    const gridster = { ...base, $options: () => ({ ...base.$options(), draggable: { axis: 'x' } }) };
    // the item top edge is in the sensitivity zone, as above
    scroll(gridster as never, 0, 35, 100, 100, { clientX: 50, clientY: 35 } as MouseEvent, { clientX: 50, clientY: 36 }, vi.fn());
    expect(frames).toHaveLength(0);
    // a resize scrolls as before
    scroll(gridster as never, 0, 35, 100, 100, { clientX: 50, clientY: 35 } as MouseEvent, { clientX: 50, clientY: 36 }, vi.fn(), true);
    expect(frames).toHaveLength(1);
  });

  it('scrolls the remaining distance to the very top and then stops', () => {
    const gridster = makeGridster(30);
    const calculate = vi.fn();
    const event = { clientX: 50, clientY: 35 } as MouseEvent;

    // item top edge is 5px below the visible top: inside the sensitivity zone
    scroll(gridster as never, 0, 35, 100, 100, event, { clientX: 50, clientY: 36 }, calculate);
    runFrame(0);
    runFrame(40);
    expect(gridster.el.scrollTop).toBe(10);
    // the real pointer: the caller places the item from the scroll offsets
    expect(calculate).toHaveBeenLastCalledWith({ clientX: 50, clientY: 35 });

    runFrame(80);
    expect(gridster.el.scrollTop).toBe(0);
    expect(calculate).toHaveBeenCalledTimes(2);
    expect(frames).toHaveLength(0);
  });

  it('scrolls the remaining distance to the bottom limit and then stops', () => {
    // maxScrollY = 10 * 100 + 10 - 500 = 510
    const gridster = makeGridster(495, 10);
    const calculate = vi.fn();
    const event = { clientX: 50, clientY: 400 } as MouseEvent;

    scroll(gridster as never, 0, 895, 100, 100, event, { clientX: 50, clientY: 399 }, calculate);
    runFrame(0);
    runFrame(40);

    expect(gridster.el.scrollTop).toBe(510);
    expect(calculate).toHaveBeenLastCalledWith({ clientX: 50, clientY: 400 });
    expect(frames).toHaveLength(0);
  });

  it('never scrolls backwards when already past the bottom limit', () => {
    const gridster = makeGridster(520, 10);
    const calculate = vi.fn();
    const event = { clientX: 50, clientY: 400 } as MouseEvent;

    scroll(gridster as never, 0, 920, 100, 100, event, { clientX: 50, clientY: 399 }, calculate);
    runFrame(0);
    runFrame(40);

    expect(gridster.el.scrollTop).toBe(520);
    expect(calculate).not.toHaveBeenCalled();
    expect(frames).toHaveLength(0);
  });

  describe('horizontal', () => {
    function makeGridster(scrollLeft: number, dirType: string, maxCols = 100) {
      return {
        $options: () => ({
          scrollSensitivity: 10,
          scrollSpeed: 20,
          gridType: 'scrollHorizontal',
          disableScrollVertical: true,
          disableScrollHorizontal: false,
          dirType,
          maxCols,
          margin: 10
        }),
        curColWidth: 100,
        curRowHeight: 100,
        rows: 5,
        columns: 10,
        el: { offsetWidth: 500, offsetHeight: 500, clientWidth: 500, clientHeight: 500, clientTop: 0, clientLeft: 0, scrollLeft, scrollTop: 0 }
      };
    }

    it('scrolls an RTL grid toward its far end, which is a negative scrollLeft', () => {
      const gridster = makeGridster(0, 'rtl');
      const calculate = vi.fn();
      // left is measured from the right edge: the far edge of the item is 5px before the visible end
      scroll(gridster as never, 395, 0, 100, 100, { clientX: 5, clientY: 50 } as MouseEvent, { clientX: 6, clientY: 50 }, calculate);
      runFrame(0);
      runFrame(40);

      expect(gridster.el.scrollLeft).toBe(-20);
      // the real pointer: the caller places the item from the scroll offsets
      expect(calculate).toHaveBeenLastCalledWith({ clientX: 5, clientY: 50 });
    });

    it('scrolls an RTL grid back to its start and then stops', () => {
      const gridster = makeGridster(-30, 'rtl');
      const calculate = vi.fn();
      // the near edge of the item is 5px past the start of the visible part
      scroll(gridster as never, 35, 0, 100, 100, { clientX: 450, clientY: 50 } as MouseEvent, { clientX: 449, clientY: 50 }, calculate);
      runFrame(0);
      runFrame(40);
      runFrame(80);

      expect(gridster.el.scrollLeft).toBe(0);
      expect(frames).toHaveLength(0);
    });

    it('stops an RTL grid at the far end', () => {
      // maxScrollX = 10 * 100 + 10 - 500 = 510
      const gridster = makeGridster(-495, 'rtl', 10);
      scroll(gridster as never, 890, 0, 100, 100, { clientX: 5, clientY: 50 } as MouseEvent, { clientX: 6, clientY: 50 }, vi.fn());
      runFrame(0);
      runFrame(40);

      expect(gridster.el.scrollLeft).toBe(-510);
      expect(frames).toHaveLength(0);
    });

    it('scrolls the remaining distance to the end in LTR and then stops', () => {
      const gridster = makeGridster(495, 'ltr', 10);
      scroll(gridster as never, 890, 0, 100, 100, { clientX: 495, clientY: 50 } as MouseEvent, { clientX: 494, clientY: 50 }, vi.fn());
      runFrame(0);
      runFrame(40);

      expect(gridster.el.scrollLeft).toBe(510);
      expect(frames).toHaveLength(0);
    });
  });

  describe('an item larger than the visible grid (#1012)', () => {
    function tallGridster(scrollTop: number) {
      const gridster = makeGridster(scrollTop);
      // the grid shows 500px, from 100px below the top of the viewport
      Object.assign(gridster.el, { getBoundingClientRect: () => ({ top: 100, bottom: 600, left: 0, right: 500 }) });
      return gridster;
    }

    it('does not scroll while the pointer is away from the edges, though the item reaches past them', () => {
      const gridster = tallGridster(300);
      // an 800px item from 250px: past both the top (300) and the bottom (800) of the visible part
      scroll(gridster as never, 0, 250, 100, 800, { clientX: 50, clientY: 300 } as MouseEvent, { clientX: 50, clientY: 301 }, vi.fn());

      expect(frames).toHaveLength(0);
    });

    it('scrolls up when the pointer reaches the top edge', () => {
      const gridster = tallGridster(300);
      scroll(gridster as never, 0, 250, 100, 800, { clientX: 50, clientY: 105 } as MouseEvent, { clientX: 50, clientY: 106 }, vi.fn());
      runFrame(0);
      runFrame(40);

      expect(gridster.el.scrollTop).toBe(280);
    });

    it('scrolls down when the pointer reaches the bottom edge', () => {
      const gridster = tallGridster(300);
      scroll(gridster as never, 0, 250, 100, 800, { clientX: 50, clientY: 595 } as MouseEvent, { clientX: 50, clientY: 594 }, vi.fn());
      runFrame(0);
      runFrame(40);

      expect(gridster.el.scrollTop).toBe(320);
    });
  });

  it('does not move the item when the grid cannot scroll further, before maxRows (#784, #979)', () => {
    const gridster = makeGridster(400);
    // the content ends at 400: the browser keeps scrollTop there; the grid shows 500px from the top of the viewport
    let scrollTop = 400;
    Object.defineProperty(gridster.el, 'scrollTop', { get: () => scrollTop, set: (value: number) => (scrollTop = Math.min(value, 400)) });
    Object.assign(gridster.el, { getBoundingClientRect: () => ({ top: 0, bottom: 500, left: 0, right: 500 }) });
    const calculate = vi.fn();

    scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 400 } as MouseEvent, { clientX: 50, clientY: 399 }, calculate);
    runFrame(0);
    runFrame(40);

    expect(calculate).not.toHaveBeenCalled();
    // nothing to do: it stops, and the next move starts it again
    expect(frames).toHaveLength(0);
    scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 401 } as MouseEvent, { clientX: 50, clientY: 400 }, calculate);
    expect(frames).toHaveLength(1);
  });

  it('keeps moving the item at the end of the content while the pointer is held at the edge, so the grid grows', () => {
    const gridster = makeGridster(400);
    let scrollTop = 400;
    Object.defineProperty(gridster.el, 'scrollTop', { get: () => scrollTop, set: (value: number) => (scrollTop = Math.min(value, 400)) });
    Object.assign(gridster.el, { getBoundingClientRect: () => ({ top: 0, bottom: 500, left: 0, right: 500 }) });
    const calculate = vi.fn();

    // the pointer is 5px from the bottom edge
    scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 495 } as MouseEvent, { clientX: 50, clientY: 494 }, calculate);
    runFrame(0);
    runFrame(40);

    expect(calculate).toHaveBeenLastCalledWith({ clientX: 50, clientY: 515 });
  });

  it('keeps the push past the pointer while the pointer stays at the edge, and drops it when it leaves', () => {
    const gridster = makeGridster(400);
    let scrollTop = 400;
    Object.defineProperty(gridster.el, 'scrollTop', { get: () => scrollTop, set: (value: number) => (scrollTop = Math.min(value, 400)) });
    Object.assign(gridster.el, { getBoundingClientRect: () => ({ top: 0, bottom: 500, left: 0, right: 500, width: 500 }) });
    const calculate = vi.fn();
    scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 495 } as MouseEvent, { clientX: 50, clientY: 494 }, calculate);
    runFrame(0);
    runFrame(40);
    expect(pushedPointer({ clientX: 50, clientY: 495 })).toEqual({ clientX: 50, clientY: 515 });

    // a finger moves 1px, still at the edge
    scroll(gridster as never, 0, 915, 100, 100, { clientX: 50, clientY: 496 } as MouseEvent, { clientX: 50, clientY: 495 }, calculate);
    expect(pushedPointer({ clientX: 50, clientY: 496 })).toEqual({ clientX: 50, clientY: 516 });

    // the pointer leaves the edge
    scroll(gridster as never, 0, 300, 100, 100, { clientX: 50, clientY: 300 } as MouseEvent, { clientX: 50, clientY: 496 }, calculate);
    expect(pushedPointer({ clientX: 50, clientY: 300 })).toEqual({ clientX: 50, clientY: 300 });
  });

  describe('at the end of the content', () => {
    function endGridster(options: Record<string, unknown> = {}, clientHeight = 500) {
      const gridster = makeGridster(400);
      const base = gridster.$options();
      gridster.$options = () => ({ ...base, ...options });
      let scrollTop = 400;
      Object.defineProperty(gridster.el, 'scrollTop', { get: () => scrollTop, set: (value: number) => (scrollTop = Math.min(value, 400)) });
      Object.assign(gridster.el, { clientHeight, getBoundingClientRect: () => ({ top: 0, bottom: 500, left: 0, right: 500, width: 500 }) });
      return gridster;
    }

    it('pushes the item in screen pixels with the scale option', () => {
      const gridster = endGridster({ scale: 0.5 });
      scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 495 } as MouseEvent, { clientX: 50, clientY: 494 }, vi.fn());
      runFrame(0);
      runFrame(40);

      // a 20px step of the grid is 10px on screen
      expect(pushedPointer({ clientX: 50, clientY: 495 })).toEqual({ clientX: 50, clientY: 505 });
    });

    it('does not push the item past the pointer in a grid that does not scroll', () => {
      for (const options of [{ gridType: 'fit' }, { setGridSize: true }]) {
        cancelScroll();
        const gridster = endGridster(options);
        scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 495 } as MouseEvent, { clientX: 50, clientY: 494 }, vi.fn());
        runFrame(0);
        runFrame(40);

        expect(pushedPointer({ clientX: 50, clientY: 495 })).toEqual({ clientX: 50, clientY: 495 });
        frames.length = 0;
      }
    });

    it('measures the edge from the visible content, not from the scrollbar below it', () => {
      // a 15px horizontal scrollbar: the content ends at 485
      const gridster = endGridster({}, 485);
      scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 480 } as MouseEvent, { clientX: 50, clientY: 479 }, vi.fn());
      runFrame(0);
      runFrame(40);

      expect(pushedPointer({ clientX: 50, clientY: 480 })).toEqual({ clientX: 50, clientY: 500 });
    });

    it('pushes at most one row past what the grid grew, for an item that cannot move there', () => {
      const gridster = endGridster();
      scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 495 } as MouseEvent, { clientX: 50, clientY: 494 }, vi.fn());
      for (let i = 0; frames.length && i < 20; i++) {
        runFrame(i * 40);
      }

      // the grid did not grow: one row of 100px, and then it stops
      expect(pushedPointer({ clientX: 50, clientY: 495 })).toEqual({ clientX: 50, clientY: 595 });
      expect(frames).toHaveLength(0);
    });

    it('drops the push when the grid moves away from the pointer that did not move', () => {
      const gridster = endGridster();
      let bottom = 500;
      Object.assign(gridster.el, { getBoundingClientRect: () => ({ top: bottom - 500, bottom, left: 0, right: 500, width: 500 }) });
      scroll(gridster as never, 0, 895, 100, 100, { clientX: 50, clientY: 495 } as MouseEvent, { clientX: 50, clientY: 494 }, vi.fn());
      runFrame(0);
      runFrame(40);
      expect(pushedPointer({ clientX: 50, clientY: 495 })).toEqual({ clientX: 50, clientY: 515 });

      // the page scrolls the grid down
      bottom = 700;
      expect(pushedPointer({ clientX: 50, clientY: 495 })).toEqual({ clientX: 50, clientY: 495 });
    });
  });
  // #498, #495, #756: the page and the scrolling containers of the grid
  describe('scrolling the containers of the grid', () => {
    interface Box {
      top: number;
      left: number;
      width: number;
      height: number;
    }

    /** an element with a layout: jsdom has none. scrollTop and scrollLeft stay inside the content */
    function layout(el: HTMLElement, box: Box, content: { width: number; height: number }, scroll = { top: 0, left: 0 }): HTMLElement {
      let top = scroll.top;
      let left = scroll.left;
      const maxTop = Math.max(content.height - box.height, 0);
      const maxLeft = Math.max(content.width - box.width, 0);
      Object.defineProperties(el, {
        offsetWidth: { value: box.width, configurable: true },
        offsetHeight: { value: box.height, configurable: true },
        clientWidth: { value: box.width, configurable: true },
        clientHeight: { value: box.height, configurable: true },
        clientTop: { value: 0, configurable: true },
        clientLeft: { value: 0, configurable: true },
        scrollWidth: { value: content.width, configurable: true },
        scrollHeight: { value: content.height, configurable: true },
        scrollTop: { get: () => top, set: (v: number) => (top = Math.min(Math.max(v, 0), maxTop)), configurable: true },
        scrollLeft: { get: () => left, set: (v: number) => (left = Math.min(Math.max(v, 0), maxLeft)), configurable: true }
      });
      // like a browser: the element moves on screen when the containers it is placed in scroll, not those
      // outside a fixed element
      el.getBoundingClientRect = () => {
        let top = box.top;
        let left = box.left;
        for (let n: Element | null = el; n && getComputedStyle(n).position !== 'fixed';) {
          const parent: Element | null = n.assignedSlot ?? n.parentElement ?? ((n.getRootNode() as ShadowRoot).host || null);
          if (parent && Object.getOwnPropertyDescriptor(parent, 'scrollTop')) {
            top -= parent.scrollTop;
            left -= parent.scrollLeft;
          }
          n = parent;
        }
        return { top, left, bottom: top + box.height, right: left + box.width, width: box.width, height: box.height } as DOMRect;
      };
      return el;
    }

    let root: HTMLElement;
    let container: HTMLElement;

    /**
     * a grid in a container that scrolls vertically, 300px high from 100px down the page, with 2000px of
     * content. The grid is 1000px high and does not scroll, unless gridScroll gives it a height and content
     */
    function setupGrid(options: Record<string, unknown> = {}, gridScroll: { height: number; content: number } | null = null) {
      root = document.createElement('div');
      root.style.overflowY = 'auto';
      container = document.createElement('div');
      container.style.overflowY = 'auto';
      const el = document.createElement('div');
      root.appendChild(container);
      container.appendChild(el);
      document.body.appendChild(root);
      // a window of 1000 by 1000 pixels, whose page does not scroll
      layout(document.documentElement, { top: 0, left: 0, width: 1000, height: 1000 }, { width: 1000, height: 1000 });
      layout(root, { top: 0, left: 0, width: 500, height: 600 }, { width: 500, height: 600 });
      layout(container, { top: 100, left: 0, width: 500, height: 300 }, { width: 500, height: 2000 });
      if (gridScroll) {
        // like the grid's own style for a grid that scrolls vertically
        el.style.overflowY = 'auto';
        el.style.overflowX = 'hidden';
        layout(el, { top: 100, left: 0, width: 500, height: gridScroll.height }, { width: 500, height: gridScroll.content });
      } else {
        layout(el, { top: 100, left: 0, width: 500, height: 1000 }, { width: 500, height: 1000 });
      }
      const $options = {
        scrollSensitivity: 10,
        scrollSpeed: 20,
        gridType: 'verticalFixed',
        setGridSize: !gridScroll,
        disableScrollVertical: false,
        disableScrollHorizontal: true,
        dirType: 'ltr',
        maxRows: 10,
        margin: 0,
        scrollContainers: true,
        ...options
      };
      return { $options: () => $options, curRowHeight: 100, curColWidth: 100, rows: 10, columns: 5, el };
    }

    /** a move of the pointer during a drag, with the item at top within the grid */
    function move(gridster: ReturnType<typeof setupGrid>, clientY: number, top = 100, resize?: Record<string, boolean>) {
      const event = { clientX: 50, clientY } as MouseEvent;
      updateScrollPush(gridster as never, event);
      scroll(gridster as never, 0, top, 100, 100, event, { clientX: 50, clientY: clientY - 1 }, vi.fn(), !!resize, resize as never);
    }

    /** runs the frames queued until now, all at the same time */
    function runFrames(timestamp: number): void {
      for (const frame of frames.splice(0)) {
        frame(timestamp);
      }
    }

    afterEach(() => {
      root.remove();
      unlayout(document.documentElement);
    });

    it('scrolls a container while the pointer is held at its edge, until its end', () => {
      const gridster = setupGrid();
      move(gridster, 395);
      for (let i = 0; i < 100 && frames.length; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBe(1700);
      // stopped at the end: the next move starts it again if it can
      expect(frames).toHaveLength(0);
    });

    it('scrolls up at the top edge, and stops when the pointer leaves the edge', () => {
      const gridster = setupGrid();
      container.scrollTop = 500;
      move(gridster, 105);
      runFrames(0);
      runFrames(40);
      runFrames(80);
      expect(container.scrollTop).toBe(460);
      move(gridster, 200);
      runFrames(120);
      expect(container.scrollTop).toBe(460);
      expect(frames).toHaveLength(0);
    });

    it('scrolls a container further out when the inner one is at its end', () => {
      const gridster = setupGrid();
      layout(root, { top: 0, left: 0, width: 500, height: 400 }, { width: 500, height: 900 });
      container.scrollTop = 1700;
      move(gridster, 395);
      runFrames(0);
      runFrames(40);
      expect(container.scrollTop).toBe(1700);
      expect(root.scrollTop).toBe(20);
    });

    it('lets the grid scroll first, and scrolls the container where the grid cannot scroll further', () => {
      // a grid 300px high showing 1010px of content: it scrolls 110px
      const gridster = setupGrid({ maxRows: 4, margin: 10 }, { height: 300, content: 1010 });
      move(gridster, 395, 280);
      runFrames(0);
      runFrames(40);
      expect(gridster.el.scrollTop).toBe(20);
      expect(container.scrollTop).toBe(0);
      for (let i = 2; i < 12; i++) {
        runFrames(i * 40);
      }
      expect(gridster.el.scrollTop).toBe(110);
      expect(container.scrollTop).toBeGreaterThan(0);
    });

    it('does not scroll the containers without scrollContainers', () => {
      const gridster = setupGrid({ scrollContainers: false });
      move(gridster, 395);
      for (let i = 0; i < 5 && frames.length; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBe(0);
    });

    it('does not scroll the containers along the axis a drag does not move along', () => {
      const gridster = setupGrid({ draggable: { axis: 'x' } });
      move(gridster, 395);
      for (let i = 0; i < 5 && frames.length; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBe(0);
    });

    it('does not scroll the containers along an axis whose scroll is disabled', () => {
      const gridster = setupGrid({ disableScrollVertical: true });
      move(gridster, 395);
      for (let i = 0; i < 5 && frames.length; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBe(0);
    });

    it('scrolls a container only in a direction the resize goes', () => {
      const gridster = setupGrid();
      move(gridster, 395, 100, { north: true, south: false, east: false, west: false });
      for (let i = 0; i < 5 && frames.length; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBe(0);

      cancelScroll();
      move(gridster, 395, 100, { north: false, south: true, east: false, west: false });
      runFrames(0);
      runFrames(40);
      expect(container.scrollTop).toBe(20);
    });

    /** removes the layout given by layout() */
    function unlayout(el: HTMLElement): void {
      for (const key of [
        'offsetWidth',
        'offsetHeight',
        'clientWidth',
        'clientHeight',
        'clientTop',
        'clientLeft',
        'scrollWidth',
        'scrollHeight',
        'scrollTop',
        'scrollLeft',
        'getBoundingClientRect'
      ]) {
        delete (el as unknown as Record<string, unknown>)[key];
      }
      el.removeAttribute('style');
    }

    describe('the page', () => {
      const html = document.documentElement;

      /** a page 800px high, with 3000px of content: the pointer at its bottom edge */
      function setupPage(options: Record<string, unknown> = {}) {
        const gridster = setupGrid(options);
        // jsdom has no scrollingElement
        Object.defineProperty(document, 'scrollingElement', { value: html, configurable: true });
        layout(html, { top: 0, left: 0, width: 500, height: 800 }, { width: 500, height: 3000 });
        return gridster;
      }

      afterEach(() => {
        delete (document as unknown as Record<string, unknown>)['scrollingElement'];
        unlayout(html);
        unlayout(document.body);
      });

      it('scrolls the page at the bottom edge of the viewport', () => {
        const gridster = setupPage();
        move(gridster, 795);
        runFrames(0);
        runFrames(40);
        expect(html.scrollTop).toBe(20);
      });

      it('scrolls the page while the pointer is past the bottom of the window', () => {
        const gridster = setupPage();
        move(gridster, 850);
        runFrames(0);
        runFrames(40);
        expect(html.scrollTop).toBe(20);
      });

      it('scrolls a page that asks for smooth scrolling at once, step by step', () => {
        const gridster = setupPage();
        html.style.scrollBehavior = 'smooth';
        const scrollTo = vi.fn((options: ScrollToOptions) => (html.scrollTop = options.top!));
        Object.defineProperty(html, 'scrollTo', { value: scrollTo, configurable: true });
        try {
          move(gridster, 795);
          runFrames(0);
          runFrames(40);
          runFrames(80);
          expect(html.scrollTop).toBe(40);
          expect(scrollTo.mock.calls.map(([options]) => options)).toEqual([
            { top: 20, behavior: 'instant' },
            { top: 40, behavior: 'instant' }
          ]);
        } finally {
          delete (html as unknown as Record<string, unknown>)['scrollTo'];
        }
      });

      it('does not scroll a page whose overflow is hidden, on html or on body', () => {
        for (const locked of [html, document.body]) {
          const gridster = setupPage();
          locked.style.overflowY = 'hidden';
          move(gridster, 795);
          for (let i = 0; i < 5 && frames.length; i++) {
            runFrames(i * 40);
          }
          expect(html.scrollTop).toBe(0);
          cancelScroll();
          root.remove();
          locked.style.overflowY = '';
        }
      });

      it('scrolls a body that scrolls itself, inside an html that does not', () => {
        const gridster = setupPage();
        layout(html, { top: 0, left: 0, width: 500, height: 800 }, { width: 500, height: 800 });
        html.style.overflow = 'hidden';
        document.body.style.overflowY = 'auto';
        layout(document.body, { top: 0, left: 0, width: 500, height: 800 }, { width: 500, height: 3000 });
        move(gridster, 795);
        runFrames(0);
        runFrames(40);
        expect(document.body.scrollTop).toBe(20);
      });

      it('scrolls neither the page nor the containers outside a fixed container of the grid', () => {
        const gridster = setupPage();
        // the container is fixed, at its end, and its bottom edge is at the bottom of the viewport
        container.style.position = 'fixed';
        layout(container, { top: 500, left: 0, width: 500, height: 300 }, { width: 500, height: 2000 }, { top: 1700, left: 0 });
        layout(root, { top: 0, left: 0, width: 500, height: 800 }, { width: 500, height: 1600 });
        move(gridster, 795);
        for (let i = 0; i < 5 && frames.length; i++) {
          runFrames(i * 40);
        }
        expect(root.scrollTop).toBe(0);
        expect(html.scrollTop).toBe(0);
      });
    });

    it('scrolls a container while the grid at its end starts its own scroll again on every move', () => {
      // the grid does not scroll: its content is its height
      const gridster = setupGrid({ maxRows: 4 }, { height: 300, content: 300 });
      for (let i = 0; i < 6; i++) {
        // the item at the bottom of the grid: the grid tries to scroll on each move
        move(gridster, 394 + (i % 2), 280);
        runFrames(i * 40);
      }
      expect(gridster.el.scrollTop).toBe(0);
      expect(container.scrollTop).toBeGreaterThanOrEqual(60);
    });

    it('scrolls a container outside the shadow root the grid is in', () => {
      const gridster = setupGrid();
      const host = document.createElement('div');
      container.appendChild(host);
      host.attachShadow({ mode: 'open' }).appendChild(gridster.el);
      move(gridster, 395);
      runFrames(0);
      runFrames(40);
      expect(container.scrollTop).toBe(20);
    });

    it('scrolls the scroller of a component the grid is slotted into', () => {
      const gridster = setupGrid();
      // the container holds a component whose own scroller is in its shadow root, around a slot
      const host = document.createElement('div');
      container.style.overflowY = '';
      container.appendChild(host);
      const scroller = document.createElement('div');
      scroller.style.overflowY = 'auto';
      scroller.appendChild(document.createElement('slot'));
      host.attachShadow({ mode: 'open' }).appendChild(scroller);
      host.appendChild(gridster.el);
      layout(scroller, { top: 100, left: 0, width: 500, height: 300 }, { width: 500, height: 2000 });
      move(gridster, 395);
      runFrames(0);
      runFrames(40);
      expect(scroller.scrollTop).toBe(20);
    });

    it('lets a grid that grows under the item at the end of its content go first', () => {
      // the grid shows all its content, ending at the container's bottom edge, and can grow to 20 rows
      const gridster = setupGrid({ maxRows: 20, margin: 10 }, { height: 300, content: 300 });
      move(gridster, 395, 280);
      runFrames(0);
      runFrames(40);
      runFrames(80);
      expect(pushedPointer({ clientX: 50, clientY: 395 }).clientY).toBeGreaterThan(395);
      expect(container.scrollTop).toBe(0);
      // the push reaches its limit of one row ahead, and the grid did not grow: the container takes over
      for (let i = 3; i < 12; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBeGreaterThan(0);
    });

    it('scrolls the page at the bottom of the part of it that shows, when it is pinch-zoomed', () => {
      const gridster = setupGrid();
      const html = document.documentElement;
      // the container ends above the pointer
      layout(container, { top: 0, left: 0, width: 500, height: 300 }, { width: 500, height: 2000 });
      Object.defineProperty(document, 'scrollingElement', { value: html, configurable: true });
      Object.defineProperty(window, 'visualViewport', { value: { offsetTop: 0, offsetLeft: 0, width: 500, height: 400 }, configurable: true });
      layout(html, { top: 0, left: 0, width: 500, height: 800 }, { width: 500, height: 3000 });
      try {
        move(gridster, 395);
        runFrames(0);
        runFrames(40);
        expect(html.scrollTop).toBe(20);
      } finally {
        delete (document as unknown as Record<string, unknown>)['scrollingElement'];
        delete (window as unknown as Record<string, unknown>)['visualViewport'];
        unlayout(html);
      }
    });

    it('scrolls a container while the pointer is on its horizontal scrollbar, past its bottom edge', () => {
      const gridster = setupGrid();
      // a 15px scrollbar at the bottom: the content shows down to 385px
      Object.defineProperty(container, 'clientHeight', { value: 285, configurable: true });
      move(gridster, 395);
      runFrames(0);
      runFrames(40);
      expect(container.scrollTop).toBe(20);
    });

    it('does not scroll a container whose scroll does not move the grid, and scrolls the next one out', () => {
      const gridster = setupGrid();
      layout(root, { top: 0, left: 0, width: 500, height: 400 }, { width: 500, height: 900 });
      // the grid stays where it is on screen when the container scrolls: sticky, or placed outside it
      const scrollTop = Object.getOwnPropertyDescriptor(container, 'scrollTop')!;
      let containerScroll = 0;
      Object.defineProperty(container, 'scrollTop', {
        get: () => containerScroll,
        set: (v: number) => (containerScroll = Math.max(0, v)),
        configurable: true
      });
      const rect = gridster.el.getBoundingClientRect;
      gridster.el.getBoundingClientRect = () => {
        const r = rect.call(gridster.el);
        // undo the container's part
        return { ...r, top: r.top + containerScroll, bottom: r.bottom + containerScroll } as DOMRect;
      };
      move(gridster, 395);
      runFrames(0);
      runFrames(40);
      runFrames(80);
      expect(containerScroll).toBe(0);
      expect(root.scrollTop).toBe(40);
      Object.defineProperty(container, 'scrollTop', scrollTop);
    });

    it('scrolls a container while an item that cannot move holds the grid at its end, and the pointer jitters', () => {
      // the grid can grow to 20 rows, but the item does not move there: the push stops one row ahead
      const gridster = setupGrid({ maxRows: 20, margin: 10 }, { height: 300, content: 300 });
      for (let i = 0; i < 16; i++) {
        move(gridster, 394 + (i % 2), 280);
        runFrames(i * 40);
      }
      expect(gridster.rows).toBe(10);
      // held back only while the push ran: 5 frames
      expect(container.scrollTop).toBeGreaterThanOrEqual(160);
    });

    it('scrolls a container that ends at the bottom of the window while the pointer is past it', () => {
      const gridster = setupGrid();
      layout(root, { top: 0, left: 0, width: 500, height: 1000 }, { width: 500, height: 1000 });
      layout(container, { top: 100, left: 0, width: 500, height: 900 }, { width: 500, height: 2000 });
      move(gridster, 1050);
      runFrames(0);
      runFrames(40);
      expect(container.scrollTop).toBe(20);
    });

    it('scrolls a container whose bottom is below the window at the bottom of the window', () => {
      const gridster = setupGrid();
      // under a 64px header, the container is as high as the window: its bottom 64px are below it
      layout(root, { top: 0, left: 0, width: 500, height: 1000 }, { width: 500, height: 1064 });
      root.style.overflowY = 'hidden';
      layout(container, { top: 64, left: 0, width: 500, height: 1000 }, { width: 500, height: 2000 });
      move(gridster, 995);
      runFrames(0);
      runFrames(40);
      expect(container.scrollTop).toBe(20);
    });

    it('scrolls a container at the bottom of the container it shows in, which clips it', () => {
      const gridster = setupGrid();
      // the container is 900px high in an outer one of 600px that clips it: its bottom 400px are hidden
      layout(container, { top: 100, left: 0, width: 500, height: 900 }, { width: 500, height: 2000 });
      move(gridster, 595);
      runFrames(0);
      runFrames(40);
      expect(container.scrollTop).toBe(20);
    });

    it('does not hand over to the grid along an axis where it hides its overflow', () => {
      // the grid scrolls vertically, and its columns are wider than it: its horizontal overflow is hidden
      const gridster = setupGrid({ disableScrollHorizontal: false, maxCols: 9 }, { height: 300, content: 1010 });
      layout(gridster.el, { top: 100, left: 0, width: 500, height: 300 }, { width: 900, height: 1010 });
      container.style.overflow = 'auto';
      layout(container, { top: 100, left: 0, width: 500, height: 300 }, { width: 2000, height: 2000 });
      const event = { clientX: 495, clientY: 250 } as MouseEvent;
      updateScrollPush(gridster as never, event);
      scroll(gridster as never, 0, 0, 100, 100, event, { clientX: 494, clientY: 250 }, vi.fn());
      for (let i = 0; i < 3; i++) {
        runFrames(i * 40);
      }
      expect(gridster.el.scrollLeft).toBe(0);
      expect(container.scrollLeft).toBe(40);
    });

    it('turns the scroll snapping of a container off while it scrolls, until the drag ends', () => {
      const gridster = setupGrid();
      container.style.scrollSnapType = 'y mandatory';
      move(gridster, 395);
      runFrames(0);
      runFrames(40);
      expect(container.style.scrollSnapType).toBe('none');
      expect(container.scrollTop).toBe(20);
      cancelScroll();
      expect(container.style.scrollSnapType).toBe('y mandatory');
    });

    it('does not scroll a container that ends above the pointer', () => {
      const gridster = setupGrid();
      move(gridster, 600);
      for (let i = 0; i < 5 && frames.length; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBe(0);
    });

    it('hands over to the grid when a container brings its edge to the pointer held still', () => {
      // the grid is 300px high, from 300px down, and shows 1010px of content: its bottom is below the container's
      const gridster = setupGrid({ maxRows: 10, margin: 10 }, { height: 300, content: 1010 });
      layout(gridster.el, { top: 300, left: 0, width: 500, height: 300 }, { width: 500, height: 1010 });
      // the item at the top of the grid, the pointer at the container's bottom edge
      move(gridster, 395, 0);
      for (let i = 0; i < 30; i++) {
        runFrames(i * 40);
      }
      // the container scrolled the grid's bottom edge up to the pointer, then the grid scrolled itself
      expect(container.scrollTop).toBeGreaterThanOrEqual(200);
      expect(container.scrollTop).toBeLessThanOrEqual(220);
      expect(gridster.el.scrollTop).toBeGreaterThan(100);
    });

    it('hands over to the grid with its own scroll limit, not one of an earlier drag', () => {
      // an earlier drag in a grid that cannot scroll: 2 rows of 100px in 300px
      const earlier = setupGrid({ maxRows: 2, margin: 10 }, { height: 300, content: 300 });
      move(earlier, 395, 280);
      for (let i = 0; i < 4; i++) {
        runFrames(i * 40);
      }
      cancelScroll();
      root.remove();
      frames = [];

      const gridster = setupGrid({ maxRows: 10, margin: 10 }, { height: 300, content: 1010 });
      layout(gridster.el, { top: 300, left: 0, width: 500, height: 300 }, { width: 500, height: 1010 });
      move(gridster, 395, 0);
      for (let i = 0; i < 30; i++) {
        runFrames(i * 40);
      }
      expect(gridster.el.scrollTop).toBeGreaterThan(100);
    });

    it('stops a container only along the axis whose scroll does not move the grid', () => {
      const gridster = setupGrid({ disableScrollHorizontal: false });
      container.style.overflow = 'auto';
      layout(container, { top: 100, left: 0, width: 500, height: 300 }, { width: 2000, height: 2000 });
      // the grid is sticky at the top of the container: it moves with its horizontal scroll only
      const rect = gridster.el.getBoundingClientRect;
      gridster.el.getBoundingClientRect = () => {
        const r = rect.call(gridster.el);
        return { ...r, top: r.top + container.scrollTop, bottom: r.bottom + container.scrollTop } as DOMRect;
      };
      // the pointer at the container's bottom right corner
      const event = { clientX: 495, clientY: 395 } as MouseEvent;
      updateScrollPush(gridster as never, event);
      scroll(gridster as never, 0, 100, 100, 100, event, { clientX: 494, clientY: 394 }, vi.fn());
      for (let i = 0; i < 4; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBe(0);
      expect(container.scrollLeft).toBe(60);
    });

    describe('the page, measured from the window', () => {
      afterEach(() => {
        delete (document as unknown as Record<string, unknown>)['scrollingElement'];
        delete (document as unknown as Record<string, unknown>)['compatMode'];
        document.documentElement.removeAttribute('dir');
        unlayout(document.body);
      });

      for (const side of ['left', 'right'] as const) {
        it(`scrolls a right-to-left page at its left edge, with the scrollbar on the ${side}`, () => {
          const html = document.documentElement;
          const gridster = setupGrid({ disableScrollHorizontal: false });
          html.setAttribute('dir', 'rtl');
          // a 24px scrollbar: the window is 1024px wide
          layout(html, { top: 0, left: 0, width: 1000, height: 1000 }, { width: 3000, height: 1000 }, { top: 0, left: 100 });
          Object.defineProperty(document, 'scrollingElement', { value: html, configurable: true });
          // there is no element on the scrollbar
          Object.defineProperty(document, 'elementFromPoint', {
            value: (x: number) => ((side === 'left' ? x < 24 : x >= 1000) ? null : document.body),
            configurable: true
          });
          try {
            // the left edge of the content, which starts after a scrollbar on the left
            const edge = side === 'left' ? 30 : 5;
            const event = { clientX: edge, clientY: 700 } as MouseEvent;
            updateScrollPush(gridster as never, event);
            scroll(gridster as never, 0, 100, 100, 100, event, { clientX: edge + 1, clientY: 700 }, vi.fn());
            runFrames(0);
            runFrames(40);
            expect(window.innerWidth).toBe(1024);
            expect(html.scrollLeft).toBe(80);
            cancelScroll();
            // 20px from the right edge of the content does not scroll
            const right = side === 'left' ? 1004 : 980;
            const away = { clientX: right, clientY: 700 } as MouseEvent;
            updateScrollPush(gridster as never, away);
            scroll(gridster as never, 0, 100, 100, 100, away, { clientX: right - 1, clientY: 700 }, vi.fn());
            for (let i = 0; i < 4 && frames.length; i++) {
              runFrames(i * 40);
            }
            expect(html.scrollLeft).toBe(80);
          } finally {
            delete (document as unknown as Record<string, unknown>)['elementFromPoint'];
          }
        });
      }

      it('finds a scrollbar on the left of a right-to-left page from where html starts', () => {
        const html = document.documentElement;
        const gridster = setupGrid({ disableScrollHorizontal: false });
        html.setAttribute('dir', 'rtl');
        // html starts after a 24px scrollbar on the left
        layout(html, { top: 0, left: 24, width: 1000, height: 1000 }, { width: 3000, height: 1000 }, { top: 0, left: 100 });
        Object.defineProperty(document, 'scrollingElement', { value: html, configurable: true });
        const event = { clientX: 30, clientY: 700 } as MouseEvent;
        updateScrollPush(gridster as never, event);
        scroll(gridster as never, 0, 100, 100, 100, event, { clientX: 31, clientY: 700 }, vi.fn());
        runFrames(0);
        runFrames(40);
        expect(html.scrollLeft).toBe(80);
      });

      it('scrolls a page in quirks mode at the bottom of the window, not of its content', () => {
        const gridster = setupGrid();
        const body = document.body;
        // in quirks mode body scrolls the page, and html is as high as the content
        Object.defineProperty(document, 'compatMode', { value: 'BackCompat', configurable: true });
        Object.defineProperty(document, 'scrollingElement', { value: body, configurable: true });
        layout(document.documentElement, { top: 0, left: 0, width: 1000, height: 3000 }, { width: 1000, height: 3000 });
        layout(body, { top: 0, left: 0, width: 1000, height: 768 }, { width: 1000, height: 3000 });
        expect(window.innerHeight).toBe(768);
        move(gridster, 765);
        runFrames(0);
        runFrames(40);
        expect(body.scrollTop).toBe(20);
      });
    });

    it('does not scroll the containers with a scrollSpeed of 0', () => {
      const gridster = setupGrid({ scrollSpeed: 0 });
      move(gridster, 395);
      for (let i = 0; i < 5 && frames.length; i++) {
        runFrames(i * 40);
      }
      expect(container.scrollTop).toBe(0);
    });

    it('stops when the drag ends', () => {
      const gridster = setupGrid();
      move(gridster, 395);
      runFrames(0);
      cancelScroll();
      expect(window.cancelAnimationFrame).toHaveBeenCalled();
    });
  });
});
