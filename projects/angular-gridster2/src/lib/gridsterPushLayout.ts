/**
 * The push as a function of places: where the items go when some cells are taken, worked out from where they were
 * before the push. It knows nothing of components or of the page, see GridsterPushPlan for the grid's side.
 */

/** a way an item is pushed */
export type PushWay = 'up' | 'down' | 'left' | 'right';

export interface PushRect {
  x: number;
  y: number;
  cols: number;
  rows: number;
  /** the items of two layers do not take each other's cells: 0 for all, without allowMultiLayer */
  layer: number;
}

/** an item that is not moved by the user */
export interface PushPiece extends PushRect {
  /** where it is when nothing is in its way: its place before the push */
  home: { x: number; y: number };
  /** whether it can move: one that cannot stays where it is now (x and y), and the push fails if it is in the way */
  pushable: boolean;
  /** with a line, see PushRules.line: whether it goes along with the pushed items */
  follows: boolean;
  /**
   * its home is where it was before the drag: two of these that are on each other there, as in a layout of the app
   * that has them so, are left so
   */
  first: boolean;
  /**
   * it can be made smaller where the moved item takes its cells, see PushRules.shrink: also one that is not pushable.
   * Its size, cols and rows, is its own: the plan gives one it makes smaller its size, see PushPlan
   */
  shrinkable?: boolean;
  /** the place a push the other way gave it, into the cells the moved item left: no line goes along with it there */
  swapped?: { x: number; y: number };
}

export interface PushRules {
  /** the way of the push: the order the pieces are placed in */
  way: PushWay;
  /** the ways an item can be pushed, the way of the push first: none, and the items only go back */
  ways: PushWay[];
  /**
   * An item goes back towards its home as far as there is room. Without it a pushed item stays where it is now
   * until its home is free, so it does not creep back cell by cell.
   */
  partial: boolean;
  /** the items further along the way of a pushed item move with it by as many cells, see pushLine */
  line: boolean;
  /**
   * A piece the moved item, the first, lands on is made smaller, off the cells of the moved one on the side of the way,
   * before it is pushed: for a resize with pushResizeItems
   */
  shrink?: boolean;
  /** whether a size is in the limits of the grid, see minItemRows: for a piece made smaller */
  sized?(piece: number, place: PushRect): boolean;
  /** whether a place is in the grid */
  inside(place: PushRect): boolean;
  /** how far a pushed piece can go: a place it is pushed to is in it; its home and where it is now need not be */
  reach?(place: PushRect): boolean;
  /**
   * the way against the push, when the grid allows it: the last a piece tries, which an item knocked aside by a pushed
   * one can be pushed; never the one the moved item lands on
   */
  against?: PushWay;
  /** whether the app allows a piece at a place, see itemValidateCallback */
  valid(piece: number, place: PushRect): boolean;
  /** told that the plan ran out of tries, see placeAll() */
  gaveUp?(): void;
  /** how many tries there are past one for each piece, see placeAll(): 256 when not given */
  tries?: number;
}

/** a place in a plan: with a size only for a piece it makes smaller */
export type PushPlace = { x: number; y: number; cols?: number; rows?: number };

/** where each piece goes, in their order; null when there is no room for all */
export type PushPlan = PushPlace[] | null;

/**
 * The movers take their cells. Then each piece, in the order of the push, takes its home, or the place it has now
 * when that is closer, or is pushed past what is in its way: first the way of the push, then the others. As it is
 * placed after all the pieces before it, the order of the pieces along the push stays (#818). When one has no room,
 * those before it take other places, see placeAll(), up to a number of tries that grows with the pieces: past it,
 * rules.gaveUp() is called and there is no plan.
 * @param movers the moved item first, then the items that move with it: they have their cells
 */
