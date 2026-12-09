# Automated testing rules

Automated checks must assert product behaviour without encoding the machine or a
hand-picked example into the result. The suite expresses this rule through its mechanics,
not through comments that excuse nondeterminism.

## What each layer checks

`src/**/*.test.ts(x)` check exact arithmetic,
model, geometry, reducers and plain React/SVG rendering; cloud sync is checked without a network against a fake
`CloudBackend` (`src/app/cloud.test.ts`); `e2e/` checks raycasting, Three.js, touch, layout, persistence and the
built page and its offline opening in a build with an empty `VITE_CLOUD_ENABLED` (the platform that works without an account);
`playwright.cloud.config.ts` runs the real account/share UI, scoped IndexedDB and `CloudSync` over faked
external boundaries, enabled only by the combination of the Vite mode `cloud-e2e` and `VITE_CLOUD_E2E=true` and
built into its own folder of the run (`.runs/<name>/dist-cloud`). The two browser projects are `chromium` (a PC workstation, 1680×1000) and
`board` (same size, touch and coarse pointer emulated through CDP by the automatic `e2e/fixtures.ts` fixture,
because `hasTouch` does not match `(pointer: coarse)` and `isMobile` distorts layout). Shared geometric rules
need both a unit test and a browser scenario; a deterministic run does not replace a live smoke test of the
deployed API before a release. Properties are swept, not exemplified: `src/geometry/invariants.regression.test.ts`
(viewing directions, surface points), `src/solve/printedAnswers.*.regression.test.ts` (methods agree on one configuration and
match plain float vector algebra, with the answer read back out of `answerTex`; the cap is spread by a fixed
seed over the whole space), and `e2e/board.spec.ts` for the state a user sees on first open and after reload.

The repository checks itself too. `npm run lint:unused` (knip, configured in `knip.json`, also a CI step)
fails on an unused export, file or dependency, a test counting as a consumer; `src/i18n/orphans.test.ts`
fails on an English catalog key the product no longer asks for; `src/test/docs.test.ts` fails on a decision
number cited without an entry in the record and on a documentation link or repository path that points
nowhere.

## Wait for state, never elapsed time

A browser test waits for the state caused by an action: animation frames rendered by the
scene, a label becoming visible, or a draft reaching IndexedDB. A fixed sleep measures the
machine on which it was written, becoming wasted time on a fast machine and a race on a
slow one. CI rejects `waitForTimeout` anywhere under `e2e/`.

Damped motion is waited out in frames, never in milliseconds. The orbit eases toward what
a gesture asked for by a fixed fraction of the remainder per frame, so a reading taken a
few frames after a drag measures how far the easing got rather than the turn that was
asked for — and how far it got depends on how many frames fit into the waits before the
reading, which is a property of the machine. Where what is measured is where the camera
ended up, poll the reading until it stops changing (`expect.poll`); where it is only that the scene answered at all,
`nextFrames` is enough.

The board finishes an action before it can be typed into. Replacing the document writes
the previous work to the shelf before the new one appears, and a field filled during that
window belongs to the work being replaced and is wiped when the replacement lands. A
browser drives a field through a modal that stops a person, so the test waits for the new
state itself — the empty name — instead of for the click that started it.

Machine-dependent layout input is varied deliberately. The narrow-layout check repeats
with increased letter spacing because word width belongs to the installed font, not to the
page. CI uses Playwright's downloaded Chromium rather than whichever browser happens to be
installed in the runner image.

Only the execution budget may vary by machine. A machine that runs the scenario more
slowly — a runner, or a laptop driving four browsers — receives a larger per-test timeout;
wall-clock duration is reduced by sharding in CI and by running whole spec files side by
side locally (see below), not by shortening waits. A test rescued by a retry still fails
the build through `failOnFlakyTests`. Slow execution is useful evidence: it exposes a
different set of races, including persistence races that can be rare on a development
workstation — and a loaded machine is how the two races named above were found and how the
fix for each was checked.

A long scenario's local timeout is a minimum: it must preserve a larger budget supplied
by the runner configuration or command line. Use `Math.max(test.info().timeout, minimum)`
when extending an individual test so a local allowance cannot shorten the CI budget.
Independent gestures or camera families use separate parameterized tests, retaining every
probe while giving each scenario its own setup and execution budget.

## How many browsers, and what draws them

