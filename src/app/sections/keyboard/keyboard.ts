import { Component, ViewEncapsulation, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatIcon } from '@angular/material/icon';

import { DisplayGrid, Gridster, GridsterConfig, GridsterItem, GridsterItemConfig, GridType, KeyboardAction } from 'angular-gridster2';
import { MarkdownComponent } from 'ngx-markdown';

const said: Record<KeyboardAction, string> = {
  grab: 'grabbed at',
  move: 'moved to',
  drop: 'dropped at',
  cancel: 'put back at',
  resizeStart: 'resizing from',
  resize: 'resized to',
  resizeEnd: 'resized to',
  resizeCancel: 'size put back to'
};

@Component({
  selector: 'app-keyboard',
  templateUrl: './keyboard.html',
  encapsulation: ViewEncapsulation.None,
  imports: [FormsModule, MarkdownComponent, Gridster, GridsterItem, MatButton, MatIcon, MatCheckbox]
})
export class Keyboard {
  /** what the screen reader was told last */
  readonly announced = signal('nothing yet');
  readonly selected = signal('none');
  options: GridsterConfig = {
    gridType: GridType.Fit,
    displayGrid: DisplayGrid.Always,
    pushItems: true,
    swap: false,
    draggable: {
      enabled: true,
      keyboard: true
    },
    resizable: {
      enabled: true,
      keyboard: true
    },
    selectable: {
      enabled: true,
      multiple: true,
      change: selected => this.selected.set(selected.map(item => item.id).join(', ') || 'none')
    },
    // the text a screen reader reads: shown on the page here as well
    keyboardAnnouncement: (action, item, place) => {
      const where =
        action === 'grab' || action === 'move' || action === 'drop' || action === 'cancel'
          ? `column ${place.x + 1}, row ${place.y + 1}`
          : `${place.cols} columns by ${place.rows} rows`;
      const text = `Item ${item.id} ${said[action]} ${where}`;
      this.announced.set(text);
      return text;
    }
  };
  dashboard: GridsterItemConfig[] = [
    { cols: 2, rows: 1, y: 0, x: 0, id: 1 },
    { cols: 2, rows: 2, y: 0, x: 2, id: 2 },
    { cols: 1, rows: 1, y: 0, x: 4, id: 3 },
    { cols: 1, rows: 1, y: 1, x: 0, id: 4 },
    { cols: 1, rows: 1, y: 1, x: 1, id: 5 },
    { cols: 2, rows: 1, y: 2, x: 0, id: 6 }
  ];

  changedOptions(): void {
    this.options = Object.assign({}, this.options);
  }
}
