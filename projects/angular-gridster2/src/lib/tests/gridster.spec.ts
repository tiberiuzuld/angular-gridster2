import { NO_ERRORS_SCHEMA, provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Gridster } from '../gridster';
import { GridsterItem } from '../gridsterItem';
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
});
