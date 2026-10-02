# Rules for working on this project

Before making changes, read [the architecture](docs/architecture.md) and
[the decision record](docs/adr.md). It is the project's ADR: the stable choices that would
otherwise look like unfinished implementation, each entry keeping the choice, its reason,
and the cost accepted for it. D-numbers are permanent identities — the code refers to
them, and a retired number stays reserved and is never reused. The file's own admission
test decides what may be added, and most feature work adds nothing to it: current behavior
belongs in the architecture document, server structure in the backend one. The README
describes the product for the user and is not a complete internal specification. For tasks
involving account sign-in, cloud saves, and hosting, read [the backend](docs/backend.md) —
its design, environment, and file map; request shapes and response codes are in
[the contract](docs/backend-api.md).

## Language

Write every repository artifact in English: documentation, code comments, test names,
commit messages, issues and pull requests. The existing Russian text is being translated
file by file, so match this rule in what you write, not in what you read. User-facing
product text is localized in Russian and English through `src/i18n/messages.ts`.
Keep both versions mathematically precise and use the interface language only for product
labels and generated text. Preserve teacher-authored names, statements and community content
verbatim; the audience remains secondary-school mathematics teachers.

## Product scope

- The platform is designed for grade 10-11 solid geometry and Unified State Exam (EGE)
  problems on closed convex polyhedra.
- Support for non-convex bodies and figures with more than 40 vertices is out of the
  current scope.
- Dimensions are written as numbers, in one shared positive scale `a`, or in an ordinary
  unit of length (mm, cm, dm, m). A full computer-algebra system with several independent
  parameters is out of the current scope.
- Do not extend these boundaries without a separate product decision made with the user.

## Approach to changes

- Check the current code and tests first. Historical plans and audits are not a source
  of truth.
- Keep implementation plans, agent handoff notes, progress logs, and other temporary
  coordination artifacts in the conversation or in a temporary location outside the
  repository. A request to plan work does not authorize adding plan files or directories
  to the repository; add them only when the user explicitly requests them as repository
  deliverables. Required product documentation and verification artifacts still follow
  the project's documented workflows. Before committing, review newly added files against
  this rule.
- For a substantive product fork, describe the options and check the choice with the
  user. Make ordinary local decisions yourself.
- Prefer a coherent architecture over a minimal patch that leaves a contradictory model
  or duplicates rules.
- Do not treat a minimal diff as a goal in itself. Deliver a complete, high-quality
  solution; when it needs refactoring or coordinated changes across several parts of the
  project, carry those out too.
- Do not present an approximate visualization as exact mathematics. An unsupported
  operation must be blocked with an explanation, not return a plausible but incorrect
  result.
- User-facing terms must be mathematical. Do not expose internal model fields in the
  interface as if they were domain actions.
- Stored data must not depend on language: the document holds codes, and labels are
  chosen at display time. Russian text in the document is only text a person typed in.

## Documentation

- Update documentation when a change makes an existing description inaccurate or leaves
  a reader without information needed to use or maintain the product. Change only the
  affected documents; a code change does not require edits to every documentation surface.
- The README explains the product, its main capabilities and limits, and how to run it.
  Built-in help explains teacher workflows, meaningful choices, and recovery actions.
  Neither is a changelog or an inventory of implementation details.
- Architecture documents explain current responsibilities, data flow, shared invariants,
  and non-obvious constraints across components. Keep local implementation details and
  reasons for defensive code beside the code; use tests for executable regression checks.
  ADR entries must pass the admission test in `docs/adr.md`.
- An ordinary bug fix that restores intended behavior usually needs no documentation
  change. Do not document the absence of a defect as a feature or teach a workaround for
  a defect that has been fixed. Correct any existing description that is now misleading.
- Integrate new information into the relevant description instead of appending a history
  of the fix. Remove obsolete or duplicate text; link to the authoritative explanation
  when another document needs the detail.

## UX

- The first and primary scenario is a teacher working at a PC: preparing material for a
  lesson and presenting it to the class. The second scenario is the same teacher working
  directly at an interactive whiteboard.
- On a PC, the interface must be fast and clear with a mouse, and advanced features must
  be discoverable without overloading the first screen. On an interactive whiteboard,
  primary actions must not require a keyboard or hover.
- Make primary interactive elements at least 40 px.
- Do not hide important actions behind small icons, hover, or a non-obvious click on a
  label.
- A hidden visual object must not remain an unexpected active area.
- Destructive actions must be explicit, confirmable, or undoable.

