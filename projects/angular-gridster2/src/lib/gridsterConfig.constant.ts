import { CompactType, DirTypes, DisplayGrid, GridsterConfig, GridType } from './gridsterConfig';

export const GridsterConfigService: GridsterConfig = {
  gridType: GridType.Fit, // 'fit' will fit the items in the container without scroll;
  scale: 1, // scale param to zoom in/zoom out
  // 'scrollVertical' will fit on width and height of the items will be the same as the width
  // 'scrollHorizontal' will fit on height and width of the items will be the same as the height
  // 'fixed' will set the rows and columns dimensions based on fixedColWidth and fixedRowHeight options
  // 'verticalFixed' will set the rows to fixedRowHeight and columns width will fit the space available
  // 'horizontalFixed' will set the columns to fixedColWidth and rows height will fit the space available
  fixedColWidth: 250, // fixed col width for gridType: 'fixed'
  fixedRowHeight: 250, // fixed row height for gridType: 'fixed'
  minColWidth: 0, // for gridType 'fit': the smallest width of a column, where the grid scrolls and does not make it narrower; 0 for none
  minRowHeight: 0, // for gridType 'fit': the smallest height of a row, where the grid scrolls and does not make it lower; 0 for none
  keepFixedHeightInMobile: false, // keep the height from fixed gridType in mobile layout
  keepFixedWidthInMobile: false, // keep the width from fixed gridType in mobile layout
  orderItemsInDom: false, // keep the item elements in the order of the grid, row by row: the order of Tab and of screen readers
  keepOrderInMobile: false, // stack the items in mobile layout row by row, as they are in the grid, instead of in the order of the items in the DOM
  setGridSize: false, // sets grid size depending on content
  compactType: CompactType.None, // compact items: 'none' | 'compactUp' | 'compactLeft' | 'compactUp&Left' | 'compactLeft&Up'
  mobileBreakpoint: 640, // if the screen is not wider that this, remove the grid layout and stack the items
  useBodyForBreakpoint: false, // whether to use the body width to determine the mobile breakpoint. Uses the element width when false.
  allowMultiLayer: false,
  defaultLayerIndex: 0,
  maxLayerIndex: 2,
  baseLayerIndex: 1,
  focusedLayerIndex: null, // with allowMultiLayer: the layer whose items show above all the others; none with null
  minCols: 1, // minimum amount of columns in the grid
  maxCols: 100, // maximum amount of columns in the grid
  minRows: 1, // minimum amount of rows in the grid
  maxRows: 100, // maximum amount of rows in the grid
  defaultItemCols: 1, // default width of an item in columns
  defaultItemRows: 1, // default height of an item in rows
  itemAspectRatio: null, // set a fixed aspect ratio for an item to have in cols/rows e.g. 1/1 or 4/3 or 16/9
  maxItemCols: 50, // max item number of cols
  maxItemRows: 50, // max item number of rows
  minItemCols: 1, // min item number of columns
  minItemRows: 1, // min item number of rows
  minItemArea: 1, // min item area: cols * rows
  maxItemArea: 2500, // max item area: cols * rows
  addEmptyRowsCount: 0, // add a number of extra empty rows at the end
  dragGrowThreshold: 0.5, // the part of a cell, 0 to 0.5, a dragged item is past the last row or column for the grid to add one
  rowHeightRatio: 1, // row height ratio from column width
  margin: 10, // margin between grid items
  outerMargin: true, // if margins will apply to the sides of the container
  outerMarginTop: null, // override outer margin for grid
  outerMarginRight: null, // override outer margin for grid
  outerMarginBottom: null, // override outer margin for grid
  outerMarginLeft: null, // override outer margin for grid
  useTransformPositioning: true, // toggle between transform or top/left positioning of items
  scrollSensitivity: 10, // margin of the dashboard where to start scrolling
  scrollSpeed: 20, // how much to scroll each mouse move when in the scrollSensitivity zone
  keyboardAnnouncement: undefined, // the text a screen reader reads as an item is moved or resized with the keyboard, in place of the English one
  // Arguments: action ('grab', 'move', 'drop', 'cancel', 'resizeStart', 'resize', 'resizeEnd' or 'resizeCancel'), item, place: { x, y, cols, rows } where the item is now
  scrollContainers: false, // while dragging or resizing at an edge of the page or of a scrolling container of the grid, scroll it too: where the grid cannot scroll further
  initCallback: undefined, // callback to call when the grid is initialized, before its first layout: cell sizes are not known yet. Arguments: gridsterComponent, gridsterApi
  destroyCallback: undefined, // callback to call after grid has destroyed. Arguments: gridsterComponent
  gridSizeChangedCallback: undefined, // callback to call after grid has changed size. Arguments: gridsterComponent
  itemChangeCallback: undefined, // callback to call for each item when is changes x, y, rows, cols, with where it was before.
  itemPushCallback: undefined, // callback for each item a drag or a resize pushes to another place, while it goes on.
  // Arguments: gridsterItem, gridsterItemComponent
  itemResizeCallback: undefined, // callback to call for each item when width/height changes.
  // Arguments: gridsterItem, gridsterItemComponent
  itemInitCallback: undefined, // callback to call for each item when is initialized.
  // Arguments: gridsterItem, gridsterItemComponent
  itemRemovedCallback: undefined, // callback to call for each item when is initialized.
  // Arguments: gridsterItem, gridsterItemComponent
  itemValidateCallback: undefined, // callback to call to validate item position/size. Return true if valid.
  // Arguments: gridsterItem
  enableEmptyCellHover: false, // show the free cells under the mouse that a new item would take; style .gridster-empty-cell-hover, add content with the attribute gridsterEmptyCellHover
  enableEmptyCellClick: false, // enable empty cell click events
  enableEmptyCellContextMenu: false, // enable empty cell context menu (right click) events
  enableEmptyCellDrop: false, // enable empty cell drop events
  enableEmptyCellDrag: false, // enable empty cell drag events
  enableOccupiedCellDrop: false, // enable occupied cell drop events
  pushItemsOnDrop: false, // with enableEmptyCellDrop and pushItems: the items move out of the way of a new item dragged over the grid
  emptyCellClickCallback: undefined, // empty cell click callback
  emptyCellContextMenuCallback: undefined, // empty cell context menu (right click) callback
  emptyCellDropCallback: undefined, // empty cell drag drop callback. HTML5 Drag & Drop
  emptyCellDragCallback: undefined, // empty cell drag and create item like excel cell selection
  emptyCellDragMaxCols: 50, // limit empty cell drag max cols
  emptyCellDragMaxRows: 50, // limit empty cell drag max rows
  // Arguments: event, gridsterItem{x, y, rows: defaultItemRows, cols: defaultItemCols}
  ignoreMarginInRow: false, // fixedRowHeight and fixedColWidth are the whole cell, gap included: an item is rows * fixedRowHeight - margin high (see #162, #224, #977)
  acceptItems: false, // take items dragged out of other grids (draggable.dragOut): true, or a function(item, fromGrid) that says which
  items: undefined, // the list of items rendered in the grid, array or signal: grids that both give it move a dropped item between their lists
  itemDropCallback: undefined, // callback when an item of another grid is dropped on this one. Arguments: item, place, fromGrid, toGrid
  draggable: {
    delayStart: 0, // milliseconds to delay the start of drag, useful for touch interaction
    enabled: false, // enable/disable draggable items
    ignoreContentClass: 'gridster-item-content', // default content class to ignore the drag event from
    ignoreContent: false, // if true drag will start only from elements from `dragHandleClass`
    dragHandleClass: 'drag-handler', // drag event only from this class. If `ignoreContent` is true.
    stop: undefined, // callback when dragging an item stops.  Accepts Promise return to cancel/approve drag.
    start: undefined, // callback when dragging an item starts.
    // Arguments: item, gridsterItem, event
    dropOverItems: false, // enable drop items on top other item
    dropOverItemsCallback: undefined, // callback on drop over another item
    // Arguments: source, target, gridComponent
    dragOut: false, // an item can be dragged out of the grid: onto a grid with acceptItems, or anywhere else for dropOutsideCallback
    dropOutsideCallback: undefined, // callback when an item dragged out is dropped where no grid takes it. Arguments: item, gridsterItem, event
    insertLine: false, // over another item a line shows where the dragged item is inserted on the drop, and nothing moves before it
    axis: undefined, // 'x' to move only across, 'y' only up and down
    movingClass: true, // the class gridster-item-moving on the dragged item
    keyboard: false // a focused item is grabbed and dropped with Space or Enter, moved with the arrow keys, put back with Escape
  },
  resizable: {
    delayStart: 0, // milliseconds to delay the start of resize, useful for touch interaction
    enabled: false, // enable/disable resizable items
    handles: {
      s: true,
      e: true,
      n: true,
      w: true,
      se: true,
      ne: true,
      sw: true,
      nw: true
    }, // resizable edges of an item
    stop: undefined, // callback when resizing an item stops. Accepts Promise return to cancel/approve resize.
    start: undefined, // callback when resizing an item starts.
    keyboard: false // Shift with Space or Enter resizes the focused item: the arrow keys move its end edges, Space or Enter ends, Escape cancels
    // Arguments: item, gridsterItem, event
  },
  selectable: {
    enabled: false, // a press on an item selects it, with the class gridster-item-selected
    multiple: true, // Ctrl or Cmd adds an item or takes it out, Shift selects up to the item
    change: undefined // callback when the selection changes. Arguments: selected items, grid
  },
  swap: true, // allow items to switch position if drop on top of another
  swapWhileDragging: false, // allow items to switch position while dragging
  swapMultiple: false, // with swap: an item dragged onto several items changes places with all of them
  pushItems: false, // push items when resizing and dragging
  disablePushOnDrag: false, // disable push on drag
  disablePushOnResize: false, // disable push on resize
  pushDirections: { north: true, east: true, south: true, west: true }, // control the directions items are pushed
  pushBackPartially: false, // a pushed item goes back towards its place as far as there is room
  newPush: false, // the new push, see GridsterConfig.newPush
  pushLine: false, // the items further along the way of a pushed item move with it, as a row or column added there
  pushResizeItems: false, // on resize of item will shrink adjacent items
  resizeNeighbours: false, // the items that touch an edge of a resized item grow into the cells it leaves
  displayGrid: DisplayGrid.OnDragAndResize, // display background grid of rows and columns
  disableWindowResize: false, // disable the window on resize listener. This will stop grid to recalculate on window resize.
  disableWarnings: false, // disable console log warnings about misplacement of grid items
  scrollToNewItems: false, // scroll to new items placed in a scrollable view
  disableScrollHorizontal: false, // disable horizontal scrolling
  disableScrollVertical: false, // disable vertical scrolling
  enableBoundaryControl: false, // enable boundary control while dragging items
  disableAutoPositionOnConflict: false, // disable auto-position of items on conflict state,
  dirType: DirTypes.LTR // page direction, rtl=right to left ltr= left to right, if you use rtl language set dirType to rtl
};
