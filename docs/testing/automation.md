# Automated testing rules

Automated checks must assert product behaviour without encoding the machine or a
hand-picked example into the result. The suite expresses this rule through its mechanics,
not through comments that excuse nondeterminism.

## Wait for state, never elapsed time

A browser test waits for the state caused by an action: animation frames rendered by the
scene, a label becoming visible, or a draft reaching IndexedDB. A fixed sleep measures the
machine on which it was written, becoming wasted time on a fast machine and a race on a
slow one. CI rejects `waitForTimeout` anywhere under `e2e/`.

Machine-dependent layout input is varied deliberately. The narrow-layout check repeats
with increased letter spacing because word width belongs to the installed font, not to the
page. CI uses Playwright's downloaded Chromium rather than whichever browser happens to be
installed in the runner image.

Only the execution budget may vary by machine. Slow runners receive a larger per-test
timeout; wall-clock duration is reduced by sharding, not by shortening waits. A test rescued
by a retry still fails the build through `failOnFlakyTests`. Slow execution is useful
evidence: it exposes a different set of races, including persistence races that can be rare
on a development workstation.

A long scenario's local timeout is a minimum: it must preserve a larger budget supplied
by the runner configuration or command line. Use `Math.max(test.info().timeout, minimum)`
when extending an individual test so a local allowance cannot shorten the CI budget.
Independent gestures or camera families use separate parameterized tests, retaining every
probe while giving each scenario its own setup and execution budget.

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
- Workspace-state tests cover the whole first-visible state and the state after reload. A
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

## Manual review remains separate

Property tests prove the assertions above; they do not judge whether a drawing looks
awkward or a control sits in the wrong place. Use the
[teacher walkthrough](teacher-walkthrough.md) after visible geometry or interface changes,
and inspect every required screenshot at its native size.
