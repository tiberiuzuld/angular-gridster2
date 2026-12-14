import { GridsterPushResize } from '../gridsterPushResize';

describe('GridsterPushResize', () => {
  it('restores the full saved geometry of push-resized items', () => {
    const saved = { x: 1, y: 2, cols: 3, rows: 4 };
    const current = { x: 2, y: 3, cols: 1, rows: 1 };
    const pushedItem = {
      item: () => saved,
      $item: () => current,
      setSize: vi.fn()
    };
    const pushResize = new GridsterPushResize({ gridster: {} } as never);
    (pushResize as unknown as { pushedItems: unknown[] }).pushedItems = [pushedItem];

    pushResize.restoreItems();

    expect(current).toEqual(saved);
    expect(pushedItem.setSize).toHaveBeenCalledOnce();
  });
});
