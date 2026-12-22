import { DisplayGrid } from 'angular-gridster2';

export type Value = boolean | number | string | null;

export interface Choice {
  value: string;
  label: string;
  /** how the value is written in a config */
  code: string;
}

export interface Option {
  /** where the option is in GridsterConfig */
  path: string;
  label: string;
  help: string;
  kind: 'switch' | 'number' | 'choice' | 'text';
  /** a number that can be left empty */
  optional?: boolean;
  step?: number;
  choices?: Choice[];
  min?: number;
  max?: number;
}

export interface Group {
  name: string;
  options: Option[];
}

/** every option of GridsterConfig that is a value, with the text of its documentation */
export const groups: Group[] = [
  {
    name: 'Grid type',
    options: [
      {
        path: 'gridType',
        label: 'Grid type',
        help: 'Different types for layout for the grid. See Grid Types table',
        kind: 'choice',
        choices: [
          { value: 'fit', label: 'Fit', code: 'GridType.Fit' },
          { value: 'scrollVertical', label: 'Scroll vertical', code: 'GridType.ScrollVertical' },
          { value: 'scrollHorizontal', label: 'Scroll horizontal', code: 'GridType.ScrollHorizontal' },
          { value: 'fixed', label: 'Fixed', code: 'GridType.Fixed' },
          { value: 'verticalFixed', label: 'Vertical fixed', code: 'GridType.VerticalFixed' },
          { value: 'horizontalFixed', label: 'Horizontal fixed', code: 'GridType.HorizontalFixed' }
        ]
      },
      { path: 'fixedColWidth', label: 'Fixed col width', help: 'Fixed col width for gridType: fixed', kind: 'number', min: 0 },
      { path: 'fixedRowHeight', label: 'Fixed row height', help: 'Fixed row height for gridType: fixed', kind: 'number', min: 0 },
      {
        path: 'minColWidth',
        label: 'Min col width',
        help: 'For gridType fit: the smallest width of a column, without the gap. A grid with so many columns that they would be narrower gives them this width and scrolls. 0 for none',
        kind: 'number',
        min: 0
      },
      {
        path: 'minRowHeight',
        label: 'Min row height',
        help: 'For gridType fit: the smallest height of a row, without the gap. A grid with so many rows that they would be lower gives them this height and scrolls. 0 for none',
        kind: 'number',
        min: 0
      },
      {
        path: 'keepFixedHeightInMobile',
        label: 'Keep fixed height in mobile',
        help: 'Keep the height from fixed gridType in mobile layout',
        kind: 'switch'
      },
      {
        path: 'keepFixedWidthInMobile',
        label: 'Keep fixed width in mobile',
        help: 'Keep the width from fixed gridType in mobile layout',
        kind: 'switch'
      },
      {
        path: 'keepOrderInMobile',
        label: 'Keep order in mobile',
        help: 'Stack the items in mobile layout row by row, in the order of their position in the grid, instead of in the order of the items in the DOM. Other content inside gridster is placed before the items',
        kind: 'switch'
      },
      { path: 'setGridSize', label: 'Set grid size', help: 'Sets grid size depending on content', kind: 'switch' },
      {
        path: 'mobileBreakpoint',
        label: 'Mobile breakpoint',
        help: 'If the screen is not wider that this, remove the grid layout and stack the items',
        kind: 'number',
        min: 0
      },
      {
        path: 'useBodyForBreakpoint',
        label: 'Use body for breakpoint',
        help: 'Use the width of the <body> element to determine when to switch to the mobile layout',
        kind: 'switch'
      },
      {
        path: 'rowHeightRatio',
        label: 'Row height ratio',
        help: 'Row height ratio from column width for gridType: scrollVertical and scrollHorizontal',
        kind: 'number',
        min: 0,
        step: 0.1
      }
    ]
  },
  {
    name: 'Grid size',
    options: [
      { path: 'minCols', label: 'Min cols', help: 'Minimum amount of columns in the grid', kind: 'number', min: 0 },
      { path: 'maxCols', label: 'Max cols', help: 'Maximum amount of columns in the grid', kind: 'number', min: 0 },
      { path: 'minRows', label: 'Min rows', help: 'Minimum amount of rows in the grid', kind: 'number', min: 0 },
      { path: 'maxRows', label: 'Max rows', help: 'Maximum amount of rows in the grid', kind: 'number', min: 0 },
      { path: 'defaultItemCols', label: 'Default item cols', help: 'Default width of an item in columns', kind: 'number', min: 0 },
      { path: 'defaultItemRows', label: 'Default item rows', help: 'Default height of an item in rows', kind: 'number', min: 0 },
      { path: 'addEmptyRowsCount', label: 'Add empty rows count', help: 'Add a number of extra empty rows at the end', kind: 'number', min: 0 },
      {
        path: 'dragGrowThreshold',
        label: 'Drag grow threshold',
        help: 'How far past the last row or column a dragged item has to be for the grid to add one, as a part of a cell, from 0 to 0.5. With 0.5 the grid grows as the item takes cells there. With less it grows sooner: with 0 as soon as the item is past the end. Where the item is placed does not change',
        kind: 'number',
        min: 0,
        max: 0.5,
        step: 0.1
      }
    ]
  },
  {
    name: 'Margins',
    options: [
      { path: 'margin', label: 'Margin', help: 'Margin between grid items', kind: 'number', min: 0 },
      { path: 'outerMargin', label: 'Outer margin', help: 'If margins will apply to the sides of the container', kind: 'switch' },
      { path: 'outerMarginTop', label: 'Outer margin top', help: 'Override top outer margin for grid', kind: 'number', optional: true, min: 0 },
      { path: 'outerMarginRight', label: 'Outer margin right', help: 'Override right outer margin for grid', kind: 'number', optional: true, min: 0 },
      {
        path: 'outerMarginBottom',
        label: 'Outer margin bottom',
        help: 'Override bottom outer margin for grid',
        kind: 'number',
        optional: true,
        min: 0
      },
      { path: 'outerMarginLeft', label: 'Outer margin left', help: 'Override left outer margin for grid', kind: 'number', optional: true, min: 0 }
    ]
  },
  {
    name: 'Grid lines',
    options: [
      {
        path: 'displayGrid',
        label: 'Display grid',
        help: 'Display background grid of rows and columns',
        kind: 'choice',
        choices: [
          { value: 'always', label: 'Always', code: 'DisplayGrid.Always' },
          { value: 'onDrag&Resize', label: 'On drag and resize', code: 'DisplayGrid.OnDragAndResize' },
          { value: 'none', label: 'None', code: 'DisplayGrid.None' }
        ]
      }
    ]
  },
  {
    name: 'Compact',
    options: [
      {
        path: 'compactType',
        label: 'Compact type',
        help: 'Compact items',
        kind: 'choice',
        choices: [
          { value: 'none', label: 'None', code: 'CompactType.None' },
          { value: 'compactUp', label: 'Compact up', code: 'CompactType.CompactUp' },
          { value: 'compactLeft', label: 'Compact left', code: 'CompactType.CompactLeft' },
          { value: 'compactUp&Left', label: 'Compact up and left', code: 'CompactType.CompactUpAndLeft' },
          { value: 'compactLeft&Up', label: 'Compact left and up', code: 'CompactType.CompactLeftAndUp' },
          { value: 'compactRight', label: 'Compact right', code: 'CompactType.CompactRight' },
          { value: 'compactUp&Right', label: 'Compact up and right', code: 'CompactType.CompactUpAndRight' },
          { value: 'compactRight&Up', label: 'Compact right and up', code: 'CompactType.CompactRightAndUp' },
          { value: 'compactDown', label: 'Compact down', code: 'CompactType.CompactDown' },
          { value: 'compactDown&Left', label: 'Compact down and left', code: 'CompactType.CompactDownAndLeft' },
          { value: 'compactLeft&Down', label: 'Compact left and down', code: 'CompactType.CompactLeftAndDown' },
          { value: 'compactDown&Right', label: 'Compact down and right', code: 'CompactType.CompactDownAndRight' },
          { value: 'compactRight&Down', label: 'Compact right and down', code: 'CompactType.CompactRightAndDown' },
          { value: 'compactGrid', label: 'Compact grid', code: 'CompactType.CompactGrid' }
        ]
      }
    ]
  },
  {
    name: 'Drag',
    options: [
      {
        path: 'scrollSensitivity',
        label: 'Scroll sensitivity',
        help: 'How close to the edge of the grid, in pixels, a drag or a resize starts to scroll it.',
        kind: 'number',
        min: 0
      },
      {
        path: 'scrollSpeed',
        label: 'Scroll speed',
        help: 'How far the grid scrolls on each move of the pointer in that zone, in pixels.',
        kind: 'number',
        min: 0
      },
      {
        path: 'scrollContainers',
        label: 'Scroll containers',
        help: 'Auto scroll the page and scrolling containers of the grid when on their edge',
        kind: 'switch'
      },
      {
        path: 'draggable.delayStart',
        label: 'Delay start',
        help: 'Milliseconds to delay the start of drag, useful for touch interaction',
        kind: 'number',
        min: 0
      },
      { path: 'draggable.enabled', label: 'Enabled', help: 'Enable/disable draggable items', kind: 'switch' },
      {
        path: 'draggable.ignoreContentClass',
        label: 'Ignore content class',
        help: 'Default content class to ignore the drag event from',
        kind: 'text'
      },
      {
        path: 'draggable.ignoreContent',
        label: 'Ignore content',
        help: 'If true drag will start only from elements from dragHandleClass',
        kind: 'switch'
      },
      {
        path: 'draggable.dragHandleClass',
        label: 'Drag handle class',
        help: 'Drag event only from this class. If ignoreContent is true.',
        kind: 'text'
      },
      {
        path: 'draggable.dropOverItems',
        label: 'Drop over items',
        help: 'Enable items drop over another, will work if swap and push is disabled',
        kind: 'switch'
      },
      {
        path: 'draggable.insertLine',
        label: 'Insert line',
        help: 'The other items stay where they are during a drag. Over another item a line (gridster-preview.gridster-preview-line) on one side of it shows where the dragged item goes on the drop, on the side it is dragged in from: above or below it, where the items then move down, or before or after it, where they move to the end of the row. pushDirections.south and pushDirections.east say which of the two the grid has. In place of pushItems, swap and dropOverItems for a drag',
        kind: 'switch'
      },
      {
        path: 'draggable.axis',
        label: 'Axis',
        help: "The items move only across with 'x', only up and down with 'y'; both when undefined",
        kind: 'choice',
        choices: [
          { value: '', label: 'Both', code: 'undefined' },
          { value: 'x', label: 'Horizontal only', code: "'x'" },
          { value: 'y', label: 'Vertical only', code: "'y'" }
        ]
      },
      {
        path: 'draggable.movingClass',
        label: 'Moving class',
        help: 'Puts the class gridster-item-moving on the dragged item. Without it the item content has no style to calculate again when a drag starts and ends, which helps a large item',
        kind: 'switch'
      },
      {
        path: 'draggable.keyboard',
        label: 'Keyboard',
        help: 'A focused item is grabbed and dropped with Space or Enter, moved by a cell with the arrow keys and put back with Escape; it is also dropped when it loses focus',
        kind: 'switch'
      },
      {
        path: 'disableScrollHorizontal',
        label: 'Disable scroll horizontal',
        help: 'Enable/disable auto horizontal scrolling when on edge of grid',
        kind: 'switch'
      },
      {
        path: 'disableScrollVertical',
        label: 'Disable scroll vertical',
        help: 'Enable/disable auto vertical scrolling when on edge of grid',
        kind: 'switch'
      },
      {
        path: 'enableBoundaryControl',
        label: 'Enable boundary control',
        help: 'Enable/disable boundary control while dragging items',
        kind: 'switch'
      }
    ]
  },
  {
    name: 'Resize',
    options: [
      {
        path: 'resizable.delayStart',
        label: 'Delay start',
        help: 'Milliseconds to delay the start of resize, useful for touch interaction',
        kind: 'number',
        min: 0
      },
      { path: 'resizable.enabled', label: 'Enabled', help: 'Enable/disable resizable items', kind: 'switch' },
      { path: 'resizable.handles.s', label: 'Handle: bottom edge', help: 'The bottom edge of an item resizes it.', kind: 'switch' },
      { path: 'resizable.handles.e', label: 'Handle: right edge', help: 'The right edge of an item resizes it.', kind: 'switch' },
      { path: 'resizable.handles.n', label: 'Handle: top edge', help: 'The top edge of an item resizes it.', kind: 'switch' },
      { path: 'resizable.handles.w', label: 'Handle: left edge', help: 'The left edge of an item resizes it.', kind: 'switch' },
      { path: 'resizable.handles.se', label: 'Handle: bottom right corner', help: 'The bottom right corner of an item resizes it.', kind: 'switch' },
      { path: 'resizable.handles.ne', label: 'Handle: top right corner', help: 'The top right corner of an item resizes it.', kind: 'switch' },
      { path: 'resizable.handles.sw', label: 'Handle: bottom left corner', help: 'The bottom left corner of an item resizes it.', kind: 'switch' },
      { path: 'resizable.handles.nw', label: 'Handle: top left corner', help: 'The top left corner of an item resizes it.', kind: 'switch' },
      {
        path: 'resizable.keyboard',
        label: 'Keyboard',
        help: 'Shift with Space or Enter starts resizing the focused item, the arrow keys move its right and bottom edges (its left one in a right-to-left grid) by a cell, where a handle can move them, Space or Enter keeps the size, Escape puts it back; the size is also kept when the item loses focus',
        kind: 'switch'
      }
    ]
  },
  {
    name: 'Push',
    options: [
      { path: 'pushItems', label: 'Push items', help: 'Push items when resizing and dragging', kind: 'switch' },
      { path: 'disablePushOnDrag', label: 'Disable push on drag', help: 'Disable push on drag', kind: 'switch' },
      { path: 'disablePushOnResize', label: 'Disable push on resize', help: 'Disable push on resize', kind: 'switch' },
      { path: 'pushDirections.north', label: 'Push up', help: 'A dragged or resized item can push the items in its way up.', kind: 'switch' },
      {
        path: 'pushDirections.east',
        label: 'Push to the right',
        help: 'A dragged or resized item can push the items in its way to the right.',
        kind: 'switch'
      },
      { path: 'pushDirections.south', label: 'Push down', help: 'A dragged or resized item can push the items in its way down.', kind: 'switch' },
      {
        path: 'pushDirections.west',
        label: 'Push to the left',
        help: 'A dragged or resized item can push the items in its way to the left.',
        kind: 'switch'
      },
      {
        path: 'pushBackPartially',
        label: 'Push back partially',
        help: 'With pushItems: a pushed item goes back towards its place as far as there is room, cell by cell, as the item that pushed it moves away. Without it a pushed item stays where it was pushed to until its whole place is free, which leaves gaps behind a small item dragged over a large one',
        kind: 'switch'
      },
      {
        path: 'newPush',
        label: 'New push',
        help: 'The new push, in place of the one of version 22.2 and before: it works the places of the items out anew at each step from where they were, and tries other places when the first ones leave no room. It swaps and makes items smaller (pushResizeItems) in the same plan. The items can end at other places. Faster in most grids with free cells, slower in a large grid without any. The default in the next major version',
        kind: 'switch'
      },
      {
        path: 'pushLine',
        label: 'Push line',
        help: 'With pushItems: the items further along the way of a pushed item move the same way by as many cells, also the ones beside its column or row, so they keep their place relative to it: as a row or a column added at that place. An item that cannot be pushed, or has no room, stays',
        kind: 'switch'
      },
      { path: 'pushResizeItems', label: 'Push resize items', help: 'On resize of item will shrink adjacent items', kind: 'switch' },
      {
        path: 'resizeNeighbours',
        label: 'Resize neighbours',
        help: 'The items that touch an edge of a resized item grow into the cells it leaves as that edge moves inwards, as far as each can. With pushResizeItems, two items share a width or a height between them',
        kind: 'switch'
      }
    ]
  },
  {
    name: 'Swap',
    options: [
      {
        path: 'swap',
        label: 'Swap',
        help: 'Allow items to switch position if drop on top of another',
        kind: 'switch'
      },
      { path: 'swapWhileDragging', label: 'Swap while dragging', help: 'Swap items while dragging and save new position', kind: 'switch' },
      {
        path: 'swapMultiple',
        label: 'Swap multiple',
        help: 'With swap: an item dragged onto several items changes places with all of them. They take the cells it left and keep their arrangement, when all of them fit there. With pushItems the push comes first',
        kind: 'switch'
      }
    ]
  },
  {
    name: 'Selection',
    options: [
      {
        path: 'selectable.enabled',
        label: 'Enabled',
        help: 'A press on an item selects it. A selected item has the class gridster-item-selected, which draws a blue outline. An item taken out of the grid is taken out of the selection',
        kind: 'switch'
      },
      { path: 'selectable.multiple', label: 'Multiple', help: 'More than one item can be selected, with Ctrl, Cmd or Shift', kind: 'switch' }
    ]
  },
  {
    name: 'Empty cells',
    options: [
      {
        path: 'enableEmptyCellHover',
        label: 'Enable empty cell hover',
        help: 'Shows the free cells under the mouse that a new item would take, in the element .gridster-empty-cell-hover, which can be styled. Content in the grid with the attribute gridsterEmptyCellHover shows inside it and takes its own press and right click, with no empty cell drag or context menu; its click also reaches the empty cell click callback, unless it stops it',
        kind: 'switch'
      },
      { path: 'enableEmptyCellClick', label: 'Enable empty cell click', help: 'Enable empty cell click events', kind: 'switch' },
      {
        path: 'enableEmptyCellContextMenu',
        label: 'Enable empty cell context menu',
        help: 'Enable empty cell context menu (right click) events',
        kind: 'switch'
      },
      { path: 'enableEmptyCellDrop', label: 'Enable empty cell drop', help: 'Enable empty cell drop events', kind: 'switch' },
      { path: 'enableEmptyCellDrag', label: 'Enable empty cell drag', help: 'Enable empty cell drag events', kind: 'switch' },
      { path: 'enableOccupiedCellDrop', label: 'Enable occupied cell drop', help: 'Enable occupied cell drop events', kind: 'switch' },
      {
        path: 'pushItemsOnDrop',
        label: 'Push items on drop',
        help: 'With enableEmptyCellDrop and pushItems: during the drag of a new item over the grid, the items under it move out of its way as for the drag of one of them, and go back when it leaves. A drop keeps them there, and emptyCellDropCallback gets the place they made. Over items that cannot be pushed the new item keeps the last place it had, as the preview shows, and has none when it came in there. In place of enableOccupiedCellDrop',
        kind: 'switch'
      },
      { path: 'emptyCellDragMaxCols', label: 'Empty cell drag max cols', help: 'Limit empty cell drag max cols', kind: 'number', min: 0 },
      { path: 'emptyCellDragMaxRows', label: 'Empty cell drag max rows', help: 'Limit empty cell drag max rows', kind: 'number', min: 0 }
    ]
  },
  {
    name: 'Between grids',
    options: [
      {
        path: 'acceptItems',
        label: 'Accept items',
        help: 'The grid takes the items dragged out of other grids: all of them with true, or the ones the function says yes to. Over it, the grid shows the cells the item would get, and pushes its own items out of the way as for one of them, with pushItems',
        kind: 'switch'
      },
      {
        path: 'draggable.dragOut',
        label: 'Drag out',
        help: 'An item can be dragged out of the grid with the pointer. Outside, it has the class gridster-item-outside and is fixed to the window, so the grid does not clip it: not for a grid inside an element with a transform, or with scale. Its grid shows as it was before the drag',
        kind: 'switch'
      }
    ]
  },
  {
    name: 'Item limits',
    options: [
      {
        path: 'itemAspectRatio',
        label: 'Item aspect ratio',
        help: 'Override grid option itemAspectRation, ratio for cols/rows, e.g 4/3, 16/9',
        kind: 'number',
        optional: true,
        min: 0,
        step: 0.1
      },
      { path: 'maxItemCols', label: 'Max item cols', help: 'Override grid option maxItemCols', kind: 'number', min: 0 },
      { path: 'maxItemRows', label: 'Max item rows', help: 'Override grid option maxItemRows', kind: 'number', min: 0 },
      { path: 'minItemCols', label: 'Min item cols', help: 'Override grid option minItemCols', kind: 'number', min: 0 },
      { path: 'minItemRows', label: 'Min item rows', help: 'Override grid option minItemRows', kind: 'number', min: 0 },
      { path: 'minItemArea', label: 'Min item area', help: 'Override grid option minItemArea', kind: 'number', min: 0 },
      { path: 'maxItemArea', label: 'Max item area', help: 'Override grid option maxItemArea', kind: 'number', min: 0 }
    ]
  },
  {
    name: 'Layers',
    options: [
      { path: 'allowMultiLayer', label: 'Allow multi layer', help: 'Allow items show in layers', kind: 'switch' },
      { path: 'defaultLayerIndex', label: 'Default layer index', help: 'Default layer index of an item in gridster', kind: 'number', min: 0 },
      { path: 'maxLayerIndex', label: 'Max layer index', help: 'Max layer index of an item in gridster', kind: 'number', min: 0 },
      {
        path: 'baseLayerIndex',
        label: 'Base layer index',
        help: 'Z-index of the lowest layer. An item gets the z-index baseLayerIndex + 2 * layerIndex, and one more while it is dragged or resized, so it stays below the layer above',
        kind: 'number',
        min: 0
      },
      {
        path: 'focusedLayerIndex',
        label: 'Focused layer index',
        help: 'With allowMultiLayer: the items of this layer show above the items of every other layer, so a layer under others can be worked on. Its items have the class gridster-item-layer-focused and the grid the class gridster-layer-focused, for the app to style the rest: this page fades it. No layer when empty',
        kind: 'number',
        optional: true,
        min: 0
      }
    ]
  },
  {
    name: 'Other',
    options: [
      { path: 'scale', label: 'Scale', help: 'Scale param to zoom in/zoom out', kind: 'number', min: 0, step: 0.1 },
      {
        path: 'orderItemsInDom',
        label: 'Order items in dom',
        help: 'Keeps the item elements in the order of the grid, row by row: the order of Tab, of screen readers, and of the items stacked in the mobile layout. After each layout and each change of the list, not during a drag, a resize or the wait for an async stop, only the elements out of place move. In browsers without moveBefore a moved element reloads its iframes, and the order waits while the focus is in the content of an item that would move',
        kind: 'switch'
      },
      {
        path: 'useTransformPositioning',
        label: 'Use transform positioning',
        help: 'Items are placed with a CSS transform; turned off, with top and left.',
        kind: 'switch'
      },
      {
        path: 'ignoreMarginInRow',
        label: 'Ignore margin in row',
        help: 'FixedRowHeight and fixedColWidth include the gap: an item is rows * fixedRowHeight - margin high instead of rows * fixedRowHeight + (rows - 1) * margin. Only for gridType fixed, verticalFixed, horizontalFixed',
        kind: 'switch'
      },
      {
        path: 'disableWindowResize',
        label: 'Disable window resize',
        help: 'Disable the window on resize listener. This will stop grid to recalculate on window resize.',
        kind: 'switch'
      },
      { path: 'disableWarnings', label: 'Disable warnings', help: 'Disable console log warnings about misplacement of grid items', kind: 'switch' },
      { path: 'scrollToNewItems', label: 'Scroll to new items', help: 'Scroll to new items placed in a scrollable view', kind: 'switch' },
      {
        path: 'disableAutoPositionOnConflict',
        label: 'Disable auto position on conflict',
        help: 'Disable auto-position of items on conflict state',
        kind: 'switch'
      },
      {
        path: 'dirType',
        label: 'Dir type',
        help: 'Allow items to switch position if drop on top of another',
        kind: 'choice',
        choices: [
          { value: 'ltr', label: 'Ltr', code: 'DirTypes.LTR' },
          { value: 'rtl', label: 'Rtl', code: 'DirTypes.RTL' }
        ]
      }
    ]
  }
];

