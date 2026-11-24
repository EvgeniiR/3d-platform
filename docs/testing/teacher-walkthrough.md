# Teacher walkthrough

This walkthrough is a manual product review, not another end-to-end test suite. Its purpose
is to catch problems that assertions rarely describe well: a drawing that looks wrong, a
control that is difficult to discover, a lesson flow that becomes awkward, or text that
does not match what a teacher sees.

Use it after a visible UI or geometry change. Run the affected journeys during development
and the complete set before a release. Keep automation deterministic, but judge every
required screenshot with a human eye.

## Review perspective

Act as a secondary-school mathematics teacher preparing and presenting a solid-geometry
lesson in the selected interface language. Record that language in the report. Use the
product's visible controls and terminology. Do not inspect the
implementation until the user journey and its observations have been recorded; knowing how
the feature was intended to work must not influence the first review.

The primary workflow is lesson preparation on a desktop computer with a mouse and keyboard.
The secondary workflow is presenting the prepared lesson on an interactive whiteboard with
touch, no hover, and no physical keyboard.

## Display profiles

Playwright sizes are CSS viewport sizes, not monitor model names. Device scale factor turns
them into physical screenshot pixels. Record the viewport, scale factor, pointer type,
browser zoom, and resulting screenshot size in the report.

| Profile | CSS viewport | Scale factor | Input | Use |
| --- | ---: | ---: | --- | --- |
| Desktop | 1920 × 1080 | 1 | mouse and keyboard | All lesson-preparation journeys |
| 4K board | 1920 × 1080 | 2 | touch, coarse pointer, no hover | Classroom journey and required touch checks |
| Wide desktop | 2560 × 1440 | 1 | mouse and keyboard | Optional check after broad layout changes |

The 4K board profile represents a 3840 × 2160 display at 200% scaling. It deliberately has
the same CSS workspace as Full HD: larger physical pixels improve legibility and touch
accuracy without pretending that a 4K panel exposes four times as much interface.

Do not use 1366 × 768 or another legacy size as the baseline walkthrough. Narrow sizes are
useful breakpoint stress cases and belong in `e2e/layout.spec.ts`; they do not represent the
primary teacher workstation. If a change specifically affects the compact shell, run the
relevant automated layout tests and add a targeted manual check without replacing the
profiles above.

Use 100% browser zoom in every profile. Do not resize the viewport during a journey unless
responsive resizing is itself the subject of the review.

## Choosing scope

Always run journey 1 for a substantial workspace change and journey 5 for a substantial
walkthrough or touch change. Add the rows that match the affected area. Run all journeys
for a release walkthrough or a broad redesign.

| Change area | Required journeys |
| --- | --- |
| Shell, navigation, selection, or contextual actions | 1, 4, 5 |
| Polyhedron geometry, construction, or solver cues | 1, 2, 4 |
| Round-solid geometry, visibility, or picking | 3, 4, 5 |
| Net, projection, labels, or camera framing | 2, 3, 4, 5 |
| Statement or task workflow | 1, 4, 5 |
| Proof, construction, or polyhedron-on-points tasks | 8 |
| Method block, route choice, school solutions, solution walkthrough, step remote | 9 |
| Marks, planes beside a body, point playback, vector constructions, frustums, oblique sections, similar parts, pouring, Euler counts, teacher's solution | 10 |
| Persistence, history, import, or sharing | 5 |
| Validation, deletion, or recovery | 6 |
| Release or broad redesign | 1–10 |

If a journey is skipped, list it as out of scope in the report. Do not mark an unrun journey
as passed.

## Run preparation

1. Read `README.md`, `docs/architecture.md`, and `docs/adr.md` to learn the current
   product promises and intentional limitations.
2. Run the relevant automated checks before the walkthrough. A manual review is not useful
   evidence for a known failing build.
3. Review a production build through a local preview for a release walkthrough. A focused
   development walkthrough may use the development server when faster feedback matters.
4. Create a fresh browser context for each journey. Use a unique temporary output directory
   under `.runs/walkthrough/<date>-<scope>/`.
5. Wait for `.viewport canvas` to be visible and then for the state the next action depends
   on. Never use fixed sleeps. When rendering must settle, wait for animation frames.
6. Before reloading or opening another document, wait until the visible autosave indicator
   leaves its saving state and reaches the applicable durable state.
7. Capture browser console errors and unhandled page errors throughout the run.

