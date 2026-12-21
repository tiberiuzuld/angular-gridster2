# Browser tests

Playwright tests that drag, resize and scroll items in the demo app, in Chromium and Firefox. They run on CI
(`.github/workflows/test.yml`) for every push to master and every pull request.

```sh
npx playwright install --with-deps chromium firefox   # once
npm run build-e2e   # the library, and a development build of the demo
npm run e2e         # serves dist/demo/browser on port 4311 and runs the tests
```

The tests need the development build: they use Angular's `ng` debugging API to set the grid's options and items
(`setup()` in `helpers.ts`) and to read the layout. Rebuild after changing the library.

Without the system libraries the browsers need, run the tests in the Playwright image instead:

```sh
docker run --rm --network host --ipc host --user $(id -u):$(id -g) -e HOME=/tmp -v "$PWD":/repo -w /repo \
  mcr.microsoft.com/playwright:v1.66.1-noble npx playwright test -c e2e
```

Keep the image version the same as `@playwright/test` in `package.json`.

Each test can make several checks with `check()`, a soft expect: a failing check is reported with its
details and the test goes on.

## How the tests drive the demo

- `setup(page, options, items)` opens the demo and gives its grid these options and items. The demo then shows
  only the grid, as wide and as high as the window. The options are merged over `baseOptions` in `helpers.ts`.
- `setup()` waits for the grid to settle (`settled()`): the page has drawn and the items have ended their
  transitions. Use it in place of a fixed wait after a change of the layout.
- Other tests use the demo as a visitor does: `workbench.spec.ts`, `selection.spec.ts`, `keyboard.spec.ts` and
  `drag-out.spec.ts`. The demo draws after an event, not in it: wait for what a click changes.
- Firefox does not deliver pointer events at points outside the window.

## Speed

Every test opens its own page, so the tests of a file run side by side (`fullyParallel`), on three quarters of
the cores. The whole suite takes about 2.5 minutes on 8 cores.

On CI the tests run one at a time, since some measure timing, and the suite is split into four jobs: each
browser, in two halves (`--shard`). To run one of them:

```sh
CI=1 npm run e2e -- --project=firefox --shard=2/2
```

## Benchmark

`benchmark.mjs` times a grid of 1,000 items in Chromium: its first render, a drag that pushes and a resize, in a
full grid and in one with gaps; and a grid of 1,000 by 1,000 cells of items of 100 by 100 (`big`). To see what a change of the library does, run it before and after:

```sh
npm run build-e2e && npm run benchmark -- before
# change the library
npm run build-e2e && npm run benchmark -- after
npm run benchmark -- --compare before after
```

- `step` is the work of the grid for one move of the pointer, `frame` the same until the browser has drawn it;
  p95 is the time that 95% of them stay under. A frame has 16 ms at 60 per second.
- The comparison also tells whether the items went to the same places at each step.
- `ITEMS=300`, `RUNS=1` and `ONLY='^gaps'` (a pattern for the names) make it smaller. `OPTIONS='{"newPush":true}'`
  gives all the grids more options, as JSON: to compare two settings of the same build. The results are saved in
  `tmp/`, which is not in git.
- It is not a test and does not run on CI: compare only results of the same machine, with nothing else running.

In the Playwright image, use the command above with `node e2e/benchmark.mjs before` in place of
`npx playwright test -c e2e`.