## Verification

- Always run `npm run typecheck` and `npm test` after changing logic.
- For Three.js, raycasting, touch handling, responsive layout, and user scenarios, run
  the relevant Playwright tests directly with `npm exec playwright test [paths to
  tests]`.
- The browser suite is the expensive check. A run builds the whole application and then
  drives a real Chromium; without a graphics card the scene is drawn by software WebGL,
  which alone occupies about four cores, so one spec file takes minutes, the whole suite
  much longer, and two runs on one machine slow each other down until tests time out for
  no fault of their own. Treat it as the final check of finished work, not as a step of
  every edit: iterate on `npm run typecheck` and `npm test`, write the browser spec
  alongside the change, and run it once when the change is complete. When several
  changes are made in parallel, one runner checks the merged result once.
- In an agent environment, do not run Playwright via `npm run test:e2e` or `npm run
  check`: the nested preview server falls into the network sandbox and triggers an extra
  permission request. The direct `npm exec playwright test` prefix is already
  permanently allowed and needs no confirmation in new sessions.
- Playwright's own options — `--workers`, `--timeout`, `--list` — reach it only after a
  `--` separator: `npm exec -- playwright test e2e/net.spec.ts --workers 1`. Without the
  separator npm consumes them silently and the run proceeds with Playwright's defaults;
  the spec paths pass through either way.
- If more than one run is happening in the same working tree, set your own `E2E_PORT`,
  `E2E_BUILD_DIR`, and `E2E_OUTPUT_DIR` — otherwise the runs will overwrite each other's
  build and silently check someone else's bundle: `E2E_PORT=4207
  E2E_BUILD_DIR=dist-e2e-name E2E_OUTPUT_DIR=test-results-name npm exec playwright test
  [paths]`. Without these variables everything is as before: port 4173, the `dist`
  directory, artifacts in `test-results`.
- The browser suite runs whole spec files side by side, but only where a graphics card
  draws the scene (a `/dev/dri` render node); without one it falls back to a single
  browser, because software WebGL alone occupies about four cores. The run says which of
  the two it chose in its first line. `E2E_GPU=0` forces software drawing — that is how a
  failure seen in CI is reproduced locally — and `E2E_WORKERS` or `--workers` overrides the
  browser count. See `docs/testing/automation.md`.
- Before a release, run `npm run build`; a full regression run consists of `npm run
  typecheck`, `npm test`, `npm run build`, and `npm exec playwright test`.
- Do not record the test count or local browser paths in documentation: they depend on
  version and environment.
- For a one-off manual check of a specific scenario in the browser (not through the e2e
  suite), the dedicated Chromium from `playwright install` is usually not downloaded in
  the agent environment. Run `npm run dev`, then a one-off Playwright script with
  `chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })`
  from the project root (so `node_modules` resolves), take screenshots via
  `page.screenshot(...)`, and delete the temporary script after checking.
- The scene is drawn on the canvas asynchronously. Before a screenshot, wait for
  `page.waitForSelector('.viewport canvas')` rather than a fixed `waitForTimeout` —
  otherwise there is a risk of screenshotting an empty frame before the first render.
- Check properties by sweeping the space, not by example, wherever the defect lives in a
  parameter: in a continuum (camera angle, drag position) or in a range of values (any
  point on a surface, any number in an input). The model is
  `src/geometry/invariants.test.ts`: a grid of viewing directions and a grid of surface
  points instead of one lucky case. Three drawing and round-solid-click defects survived
  to manual testing precisely because the tests only confirmed the examples I had
  picked.
- Check, as a whole and in a separate test (`e2e/board.spec.ts`), the state in which the
  user sees the board for the first time and after a reload. A test of an individual
  feature never reaches this state: it creates whatever it needs itself, starting from
  "first select a task type."
- After a noticeable interface or geometry change, run the [teacher
  walkthrough](docs/testing/teacher-walkthrough.md) — a walk through the board through a
  teacher's eyes, with screenshots. An assertion in a test sees only what its author
  decided to check; a drawing that "looks crooked" or a button that "isn't where it
  should be" is visible only to the eye.
- Never add `waitForTimeout` to `e2e/`: CI fails the build when one appears. Wait for
  what the sleep would have stood for — the animation frames the scene answers in
  (`nextFrames`), an assertion that retries itself, or `expect.poll` over the state that
  has to change. A sleep is calibrated to the machine that wrote it and turns into a race
  on any slower one.
