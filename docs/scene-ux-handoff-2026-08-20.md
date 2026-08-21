# Scene UX work: final handoff

Date: 2026-08-20  
Branch: `feat/contextual-ui-redesign`  
State: all changes remain uncommitted in the working tree.

This document supersedes the 2026-08-19 handoff for features F11–F14 and the two deferred UX defects. The current code and tests are the source of truth; the historical audit is useful only for intent.

## Completed scope

### F11 — object visibility

- Construction visibility is a document property and therefore survives local saves, exported files, and shared copies. It is undoable.
- `src/app/visibility.ts` is the shared visibility rule for the scene, net, projection, picking, hover, and task cues.
- Hidden objects do not remain interactive. A task reference may deliberately reveal its object so a solution cue never points to empty space.
- The catalogue can restore one object, and the background menu can restore all hidden objects.
- Persistence accepts only `hidden?: true`; old documents migrate without changing their visible result.
- Visibility-only undo and redo preserve an already computed solution.
- Decision D-055 records the document-level semantics.

### F12 — selecting two objects and creating a task

- Ctrl/Cmd-click builds an ordered transient selection of at most two objects.
- A visible second-object action provides the same route on an interactive board without a keyboard.
- Two lines create an angle task; a point and a face create a distance task. Unsupported pairs explain what is supported.
- Task kind, slots, and linked statement change in one reducer action and one undo step, using the shared task-replacement confirmation.
- Both selected objects are highlighted in the scene, net, and projection. Delete does not guess which member of a pair to remove.

### F13 — repeat the last construction

- Repeatable construction metadata lives with `ObjectAction`; style, removal, visibility, and camera actions do not become repeat candidates.
- The first context-menu entry repeats the latest applicable construction on the current target using a freshly resolved ordinary action.
- The remembered construction is transient: it is not stored in documents or snapshots and resets when a different document opens.

### F14 — contextual status under the drawing

- `src/app/contextStatus.ts` derives neutral selection guidance from selection semantics and explicit `ObjectAction.nextStep` metadata.
- Guidance advances after construction, names objects with correct Russian grammar, describes a pending segment, and gives a direct or unsupported-pair message.
- Error, capture, warning, active-tool, and active-slot priorities remain explicit. Template input errors stay visible after the figure drawer closes.

### Deferred UX defects

- The net labels each visible teacher-drawn surface segment with the shared exact length, once per semantic source even when unfolding creates seam copies. This also covers developable round-solid pieces.
- Hiding a surface endpoint marker no longer removes the visible dependent segment from a round-solid net; hiding the body still removes that body sheet.
- In presentation mode, an open task drawer no longer covers camera, fit, or flat-drawing controls. The stage, canvas, camera, and projected labels do not refit or move.

### Defects found by the final teacher walkthrough

- Replacing the sole cylinder with a cone or sphere now reselects the new sole body for the existing body task and rebuilds the linked statement. The rule still refuses ambiguous scenes.
- A rejected template value now appears in the fixed central status even after the figure drawer closes; errors in the already rendered scene retain higher priority.

### Task tab: the statement and the task data are one state (D-061)

- A task-field placeholder in the statement is the field itself. Clicking it arms the field
  for the drawing and opens a list restricted to what the field accepts; the choice fills
  the field through the same actions a click on the drawing sends. A placeholder is never
  replaced by a static reference.
- Its cross reads the field's value: a partly or fully filled field is cleared and keeps its
  place in the text; only an empty field offers to stop being named there, behind a
  confirmation that says the field stays in the task data.
- The row in «Данные задачи» behaves identically — click arms, cross clears — and it remains
  the only data surface in plain-text statement mode.
- A field the statement does not name is reported in its row and in a callout under the
  statement, and `mention-task-field` brings the placeholder back in one undo step. Naming
  the chosen object directly («Дан цилиндр OO₁ … плоскостью MNK») counts as naming the field.
- `src/app/slotFill.ts` is the one acceptance-and-filling rule shared by the drawing click,
  the object menu, and the placeholder list; `src/app/statementTokens.ts` owns the cross rule
  and the «named by the statement» question.

## Acceptance state

The final tree passed, after the last two fixes:

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm exec -- playwright test`, as one uninterrupted run without retries
- `git diff --check`
- the repository check that forbids `waitForTimeout` in `e2e/`

A nine-scenario teacher walkthrough also covered cube construction and solution, a regular pyramid and net, round solids, an inscribed sphere, linked statements, the same construction on all three drawings, mouse-only presentation, save/share, and dependency deletion with local undo. The local evidence is in `walkthrough/report.md` and `walkthrough/screenshots/`; `walkthrough/` is intentionally ignored by Git.

## Product follow-ups, not unfinished implementation

These observations were discovered during the walkthrough but were not part of F11–F14. Do not implement them without a product choice:

1. A regular-pyramid lesson has no named `апофема` or `высота пирамиды` construction. Today the teacher composes them from the base centre, an edge midpoint, and ordinary segments, then uses the generic section task. A product decision is needed on semantic constructions, a library fixture, or both.
2. A teacher-drawn surface segment can project exactly onto a topology edge and become hard to distinguish. The geometry is correct and the object remains selectable; any stronger visual hierarchy needs an explicit design choice.
3. There is no one-click bottom camera preset. Bottom inspection works by rotation; adding another permanent camera control needs a scope decision.
4. Fresh browser contexts log one invisible, non-blocking 404, probably for a conventional root asset. Confirm the requested URL before adding an asset.

The visibility choice from D-055 is also worth explicit owner confirmation before the document format spreads widely: a recipient currently receives the author's hidden/shown preparation. Changing this to personal workspace state would require revisiting persistence, sharing, export, and undo together.

## How to continue safely in another session

1. Read `AGENTS.md`, `docs/architecture.md`, and `docs/decisions.md` before changing the tree.
2. Preserve the current dirty working tree. Do not reset or discard files: it contains the whole contextual-UI redesign, not isolated F11–F14 patches.
3. Review this handoff and the teacher report, then ask the owner which product follow-up, if any, should enter scope.
4. If the goal is release preparation rather than more product work, review the complete diff and split or commit it only with the owner's explicit commit strategy.
5. After any further logic change, repeat the mandatory release checks above and the relevant teacher walkthrough scenarios.

No commit was created during this work.