export function planPush(movers: PushRect[], pieces: PushPiece[], rules: PushRules): PushPlan {
  if (!movers.length) {
    return null;
  }
  const way = rules.way;
  const count = pieces.length;
  const cells = new Cells([...movers, ...pieces]);
  const plan: PushPlace[] = new Array(count);
  movers.forEach((mover, m) => cells.add(-1 - m, mover));
  /** the piece at its home, which it had before the drag: it may share cells with another such one */
  const athome = (i: number, x: number, y: number): boolean => pieces[i].first && pieces[i].home.x === x && pieces[i].home.y === y;
  const taken: number[] = [];
  /** what takes the cells of a place, into taken: not two pieces that were on each other before the drag */
  const blockers = (i: number, place: PushRect): number => {
    cells.at(place, taken);
    if (taken.length && athome(i, place.x, place.y)) {
      let kept = 0;
      for (const other of taken) {
        if (other < 0 || !plan[other] || !athome(other, plan[other].x, plan[other].y)) {
          taken[kept++] = other;
        }
      }
      taken.length = kept;
    }
    return taken.length;
  };

  for (let i = 0; i < count; i++) {
    const piece = pieces[i];
    if (!piece.pushable && !piece.shrinkable) {
      cells.at(piece, taken);
      if (taken.some(other => other < 0)) {
        // in the way, and it stays
        return null;
      }
      plan[i] = { x: piece.x, y: piece.y };
      cells.add(i, piece);
    }
  }
  const order: number[] = [];
  const keys = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    if (pieces[i].pushable || pieces[i].shrinkable) {
      order.push(i);
      // along the push, then across it: a grid has fewer than a million columns
      keys[i] = along(pieces[i], way) * 1e6 + across(pieces[i], way);
    }
  }
  order.sort((a, b) => keys[a] - keys[b]);

  const free = (i: number, place: PushRect): boolean => rules.inside(place) && !blockers(i, place) && rules.valid(i, place);
  /** moves a place the given way, past what takes its cells, until it is free; null out of the grid or the reach */
  const slide = (i: number, from: PushRect, to: PushWay): PushRect | null => {
    const at = { ...from };
    // each step moves past an item: the grid ends, and there are only so many items
    for (let steps = 0; steps <= count + movers.length; steps++) {
      if (!rules.inside(at) || (rules.reach && !rules.reach(at))) {
        return null;
      }
      if (!blockers(i, at)) {
        // not further on past a place the app does not allow: the push goes another way
        return rules.valid(i, at) ? at : null;
      }
      let edge = to === 'down' || to === 'right' ? -Infinity : Infinity;
      for (const other of taken) {
        // no object for each: this runs for each item in the way of each place tried
        const mover = other < 0 ? movers[-1 - other] : null;
        const x = mover ? mover.x : plan[other].x;
        const y = mover ? mover.y : plan[other].y;
        const cols = mover ? mover.cols : (plan[other].cols ?? pieces[other].cols);
        const rows = mover ? mover.rows : (plan[other].rows ?? pieces[other].rows);
        edge =
          to === 'down'
            ? Math.max(edge, y + rows)
            : to === 'up'
              ? Math.min(edge, y - at.rows)
              : to === 'right'
                ? Math.max(edge, x + cols)
                : Math.min(edge, x - at.cols);
      }
      if (to === 'down' || to === 'up') {
        at.y = edge;
      } else {
        at.x = edge;
      }
    }
    return null;
  };
  /**
   * The places a piece can take, the best first: its home; else back the way it went; else pushed past what is in its
   * way, each way of the push in turn, and last against the push, as an item knocked aside by another can be. Its own
   * place is not asked about again, as a place a push gives it is: one the app no longer allows, or that is out of the
   * grid now, stays where it is as long as nothing is in its way.
   * @param n which of them: the others come into play only when the first leaves no room for a piece after it
   */
  const choice = (i: number, n: number): PushRect | null => {
    const piece = pieces[i];
    const home = { x: piece.home.x, y: piece.home.y, cols: piece.cols, rows: piece.rows, layer: piece.layer };
    if (piece.x === home.x && piece.y === home.y ? !blockers(i, home) : free(i, home)) {
      return n ? null : home;
    }
    const smaller = shrunk(i, home);
    if (!piece.pushable) {
      // one that can only be made smaller
      return n ? null : smaller;
    }
    const found: PushRect[] = smaller ? [smaller] : [];
    if (found.length > n) {
      return found[n];
    }
    const add = (place: PushRect | null | undefined): boolean => {
      if (place && !found.some(other => other.x === place.x && other.y === place.y)) {
        found.push(place);
      }
      return found.length > n;
    };
    if (piece.x !== home.x || piece.y !== home.y) {
      // pushed before: back the way it went, as far as there is room; without partial, only all the way home
      const now = { x: piece.x, y: piece.y, cols: piece.cols, rows: piece.rows, layer: piece.layer };
      if (add((rules.partial ? walk(home, now) : [now]).find(at => free(i, at)))) {
        return found[n];
      }
    }
    // only one that a piece pushed aside lands on, as with the old push: not one the moved item lands on, nor one a
    // piece pushed along lands on, which get out of their way, not back where they came from
    const across = way === 'down' || way === 'up';
    const aside =
      !!rules.against &&
      cells.at(home, taken) > 0 &&
      taken.every(other => {
        const to = plan[other];
        const from = other >= 0 ? pieces[other].home : null;
        return !!from && !!to && (across ? to.x !== from.x && to.y === from.y : to.y !== from.y && to.x === from.x);
      });
    const ways = aside ? [...rules.ways, rules.against!] : rules.ways;
    for (const to of ways) {
      if (add(slide(i, home, to))) {
        return found[n];
      }
    }
    return null;
  };
  /** a piece the moved item lands on, made smaller off its cells, see PushRules.shrink; null when it cannot be */
  const shrunk = (i: number, home: PushRect): PushRect | null => {
    const mover = movers[0];
    const piece = pieces[i];
    if (!rules.shrink || !piece.shrinkable || mover.layer !== home.layer || !overlap(mover, home)) {
      return null;
    }
    const place = { ...home };
    if (way === 'down') {
      place.y = mover.y + mover.rows;
      place.rows = home.y + home.rows - place.y;
    } else if (way === 'up') {
      place.rows = mover.y - home.y;
    } else if (way === 'right') {
      place.x = mover.x + mover.cols;
      place.cols = home.x + home.cols - place.x;
    } else {
      place.cols = mover.x - home.x;
    }
    const fits = place.cols > 0 && place.rows > 0 && !overlap(mover, place) && (rules.sized?.(i, place) ?? true);
    return fits && free(i, place) ? place : null;
  };
  /** the place of a piece when it is one of those that stay as they are */
  const placeOf = (i: number): PushRect | null => choice(i, 0);
  if (!rules.ways.length) {
    // no way to push: each piece goes back as far as there is room, or stays, each on its own as with the old push;
    // the others are where they are until their turn
    for (const i of order) {
      plan[i] = { x: pieces[i].x, y: pieces[i].y };
      cells.add(i, pieces[i]);
    }
    // one that goes back makes room for others: again, as long as one has moved
    for (let round = 0, moved = true; moved && round <= order.length; round++) {
      moved = false;
      for (const i of order) {
        const piece = pieces[i];
        const now = { ...sizeOf(piece, plan[i]), x: plan[i].x, y: plan[i].y, layer: piece.layer };
        cells.remove(i);
        const found = placeOf(i) ?? now;
        moved ||= found.x !== now.x || found.y !== now.y || found.cols !== now.cols || found.rows !== now.rows;
        plan[i] = placed(piece, found);
        cells.add(i, found);
      }
    }
    for (const i of order) {
      if (cells.at({ ...pieces[i], ...sizeOf(pieces[i], plan[i]), ...plan[i] }, taken) && taken.some(other => other < 0)) {
        // one that stays under a moved item: there is no room for it
        return null;
      }
    }
  } else if (!placeAll(order, choice, (i, found) => (plan[i] = placed(pieces[i], found)), plan, cells, rules)) {
    return null;
  }
  if (rules.line) {
    lineUp(pieces, plan, rules, movers, order);
  }
  return plan;
}

