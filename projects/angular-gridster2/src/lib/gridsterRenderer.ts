import { Renderer2 } from '@angular/core';

import { Gridster } from './gridster';
import { DirTypes, GridType } from './gridsterConfig';
import { GridsterItemConfig } from './gridsterItemConfig';
import { CommonGridStyle, GridColumnCachedStyle, GridRowCachedStyle } from './gridsterRendererTypes';

export class GridsterRenderer {
  /**
   * Caches the last grid column styles.
   * This improves the grid responsiveness by caching and reusing the last style object instead of creating a new one.
   */
  private lastGridColumnStyles: Record<number, GridColumnCachedStyle> = {};

  /**
   * Caches the last grid column styles.
   * This improves the grid responsiveness by caching and reusing the last style object instead of creating a new one.
   */
  private lastGridRowStyles: Record<number, GridRowCachedStyle> = {};

  /** the items keepOrderInMobile gave an order */
  private orderedItems = new WeakSet<Element>();

  constructor(private gridster: Gridster) {}

  updateItem(el: Element, item: GridsterItemConfig, renderer: Renderer2): void {
    const $options = this.gridster.$options();
    if (this.gridster.mobile) {
      this.clearCellPosition(renderer, el);
      if ($options.keepFixedHeightInMobile) {
        // the same height as on desktop, where ignoreMarginInRow makes fixedRowHeight include the gap in the grid types with a fixed row height
        const rowIncludesGap = $options.ignoreMarginInRow && ($options.gridType === GridType.Fixed || $options.gridType === GridType.VerticalFixed);
        const height = rowIncludesGap
          ? item.rows * $options.fixedRowHeight - $options.margin
          : (item.rows - 1) * $options.margin + item.rows * $options.fixedRowHeight;
        renderer.setStyle(el, 'height', height + 'px');
      } else {
        renderer.setStyle(el, 'height', (item.rows * this.gridster.curWidth) / item.cols + 'px');
      }
      if ($options.keepFixedWidthInMobile) {
        renderer.setStyle(el, 'width', $options.fixedColWidth + 'px');
      } else {
        renderer.setStyle(el, 'width', '');
      }

      renderer.setStyle(el, 'margin-bottom', $options.margin + 'px');
      // row by row, as in the grid: gridster is a flex column then, see updateGridster()
      if ($options.keepOrderInMobile) {
        // from 1: other content inside gridster keeps order 0, before the items. maxCols does not change
        // with the layout, so items rendered at different times compare; capped, as it can be unbounded
        // and order is an integer
        const rowStep = Math.min($options.maxCols, 10000);
        renderer.setStyle(el, 'order', String(1 + item.y * rowStep + item.x));
        this.orderedItems.add(el);
      } else {
        this.clearOrder(el, renderer);
      }
      renderer.setStyle(el, $options.dirType === DirTypes.LTR ? 'margin-right' : 'margin-left', '');
    } else {
      const x = Math.round(this.gridster.curColWidth * item.x);
      const y = Math.round(this.gridster.curRowHeight * item.y);
      const width = this.gridster.curColWidth * item.cols - $options.margin;
      const height = this.gridster.curRowHeight * item.rows - $options.margin;
      // set the cell style
      this.setCellPosition(renderer, el, x, y);
      renderer.setStyle(el, 'width', width + 'px');
      renderer.setStyle(el, 'height', height + 'px');
      // the outer margin after the last row and column comes from the spacer, see getSpacerStyle();
      // clear the margins mobile mode sets
      renderer.setStyle(el, 'margin-bottom', null);
      renderer.setStyle(el, $options.dirType === DirTypes.LTR ? 'margin-right' : 'margin-left', null);
      this.clearOrder(el, renderer);
    }
  }

  /** removes the order keepOrderInMobile gave an item, and only that: an app can set its own */
  private clearOrder(el: Element, renderer: Renderer2): void {
    if (this.orderedItems.delete(el)) {
      renderer.setStyle(el, 'order', '');
    }
  }

