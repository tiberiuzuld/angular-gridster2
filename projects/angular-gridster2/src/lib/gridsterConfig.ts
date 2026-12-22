import type { WritableSignal } from '@angular/core';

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

/** see GridsterApi.updateItem() */
export interface GridsterPlaceOptions {
  /**
   * Which way the items in the way go first: the others are tried when there is no room. Only the ones
   * pushDirections allows. Without it, the way the item moves or grows to the side or up, and down for the rest. Right
   * is towards the higher columns.
   */
  direction?: 'up' | 'down' | 'left' | 'right';
}

/**
 * Why an item could not be placed:
 * - notFound: it is not an item of this grid
 * - notAllowed: the place is outside the grid or no whole number of cells, the size is not within the limits of the
 *   item, itemValidateCallback refuses it, an item to change is read-only, or an item to add is in the grid already,
 *   or is read-only in a grid without the items option
 * - noRoom: the items in the way cannot make room
 * - busy: an item is being dragged, resized or dropped, the call comes from a callback of another one, or the first
 *   items are not in the grid yet, as in initCallback
 */
export type GridsterPlaceReason = 'notFound' | 'notAllowed' | 'noRoom' | 'busy';

/** where an item was placed, and the items that made room for it; or why it was not, and then nothing changed */
export type GridsterPlaceResult =
  | {
      ok: true;
      reason: null;
      place: GridsterItemPlace;
      moved: { item: GridsterItemConfig; from: { x: number; y: number }; to: { x: number; y: number } }[];
    }
  | { ok: false; reason: GridsterPlaceReason; place: null; moved: [] };

export type GridsterApi = {
  calculateLayout: () => void;
  resize: () => void;
  getNextPossiblePosition: (newItem: GridsterItemConfig, startingFrom?: { y?: number; x?: number }) => boolean;
  getFirstPossiblePosition: (item: GridsterItemConfig) => GridsterItemConfig;
  getLastPossiblePosition: (item: GridsterItemConfig) => GridsterItemConfig;
  getItemComponent: (item: GridsterItemConfig) => GridsterItem | undefined;
  /**
   * Moves or resizes an item from code: the items in the way make room, also in a grid without pushItems. The new
   * places are written into the items, and itemChangeCallback is called for each. When there is no room nothing
   * changes, and the result says why. Only this item: the others of its group stay. With a compactType the grid is
   * compacted after this, as after a drag: the items can end at other places than the result says.
   */
  updateItem: (item: GridsterItemConfig, change: Partial<GridsterItemPlace>, options?: GridsterPlaceOptions) => GridsterPlaceResult;
  /**
   * Adds an item at its own place: the items there make room. Without x and y, or with -1, at the first free
   * place. The item goes into the list of the grid, see GridsterConfig.items; without that option the app adds it
   * to its list itself when the result is ok, right after the call and before any await: the grid keeps the cells for
   * it only until the next rendering, at most half a second. A read-only item needs that option.
   */
  addItem: (item: GridsterItemConfig, options?: GridsterPlaceOptions) => GridsterPlaceResult;
  /**
   * What updateItem(), or addItem() for an item that is not in the grid, would do, with nothing changed.
   * itemValidateCallback is called for the places that are tried.
   */
  canPlace: (item: GridsterItemConfig, change?: Partial<GridsterItemPlace>, options?: GridsterPlaceOptions) => GridsterPlaceResult;
  /** the selected items, in the order they were selected, see Selectable */
  getSelectedItems: () => GridsterItemConfig[];
  /** selects these items and no other; none with an empty list */
  setSelectedItems: (items: GridsterItemConfig[]) => void;
};

