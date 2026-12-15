import { cancelScroll, scroll } from '../gridsterScroll';

describe('gridsterScroll', () => {
  let frames: ((timestamp: number) => void)[];

  function makeGridster(scrollTop: number, maxRows = 100) {
    return {
      $options: () => ({
        scrollSensitivity: 10,
        scrollSpeed: 20,
        disableScrollVertical: false,
        disableScrollHorizontal: true,
        dirType: 'ltr',
        maxRows,
        margin: 10
      }),
      curRowHeight: 100,
      el: { offsetWidth: 500, offsetHeight: 500, scrollLeft: 0, scrollTop }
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
    expect(calculate).toHaveBeenLastCalledWith({ clientX: 50, clientY: 15 });

    runFrame(80);
    expect(gridster.el.scrollTop).toBe(0);
    expect(calculate).toHaveBeenLastCalledWith({ clientX: 50, clientY: 5 });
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
    expect(calculate).toHaveBeenLastCalledWith({ clientX: 50, clientY: 415 });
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
          disableScrollVertical: true,
          disableScrollHorizontal: false,
          dirType,
          maxCols,
          margin: 10
        }),
        curColWidth: 100,
        el: { offsetWidth: 500, offsetHeight: 500, scrollLeft, scrollTop: 0 }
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
      // the pointer moves with the content, to the left
      expect(calculate).toHaveBeenLastCalledWith({ clientX: -15, clientY: 50 });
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
});