/** an option that is a function: the page logs each call */
export interface EventOption {
  path: string;
  help: string;
}

export const events: EventOption[] = [
  {
    path: 'keyboardAnnouncement',
    help: "The text a screen reader reads as an item is moved or resized with the keyboard, in place of the English one; action is 'grab', 'move', 'drop', 'cancel', 'resizeStart', 'resize', 'resizeEnd' or 'resizeCancel', place is { x, y, cols, rows }, where the item is now and its size"
  },
  { path: 'initCallback', help: 'Initialization callback and has size > 0' },
  { path: 'destroyCallback', help: 'Callback to call after grid has destroyed' },
  { path: 'gridSizeChangedCallback', help: 'Callback to call after grid has changed size cols/rows' },
  {
    path: 'itemChangeCallback',
    help: 'Callback to call for each item when is changes x, y, rows, cols; previous is where it was and its size before the change. The item also emits it as the output itemChange'
  },
  {
    path: 'itemPushCallback',
    help: "Callback for each item a drag or a resize pushes to another place (pushItems) while it goes on, with the place it shows at; also when it goes back. Not the items pushResizeItems makes smaller. Its place in the item's config changes only at the drop. The item also emits it as the output itemPush"
  },
  { path: 'itemResizeCallback', help: 'Callback to call for each item when width/height changes' },
  { path: 'itemInitCallback', help: 'Callback to call for each item when is initialized' },
  { path: 'itemRemovedCallback', help: 'Callback to call for each item when is removed' },
  { path: 'itemValidateCallback', help: 'Callback to call to validate item position/size. Return true if valid.' },
  { path: 'emptyCellClickCallback', help: 'Empty cell click callback' },
  { path: 'emptyCellContextMenuCallback', help: 'Empty cell context menu (right click) callback' },
  { path: 'emptyCellDropCallback', help: 'Empty cell drag drop callback. HTML5 Drag & Drop' },
  { path: 'emptyCellDragCallback', help: 'Empty cell drag and create item like excel cell' },
  {
    path: 'itemDropCallback',
    help: 'Callback when an item dragged out of another grid is dropped on this one. With items on both grids the item is moved already. Without, the app moves it: out of the list of the grid it came from, into the list of this one, at the place given. draggable.stop of the grid it came from runs first, and can undo the drop'
  },
  {
    path: 'draggable.stop',
    help: 'Callback when dragging an item stops. Accepts Promise return to cancel/approve drag; no other drag starts until it settles. The event is a KeyboardEvent or FocusEvent for a drag with the keyboard'
  },
  { path: 'draggable.start', help: 'Callback when dragging an item starts. The event is a KeyboardEvent for a drag with the keyboard' },
  {
    path: 'draggable.dropOverItemsCallback',
    help: 'Callback when a dragged item drops over another item, with dropOverItems. When the callback puts the items on other layers (layerIndex with allowMultiLayer, set on the two objects it gets) and that frees the place the item was dropped on, the item goes there'
  },
  {
    path: 'draggable.dropOutsideCallback',
    help: 'Callback when an item dragged out is dropped where no grid takes it, as on a toolbar or a bin; the event is the mouseup or touchend of the drop. The item goes back to its place unless the app takes it away'
  },
  {
    path: 'resizable.stop',
    help: 'Callback when resizing an item stops. Accepts Promise return to cancel/approve resize; no other drag or resize starts until it settles. The event is a KeyboardEvent or FocusEvent for a resize with the keyboard'
  },
  { path: 'resizable.start', help: 'Callback when resizing an item starts. The event is a KeyboardEvent for a resize with the keyboard' },
  { path: 'selectable.change', help: 'Callback each time the selection changes, with the selected items in the order they were selected' }
];