Automation may open the page, perform visible pointer/keyboard actions, wait for observable
state, and take screenshots. It must not seed application state through internal APIs,
dispatch hidden store actions, edit IndexedDB directly, or select UI options with DOM
evaluation. Those shortcuts prove that the model can reach a state, not that a teacher can.

Coordinates are acceptable for clicking or dragging geometry on a canvas. Record what the
teacher was trying to hit, and prefer stable positions relative to the canvas rather than
absolute screen pixels.

## Evidence rules

For every journey:

- start from the initial page in a fresh browser context;
- perform the journey through visible UI;
- reload once after meaningful work exists and verify the whole resumed state;
- capture only the named core checkpoints below;
- add screenshots when an unexpected state or finding needs evidence, not for every
  successful intermediate action;
- inspect every screenshot at its native dimensions with an image viewer;
- record whether the journey passed, passed with findings, failed, or was not run.

A screenshot is evidence only after it has been inspected. Do not infer visual quality from
DOM assertions or image creation alone. Inspect the whole frame first, then crop or zoom into
labels, controls, and geometry when necessary.

The desktop journeys may use the keyboard for realistic text entry and common shortcuts.
Journey 5 must use only visible touch-accessible controls after the prepared lesson opens.
No keyboard shortcut, hover-only affordance, or programmatic selection may be part of that
classroom path.

## Journeys

### 1. Prepare and solve a cube lesson

Goal: validate first orientation and the main end-to-end preparation workflow.

1. Open the clean page and, without opening help first, identify how to edit the figure,
   build on it, create a task, and start the solution walkthrough.
2. On the default cube, place two auxiliary points on faces and draw two non-coincident
   segments whose supporting lines form a clear angle.
3. Select the two lines through the visible two-object workflow and create the angle task.
4. Confirm that the linked statement names the same lines as the task data and drawing.
5. Open the solution walkthrough, reveal one step, and inspect its labels and cues on the figure.
6. Reload the page. Verify that the construction, task, statement, and prepared display
   settings survive; matching saved step and answer disclosure return after fresh proof validation.
7. Reveal all steps and the answer.

Core screenshots: clean start; complete solution after reload.

Look especially for discoverability, accidental modes on first load, lines that merge with
topology, conflicting labels, and a mismatch between statement fields and selected objects.

### 2. Build a regular-pyramid explanation

Goal: exercise semantic constructions, exact measurements, a section, and a large net.

1. Replace the cube with a regular square pyramid and choose dimensions that keep exact
   values readable.
2. Construct the base centre, an edge midpoint, the pyramid height, and a slant height (apothem) using the
   product's available mathematical actions.
3. Prepare and solve a representative section task that uses those constructions.
4. Open the net beside the figure, then on its own. Use fit and inspect cut/fold grammar,
   exact labels, duplicated seam content, and use of available space.
5. Reload with the net selected and verify the resumed preparation state.

Core screenshots: pyramid construction; split figure and fitted net after reload.

Treat a mathematically possible but undiscoverable construction as a UX finding. Treat an
unsupported operation that explains its limit accurately as expected behaviour, not a bug.

### 3. Teach with round solids

Goal: review the three supported round solids and their outlines across meaningful views.

1. Create a cylinder, construct its axis and axial section, and solve an exact volume or
   surface-area task.
2. Inspect the cylinder in isometric, front, side, top, and one freely rotated near-axial
   view. Check base arcs, generators, hidden lines, labels, and caps.
3. Replace it with a cone and repeat the standard views plus one free orbit. Verify the base,
   apex, and axial construction remain legible.
4. Replace it with a sphere. Inspect isometric, top, side, and one freely rotated view.
   Check the silhouette, equator, hidden half, and characteristic points.
5. Reload during one prepared solid task and verify that the body target, linked statement,
   construction, and task remain coherent.

Core screenshots: cylinder solution; the most revealing cone or sphere view after reload.

This is a purposeful visual sample, not proof over all camera angles. The geometry property
tests own the direction grid; this journey judges whether representative textbook views are
readable to a teacher.

### 4. Keep one lesson coherent across representations

Goal: verify that the document tells the same mathematical story in 3D, the net, the
orthographic drawing, and the linked statement.

1. Prepare a polyhedron with a face point, a face circle, and a teacher-drawn surface
   segment that is visible in all supported representations.