/**
 * Places the pieces in their order, each at its first choice; when one has no room, the one before it takes its
 * next choice, and so on back, as far as the tries go: a push of all the items of a full grid has no room, and is not
 * worked out every way there is.
 */
function placeAll(
  order: number[],
  choice: (i: number, n: number) => PushRect | null,
  place: (i: number, found: PushRect) => void,
  plan: PushPlace[],
  cells: Cells,
  rules: PushRules
): boolean {
  const tries = new Int32Array(order.length);
  // each piece once, and a few more: a step with no room gives up soon, as most do in a full grid
  let left = order.length + (rules.tries ?? 256);
  for (let k = 0; k < order.length;) {
    const i = order[k];
    const found = left-- > 0 ? choice(i, tries[k]) : null;
    if (found) {
      place(i, found);
      cells.add(i, found);
      k++;
      if (k < order.length) {
        tries[k] = 0;
      }
      continue;
    }
    if (left <= 0) {
      rules.gaveUp?.();
      return false;
    }
    if (!k) {
      return false;
    }
    k--;
    cells.remove(order[k]);
    delete plan[order[k]];
    tries[k]++;
  }
  return true;
}

/**
 * With a line: the pieces further along the way of a pushed piece move the same way by as many cells, also beside
 * its column or row, as with a row or a column added there (#635). Each as far as there is room towards that place,
 * cell by cell: it does not jump over a piece that stays.
 */
