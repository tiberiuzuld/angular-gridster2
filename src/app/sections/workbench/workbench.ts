import { NgTemplateOutlet } from '@angular/common';
import { Component, ViewEncapsulation, WritableSignal, computed, inject, signal, viewChildren } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { Gridster, GridsterConfig, GridsterConfigService, GridsterItem, GridsterItemConfig, GridsterPlaceResult } from 'angular-gridster2';

import { events, groups, Option, presets, Preset, Value } from './workbench.options';
import { apiMethods, handles, ItemField, itemFields } from './workbench.reference';

type Values = Record<string, Value>;
type Tab = 'config' | 'events' | 'items' | 'api';
type List = WritableSignal<GridsterItemConfig[]>;

/** how wide the inspector and how high the strip can be made */
const limits = { inspector: [240, 720], strip: [70, 640] } as const;

const all: Option[] = groups.flatMap(group => group.options);

function read(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown>)?.[key], source);
}

/** the values as a config: 'draggable.enabled' goes to { draggable: { enabled } } */
function nest(values: Record<string, unknown>): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(values)) {
    const keys = path.split('.');
    let at = config;
    for (const key of keys.slice(0, -1)) {
      at = (at[key] ??= {}) as Record<string, unknown>;
    }
    at[keys[keys.length - 1]] = value;
  }
  return config;
}