2. Build a linked statement containing a figure reference, object references, a parameter,
   and every task field. Fill one field from the drawing and another from the object's
   visible contextual action.
3. Compare selection, focus, names, visibility, and exact segment length in the scene, net,
   and projection.
4. Hide one auxiliary construction and verify that it stops drawing and picking everywhere,
   remains discoverable in the catalogue, and can be restored.
5. Reload and repeat the three-representation comparison.

Core screenshots: the selected construction in the scene; the same construction in one
flat representation after reload.

### 5. Save, share, and present a prepared lesson on the classroom board

Goal: validate the lesson lifecycle and the real transition from desktop authoring to
touch-only teaching.

Prepare a solved lesson with a flat drawing in the Desktop profile.

1. Save the lesson under a distinctive name, continue editing while save feedback is
   visible, and verify after reload that no later edit was lost.
2. Create an available share or export form and read its ownership/copy explanation before
   accepting. Use that visible route to open the prepared lesson in a fresh 4K board
   context. If the build intentionally has no cloud client, use the embedded or file route
   that the UI offers.
3. From this point onward, use touch/coarse-pointer actions only. Confirm that the initial
   board view has no unexpected authoring tool or data-capture mode; saved disclosure appears
   only after current-source and selected-proof validation (D-016, D-024).
4. Open “Solution walkthrough” in the Problem tab if it has not restored. The Solution tab must show the card
   beside the drawing; a fresh solve or changed
   method starts with the answer and steps hidden.
5. Switch between the figure and the prepared flat drawing, use fit and the “View” list, and
   rotate or pan the drawing by touch.
6. Reveal the answer step by step on the card, then visit Construction: its fixed context and the
   drawing remote retain the current step, while the camera and drawing controls stay reachable.
   Return to Solution at the same step and reading position.
7. Draw an auxiliary segment during the walkthrough: the step and chosen answer disclosure must stay,
   and the card must say in words what was added. Return the drawing to the start of the
   walkthrough, undo that from the strip, and leave with the segment on the drawing: decide
   “Keep” or “Remove”.
8. Open an object menu by long press, dismiss it safely, and verify that the same important
   action also has a visible non-context-menu route.
9. Reload, reopen the lesson, and verify that preparation and valid proof-bound saved disclosure
   survive, while transient tools and the old offer to remove what was built do not.

Core screenshots: the prepared desktop lesson at the share/export handoff; the board with the
card at a revealed step; Construction with its step context and remote; board state
after exiting and reloading. Inspect touch-target spacing as well as the drawing.

### 6. Recover from mistakes

Goal: judge whether invalid and destructive actions are understandable and reversible.

Perform each probe from a known good lesson, restoring it before the next probe:

1. Move a vertex inside the convex hull and find the warning and the named affected vertex.
2. Enter an invalid size, including one syntactic error and one non-positive value. Verify
   that the last valid figure remains usable and that the error stays visible after closing
   its editor.
3. Start an unfinished segment or object-capture flow, cancel it with the visible route, and
   confirm that the unfinished construction clears without changing settled objects; cancelling a
   segment keeps the Segment tool active if it was chosen on the rail. Choose Select to return to
   neutral selection.
4. Delete a point on which a segment and a body or another construction depend. Read the
   confirmation before accepting, verify every named dependency, and restore the deletion
   using the local visible Undo action.
5. Reload after recovery and confirm that the restored coherent lesson is what persists.

Core screenshots: one representative invalid or destructive state; the coherent restored
state after Undo and reload.

### 7. Build sections by parallelism

Goal: judge whether a plane given by parallelism is buildable from the drawing and from the
form, named the way a teacher says it, and solvable.

1. On a triangular pyramid, build the section through two points parallel to an edge: start
   from a point, name the second point and the line on the drawing (textbook §7, example 2).
2. On a quadrilateral pyramid, build the section through a point parallel to two lines
   (§9, exercise 2c), once from the drawing and once from the “Section” form with “How is
   the plane defined?”. Build one through a point parallel to a face from the form.
3. On a tetrahedron ABCD, mark the midpoints N of BD and M of BC, draw the medians AN and DM
   of the adjacent faces ABD and BCD (skew lines; §10, example 1), select both and build the
   pair of parallel sections through them in one press; undo removes both at once. On a cube
   the same step works with two skew face diagonals, for example AC and A₁B. Two opposite
   edges of a tetrahedron do not suit this step: the pair of planes through them only touches
   the figure, and the refusal in words is the correct outcome — check it once beside the
   step.