function lineUp(pieces: PushPiece[], plan: PushPlace[], rules: PushRules, movers: PushRect[], order: number[]): void {
  const at = (i: number, place?: { x: number; y: number }): boolean => !!place && plan[i].x === place.x && plan[i].y === place.y;
  // one made smaller stays at its home side, see PushRules.shrink: it leads no line and follows none
  const smaller = (i: number): boolean => plan[i].cols !== undefined;
  const leaders = order.filter(i => !at(i, pieces[i].home) && !at(i, pieces[i].swapped) && !smaller(i));
  if (!leaders.length) {
    return;
  }
  // for each layer and axis, the largest shift of a leader that a piece is beyond, see shiftOf()
  const shifts = new Map<number, Shifts>();
  for (const l of leaders) {
    const leader = pieces[l];
    let layer = shifts.get(leader.layer);
    if (!layer) {
      layer = { x: new Reach(), y: new Reach() };
      shifts.set(leader.layer, layer);
    }
    // from where the pushed piece started on, the way it went
    layer.x.add(plan[l].x - leader.home.x, leader.home.x, leader.home.x + leader.cols);
    layer.y.add(plan[l].y - leader.home.y, leader.home.y, leader.home.y + leader.rows);
  }
  const wanted = new Map<number, { x: number; y: number }>();
  const leading = new Set(leaders);
  for (const i of order) {
    const piece = pieces[i];
    const layer = shifts.get(piece.layer);
    // nor one in the cells the moved item left: it stays there, see PushPiece.swapped
    if (!piece.follows || leading.has(i) || !layer || at(i, piece.swapped) || smaller(i)) {
      continue;
    }
    const dx = layer.x.shift(piece.home.x, piece.home.x + piece.cols);
    const dy = layer.y.shift(piece.home.y, piece.home.y + piece.rows);
    if (dx || dy) {
      wanted.set(i, { x: piece.home.x + dx, y: piece.home.y + dy });
    }
  }
  if (!wanted.size) {
    return;
  }
  // the others stay where the push put them, and those to go along are where they are, until each goes; the homes
  // of the pushed pieces stay free, or they could not come back
  const cells = new Cells([...movers, ...pieces]);
  movers.forEach((mover, m) => cells.add(-1 - m, mover));
  pieces.forEach((piece, i) => cells.add(i, { ...piece, ...plan[i] }));
  leaders.forEach(l => cells.add(pieces.length + l, { ...pieces[l], ...pieces[l].home }));
  const taken: number[] = [];
  const open = (place: PushRect): boolean => rules.inside(place) && !cells.at(place, taken);
  // the furthest along first, which make room for those behind them; one that waits for another goes on in a later
  // round, as long as one of the round before has moved
  let waiting = [...wanted.keys()].reverse();
  for (let round = 0; waiting.length && round <= wanted.size; round++) {
    const next: number[] = [];
    let moved = false;
    for (const i of waiting) {
      const to = wanted.get(i)!;
      const piece = pieces[i];
      const now = { x: plan[i].x, y: plan[i].y, cols: piece.cols, rows: piece.rows, layer: piece.layer };
      cells.remove(i);
      const trail = [{ x: now.x, y: now.y }];
      const step = { ...now };
      while (step.x !== to.x || step.y !== to.y) {
        const x = step.x;
        let went = false;
        if (step.x !== to.x) {
          step.x += Math.sign(to.x - step.x);
          went = open(step);
          if (!went) {
            step.x = x;
          }
        }
        if (!went && step.y !== to.y) {
          const y = step.y;
          step.y += Math.sign(to.y - step.y);
          went = open(step);
          if (!went) {
            step.y = y;
          }
        }
        if (!went) {
          break;
        }
        trail.push({ x: step.x, y: step.y });
      }
      // it stops at a place the app allows: over the others it only passes
      while (trail.length > 1 && !rules.valid(i, { ...now, ...trail[trail.length - 1] })) {
        trail.pop();
      }
      const end = trail[trail.length - 1];
      if (end.x !== now.x || end.y !== now.y) {
        plan[i] = { x: end.x, y: end.y };
        moved = true;
      }
      cells.add(i, { ...now, ...plan[i] });
      if (end.x !== to.x || end.y !== to.y) {
        next.push(i);
      }
    }
    waiting = moved ? next : [];
  }
}