The suite runs several spec files side by side exactly when the machine has a graphics
card to draw them with, and one at a time otherwise. The reason is measurable rather than
stylistic: Chrome computes WebGL on the processor unless it is given a render node, and
sixty frames of this scene cost 6.8 s of processor time there against 0.45 s on the card —
four cores' worth for a single browser. The scene draws only what changed (D-094), which
takes the waiting parts of a run down to nothing but leaves the moving parts exactly as
expensive, and the checks are made of the moving parts: measured on one spec file with
software drawing, the browsers went from 550 s of processor time to 176 s and the run from
two minutes to one and a half. The number of browsers is decided by what a moving scene
costs, so it stays as it was. Browsers that starve each other of frames do not fail honestly: they fail the
checks that measure a gesture against the frames it is answered in, which is what the
touch profile is made of. So the parallelism is granted by the same thing that makes it
safe, and a machine without a render node keeps the old single-browser run.

A render node is a promise and not a fact — a driver can be unusable, a container can see
the device without being able to open it — so a run that is about to start more than one
browser first asks the browser itself what draws it, and refuses to go on if the answer is
software. The combination nobody wants is the unannounced one: four browsers on the
processor, reported later as «the touch tests are flaky again».

Which browser it is matters as much as how many. Where Playwright's headless shell has been
downloaded (`playwright install`), a local run uses it instead of the system Chrome — the
browser CI already uses, at about 520 MB resident per browser against 880 MB, and about
30% less processor time for the same checks. The suite does not load the processor much —
four system browsers keep roughly a core and a half busy on sixteen, because a test mostly
waits for frames and writes — so memory is what bounds the count: six shells fit where four
system browsers did, and one browser is started per two cores for the shell, per four for
the system Chrome. `PLAYWRIGHT_CHROMIUM` names a browser explicitly and keeps the
system-Chrome count.

`E2E_GPU=0` returns any machine to software drawing, which is how a failure seen on a
runner is reproduced locally; `E2E_WORKERS` and `--workers` override the count. CI is
unaffected: runners have no render node, their parallelism is the shards, and one browser
per shard is what the shard budgets were measured for.

A run that shares the machine between browsers is a slower machine, and the per-test and
per-wait budgets widen to the runner's numbers for it. That is not a licence for a test to
be slow: a scenario that genuinely hangs still fails, only later, while «the machine was
busy» stops appearing in the failure list at all.

## Running the browser suite

The ordinary browser gate is `npm exec -- playwright test -c playwright.smoke.config.ts`:
it selects existing startup, reload, touch, disclosure, method and native-worker journeys before
collection. Run affected specs as well. `npm exec -- playwright test` retains the complete
functional suite for an explicit broad check; the CI workflow's manual deep dispatch selects it.
Repeated native-worker latency sampling uses `npm exec -- playwright test -c playwright.performance.config.ts`
separately, without competing work. The cloud build remains separate because it checks another bundle.

A browser run bundles the production assets before serving them; run `npm run typecheck` once
before the selected browser scope. `npm run build` combines that check with `build:assets` for
standalone production builds. A separate build of the same offline bundle is unnecessary. Iterate on typecheck and local contracts, then run the
selected browser scope once when the change is complete. Two runs on one machine slow each
other until tests time out for no fault of their own.

- Run specs with `npm exec -- playwright test e2e/x.spec.ts [--workers 1]`. Playwright's own
  options reach it only after the `--`; without it npm consumes them silently and the run
  proceeds with Playwright's defaults. In an agent environment do not use `npm run test:e2e` or
  `npm run check`: the nested preview server falls into the network sandbox and triggers an
  extra permission request, which the direct `npm exec` prefix does not.
- The cloud suite (`e2e/cloud.spec.ts`, `e2e/tasks.spec.ts`, `e2e/analytics.spec.ts`) has its own configuration:
  `npm exec -- playwright test -c playwright.cloud.config.ts`. The ordinary run ignores
  these specs, and ordinary CI uses the browser smoke, so run the cloud one after changing the
  account, sharing, taskbook or analytics interface.
- The first line of a run says whether a graphics card or the processor draws the scene and
  how many browsers run at once (see below).
- A one-off manual check of a scenario outside the suite: the Chromium from
  `playwright install` is usually absent in an agent environment, so run `npm run dev` and a
  throwaway Playwright script from the project root (so `node_modules` resolves) with
  `chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })`. Wait
  for `page.waitForSelector('.viewport canvas')` before a screenshot — the scene is drawn
  asynchronously, and a fixed wait risks an empty frame — and delete the script afterwards.

