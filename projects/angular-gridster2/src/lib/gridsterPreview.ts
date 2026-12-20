import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, input, Renderer2, ViewEncapsulation } from '@angular/core';

import { Gridster } from './gridster';
import { DirTypes } from './gridsterConfig';
import { GridsterItemConfig } from './gridsterItemConfig';

/** the height of the line that shows where an item is inserted */
const LINE = 4;

@Component({
  selector: 'gridster-preview',
  template: '',
  styleUrl: './gridsterPreview.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None
})
export class GridsterPreview {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly gridster = inject(Gridster);
  private readonly renderer = inject(Renderer2);
  private line: 'row' | 'column' | null = null;
  /** the cells of a preview that shows all the time it is there, see Gridster.guestPlaces */
  place = input<GridsterItemConfig>();

  constructor() {
    effect(() => this.redraw());
  }

  /** draws the preview of a place again: the cells of the grid can have another size, see Gridster.calculateLayout() */
  redraw(): void {
    const place = this.place();
    if (place) {
      this.previewStyle(place);
    }
  }

  /**
   * @param line a line in place of the cells, see Draggable.insertLine: above them with 'row', in the gap between
   *   the rows, and before them with 'column', in the gap between the columns
   */
  previewStyle(item: GridsterItemConfig | null, line: 'row' | 'column' | null = null): void {
    if (line !== this.line) {
      this.line = line;
      if (line) {
        this.renderer.addClass(this.el, 'gridster-preview-line');
      } else {
        this.renderer.removeClass(this.el, 'gridster-preview-line');
      }
      for (const style of ['margin-top', 'margin-left', 'margin-right']) {
        this.renderer.removeStyle(this.el, style);
      }
    }
    if (item) {
      this.renderer.setStyle(this.el, 'display', 'block');
      this.gridster.gridRenderer.updateItem(this.el, item, this.renderer);
      const $options = this.gridster.$options();
      // in the middle of the gap
      const shift = -($options.margin + LINE) / 2 + 'px';
      if (line === 'row' && !this.gridster.mobile) {
        this.renderer.setStyle(this.el, 'height', LINE + 'px');
        this.renderer.setStyle(this.el, 'margin-top', shift);
      } else if (line === 'column' && !this.gridster.mobile) {
        this.renderer.setStyle(this.el, 'width', LINE + 'px');
        // the columns start from the right in a right-to-left grid
        this.renderer.setStyle(this.el, $options.dirType === DirTypes.RTL ? 'margin-right' : 'margin-left', shift);
      }
    } else {
      this.renderer.setStyle(this.el, 'display', '');
    }
  }
}