4. In the inspector of a parallel section, press “Find the area of this section” and solve.
5. Repeat step 1 on the classroom board profile without the keyboard.

Look for: the names (“section through K and L ∥ SC”) in the list, the inspector and the task
chip; the inspector column at 1366×768 — the new actions must not push “Construct vertices and
sides” off the first screen of the inspector; every target at least 40 px; a plane that
misses the figure or only touches it refused in words before the press.

Core screenshots: the “Section” form in each mode; the inspector of a parallel section; the
request in the status strip during a three-object action (under the drawing, over no vertex, 40 px buttons).

### 8. Solve proof, construction, and polyhedron tasks from “Supplement 1”

Goal: judge whether a task of each new kind reads, solves and reveals the way a teacher
expects, by every method it offers, from the task book to the answer.

1. From “Supplement 1” open a proof (a line and a plane, or three segments meeting in one
   point), a construction (“Construct … in the drawing”) and a polyhedron on chosen points
   (its kind, then its volume).
2. Solve each by every method the task offers; compare the certificate under the words.
3. Reveal the steps and the answer of each; open “Construct … in the drawing” for the
   construction and check that the sections and traces appear on the figure.
4. On the polyhedron task, look at its edges inside the cube (solid in front, dashed behind) and at its name in the list.
5. Repeat one task of each kind on the classroom board profile without the keyboard.

Look for: the words above the formula (the verdict, the ratios, the kind) at 1366×768 and
1920×1080, and that they do not repeat the statement's claim as a given; the “Construct …
in the drawing” press and the trace steps; the polyhedron's edges drawn inside the figure; the
whole flow from the task book to the revealed answer without the keyboard.

Core screenshots: the answer of a proof with its words; a construction on the drawing; the
polyhedron on chosen points with its answer.

### 9. Choose a route and present a solution

Goal: judge authoring method rows, the compact Solution chooser, trace construction choices and
their subsequent calculation, by mouse and then on the classroom board.

1. Open “Cube: area of a section through C₁ and M parallel to BD₁” from “Supplement 1”, choose the
   trace method and open its solution walkthrough. The method line names the method and the route;
   the method control opens its choices, and “Other ways with this method” reveals the alternative route list.
2. Go through the offered routes: the traces through diagonal sections BCD₁A₁, ABC₁D₁ and BDD₁B₁.
   Reveal all steps of each and read the drawing against the words: every trace and the prolonged
   edges must lie wholly inside the frame. Check the continuation label against the calculation
   after the construction; this task continues with coordinates.
3. Open a task with an equation (a segment between two medians parallel to CM) and read the
   step that sets the unknown.
4. In Solution, step back and hide the answer; visit Construction and drive the steps from the strip's remote while its fixed context retains the current step.
5. Return through “Open solution” at the same step and leave with “Back to the problem”.
6. Turn a face to the front with “Make this the front face” and switch on the parallel
   projection from “View” → “More settings”.
7. Repeat steps 4–5 on the classroom board profile with touch only, then switch to the dark
   theme and look at one step and one context menu.

Look for: the first view of a prism or tetrahedron (no face seen edge-on); the frame keeping
every far construction inside; Solution standing beside the drawing at 1366; the
caption clear of vertices at 1366 and 1920 (the automatic frame reserves a band for it).

Core screenshots: the diagonal-section route at its trace step; the walkthrough card on the board.

### 10. Demonstrate by hand and present your own solution

Goal: judge whether a teacher can mark, move and explain a problem by hand, without a solvable
question, by mouse and then on the classroom board.

1. On a cube, mark two equal edges, a pair of parallel edges and a right angle at a vertex from the
   lines and the vertex. Try a false claim (two edges of different length) and read the refusal.
   Then move a vertex of a pyramid under a mark so that it turns false: the mark stays in the list
   with its reason and is not drawn.
2. Beside the cube draw a plane through three points and compare it with a section through the
   same points; check that a press on the cube selects the cube. At a point of a sphere draw the
   tangent plane.
3. Draw a line with an arrow, turn on “Vector”, and build the sum with a second vector.
4. Put a point on a line, press “Move along the line”, play it with a trace on, and watch a plane
   through the line and that point turn about the line. Close the bar and check the point returns.