export interface Preset {
  name: string;
  about: string;
  values: Record<string, Value>;
  /** with a second grid next to the first */
  two?: boolean;
  /** with items on layers, in groups */
  layers?: boolean;
}

/** named by what is being built: each is a set of options that differ from the defaults */
export const presets: Preset[] = [
  {
    name: 'Dashboard editor',
    about: 'Drag and resize, items push each other.',
    values: { 'draggable.enabled': true, 'resizable.enabled': true, pushItems: true, displayGrid: DisplayGrid.Always }
  },
  {
    name: 'Sortable board',
    about: 'Nothing moves until the drop; a line shows where.',
    values: { 'draggable.enabled': true, 'draggable.insertLine': true, swap: false, displayGrid: DisplayGrid.None }
  },
  {
    name: 'Widget palette',
    about: 'Drag a new item in; the others make room.',
    values: {
      'draggable.enabled': true,
      'resizable.enabled': true,
      pushItems: true,
      enableEmptyCellDrop: true,
      pushItemsOnDrop: true,
      displayGrid: DisplayGrid.Always
    }
  },
  {
    name: 'Keyboard only',
    about: 'Move, resize and select without a pointer.',
    values: {
      'draggable.enabled': true,
      'draggable.keyboard': true,
      'resizable.enabled': true,
      'resizable.keyboard': true,
      'selectable.enabled': true,
      pushItems: true,
      displayGrid: DisplayGrid.Always
    }
  },
  {
    name: 'Two boards',
    about: 'Drag items from one grid to the other.',
    two: true,
    // two grids side by side are narrow: no mobile layout
    values: {
      'draggable.enabled': true,
      'draggable.dragOut': true,
      acceptItems: true,
      pushItems: true,
      mobileBreakpoint: 0,
      displayGrid: DisplayGrid.Always
    }
  },
  {
    name: 'Layers',
    about: 'Items one above the other, in groups that move together; one layer is brought to the top.',
    layers: true,
    values: { 'draggable.enabled': true, 'resizable.enabled': true, allowMultiLayer: true, focusedLayerIndex: 1, displayGrid: DisplayGrid.Always }
  },
  { name: 'Read only', about: 'The library defaults: a layout that cannot be changed.', values: {} }
];
