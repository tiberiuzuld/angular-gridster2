import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
  OnDestroy,
  OnInit,
  output,
  Renderer2,
  signal,
  Signal,
  untracked,
  ViewEncapsulation
} from '@angular/core';

import { Gridster } from './gridster';
import { GridsterDraggable } from './gridsterDraggable';
import { GridsterItemKeyboard } from './gridsterKeyboard';
import type { GridsterItemConfig, GridsterItemPlace, ResizableHandles } from './gridsterItemConfig';
import { GridsterResizable } from './gridsterResizable';
import { GridsterUtils } from './gridsterUtils';

@Component({
  selector: 'gridster-item',
  templateUrl: './gridsterItem.html',
  styleUrls: ['./gridsterItem.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    '[style.z-index]': `zIndex()`,
    '[class.gridster-item-selected]': `isSelected()`,
    '[class.gridster-item-layer-focused]': `isLayerFocused()`
  }
})
export class GridsterItem implements OnInit, OnDestroy {
  item = input.required<GridsterItemConfig>();
  itemInit = output<{
    item: GridsterItemConfig;
    itemComponent: GridsterItem;
  }>();
  itemChange = output<{
    item: GridsterItemConfig;
    itemComponent: GridsterItem;
    /** where the item was and its size, before this change */
    previous: GridsterItemPlace;
  }>();
  /** pushed to another place by a drag or a resize, while it goes on; also when it goes back */
  itemPush = output<{
    item: GridsterItemConfig;
    itemComponent: GridsterItem;
    place: { x: number; y: number };
  }>();
  itemResize = output<{
    item: GridsterItemConfig;
    itemComponent: GridsterItem;
  }>();

  readonly cdRef = inject(ChangeDetectorRef);
  readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly gridster = inject(Gridster);
  readonly renderer = inject(Renderer2);
  private readonly zone = inject(NgZone);

  $item: Signal<GridsterItemConfig> = computed<GridsterItemConfig>(() => {
    return GridsterUtils.merge({}, this.item(), {
      cols: undefined,
      rows: undefined,
      x: undefined,
      y: undefined,
      layerIndex: undefined,
      dragEnabled: undefined,
      pushEnabled: undefined,
      resizeEnabled: undefined,
      compactEnabled: undefined,
      itemAspectRatio: undefined,
      maxItemRows: undefined,
      minItemRows: undefined,
      maxItemCols: undefined,
      minItemCols: undefined,
      maxItemArea: undefined,
      minItemArea: undefined,
      resizableHandles: {
        s: undefined,
        e: undefined,
        n: undefined,
        w: undefined,
        se: undefined,
        ne: undefined,
        sw: undefined,
        nw: undefined
      }
    });
  });
  top: number;
  left: number;
  width: number;
  height: number;
  drag: GridsterDraggable = new GridsterDraggable(this, this.gridster, this.zone, this.cdRef);
  resize: GridsterResizable = new GridsterResizable(this, this.gridster, this.zone);
  keyboard = new GridsterItemKeyboard(this, this.gridster);
  notPlaced: boolean;
  init: boolean;
  /** where the app last knew the item to be: the previous place of the next change, see itemChanged() */
  private reported: GridsterItemPlace | null = null;
  isMoving = signal(false);
  isResizing = signal(false);
  /** selected, see Selectable */
  isSelected = signal(false);

  /** a new layerIndex written into the item's object, which its signal does not see, see layerChanged() */
  private readonly layerVersion = signal(0);

  zIndex = computed(() => {
    this.layerVersion();
    // every layer takes two z-index steps: one for its items at rest and one for the item being moved,
    // so a moving item is above the rest of its own layer and still below the layer above it
    // the focused layer is one above the highest there is
    const layer = this.isLayerFocused() ? this.gridster.$options().maxLayerIndex + 1 : this.getLayerIndex();
    const base = layer * 2 + this.gridster.$options().baseLayerIndex;
    return this.isMoving() || this.isResizing() ? base + 1 : base;
  });

  /** the item is on the layer that shows above the others, see focusedLayerIndex */
  isLayerFocused = computed(() => {
    this.layerVersion();
    const $options = this.gridster.$options();
    return $options.allowMultiLayer && $options.focusedLayerIndex !== null && this.getLayerIndex() === $options.focusedLayerIndex;
  });

  constructor() {
    effect(() => {
      this.$item();
      if (this.init) {
        untracked(() => {
          // the app gives the item a place: the next change is from there
          this.reported = this.place();
          this.setSize();
          // a new place from the app, with no layout after it
          this.gridster.scheduleOrderItemsInDom();
          // the cells it takes now are not free
          this.gridster.emptyCell?.refreshHover();
        });
      } else {
        this.gridster.calculateLayout$.next();
      }
    });
  }

  ngOnInit(): void {
    // the place the app asked for: the grid can change it as it adds the item
    this.reported = this.place();
    this.gridster.addItem(this);
  }

  ngOnDestroy(): void {
    this.gridster.removeItem(this);
    this.keyboard.destroy();
    this.drag.destroy();
    this.resize.destroy();
    this.drag = this.resize = this.keyboard = null!;
  }

  setSize(): void {
    this.renderer.setStyle(this.el, 'display', this.notPlaced ? '' : 'block');
    this.gridster.gridRenderer.updateItem(this.el, this.$item(), this.renderer);
    this.updateItemSize();
  }

