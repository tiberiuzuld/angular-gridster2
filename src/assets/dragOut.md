### Options

Drag an item from one grid to the other, or onto the bin between them. Two grids exchange their items with three
options on each:

```typescript
options: GridsterConfig = {
  draggable: { enabled: true, dragOut: true }, // its items can leave it
  acceptItems: true, // it takes the items of other grids
  items: this.dashboard // the list it shows: the grids move a dropped item from one list to the other
};
```

| Option                        | Description                                                                                                                                                                                                                                                                                                                     | Type                                                       | Default   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------- |
| draggable.dragOut             | an item can be dragged out of the grid with the pointer. Outside, it has the class `gridster-item-outside` and is fixed to the window, so the grid does not clip it: not for a grid inside an element with a transform, or with `scale`. Its grid shows as it was before the drag                                               | Boolean                                                    | false     |
| acceptItems                   | the grid takes the items dragged out of other grids: all of them with `true`, or the ones the function says yes to. Over it, the grid shows the cells the item would get, and pushes its own items out of the way as for one of them, with `pushItems`                                                                          | Boolean \| Function(item, fromGrid) => Boolean             | false     |
| items                         | the list of items the app renders in the grid: an array, or a signal of one. When the grid an item comes from and the grid it is dropped on both give theirs, the grids move the item from one list to the other, at its new place. An array is changed in place, a signal gets a new array                                     | GridsterItem[] \| WritableSignal<GridsterItem[]>           | undefined |
| itemDropCallback              | callback when an item dragged out of another grid is dropped on this one. With `items` on both grids the item is moved already. Without, the app moves it: out of the list of the grid it came from, into the list of this one, at the place given. `draggable.stop` of the grid it came from runs first, and can undo the drop | Function(item, place {x, y, cols, rows}, fromGrid, toGrid) | undefined |
| draggable.dropOutsideCallback | callback when an item dragged out is dropped where no grid takes it, as on a toolbar or a bin; the event is the `mouseup` or `touchend` of the drop. The item goes back to its place unless the app takes it away                                                                                                               | Function(item, gridsterItem, event)                        | undefined |
