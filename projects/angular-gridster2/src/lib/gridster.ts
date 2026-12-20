import { isPlatformBrowser, NgStyle } from '@angular/common';
import {
  AfterContentInit,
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
  PLATFORM_ID,
  Renderer2,
  signal,
  Signal,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation
} from '@angular/core';
import { debounceTime, Subject, switchMap, takeUntil, timer } from 'rxjs';

import { GridsterCompact } from './gridsterCompact';
import { registerGrid } from './gridsterDragOut';
import type { GridsterApi, GridsterConfig, GridsterConfigStrict } from './gridsterConfig';
import { GridType } from './gridsterConfig';
import { GridsterConfigService } from './gridsterConfig.constant';
import { GridsterEmptyCell } from './gridsterEmptyCell';
import { GridsterItem } from './gridsterItem';
import { GridsterItemConfig } from './gridsterItemConfig';
import { GridsterPlacer } from './gridsterPlacer';
import { GridsterPreview } from './gridsterPreview';
import { GridsterRenderer } from './gridsterRenderer';
import { GridsterSelection } from './gridsterSelection';
import { GridsterUtils } from './gridsterUtils';

@Component({
  // the name apps use
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'gridster',
  templateUrl: './gridster.html',
  styleUrl: './gridster.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [NgStyle, GridsterPreview]
})
export class Gridster implements AfterContentInit, OnInit, OnDestroy {
  readonly renderer = inject(Renderer2);
  readonly cdRef = inject(ChangeDetectorRef);
  readonly zone = inject(NgZone);
  readonly elRef = inject<ElementRef<HTMLElement>>(ElementRef);
  /** not server rendering: there is a document, a focus and a mouse */
  readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly api: GridsterApi = {
    calculateLayout: () => this.calculateLayout(),
    resize: () => this.onResize(),
    getNextPossiblePosition: (newItem: GridsterItemConfig, startingFrom?: { y?: number; x?: number }) =>
      this.getNextPossiblePosition(newItem, startingFrom),
    getFirstPossiblePosition: (item: GridsterItemConfig) => this.getFirstPossiblePosition(item),
    getLastPossiblePosition: (item: GridsterItemConfig) => this.getLastPossiblePosition(item),
    getItemComponent: (item: GridsterItemConfig) => this.getItemComponent(item),
    updateItem: (item, change, options) => this.placer.updateItem(item, change, options),
    addItem: (item, options) => this.placer.addItem(item, options),
    canPlace: (item, change, options) => this.placer.canPlace(item, change, options),
    getSelectedItems: () => this.selection.items(),
    setSelectedItems: (items: GridsterItemConfig[]) => this.selection.select(items)
  };

  gridsterPreview = viewChild.required(GridsterPreview);
  /** all the previews: the one of the grid, and those of guestPlaces */
  private readonly previews = viewChildren(GridsterPreview);
  private readonly emptyCellHoverEl = viewChild.required<ElementRef<HTMLElement>>('emptyCellHover');

  options = input.required<GridsterConfig>();
  $options = computed<GridsterConfigStrict>(() =>
    GridsterUtils.merge(JSON.parse(JSON.stringify(GridsterConfigService)), this.options(), GridsterConfigService)
  );

  movingItem: GridsterItemConfig | null;
  /**
   * An item of another grid that is dragged over this one and has a place in it, see GridsterDragOut: the items
   * of this grid keep off its cells. All there is of it is where it is.
   */
  guest: GridsterItem | null = null;
  /** items added with addItem() of the api that are not rendered yet: they have their cells, and can be pushed */
  arriving: GridsterItem[] = [];
  /** how many drops are being saved or undone: the items are not all at their places, see settle() */
  settling = 0;
  /**
   * where the dragged item is inserted on the drop, see Draggable.insertLine: shown as a line above those cells,
   * or before them with column
   */
  insertLine: { x: number; y: number; cols: number; rows: number; column: boolean } | null = null;
  el: HTMLElement = this.elRef.nativeElement;
  mobile = false;
  curWidth = 0;
  curHeight = 0;
  grid: GridsterItem[] = [];
  columns = 0;
  rows = 0;
  /** the axes along which the cells have their smallest size and the grid scrolls, see keepMinCellSize() */
  minSized = { x: false, y: false };
  private scrollbars: { ratio: number; x: number; y: number } | null = null;
  curColWidth = 0;
  curRowHeight = 0;
  gridColumns = [];
  gridRows = [];
  windowResize: (() => void) | null;
  /** stops watching the size of the grid element */
  private elementResize: (() => void) | null = null;
  /** an item is being dragged or resized */
  get dragInProgress(): boolean {
    return this._dragInProgress;
  }
  set dragInProgress(value: boolean) {
    if (value && !this._dragInProgress) {
      // the largest size of the grid since the drag or resize started: it does not shrink below it until the end
      this.dragStartRows = this.rows;
      this.dragStartColumns = this.columns;
    }
    this._dragInProgress = value;
    if (value) {
      // no hover on the free cells while an item moves
      this.emptyCell?.refreshHover();
    } else {
      // the order waited for the end of the drag
      this.scheduleOrderItemsInDom();
    }
    if (!value && this.releaseGutterPending) {
      // a layout during the drag left the space kept for the scrollbar, and the drag may end without one: the
      // size check lets go of it, and lays out again for the new width, as for a size change during a drag
      this.resize$.next();
    }
    if (!value && this.resizePending) {
      // the size changed during the drag or resize: check it now that it has ended
      this.resizePending = false;
      this.resize$.next();
    }
  }
  private _dragInProgress = false;
  /** a drag has ended and waits for the stop callback to keep or undo it: no other drag starts until then */
  private _dropPending = false;
  get dropPending(): boolean {
    return this._dropPending;
  }
  set dropPending(value: boolean) {
    this._dropPending = value;
    if (!value) {
      // the order waited for the decision
      this.scheduleOrderItemsInDom();
    }
  }
  private orderQueued = false;
  /** the order after an edit in an item that would move, see orderItemsInDom() */
  private orderAfterEdit: { el: Element; stop: () => void } | null = null;
  /** sees the app move the item elements, as when it reorders its list, with no layout after it */
  private domOrderObserver: MutationObserver | null = null;
  /** what a screen reader reads as an item is moved with the keyboard, see GridsterDraggable.announce() */
  readonly announcement = signal('');
  /** the cells the others of the group of an item of another grid would get here, as it is dragged over this one */
  readonly guestPlaces = signal<GridsterItemConfig[]>([]);
  /** how far the far edges of the dragged item reach, in cells and parts of one, see dragGrowThreshold */
  dragReach: { x: number; y: number } | null = null;
  private dragStartRows = 0;
  private dragStartColumns = 0;
  /** a size check arrived while an item was dragged or resized */
  private resizePending = false;
  /** the size the grid had before it was last laid out for a new size, and the size of its element then */
  private lastResize: { width: number; height: number; offsetWidth: number; offsetHeight: number } | null = null;
  /**
   * The space for the vertical scrollbar is kept, as the grid showed and hid it with every layout: what the
   * content was then, to let go of it once that changes
   */
  private scrollbarGutter: {
    rows: number;
    columns: number;
    items: number;
    offsetWidth: number;
    offsetHeight: number;
    layout: string;
  } | null = null;
  /** the next layout lets go of the space kept for the scrollbar, before it measures the grid */
  private releaseGutterPending = false;
  emptyCell: GridsterEmptyCell = new GridsterEmptyCell(this);
  compact: GridsterCompact = new GridsterCompact(this);
  selection: GridsterSelection = new GridsterSelection(this);
  gridRenderer: GridsterRenderer = new GridsterRenderer(this);
  readonly placer = new GridsterPlacer(this);