  updateItemSize(): void {
    const options = this.gridster.options();
    const $options = this.gridster.$options();
    const $item = this.$item();
    const top = $item.y * this.gridster.curRowHeight;
    const left = $item.x * this.gridster.curColWidth;
    const width = $item.cols * this.gridster.curColWidth - $options.margin;
    const height = $item.rows * this.gridster.curRowHeight - $options.margin;

    this.top = top;
    this.left = left;

    const item = this.item();
    // the size is stored before the init callbacks run, so they can read it
    const sizeChanged = width !== this.width || height !== this.height;
    this.width = width;
    this.height = height;
    if (!this.init && width > 0 && height > 0) {
      this.init = true;
      this.reported = this.place();
      if (item.initCallback) {
        item.initCallback(item, this);
      }
      if (options.itemInitCallback) {
        options.itemInitCallback(item, this);
      }
      this.itemInit.emit({ item, itemComponent: this });
      if ($options.scrollToNewItems) {
        this.el.scrollIntoView({
          block: 'end',
          inline: 'nearest',
          behavior: 'smooth'
        });
      }
    }
    if (sizeChanged) {
      if (options.itemResizeCallback) {
        options.itemResizeCallback(item, this);
      }
      this.itemResize.emit({ item, itemComponent: this });
    }
  }

  itemChanged(): void {
    const options = this.gridster.options();
    const item = this.item();
    const previous = this.reported ?? this.place();
    this.reported = this.place();
    if (options.itemChangeCallback) {
      options.itemChangeCallback(item, this, previous);
    }
    this.itemChange.emit({ item, itemComponent: this, previous });
  }

  /** a drag or a resize pushed the item to another place, or back, see GridsterPush */
  pushed(place: { x: number; y: number }): void {
    const item = this.item();
    this.gridster.options().itemPushCallback?.(item, this, place);
    this.itemPush.emit({ item, itemComponent: this, place });
  }

  /** the place and the size of the item in the app's config */
  private place(): GridsterItemPlace {
    const item = this.item();
    return { x: item.x || 0, y: item.y || 0, cols: item.cols || 1, rows: item.rows || 1 };
  }

  checkItemChanges(newValue: GridsterItemConfig, oldValue: GridsterItemConfig): void {
    if (newValue.rows === oldValue.rows && newValue.cols === oldValue.cols && newValue.x === oldValue.x && newValue.y === oldValue.y) {
      return;
    }
    const $item = this.$item();
    if (this.gridster.checkCollision($item)) {
      $item.x = oldValue.x || 0;
      $item.y = oldValue.y || 0;
      $item.cols = oldValue.cols || 1;
      $item.rows = oldValue.rows || 1;
      this.setSize();
    } else {
      const item = this.item();
      item.cols = $item.cols;
      item.rows = $item.rows;
      item.x = $item.x;
      item.y = $item.y;
      this.gridster.calculateLayout$.next();
      this.itemChanged();
    }
  }

  canBeDragged(): boolean {
    const gridDragEnabled = this.gridster.$options().draggable.enabled;
    const $item = this.$item();
    const itemDragEnabled = $item.dragEnabled === undefined ? gridDragEnabled : $item.dragEnabled;
    return !this.gridster.mobile && gridDragEnabled && itemDragEnabled;
  }

  canBeResized(): boolean {
    const gridResizable = this.gridster.$options().resizable.enabled;
    const $item = this.$item();
    const itemResizable = $item.resizeEnabled === undefined ? gridResizable : $item.resizeEnabled;
    return !this.gridster.mobile && gridResizable && itemResizable;
  }

  getResizableHandles(): ResizableHandles {
    const gridResizableHandles = this.gridster.$options().resizable.handles;
    const itemResizableHandles = this.$item().resizableHandles;
    // use grid settings if no settings are provided for the item.
    if (itemResizableHandles === undefined) {
      return gridResizableHandles;
    }
    // else merge the settings
    return {
      ...gridResizableHandles,
      ...itemResizableHandles
    };
  }

  bringToFront(offset: number): void {
    if (offset && offset <= 0) {
      return;
    }
    const layerIndex = this.getLayerIndex();
    const topIndex = this.gridster.$options().maxLayerIndex;
    if (layerIndex < topIndex) {
      const targetIndex = offset ? layerIndex + offset : topIndex;
      this.item().layerIndex = this.$item().layerIndex = targetIndex > topIndex ? topIndex : targetIndex;
      this.layerChanged();
    }
  }

  sendToBack(offset: number): void {
    if (offset && offset <= 0) {
      return;
    }
    const layerIndex = this.getLayerIndex();
    if (layerIndex > 0) {
      const targetIndex = offset ? layerIndex - offset : 0;
      this.item().layerIndex = this.$item().layerIndex = targetIndex < 0 ? 0 : targetIndex;
      this.layerChanged();
    }
  }

  /** takes the layerIndex of the item's object, written into it in place, and stacks the item by it */
  layerChanged(): void {
    this.$item().layerIndex = this.item().layerIndex;
    this.layerVersion.update(version => version + 1);
  }

  private getLayerIndex(): number {
    const item = this.item();
    if (item.layerIndex !== undefined) {
      return item.layerIndex;
    }
    if (this.gridster.$options().defaultLayerIndex !== undefined) {
      return this.gridster.$options().defaultLayerIndex;
    }
    return 0;
  }

  protected readonly JSON = JSON;
}
