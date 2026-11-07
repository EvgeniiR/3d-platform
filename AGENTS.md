# Rules for working on this project

Before making changes, read [the architecture](docs/architecture.md) (the module map, the data flow,
the shared invariants and the table of areas) and the area file under `docs/architecture/` for the
code you touch. Then read the entries of [the decision record](docs/adr.md) that the code and those
files cite: `grep -n 'D-0' <files>` finds the numbers, `grep -n '^## D-' docs/adr.md` the entries.
The record is the project's ADR: the stable choices that would otherwise look like unfinished
implementation, each entry keeping the choice, its reason, and the cost accepted for it. D-numbers
are permanent identities — the code refers to them, and a retired number stays reserved and is never
reused. The file's own admission test (at the top of the record) decides what may be added, and most
feature work adds nothing to it: current behavior belongs in the architecture documents, server
structure in the backend one. The README
describes the product for the user and is not a complete internal specification. For tasks
involving account sign-in, cloud saves, and hosting, read [the backend](docs/backend.md) —
its design, environment, and file map; request shapes and response codes are in
[the contract](docs/backend-api.md). For solver work, also read
[the solver state and direction](docs/solver-direction.md): the measured behaviour of the geometric
method and the direction committed for making it general.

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
  problems on closed convex polyhedra. It also covers the introductory lesson on the rectangular
  coordinate system in space, in a scene without a polyhedron, where planes, lines and points in space
  are in scope too.
- Presentations are in scope as authored explanations of an idea, played by the teacher,
  outside the exact model and the lesson document (D-105). They begin with solid geometry; a
  topic beyond it needs a product decision.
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

- Update a document when a change makes it inaccurate or leaves a reader without what they
  need; change only the affected ones. An ordinary bug fix usually needs none: do not document
  the absence of a defect or a workaround for a fixed one, but correct what is now misleading.
- The README explains the product, its limits and how to run it; built-in help explains teacher
  workflows and recovery actions. Neither is a changelog or an inventory of internals.
- Documentation saves an agent's context, so it keeps what the code cannot say cheaply: which
  module owns which responsibility, the data flow, shared invariants, non-obvious constraints
  and their reasons. It leaves out what the code says better — how a function works, internal
  names (name files and modules; a name rots on refactor), lists mirroring the code, wording in
  `src/i18n/en.json`, descriptions of what does not exist, repeated explanations (link
  instead). Local details go beside the code, regression checks in tests, ADR entries must
  pass the admission test in `docs/adr.md`.
- Write the present tense, with no "was changed" or "used to" (git has the history); integrate
  new information into the existing description and remove obsolete text. A change adds at most
  a sentence to the document of its area; prefer a shorter edit of an existing sentence.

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

Browser-run mechanics, budgets and manual-check recipes: [automation.md](docs/testing/automation.md).

- After changing logic, run `npm run typecheck` and `npm test` (local contracts and backend
  integration). Iterate with `npm run test:related -- <changed files>` or `npm run test:fast`,
  plus affected regression or integration files. Recheck failures and affected contracts after
  fixes; do not repeat an entire successful verification sequence.
- Broad grids and whole-taskbook checks are manual: `npm run test:deep` retains the complete
  suite without thinning domains or weakening assertions. Do not run it automatically for
  every change. Runtime sampling is also explicit, through `playwright.performance.config.ts`.
- For Three.js, raycasting, touch, layout and user scenarios run the relevant specs with
  `npm exec -- playwright test e2e/x.spec.ts` (options go after the `--`; the cloud suite adds
  `-c playwright.cloud.config.ts`). Never `npm run test:e2e` or `npm run check` in an agent
  environment: the nested preview server triggers an extra permission request.
- The browser suite is expensive: write the spec with the change and run it once, when the change
  is complete. Runs in one working tree each need their own `E2E_RUN=name`.
- Never add `waitForTimeout` to `e2e/` (CI fails): wait for `nextFrames`, a retrying assertion or
  `expect.poll`.
- Sweep a defect that lives in a continuum or a range (camera angle, drag position, any point on a
  surface, any input number) as `src/geometry/invariants.regression.test.ts` does, not with one example. The
  first-open and after-reload state is checked as a whole in `e2e/board.spec.ts`.
- After a noticeable interface or geometry change run the
  [teacher walkthrough](docs/testing/teacher-walkthrough.md).
- The ordinary browser gate is `npm exec -- playwright test -c playwright.smoke.config.ts`,
  plus specs for the affected workflows. Full browser and cloud suites run explicitly when
  their scope is needed; cloud changes require the cloud suite. A browser run builds its own
  production bundle after the required typecheck, so do not build the same offline bundle
  separately just for verification.
- Do not record test counts or local browser paths in documentation.
