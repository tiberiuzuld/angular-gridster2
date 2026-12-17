import { Gridster } from './gridster';
import { GridsterItem } from './gridsterItem';
import { GridsterItemConfig, GridsterItemPlace, ResizableHandles } from './gridsterItemConfig';

export type gridTypes = 'fit' | 'scrollVertical' | 'scrollHorizontal' | 'fixed' | 'verticalFixed' | 'horizontalFixed';
export type displayGrids = 'always' | 'onDrag&Resize' | 'none';
export type compactTypes =
  | 'none'
  | 'compactUp'
  | 'compactLeft'
  | 'compactUp&Left'
  | 'compactLeft&Up'
  | 'compactRight'
  | 'compactUp&Right'
  | 'compactRight&Up'
  | 'compactDown'
  | 'compactDown&Left'
  | 'compactLeft&Down'
  | 'compactDown&Right'
  | 'compactRight&Down'
  | 'compactGrid';

export enum GridType {
  Fit = 'fit',
  ScrollVertical = 'scrollVertical',
  ScrollHorizontal = 'scrollHorizontal',
  Fixed = 'fixed',
  VerticalFixed = 'verticalFixed',
  HorizontalFixed = 'horizontalFixed'
}

export enum DisplayGrid {
  Always = 'always',
  OnDragAndResize = 'onDrag&Resize',
  None = 'none'
}

export enum CompactType {
  None = 'none',
  CompactUp = 'compactUp',
  CompactLeft = 'compactLeft',
  CompactUpAndLeft = 'compactUp&Left',
  CompactLeftAndUp = 'compactLeft&Up',
  CompactRight = 'compactRight',
  CompactUpAndRight = 'compactUp&Right',
  CompactRightAndUp = 'compactRight&Up',
  CompactDown = 'compactDown',
  CompactDownAndLeft = 'compactDown&Left',
  CompactLeftAndDown = 'compactLeft&Down',
  CompactDownAndRight = 'compactDown&Right',
  CompactRightAndDown = 'compactRight&Down',
  CompactGrid = 'compactGrid'
}

export enum DirTypes {
  LTR = 'ltr',
  RTL = 'rtl'
}

export type dirTypes = 'ltr' | 'rtl';

export type GridsterApi = {
  calculateLayout: () => void;
  resize: () => void;
  getNextPossiblePosition: (newItem: GridsterItemConfig, startingFrom?: { y?: number; x?: number }) => boolean;
  getFirstPossiblePosition: (item: GridsterItemConfig) => GridsterItemConfig;
  getLastPossiblePosition: (item: GridsterItemConfig) => GridsterItemConfig;
  getItemComponent: (item: GridsterItemConfig) => GridsterItem | undefined;
};

