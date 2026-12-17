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