  updateGridster(): void {
    const $options = this.gridster.$options();
    if ($options.keepOrderInMobile) {
      this.gridster.renderer.addClass(this.gridster.el, 'keep-order');
    } else {
      this.gridster.renderer.removeClass(this.gridster.el, 'keep-order');
    }
    let addClass = '';
    let removeClass1 = '';
    let removeClass2 = '';
    let removeClass3 = '';
    if ($options.gridType === GridType.Fit) {
      addClass = GridType.Fit;
      removeClass1 = GridType.ScrollVertical;
      removeClass2 = GridType.ScrollHorizontal;
      removeClass3 = GridType.Fixed;
    } else if ($options.gridType === GridType.ScrollVertical) {
      this.gridster.curRowHeight = this.gridster.curColWidth * $options.rowHeightRatio;
      addClass = GridType.ScrollVertical;
      removeClass1 = GridType.Fit;
      removeClass2 = GridType.ScrollHorizontal;
      removeClass3 = GridType.Fixed;
    } else if ($options.gridType === GridType.ScrollHorizontal) {
      const widthRatio = $options.rowHeightRatio;
      const calWidthRatio = widthRatio >= 1 ? widthRatio : widthRatio + 1;
      this.gridster.curColWidth = this.gridster.curRowHeight * calWidthRatio;
      addClass = GridType.ScrollHorizontal;
      removeClass1 = GridType.Fit;
      removeClass2 = GridType.ScrollVertical;
      removeClass3 = GridType.Fixed;
    } else if ($options.gridType === GridType.Fixed) {
      this.gridster.curColWidth = $options.fixedColWidth + ($options.ignoreMarginInRow ? 0 : $options.margin);
      this.gridster.curRowHeight = $options.fixedRowHeight + ($options.ignoreMarginInRow ? 0 : $options.margin);
      addClass = GridType.Fixed;
      removeClass1 = GridType.Fit;
      removeClass2 = GridType.ScrollVertical;
      removeClass3 = GridType.ScrollHorizontal;
    } else if ($options.gridType === GridType.VerticalFixed) {
      this.gridster.curRowHeight = $options.fixedRowHeight + ($options.ignoreMarginInRow ? 0 : $options.margin);
      addClass = GridType.ScrollVertical;
      removeClass1 = GridType.Fit;
      removeClass2 = GridType.ScrollHorizontal;
      removeClass3 = GridType.Fixed;
    } else if ($options.gridType === GridType.HorizontalFixed) {
      this.gridster.curColWidth = $options.fixedColWidth + ($options.ignoreMarginInRow ? 0 : $options.margin);
      addClass = GridType.ScrollHorizontal;
      removeClass1 = GridType.Fit;
      removeClass2 = GridType.ScrollVertical;
      removeClass3 = GridType.Fixed;
    }

    if (this.gridster.mobile || ($options.setGridSize && $options.gridType !== GridType.Fit)) {
      this.gridster.renderer.removeClass(this.gridster.el, addClass);
    } else {
      this.gridster.renderer.addClass(this.gridster.el, addClass);
    }
    this.gridster.renderer.removeClass(this.gridster.el, removeClass1);
    this.gridster.renderer.removeClass(this.gridster.el, removeClass2);
    this.gridster.renderer.removeClass(this.gridster.el, removeClass3);
  }

  getGridColumnStyle(i: number): CommonGridStyle {
    const margin = this.gridster.$options().margin;
    // generates the new style
    const newPos: GridColumnCachedStyle = {
      left: this.gridster.curColWidth * i,
      width: this.gridster.curColWidth - margin,
      height: this.gridster.gridRows.length * this.gridster.curRowHeight - margin,
      style: {}
    };
    newPos.style = {
      ...this.getLeftPosition(newPos.left),
      width: newPos.width + 'px',
      height: newPos.height + 'px'
    };

    // use the last cached style if it has same values as the generated one
    const last = this.lastGridColumnStyles[i];
    if (last && last.left === newPos.left && last.width === newPos.width && last.height === newPos.height) {
      return last.style;
    }

    // cache and set new style
    this.lastGridColumnStyles[i] = newPos;
    return newPos.style;
  }

  getGridRowStyle(i: number): CommonGridStyle {
    const margin = this.gridster.$options().margin;
    // generates the new style
    const newPos: GridRowCachedStyle = {
      top: this.gridster.curRowHeight * i,
      // rows start at the first column and end with the last one, which is a margin short of its cell
      width: this.gridster.gridColumns.length * this.gridster.curColWidth - margin,
      height: this.gridster.curRowHeight - margin,
      style: {}
    };
    newPos.style = {
      ...this.getTopPosition(newPos.top),
      width: newPos.width + 'px',
      height: newPos.height + 'px'
    };

    // use the last cached style if it has same values as the generated one
    const last = this.lastGridRowStyles[i];
    if (last && last.top === newPos.top && last.width === newPos.width && last.height === newPos.height) {
      return last.style;
    }

    // cache and set new style
    this.lastGridRowStyles[i] = newPos;
    return newPos.style;
  }

