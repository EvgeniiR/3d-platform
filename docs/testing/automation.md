# Automated testing rules

Automated checks must assert product behaviour without encoding the machine or a
hand-picked example into the result. The suite expresses this rule through its mechanics,
not through comments that excuse nondeterminism.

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
ended up, wait for `cameraSettled`; where it is only that the scene answered at all,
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