  calculateLayout$ = new Subject<void>();

  private resize$ = new Subject<void>();
  private destroy$ = new Subject<void>();

  constructor() {
    registerGrid(this);
    effect(() => {
      const $options = this.$options();
      if (!$options.disableWindowResize && !this.windowResize) {
        this.windowResize = this.renderer.listen('window', 'resize', this.onResize);
      } else if ($options.disableWindowResize && this.windowResize) {
        this.windowResize();
        this.windowResize = null;
      }
      if (!$options.disableWindowResize && !this.elementResize) {
        this.elementResize = this.observeElementResize();
      } else if ($options.disableWindowResize && this.elementResize) {
        this.elementResize();
        this.elementResize = null;
      }
      this.emptyCell.updateOptions();
      untracked(() => this.selection.updateOptions());
      // for the app to style the layers that are not the focused one
      if ($options.allowMultiLayer && $options.focusedLayerIndex !== null) {
        this.renderer.addClass(this.el, 'gridster-layer-focused');
      } else {
        this.renderer.removeClass(this.el, 'gridster-layer-focused');
      }
      this.columns = $options.minCols;
      this.rows = $options.minRows + $options.addEmptyRowsCount;
      this.setGridSize();
      this.calculateLayout();
    });
  }

  // ------ Function for swapWhileDragging option

  // identical to checkCollision() except that here we add boundaries.
  static checkCollisionTwoItemsForSwaping(item: GridsterItemConfig, item2: GridsterItemConfig): boolean {
    // if the cols or rows of the items are 1 , doesn't make any sense to set a boundary. Only if the item is bigger we set a boundary
    const horizontalBoundaryItem1 = item.cols === 1 ? 0 : 1;
    const horizontalBoundaryItem2 = item2.cols === 1 ? 0 : 1;
    const verticalBoundaryItem1 = item.rows === 1 ? 0 : 1;
    const verticalBoundaryItem2 = item2.rows === 1 ? 0 : 1;
    return (
      item.x + horizontalBoundaryItem1 < item2.x + item2.cols &&
      item.x + item.cols > item2.x + horizontalBoundaryItem2 &&
      item.y + verticalBoundaryItem1 < item2.y + item2.rows &&
      item.y + item.rows > item2.y + verticalBoundaryItem2
    );
  }

  checkCollisionTwoItems(item: GridsterItemConfig, item2: GridsterItemConfig): boolean {
    const collision = item.x < item2.x + item2.cols && item.x + item.cols > item2.x && item.y < item2.y + item2.rows && item.y + item.rows > item2.y;
    if (!collision) {
      return false;
    }
    if (!this.$options().allowMultiLayer) {
      return true;
    }
    const defaultLayerIndex = this.$options().defaultLayerIndex;
    const layerIndex = item.layerIndex === undefined ? defaultLayerIndex : item.layerIndex;
    const layerIndex2 = item2.layerIndex === undefined ? defaultLayerIndex : item2.layerIndex;
    return layerIndex === layerIndex2;
  }

  /** runs the end of a drag or resize: the api takes no calls from the callbacks of the app until it is over */
  settle(end: () => void): void {
    this.settling++;
    try {
      end();
    } finally {
      this.settling--;
    }
  }

  ngAfterContentInit(): void {
    this.placer.ready = true;
  }

  ngOnInit(): void {
    const options = this.options();
    if (options.initCallback) {
      options.initCallback(this, this.api);
    }

    this.calculateLayout$.pipe(debounceTime(0), takeUntil(this.destroy$)).subscribe(() => this.calculateLayout());

    this.resize$
      .pipe(
        // Cancel previously scheduled DOM timer if `calculateLayout()` has been called
        // within this time range.
        switchMap(() => timer(100)),
        takeUntil(this.destroy$)
      )
      .subscribe(() => {
        if (this.dragInProgress) {
          // a new cell size in the middle of a drag or resize would move the item away from the pointer:
          // the check runs again once it has ended
          this.resizePending = true;
          return;
        }
        this.zone.run(() => this.resize());
      });
  }

  /**
   * Watches the size of the grid element, which also changes without a window resize: a tab or dialog
   * that becomes visible, a side panel that opens. A change goes through the same delayed size check
   * as the one after every layout, so it is throttled and does not react to its own scrollbar.
   */
  private observeElementResize(): (() => void) | null {
    if (typeof ResizeObserver !== 'function') {
      return null;
    }
    // outside the zone: an animated container reports a new size on every frame
    return this.zone.runOutsideAngular(() => {
      const observer = new ResizeObserver(() => this.resize$.next());
      observer.observe(this.el);
      return () => observer.disconnect();
    });
  }

  private resize(): void {
    if (this.releaseGutterPending && !this.dragInProgress) {
      this.releaseScrollbarGutter();
    }
    // has to measure exactly like setGridSize(): comparing a client size with a stored offset size
    // reports a change on every pass when the element has a border or a scrollbar, and never settles
    const { width, height } = this.measureGridSize();
    // a hidden grid, or one that collapsed while its rows are sized from its height, has nothing to lay
    // out; it is laid out again when it gets its size back
    if (!this.hasRoomForCells()) {
      return;
    }
    // a grid that scrolls for the smallest size of its cells knows its scrollbars: it follows every size
    const minSized = this.minSized.x || this.minSized.y;
    if ((width === this.curWidth && height === this.curHeight) || (!minSized && !this.checkIfToResize())) {
      return;
    }
    // A layout for a width can change the width itself: the taller content shows a scrollbar, which takes
    // the width away, and the content laid out for the smaller width no longer needs the scrollbar, and so
    // on. Back to the width of the layout before, as a scrollbar appeared inside an element that kept its
    // size: the space for the scrollbar is kept, so the grid stays at the smaller width (#669, #899). It
    // lets go of it when the rows, columns, items or the size of the element change
    const last = this.lastResize;
    // not in the mobile layout, where the height of every item follows the width: there the content
    // changes height in ways the grid does not keep track of
    if (
      !this.scrollbarGutter &&
      !this.mobile &&
      this.ownsScrollbarGutter() &&
      last &&
      last.width === width &&
      last.height === height &&
      this.shrankInside(width, height, last)
    ) {
      this.renderer.setStyle(this.el, 'scrollbar-gutter', 'stable');
      this.scrollbarGutter = {
        rows: this.rows,
        columns: this.columns,
        items: this.grid.length,
        offsetWidth: this.el.offsetWidth,
        offsetHeight: this.el.offsetHeight,
        layout: this.layoutOptions()
      };
    }
    this.onResize();
  }

  /**
   * Whether only the width of the grid got smaller than its layout, while its element kept the size it had
   * at the layout before and shows a vertical scrollbar: the space inside it went to the scrollbar, and not
   * to a smaller container
   */
  private shrankInside(width: number, height: number, last: { offsetWidth: number; offsetHeight: number }): boolean {
    const el = this.el;
    // a vertical scrollbar is there, and the content overflows: not a border or padding that changed
    const scrollbar = el.offsetWidth - el.clientWidth > 0 && el.scrollHeight > el.clientHeight;
    return (
      scrollbar && el.offsetWidth === last.offsetWidth && el.offsetHeight === last.offsetHeight && width < this.curWidth && height === this.curHeight
    );
  }

  /** whether the app leaves the space of the scrollbar to the browser: the grid does not change its own setting */
  private ownsScrollbarGutter(): boolean {
    const view = this.el.ownerDocument?.defaultView;
    const value = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(this.el).scrollbarGutter : '';
    return !value || value === 'auto';
  }

