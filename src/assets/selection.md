### Options

Press an item to select it, and the grid itself to select none. With Ctrl or Cmd the press adds the item to the
selection or takes it out; with Shift it selects the items from the last one pressed up to it, in the order of the
grid, row by row. A touch selects with a tap.

With the keyboard, the items take the focus: Space or Enter on a focused item do what a press on it does, with the
same modifiers, Escape selects none, and Ctrl or Cmd with A selects all. Where the keyboard also moves or resizes the
items (`draggable.keyboard`, `resizable.keyboard`), Space or Enter grab the item they select, and Shift with them
resizes it and does not select up to it.

| Option              | Description                                                                                                                                                                    | Type                          | Default   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- | --------- |
| selectable.enabled  | a press on an item selects it. A selected item has the class `gridster-item-selected`, which draws a blue outline. An item taken out of the grid is taken out of the selection | Boolean                       | false     |
| selectable.multiple | more than one item can be selected, with Ctrl, Cmd or Shift                                                                                                                    | Boolean                       | true      |
| selectable.change   | callback each time the selection changes, with the selected items in the order they were selected                                                                              | Function(selectedItems, grid) | undefined |

### API

| API                                     | Description                                                           | Return         |
| --------------------------------------- | --------------------------------------------------------------------- | -------------- |
| getSelectedItems()                      | the selected items, in the order they were selected                   | GridsterItem[] |
| setSelectedItems(items: GridsterItem[]) | selects these items of the grid and no other; none with an empty list | Void           |
