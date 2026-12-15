import { cancelScroll, pushedPointer, scroll } from '../gridsterScroll';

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
});