type Shifts = { x: Reach; y: Reach };

/**
 * The shifts of the leaders along one axis: a piece is beyond a leader that went forward when it starts at or after
 * where the leader started, and beyond one that went back when it ends at or before where the leader ended
 */
class Reach {
  private readonly forward: [number, number][] = [];
  private readonly back: [number, number][] = [];
  /** by start: the largest shift forward of a leader that starts there or before */
  private ahead: { at: number[]; most: number[] } | null = null;
  /** by end: the largest shift back of a leader that ends there or after */
  private behind: { at: number[]; most: number[] } | null = null;

  add(shift: number, start: number, end: number): void {
    if (shift > 0) {
      this.forward.push([start, shift]);
    } else if (shift < 0) {
      this.back.push([end, -shift]);
    }
  }

  /** the largest shift of a leader that the piece from start to end is beyond: forward when as large as back */
  shift(start: number, end: number): number {
    this.ahead ??= Reach.most(this.forward, false);
    this.behind ??= Reach.most(this.back, true);
    const forward = Reach.find(this.ahead, start, false);
    const back = Reach.find(this.behind, end, true);
    return back > forward ? -back : forward;
  }

  /** the shifts by where the leaders are, each with the largest of those up to it, from the near side */
  private static most(leaders: [number, number][], fromEnd: boolean): { at: number[]; most: number[] } {
    const sorted = [...leaders].sort((a, b) => (fromEnd ? b[0] - a[0] : a[0] - b[0]));
    const most: number[] = [];
    sorted.forEach(([, shift], i) => most.push(Math.max(shift, i ? most[i - 1] : 0)));
    return { at: sorted.map(([at]) => at), most };
  }

  /** the largest shift of the leaders at or before a place: after it, fromEnd */
  private static find({ at, most }: { at: number[]; most: number[] }, place: number, fromEnd: boolean): number {
    // how many of them are on the near side of the place
    let low = 0;
    let high = at.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (fromEnd ? at[middle] >= place : at[middle] <= place) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low ? most[low - 1] : 0;
  }
}

/** the size of a piece in a plan: its own, or the one the plan makes it */
function sizeOf(piece: PushRect, place: PushPlace | undefined): { cols: number; rows: number } {
  return { cols: place?.cols ?? piece.cols, rows: place?.rows ?? piece.rows };
}

/** the place a piece takes in a plan, with its size when that is not its own */
function placed(piece: PushRect, found: PushRect): PushPlace {
  return found.cols === piece.cols && found.rows === piece.rows
    ? { x: found.x, y: found.y }
    : { x: found.x, y: found.y, cols: found.cols, rows: found.rows };
}

function overlap(a: Omit<PushRect, 'layer'>, b: Omit<PushRect, 'layer'>): boolean {
  return a.x < b.x + b.cols && a.x + a.cols > b.x && a.y < b.y + b.rows && a.y + a.rows > b.y;
}

