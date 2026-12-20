import type { Gridster } from './gridster';
import type { GridsterItem } from './gridsterItem';

interface Box {
  x: number;
  y: number;
  cols: number;
  rows: number;
}

type Side = 'north' | 'east' | 'south' | 'west';

/**
 * The items that touch an edge of a resized item, see GridsterConfig.resizeNeighbours: as the resize moves that
 * edge inwards, they grow into the cells the item leaves, as far as each can. They have their own size again
 * when the edge is back where it was.
 */
export class GridsterResizeNeighbours {
  private start: Box = { x: 0, y: 0, cols: 0, rows: 0 };
  /** each with its own place and size, and the cells it has grown by */
  private neighbours: { item: GridsterItem; side: Side; box: Box; cells: number; changed: boolean }[] = [];

  constructor(
    private gridsterItem: GridsterItem,
    private gridster: Gridster
  ) {}

  /** the start of a resize: the items at the edges of the item now */
  begin(): void {
    const $item = this.gridsterItem.$item();
    this.start = { x: $item.x, y: $item.y, cols: $item.cols, rows: $item.rows };
    this.neighbours = [];
    if (!this.gridster.$options().resizeNeighbours) {
      return;
    }
    const start = this.start;
    for (const item of this.gridster.grid) {
      const other = item.$item();
      // not one the app keeps from being changed by another item, as GridsterPushResize
      if (item === this.gridsterItem || !item.canBeResized() || other.pushEnabled === false) {
        continue;
      }
      const besideRows = other.y < start.y + start.rows && other.y + other.rows > start.y;
      const besideCols = other.x < start.x + start.cols && other.x + other.cols > start.x;
      let side: Side | null = null;
      if (besideRows && other.x === start.x + start.cols) {
        side = 'east';
      } else if (besideRows && other.x + other.cols === start.x) {
        side = 'west';
      } else if (besideCols && other.y === start.y + start.rows) {
        side = 'south';
      } else if (besideCols && other.y + other.rows === start.y) {
        side = 'north';
      }
      // on the layer of the item: an item of another layer is not beside it. And not one of a stack of a group,
      // which is resized as one, see GridsterItemConfig.group
      if (side && this.sameLayer(item) && !this.inStack(item)) {
        this.neighbours.push({ item, side, box: { x: other.x, y: other.y, cols: other.cols, rows: other.rows }, cells: 0, changed: false });
      }
    }
  }

  /**
   * Before the resized item is tried at another size: the items at the edges have their own size, so the cells
   * they took from it are free for it and for what it pushes
   */
  release(): void {
    this.dropGone();
    for (const neighbour of this.neighbours) {
      if (neighbour.cells) {
        neighbour.cells = 0;
        Object.assign(neighbour.item.$item(), neighbour.box);
        neighbour.changed = true;
      }
    }
  }

  /** Once the resized item has its place: the items at the edges take the cells it has left, as far as each can */
  follow(): void {
    this.dropGone();
    const $item = this.gridsterItem.$item();
    const start = this.start;
    // how many cells each edge is inside the place it started at
    const left: Record<Side, number> = {
      west: $item.x - start.x,
      north: $item.y - start.y,
      east: start.x + start.cols - ($item.x + $item.cols),
      south: start.y + start.rows - ($item.y + $item.rows)
    };
    for (const neighbour of this.neighbours) {
      const $other = neighbour.item.$item();
      // one the resize made smaller stays as it is, see GridsterPushResize
      for (let cells = Math.max(left[neighbour.side], 0); cells > 0; cells--) {
        const grown = { ...$other, ...this.grown(neighbour.box, neighbour.side, cells) };
        // with its ratio, when it has one, and as the app allows: what the end of the resize checks too
        const options = this.gridster.options();
        const taken = this.gridster.grid.some(item => item !== neighbour.item && this.gridster.checkCollisionTwoItems(item.$item(), grown));
        if (!this.gridster.checkGridCollision(grown, true) && !taken && (!options.itemValidateCallback || options.itemValidateCallback(grown))) {
          Object.assign($other, this.grown(neighbour.box, neighbour.side, cells));
          neighbour.cells = cells;
          neighbour.changed = true;
          break;
        }
      }
      if (neighbour.changed) {
        neighbour.changed = false;
        neighbour.item.setSize();
      }
    }
  }

  /** the end of the resize: the items keep the size they have, or get their own back */
  end(keep: boolean): void {
    if (keep) {
      // each as it is now, also one that a layout gave another place since: its size is still of this resize
      for (const { item } of this.neighbours) {
        if (this.gridster.grid.includes(item)) {
          item.checkItemChanges(item.$item(), item.item());
        }
      }
      this.neighbours = [];
      return;
    }
    this.dropGone();
    for (const neighbour of this.neighbours) {
      const item = neighbour.item;
      if (neighbour.cells) {
        // only one that this resize made larger: the others are as something else has them
        Object.assign(item.$item(), neighbour.box);
        item.setSize();
      }
    }
    this.neighbours = [];
  }

  /** a box that is larger by so many cells towards the resized item, which is on the other side of it */
  private grown(box: Box, side: Side, cells: number): Box {
    switch (side) {
      case 'east':
        return { ...box, x: box.x - cells, cols: box.cols + cells };
      case 'west':
        return { ...box, cols: box.cols + cells };
      case 'south':
        return { ...box, y: box.y - cells, rows: box.rows + cells };
      default:
        return { ...box, rows: box.rows + cells };
    }
  }

  /** whether an item of its group is over or under the item */
  private inStack(item: GridsterItem): boolean {
    const group = item.item().group;
    const box = item.$item();
    return (
      group !== undefined &&
      group !== null &&
      this.gridster.grid.some(other => {
        const $other = other.$item();
        return (
          other !== item &&
          other.item().group === group &&
          $other.x < box.x + box.cols &&
          $other.x + $other.cols > box.x &&
          $other.y < box.y + box.rows &&
          $other.y + $other.rows > box.y
        );
      })
    );
  }

  private sameLayer(item: GridsterItem): boolean {
    const $options = this.gridster.$options();
    const layer = (one: GridsterItem): number => one.$item().layerIndex ?? $options.defaultLayerIndex;
    return !$options.allowMultiLayer || layer(item) === layer(this.gridsterItem);
  }

  /** the items that the app took away during the resize, or gave another place or size: they are not followed anymore */
  private dropGone(): void {
    if (!this.neighbours.length) {
      return;
    }
    this.neighbours = this.neighbours.filter(neighbour => {
      const item = neighbour.item.item();
      const box = neighbour.box;
      const there = this.gridster.grid.includes(neighbour.item);
      if (there && item.x === box.x && item.y === box.y && item.cols === box.cols && item.rows === box.rows) {
        return true;
      }
      if (there && neighbour.cells) {
        // it has cells of this resize, which nothing would take back from it: it is as the app has it
        Object.assign(neighbour.item.$item(), { x: item.x, y: item.y, cols: item.cols, rows: item.rows });
        neighbour.item.setSize();
      }
      return false;
    });
  }
}
