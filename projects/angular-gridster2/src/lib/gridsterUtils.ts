import { Gridster } from './gridster';
import { DirTypes, GridsterConfigStrict, GridType } from './gridsterConfig';
import type { GridsterItemConfig } from './gridsterItemConfig';

export class GridsterUtils {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  static merge(obj1: any, obj2: any, properties: any): any {
    if (obj2 === null || obj2 === undefined || properties === null || typeof properties !== 'object') {
      return obj1;
    }
    // the known properties, read from obj2: getters of a class are not listed by for...in on its instances (#615)
    for (const p of Object.keys(properties)) {
      const value = obj2[p];
      if (value !== void 0) {
        if (typeof value === 'object') {
          // create an empty object for the property if obj1 does not already have one.
          if (!(p in obj1)) {
            obj1[p] = {};
          }
          obj1[p] = GridsterUtils.merge(obj1[p], value, properties[p]);
        } else {
          obj1[p] = value;
        }
      }
    }

    return obj1;
  }

  /** the copy of an item of the app that the grid works on: the properties it knows */
  static copyOfItem(item: GridsterItemConfig): GridsterItemConfig {
    return GridsterUtils.merge({}, item, {
      cols: undefined,
      rows: undefined,
      x: undefined,
      y: undefined,
      layerIndex: undefined,
      dragEnabled: undefined,
      pushEnabled: undefined,
      resizeEnabled: undefined,
      compactEnabled: undefined,
      itemAspectRatio: undefined,
      maxItemRows: undefined,
      minItemRows: undefined,
      maxItemCols: undefined,
      minItemCols: undefined,
      maxItemArea: undefined,
      minItemArea: undefined,
      resizableHandles: {
        s: undefined,
        e: undefined,
        n: undefined,
        w: undefined,
        se: undefined,
        ne: undefined,
        sw: undefined,
        nw: undefined
      }
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  static checkTouchEvent(e: any): void {
    if (e.clientX === undefined && e.touches) {
      if (e.touches && e.touches.length) {
        e.clientX = e.touches[0].clientX;
        e.clientY = e.touches[0].clientY;
      } else if (e.changedTouches && e.changedTouches.length) {
        e.clientX = e.changedTouches[0].clientX;
        e.clientY = e.changedTouches[0].clientY;
      }
    }
  }

  static checkContentClassForEvent(gridster: Gridster, e: MouseEvent): boolean {
    const $options = gridster.$options();
    if ($options.draggable.ignoreContent) {
      if (
        !GridsterUtils.checkDragHandleClass(
          e.target as HTMLElement,
          e.currentTarget as HTMLElement,
          $options.draggable.dragHandleClass,
          $options.draggable.ignoreContentClass
        )
      ) {
        return true;
      }
    } else {
      if (GridsterUtils.checkContentClass(e.target as HTMLElement, e.currentTarget as HTMLElement, $options.draggable.ignoreContentClass)) {
        return true;
      }
    }
    return false;
  }

  static checkContentClassForEmptyCellClickEvent(gridster: Gridster, e: MouseEvent): boolean {
    const $options = gridster.$options();
    return (
      GridsterUtils.checkContentClass(e.target as HTMLElement, e.currentTarget as HTMLElement, $options.draggable.ignoreContentClass) ||
      GridsterUtils.checkContentClass(e.target as HTMLElement, e.currentTarget as HTMLElement, $options.draggable.dragHandleClass)
    );
  }

  static checkDragHandleClass(target: HTMLElement, current: HTMLElement, dragHandleClass: string, ignoreContentClass: string): boolean {
    if (!target || target === current) {
      return false;
    }
    if (target.hasAttribute('class')) {
      const classnames = target.getAttribute('class')!.split(' ');
      if (classnames.indexOf(dragHandleClass) > -1) {
        return true;
      }
      if (classnames.indexOf(ignoreContentClass) > -1) {
        return false;
      }
    }
    return GridsterUtils.checkDragHandleClass(target.parentNode as HTMLElement, current, dragHandleClass, ignoreContentClass);
  }

  static checkContentClass(target: HTMLElement, current: HTMLElement, contentClass: string): boolean {
    if (!target || target === current) {
      return false;
    }
    if (target.hasAttribute('class') && target.getAttribute('class')!.split(' ').indexOf(contentClass) > -1) {
      return true;
    } else {
      return GridsterUtils.checkContentClass(target.parentNode as HTMLElement, current, contentClass);
    }
  }

  static compareItems(a: { x: number; y: number }, b: { x: number; y: number }): number {
    if (a.y > b.y) {
      return -1;
    } else if (a.y < b.y) {
      return 1;
    } else if (a.x > b.x) {
      return -1;
    } else {
      return 1;
    }
  }

  /**
   * Scroll offset of the grid's content, relative to the viewport, so a pointer position plus it is a
   * position in the content. Measured from the grid's position on screen, which also moves when the
   * page or another ancestor scrolls. Mirrored in RTL, where positions are measured from the right.
   */
  static contentOffset(gridster: Gridster): { left: number; top: number } {
    const el = gridster.el;
    const rect = el.getBoundingClientRect();
    const $options = gridster.$options();
    const isRTL = $options.dirType === DirTypes.RTL;
    // the grid's position on screen is in screen pixels, the scroll offsets in the grid's own pixels
    const scale = $options.scale || 1;
    return {
      // positions are measured from the right edge in RTL: a grid that widens moves its left edge
      left: isRTL ? -el.scrollLeft + rect.right / scale : el.scrollLeft - rect.left / scale,
      top: el.scrollTop - rect.top / scale
    };
  }

  /**
   * Calls back when the grid element, a container of it or the page scrolls: not other elements. Scroll
   * events do not bubble, and do not leave a shadow root: listen in the document and in every shadow root
   * the containers of the grid are in.
   */
  static listenToScroll(el: Element, callback: () => void): () => void {
    const listener = (e: Event): void => {
      const target = e.target;
      if (target === document || target === window || (target instanceof Element && GridsterUtils.containsFlat(target, el))) {
        callback();
      }
    };
    const roots = new Set<Document | ShadowRoot>([document]);
    for (let n: Element | null = el instanceof Element ? el : null; n; n = GridsterUtils.flatParent(n)) {
      const root = n.getRootNode();
      if (root instanceof ShadowRoot) {
        roots.add(root);
      }
    }
    for (const root of roots) {
      root.addEventListener('scroll', listener, { capture: true, passive: true });
    }
    return () => {
      for (const root of roots) {
        root.removeEventListener('scroll', listener, { capture: true });
      }
    };
  }

  /**
   * The parent of an element as it is rendered: the slot it is assigned to, the host of a shadow root, or its
   * parent element.
   */
  static flatParent(el: Element): Element | null {
    if (el.assignedSlot) {
      return el.assignedSlot;
    }
    if (el.parentElement) {
      return el.parentElement;
    }
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  }

  /** whether container contains el as rendered, across slots and shadow roots: see flatParent() */
  static containsFlat(container: Element, el: Element): boolean {
    for (let n: Element | null = el; n; n = GridsterUtils.flatParent(n)) {
      if (n === container) {
        return true;
      }
    }
    return false;
  }

  /** the axes along which the grid scrolls, and so can grow under a moving item */
  static scrollAxes($options: GridsterConfigStrict, minSized?: { x: boolean; y: boolean }): { x: boolean; y: boolean } {
    const type = $options.gridType;
    return {
      x:
        !$options.setGridSize &&
        (type === GridType.Fixed || type === GridType.ScrollHorizontal || type === GridType.HorizontalFixed || !!minSized?.x),
      y: !$options.setGridSize && (type === GridType.Fixed || type === GridType.ScrollVertical || type === GridType.VerticalFixed || !!minSized?.y)
    };
  }

  /** the axes along which a drag or resize at the edge scrolls the grid and extends it */
  static autoScrollAxes($options: GridsterConfigStrict, minSized?: { x: boolean; y: boolean }): { x: boolean; y: boolean } {
    const axes = GridsterUtils.scrollAxes($options, minSized);
    return { x: axes.x && !$options.disableScrollHorizontal, y: axes.y && !$options.disableScrollVertical };
  }
}