export type GridsterConfig = {
  gridType?: gridTypes;
  scale?: number;
  fixedColWidth?: number;
  fixedRowHeight?: number;
  /**
   * For the fit grid type: the smallest width of a column, without the gap, in pixels. A grid with so many
   * columns that they would be narrower gives them this width and scrolls. Without it, with 0.
   */
  minColWidth?: number;
  /** For the fit grid type: the smallest height of a row, as minColWidth is for the columns */
  minRowHeight?: number;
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
  /**
   * With allowMultiLayer: the items of this layer show above the items of every other layer, whatever its own
   * index, so a layer under others can be worked on. Its items have the class gridster-item-layer-focused, and the
   * grid the class gridster-layer-focused, for the app to style the rest, as by fading it. No layer with null.
   */
  focusedLayerIndex?: number | null;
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
  /**
   * How far past the last row or column a dragged item has to be for the grid to add one, as a part of a cell,
   * from 0 to 0.5. With 0.5 the grid grows as the item takes cells there, which is with half a cell past the
   * end. With less it grows sooner, before the item takes cells there: with 0 as soon as the item is past the
   * end. Where the item is placed does not change. For a grid that can grow: up to maxRows and maxCols.
   */
  dragGrowThreshold?: number;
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
  /**
   * the grid takes items dragged out of other grids (Draggable.dragOut): all of them, or the ones the function
   * says yes to, asked once in a drag
   */
  acceptItems?: boolean | ((item: GridsterItemConfig, from: Gridster) => boolean);
  /**
   * The list of items the app renders in this grid: an array, or a signal of one. When the grid an item is
   * dragged out of and the grid it is dropped on both give theirs, the grids move the item from one list to the
   * other, at its new place, with nothing else to do for the app. An array is changed in place; a signal gets a
   * new array.
   */
  items?: GridsterItemConfig[] | WritableSignal<GridsterItemConfig[]>;
  /**
   * an item dragged out of another grid was dropped on this one, at the place given. With no items list on both
   * grids the app moves the item here: out of the list of the grid it came from, into the list of this one, at
   * that place. With the lists it is moved already
   */
  itemDropCallback?: (item: GridsterItemConfig, place: GridsterItemPlace, from: Gridster, to: Gridster) => void;
  draggable?: Draggable;
  resizable?: Resizable;
  selectable?: Selectable;
  swap?: boolean;
  swapWhileDragging?: boolean;
  /**
   * The items that touch an edge of a resized item grow into the cells it leaves as that edge moves inwards, as
   * far as each can, and have their own size again as it moves back. With pushResizeItems, which makes them
   * smaller as the item grows, two items share a width or a height between them. An item that is only partly
   * beside the edge grows along its whole side, also over free cells that the resized item did not have.
   */
  resizeNeighbours?: boolean;
  /**
   * With swap: an item dragged onto several items changes places with all of them. They take the cells it
   * left, each moved by as many cells as the dragged item, the other way, so they keep their arrangement. Only
   * when all of them fit there and can be dragged. With pushItems the push comes first.
   */
  swapMultiple?: boolean;
  pushItems?: boolean;
  disablePushOnDrag?: boolean;
  disablePushOnResize?: boolean;
  disableAutoPositionOnConflict?: boolean;
  pushDirections?: PushDirections;
  /**
   * With pushItems: a pushed item goes back towards its place as far as there is room, cell by cell, as the
   * item that pushed it moves away. Without it a pushed item stays where it was pushed to until its whole
   * place is free, which leaves gaps behind a small item dragged over a large one.
   */
  pushBackPartially?: boolean;
  /**
   * With pushItems: the items further along the way of a pushed item move the same way by as many cells, also
   * the ones beside its column or row, so they keep their place relative to it: as a row or a column added at
   * that place. Each as far as it can: an item that cannot be pushed, or has no room, stays.
   */
  pushLine?: boolean;
  /**
   * The new push, in place of the one of version 22.2 and before: it works the places of the items out anew at each
   * step from where they were, and tries other places for them when the first ones leave no room, where the old one
   * moves them step by step, with a limit of tries, and brings them back along the way each went. The items
   * can end at other places. It is faster in most grids with free cells, and slower in a large grid without any,
   * where the old one gives up sooner. It also swaps, see swap, and makes items smaller, see
   * pushResizeItems, in the same plan: an item the moved one swaps with, or makes smaller, can push others. The
   * default in the next major version; with it, the push of an item's drag and resize is a GridsterPushPlan, not a
   * GridsterPush, and its swap and pushResize do nothing.
   */
  newPush?: boolean;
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
  /**
   * With enableEmptyCellDrop and pushItems: during the drag of a new item over the grid, the items under it
   * move out of its way as for the drag of one of them, and go back when it leaves. A drop keeps them there,
   * and emptyCellDropCallback gets the place they made. Over items that cannot be pushed the new item keeps the
   * last place it had, as the preview shows, and has none when it came in there. In place of
   * enableOccupiedCellDrop.
   */
  pushItemsOnDrop?: boolean;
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
  /**
   * An item can be dragged out of the grid with the pointer. Over another grid that takes items (acceptItems)
   * that grid shows the cells the item would get and pushes its own items out of the way (pushItems), and a
   * drop there moves the item to it (items, itemDropCallback). A drop anywhere else calls dropOutsideCallback. The item is fixed to the window while it is outside: not for a grid inside
   * an element with a transform, or with the scale option.
   */
  dragOut?: boolean;
  /**
   * an item dragged out of the grid (dragOut) was dropped where no grid takes it, as on a toolbar or a bin: the
   * event is the mouseup or touchend of the drop. The item goes back to its place unless the app takes it away
   */
  dropOutsideCallback?: (item: GridsterItemConfig, itemComponent: GridsterItem, event: MouseEvent) => void;
  /**
   * The other items stay where they are during a drag. Over another item, a line on one side of it shows
   * where the dragged item goes on the drop, on the side it is dragged in from: above or below it, where the
   * items then move down, or before or after it, where they move to the end of the row; pushDirections south
   * and east say which of the two the grid has. In place of pushItems, swap and dropOverItems for a drag
   */
  insertLine?: boolean;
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

/**
 * A press on an item selects it, and a press on the grid itself selects none. With Ctrl or Cmd the press adds
 * the item to the selection or takes it out, with Shift it selects the items from the last one pressed up to
 * it, in the order of the grid. A selected item has the class gridster-item-selected.
 *
 * The items take the focus, and Space or Enter on a focused item do what a press on it does, with the same
 * modifiers; Escape selects none, and Ctrl or Cmd with A selects all. Where the keyboard also moves or resizes
 * the items, Space or Enter grab the item they select, and Shift with them resizes it and does not select up to it.
 */
export interface Selectable {
  enabled?: boolean;
  /** more than one item can be selected, with Ctrl, Cmd or Shift */
  multiple?: boolean;
  /** the selection changed: the selected items, in the order they were selected */
  change?: (selected: GridsterItemConfig[], grid: Gridster) => void;
}

export type PushDirections = {
  north: boolean;
  east: boolean;
  south: boolean;
  west: boolean;
};

export type GridsterConfigStrict = Required<GridsterConfig> & {
  draggable: Required<Draggable>;
  resizable: Required<Resizable>;
  selectable: Required<Selectable>;
};
