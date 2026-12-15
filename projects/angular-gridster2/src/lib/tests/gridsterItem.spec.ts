import { Component, provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { Gridster } from '../gridster';
import { GridsterConfig } from '../gridsterConfig';
import { GridsterItem } from '../gridsterItem';
import { GridsterItemConfig } from '../gridsterItemConfig';

@Component({
  imports: [Gridster, GridsterItem],
  template: `
    <gridster [options]="options">
      @for (item of items; track item) {
        <gridster-item [item]="item" />
      }
    </gridster>
  `
})
class Host {
  options: GridsterConfig = {};
  items: GridsterItemConfig[] = [];
}

describe('gridster item', () => {
  let fixture: ComponentFixture<Host>;

  async function render(options: GridsterConfig, items: GridsterItemConfig[]): Promise<GridsterItem[]> {
    await TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()], imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    fixture.componentInstance.options = options;
    fixture.componentInstance.items = items;
    await fixture.whenStable();
    return fixture.debugElement.queryAll(By.directive(GridsterItem)).map(el => el.componentInstance as GridsterItem);
  }

  describe('layers', () => {
    const multiLayer: GridsterConfig = { allowMultiLayer: true, defaultLayerIndex: 0, baseLayerIndex: 1, maxLayerIndex: 2 };

    it('keeps the default z-index for a grid with one layer', async () => {
      const [item] = await render({}, [{ x: 0, y: 0, cols: 1, rows: 1 }]);

      expect(item.zIndex()).toBe(1);
      item.isMoving.set(true);
      expect(item.zIndex()).toBe(2);
    });

    it('keeps a moving item below the items of the layer above', async () => {
      const [lower, upper] = await render(multiLayer, [
        { x: 0, y: 0, cols: 1, rows: 1, layerIndex: 1 },
        { x: 1, y: 0, cols: 1, rows: 1, layerIndex: 2 }
      ]);

      lower.isMoving.set(true);
      expect(lower.zIndex()).toBeLessThan(upper.zIndex());

      lower.isMoving.set(false);
      lower.isResizing.set(true);
      expect(lower.zIndex()).toBeLessThan(upper.zIndex());
    });

    it('puts a moving item above the other items of its own layer', async () => {
      const [moving, resting] = await render(multiLayer, [
        { x: 0, y: 0, cols: 1, rows: 1, layerIndex: 1 },
        { x: 1, y: 0, cols: 1, rows: 1, layerIndex: 1 }
      ]);

      moving.isMoving.set(true);
      expect(moving.zIndex()).toBeGreaterThan(resting.zIndex());
    });

    it('starts the layers at baseLayerIndex', async () => {
      const [item] = await render({ ...multiLayer, baseLayerIndex: 5 }, [{ x: 0, y: 0, cols: 1, rows: 1, layerIndex: 0 }]);

      expect(item.zIndex()).toBe(5);
    });
  });

  it('gives the init callbacks the size of the item (#624)', async () => {
    const sizes: (number | undefined)[][] = [];
    const record = (_item: GridsterItemConfig, component: GridsterItem): number => sizes.push([component.width, component.height]);

    await render({ gridType: 'fixed', fixedColWidth: 100, fixedRowHeight: 50, margin: 10, itemInitCallback: record }, [
      { x: 0, y: 0, cols: 2, rows: 3, initCallback: record }
    ]);
    // adding an item lays out the grid on a timer
    await new Promise(resolve => setTimeout(resolve));
    await fixture.whenStable();

    // 2 columns of 110px and 3 rows of 60px, less one margin
    expect(sizes).toEqual([
      [210, 170],
      [210, 170]
    ]);
  });
});