## Where a browser run lives

Everything a browser run builds or writes is under `.runs/<name>/` (gitignored, and skipped by
the dev server's watcher and dependency scan): `dist/` is the bundle it serves, `results/` the
artifacts of failed tests, and `.runs/walkthrough/<date>-<scope>/` the screenshots of a manual
walkthrough. The name is `E2E_RUN`, `default` when unset, and it also fixes the preview port
(4173 for `default`, otherwise a stable hash of the name into 4200–4999). Two runs in one working
tree must differ in `E2E_RUN` — then they share neither port, bundle nor artifacts; without it the
second run would check a bundle the first one is rewriting. The cloud suite uses `dist-cloud/` and
`results-cloud/` of the same run folder (port 4175 by default). `npm run build` without a run
writes `dist/`, the folder the production image copies.

## Assert properties over the parameter that carries the defect

When behaviour varies continuously or across a value domain, test a grid rather than an
example selected by the test author.

- Camera-direction grids cover latitude and longitude in 15-degree steps in both camera
  modes. They assert
  that the drawn equator remains at least half visible, the sphere silhouette exists and
  stays solid, and every round solid keeps a visible boundary.
- Surface-point grids cover every round-solid surface. They assert that a click creates a
  point on that surface, its exact coordinates resolve, and clicking an existing point does
  not move it.
- Workspace-state tests (`e2e/board.spec.ts`) cover the whole first-visible state and the state after reload. A
  helper test that begins by choosing a task cannot prove that no task-capture mode is
  active on first load.

The same completeness rule applies to UI coverage. Touch targets are enumerated over the
whole page in multiple states and both browser projects. Overlap is checked alongside size,
because two individually large targets can still steal presses from each other.

Solver-cue tests cover every task kind and both branches of solvers whose output shape can
diverge. The corpus asserts its own coverage so adding a task cannot leave the check green
by omission.

Camera restoration and zoom checks compare the projected anchors attached to point labels.
Their screen-space collision offsets may legitimately remain different after a view change;
a label rectangle therefore cannot prove whether the camera returned. Label clipping and
collision checks continue to inspect the actual displayed rectangles.

## Unit, regression and integration projects

Tests stay beside the code they check. Ordinary `*.test.ts(x)` files check local contracts;
`*.regression.test.ts(x)` files sweep parameter grids, the task book and printed solutions;
`server/**/*.integration.test.ts` files exercise the database and API, including password hashing.
A mixed file keeps its local checks in the unit project and its sweeps in a regression file.

| Command | Scope |
|---|---|
| `npm run test:unit` or `npm run test:fast` | Local unit checks, including the file that requires module isolation |
| `npm run test:related -- <changed source files>` | Unit files that import the changed sources |
| `npm run test:watch` | Unit checks in watch mode |
| `npm run test:regression -- [file filter]` | Grids and corpus checks at the size a pull request can afford |
| `npm run test:integration -- [file filter]` | Database, API and password checks |
| `npm test` | Local unit and backend integration contracts; the ordinary CI and deployment gate |
| `npm run test:deep` | All projects with `DEEP=1`: every sampled-down regression sweep at its full size; explicit manual verification |

Iterate on related unit files and affected regression or integration files, then run the ordinary
`npm test` gate when the work is complete. After a correction, recheck failures and affected
contracts; do not repeat a whole successful sequence. Broad sweeps remain available through
`test:deep` and the CI workflow's manual deep dispatch. Selecting projects excludes expensive
files before collection; it does not thin a sweep or weaken an assertion. The default budget
is 60 s, with 120 s per test in CI to allow for slower runners. A longer sweep states its own
timeout. The default pool uses at most eight workers to bound duplicate solver caches and database memory; Vitest's
`--maxWorkers` overrides it for a dedicated run.

A regression sweep that samples a larger domain in the default tier states its reduction beside its
constants and takes the full size from `DEEP` (`src/test/deep.testSupport.ts`); every cell the default
tier skips is checked with `DEEP=1`.

Expensive grids run in setup hooks only when their suite is selected, and yield with
`yieldSweep` (`src/test/sweep.ts`) between cells; its worker-global bridge and
`acknowledgedRunner.ts` await actual dispatched reporting acknowledgements before the next
synchronous body, while large domains use separate test parts.

The explicit performance configuration samples presentation frame cost (`e2e/presentation-performance.spec.ts`) and native-worker latency (`e2e/solver-runtime.spec.ts`) for representative and held-out public tasks, checking that live camera rendering continues. The runtime CLI lists its development corpus with `--manifest` and samples a small group with `--focused`. It reports cold solves in fresh processes, warm answer-cache misses that can reuse the source agenda, memoized answers, and peak RSS per worker. The optional `--profile on` measures internal phases and proof milestones; the CLI does not measure browser delivery latency. Compare checkouts with `--baseline-root PATH` and the same `--cases` with profiling off. Workers run serially in alternating order, with optional `--pause-ms` spacing, a V8 old-space limit set by `--heap-mib`, and cold-only sampling when `--samples 0` is passed.

`npm run --silent solve:dump` collects deterministic printed solver records (or historical tuples with `-- --format tuples`), `npm run --silent solve:stats -- <dump.json>` summarizes either format, and `npm run solve:bench` checks the reference benchmark; `npm run --silent solve:coverage -- --help` describes source-labelled task and task–method coverage maps with explicit unmeasured cases, mathematical refusal boundaries and school-proof evidence, while `--source configurations --manifest` enumerates its declared finite domain without solving.

`npm run solve:grid -- --tier core --out DIR` is the measurement grid (`src/solve/bench/grid.ts`): the orbit-reduced simple questions of the supported figures plus the reviewed task group, solved by the synthetic method in batches. A rerun reuses completed batches for matching source contents, measurement scope, runtime and batch size. `--fresh` clears the matching checkpoints. It writes the export, the headline and per-cell tables and, with `--compare src/solve/bench/grid-baseline.json`, the gate (no wrong answer, new refusal or error, lost success, extra unnatural proof or symmetry mismatch, p95 within 25% per kind and total time within 10%). The gate checks each shared input by method and image, reports unmatched cases and compares timings only for identical input order, symmetry sampling, selection and recorded runtime conditions. `--write-baseline` replaces the baseline from a committed tree and is only for the whole `core` run; `--tier mid|full` and `--stride N` extend or sample the domain. The CLI measures the current production solver and explicitly rejects retired recipe-disable experiments. It takes about ten minutes for `core`, keeps each process under 2.5 GB, writes outside the repository, and is manual (or `DEEP=1`): never run it together with vitest or a second grid.

`npm run solve:probe` solves 31 task-book problems and their one-step neighbours (another ratio, another face, a plane through an authored point, a non-canonical foot) by the synthetic and coordinate methods and prints one line per case with the refusal reason. It is a diagnostic probe of how the geometric method generalizes, not a gate and never a baseline; it takes about a minute.

A worker reuses modules between files because importing the solver graph for every file costs
more than many of the tests (Vitest takes the isolation from the root configuration, so
`vitest.config.ts` shares modules and `vitest.isolated.config.ts` runs each file in a fresh
process; `scripts/vitest.mjs`, behind the npm scripts, runs both). A file that changes the
interface language must not leave it changed (the first setup file resets it), and a file that
mocks a module or needs a fresh module graph is listed in `vitest.shared.ts` with the reason. The task book solved for the corpus tests is kept per worker and language
(`librarySolutions`), so a test reads it and does not change it. One library entry solved by
one method is `librarySolve` (`src/tasks/libraryCorpus.testSupport.ts`): it solves the entry's
shared input, which the solver keeps per method, chapter, scale kind and language, so a sweep
over library entries asks for it instead of assembling an input of its own, and a test that needs
another input (a transformed scene, an edited statement) builds and solves its own.

The library preference table (`src/solve/bench/preferences.ts`) records the expected argument or
refusal and a separate ceiling on printed teaching steps. Price changes are checked against those
preferences; relative proof-quality assertions compare replayed mathematical work and auxiliary
construction burden, including work inside compound rules, instead of pinning a cost. Printed block
counts check readability independently: regrouping formulas must not change the winning proof (D-100).

The independent reason behind each exercise's
expected answer is a test fixture (`src/tasks/book/oracleReasons.testSupport.ts`) and does not ship
with the application.

## Manual review remains separate

Property tests prove the assertions above; they do not judge whether a drawing looks
awkward or a control sits in the wrong place. Use the
[teacher walkthrough](teacher-walkthrough.md) after visible geometry or interface changes,
and inspect every required screenshot at its native size.
