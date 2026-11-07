# Sketch and notes

The two drawings that sit outside the exact model: the persistent Sketch page and the temporary notes over the live scene. Code: `src/model/sketch.ts`, `src/ui/sketch/`, `src/ui/sceneInk.ts`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## Sketch: a schematic drawing outside the exact model

A problem book often illustrates a statement with a schematic drawing: loose points and
segments, a "plane" drawn as a lettered cloud, hatching for what lies behind a body, equality
ticks and parallelism arrows. The reference does not fix one body, so this is not a template.
The centre column's fourth tab, "Sketch" (`CenterView: 'sketch'`), is a flat, non-rotating page
for such a drawing (`src/ui/sketch/SketchPanel.tsx`, `SketchArtwork.tsx`, `SketchInspector.tsx` with one component per object kind in `inspector/`; the
pure logic is split into `sketch*.ts` modules so node tests can reach it). It also works in a
document with no figure at all — the only page that does — and then the "figure alongside"
pairing is not offered.

**Boundary with the exact model.** The sketch proves and measures nothing, and is visibly not a
computed model: a pencil palette, italic captions, a hand-drawn cloud outline that is
deterministic, never random. The boundary is structural: `src/model/sketch.ts` imports nothing
from `scene`, `solve` or `geometry`, there is no road from a sketch to the solver, to
`StatementReference` or to coordinate export, and `SketchSelection` is a type separate from
`SceneObjectSelection` so a forgotten `case` cannot connect them. Coordinates are plain
`number` (the sketch has no algebra), and sketch point names live in their own namespace,
restarting from «A», so a schematic point never reads as a real vertex.

**What the model asserts.** Everything the sketch states is an authored claim, not a measurement:
an angle `square` means "we take it to be right", equality ticks assert equality, and
`occludedBy` / `perpendicularTo` explicitly link a line to named plane clouds instead of being
inferred from overlap (a line lying in a plane stays solid). A cloud's own outline is never
partly dashed: the model stores line-to-plane hiding, not a depth order of planes and bodies,
and must not imply one. `accent` is a single flag meaning "this is being discussed", not a
palette. Strokes, circles/ellipses, angle marks and areas are independent objects; deleting a
point takes dependants along one layer, and a point created as the end of a line carries
`origin: 'line'` and goes with the line unless another line holds it.

**Persistence.** `Sketch` lives in `Scene`, so undo, autosave and sharing need no separate code;
`PresentationState` is excluded from history and would not do. The decoder in `src/app/sketchParser.ts`
replaces a corrupted sketch with an empty one and a warning (the rule of D-012, because nothing else
depends on the sketch field). Optional ids are allocated in two passes (reserve all
explicit ids first) so a generated id cannot take a later authored one. A new persisted field
bumps the document version even when the migration is an identity, so an older client refuses
the newer lesson instead of erasing fields on save (D-076). Label placement is stored in sketch
units, normalized to three decimals at the parser boundary.

**Isolation from the task.** Sketch actions neither reset nor stale a computed solution, because
the question scene (`src/app/questionScene.ts`) is an explicit projection of the fields the solver
reads, not a clone minus exceptions; presentation-only fields can never invalidate an exact
answer.

**Tools and aids.** `InteractionMode` gains sketch-only modes (pan, select, point, line, cloud,
pencil, circle, angle mark, area, text, relation picks) that catch nothing on the exact scene.
Each tool has exactly one name; "Pan" is the tool the page opens with. Construction aids resolve
the pointer in a fixed priority in `src/ui/sketch/sketchSnap.ts` — an existing point (reused, never
twinned), a circle feature, alignment with other points and locked directions, then the grid —
and any rule that resolves exactly onto an existing point reuses it. "Snap to directions" and
"Snap to grid" are separate switches because a sketch coordinate is a plain number with no
algebra to protect, so the grid is only a look. The grid is real geometry whose cell is a ladder
of powers of two around the scene's coordinate step, chosen from the frame, and it takes no part
in the fit measurement. A preview is shown wherever a press would act, and on a board, where
there is no hover, the preview lives inside one press-to-release; a mouse, previewing on hover,
keeps the 3D scene's rule instead — a click places, a drag moves the sheet. The frame is fixed and refits
only on an explicit "fit" (reframing on every edit would make the drawing jitter under the
finger); zoom is bounded by one factor function shared by wheel, pinch and buttons. Picking in `sketchHits.ts` keeps a point easy to grab (its dot within the pick radius, the letter the pointer is on), but the padded area around a name yields to a nearer line, stroke or circle by real distance, so the middle of a short line selects the line.

**Presets.** `src/model/sketchPresets.ts` holds six ready-made schematics built with the ordinary
sketch operations. Inserting one replaces the whole sketch (no merge policy) in one undo step,
confirming first when the sketch is not empty. Equal and parallel marks appear only where the
preset's own statement names the relation.

**Pairing with the figure.** In the pair, one tool serves both drawings, and an explicit
"Sketch / Construction" switch (`sketchFocus`, workspace state outside history, reset on leaving
the tab or reopening) decides whose left column and rail are shown — never an automatic hookup
keyed to the click position, which would be an unexpected active area. Emptying the figure
("Empty scene" in the template list is the one door into a figureless document) removes a
statement reference to the figure itself in the same step, leaving the teacher's wording
untouched, and the loss is named in the usual confirmation.

## Temporary notes over the live scene

"Annotations" in the drawing header opens a temporary notes session (ordinary preparation and the
solution walkthrough). Notes are screen-space ink over the live scene, not part of the model:
they never enter `Scene`, `PresentationState`, history, drafts, exports or shares, are fixed to
one uniform 2D frame established when notes open (camera, representation and geometry changes
do not move them), and disappear on a new task or reload. While editing, only the note stage
takes input; "Back to figure" makes the overlay passive and pointer-transparent so scene
picking, camera gestures, shortcuts and dialogs keep their ownership; placed text is transparent by default, with a session-wide background toggle that preserves the open editor. The session is workspace
state above the conditionally mounted `ScenePanel`; replacing the document starts a fresh one.
`src/ui/sceneInk.ts` keeps the item/history types, frame fitting and eraser arithmetic independent
of the document. The persistent Sketch page is the route for schematics that belong to a lesson.