function merge(into: Record<string, unknown>, from: Record<string, unknown>): Record<string, unknown> {
  for (const [key, value] of Object.entries(from)) {
    if (value && typeof value === 'object' && into[key] && typeof into[key] === 'object') {
      merge(into[key] as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      into[key] = value;
    }
  }
  return into;
}

/** an option with no value in the library is empty here: a text or a choice as '', a number as null */
const defaults: Values = Object.fromEntries(
  all.map(option => [option.path, (read(GridsterConfigService, option.path) as Value | undefined) ?? (option.kind === 'number' ? null : '')])
);

/** what a callback was called with, in a few words */
function tell(argument: unknown): string {
  if (argument instanceof Event) {
    return argument.type;
  }
  if (Array.isArray(argument)) {
    return `${argument.length} items`;
  }
  if (argument && typeof argument === 'object') {
    const item = argument as Partial<GridsterItemConfig>;
    if (typeof item.x === 'number' && typeof item.y === 'number') {
      const name = item['id'] === undefined ? 'place' : `item ${item['id']}`;
      return `${name} at ${item.x},${item.y}${item.cols ? `, ${item.cols} × ${item.rows}` : ''}`;
    }
    return '';
  }
  return argument === undefined ? '' : String(argument);
}

@Component({
  selector: 'app-workbench',
  templateUrl: './workbench.html',
  styleUrl: './workbench.css',
  encapsulation: ViewEncapsulation.None,
  imports: [Gridster, GridsterItem, NgTemplateOutlet]
})
export class Workbench {
  private readonly router = inject(Router);
  private readonly given = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly grids = viewChildren(Gridster);
  readonly presets = presets;
  readonly events = events;
  readonly itemFields = itemFields;
  readonly handles = handles;
  readonly apiMethods = apiMethods;
  /** the sizes of the panels, as they were left */
  readonly inspectorWidth = signal(this.savedSize('inspector', 340));
  readonly stripHeight = signal(this.savedSize('strip', 180));
  /** the item whose settings are shown, by its id */
  readonly editedId = signal<unknown>(1);
  /** what each method of the api answered last */
  readonly answers = signal<Record<string, string>>({});
  /** only what differs from the defaults of the library */
  readonly changed = signal<Values>(this.fromLink() ?? presets[0].values);
  /** a second grid next to the first, to drag items between them */
  readonly two = signal(this.given.get('grids') === '2');
  /** the theme: the one chosen here before, or the one of the system */
  readonly dark = signal(this.savedTheme() ?? matchMedia('(prefers-color-scheme: dark)').matches);
  /** the groups of the inspector that are open: the first, and those with a changed option as the page opens */
  readonly opened = signal(new Set<string>());
  readonly tab = signal<Tab>('config');
  readonly search = signal('');
  readonly said = signal('');
  /** bumped as a grid moves an item: the items show their own place and size */
  readonly moved = signal(0);
  readonly selected = signal<GridsterItemConfig[]>([]);
  readonly log = signal<{ n: number; name: string; text: string }[]>([]);
  readonly first = signal<GridsterItemConfig[]>([
    { id: 1, x: 0, y: 0, cols: 2, rows: 1 },
    { id: 2, x: 2, y: 0, cols: 1, rows: 2 },
    { id: 3, x: 3, y: 0, cols: 2, rows: 1 },
    { id: 4, x: 0, y: 1, cols: 1, rows: 1 },
    { id: 5, x: 1, y: 1, cols: 1, rows: 1 },
    { id: 6, x: 3, y: 1, cols: 2, rows: 2 }
  ]);
  readonly second = signal<GridsterItemConfig[]>([
    { id: 101, x: 0, y: 0, cols: 1, rows: 1 },
    { id: 102, x: 1, y: 0, cols: 2, rows: 1 },
    { id: 103, x: 0, y: 1, cols: 1, rows: 2 }
  ]);
  private nextId = 7;
  private logged = 0;
  private waiting: { name: string; text: string }[] = [];

  readonly values = computed<Values>(() => ({ ...defaults, ...this.changed() }));
  readonly changedCount = computed(() => Object.keys(this.changed()).length);
  /** the config of a grid given in whole by a browser test, in place of the one of the inspector */
  readonly taken = signal<GridsterConfig | null>(null);
  readonly takenSecond = signal<GridsterConfig | null>(null);
  /** only the grid, as high and as wide as the window: for the browser tests */
  readonly bare = signal(false);
  readonly firstOptions = computed(() => this.taken() ?? this.optionsFor(this.first));
  readonly secondOptions = computed(() => this.takenSecond() ?? this.optionsFor(this.second));
  readonly lists = computed(() => (this.two() ? [this.first, this.second] : [this.first]));
  /** the item whose settings are shown, with the list it is in; the first item when that one is gone */
  readonly edited = computed<{ item: GridsterItemConfig; list: List } | null>(() => {
    const id = this.editedId();
    const every = this.lists().flatMap(list => list().map(item => ({ item, list })));
    return every.find(one => one.item['id'] === id) ?? every[0] ?? null;
  });

  /** the options that match the search, by group; all of them with no search */
  readonly shown = computed(() => {
    const words = this.search().trim().toLowerCase();
    return groups
      .map(group => ({
        name: group.name,
        changed: group.options.filter(option => option.path in this.changed()).length,
        options: group.options.filter(option => !words || `${option.label} ${option.path} ${option.help}`.toLowerCase().includes(words))
      }))
      .filter(group => group.options.length);
  });

  /** what to paste in an app */
  readonly code = computed(() => {
    const write = (value: unknown, indent: string): string => {
      if (typeof value !== 'object' || value === null) {
        return String(value);
      }
      const lines = Object.entries(value).map(([key, inner]) => `${indent}  ${key}: ${write(inner, indent + '  ')}`);
      return `{\n${lines.join(',\n')}\n${indent}}`;
    };
    const written: Record<string, unknown> = {};
    for (const [path, value] of Object.entries(this.changed())) {
      const option = all.find(one => one.path === path);
      const choice = option?.choices?.find(one => one.value === value);
      written[path] = choice ? choice.code : typeof value === 'string' ? `'${value}'` : value;
    }
    return `options: GridsterConfig = ${write(nest(written), '')};`;
  });

  /**
   * For the browser tests in e2e, which take the first grid over: they give its whole config and its items, and
   * the page shows nothing but the grid.
   */
  get options(): GridsterConfig {
    return this.firstOptions();
  }

  set options(options: GridsterConfig) {
    this.taken.set(options);
    this.bare.set(true);
  }

  get dashboard(): GridsterItemConfig[] {
    return this.first();
  }

  set dashboard(items: GridsterItemConfig[]) {
    this.first.set(items);
  }

  constructor() {
    this.link();
    this.openChanged();
  }

  private openChanged(): void {
    const changed = this.changed();
    const names = groups.filter((group, index) => !index || group.options.some(option => option.path in changed)).map(group => group.name);
    this.opened.update(opened => new Set([...opened, ...names]));
  }

  /** a group opened or closed by hand stays so; a search opens all of them for as long as it lasts */
  toggled(name: string, open: boolean): void {
    if (this.search() || this.opened().has(name) === open) {
      return;
    }
    const opened = new Set(this.opened());
    if (open) {
      opened.add(name);
    } else {
      opened.delete(name);
    }
    this.opened.set(opened);
  }

  /** the config of a grid: the values of the inspector, the list the grid shows, and every callback, which is logged */
  private optionsFor(list: WritableSignal<GridsterItemConfig[]>): GridsterConfig {
    const values: Record<string, unknown> = { ...this.values() };
    for (const [path, value] of Object.entries(values)) {
      // left empty: as the library has it
      if (value === '' && defaults[path] === '' && read(GridsterConfigService, path) === undefined) {
        delete values[path];
      }
    }
    const callbacks: Record<string, unknown> = {};
    for (const event of events) {
      // the text for a screen reader is the library's own
      if (event.path === 'keyboardAnnouncement') {
        continue;
      }
      callbacks[event.path] = (...given: unknown[]) => {
        this.note(event.path, given);
        if (event.path.startsWith('emptyCell')) {
          this.add(list, given[1] as GridsterItemConfig);
        } else if (event.path === 'selectable.change') {
          this.selected.set(given[0] as GridsterItemConfig[]);
        }
        // a place is valid, and a drag or a resize is kept
        return event.path === 'itemValidateCallback' ? true : undefined;
      };
    }
    return merge(merge(nest(values), nest(callbacks)), { items: list }) as GridsterConfig;
  }

  /** logs a call; later, as a callback can be called while the page is being drawn */
  private note(name: string, given: unknown[]): void {
    this.waiting.push({ name, text: given.map(tell).filter(Boolean).join(' · ') });
    if (this.waiting.length === 1) {
      queueMicrotask(() => {
        const entries = this.waiting.map(entry => ({ ...entry, n: ++this.logged }));
        this.waiting = [];
        this.log.update(log => [...entries.reverse(), ...log].slice(0, 200));
        this.moved.update(count => count + 1);
      });
    }
  }

  value(option: Option): Value {
    return this.values()[option.path];
  }

  isChanged(option: Option): boolean {
    return option.path in this.changed();
  }

  set(option: Option, value: Value): void {
    if (option.kind === 'number') {
      if (value === '' || value === null) {
        if (!option.optional) {
          return;
        }
        value = null;
      } else {
        const number = Number(value);
        if (!Number.isFinite(number)) {
          return;
        }
        value = Math.min(Math.max(number, option.min ?? number), option.max ?? number);
      }
    }
    const changed = { ...this.changed() };
    if (value === defaults[option.path]) {
      delete changed[option.path];
    } else {
      changed[option.path] = value;
    }
    this.changed.set(changed);
    this.link();
  }

  use(preset: Preset): void {
    this.changed.set({ ...preset.values });
    this.two.set(!!preset.two);
    if (preset.layers) {
      // a card of three items on three layers, which is one group, and an item of its own on the lowest layer
      this.first.set([
        { id: 1, x: 0, y: 0, cols: 3, rows: 2, layerIndex: 0, group: 1, label: 'Layer 0, group 1' },
        { id: 2, x: 0, y: 0, cols: 2, rows: 1, layerIndex: 1, group: 1, label: 'Layer 1, group 1' },
        { id: 3, x: 2, y: 1, cols: 1, rows: 1, layerIndex: 2, group: 1, label: 'Layer 2, group 1' },
        { id: 4, x: 4, y: 0, cols: 2, rows: 2, layerIndex: 0, label: 'Layer 0' },
        { id: 5, x: 5, y: 1, cols: 1, rows: 1, layerIndex: 1, label: 'Layer 1' }
      ]);
      this.nextId = 6;
    }
    this.link();
    this.openChanged();
    this.say(`${preset.name} loaded`);
  }

  isUsed(preset: Preset): boolean {
    const same = JSON.stringify(Object.entries(preset.values).sort()) === JSON.stringify(Object.entries(this.changed()).sort());
    return same && !!preset.two === this.two();
  }

  reset(): void {
    this.changed.set({});
    this.link();
    this.say('Reset to defaults');
  }

  toggleTwo(): void {
    this.two.update(two => !two);
    this.link();
  }

  add(list: WritableSignal<GridsterItemConfig[]> = this.first, place?: GridsterItemConfig): void {
    // with no place, the grid finds the first free one
    const item = { cols: 1, rows: 1, ...place, id: this.nextId++ } as GridsterItemConfig;
    list.update(items => [...items, item]);
  }

  remove(item: GridsterItemConfig): void {
    for (const list of [this.first, this.second]) {
      list.update(items => (items.includes(item) ? items.filter(one => one !== item) : items));
    }
  }

  removeSelected(): void {
    this.selected().forEach(item => this.remove(item));
    this.selected.set([]);
  }

  /** a setting of one item: the grid takes the item again, as a new object */
  setItem(list: WritableSignal<GridsterItemConfig[]>, item: GridsterItemConfig, key: string, value: boolean | number | null): void {
    const next = { ...item };
    if (value === null) {
      delete next[key];
    } else {
      next[key] = value;
    }
    list.update(items => items.map(one => (one === item ? next : one)));
  }

  /** a field of an item as it is typed: empty is not set */
  setField(field: ItemField, value: string): void {
    const edited = this.edited();
    if (!edited) {
      return;
    }
    let next: boolean | number | null;
    if (field.kind === 'yesno') {
      next = value === '' ? null : value === 'true';
    } else if (value === '' || !Number.isFinite(Number(value))) {
      if (field.kind === 'number') {
        return;
      }
      next = null;
    } else {
      next = Number(value);
    }
    this.setItem(edited.list, edited.item, field.key, next);
  }

  /** a handle of the item: the item has all of them until one is turned off */
  setHandle(handle: string, on: boolean): void {
    const edited = this.edited();
    if (edited) {
      const next = { ...edited.item, resizableHandles: { ...edited.item.resizableHandles, [handle]: on } };
      edited.list.update(items => items.map(one => (one === edited.item ? next : one)));
    }
  }

  /** calls a method of the api of the first grid, with the item whose settings are shown where it takes one */
  call(name: string): void {
    const grid = this.grids()[0];
    const api = grid.api;
    const edited = this.edited()?.item;
    const one = { x: 0, y: 0, cols: 1, rows: 1 } as GridsterItemConfig;
    const at = (place: GridsterItemConfig): string => `{ x: ${place.x}, y: ${place.y}, cols: ${place.cols}, rows: ${place.rows} }`;
    const placed = (result: GridsterPlaceResult): string =>
      result.ok ? `ok, at ${at(result.place)}; moved: [${result.moved.map(({ item }) => item['id']).join(', ')}]` : `not possible: ${result.reason}`;
    let answer = 'called';
    switch (name) {
      case 'resize':
        this.grids().forEach(each => each.api.resize());
        break;
      case 'calculateLayout':
        this.grids().forEach(each => each.api.calculateLayout());
        break;
      case 'getNextPossiblePosition':
        answer = api.getNextPossiblePosition(one) ? `true, and the 1 × 1 item given is now ${at(one)}` : 'false: no free place';
        break;
      case 'getFirstPossiblePosition':
        answer = `${at(api.getFirstPossiblePosition(one))} for a 1 × 1 item`;
        break;
      case 'getLastPossiblePosition':
        answer = `${at(api.getLastPossiblePosition(one))} for a 1 × 1 item`;
        break;
      case 'getItemComponent': {
        const component = edited && api.getItemComponent(edited);
        answer = component
          ? `the component of item ${edited['id']}: ${Math.round(component.width)} by ${Math.round(component.height)} pixels at ${Math.round(component.left)}, ${Math.round(component.top)}`
          : 'undefined: the item is not in the first grid';
        break;
      }
      case 'updateItem':
        answer = edited ? placed(api.updateItem(edited, { rows: edited.rows + 1 })) : 'choose an item in Items first';
        break;
      case 'addItem':
        answer = placed(api.addItem({ ...one, id: this.nextId++ }));
        break;
      case 'canPlace':
        answer = edited ? placed(api.canPlace(edited, { cols: edited.cols + 1 })) : 'choose an item in Items first';
        break;
      case 'getSelectedItems':
        answer = `[${api
          .getSelectedItems()
          .map(item => item['id'])
          .join(', ')}]`;
        break;
      case 'setSelectedItems':
        if (edited) {
          api.setSelectedItems([edited]);
          answer = `called with item ${edited['id']}; selected now: [${api
            .getSelectedItems()
            .map(item => item['id'])
            .join(', ')}]`;
        }
        break;
    }
    this.answers.update(answers => ({ ...answers, [name]: answer }));
  }

  selectNone(): void {
    this.grids().forEach(grid => grid.api.setSelectedItems([]));
  }

  /** a panel is resized with its edge: with the pointer, or with the arrow keys on the edge */
  startResize(panel: 'inspector' | 'strip', event: PointerEvent): void {
    const edge = event.currentTarget as HTMLElement;
    const size = panel === 'inspector' ? this.inspectorWidth : this.stripHeight;
    const from = size();
    const start = panel === 'inspector' ? event.clientX : event.clientY;
    edge.setPointerCapture(event.pointerId);
    event.preventDefault();
    const move = (moved: PointerEvent): void => {
      // both grow as the pointer goes away from them
      this.resizePanel(panel, from + start - (panel === 'inspector' ? moved.clientX : moved.clientY));
    };
    const stop = (): void => {
      edge.removeEventListener('pointermove', move);
      edge.removeEventListener('pointerup', stop);
      edge.removeEventListener('pointercancel', stop);
    };
    edge.addEventListener('pointermove', move);
    edge.addEventListener('pointerup', stop);
    edge.addEventListener('pointercancel', stop);
  }

  keyResize(panel: 'inspector' | 'strip', event: KeyboardEvent): void {
    const grow = panel === 'inspector' ? 'ArrowLeft' : 'ArrowUp';
    const shrink = panel === 'inspector' ? 'ArrowRight' : 'ArrowDown';
    if (event.key === grow || event.key === shrink) {
      event.preventDefault();
      const size = panel === 'inspector' ? this.inspectorWidth : this.stripHeight;
      this.resizePanel(panel, size() + (event.key === grow ? 20 : -20));
    }
  }

  private resizePanel(panel: 'inspector' | 'strip', size: number): void {
    const [least, most] = limits[panel];
    // the grid keeps a part of the window
    const room = (panel === 'inspector' ? innerWidth : innerHeight) * 0.7;
    size = Math.round(Math.max(least, Math.min(size, most, room)));
    (panel === 'inspector' ? this.inspectorWidth : this.stripHeight).set(size);
    try {
      localStorage.setItem(`workbench-${panel}`, String(size));
    } catch {
      // storage is off: the size lasts for this visit
    }
    // the grids have another size now
    requestAnimationFrame(() => this.grids().forEach(grid => grid.api.resize()));
  }

  private savedSize(panel: 'inspector' | 'strip', size: number): number {
    try {
      const saved = Number(localStorage.getItem(`workbench-${panel}`));
      return saved >= limits[panel][0] && saved <= limits[panel][1] ? saved : size;
    } catch {
      return size;
    }
  }

  clearLog(): void {
    this.log.set([]);
  }

  toggleTheme(): void {
    this.dark.update(dark => !dark);
    try {
      localStorage.setItem('workbench-theme', this.dark() ? 'dark' : 'light');
    } catch {
      // storage is off: the choice lasts for this visit
    }
  }

  private savedTheme(): boolean | null {
    try {
      const saved = localStorage.getItem('workbench-theme');
      return saved ? saved === 'dark' : null;
    } catch {
      return null;
    }
  }

  startNew(event: DragEvent): void {
    event.dataTransfer?.setData('text/plain', 'new item');
  }

  async copyConfig(): Promise<void> {
    await this.copy(this.code(), 'Config copied');
  }

  async copyLink(): Promise<void> {
    await this.copy(location.href, 'Link copied');
  }

  private async copy(text: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.say(done);
    } catch {
      this.say('Copying is blocked here. Select the text and copy it.');
    }
  }

  private say(text: string): void {
    this.said.set(text);
    setTimeout(() => this.said() === text && this.said.set(''), 3500);
  }

  /** the setup is in the address, so a link opens the same one */
  private link(): void {
    const changed = this.changed();
    void this.router.navigate([], {
      queryParams: { o: Object.keys(changed).length ? JSON.stringify(changed) : null, grids: this.two() ? 2 : null },
      replaceUrl: true
    });
  }

  private fromLink(): Values | null {
    const given = this.given.get('o');
    if (!given) {
      return null;
    }
    try {
      const parsed = JSON.parse(given) as Values;
      // only options the page has, with a value of their kind
      return Object.fromEntries(
        Object.entries(parsed).filter(([path, value]) => {
          const option = all.find(one => one.path === path);
          const kind = option?.kind === 'switch' ? 'boolean' : option?.kind === 'number' ? 'number' : 'string';
          return option && (typeof value === kind || (value === null && option.optional));
        })
      );
    } catch {
      return null;
    }
  }
}
