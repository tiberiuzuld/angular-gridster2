import { Component, ViewEncapsulation } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

import { DisplayGrid, Gridster, GridsterConfig, GridsterItem, GridsterItemConfig, GridType } from 'angular-gridster2';
import { MarkdownComponent } from 'ngx-markdown';

@Component({
  selector: 'app-drag-out',
  templateUrl: './drag-out.html',
  encapsulation: ViewEncapsulation.None,
  imports: [MarkdownComponent, Gridster, GridsterItem, MatButton, MatIcon]
})
export class DragOut {
  first: GridsterItemConfig[] = [
    { cols: 2, rows: 1, y: 0, x: 0, id: 1 },
    { cols: 1, rows: 1, y: 0, x: 2, id: 2 },
    { cols: 1, rows: 2, y: 1, x: 0, id: 3 },
    { cols: 2, rows: 2, y: 1, x: 1, id: 4 }
  ];
  second: GridsterItemConfig[] = [
    { cols: 1, rows: 1, y: 0, x: 0, id: 5 },
    { cols: 2, rows: 1, y: 2, x: 1, id: 6 }
  ];
  firstOptions = this.gridOptions(this.first);
  secondOptions = this.gridOptions(this.second);

  private gridOptions(list: GridsterItemConfig[]): GridsterConfig {
    return {
      gridType: GridType.Fit,
      displayGrid: DisplayGrid.Always,
      minCols: 4,
      maxCols: 4,
      minRows: 4,
      maxRows: 4,
      // two grids side by side are narrow: no layout for a narrow screen
      mobileBreakpoint: 0,
      pushItems: true,
      swap: false,
      draggable: {
        enabled: true,
        // the items can leave this grid
        dragOut: true,
        dropOutsideCallback: (item, _itemComponent, event) => this.droppedOutside(item, list, event)
      },
      // and the items of the other grid can be dropped on it
      acceptItems: true,
      // the list this grid shows: the grids move a dropped item from the list of one to the list of the other
      items: list
    };
  }

  /** dropped where there is no grid: the bin takes the item, anywhere else it goes back to its place */
  private droppedOutside(item: GridsterItemConfig, list: GridsterItemConfig[], event: MouseEvent | TouchEvent): void {
    const point = 'changedTouches' in event ? event.changedTouches[0] : event;
    if (document.elementFromPoint(point.clientX, point.clientY)?.closest('.drag-out-bin')) {
      list.splice(list.indexOf(item), 1);
    }
  }
}
