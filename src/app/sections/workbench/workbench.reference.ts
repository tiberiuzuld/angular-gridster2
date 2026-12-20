/** a setting of one item, with the text of its documentation */
export interface ItemField {
  key: string;
  help: string;
  /** number: required; optional: a number that can be left empty; yesno: true, false or not set; none: not edited here */
  kind: 'number' | 'optional' | 'yesno' | 'handles' | 'none';
}

export const itemFields: ItemField[] = [
  { key: 'x', help: 'X position if missing will auto position', kind: 'number' },
  { key: 'y', help: 'Y position if missing will auto position', kind: 'number' },
  { key: 'rows', help: 'Number of rows if missing will use grid option defaultItemRows', kind: 'number' },
  { key: 'cols', help: 'Number of columns if missing will use grid option defaultItemCols', kind: 'number' },
  { key: 'itemAspectRatio', help: 'Override grid option itemAspectRation, ratio for cols/rows, e.g 4/3, 16/9', kind: 'optional' },
  { key: 'minItemRows', help: 'Override grid option minItemRows', kind: 'optional' },
  { key: 'maxItemRows', help: 'Override grid option maxItemRows', kind: 'optional' },
  { key: 'minItemCols', help: 'Override grid option minItemCols', kind: 'optional' },
  { key: 'maxItemCols', help: 'Override grid option maxItemCols', kind: 'optional' },
  { key: 'minItemArea', help: 'Override grid option minItemArea', kind: 'optional' },
  { key: 'maxItemArea', help: 'Override grid option maxItemArea', kind: 'optional' },
  { key: 'dragEnabled', help: 'Override grid option draggable.enabled', kind: 'yesno' },
  {
    key: 'pushEnabled',
    help: 'Whether other items can push this one; when undefined it can if it can be dragged (dragEnabled is not false). With pushResizeItems only false keeps a resize from making it smaller',
    kind: 'yesno'
  },
  { key: 'resizeEnabled', help: 'Override grid option resizable.enabled', kind: 'yesno' },
  { key: 'compactEnabled', help: 'Disable grid option compact for this item', kind: 'yesno' },
  { key: 'initCallback', help: 'Initialization callback and has size > 0', kind: 'none' },
  { key: 'resizableHandles', help: 'Override grid option resizable.handles for this item', kind: 'handles' },
  {
    key: 'layerIndex',
    help: 'The layer of the item, with the grid option allowMultiLayer; the grid option defaultLayerIndex when not set.',
    kind: 'optional'
  },
  {
    key: 'group',
    help: 'The items with the same group move together: a drag of one moves the others by the same cells, where there is room for all of them, and takes them along to another grid. With layers they can be one above the other, and those are resized together.',
    kind: 'optional'
  }
];

export const handles = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'];

/** a method of the api of the grid, with the text of its documentation */
export interface ApiMethod {
  name: string;
  signature: string;
  help: string;
}

export const apiMethods: ApiMethod[] = [
  { name: 'resize', signature: 'resize()', help: 'Call if size of container changes. Grid will auto resize on window resize' },
  { name: 'calculateLayout', signature: 'calculateLayout()', help: 'Call if a recalculation is needed' },
  {
    name: 'getNextPossiblePosition',
    signature: 'getNextPossiblePosition(item: GridsterItemConfig)',
    help: 'Call to get a viable position for item. Returns true if found.'
  },
  {
    name: 'getFirstPossiblePosition',
    signature: 'getFirstPossiblePosition(item: GridsterItemConfig)',
    help: 'Call to get the first viable position for an item. Returns a copy of the item with the future position.'
  },
  {
    name: 'getLastPossiblePosition',
    signature: 'getLastPossiblePosition(item: GridsterItemConfig)',
    help: 'Call to get a viable position for item. Returns a copy of the item with the future position.'
  },
  {
    name: 'getItemComponent',
    signature: 'getItemComponent(item: GridsterItemConfig)',
    help: 'Call to get a internal component for item. Returns a component item or undefined if not found.'
  },
  {
    name: 'updateItem',
    signature: 'updateItem(item: GridsterItemConfig, change: Partial<GridsterItemPlace>, options?: GridsterPlaceOptions)',
    help: 'Moves or resizes an item from code. The items in the way make room, also without pushItems. When there is no room nothing changes. Returns whether it worked, the items that moved, or the reason why not. The button makes the item one row higher.'
  },
  {
    name: 'addItem',
    signature: 'addItem(item: GridsterItemConfig, options?: GridsterPlaceOptions)',
    help: 'Adds an item at its place, and the items there make room. It goes into the list in the option items; without that option, add it to your list right after the call when the result is ok. The button adds a 1 × 1 item at the first cell.'
  },
  {
    name: 'canPlace',
    signature: 'canPlace(item: GridsterItemConfig, change?: Partial<GridsterItemPlace>, options?: GridsterPlaceOptions)',
    help: 'What updateItem or addItem would do, with nothing changed. The button asks for the item one column wider.'
  },
  { name: 'getSelectedItems', signature: 'getSelectedItems()', help: 'The selected items, in the order they were selected, see selectable' },
  {
    name: 'setSelectedItems',
    signature: 'setSelectedItems(items: GridsterItemConfig[])',
    help: 'Selects these items and no other; none with an empty list'
  }
];
