# angular-gridster2

[![npm version](https://badge.fury.io/js/angular-gridster2.svg)](https://badge.fury.io/js/angular-gridster2)
[![Test](https://github.com/tiberiuzuld/angular-gridster2/actions/workflows/test.yml/badge.svg)](https://github.com/tiberiuzuld/angular-gridster2/actions/workflows/test.yml)
[![Demo](https://github.com/tiberiuzuld/angular-gridster2/actions/workflows/deploy-demo.yml/badge.svg)](https://tiberiuzuld.github.io/angular-gridster2)
[![downloads](https://img.shields.io/npm/dm/angular-gridster2.svg)](https://www.npmjs.com/package/angular-gridster2)
[![Donate](https://img.shields.io/badge/Donate-PayPal-green.svg)](https://www.paypal.me/tiberiuzuld)

A grid for Angular whose items the user drags, resizes and rearranges: dashboards, boards, page builders.

**[Try the demo](https://tiberiuzuld.github.io/angular-gridster2)**: every option of the grid is on one page, next
to a grid that takes it at once, with the config to copy.

- Drag and resize with the mouse, a touch or the keyboard
- Items push, swap or compact as others move, or stay put until the drop with an insertion line
- Fitted, scrolling and fixed grid sizes, right-to-left, a layout for narrow screens
- Selection of one or several items
- Drag items from one grid to another, and new items into a grid from the page
- Layers of items that overlap, with one layer brought to the top to work on it, and groups of items that move
  together

Requires Angular 22. For other Angular versions, use the branch of that version.

## Install

```sh
npm install angular-gridster2
```

## Use

```typescript
import { Component } from '@angular/core';
import { Gridster, GridsterConfig, GridsterItem, GridsterItemConfig } from 'angular-gridster2';

@Component({
  selector: 'app-dashboard',
  imports: [Gridster, GridsterItem],
  template: `
    <gridster [options]="options">
      @for (item of dashboard; track item) {
        <gridster-item [item]="item">
          <!-- your content -->
        </gridster-item>
      }
    </gridster>
  `,
  // the grid takes the size of its parent
  styles: ':host { display: block; height: 600px; }'
})
export class Dashboard {
  options: GridsterConfig = {
    draggable: { enabled: true },
    resizable: { enabled: true },
    pushItems: true,
    itemChangeCallback: item => console.info('moved or resized', item)
  };

  dashboard: GridsterItemConfig[] = [
    { cols: 2, rows: 1, y: 0, x: 0 },
    { cols: 2, rows: 2, y: 0, x: 2 }
  ];

  addItem(): void {
    // with no place of its own, the grid gives it the first free one
    this.dashboard.push({ cols: 1, rows: 1, y: 0, x: 0 });
  }

  removeItem(item: GridsterItemConfig): void {
    this.dashboard.splice(this.dashboard.indexOf(item), 1);
  }

  changedOptions(): void {
    // the grid takes new options when it gets a new object
    this.options = { ...this.options };
  }
}
```

Three things to know:

- **The grid fills its parent**, and does not size itself to its content: give the parent a size. `setGridSize`
  turns that around.
- **The grid writes the place of an item into the item** (`x`, `y`, `cols`, `rows`) as the user moves it. Save
  the list to keep a layout.
- **Change an option by giving a new options object**, as `changedOptions()` does above.

## Options

All the options, with their defaults, are in
[`gridsterConfig.constant.ts`](projects/angular-gridster2/src/lib/gridsterConfig.constant.ts), and their types in
[`gridsterConfig.ts`](projects/angular-gridster2/src/lib/gridsterConfig.ts). The
[demo](https://tiberiuzuld.github.io/angular-gridster2) describes each one where you can try it, and writes the
config for what you set.

The ones most setups start from:

| Option                                        | What it does                                                            |
| --------------------------------------------- | ----------------------------------------------------------------------- |
| `gridType`                                    | how cells get their size: `fit`, `scrollVertical`, `fixed` and more     |
| `draggable.enabled`, `resizable.enabled`      | the user can move and resize items                                      |
| `draggable.keyboard`, `resizable.keyboard`    | a focused item is moved and resized with the keyboard                   |
| `pushItems`, `swap`, `compactType`            | what the other items do as one moves                                    |
| `pushBackPartially`, `pushLine`               | with `pushItems`: pushed items come back cell by cell, or move as a row |
| `newPush`                                     | the new push, see below                                                 |
| `draggable.insertLine`                        | nothing moves during a drag: a line shows where the item goes           |
| `selectable.enabled`                          | items are selected with a press, or with Space on a focused item        |
| `minCols`, `maxCols`, `minRows`, `maxRows`    | the size of the grid in cells                                           |
| `minColWidth`, `minRowHeight`                 | with `fit`: the smallest size of a cell; the grid scrolls past it       |
| `pushResizeItems`, `resizeNeighbours`         | a resize makes the items in its way smaller, and those beside it larger |
| `margin`, `outerMargin`                       | the space between items and around the grid                             |
| `displayGrid`                                 | when the lines between cells show                                       |
| `enableEmptyCellClick`, `enableEmptyCellDrop` | new items from a click on a free cell, or dropped on one                |
| `mobileBreakpoint`                            | below this width the items stack in one column                          |

An item overrides some of them for itself: `dragEnabled`, `resizeEnabled`, `pushEnabled`, `compactEnabled`,
`minItemCols`, `maxItemCols`, `minItemRows`, `maxItemRows`, `minItemArea`, `maxItemArea`, `itemAspectRatio`,
`resizableHandles`, `layerIndex`.

Items with the same `group` move together when one of them is dragged, also onto another grid. With layers,
those of a group that are one above the other are resized together.

## API

`viewChild(Gridster).api`, or the second argument of `options.initCallback`:

| Method                                          | What it does                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `resize()`                                      | call when the size of the container changes without a window resize |
| `calculateLayout()`                             | lays the grid out again                                             |
| `getNextPossiblePosition(item)`                 | puts a free place in the item given; `false` when there is none     |
| `getFirstPossiblePosition(item)`                | a copy of the item at the first free place                          |
| `getLastPossiblePosition(item)`                 | a copy of the item at the last free place                           |
| `getItemComponent(item)`                        | the component of an item                                            |
| `updateItem(item, change, options?)`            | moves or resizes an item; those in the way make room                |
| `addItem(item, options?)`                       | adds an item at its place; those there make room                    |
| `canPlace(item, change?, options?)`             | what these two would do, with nothing changed                       |
| `getSelectedItems()`, `setSelectedItems(items)` | the selection, see `selectable`                                     |

## Recipes

### Content that is used without dragging the item

A press on an element with the class `gridster-item-content` does not drag the item: text there can be selected,
and links and buttons clicked. The rest of the item drags it.

```html
<gridster-item [item]="item">
  <div class="gridster-item-content">Text to select, links and buttons</div>
</gridster-item>
```

To drag by a handle only, set `draggable.ignoreContent`: then only an element with the class `drag-handler`
drags the item. The names of both classes are options: `draggable.ignoreContentClass` and
`draggable.dragHandleClass`.

```html
<gridster-item [item]="item">
  <button class="drag-handler">Move</button>
  <p>Nothing here drags the item</p>
</gridster-item>
```

### Move, resize or add an item from code

The items in the way are pushed, also in a grid without `pushItems`. Either all of it is done, or nothing changes
and the result says why.

```typescript
const result = api.updateItem(item, { cols: 3, rows: 2 });
if (!result.ok) {
  console.log(result.reason); // notFound, notAllowed, noRoom or busy
}

api.updateItem(item, { x: 4 }, { direction: 'down' }); // which way the others go first
api.canPlace(item, { x: 4 }).ok; // only asks

// with options.items the grid adds it to that list
api.addItem({ x: 0, y: 0, cols: 2, rows: 1 });
// without it, add it to yours right after the call, before any await: its cells are kept only until it renders
if (api.addItem(newItem).ok) {
  this.dashboard.push(newItem);
}
```

With a `compactType` the grid is compacted right after, as after a drag: the items can end at other places than the
result says.

This replaces `new GridsterPush(itemComponent)` in apps: `GridsterPush`, `GridsterPushResize` and `GridsterSwap` still
work, but are deprecated.

### The push

`newPush: true` turns on the new push, which is the default in the next major version. At each step of a drag or a
resize it works the places of the items out anew from where they were when it started: an item goes home as soon as
it can, and the push finds room for all the items at once: when one has none, those before it try other places, as
far as a limit of tries for one step. In a grid that pushes only up and down, the items an item is dragged past move
into the cells it left, as in a list. The items can end at other places than with the push before it. It is faster
in most grids with free cells, and slower in a large grid without any, where the one before it gives up sooner. The
swap (`swap`, `swapMultiple`) and the items made smaller by a resize (`pushResizeItems`) are part of the same plan:
what makes room can push other items.

With it the `push` of an item's `drag` and `resize` is a `GridsterPushPlan`: it has the methods of `GridsterPush`,
which it is typed as until the next major version, but not its fields, and what its `snapshot()` holds is for its
`restore()` only. The `swap` of a drag and the `pushResize` of a resize do nothing: the push does their work.

### Two grids that exchange items

```typescript
options: GridsterConfig = {
  draggable: { enabled: true, dragOut: true }, // its items can leave it
  acceptItems: true, // it takes the items of other grids
  items: this.dashboard // the list it shows: the grids move a dropped item between the lists
};
```

### New items dragged in from the page

```typescript
options: GridsterConfig = {
  pushItems: true,
  enableEmptyCellDrop: true,
  pushItemsOnDrop: true, // the items make room during the drag
  emptyCellDropCallback: (event, item) => this.dashboard.push(item)
};
```

The element dragged in needs `draggable="true"` and data set in its `dragstart`.

### iframes in items

An iframe takes the pointer events over it, which can stop a drag or a resize that passes over one. For a
workaround see [issue #233](https://github.com/tiberiuzuld/angular-gridster2/issues/233).

## Development

```sh
npm ci --legacy-peer-deps
npm start            # the demo, on http://localhost:4200
npm run test-lib     # unit tests
npm run build-e2e    # the library and a development build of the demo
npm run e2e          # browser tests, see e2e/README.md
npm run lint
```

The library is in `projects/angular-gridster2`, the demo in `src`. See [CLAUDE.md](CLAUDE.md) for how the code
is laid out and what to know before changing it.

## Browser support

The browsers [Angular supports](https://angular.dev/reference/versions#browser-support).

## Contributors

[Everyone who contributed](https://github.com/tiberiuzuld/angular-gridster2/graphs/contributors).

[![Donate](https://img.shields.io/badge/Donate-PayPal-green.svg)](https://www.paypal.me/tiberiuzuld)

## License

The MIT License

Copyright (c) 2026 Tiberiu Zuld