  /** the options that decide the size of the content, and how the grid is measured */
  private layoutOptions(): string {
    const o = this.$options();
    return JSON.stringify([
      o.gridType,
      o.margin,
      o.outerMargin,
      o.outerMarginTop,
      o.outerMarginRight,
      o.outerMarginBottom,
      o.outerMarginLeft,
      o.fixedColWidth,
      o.fixedRowHeight,
      o.rowHeightRatio,
      o.ignoreMarginInRow,
      o.itemAspectRatio,
      o.minRows,
      o.maxRows,
      o.minCols,
      o.maxCols,
      o.setGridSize,
      o.mobileBreakpoint,
      o.useBodyForBreakpoint,
      o.keepFixedHeightInMobile,
      o.keepFixedWidthInMobile,
      o.addEmptyRowsCount
    ]);
  }

  /** stops keeping the space for the scrollbar: it shows only when the content needs it again */
  private releaseScrollbarGutter(): void {
    this.releaseGutterPending = false;
    if (this.scrollbarGutter) {
      this.scrollbarGutter = null;
      // the kept width is the one the layout grows from now: if the scrollbar comes back right away, the
      // grid goes back to it and keeps the space again at once
      this.lastResize = {
        width: this.curWidth,
        height: this.curHeight,
        offsetWidth: this.el.offsetWidth,
        offsetHeight: this.el.offsetHeight
      };
      this.renderer.removeStyle(this.el, 'scrollbar-gutter');
    }
  }

  /**
   * Whether there is space for cells inside the outer margins. A collapsed container still leaves the
   * grid as high as its own padding, so the size of the element alone does not tell.
   */
  private hasRoomForCells(): boolean {
    // server rendering has no computed styles: no padding to take off there
    const view = this.el.ownerDocument?.defaultView;
    const style = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(this.el) : null;
    const px = (value: string | undefined): number => parseFloat(value ?? '') || 0;
    const width = this.el.clientWidth - px(style?.paddingLeft) - px(style?.paddingRight);
    const height = this.el.clientHeight - px(style?.paddingTop) - px(style?.paddingBottom);
    const type = this.$options().gridType;
    // only these grid types calculate the row height from the height of the grid
    const rowsFollowHeight = type === GridType.Fit || type === GridType.ScrollHorizontal || type === GridType.HorizontalFixed;
    return width > 0 && (height > 0 || !rowsFollowHeight);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.domOrderObserver?.disconnect();
    this.domOrderObserver = null;
    this.orderAfterEdit?.stop();
    this.orderAfterEdit = null;
    if (this.windowResize) {
      this.windowResize();
    }
    this.elementResize?.();
    this.elementResize = null;
    const options = this.options();
    if (options && options.destroyCallback) {
      options.destroyCallback(this);
    }
    this.emptyCell.destroy();
    this.emptyCell = null!;
    this.placer.destroy();
    this.selection.destroy();
    this.compact.destroy();
    this.compact = null!;
  }

  onResize = (): void => {
    if (this.el.clientWidth) {
      this.lastResize = {
        width: this.curWidth,
        height: this.curHeight,
        offsetWidth: this.el.offsetWidth,
        offsetHeight: this.el.offsetHeight
      };
      const $options = this.$options();
      if ($options.setGridSize) {
        // reset width/height so the size is recalculated afterward
        this.renderer.setStyle(this.el, 'width', '');
        this.renderer.setStyle(this.el, 'height', '');
      }
      this.setGridSize();
      this.calculateLayout();
    }
  };

  checkIfToResize(): boolean {
    const clientWidth = this.el.clientWidth;
    const offsetWidth = this.el.offsetWidth;
    const scrollWidth = this.el.scrollWidth;
    const clientHeight = this.el.clientHeight;
    const offsetHeight = this.el.offsetHeight;
    const scrollHeight = this.el.scrollHeight;
    const verticalScrollPresent = clientWidth < offsetWidth && scrollHeight > offsetHeight && scrollHeight - offsetHeight < offsetWidth - clientWidth;
    const horizontalScrollPresent =
      clientHeight < offsetHeight && scrollWidth > offsetWidth && scrollWidth - offsetWidth < offsetHeight - clientHeight;
    if (verticalScrollPresent) {
      return false;
    }
    return !horizontalScrollPresent;
  }

  checkIfMobile(): boolean {
    const $options = this.$options();
    if ($options.useBodyForBreakpoint) {
      return $options.mobileBreakpoint > document.body.clientWidth;
    } else {
      // the width of the grid, with the room of a scrollbar it has for the smallest size of its cells
      return $options.mobileBreakpoint > this.curWidth + (this.minSized.y && $options.gridType === GridType.Fit ? this.scrollbarSizes().y : 0);
    }
  }

  setGridSize(): void {
    const { width, height } = this.measureGridSize();
    this.curWidth = width;
    this.curHeight = height;
  }

  /**
   * How much room the scrollbars of the grid take: x is the height of the horizontal one and y the width of the
   * vertical one, 0 where scrollbars lie over the content. Measured before the scrollbar is there, which the grid
   * has to know then, see settleMinCellSize(), and again from the scrollbar itself while it shows: the system
   * or the page can give it another size.
   */
  private scrollbarSizes(): { x: number; y: number } {
    const el = this.el;
    const view = el.ownerDocument.defaultView;
    const ratio = view?.devicePixelRatio ?? 1;
    const style = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(el) : null;
    const border = (side: string): number => (style ? parseFloat(style.getPropertyValue(`border-${side}-width`)) || 0 : 0);
    const takenY = (): number => Math.max(0, el.offsetWidth - el.clientWidth - border('left') - border('right'));
    const takenX = (): number => Math.max(0, el.offsetHeight - el.clientHeight - border('top') - border('bottom'));
    if (this.scrollbars?.ratio !== ratio) {
      const overflow = { x: el.style.overflowX, y: el.style.overflowY };
      el.style.overflowX = el.style.overflowY = 'scroll';
      const sizes = { ratio, x: takenX(), y: takenY() };
      el.style.overflowX = overflow.x;
      el.style.overflowY = overflow.y;
      if (!el.offsetWidth || !el.offsetHeight) {
        // an element with no size, as a hidden one, has no scrollbars to measure: again when it has one
        return { x: 0, y: 0 };
      }
      this.scrollbars = sizes;
    } else {
      if (this.minSized.y && el.scrollHeight > el.clientHeight) {
        this.scrollbars.y = takenY();
      }
      if (this.minSized.x && el.scrollWidth > el.clientWidth) {
        this.scrollbars.x = takenX();
      }
    }
    return this.scrollbars;
  }

  private measureGridSize(): { width: number; height: number } {
    const el = this.el;
    const $options = this.$options();
    if ($options.setGridSize || ($options.gridType === GridType.Fit && !this.mobile)) {
      // less the scrollbars of a grid that scrolls for the smallest size of its cells, see keepMinCellSize()
      // a grid that scrolls along an axis has a scrollbar across the other one
      return {
        width: el.offsetWidth - (this.minSized.y ? this.scrollbarSizes().y : 0),
        height: el.offsetHeight - (this.minSized.x ? this.scrollbarSizes().x : 0)
      };
    }
    return { width: el.clientWidth, height: el.clientHeight };
  }

