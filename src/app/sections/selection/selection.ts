import { Component, ViewEncapsulation, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatIcon } from '@angular/material/icon';

import { DisplayGrid, Gridster, GridsterConfig, GridsterItem, GridsterItemConfig, GridType } from 'angular-gridster2';
import { MarkdownComponent } from 'ngx-markdown';

@Component({
  selector: 'app-selection',
  templateUrl: './selection.html',
  encapsulation: ViewEncapsulation.None,
  imports: [FormsModule, MarkdownComponent, Gridster, GridsterItem, MatButton, MatIcon, MatCheckbox]
})
export class Selection {
  private readonly grid = viewChild.required(Gridster);
  selected: GridsterItemConfig[] = [];
  options: GridsterConfig = {
    gridType: GridType.Fit,
    displayGrid: DisplayGrid.Always,
    pushItems: true,
    swap: false,
    draggable: {
      enabled: true
    },
    selectable: {
      enabled: true,
      multiple: true,
      change: selected => (this.selected = selected)
    }
  };
  dashboard: GridsterItemConfig[] = [
    { cols: 2, rows: 1, y: 0, x: 0, id: 1 },
    { cols: 2, rows: 2, y: 0, x: 2, id: 2 },
    { cols: 1, rows: 1, y: 0, x: 4, id: 3 },
    { cols: 1, rows: 1, y: 1, x: 0, id: 4 },
    { cols: 1, rows: 1, y: 1, x: 1, id: 5 },
    { cols: 2, rows: 1, y: 2, x: 0, id: 6 },
    { cols: 1, rows: 2, y: 1, x: 4, id: 7 }
  ];

  get selectedIds(): string {
    return this.selected.map(item => item.id).join(', ') || 'none';
  }

  changedOptions(): void {
    this.options = Object.assign({}, this.options);
  }

  selectAll(): void {
    this.grid().api.setSelectedItems(this.dashboard);
  }

  selectNone(): void {
    this.grid().api.setSelectedItems([]);
  }

  removeSelected(): void {
    this.dashboard = this.dashboard.filter(item => !this.selected.includes(item));
  }
}