5. In “Problem”, write a teacher's solution of two steps with a formula and an answer, show it, and
   check the card says the platform did not check it and the answer opens only on request. Reload
   and check that the reveal starts again.
6. Add a regular frustum of a pyramid from “Template” (the template list stands at the top of the
   figure editor) and a frustum of a cone as a solid. Cut a cylinder and a cone by an oblique plane:
   the true curve is drawn, no area is offered, and the net says it does not show the section.
7. On a cone cut parallel to the base, build the cut-off solid, move the plane with the slider and
   open the similarity readout (k, k², k³). Pour to a level into a cone, then into a pyramid: the
   cone's and the pyramid's water both follow the slider (on the section and on the water), which runs upward to
   the right, and pressing the button again at the same level changes nothing.
8. In “Show dimensions” of a figure read V, E, F (В, Р, Г in the Russian interface) and V − E + F = 2. Choose the four vertices of a
   tetrahedron, complete it to a parallelepiped, undo in one step, and try four coplanar points; the figure card of a
   tetrahedron offers no completion.
9. Repeat steps 1, 4 and 5 on the classroom board profile with touch only.

Look for: every target at least 40 px; the refusal and the stale mark readable in words; no plane
window swallowing a press meant for the body; the card's teacher label; the refusal for an oblique section and for coplanar points in words.

Core screenshots: a cube with marks; a plane beside a body; the playback bar with a trace; the
teacher's solution card.

### 11. Show a presentation to the class

Goal: judge whether a teacher can find a presentation, play it at the board by touch and leave it
for the workspace without losing the lesson in progress.

1. With a named lesson open, find the presentation through the library and open it. Confirm that
   it stands in a new tab and that the lesson is untouched in the first one.
2. Play three steps with Next alone, then go back one. Each press must have an evident result, and
   nothing must need a hover or a keyboard. At the three steps that wait for the class, the question
   stands with the world still and no answer in the frame; the button reads Check, and its press plays the demonstration.
3. At the step of the angle take the sun by hand, by mouse and then by touch: the disc stays under
   the hand, a small movement moves the shadow gently, and the words change only where it stops.
4. Switch the room and the graphics; the place in the show is kept. In a lesson with selectable parts,
   read the lesson guide and open a later part at its question.
5. Reach the last step and open the workspace. Read the question about the lesson in progress as a
   teacher would, keep it once and accept once, and find it under recent replacements.

## Optional wide-desktop check

Use the Wide desktop profile only after a broad layout change or when a finding appears to
depend on available width. Open any dense state reachable through visible UI and compare it
with the Desktop profile. Capture at most one or two screenshots when the comparison is
informative; do not recreate exact states from earlier journeys merely to complete a sweep.

## Findings

Classify an observation by user impact:

- **Blocker:** the lesson cannot be prepared, presented, saved, or recovered, or the
  platform returns plausible but incorrect mathematics.
- **Hinders:** the goal is achievable only through an obscure route, repeated recovery, or
  a workaround a typical teacher would not discover.
- **Annoys:** the flow works, but visual quality, wording, layout, or unnecessary effort
  reduces confidence.
- **Expected limitation:** behaviour matches an explicit product boundary and explains it
  clearly. Record it only when it materially affected the journey.

For each finding record: journey and profile; starting state; exact visible actions;
expected and observed behaviour; impact; screenshot or console evidence; and whether it
reproduces after reload. Keep observation separate from diagnosis. Implementation analysis
may be added later during triage and must be labelled as a hypothesis until verified.

Also record strengths that should be preserved when they are specific enough to guide a
future change, such as a clear exact answer, stable camera framing, or a particularly useful
recovery explanation. Do not praise generic success.

## Output and cleanup

Store temporary evidence under:

```text
.runs/walkthrough/<date>-<scope>/
  report.md
  screenshots/
  scripts/
  logs/
```

`.runs/` is intentionally ignored by Git. The report must contain:

1. scope, build or revision, browser, and display/input profiles;
2. an outcome and the three to seven most important findings;
3. one result row for every journey, including those not run;
4. the full findings with linked evidence;
5. specific strengths to preserve;
6. console/page errors and infrastructure limitations;
7. automated checks run before or after the walkthrough.

Stop the preview server and browser processes when finished. Remove one-off scripts and
redundant images after the report links the retained evidence. Do not commit the report or
screenshots unless the user explicitly asks to preserve a particular review in the
repository.