  setGridDimensions(): void {
    this.setGridSize();
    if (!this.mobile && this.checkIfMobile()) {
      this.mobile = !this.mobile;
      this.renderer.addClass(this.el, 'mobile');
    } else if (this.mobile && !this.checkIfMobile()) {
      this.mobile = !this.mobile;
      this.renderer.removeClass(this.el, 'mobile');
    }
    const $options = this.$options();
    let rows = $options.minRows;
    let columns = $options.minCols;

    for (let i = this.grid.length + this.arriving.length - 1; i >= 0; i--) {
      const widget = this.grid[i] ?? this.arriving[i - this.grid.length];
      if (!widget.notPlaced) {
        const $item = widget.$item();
        rows = Math.max(rows, $item.y + $item.rows);
        columns = Math.max(columns, $item.x + $item.cols);
      }
    }
    const reach = this.dragReach;
    if (reach && this.dragInProgress && $options.dragGrowThreshold < 0.5) {
      // sooner than the item takes cells there, see dragGrowThreshold; a hundredth of a cell is no overlap
      const part = Math.max($options.dragGrowThreshold, 0) + 0.01;
      rows = Math.max(rows, Math.min(Math.ceil(reach.y - part), $options.maxRows));
      columns = Math.max(columns, Math.min(Math.ceil(reach.x - part), $options.maxCols));
    }
    rows += $options.addEmptyRowsCount;
    const gutter = this.scrollbarGutter;
    if (
      gutter &&
      !this.releaseGutterPending &&
      !this.dragInProgress &&
      (this.mobile ||
        gutter.rows !== rows ||
        gutter.columns !== columns ||
        gutter.items !== this.grid.length ||
        gutter.offsetWidth !== this.el.offsetWidth ||
        gutter.offsetHeight !== this.el.offsetHeight ||
        gutter.layout !== this.layoutOptions())
    ) {
      // other content, or an element of another size, may not need the scrollbar: laid out again without its
      // space. This layout keeps it, as it measures the grid again further on: its width, cell sizes and
      // mode all go together (and not in the middle of a drag, where a new width would move the item away
      // from the pointer)
      this.releaseGutterPending = true;
      this.calculateLayout$.next();
    }
    if (this.dragInProgress) {
      // a grid that shrinks under a moving item loses scroll height: the browser scrolls it back, the
      // content jumps under the pointer and the item moves further, so the grid only grows until the end
      // only along the axes the grid scrolls: elsewhere it fits its size to the items
      const axes = GridsterUtils.scrollAxes($options, this.minSized);
      if (axes.y) {
        rows = this.dragStartRows = Math.max(rows, this.dragStartRows);
      }
      if (axes.x) {
        columns = this.dragStartColumns = Math.max(columns, this.dragStartColumns);
      }
    }
    if (this.columns !== columns || this.rows !== rows) {
      this.columns = columns;
      this.rows = rows;
      const options = this.options();
      if (options.gridSizeChangedCallback) {
        options.gridSizeChangedCallback(this);
      }
    }
  }

  /** the size of a cell from the size of the grid, its margins and its type */
  private sizeCells(): void {
    const $options = this.$options();
    if ($options.outerMargin) {
      let marginWidth = -$options.margin;
      if ($options.outerMarginLeft !== null) {
        marginWidth += $options.outerMarginLeft;
        this.renderer.setStyle(this.el, 'padding-left', $options.outerMarginLeft + 'px');
      } else {
        marginWidth += $options.margin;
        this.renderer.setStyle(this.el, 'padding-left', $options.margin + 'px');
      }
      if ($options.outerMarginRight !== null) {
        marginWidth += $options.outerMarginRight;
        this.renderer.setStyle(this.el, 'padding-right', $options.outerMarginRight + 'px');
      } else {
        marginWidth += $options.margin;
        this.renderer.setStyle(this.el, 'padding-right', $options.margin + 'px');
      }
      this.curColWidth = (this.curWidth - marginWidth) / this.columns;
      let marginHeight = -$options.margin;
      if ($options.outerMarginTop !== null) {
        marginHeight += $options.outerMarginTop;
        this.renderer.setStyle(this.el, 'padding-top', $options.outerMarginTop + 'px');
      } else {
        marginHeight += $options.margin;
        this.renderer.setStyle(this.el, 'padding-top', $options.margin + 'px');
      }
      if ($options.outerMarginBottom !== null) {
        marginHeight += $options.outerMarginBottom;
        this.renderer.setStyle(this.el, 'padding-bottom', $options.outerMarginBottom + 'px');
      } else {
        marginHeight += $options.margin;
        this.renderer.setStyle(this.el, 'padding-bottom', $options.margin + 'px');
      }
      this.curRowHeight = ((this.curHeight - marginHeight) / this.rows) * $options.rowHeightRatio;
    } else {
      this.curColWidth = (this.curWidth + $options.margin) / this.columns;
      this.curRowHeight = ((this.curHeight + $options.margin) / this.rows) * $options.rowHeightRatio;
      this.renderer.setStyle(this.el, 'padding-left', 0 + 'px');
      this.renderer.setStyle(this.el, 'padding-right', 0 + 'px');
      this.renderer.setStyle(this.el, 'padding-top', 0 + 'px');
      this.renderer.setStyle(this.el, 'padding-bottom', 0 + 'px');
    }
    this.gridRenderer.updateGridster();
  }

  /** the smallest size of a cell with its gap, see minColWidth and minRowHeight: 0 for none, and for a grid they are not for */
  private minCellSize(): { width: number; height: number } {
    const $options = this.$options();
    const fits = $options.gridType === GridType.Fit && !this.mobile && !$options.setGridSize;
    return {
      width: fits && $options.minColWidth > 0 ? $options.minColWidth + $options.margin : 0,
      height: fits && $options.minRowHeight > 0 ? $options.minRowHeight + $options.margin : 0
    };
  }

  /**
   * With the fit grid type the cells are not smaller than minColWidth and minRowHeight: a grid with no room for
   * all its columns or rows at that size scrolls along that axis (#851). Whether it does comes from the size of
   * the grid alone, with the room each scrollbar takes from the other axis, and not from what it did before.
   * @returns whether the grid started or stopped to scroll along an axis: its size inside is another one
   */
  private settleMinCellSize(): boolean {
    // not during a drag or a resize: a scrollbar that comes or goes would change the cells under the pointer.
    // A row or column that the drag adds can make the cells smaller until its end
    // Only an axis the options are not for anymore stops then, as in a grid that got another type
    const min = this.minCellSize();
    let x = this.dragInProgress && this.minSized.x && min.width > 0;
    let y = this.dragInProgress && this.minSized.y && min.height > 0;
    if (!this.dragInProgress && (min.width || min.height)) {
      const scrollbar = this.scrollbarSizes();
      // the grid with no scrollbar, and what of it is not for the cells: the margins around them
      const width = this.curWidth + (this.minSized.y ? scrollbar.y : 0);
      const height = this.curHeight + (this.minSized.x ? scrollbar.x : 0);
      const ratio = this.$options().rowHeightRatio || 1;
      const marginWidth = this.curWidth - this.curColWidth * this.columns;
      const marginHeight = this.curHeight - (this.curRowHeight / ratio) * this.rows;
      // a grid with no size yet, as a hidden one, has no room for any cell: it is laid out again when it has
      if (width > 0 && height > 0) {
        // a scrollbar along one axis takes room from the other, which can then need one too: each is only
        // ever added, so this ends
        for (let pass = 0; pass < 3; pass++) {
          x = x || (min.width > 0 && min.width * this.columns > width - (y ? scrollbar.y : 0) - marginWidth);
          // the rows that are lower than the smallest height, with rowHeightRatio, and do not all fit at it
          const room = height - (x ? scrollbar.x : 0) - marginHeight;
          y = y || (min.height > 0 && (room / this.rows) * ratio < min.height && min.height * this.rows > room);
        }
      }
    }
    if (x === this.minSized.x && y === this.minSized.y) {
      return false;
    }
    this.minSized = { x, y };
    for (const [axis, scrolls] of [
      ['x', x],
      ['y', y]
    ] as const) {
      if (scrolls) {
        this.renderer.addClass(this.el, 'gridster-scroll-' + axis);
      } else {
        this.renderer.removeClass(this.el, 'gridster-scroll-' + axis);
      }
    }
    return true;
  }