export type GridsterConfig = {
  gridType?: gridTypes;
  scale?: number;
  fixedColWidth?: number;
  fixedRowHeight?: number;
  keepFixedHeightInMobile?: boolean;
  keepFixedWidthInMobile?: boolean;
  keepOrderInMobile?: boolean;
  /** keeps the item elements in the order of the grid, row by row: the order of Tab and of screen readers */
  orderItemsInDom?: boolean;
  setGridSize?: boolean;
  compactType?: compactTypes;
  mobileBreakpoint?: number;
  allowMultiLayer?: boolean;
  defaultLayerIndex?: number;
  maxLayerIndex?: number;
  baseLayerIndex?: number;
  minCols?: number;
  maxCols?: number;
  minRows?: number;
  maxRows?: number;
  defaultItemCols?: number;
  defaultItemRows?: number;
  itemAspectRatio?: number | null;
  maxItemCols?: number;
  maxItemRows?: number;
  minItemCols?: number;
  minItemRows?: number;
  minItemArea?: number;
  maxItemArea?: number;
  addEmptyRowsCount?: number;
  rowHeightRatio?: number;
  margin?: number;
  outerMargin?: boolean;
  outerMarginTop?: number | null;
  outerMarginRight?: number | null;
  outerMarginBottom?: number | null;
  outerMarginLeft?: number | null;
  useTransformPositioning?: boolean;
  scrollSensitivity?: number;
  scrollSpeed?: number;
  /** while dragging or resizing at an edge, also scroll the page and the scrolling containers of the grid */
  scrollContainers?: boolean;
  /**
   * the text a screen reader reads as an item is moved or resized with the keyboard, in place of the English
   * one; place is where the item is now and its size
   */
  keyboardAnnouncement?: (action: KeyboardAction, item: GridsterItemConfig, place: { x: number; y: number; cols: number; rows: number }) => string;
  initCallback?: (gridster: Gridster, gridsterApi: GridsterApi) => void;
  destroyCallback?: (gridster: Gridster) => void;
  gridSizeChangedCallback?: (gridster: Gridster) => void;
  /** previous: where the item was and its size, before this change */
  itemChangeCallback?: (item: GridsterItemConfig, itemComponent: GridsterItem, previous: GridsterItemPlace) => void;
  /**
   * an item pushed to another place (pushItems) by a drag or a resize, while it goes on: place is where it shows
   * now. Also when it goes back. Not the items pushResizeItems makes smaller
   */
  itemPushCallback?: (item: GridsterItemConfig, itemComponent: GridsterItem, place: { x: number; y: number }) => void;
  itemResizeCallback?: (item: GridsterItemConfig, itemComponent: GridsterItem) => void;
  itemInitCallback?: (item: GridsterItemConfig, itemComponent: GridsterItem) => void;
  itemRemovedCallback?: (item: GridsterItemConfig, itemComponent: GridsterItem) => void;
  itemValidateCallback?: (item: GridsterItemConfig) => boolean;
  draggable?: Draggable;
  resizable?: Resizable;
  swap?: boolean;
  swapWhileDragging?: boolean;
  pushItems?: boolean;
  disablePushOnDrag?: boolean;
  disablePushOnResize?: boolean;
  disableAutoPositionOnConflict?: boolean;
  pushDirections?: PushDirections;
  pushResizeItems?: boolean;
  displayGrid?: displayGrids;
  disableWindowResize?: boolean;
  disableWarnings?: boolean;
  scrollToNewItems?: boolean;
  disableScrollHorizontal?: boolean;
  disableScrollVertical?: boolean;
  enableBoundaryControl?: boolean;
  enableEmptyCellClick?: boolean;
  /** shows the free cells under the mouse that a new item would take, in .gridster-empty-cell-hover */
  enableEmptyCellHover?: boolean;
  enableEmptyCellContextMenu?: boolean;
  enableEmptyCellDrop?: boolean;
  enableEmptyCellDrag?: boolean;
  enableOccupiedCellDrop?: boolean;
  emptyCellClickCallback?: (event: MouseEvent, item: GridsterItemConfig) => void;
  emptyCellContextMenuCallback?: (event: MouseEvent, item: GridsterItemConfig) => void;
  emptyCellDropCallback?: (event: DragEvent, item: GridsterItemConfig) => void;
  emptyCellDragCallback?: (event: MouseEvent, item: GridsterItemConfig) => void;
  emptyCellDragMaxCols?: number;
  emptyCellDragMaxRows?: number;
  /**
   * Only for the fixed grid types: fixedRowHeight and fixedColWidth are the whole cell, the gap between
   * items included, instead of the cell without the gap. An item is then rows * fixedRowHeight - margin
   * high and cols * fixedColWidth - margin wide, instead of rows * fixedRowHeight + (rows - 1) * margin.
   */
  ignoreMarginInRow?: boolean;
  dirType?: dirTypes;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [propName: string]: any;
};

export type DragBase = {
  enabled?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  stop?: (item: GridsterItemConfig, itemComponent: GridsterItem, event: MouseEvent) => Promise<any> | void;
  start?: (item: GridsterItemConfig, itemComponent: GridsterItem, event: MouseEvent) => void;
  delayStart?: number;
};

export type Draggable = DragBase & {
  ignoreContentClass?: string;
  ignoreContent?: boolean;
  dragHandleClass?: string;
  dropOverItems?: boolean;
  /**
   * a drop over another item, with dropOverItems. When the callback puts the items on other layers (layerIndex
   * with allowMultiLayer, set on the objects it gets) and that frees the place the item was dropped on, the item
   * goes there
   */
  dropOverItemsCallback?: (source: GridsterItemConfig, target: GridsterItemConfig, grid?: Gridster) => void;
  /** the item moves only across ('x') or only up and down ('y'); both when undefined */
  axis?: 'x' | 'y';
  /** the class gridster-item-moving on the dragged item; without it a large item has no style to calculate again for its content */
  movingClass?: boolean;
  /** a focused item is grabbed and dropped with Space or Enter, moved by a cell with the arrow keys, put back with Escape */
  keyboard?: boolean;
};

/** what happened to an item moved or resized with the keyboard */
export type KeyboardAction = 'grab' | 'move' | 'drop' | 'cancel' | 'resizeStart' | 'resize' | 'resizeEnd' | 'resizeCancel';

export type Resizable = DragBase & {
  handles?: ResizableHandles;
  /** Shift with Space or Enter starts resizing the focused item, the arrow keys move its end edges by a cell, Space or Enter ends, Escape cancels */
  keyboard?: boolean;
};

export type PushDirections = {
  north: boolean;
  east: boolean;
  south: boolean;
  west: boolean;
};

export type GridsterConfigStrict = Required<GridsterConfig> & {
  draggable: Required<Draggable>;
  resizable: Required<Resizable>;
};