/** the places from one to another, cell by cell, the first left out: across first, then up or down */
function walk(from: PushRect, to: PushRect): PushRect[] {
  const at = { ...from };
  const places: PushRect[] = [];
  while (at.x !== to.x || at.y !== to.y) {
    if (at.x !== to.x) {
      at.x += Math.sign(to.x - at.x);
    } else {
      at.y += Math.sign(to.y - at.y);
    }
    places.push({ ...at });
  }
  return places;
}

/** how far along a push a place is: those further along come later */
function along(piece: PushPiece, way: PushWay): number {
  const { home } = piece;
  return way === 'down' ? home.y : way === 'up' ? -(home.y + piece.rows) : way === 'right' ? home.x : -(home.x + piece.cols);
}

function across(piece: PushPiece, way: PushWay): number {
  return way === 'down' || way === 'up' ? piece.home.x : piece.home.y;
}

/**
 * Which pieces take the cells of a place: the pieces are kept in squares of cells about their size, so a look-up
 * checks only the pieces of the squares of a place, as many for a grid of small items as for one of large ones.
 */
class Cells {
  private readonly squares = new Map<number, number[]>();
  /** the places that span many squares, as one large item among small ones: looked at for each look-up */
  private readonly large = new Set<number>();
  private readonly places = new Map<number, PushRect>();
  private readonly side: number;

  /** @param sized the places it will hold, for the size of the squares */
  constructor(sized: PushRect[]) {
    const sum = sized.reduce((total, place) => total + Math.max(place.cols, place.rows), 0);
    this.side = Math.max(1, Math.round(sum / Math.max(1, sized.length)));
  }

  add(id: number, place: PushRect): void {
    const kept = { x: place.x, y: place.y, cols: place.cols, rows: place.rows, layer: place.layer };
    this.places.set(id, kept);
    if (this.spans(kept) > 64) {
      this.large.add(id);
      return;
    }
    this.each(kept, key => {
      const square = this.squares.get(key);
      if (square) {
        square.push(id);
      } else {
        this.squares.set(key, [id]);
      }
    });
  }

  remove(id: number): void {
    const kept = this.places.get(id);
    if (!kept) {
      return;
    }
    this.places.delete(id);
    if (this.large.delete(id)) {
      return;
    }
    this.each(kept, key => {
      const square = this.squares.get(key)!;
      square.splice(square.indexOf(id), 1);
    });
  }

  /** the ids that take cells of a place, into found: how many */
  at(place: PushRect, found: number[]): number {
    found.length = 0;
    const check = (id: number): void => {
      const other = this.places.get(id)!;
      if (
        other.layer === place.layer &&
        other.x < place.x + place.cols &&
        other.x + other.cols > place.x &&
        other.y < place.y + place.rows &&
        other.y + other.rows > place.y &&
        !found.includes(id)
      ) {
        found.push(id);
      }
    };
    this.large.forEach(check);
    if (this.spans(place) > 64) {
      // a large place: each of the others once, not each of its squares
      this.places.forEach((_, id) => this.large.has(id) || check(id));
    } else {
      this.each(place, key => this.squares.get(key)?.forEach(check));
    }
    return found.length;
  }

  /** how many squares a place has cells in */
  private spans(place: PushRect): number {
    const side = this.side;
    const across = Math.floor((place.x + place.cols - 1) / side) - Math.floor(place.x / side) + 1;
    const down = Math.floor((place.y + place.rows - 1) / side) - Math.floor(place.y / side) + 1;
    return across * down;
  }

  /** calls back with the key of each square a place has cells in */
  private each(place: PushRect, callback: (key: number) => void): void {
    const side = this.side;
    // the keys hold squares from -2^19 to 2^19 each way, and 2^12 layers
    const layer = (place.layer + 2048) * 2 ** 20;
    for (let y = Math.floor(place.y / side), toY = Math.floor((place.y + place.rows - 1) / side); y <= toY; y++) {
      for (let x = Math.floor(place.x / side), toX = Math.floor((place.x + place.cols - 1) / side); x <= toX; x++) {
        callback((layer + y + 2 ** 19) * 2 ** 20 + x + 2 ** 19);
      }
    }
  }
}