  /** gives the cells that are smaller than minColWidth and minRowHeight that size */
  private keepMinCellSize(): void {
    // a grid with no size yet, as a hidden one, has cells of no size: its items wait for it to have one
    if (this.curWidth <= 0 || this.curHeight <= 0) {
      return;
    }
    const min = this.minCellSize();
    // during a drag only where no cell is cut off by it: along an axis the grid scrolls already, and for rows
    // that all fit at that height, which a rowHeightRatio had made lower
    const ratio = this.$options().rowHeightRatio || 1;
    if (!this.dragInProgress || this.minSized.x) {
      this.curColWidth = Math.max(this.curColWidth, min.width);
    }
    if (!this.dragInProgress || this.minSized.y) {
      this.curRowHeight = Math.max(this.curRowHeight, min.height);
    } else {
      // as high as fits, when a row the drag added leaves less than the smallest height
      this.curRowHeight = Math.max(this.curRowHeight, Math.min(min.height, this.curRowHeight / ratio));
    }
  }

  calculateLayout(): void {
    // not in the middle of a drag: it waits for the layout at the end
    if (this.releaseGutterPending && !this.dragInProgress) {
      this.releaseScrollbarGutter();
    }
    if (this.compact) {
      this.compact.checkCompact();
    }

    this.setGridDimensions();
    this.sizeCells();
    // a scrollbar that comes or goes with the smallest size of a cell leaves the grid another size inside
    if (this.settleMinCellSize()) {
      this.setGridSize();
      this.sizeCells();
    }
    this.keepMinCellSize();
    const $options = this.$options();

    if ($options.setGridSize) {
      this.renderer.addClass(this.el, 'gridSize');
      if (!this.mobile) {
        // the cells, less the margin after the last one, and the outer margins on both sides
        const outer = (value: number | null): number => ($options.outerMargin ? (value ?? $options.margin) : 0);
        const width = outer($options.outerMarginLeft) + this.columns * this.curColWidth - $options.margin + outer($options.outerMarginRight);
        const height = outer($options.outerMarginTop) + this.rows * this.curRowHeight - $options.margin + outer($options.outerMarginBottom);
        this.renderer.setStyle(this.el, 'width', width + 'px');
        this.renderer.setStyle(this.el, 'height', height + 'px');
      }
    } else {
      this.renderer.removeClass(this.el, 'gridSize');
      this.renderer.setStyle(this.el, 'width', '');
      this.renderer.setStyle(this.el, 'height', '');
    }
    this.updateGrid();

    for (let i = this.grid.length - 1; i >= 0; i--) {
      const widget = this.grid[i];
      widget.setSize();
      widget.drag.toggle();
      widget.resize.toggle();
      widget.keyboard.toggle();
    }
    // the cells have another size: the previews of a group over this grid are on them, see guestPlaces
    // not read by the effect that lays the grid out: a new place of a preview is no reason to lay it out again
    untracked(() => {
      for (const preview of this.previews()) {
        preview.redraw();
      }
    });
    this.orderItemsInDom();
    // the cells under a mouse that stays where it is can be taken or freed by the layout
    this.emptyCell?.refreshHover(true);

    this.resize$.next();
  }

  /**
   * Puts the item elements in the order of the grid, row by row: the order of Tab and of screen readers. Only
   * the elements out of place move, the longest run already in order stays: a move reloads an iframe in the
   * item and drops its transition, where the browser has no moveBefore. Not during a drag or resize, which
   * keeps the focus on the item.
   */
  orderItemsInDom(): void {
    const wait = this.orderAfterEdit;
    const active = wait && Gridster.deepActiveElement();
    if (wait && (!this.$options().orderItemsInDom || !wait.el.isConnected || !active || !GridsterUtils.containsFlat(wait.el, active))) {
      // the edit ended with no focusout: its item was taken away while it had the focus, or the option is off
      wait.stop();
      this.orderAfterEdit = null;
    }
    if (!this.$options().orderItemsInDom || !this.isBrowser) {
      this.domOrderObserver?.disconnect();
      this.domOrderObserver = null;
      return;
    }
    if (this.dragInProgress || this.dropPending) {
      return;
    }
    if (!this.domOrderObserver && typeof MutationObserver === 'function') {
      this.zone.runOutsideAngular(() => {
        this.domOrderObserver = new MutationObserver(records => {
          if (records.some(record => record.addedNodes.length)) {
            this.orderItemsInDom();
          }
        });
      });
    }
    const groups = new Map<Node, GridsterItem[]>();
    for (const item of this.grid) {
      const parent = item.el.parentNode;
      if (parent) {
        groups.set(parent, [...(groups.get(parent) ?? []), item]);
      }
    }
    const layer = (item: GridsterItem): number => item.$item().layerIndex ?? this.$options().defaultLayerIndex ?? 0;
    for (const [parent, items] of groups) {
      this.domOrderObserver?.observe(parent, { childList: true });
      const sorted = items
        .slice()
        .sort((a, b) => a.$item().y - b.$item().y || a.$item().x - b.$item().x || layer(a) - layer(b))
        .map(item => item.el);
      const rank = new Map<Node, number>(sorted.map((el, i) => [el, i]));
      const current = Array.from(parent.childNodes).filter(node => rank.has(node)) as Element[];
      if (sorted.every((el, i) => el === current[i])) {
        continue;
      }
      const stays = Gridster.longestInOrder(current.map(el => rank.get(el)!)).map(i => sorted[i]);
      const stay = new Set<Element>(stays);
      const focused = Gridster.deepActiveElement();
      const move = (parent as Element & { moveBefore?: (node: Node, child: Node | null) => void }).moveBefore;
      // without moveBefore a move takes the focus away: the app's blur and focus handlers would run in the
      // middle of an edit in the content of an item. The order waits for a layout after it. The focus on the
      // item itself, after a keyboard drag, is given back
      const editing = sorted.find(el => !stay.has(el) && el !== focused && !!focused && GridsterUtils.containsFlat(el, focused));
      if ((!move || !parent.isConnected) && editing) {
        if (!this.orderAfterEdit) {
          const stop = this.renderer.listen(editing, 'focusout', () => {
            stop();
            // where the focus goes is known after the event
            setTimeout(() => {
              if (this.orderAfterEdit?.stop === stop) {
                this.orderAfterEdit = null;
              }
              this.scheduleOrderItemsInDom();
            });
          });
          this.orderAfterEdit = { el: editing, stop };
        }
        continue;
      }
      const place = (el: Element, before: Node | null): void => {
        // moveBefore throws out of the document, where there is no focus or state to keep
        if (move && parent.isConnected) {
          // keeps the focus, and the state of the element
          move.call(parent, el, before);
        } else {
          parent.insertBefore(el, before);
        }
      };
      // the ones after the last that stays go after it, in order; each one before it goes before the next
      // one, which is in its place already
      const lastStays = rank.get(stays[stays.length - 1])!;
      let previous: Element = sorted[lastStays];
      for (let i = lastStays + 1; i < sorted.length; i++) {
        place(sorted[i], previous.nextSibling);
        previous = sorted[i];
      }
      for (let i = lastStays - 1; i >= 0; i--) {
        if (!stay.has(sorted[i])) {
          place(sorted[i], sorted[i + 1]);
        }
      }
      if (focused && focused !== Gridster.deepActiveElement() && focused.isConnected && 'focus' in focused) {
        (focused as HTMLElement | SVGElement).focus({ preventScroll: true });
      }
    }
    // its own moves are in order already
    this.domOrderObserver?.takeRecords();
  }

