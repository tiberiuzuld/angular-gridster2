# angular-gridster2

An Angular library: a grid whose items the user drags, resizes and rearranges. The repo holds the library, its
demo app, and their tests. `README.md` is the page of the package on npm (it is copied into the build).

## Commands

```sh
npm ci --legacy-peer-deps      # install; the flag is needed
npm start                      # the demo on http://localhost:4200
npm run test-lib -- --watch=false   # unit tests (Vitest, jsdom), about 20 s
npm run build-lib              # the library, to dist/angular-gridster2
npm run build-e2e              # the library, then a development build of the demo
npm run e2e                    # browser tests (Playwright, Chromium and Firefox), about 3 min
npm run e2e -- drag.spec --project=chromium   # one file, one browser
npm run benchmark -- <label>    # times a grid of 1,000 items; compare two versions: see e2e/README.md
npm run build                  # production build of the demo: run it before pushing a change to the demo
npm run lint
npx prettier --check projects src e2e
```

Without the system libraries the browsers need, run the browser tests in the Playwright image: the command is
in `e2e/README.md`.

## Layout

| Path                                           | What                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `projects/angular-gridster2/src/lib`           | the library                                                                                  |
| `projects/angular-gridster2/src/lib/tests`     | its unit tests, one spec per subject                                                         |
| `projects/angular-gridster2/src/public_api.ts` | what the package exports                                                                     |
| `src/app/sections/workbench`                   | the demo: one page with every option                                                         |
| `e2e`                                          | browser tests, which drive the demo                                                          |
| `.github/workflows`                            | `test.yml` (unit, e2e), `deploy-demo.yml` (GitHub Pages), `publish.yml` (npm, on a `v*` tag) |

## The library

- `gridster.ts` is the grid component. It owns the layout (`calculateLayout`), the list of item components
  (`grid`), collision checks (`checkCollision`, `findItemWithItem`) and the preview.
- `gridsterItem.ts` is an item. Each item has a `GridsterDraggable`, a `GridsterResizable` and a
  `GridsterItemKeyboard`; these make a push (`createPush()`), `GridsterPushResize` or `GridsterSwap` for the time of
  one drag or resize.
- `gridsterConfig.ts` has the types of the options, `gridsterConfig.constant.ts` their defaults. The grid merges
  the two into `gridster.$options()`. Callbacks are read from the raw `gridster.options()`.
- `gridsterItemConfig.ts` is the type of an item of the app. `item()` is the app's object, `$item()` the copy
  the grid works on during a drag; the grid writes `x`, `y`, `cols`, `rows` back into the app's object.
- The push: `gridsterPushLayout.ts` (`planPush`) works out the places of all the items for where the moved one is,
  as a pure function of rectangles; `gridsterPushPlan.ts` (`GridsterPushPlan`) does that at each step of a drag or
  resize and moves the components. `createPush()` in `gridsterPushing.ts` gives it with the `newPush` option, or
  the old `GridsterPush`, the default until the next major version: the types of the push of an item stay those of
  `GridsterPush` until then. With `newPush` the plan also swaps (`swap`) and makes items smaller
  (`pushResizeItems`), and `GridsterSwap` and `GridsterPushResize` are no-op stand-ins (`createSwap()`,
  `createPushResize()`). The push, swap and resize specs run with both.
- `gridsterPlacer.ts` is `updateItem`, `addItem` and `canPlace` of the api: it pushes with `createPush()` and saves
  all of it or nothing.
- Other parts, each owned by the grid: `gridsterCompact`, `gridsterEmptyCell` (clicks, drops and drags on free
  cells), `gridsterSelection`, `gridsterRenderer`, `gridsterScroll` (auto-scroll during a drag),
  `gridsterDragOut` and `gridsterGuest` (an item dragged over a grid it is not in).

Conventions:

- Signals and `OnPush`; inputs are `input()`. Listeners for pointer moves are added outside the Angular zone.
- A new option needs: its type and doc comment in `gridsterConfig.ts`, its default in
  `gridsterConfig.constant.ts`, an entry with its help text in `src/app/sections/workbench/workbench.options.ts`,
  and tests. A browser test fails when the demo lacks an option the grid has.
- A type that apps use is exported from `public_api.ts`.
- Comments say why, in plain words. Tests are named by the behaviour, with the issue number when there is one.

## The demo

`src/app/sections/workbench`: `workbench.options.ts` lists every option with its help text and the presets,
`workbench.reference.ts` the settings of an item and the methods of the api. The demo has no other source of
documentation: the text of an option lives there.

The component also has a small part for the browser tests: the `options` and `dashboard` accessors and the
`bare` mode, in which the page shows only the grid.

## Tests

- A change to the library needs a unit test; a change in how the grid behaves under a pointer also needs a
  browser test. Run both before saying a change works.
- The demo resolves `angular-gridster2` from `dist/` first (`tsconfig.json`): **rebuild the library
  (`npm run build-e2e`) before the browser tests**, or they run the old code.
- The browser tests need the development build: they use Angular's `ng` debugging API.
- `setup()` in `e2e/helpers.ts` takes the grid of the demo over with given options and items. `check()` is a soft
  expect. The demo is zoneless: after a click, wait for what it changes, and do not read the page at once.
- Firefox does not deliver pointer events at points outside the window: keep test pointer moves inside it.
- On CI the browser tests run one at a time, in four jobs (two browsers, two halves).

## Gotchas

- TypeScript stays below 6.1: Angular 22.3 does not support it.
- `npm run lint` is clean: keep it so. The types of the options stay type aliases, not interfaces (the rule is
  off for the library): an interface would no longer be assignable where apps ask for a `Record`.
- The production build of the demo has size budgets in `angular.json` that the development build does not
  check.
- The version is in two files: `package.json` and `projects/angular-gridster2/package.json`. A release is a
  `v*` tag; releases are immutable, so a version that failed to publish cannot be used again.
- `Fixes #n` in a commit message closes the issue when it reaches `master`.
- The library builds with `@angular/build:library` (not ng-packagr): its entry point is `exports` in
  `projects/angular-gridster2/package.json`, and `assets` in `angular.json` copy the root `LICENSE` and
  `README.md` into the package. The code imports nothing from `tslib`, so the package does not depend on it.

## Commits

Conventional commits, checked by commitlint in a husky hook (`feat:`, `fix:`, `chore(deps):`, `test:`,
`docs:`); lint-staged runs Prettier on staged files. The maintainer commits straight to `master`, with signed
commits. Commit or push only when asked.
