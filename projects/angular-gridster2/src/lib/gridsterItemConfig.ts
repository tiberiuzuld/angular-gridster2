import { GridsterItem } from './gridsterItem';

export type ResizableHandles = {
  s?: boolean;
  e?: boolean;
  n?: boolean;
  w?: boolean;
  se?: boolean;
  ne?: boolean;
  sw?: boolean;
  nw?: boolean;
};

/** the place and the size of an item */
export interface GridsterItemPlace {
  x: number;
  y: number;
  cols: number;
  rows: number;
}

export type GridsterItemConfig = {
  x: number;
  y: number;
  rows: number;
  cols: number;
  layerIndex?: number;
  /**
   * The items with the same group move together: a drag of one of them, with the pointer or the keyboard, moves
   * the others by the same cells. The group moves where there is room for all of it: the dragged item pushes
   * the items in its way (pushItems), the others of the group need free cells. With layers (allowMultiLayer), the
   * items of a group can be one above the other: a resize of one of them moves the same edges of those over and
   * under it by the same cells, where each can have that size. An item dropped on another grid
   * (draggable.dragOut) takes the others with it, each as far from it as it was, or to the first free cells
   * there, which that grid shows during the drag; one that has no room stays. Not with draggable.insertLine.
   */
  group?: string | number;
  initCallback?: (item: GridsterItemConfig, itemComponent: GridsterItem) => void;
  dragEnabled?: boolean;
  /**
   * whether other items can push it; the default follows dragEnabled: an item that cannot be dragged is not pushed.
   * With pushResizeItems only false keeps a resize from making it smaller
   */
  pushEnabled?: boolean;
  resizeEnabled?: boolean;
  resizableHandles?: ResizableHandles;
  compactEnabled?: boolean;
  itemAspectRatio?: number;
  maxItemRows?: number;
  minItemRows?: number;
  maxItemCols?: number;
  minItemCols?: number;
  minItemArea?: number;
  maxItemArea?: number;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [propName: string]: any;
};