  /** one order for all the changes of a tick, as when the app gives new places to several items */
  scheduleOrderItemsInDom(): void {
    if (this.orderQueued || !this.$options().orderItemsInDom) {
      return;
    }
    this.orderQueued = true;
    queueMicrotask(() => {
      this.orderQueued = false;
      if (this.emptyCell) {
        this.orderItemsInDom();
      }
    });
  }

  /** the indexes of the longest increasing run of ranks, in order */
  private static longestInOrder(ranks: number[]): number[] {
    // patience sorting: the smallest end of a run of each length, and the one before each
    const ends: number[] = [];
    const before: number[] = [];
    ranks.forEach((rank, i) => {
      let low = 0;
      let high = ends.length;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (ranks[ends[mid]] < rank) {
          low = mid + 1;
        } else {
          high = mid;
        }
      }
      before[i] = low > 0 ? ends[low - 1] : -1;
      ends[low] = i;
    });
    const run: number[] = [];
    for (let i = ends.length ? ends[ends.length - 1] : -1; i >= 0; i = before[i]) {
      run.unshift(ranks[i]);
    }
    return run;
  }

  /** the focused element, inside the shadow roots it is in */
  private static deepActiveElement(): Element | null {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  updateGrid(): void {
    const $options = this.$options();
    if ($options.displayGrid === 'always' && !this.mobile) {
      this.renderer.addClass(this.el, 'display-grid');
    } else if ($options.displayGrid === 'onDrag&Resize' && this.dragInProgress) {
      this.renderer.addClass(this.el, 'display-grid');
    } else if ($options.displayGrid === 'none' || !this.dragInProgress || this.mobile) {
      this.renderer.removeClass(this.el, 'display-grid');
    }
    this.setGridDimensions();
    this.gridColumns.length = Gridster.getNewArrayLength(this.columns, this.curWidth, this.curColWidth, $options.maxCols);
    this.gridRows.length = Gridster.getNewArrayLength(this.rows, this.curHeight, this.curRowHeight, $options.maxRows);
    this.cdRef.markForCheck();
  }

  /** items moved off the place they asked for when added, checked again once the update that added them is done */
  private itemsToRecheck: { itemComponent: GridsterItem; x: number; y: number }[] = [];

  addItem(itemComponent: GridsterItem): void {
    this.forgetPlaces();
    this.placer.arrived(itemComponent.item());
    const $item = itemComponent.$item();
    const item = itemComponent.item();
    const $options = this.$options();
    if ($item.cols === undefined) {
      $item.cols = $options.defaultItemCols;
      item.cols = $item.cols;
      itemComponent.itemChanged();
    }
    if ($item.rows === undefined) {
      $item.rows = $options.defaultItemRows;
      item.rows = $item.rows;
      itemComponent.itemChanged();
    }
    this.clampItemSize(itemComponent);
    const requested = { itemComponent, x: $item.x, y: $item.y };
    if ($item.x === -1 || $item.y === -1) {
      this.autoPositionItem(itemComponent);
      this.recheckLater(requested);
    } else if (this.checkCollision($item)) {
      this.recheckLater(requested);
      if (!$options.disableWarnings) {
        itemComponent.notPlaced = true;
        console.warn(
          "Can't be placed in the bounds of the dashboard, trying to auto position!\n" +
            JSON.stringify(itemComponent.item(), ['cols', 'rows', 'x', 'y'])
        );
      }
      if (!$options.disableAutoPositionOnConflict) {
        this.autoPositionItem(itemComponent);
      } else {
        itemComponent.notPlaced = true;
      }
    }
    this.grid.push(itemComponent);
    this.calculateLayout$.next();
  }

  /**
   * An item already in the grid can still be waiting for its new position in the update that adds items:
   * a new item placed around its old one can overlap it once it moves, and the place the new item asked
   * for can be free by then (#702).
   */
  private recheckLater(requested: { itemComponent: GridsterItem; x: number; y: number }): void {
    if (this.itemsToRecheck.push(requested) === 1) {
      queueMicrotask(() => this.recheckAddedItems());
    }
  }

  private recheckAddedItems(): void {
    // removed since, or a read-only item the grid cannot move
    const items = this.itemsToRecheck.filter(r => this.grid.includes(r.itemComponent) && !Object.isFrozen(r.itemComponent.item()));
    this.itemsToRecheck = [];
    if (!items.length) {
      return;
    }
    const order = this.grid.slice();
    const before = new Map(
      items.map(r => [r.itemComponent, { x: r.itemComponent.$item().x, y: r.itemComponent.$item().y, notPlaced: r.itemComponent.notPlaced }])
    );
    const unplaced: GridsterItem[] = [];
    try {
      // they are placed again among the items as they are now, the place each asked for first, in the order
      // they were added, so one placed earlier around an old position does not keep another off its place
      this.grid.splice(0, this.grid.length, ...order.filter(c => !before.has(c)));
      const rest: GridsterItem[] = [];
      for (const { itemComponent, x, y } of items) {
        const $item = itemComponent.$item();
        $item.x = x;
        $item.y = y;
        if (x !== -1 && y !== -1 && !this.checkCollision($item)) {
          itemComponent.notPlaced = false;
          this.grid.push(itemComponent);
        } else {
          rest.push(itemComponent);
        }
      }
      // the ones that still fit where they are keep their place, before any other one looks for a new one
      const toPosition: GridsterItem[] = [];
      for (const itemComponent of rest) {
        const $item = itemComponent.$item();
        const from = before.get(itemComponent)!;
        $item.x = from.x;
        $item.y = from.y;
        if (!itemComponent.notPlaced && !this.checkCollision($item)) {
          this.grid.push(itemComponent);
        } else {
          toPosition.push(itemComponent);
        }
      }
      const autoPosition = new Set(items.filter(r => r.x === -1 || r.y === -1).map(r => r.itemComponent));
      for (const itemComponent of toPosition) {
        const $item = itemComponent.$item();
        const from = before.get(itemComponent)!;
        // as when it was added: an item without a place always looks for one, one that asked for a taken
        // place only when the grid may move it
        if (autoPosition.has(itemComponent) || !itemComponent.notPlaced || !this.$options().disableAutoPositionOnConflict) {
          if (this.getNextPossiblePosition($item)) {
            itemComponent.notPlaced = false;
          } else {
            $item.x = from.x;
            $item.y = from.y;
            itemComponent.notPlaced = true;
            unplaced.push(itemComponent);
          }
        }
        this.grid.push(itemComponent);
      }
    } finally {
      this.grid.splice(0, this.grid.length, ...order);
    }
    // the app hears of the changes once the grid holds all its items again
    let changed = false;
    for (const { itemComponent } of items) {
      const $item = itemComponent.$item();
      const from = before.get(itemComponent)!;
      changed = changed || itemComponent.notPlaced !== from.notPlaced;
      if ($item.x !== from.x || $item.y !== from.y) {
        itemComponent.item().x = $item.x;
        itemComponent.item().y = $item.y;
        itemComponent.itemChanged();
        changed = true;
      }
    }
    if (unplaced.length && !this.$options().disableWarnings) {
      for (const itemComponent of unplaced) {
        console.warn("Can't be placed in the bounds of the dashboard!\n" + JSON.stringify(itemComponent.item(), ['cols', 'rows', 'x', 'y']));
      }
    }
    if (changed) {
      this.calculateLayout$.next();
    }
  }

  /**
   * Brings the size of a newly added item inside its min/max cols and rows. An item saved before the
   * limits changed could otherwise never be placed, because every position fails the size check.
   */
  private clampItemSize(itemComponent: GridsterItem): void {
    const $item = itemComponent.$item();
    const item = itemComponent.item();
    // the grid writes the new size back to the item, which a read-only item does not allow
    if (Object.isFrozen(item)) {
      return;
    }
    const { cols, rows } = this.sizeWithinLimits($item);
    if (cols !== $item.cols || rows !== $item.rows) {
      $item.cols = item.cols = cols;
      $item.rows = item.rows = rows;
      itemComponent.itemChanged();
    }
  }

  /** the size a new item gets: the default one where it has none, within its limits */
  sizeOfNew($item: GridsterItemConfig): { cols: number; rows: number } {
    const $options = this.$options();
    const size = (asked: number | undefined, byDefault: number): number => (asked === undefined || asked === -1 ? byDefault : asked);
    return this.sizeWithinLimits({
      ...$item,
      cols: size($item.cols, $options.defaultItemCols),
      rows: size($item.rows, $options.defaultItemRows)
    });
  }

  /** the size of an item, changed to the nearest one its limits allow, when there is one */
  private sizeWithinLimits($item: GridsterItemConfig): { cols: number; rows: number } {
    const $options = this.$options();
    const asked = { cols: $item.cols, rows: $item.rows };
    const clamp = (size: number, itemMin: number | undefined, itemMax: number | undefined, gridMin: number, gridMax: number): number => {
      // the limits are read exactly like checkGridCollision() reads them, so only a size it rejects is changed
      const min = itemMin === undefined ? gridMin : itemMin;
      const max = itemMax === undefined ? gridMax : itemMax;
      // -1 asks for the default size, which is filled in when the item is positioned; a limit that is not
      // a number, or a minimum above the maximum, has no size that fits
      if (!(size > 0) || typeof min !== 'number' || typeof max !== 'number' || min > max) {
        return size;
      }
      return Math.min(Math.max(size, min), max);
    };
    const cols = clamp($item.cols, $item.minItemCols, $item.maxItemCols, $options.minItemCols, $options.maxItemCols);
    const rows = clamp($item.rows, $item.minItemRows, $item.maxItemRows, $options.minItemRows, $options.maxItemRows);
    if (cols === $item.cols && rows === $item.rows) {
      return asked;
    }
    const minArea = $item.minItemArea === undefined ? $options.minItemArea : $item.minItemArea;
    const maxArea = $item.maxItemArea === undefined ? $options.maxItemArea : $item.maxItemArea;
    // leave the item alone when the new size would only trade one broken limit for another
    return cols * rows < minArea || cols * rows > maxArea ? asked : { cols, rows };
  }

  removeItem(itemComponent: GridsterItem): void {
    const index = this.grid.indexOf(itemComponent);
    if (index === -1) {
      return;
    }
    this.forgetPlaces();
    this.grid.splice(index, 1);
    this.calculateLayout$.next();
    this.selection?.remove(itemComponent);

    const options = this.options();
    if (options.itemRemovedCallback) {
      options.itemRemovedCallback(itemComponent.item(), itemComponent);
    }

    // check the moving item was removed
    if (this.movingItem && this.movingItem === itemComponent.$item()) {
      this.movingItem = null;
      this.previewStyle();
    }
  }

  checkCollision(item: GridsterItemConfig, checkRatio?: boolean): GridsterItem | boolean {
    let collision: GridsterItem | boolean = false;
    const options = this.options();
    if (options.itemValidateCallback) {
      collision = !options.itemValidateCallback(item);
    }
    if (!collision && this.checkGridCollision(item, checkRatio)) {
      collision = true;
    }
    if (!collision) {
      const c = this.findItemWithItem(item);
      if (c) {
        collision = c;
      }
    }
    return collision;
  }

  checkGridCollision(item: GridsterItemConfig, checkRatio = false): boolean {
    const $options = this.$options();
    const noNegativePosition = item.y > -1 && item.x > -1;
    const maxGridCols = item.cols + item.x <= $options.maxCols;
    const maxGridRows = item.rows + item.y <= $options.maxRows;
    const maxItemCols = item.maxItemCols === undefined ? $options.maxItemCols : item.maxItemCols;
    const minItemCols = item.minItemCols === undefined ? $options.minItemCols : item.minItemCols;
    const maxItemRows = item.maxItemRows === undefined ? $options.maxItemRows : item.maxItemRows;
    const minItemRows = item.minItemRows === undefined ? $options.minItemRows : item.minItemRows;
    const inColsLimits = item.cols <= maxItemCols && item.cols >= minItemCols;
    const inRowsLimits = item.rows <= maxItemRows && item.rows >= minItemRows;
    let inRatio = true;
    if (checkRatio) {
      const itemAspectRatio = item.itemAspectRatio || $options.itemAspectRatio;
      if (itemAspectRatio) {
        inRatio = item.cols / item.rows === itemAspectRatio;
      }
    }
    const minAreaLimit = item.minItemArea === undefined ? $options.minItemArea : item.minItemArea;
    const maxAreaLimit = item.maxItemArea === undefined ? $options.maxItemArea : item.maxItemArea;
    const area = item.cols * item.rows;
    const inMinArea = minAreaLimit <= area;
    const inMaxArea = maxAreaLimit >= area;
    return !(noNegativePosition && maxGridCols && maxGridRows && inRatio && inColsLimits && inRowsLimits && inMinArea && inMaxArea);
  }

  /** the `$item()` of each item of the grid, in its order, for the time of sharePlaces() */
  private places: Signal<GridsterItemConfig[]> | null = null;

  /**
   * Looks the items up once for all the collision checks that run makes: a push makes hundreds of them for one
   * move of the pointer, and each reads the signal of every item. The places are the objects the grid works on,
   * so run can move the items. A callback of the app that gives an item another object is seen, as the places are
   * computed; the list of items is no signal, so adding or removing one calls forgetPlaces().
   */
  sharePlaces<T>(run: () => T): T {
    if (this.places) {
      return run();
    }
    this.places = computed(() => this.grid.map(widget => widget.$item()));
    try {
      return run();
    } finally {
      this.places = null;
    }
  }

  /** the grid has other items than sharePlaces() looked up: the checks read each of them again */
  forgetPlaces(): void {
    this.places = null;
  }

  findItemWithItem(item: GridsterItemConfig): GridsterItem | boolean {
    const places = this.places?.();
    for (let i = 0; i < this.grid.length; i++) {
      const other = places ? places[i] : this.grid[i].$item();
      if (other !== item && this.checkCollisionTwoItems(other, item)) {
        return this.grid[i];
      }
    }
    return this.notInGrid().find(other => other.$item() !== item && this.checkCollisionTwoItems(other.$item(), item)) ?? false;
  }

  /** items that have cells in the grid and are not of it, or not yet */
  private notInGrid(): GridsterItem[] {
    return this.guest ? [...this.arriving, this.guest] : this.arriving;
  }

  findItemsWithItem(item: GridsterItemConfig): GridsterItem[] {
    const a: GridsterItem[] = [];
    const places = this.places?.();
    for (let i = 0; i < this.grid.length; i++) {
      const other = places ? places[i] : this.grid[i].$item();
      if (other !== item && this.checkCollisionTwoItems(other, item)) {
        a.push(this.grid[i]);
      }
    }
    a.push(...this.notInGrid().filter(other => other.$item() !== item && this.checkCollisionTwoItems(other.$item(), item)));
    return a;
  }

  autoPositionItem(itemComponent: GridsterItem): void {
    if (this.getNextPossiblePosition(itemComponent.$item())) {
      itemComponent.notPlaced = false;
      itemComponent.item().x = itemComponent.$item().x;
      itemComponent.item().y = itemComponent.$item().y;
      itemComponent.itemChanged();
    } else {
      itemComponent.notPlaced = true;
      if (!this.$options().disableWarnings) {
        console.warn("Can't be placed in the bounds of the dashboard!\n" + JSON.stringify(itemComponent.item(), ['cols', 'rows', 'x', 'y']));
      }
    }
  }

  /** the places of the other items that share a row with the given one, where it is now */
  private placesOnRows(item: GridsterItemConfig): GridsterItemConfig[] {
    const places = this.places?.() ?? this.grid.map(widget => widget.$item());
    const all = [...places, ...this.notInGrid().map(other => other.$item())];
    return all.filter(place => place !== item && place.y < item.y + item.rows && place.y + place.rows > item.y);
  }

  getNextPossiblePosition = (newItem: GridsterItemConfig, startingFrom: { y?: number; x?: number } = {}): boolean => {
    const $options = this.$options();
    if (newItem.cols === -1) {
      newItem.cols = $options.defaultItemCols;
    }
    if (newItem.rows === -1) {
      newItem.rows = $options.defaultItemRows;
    }
    this.setGridDimensions();
    const firstRow = startingFrom.y || 0;
    if (this.sharePlaces(() => this.findFreeCells(newItem, firstRow, startingFrom.x || 0))) {
      return true;
    }
    const canAddToRows = $options.maxRows >= this.rows + newItem.rows;
    const canAddToColumns = $options.maxCols >= this.columns + newItem.cols;
    const addToRows = this.rows <= this.columns && canAddToRows;
    if (!addToRows && canAddToColumns) {
      newItem.x = this.columns;
      newItem.y = 0;
      return true;
    } else if (canAddToRows) {
      newItem.y = this.rows;
      newItem.x = 0;
      return true;
    }
    return false;
  };

  /** moves the item to the first cells of the grid it fits in, row by row; whether there are any */
  private findFreeCells(newItem: GridsterItemConfig, firstRow: number, firstColumn: number): boolean {
    const options = this.options();
    for (let y = firstRow; y < this.rows; y++) {
      newItem.y = y;
      let others = this.placesOnRows(newItem);
      // from the column given in the row the search starts in, and from the first one in the rows after it
      let x = y === firstRow ? firstColumn : 0;
      while (x < this.columns) {
        newItem.x = x;
        const other = others.find(place => this.checkCollisionTwoItems(place, newItem));
        if (other) {
          // every column up to the end of that item is taken by it too
          const end = Math.min(other.x + other.cols, this.columns);
          do {
            x++;
          } while (x < end);
        } else if (this.checkGridCollision(newItem)) {
          x++;
        } else if (options.itemValidateCallback) {
          const valid = options.itemValidateCallback(newItem);
          // the app can add, move or remove items in its callback
          others = this.placesOnRows(newItem);
          if (valid && !others.some(place => this.checkCollisionTwoItems(place, newItem))) {
            return true;
          }
          x++;
        } else {
          return true;
        }
        // an item with no room stays in the grid, hidden, and still takes its cells: in the last column, not
        // where the search last jumped from
        newItem.x = this.columns - 1;
      }
    }
    return false;
  }

  getFirstPossiblePosition = (item: GridsterItemConfig): GridsterItemConfig => {
    const tmpItem = Object.assign({}, item);
    this.getNextPossiblePosition(tmpItem);
    return tmpItem;
  };

  getLastPossiblePosition = (item: GridsterItemConfig): GridsterItemConfig => {
    let farthestItem: { y: number; x: number } = { y: 0, x: 0 };
    farthestItem = [...this.grid, ...this.arriving].reduce((prev: { y: number; x: number }, curr: GridsterItem) => {
      const $item = curr.$item();
      const currCoords = {
        y: $item.y + $item.rows - 1,
        x: $item.x + $item.cols - 1
      };
      if (GridsterUtils.compareItems(prev, currCoords) === 1) {
        return currCoords;
      } else {
        return prev;
      }
    }, farthestItem);

    const tmpItem = Object.assign({}, item);
    this.getNextPossiblePosition(tmpItem, farthestItem);
    return tmpItem;
  };

  pixelsToPositionX(x: number, roundingMethod: (x: number) => number, noLimit?: boolean): number {
    const position = roundingMethod(x / this.curColWidth);
    if (noLimit) {
      return position;
    } else {
      const maxPosition = Math.max(this.$options().maxCols - 1, 0);
      return Math.min(Math.max(position, 0), maxPosition);
    }
  }

  pixelsToPositionY(y: number, roundingMethod: (x: number) => number, noLimit?: boolean): number {
    const position = roundingMethod(y / this.curRowHeight);
    if (noLimit) {
      return position;
    } else {
      const maxPosition = Math.max(this.$options().maxRows - 1, 0);
      return Math.min(Math.max(position, 0), maxPosition);
    }
  }

  positionXToPixels(x: number): number {
    return x * this.curColWidth;
  }

  positionYToPixels(y: number): number {
    return y * this.curRowHeight;
  }

  getItemComponent(item: GridsterItemConfig): GridsterItem | undefined {
    return this.grid.find(c => c.item() === item);
  }

  // ------ Functions for swapWhileDragging option

  // identical to checkCollision() except that this function calls findItemWithItemForSwaping() instead of findItemWithItem()
  checkCollisionForSwaping(item: GridsterItemConfig): GridsterItem | boolean {
    let collision: GridsterItem | boolean = false;
    const options = this.options();
    if (options.itemValidateCallback) {
      collision = !options.itemValidateCallback(item);
    }
    if (!collision && this.checkGridCollision(item)) {
      collision = true;
    }
    if (!collision) {
      const c = this.findItemWithItemForSwapping(item);
      if (c) {
        collision = c;
      }
    }
    return collision;
  }

  // identical to findItemWithItem() except that this function calls checkCollisionTwoItemsForSwaping() instead of checkCollisionTwoItems()
  findItemWithItemForSwapping(item: GridsterItemConfig): GridsterItem | boolean {
    for (let i = this.grid.length - 1; i > -1; i--) {
      const widget = this.grid[i];
      if (widget.$item() !== item && Gridster.checkCollisionTwoItemsForSwaping(widget.$item(), item)) {
        return widget;
      }
    }
    return false;
  }

  isInEmptyCellHover(node: Node | null): boolean {
    return !!node && this.emptyCellHoverEl().nativeElement.contains(node);
  }

  /** shows the free cells under the mouse, or hides them, see GridsterEmptyCell.refreshHover() */
  emptyCellHoverStyle(item: GridsterItemConfig | null): void {
    const el = this.emptyCellHoverEl().nativeElement;
    if (item) {
      this.renderer.setStyle(el, 'display', 'block');
      this.gridRenderer.updateItem(el, item, this.renderer);
    } else {
      this.renderer.setStyle(el, 'display', '');
    }
  }

  previewStyle(drag = false): void {
    const preview = this.gridsterPreview();

    if (this.insertLine) {
      preview.previewStyle(this.insertLine, this.insertLine.column ? 'column' : 'row');
    } else if (this.movingItem) {
      if (this.compact && drag) {
        this.compact.checkCompactItem(this.movingItem);
      }
      preview.previewStyle(this.movingItem);
    } else {
      preview.previewStyle(null);
    }
  }

  // ------ End of functions for swapWhileDragging option

  /**
   * number of grid lines to draw: enough to fill the available space, but never past the grid limit,
   * because items cannot be placed there
   */
  private static getNewArrayLength(length: number, overallSize: number, size: number, max: number): number {
    const newLength = Math.max(length, Math.min(Math.floor(overallSize / size), max));

    if (newLength < 0) {
      return 0;
    }

    if (Number.isFinite(newLength)) {
      return Math.floor(newLength);
    }

    return 0;
  }
}