  getLeftPosition(d: number): { left: string } | { right: string } | { transform: string } {
    const $options = this.gridster.$options();
    const isRTL = $options.dirType === DirTypes.RTL;
    if ($options.useTransformPositioning) {
      return {
        transform: 'translateX(' + (isRTL ? -d : d) + 'px)'
      };
    }
    // in RTL the first column is on the right: measure from the right edge
    return isRTL ? { right: this.getRightMargin() + d + 'px' } : { left: this.getLeftMargin() + d + 'px' };
  }

  getTopPosition(d: number): { top: string } | { transform: string } {
    if (this.gridster.$options().useTransformPositioning) {
      return {
        transform: 'translateY(' + d + 'px)'
      };
    } else {
      return {
        top: this.getTopMargin() + d + 'px'
      };
    }
  }

  clearCellPosition(renderer: Renderer2, el: Element): void {
    if (this.gridster.$options().useTransformPositioning) {
      renderer.setStyle(el, 'transform', '');
    } else {
      renderer.setStyle(el, 'top', '');
      renderer.setStyle(el, 'left', '');
      renderer.setStyle(el, 'right', '');
    }
  }

  setCellPosition(renderer: Renderer2, el: Element, x: number, y: number): void {
    const $options = this.gridster.$options();
    const isRTL = $options.dirType === DirTypes.RTL;
    if ($options.useTransformPositioning) {
      const transform = 'translate3d(' + (isRTL ? -x : x) + 'px, ' + y + 'px, 0)';
      renderer.setStyle(el, 'transform', transform);
    } else {
      // in RTL the first column is on the right: measure from the right edge, and clear the other side
      renderer.setStyle(el, isRTL ? 'right' : 'left', (isRTL ? this.getRightMargin() : this.getLeftMargin()) + x + 'px');
      renderer.setStyle(el, isRTL ? 'left' : 'right', '');
      renderer.setStyle(el, 'top', this.getTopMargin() + y + 'px');
    }
  }

  /**
   * Style of an invisible box as large as the grid with its outer margins, on the axes the grid scrolls
   * along. Items are positioned absolutely, and the padding of a scroll container does not extend its
   * scrollable area past them, so without it the outer margin after the last row and column was missing
   * and rows without items (minRows, addEmptyRowsCount) could not be scrolled to.
   */
  getSpacerStyle(): Record<string, string> {
    const $options = this.gridster.$options();
    const type = $options.gridType;
    // also a grid that fits, where its cells have their smallest size: minColWidth, minRowHeight
    const scrollsX = type === GridType.Fixed || type === GridType.ScrollHorizontal || type === GridType.HorizontalFixed || this.gridster.minSized.x;
    const scrollsY = type === GridType.Fixed || type === GridType.ScrollVertical || type === GridType.VerticalFixed || this.gridster.minSized.y;
    // a grid that sets its own size, or does not scroll, has no scrollable area to extend
    if (this.gridster.mobile || $options.setGridSize || (!scrollsX && !scrollsY)) {
      return { display: 'none' };
    }
    const width = scrollsX ? this.getLeftMargin() + this.gridster.columns * this.gridster.curColWidth - $options.margin + this.getRightMargin() : 1;
    const height = scrollsY ? this.getTopMargin() + this.gridster.rows * this.gridster.curRowHeight - $options.margin + this.getBottomMargin() : 1;
    return {
      display: 'block',
      width: width + 'px',
      height: height + 'px',
      // in RTL the first column is on the right, and the grid scrolls to the left
      left: $options.dirType === DirTypes.RTL ? 'auto' : '0',
      right: $options.dirType === DirTypes.RTL ? '0' : 'auto'
    };
  }

  getRightMargin(): number {
    const $options = this.gridster.$options();
    if (!$options.outerMargin) {
      return 0;
    }
    return $options.outerMarginRight !== null ? $options.outerMarginRight : $options.margin;
  }

  getBottomMargin(): number {
    const $options = this.gridster.$options();
    if (!$options.outerMargin) {
      return 0;
    }
    return $options.outerMarginBottom !== null ? $options.outerMarginBottom : $options.margin;
  }

  getLeftMargin(): number {
    const $options = this.gridster.$options();
    if ($options.outerMargin) {
      if ($options.outerMarginLeft !== null) {
        return $options.outerMarginLeft;
      } else {
        return $options.margin;
      }
    } else {
      return 0;
    }
  }

  getTopMargin(): number {
    const $options = this.gridster.$options();
    if ($options.outerMargin) {
      if ($options.outerMarginTop !== null) {
        return $options.outerMarginTop;
      } else {
        return $options.margin;
      }
    } else {
      return 0;
    }
  }
}
