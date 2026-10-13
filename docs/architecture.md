# Platform architecture

This document records the current boundaries between the exact mathematical model,
numeric visualization, application state, and the interface. The reasons behind product
boundaries are collected separately in [adr.md](adr.md).

## Data flow

```text
Scene with exact definitions
  → resolveScene
  → convex figure analysis and validation
  → exact solvers and geometric predicates
  → numeric representation for Three.js, the net, and the projection
  → the interactive action returns to Scene as a relative definition
```

`Scene` stores not just coordinates but the meaning of additional points: a midpoint, a
ratio along a segment, a position on a face, or free coordinates. So changing the figure's
dimensions carries dependent points and constructions along with it, instead of turning
them into a set of approximate numbers.

## Supported geometry

The computational core works with closed convex polyhedra.

- The figure's faces are always built as the convex hull of its vertices, both for a
  template and for vertices entered by hand. The face list is not stored in the scene.
- A vertex that ends up inside the body, inside a face, or coincident with another vertex
  does not invalidate the figure: the surface is built from the rest, and the vertex
  itself is reported with a warning.
- What remains an error is anything that leaves no surface at all: an unreadable
  coordinate, fewer than four vertices, or all vertices lying in one plane or on one line.
- The analysis result determines the capabilities. Sections, the net, the projection, and
  hidden lines do not run on a surface whose correctness cannot be guaranteed.
- The hull's protective limit is 40 vertices.
- Faces recorded in an old document define nothing: on import they are checked against
  the hull, any mismatch goes into the remarks, and the figure is built from the vertices.

Templates cover regular bodies, a parallelepiped, a triangular prism, pyramids over a
parallelogram or triangle, a general tetrahedron, and a right prism over an isosceles
trapezoid. Their definitions follow mathematical givens rather than a second coordinate
editor: cube and cuboid diagonals, regular-base sides or circle radii, pyramid heights,
lateral edges, apothems and supported inclination angles, triangle sides, and tetrahedron
edges. Parallelogram bases accept two adjacent sides and the named diagonal AC as an
alternative to the included angle, including acute and obtuse configurations. The
trapezoid is specified by its two unequal bases and its height, leg or acute
angle at the longer base. General prisms and pyramids use a height or a lateral edge and a
named projection point; triangle projections include all vertices and side midpoints,
centroid, circumcentre, incentre and orthocentre. These names are exact constructions,
including when the projection lies outside the base.

`src/model/templates.ts` is the registry; `templatesRegular.ts`, `templatesGeneral.ts`,
`templatesTrapezoid.ts` and `templatesRound.ts` own their families' geometry.
`templateParams.ts` defines conditional fields and the shared `activeParams`/`statedParams`
selection. A mode is a stable choice code; every numeric key retains one mathematical
meaning. Only active givens enter the scene. Missing mode codes in an older document select
the original definition, and imported inactive fields are discarded with a path-specific
remark. `resolveTemplateDimensions` derives canonical lengths for reasoning without saving
them as extra givens. Coordinate and school explanations include the derivation before
using a length obtained from alternative data.

The supported base and inclination angles form closed lists with exact trigonometric
values (D-003). Three-side triangle and side-diagonal parallelogram definitions remove that angle-list restriction where the inverse
construction fits the exact radical field. Impossible or degenerate lengths and roots
outside that field produce different refusals (D-069); no numeric construction substitutes
for either. Inverse constructions cancel a common positive length scale before taking a
root, avoiding an unnecessary unsupported expression when the normalized shape is exact.
Eight-sided regular bases have exact side-based coordinates, but their circumradius need
not fit the field. Supported side-based constructions remain available independently of
that radius. Choices are not extra symbolic parameters (D-004); problem variants vary the
active stated lengths only. Vertex order remains the base ring followed by the upper ring
or apex, shared with the solvers that index it.

The current exact section workflow supports planes perpendicular to a cylinder or cone
axis and axial planes; every plane section of a sphere is circular. An unsupported
oblique conic section is refused rather than drawn with a substitute curve (D-069).
A section task has one selected target body and one answer. When the same plane also
intersects another body, the drawing includes that intersection as context instead of
hiding part of the geometry.

A plane section of the polyhedron is also an object of the scene in its own right, stored as
its cutting plane and recomputed from the current figure (D-092); see «Plane sections».

Polyhedron-plane intersection has an explicit exact dimension: point contact, segment
contact, or a polygon. Contacts have zero planar area and use point/segment drawing cues;
only polygons enter triangulation. The coordinate proof checks all vertex half-space
signs before identifying the contact. Its sign table names actual anchored dot products,
without a generic point variable that could collide with a scene name. No intersection is
a separate refusal. School
section proofs currently require a nondegenerate polygon and explain that limit for contacts.
Context intersections use the same classification, including when another body is the target.

A polyhedron on chosen points (`Scene.polyhedra`, `src/model/polyhedra.ts`) is a second polyhedral
body beside the figure — “polyhedron with vertices at the centres of the cube's faces”. It is
stored as the
point ids it is spanned by, in the order the teacher named them (the order names it,
“polyhedron MNKPQR”), and its id is derived from the sorted set (`polyhedron-` + ids joined
with `+`, D-039). `resolvePolyhedra` recomputes the faces with the same exact hull on every
pass (D-030) and returns, per object, either faces or the sentence that says why there are
none: fewer than four points, a coincident pair, all points in one plane, or a point that is
not a corner (inside the body, on a face or on an edge). Such an object stays in the document
with its reason, like a section that misses the figure (D-092, D-069). It is drawn and
measured and is **not a figure**: no sections, net, face picking or points on its surface
(D-001); the figure's own capabilities never read it. Its sides join the render model as
derived `drawn` segments (`polyhedronEdges`, ids `polyhedron-edge|<id>|<edge key>`), so the
spatial and flat drawings and the hit test take them with the other lines; a press on one
selects the polyhedron, and a side the figure or a drawn line already has is drawn once.
It is built from the object catalogue's point list or from any point (“Construct a polyhedron on
selected points…”): an open-ended request over points (`OperandRequest.atLeast`) that the request
in the strip
finishes with “Done”, or from four points chosen with Ctrl/Cmd. `planPolyhedron` is the one
planner behind the button, the several-object entry and the reducer (D-072, D-093); a set that
already is an object is selected, not duplicated. Deleting one of its points asks first and
removes it (D-047). It is asked its kind, volume and surface area from its own inspector (three
task entries that fill the task's body field); see «Solvers and visualization».

Non-convex topology, concave faces, multiple section contours, and holes are deliberately
not modeled.

The main implementation lives in `src/model/figure.ts`, exact operations in
`src/geometry/`, and scene-representation assembly in `src/app/App.tsx`.

## The exact model and numeric visualization

`src/math/` uses rational numbers on `BigInt` and finite sums of radicals of the form
Σ cᵢ√rᵢ. Model coordinates, vectors, products, and semantic predicates remain exact
wherever possible.
Absolute value uses a certified exact sign: fixed-point root bounds account for
coefficient-weighted truncation, and an unresolved sign is refused rather than guessed.

That set is a field, division included, and `radDiv` writes the quotient out for divisors
of up to four independent radicals: one and two are cleared by the conjugate, wider ones
by multiplying through every conjugate at once — their product is the rational field norm.
Radicals are not independent by default (√6 = √2·√3), so the radicands are compared
multiplicatively before the sign patterns are chosen. Beyond four generators the answer
would run to dozens of terms nobody reads, and the division says it did not compute rather
than suggesting the number lies outside the set.

Numeric substitutions share context-aware grouping in `valueInContextTex`; plain labels
use the corresponding grouping rule. Scale restoration groups the completed coefficient
before appending the common scale. This formatting layer preserves arithmetic precedence
without introducing symbolic algebra.

`cueFrame.ts` extracts finite points from a prepared explanation, independently of visible
cues. `ScenePanel` passes these bounds before disclosure. The opening frame fits the figure,
the solution's own cues and the steps that stay within `OPENING_REACH` (1.5) figure radii of
its centre; a step that draws farther out (a dashed copy of the solid attached by an edge, a
point at the end of a prolonged trace) is not part of it, so that one far construction does
not shrink the figure for the whole solution. Such a step widens the frame when it is revealed
(`Viewport.widenFor`), once and never back: `CueFramePreparation` keeps the largest reach so
far, so a step or another method that fits in it leaves the camera alone. Only an automatic
camera is prepared or widened (`AutoFrame`); an OrbitControls gesture, explicit preset, flight
or Fit records teacher intent, and a far step revealed after it may then reach past the canvas
— Fit counts the cues on screen. Explicit Fit includes prepared finite geometry, preserving
mathematical endpoints and the figure-derived drawing scale. Infinite line/plane backgrounds
do not define finite bounds.
Camera position is transient Viewport state; documents preserve lesson view settings and
method, not an arbitrary OrbitControls position.

Not all on-screen geometry has to belong to this class of numbers:

- the camera and Three.js work with `number`;
- the net's layout and the projection's basis use normalized vectors and `number`;
- visual visibility uses small tolerances for stability near tangent positions;
- a click on a flat drawing is translated back into space and stored as a relative point
  definition;
- if a length or distance cannot be expressed in the supported radicals, its label
  explicitly gets `≈`.

The word "exact" in code and documentation must refer to the exact model or an exact
predicate, never to a pixel position.

## Sketch: a schematic drawing outside the exact model

A school problem book often illustrates a statement not with an exact figure but with a
schematic drawing: points and segments with no single closed surface, a "plane" drawn as a
lettered cloud, hatching for parts hidden "behind" a body, equality tick marks, and
parallelism arrows instead of measured quantities. This is not a special case of today's
templates — the reference does not fix one body, it illustrates a statement part of whose
data is deliberately left undefined.

The center column's fourth tab, “Sketch” (`CenterView: 'sketch'`, `src/app/document.ts`),
is a flat, non-rotating document page for such a drawing, alongside “Figure”, “Net”,
and “Projection”. Unlike the net and the projection, the sketch also works in a document with
no figure at all: that is its primary scenario — a teacher opens an empty scene and
immediately draws the schematic from the problem book, without waiting for a finished body.

**“Figure alongside”.** The sketch obeys the shared `withFigure` toggle
just like the net and the projection: the schematic drawing and the figure itself stand as
two panels in one frame. This is exactly what the page was designed for (see the working
docs) — annotating an already-built figure while looking at it, rather than from memory.
The sketch has one difference of its own: it is the only page that also lives in a document
with not a single vertex, and there the pair is not offered at all (`pairAvailable` in
`App.tsx` via `isSceneEmpty` from `model/scene.ts`) — an empty 3D rig would take up half the
canvas while showing nothing, and a toggle that can only do that must not stand available.

The schematic remains separate from exact geometry through its visual language, its own
properties column, and the model boundary: `model/sketch.ts` does not feed the solver,
`StatementReference`, or coordinate export. Showing both drawings side by side does not
change that boundary.

In the pair, one tool serves both drawings, as with the net and the projection: a click on
the sketch canvas places a sketch point, a click on a face places a figure point, and the
status line (`sceneStatus` in `App.tsx`) in this mode names both drawings, not half the
screen. Tools the exact model has no equivalent of at all — “Pencil”, “Circle”,
“Angle mark”, “Plane region”, “Text” — catch nothing on the scene (`PICK_ORDER` in
`ScenePanel.tsx` returns an empty list for them), so a click on the figure in such a mode
simply does nothing rather than creating something unexpected.

The left column and the tool rail default to the column and rail of whichever drawing's tab
is open: on “Sketch” that is “Sketch”, and “Move point” (the only way to move a figure
vertex — on the sketch, dragging already performs “Select”) is not shown in the rail at
all. While the pair is shown, an explicit “Sketch / Construction” toggle sits above the
column (`state.sketchFocus`, `set-sketch-focus` in `store.ts`): it decides whose column and
whose rail it is right now — under “Construction” the rail becomes the figure's rail (with
“Move point”), and the column becomes `FigurePanel`'s overview, object list and inspector. The switch is
always explicit: a hidden automatic hookup keyed to click location would create exactly the
unexpected active area the platform avoids. `sketchFocus` is workspace state like the active
tool: it enters neither `PresentationState` nor the undo history, and it resets to
“Sketch” on leaving the tab, on turning the pair off, and on reopening the document — a
shared task must not arrive with someone else's panel choice. Outside the pair, or outside
“Sketch”, the column and rail simply follow the tab, as before. Picking a figure object by
clicking the scene is not lost in the process — it never went to the left column anyway, but
to the statement field, and works as it always did (`pick-point` in `store.ts` does nothing
without an active task field).

**The door into a figureless document.** The “Sketch” tab is always open, regardless of
whether the document has a figure. A document with not a single point and no round body
(`scene.points.length === 0`) is reached through “Edit → Figure template → Empty scene”
(`set-template('empty')`, `store.ts`) — the one door into that state. “Empty scene”
remains in the template list, beside the cube and the prism, because it answers its own,
different scenario: manually assembling an arbitrary convex polyhedron vertex by vertex
(see `HelpModal`), not drawing a schematic. A teacher starts drawing a schematic right on
the “Sketch” page, without going through “Edit” at all — the sketch works
independently of whichever figure (or its absence) is currently in the scene, and it never
reads its points.

Emptying the figure (`set-template('empty')`) in a document whose statement already names
the figure itself — a `{kind: 'figure'}` reference (a designation like «ABCD») or a
`{kind: 'parameter'}` reference (its own dimension, “edge a”) — used to leave that
reference behind, good only for forever meaning “figure is undefined” or “parameter unavailable”.
That is not a temporary
data gap that the “The statement contains unavailable objects” warning is meant to wait out — it
is a permanent contradiction.
`rebuild` (`store.ts`) removes such a reference in the same step that removes the figure
itself (`statementReferencesFigure`/`statementWithoutFigureReference`, `tasks/statement.ts`)
— the same trick `objectActions.ts` uses to take a dependant along when deleting what it
depends on, instead of leaving its broken reference for a warning to handle later. An
untouched statement, by default (`edited: false`), is fully rebuilt from scratch —
`createTaskStatementNodes` itself knows how to open a phrase with no figure (“Find …”
instead of “For the figure {figure is undefined}, find…”). A statement the teacher has already
edited by hand (`edited: true`) is not rewritten wholesale — only the reference to the
figure itself is touched, while the wording itself remains: the platform does not discard
the teacher's own work by default. `rebuildLoss`/`isLossless`/`describeLoss` (`store.ts`)
know about this loss through its own `figureReference` field and name it in the same
confirmation dialog as vanished points or segments — the very “It's a different figure” dialog
with which `FigureEditor` (`ui/FigurePanel.tsx`) already asks
before changing the template, stating in one phrase everything that will go away with the
change. “Everything” is the removal record described under “What a removal says”.

A reference to a point, face, or body that the teacher built and deleted separately from
the figure is not touched by this — the “The statement contains unavailable objects” warning still
appears and remains honest for it: that is someone else's loss, not the figure's, and
it is fixed as before — in the statement editor (click the unavailable reference and
replace or delete it, or switch the statement to “Plain text”). `rebuild` touches
nothing in the statement beyond the removed figure reference — silently editing the rest of
the task text around the open editor would be a more surprising behavior than the warning
left in view.

A size the statement names (`{kind: 'parameter'}`, “edge 4”) is a claim about the figure, and
it is true only while the figure follows its template: once a vertex has been moved off it
(`figureFollowsTemplate`, `model/scene.ts`) the reference resolves as unavailable — “size
changed by hand” — and the ordinary warning and repair apply, instead of the number staying
beside a figure that disagrees with it. “Restore the template” brings the vertices back at the
sizes the figure was built with and the reference resolves again. For the same reason the
overview names the sizes of the built figure, never the text last typed into a field: a refused
size stays in its field with the refusal in words, and the overview does not describe a figure
that does not exist.

**The model.** `Sketch` (`src/model/types.ts`) — `points`, `lines`, `blobs`, `labels`,
`strokes`, `circles`, `angles`, `areas`, the `Scene.sketch` field. Point coordinates and
cloud vertices are plain `number`, not `Rad`: the sketch has no exact algebra (`Rad`
radicals exist for quantities the solver proves, and the sketch proves nothing), and plain
numbers survive `JSON.stringify` whole — file export, a share link, undo. The grid that a
sketch point snaps to is built on the same step (`COORD_STEP` in `model/drag.ts`) that a
scene point snaps to — at the scale the page opens at, both pages of the same document feel
like the same place (the step ladder is covered below, in “Grid”).

Four additional lists each answer a distinct textbook-diagram need:

* `strokes` — a free pencil stroke: whatever the teacher drew by hand, however jagged
  (`simplifyStroke` in `ui/sketchStroke.ts` only thins out points, never straightens),
  rendered as a smooth open curve. Optional `arrow` turns the same
  stroke into a curved leader/connector without introducing another drawing tool. It names nothing and is named by
  nothing — that is the whole point of the tool: an arrow to the spot under discussion, a
  brace, hatching in a corner — annotations for which no model type will ever have a name.
* `circles` — a circle and an ellipse as one type, because on a schematic they are one
  object seen from two angles: face-on, a planimetric circle; in perspective, the base of a
  cone or cylinder that a textbook draws as an ellipse. `style` answers a single question —
  "which part of the outline is hidden": `'solid'`, fully `'dashed'`, or `'far-dashed'` —
  the near half solid, the far half dashed, the way the base of an upright body is drawn.
  `rotation` turns the ellipse as a drawn object, without turning it into a computed
  section.
* `angles` — an angle mark: arcs (or a right-angle square) at a vertex with an optional
  caption, recorded as three sketch points and so travelling with them. It asserts nothing
  about the drawing: `square` means "we take the angle to be right," not measured
  coordinates, exactly as `equalMarks` on a line asserts an equality the drawing is not
  obliged to honor. With no three points of its own, there is nothing to draw the angle
  with, so `deleteSketchPoint` takes the mark along with any of them.
* `areas` — a closed polygon defined by three or more existing sketch points. `style`
  chooses a light fill or hatch so a section/face reads as an area while its authored
  boundary lines and points remain independent objects.

`SketchLine.kind` distinguishes a segment, a ray, a line, and a vector; a missing field in
an old document means a segment. `occludedBy` stores the ids of the plane clouds the line
passes behind: this is a deliberately explicit authored relationship, not something
inferred from contour intersection — a line that lies in a plane stays solid.
`perpendicularTo` likewise explicitly links one end of a line to a plane for the sake of a
right-angle mark, without asserting a measured orthogonality.

`SketchLine.caption` is a caption riding with the line's midpoint («a», «5 cm», «h»), unlike
`SketchLabel`, which stays wherever it was placed. The `accent` flag (`SketchAccent`) exists
on an object of any kind and means the same thing everywhere: "this is what is being
discussed." A flag, deliberately, not a palette: a palette would invite a five-colour
drawing that emphasizes nothing, while a single accent keeps the page readable and leaves
the color choice to the theme, not the document. Sketch points are named in their own
namespace (`nextSketchPointName` in `model/sketch.ts`), starting over from «A» rather than
continuing the figure's letters: the caption is exactly what distinguishes a schematic point
from a real vertex, and a shared counter would erase that signal.

A sketch point created by clicking empty space with the “Line / polyline” tool
(`sketch-draw-at`, `app/store.ts`) is marked `origin: 'line'` — the same idea as
`ScenePoint.origin: 'segment'` in the exact scene: the end of a construction, not a
separately requested point. A point placed with the “Place point” tool, and a point from
a ready-made schematic (`model/sketchPresets.ts`), do not carry this field — the teacher
asked for them separately, and deleting a line does not touch them. Deleting a line
(`remove-sketch-line`) removes the line itself and each of its ends bearing this mark,
provided the end is not also named by another line — `deleteSketchLineWithOwnedPoints` in
`model/sketch.ts`, mirroring `removeSegmentsWithOwnedPoints` from `app/store.ts` for the
exact scene: the same point, shared by two lines, survives the deletion of one of them if
the other still holds it. The undo message names both losses in one phrase (“Sketch line deleted;
N points with it”), just as `removeSegmentsWithOwnedPoints` names
the segment and its points together. Deleting the point itself (`remove-sketch-point`)
removes the lines that named it, but does not go further to their other end — the same
single-layer rule that `withoutPoint` in `model/scene.ts` applies to the exact scene.

`src/model/sketch.ts` is pure functions modeled on `model/scene.ts`, with not a single
import from `./scene`, `../solve`, or `../geometry`. This is not just a promise but a
structural fact: the module has no road to the solver, to `StatementReference`, or to
coordinate export. The product boundary "the boundary with the exact model" from the
original sketch proposal (see the working docs) is implemented as an import boundary rather
than a rule that could be forgotten somewhere new.

**Persistence.** `Sketch` lives in `Scene`, not in `PresentationState`: the latter is
explicitly excluded from the undo history (see “State and persistence” below), while a
sketch is drawn by the teacher's own hand and must undo and autosave just like the figure's
points and segments. Since the history stores the whole `DraftSnapshot.scene`, sketch undo
and autosave work with no separate code. A version 12 or older document receives an empty `Sketch`
while migrating; a version 13 document migrates its existing sketch unchanged through
the v14 and v15 compatibility boundaries.

An unfinished two-click construction and an active drag are interaction transactions, not
document states. The persistence boundary projects either one back to its settled origin
before producing both `toDocumentState` and the draft-history record. Autosave therefore
cannot capture a line-owned orphan point or an uncommitted drag even when its delayed
callback closes over the transient state. Most unrelated document/history actions first
settle the private construction transaction; presentation-only notices remain neutral so
an async status clear cannot unexpectedly terminate a line.

Statement-reference insertion and replacement are the deliberate exception: choosing an
object for the statement must not throw away the first endpoint of an exact or sketch
line. If that endpoint was auto-created, the reducer temporarily detaches the private top
history entry, commits the statement edit against the settled document, and resumes the
same transient scene on a new private origin containing the edited statement. Cancelling
the line consequently keeps the reference; completing it makes the line the next Undo
step. Persistence performs the same settled projection, so it stores the new reference
and its public history entry while still excluding the temporary endpoint. This ordering
also remains bounded at the 30-entry cap and never exposes the endpoint alone through
Undo, Redo, reload, or a delayed autosave.

Every sketch collection is parsed in two ID passes. The first pass validates and reserves
all explicit IDs, including ones that occur after an item without an ID; only then does the
second pass allocate deterministic IDs for omitted fields. This prevents a generated ID
from stealing a later authored one. Duplicate or malformed explicit IDs invalidate the
sketch consistently for points, lines, blobs, labels, strokes, circles, angles and areas.

Version 14 is an explicit compatibility boundary for `SketchLine.kind`, `occludedBy`,
`perpendicularTo`, `SketchCircle.rotation`, and the other extended sketch presentation
fields. Their defaults are backward-compatible, so the v13→v14 migration is an identity
rewrite. The new number is still required in the other direction: a v13 application must
refuse a v14 lesson instead of opening it and silently erasing fields it does not know
when it saves. This follows D-076: migration is forward-only, and newer documents remain
recoverable rather than being guessed at.

Version 15 adds the common optional `SketchLabelPlacement` contract to object-owned text:
`SketchPoint.name`, `SketchLine.caption`, `SketchAngle.label` and `SketchBlob.label`.
`offset: [x, y]` is measured in model-space sketch units (positive Y points up), and
`hidden: true` suppresses only the text, never its owner. Missing placement means the
automatic anchor and visible text; zero offset and visible state normalize back to a
missing field. The v14→v15 migration is therefore an identity rewrite. The number still
must change: a v14 client has to refuse v15 rather than silently erase label placement on
save. Free `SketchLabel` text already owns its absolute position and deliberately does not
use this contract; circles have no label field.

Placement coordinates have one persisted and displayed precision: finite values normalize
to three decimals at the model/parser boundary. Numeric controls keep a local draft,
validate on Enter or blur, and use a globally monotonic focus-visit token in the history
edit key. Keystrokes within one visit coalesce, while returning to the field — even after
the inspector unmounts — starts a distinct Undo step.

`SketchPoint.origin` did not need a new version number, by the same reasoning as its model:
`ScenePoint.origin: 'segment'` was also added without a bump. A document written before this
field simply lacks it on its sketch points, and `parseSketchPoints` reads a missing field as
"placed deliberately" — a safe default: such a document's point simply keeps not being
deleted along with the line, as before this fix, rather than starting to disappear
unexpectedly for a document that never anticipated it.

Reading a corrupted sketch does not fail the whole document. `parseSketch` parses
`raw.sketch` into its own, private `Issues` (`parseSketchFields`), and if even one error
turns up there, the entire sketch is replaced with `emptySketch()`, and the finding surfaces
in the shared list as a single `issues.warn`, not `issues.error` — the document still opens.
This is the same move D-012 already uses to heal a vanished `StatementReference`
(`parseStatementReference`, same file), carried through to the whole subject: the strictness
boundary in the file is not "the whole scene is sacred," but "whatever the rest of the
document depends on is sacred — whatever nothing but itself depends on can be lost, but not
at the cost of the whole document." The sketch is exactly such a thing: `model/sketch.ts`'s
own import boundary guarantees that no other document object ever reads the sketch field, so
a broken sketch physically cannot corrupt anything outside itself — unlike a duplicate point
id or a segment pointing at a nonexistent vertex, which still fail the whole document because
other scene objects depend on them.

**The panel.** `src/ui/SketchPanel.tsx` is a flat SVG panel modeled on `NetPanel`/
`ProjectionPanel` (the shared `useFlatView` frame from `flatFrame.ts`), not WebGL: the
drawing does not rotate, so a label placed once does not "drift" when the camera turns —
something a rotating scene cannot deliver in principle, not merely does not deliver today.
The panel draws exactly what sits in the model, coordinate for coordinate: no computation,
no hull, no resolver. The default frame is a fixed coordinate margin, not a fit to an empty
drawing: the `content` value passed into `useFlatView` is never recomputed on the fly
(unlike `NetPanel`/`ProjectionPanel`, where a new figure is a new drawing and a legitimate
reason to reframe). On the sketch, the points' positions do not form a "figure" worth
reframing the view for on every edit — moving the frame on every click, or worse, on every
frame of a drag, would look like a drawing jittering under the finger. A separate function
computes a fresh fit against the sketch's current content, and does so only on an explicit
press of “fit”.

The sketch's visual language deliberately does not overlap with the scene's
(`scene/palette.ts`), nor with the net's or the projection's: a warm, "pencil" palette,
italic captions, an uneven hand-drawn curve instead of an ellipse for a plane cloud
(`cloudPath` in `SketchPanel.tsx`, a Catmull-Rom curve through a deterministically
"trembling" outline — not `Math.random`, so the result is reproducible). A schematic
drawing must not read, even at a glance, as a snapshot of a computed model (AGENTS.md: "do
not present an approximate visualization as exact mathematics").

The cloud carries two constraints, both taken from problem-book drawings, not from taste.
Width and height are taken from the drag separately, the outline is fit within them and does
not rotate with the gesture's direction: a plane is drawn wide and flat, while a height
derived from a diagonal drag's length used to give a cloud as tall as the whole canvas and
carry it far past the traced spot. The "trembling" amplitude balances two failure modes,
both found only by eye, not by a test: the original amplitude, around ±44%, cut dips into
the outline and threw out spikes — the cloud read as a blob, not a plane; the fix that
reduced it to a few percent overcorrected the other way — the outline became a clean
ellipse, and the "uneven hand-drawn curve" survived only in the comment, not on screen. The
current amplitude (`wobble` in `sketchCloud.ts`) gives a peak of about a quarter of the
radius and a noticeable hand-drawn wave all the way around, without cutting into the outline
or throwing out spikes — its own test checks both boundaries, not just numbers.

A caption's halo (a background fill under the text so the letter reads over a line) must
arrive as an inline number in drawing coordinates, as on the net and the projection
(`strokeWidth={halo}`), not as a style value with a `px` suffix: `stroke-width` on SVG text
is read in the drawing's own user units, and "3px" in styles would mean three drawing
units — many times the caption itself, and its halo dragged nearby points and whole lines
under its fill (caught by eye during manual testing of this page).

**Tools.** `InteractionMode` (`src/app/store.ts`) is extended with several modes that exist
only for the sketch — `'pan'`, `'blob'`, `'label'`, `'pencil'`, `'circle'`, `'angle'` —
while `select`/`points`/`draw` mean exactly the same action on the schematic drawing as on
the exact model: the teacher does not learn a second vocabulary. A separate sketch `move` tool is intentionally
absent: Select already provides direct manipulation, so two modes must not assign different
meaning to the same drag. “Pan” (`pan`) stands first in the rail — the hand that moves the
sheet, and no other page has one (there a drag already moves the sheet or turns the camera);
the three shared tools follow it, and the sketch's own tools come after them.
`ToolRail` (`src/ui/ToolRail.tsx`) shows a tool set that depends on the current view
(`toolsFor(view)`), and the 1–9 keys are taken from the same list (`toolOrderFor(view)`) —
the same way 1–4 used to be taken from the single `TOOLS` list (now
`STANDARD_TOOLS`/`SKETCH_TOOLS`).

Each tool has exactly one name. A `ToolSpec`'s `ariaLabel` therefore *starts with* its
visible `label` and only then explains, so the caption a teacher reads, the name a screen
reader announces and the phrase voice control accepts are the same words (WCAG 2.5.3
«Label in Name»); prose anywhere else that names a tool spells it the way the button does.
“Line / polyline” broke that once — it was announced as “Construct line”, and the sketch
column taught that third spelling in turn. `src/ui/ToolRail.test.tsx` holds the property
over every tool of every view in every rail state rather than over one example.

“Pencil” draws a stroke via drag and thins it out once, on release: the thinning threshold
is set in screen points and converted into drawing coordinates by the current scale, so a
hand that travels the same distance across the glass leaves the same stroke at any zoom
level. A click leaves no stroke at all: `simplifyStroke` requires the pointer
to have travelled at least the click slop of its own pointer kind (`gestureSlop`).
Otherwise a pixel of hand tremor cleared the thinning filter and left a stroke about a
pixel long — invisible on the paper and still selectable, exactly the hidden-but-active
object AGENTS.md forbids. The distance is measured along the trail, not from its start to
its release: a freehand circle closes where it began, and a straight-line test would throw
it away. “Circle” is dragged out from the centre, and both ends of the drag — the
centre and the rim — go through the same snapping as any other placement: a circle can be
built with its centre exactly on a point and drawn exactly through another point, and both
semi-axes come out in whole grid steps rather than the pixel distance to a centre that has
since rounded. A drag that is nearly circular is straightened into a true circle — the same
service, behind the same “Snap to directions” toggle, as a nearly horizontal line.
“Angle mark” is assembled from three clicks on already-placed points (the vertex, then a
point on each side), shows the points gathered so far right on the drawing, and names the
next step in the message line: a tool that silently waits for two more clicks is abandoned
halfway through by a teacher.

“Line / polyline” does not force choosing a new start after every edge: the endpoint just
created becomes the start of the next segment, and a repeated tap on it, the “Finish polyline”
button, Escape, or switching tools ends the chain. Line type, visibility, the
number of equality tick marks and parallelism arrows, the circle outline style, the number
of arcs, and the angle's right-angle square are all set through explicit options rather than
cycling buttons: the current state is visible before a press and reachable in one action on
an interactive whiteboard. A line's caption and its color accent remain properties of the
selected object rather than separate tools, exactly as in a problem book a hatch mark means
"hidden," not "a different entity."

The chosen line kind is sticky and visible before construction, so a run of rays or vectors
does not require post-editing every object. Directed kinds retain endpoint semantics when
reversed: vectors/rays swap their authored ends and dependent endpoint properties together.
A compact quickbar exposes only the frequent property groups; the full inspector remains the
single home for captions, relationships and destructive actions.

Plane relationships use `SketchRelationPick` rather than enumerating every plane in the
inspector. “Select the planes in the drawing” enters a canvas-pick submode, highlights the
chosen clouds and commits the complete `occludedBy` set atomically on “Done”; the
perpendicular workflow chooses one cloud the same way. Escape cancels without a history
entry. None of these gestures tries to infer a spatial relationship from flat
coordinates: visual overlap alone never authors a relationship.

The line also has an “Add midpoint” action: it places an ordinary
sketch point exactly at the midpoint — not a relationship, just a point placed once, because
the sketch has no computed dependency and no solver to keep such a promise when the end is
dragged (`sketchLineMidpoint` in `model/sketch.ts`; the identically named action in the exact
scene, by contrast, stores `PointDef: { kind: 'midpoint' }` and stays the midpoint precisely
because there is something there to recompute it). The button greys out once the point is
already there — the same trick and the same wording as `midpointActions` in
`app/objectActions.ts`.

**Construction aids: preview and snap while placing a point or drawing a line.** A
schematic drawing is made almost entirely of right angles (a perpendicular to a plane), a
level base line, and parallels — and a raw tap, quantised only to the coordinate grid, gets
none of these right by luck. `resolveDrawSnap` (`src/ui/sketchSnap.ts`, a plain module with
no React or DOM, for the same reason `sketchCloud.ts` and `sketchPick.ts` are split out: the
node test suite cannot reach a `.tsx` component at all) resolves where the pointer lands,
in priority order:

1. **An existing point**, within the ordinary pick radius (`pickRadiusPx`: 10 px mouse,
   20 px touch) converted into sketch-coordinate units — or, while the grid is on, anywhere
   inside the grid cell that point sits at the centre of, which is exactly the region the
   grid would round onto its coordinates anyway (`pointUnderPointer`). Landing on one reuses it —
   `sketch-draw-point` for the draw tool's own existing reuse, or a refusal with “Point N is
   already here” for a standalone point (`add-sketch-point`'s own duplicate guard in
   `store.ts`, the same message `pointAtHit` already gives the exact scene for the same
   case) — rather than planting an unnamed twin on top of a named point. Any *other* rule
   below that happens to resolve exactly onto an existing point reuses it too
   (`reusingExistingPoint`): two alignment axes crossing at the very point that supplied
   both, a locked direction running through a point too far away for the pick radius. An
   unnamed second point at the identical coordinate is indistinguishable on screen, and a
   line built to it would silently be built to the wrong one of the two.
2. **An authored circle/ellipse feature** within the same pixel-derived tolerance: its
   centre or closest outline point. Exact line–ellipse and ellipse–ellipse intersections,
   including rotated, eccentric and tangent cases, are offered ahead of a merely nearby
   outline point. The same global-nearest `ellipseClosestPoint` geometry handles the
   remaining outline snap. Line candidates use the two authored endpoints, never the
   finite visual extension used to draw rays and infinite lines, so changing a line kind
   does not silently change construction semantics.
   The line×ellipse and ellipse×ellipse preparation is cached by a geometry-only tuple
   key. Renaming, styling or moving an owned label replaces immutable model arrays but
   reuses the same prepared intersections; a coordinate, radius or rotation edit changes
   the key and recomputes them.
3. **A clean direction from the line's own start**, only while drawing a line's free end:
   the fixed 45° ladder (horizontal, vertical, both diagonals — `ANGLE_STEP_DEG`), or the
   direction of an already-drawn line, matched within `ANGLE_TOLERANCE_DEG` (6°) of the
   pointer's own angle from the start. A line touching the start point resolves as
   `'extension'` (continuing it collinearly); any other line's own direction as
   `'parallel'`; the ladder itself as `'angle'`. Nearer-in-angle wins on its own; an exact
   tie prefers `'extension'` over `'parallel'` over `'angle'`, since reusing a line the
   teacher already drew is a stronger signal than an arbitrary clean angle.
4. **A line already drawn** (`kind: 'on-line'`), when the pointer is within the pick radius
   of one, with the perpendicular foot *between* its two endpoints rather than out on its
   continuation. A point marked *on* a line is the commonest thing a schematic asks for —
   the foot of a height, where a section crosses an edge, the point a segment is divided at
   — and before this the page could only place one on a horizontal or a vertical line, and
   then only by accident: the row or column alignment through that line's own endpoint
   happened to run along it. On a slanted line there was no candidate at all, so no amount
   of care let a teacher put a point on one. Unlike the alignment below, this is **not**
   gated behind “Snap to directions”: it belongs with rule 1, landing on geometry that
   is already drawn and visible, not with the construction aids. A teacher who taps a line
   means the line.
5. **Level alignment with another point already on the sketch** (`kind: 'align'`) —
   horizontal (level row) and/or vertical (level column), the way a layout tool's "smart
   guides" offer an alignment as the cursor nears it. Only named, model-level points are
   candidates, never a line's midpoint (a computed position the teacher never placed) or a
   plane cloud's wobbly boundary (`sketchSnap.ts`'s own doc comment has the full defence of
   both exclusions, plus why a second 45° ladder anchored at other points was rejected too).
   Tolerance reuses `pointRadius`, but as a perpendicular offset from the point's own row or
   column — a straight corridor along the guide, not a circle around the point. A second,
   independent limit bounds *how far away* the source point may be: `SketchSnapOptions.
   alignReach`, which `SketchPanel` sets to `ALIGN_REACH_SHARE` (0.8) of the shorter side of
   the frame actually on screen (`alignReachFor` over `visibleGridFrame` — the same
   rectangle the grid is drawn across). A row and a column run across the whole plane, so
   without it the nearest point on one could be a mark far off in the drawing or scrolled
   out of sight, silently claiming a placement and drawing a rail towards nothing visible;
   past the reach the candidate is dropped exactly as if the pointer had never been level
   with it. It is a plain distance to the point, measured against the shorter side, so the
   rule reads the same in every direction. Step 4's lines are deliberately *not* bounded
   this way — a line only ever catches with the pointer on the stroke itself, which is on
   screen by definition. When a direction lock (step 3) is also active, the two no longer compete for the same point:
   they **compose**. A direction constrains which way the segment points; an alignment
   constrains one coordinate of where it ends — different degrees of freedom, so the ray
   from `start` and the alignment line through the other point simply cross, and that
   crossing is the resolved point (`kind` still reports the direction, since it picked the
   ray; `guides.length === 2` is what shows a viewer that two things composed). This is what
   lets a teacher draw level with an earlier horizontal line *and* land exactly under its far
   end in one gesture — the bug composition exists to fix: the direction lock used to win
   outright and alignment never got a say once one had already fired. Composition only fires
   when the ray is not (near-)parallel to the alignment line — `MIN_COMPOSE_ANGLE_DEG` (10°)
   is the least angle between them, chosen so the intersection's reach along the ray never
   exceeds roughly 5.8× the plain gap between `start` and the alignment's row/column
   (`sin(10°) ≈ 0.174`); below the threshold the alignment candidate is simply dropped and
   the direction lock alone resolves, same as if no candidate had been nearby. Only one
   alignment axis can ever compose with an active direction (the ray already pins the point
   down to one free parameter, so a second axis would generically ask it to also pass
   through an unrelated line); when both a row and a column candidate qualify, the same
   "nearest to the pointer" comparator that picks a winner within one axis picks which axis
   composes. A standalone point (`start === null`) has no direction to compose with, so its
   own two alignment axes — row and column from two different points — compose with *each
   other* instead, the classic "point level with one thing, beside another" case; that,
   too, is the same rule, not a special case: at most two guides ever draw, because a point
   in the plane has exactly two degrees of freedom and every guide claims one of them.
6. **The coordinate grid**, at the step the grid on screen is actually drawn at
   (`SketchSnapOptions.gridStep`, chosen by `gridStepFor` — see “Grid” below). It applies
   in two places, not one. Once none of the above matched, it rounds the raw pointer itself,
   both coordinates. And whenever a lock above left exactly one degree of freedom over — a
   direction ray's length (step 3), or sliding along a lone constraint (steps 4 and 5) — it
   claims *that* freedom: the resolved point slides **along** the locked line to the nearest
   grid crossing (`slideOntoGrid`), never off it. Both switches therefore keep their promise
   at once, which is the bug this rule fixes: the grid used to stand aside whenever a lock
   had fired, so it quietly stopped working at exactly the directions a schematic is made of
   — a line drawn horizontally, vertically or at 45° ended wherever the pointer happened to
   sit along its ray, while the same line drawn at 63° landed on a grid node. Two axes are
   tried and the shorter travel wins, so the move is never more than ≈0.71 of a cell — the
   bound plain grid rounding already carries when it moves a point diagonally. Where nothing
   is free the grid stays out: two constraints crossing, a ray crossing a constraint, an
   existing point, a circle centre or an intersection are already fully determined, and a
   point on a circle's outline is free only along an arc, which this rule is not stated over.
   Two edges the rule refuses on purpose: a slide that would leave a drawn line between its
   own endpoints (the plain foot stands instead), and one that would land at or behind the
   ray's own start — rounding a short segment's length down to nothing would put its free end
   back on the start point, which finishes the polyline instead of drawing it.
7. Otherwise the raw pointer position, unrounded.

Rules 4 and 5 are two forms of one idea. A row through another point, a column through
another point and a drawn line are the same kind of thing: a straight line the resolved
point has to lie on, claiming exactly one of its two degrees of freedom (`Constraint` in
`sketchSnap.ts`). Everything the module does with them is stated once over that type — one
constraint gives the pointer's perpendicular foot on it, two give their crossing, and an
active direction lock crosses whichever one the ray meets. Two of the cases that falls out
of were the whole point of writing it that way: **the crossing of two drawn lines** (the
intersection of the diagonals, a section meeting an edge) and **a line drawn at a locked
angle ending exactly on another line**. `MIN_COMPOSE_ANGLE_DEG` guards every crossing
against the near-parallel case, and a drawn line only ever counts between its own endpoints
— extending one past its end is what the `'extension'` direction lock is for, and it says
so with a guide ray.

Two toggles gate steps 3, 5 and 6 (`sketchAnchorSnap` gates 3 and 5, `sketchGridSnap`
gates 6; circle features and rule 4 are behind neither). They are independent in the sense
that either can be switched off without the other, and *not* independent in what they
produce together: with both on, `sketchGridSnap` also decides where along steps 3, 4 and 5
the point lands, which is what step 6 above describes. Both are `AppState`
fields alongside
`faceSnap`, neither persisted (workspace-only, like `faceSnap`). Both live together in one
`overlay-group` inside `SketchPanel`'s own overlay, over the top-left corner of the canvas
— the platform's own idiom for "a few short words boxed together read as one group"
(`.overlay-group`, `styles.css`), the same bordered box `ScenePanel`/`NetPanel` already use
for their own overlay controls. They were first split across two different surfaces (the
canvas and the shared “View” list), reasoned as "the angle lock is reached for
mid-construction, grid precision is a quiet background preference set once" — overturned
by product judgement: two settings that both answer "where does a new point land" read as
one mental model, and splitting them across two homes cost more than the difference in how
often each is touched was worth.

`sketchAnchorSnap` (“Snap to directions”) is on by default — the product ask was an
opt-out, not an opt-in, because a schematic without it is mostly luck — and its own
`Switch` is shown only in `points`/`draw` mode, the same mode-gating `faceSnap`'s own
switch already uses in `ScenePanel`: a label has no direction to lock onto
(`resolveDrawSnap`'s own doc comment above), so the toggle would do nothing in `label`
mode and a teacher placing one has no use for it. `sketchGridSnap` (“Snap to grid”) is
also on by default, preserving the always-quantised behaviour this feature started from,
but follows its own, *wider* mode gate — `points`/`draw`/`label`/`circle` — rather than copying the
anchor toggle's: the grid rounds a label's position exactly as it rounds a point's or a
line's free end (`resolveDrawSnap`'s call from `label` mode passes `grid: props.gridSnap`
unconditionally, see step 6 above), so narrowing it to `points`/`draw` would hide a control
that still visibly changes what happens in `label` mode — a control vanishing exactly where
a teacher would look for it is its own defect, the same one the mode-gating already avoids
in the other direction (not showing it in `select`/`blob`, where neither toggle
changes anything). The shared “View” list no longer carries a “Sketch” group at
all: the grid toggle was its only member, and moving it out of the list left nothing
else there to gate on `centerView === 'sketch'`.

Rejected: bundling both under one switch, the way `faceSnap` covers both an exact scene's
angle ladder and its grid together — a sketch coordinate is a plain number with no algebra
to protect (unlike the exact scene's ℚ(√2,√3) motive for the same round-solid ladder,
described below), so the grid here is purely a look, not a guarantee, and a teacher wanting
angle help without forced rounding — or the reverse — has no reason to be denied one without
the other.

**“Grid”.** The cell beneath the drawing is real geometry, drawn in SVG in the
drawing's own coordinates: it pans and scales along with it. It used to be drawn by a CSS
background with a cell size in percent of the element — an image that neither panned nor
scaled, while “Snap to grid” meanwhile rounded a point to `COORD_STEP` drawing
coordinates. The two "grids" had nothing in common, so a point promised to land "on the
grid" would visibly land between cells, and the toggle promised something a teacher could
not verify by eye. Now the step is chosen by `gridStepFor` (`src/ui/sketchGrid.ts`), and it
is the very same step the snap rounds to: one value is computed once per render and flows
into both the markup and `resolveDrawSnap` — there is nowhere left for them to diverge.

The step is not constant but a ladder of powers of two around `COORD_STEP`. A constant step
is bound to be wrong at one end: at the frame the page opens on, a half-step gives a
comfortable cell; zoomed out, it turns into grey mush nothing can be aimed at; zoomed in, it
becomes a giant cell too coarse to place anything finer than. Specifically powers of two,
not "nice" steps like 0.5 → 1 → 2.5: each rung is exactly half the size of its neighbor, so
every line of the coarse grid is also a line of the fine one, and a point placed while
zoomed out lands exactly on the grid after zooming in, never between its lines. The ladder
is anchored to `COORD_STEP`, so at the frame the page opens on, the step equals exactly the
one a scene point snaps to.

The cell size the ladder aims for (`TARGET_CELL_PX`) was not chosen by eye but by the frame
the page opens on: there it is about 46 screen points per unit, and the rung there must come
out to exactly `COORD_STEP` — the same step a scene point snaps to. The value is chosen so
that this frame lands in the *middle* of a rung, not at its edge: a rung holds from roughly
33 to 65 points per unit, so an ordinary difference in canvas size does not drop the page
onto a neighboring rung.

Half a cell is, at the same time, slightly larger than the mouse hit radius, meaning the
snap can drag a point somewhat further than the next click could reach it from. This is
closed off from the other side: a point owns its own cell (`pointUnderPointer` in
`ui/sketchSnap.ts`, step 1 above) — a click inside the cell goes to the point, because the
grid would have rounded it onto that same coordinate anyway. Without this, a teacher who
placed a point and clicked the same spot again to build a line from it would get an unnamed
twin beside it.

The grid takes no part in the “fit” measurement: it is marked `data-ink="none"`, and
`inkOf` (`ui/flatFrame.ts`) hides such elements while measuring. Otherwise fitting would fit
the frame to the very grid it draws — which deliberately runs past the frame's edges so it
does not cut off at the canvas boundary — and the frame would drift away from the drawing.

The smallest text of a net or a projection — an edge length, a mark — is raised in the drawing's own
units so that it never draws under 12 px on the screen (`readableFont`, `useScreenScale` in
`flatFrame.ts`); a larger label size already clears the floor. The raised text takes room the
fit gives it, which shrinks the drawing and raises the text again, so the raise stops at three
times the designed size and the refits it causes are counted: on a canvas too small for
readable labels around the figure, the figure keeps its room.

The grid covers the SVG viewport rather than only its nominal `viewBox`. With
`preserveAspectRatio="xMidYMid meet"`, changing from a narrow side-by-side panel to a wide
single panel exposes coordinates outside that box. `visibleGridFrame` derives those
coordinates from both stage axes and the uniform SVG scale; one cell of overscan replaces
the former percentage margin, which could never cover every aspect-ratio change.

**How far the sheet zooms.** The frame has two stops (`ui/sketchNavigation.ts`), and both
are read off the drawing rather than off a round number. It used to have none at all, and
nothing on the page could stand in for one: line strokes are `non-scaling-stroke` and hold
their screen width at any zoom, but points, names, captions and halos are drawn in the
sketch's own coordinates and shrink with the frame. On a full-screen desktop canvas the
page opens at about 42 px to the unit, where a point is an 11 px dot with a 25 px letter
beside it; five times further out those are 2 px and 5 px, the flat 2 px selection ring
swallows the point it is meant to mark, the pick radius (10 px mouse, 20 px touch) covers a
stretch of drawing wide enough to catch the wrong thing, and “Snap to grid” has climbed
two rungs, so a tap lands on a coordinate nobody aimed at. None of that announces itself —
an endless identical grid looks the same at every scale, and the step ladder keeps
coarsening until about 23× out — so the sheet was easy to lose by accident.

The zoom-out stop is “fit” plus half again (`SKETCH_ZOOM_ROOM`), floored at the frame
the page opens at (`SKETCH_OPENING_FRAME`) so that a small drawing cannot lock the teacher
inside a sheet tighter than the one they started on. Measuring the room against the fit
frame rather than against the drawing's own span is what makes “fit” reachable by
construction: the margin the fit adds is already counted inside the number, and both come
from one `sketchFitFrame`. The stop travels with the drawing — build outward and the sheet
opens outward. The zoom-in stop is `MIN_GRID_STEP / TARGET_CELL_PX`, the scale at which
`gridStepFor` runs out of rungs and the cells merely grow; nothing on the page is drawn
finer than that step, so there is nothing further in to look at.

Every way of zooming passes its factor through `allowedSketchZoomFactor`. The wheel, the
+/− buttons and a pinch differ only in what they hold still while scaling, so each keeps its
own anchor and none can slip past the stop — including by accumulating steps inside one
pinch, which is bounded against the frame the gesture started from. A frame that ends up
outside the range, because the drawing shrank under it, is not yanked back: it may always
move toward the range and never further from it. And since a stop nobody can see reads as a
broken button, the button with nowhere left to go goes grey and says why in its tooltip
(`sketchZoomHasRoom`).

The preview is the other half of the feature: what is about to happen must be visible
*before* it happens, or a lock feels like the editor jerking the teacher's hand. `SketchPanel`
calls `resolveDrawSnap` from the same place twice — once on every pointer move, to render a
preview, and once more, fresh, on the tap that commits — never reusing the preview state for
the actual dispatch, so a preview can never promise a placement the tap does not deliver
(the same click/preview symmetry the round-solid surface ladder below already keeps). A
resolved direction lock draws a dashed guide ray through the start point along the locked
direction, and — for `'parallel'`/`'extension'` — a second, highlighted overlay traces the
existing line the new one is locking onto; a resolved alignment draws its own dashed rail
through the other point's row or column, with that point itself haloed
(`.sketch-align-source`) the same way a direction's source line is. When a direction and an
alignment compose, both guides and both highlighted sources draw at once — the ray through
`start` *and* the rail through the aligned point — so it reads as two things explaining the
position, not one lock silently overriding the other. Landing on a drawn line highlights that line the same way, and the crossing of two of them
highlights both. A locked result
(`'point'`/`'angle'`/`'parallel'`/`'extension'`/`'align'`/`'on-line'`) and a near miss (`'grid'`/`'none'`)
render as genuinely different markers — solid and full-colour for a lock, faint and dashed
otherwise (`.sketch-snap-marker--*` in `styles.css`) — because a teacher who cannot tell a
locked right angle from an almost-right one cannot trust the tool at all. While drawing a
line, a rubber-band segment (`.sketch-draw-preview`) follows the resolved point from the
start, live.

An interactive board has no hover, so a preview needs the moves inside one press-to-release
contact to appear at all — the only window before the tap commits. Placing a point or
drawing a line therefore claims its whole press-drag-release gesture (`placeDraw` in
`SketchPanel.tsx`), the same way `'blob'` mode already claims its own drag: no slop
arbitration, and no falling back to a canvas pan once the finger travels past the ordinary
click/pan threshold — the click/pan slop (14 px on a coarse pointer) is far short of a
natural drag toward "straight up", and treating that drag as a pan would spend the gesture
before a preview ever showed. The trade-off is the one `'blob'` mode already accepted:
`points`/`draw`/`label` give up only ordinary **left**-drag-to-pan while active. Wheel,
middle-drag, the `+`/`−` buttons and “fit” stay free to navigate; on a touch screen two
fingers pan and zoom together. These temporary navigation gestures never switch the active
construction tool, so a teacher can inspect another part of the page and continue the same
polyline.

**“Pan” — the hand.** The page's own first tool (`pan`, at the head of `SKETCH_TOOLS` and
nowhere else — “Projection” and “Net” already pan on any left-drag, and a drag on the
figure turns the camera): while it is active the whole left drag moves the page and builds
nothing, and the cursor says so (`grab`/`grabbing`). It replaces a held Space bar, which
did the same thing invisibly — no button anywhere named it, it could not be discovered, and
it asked a teacher to hold a key with one hand while drawing with the other; on a touch
screen it did not exist at all. Space is now bound to nothing on this page and belongs to
whichever control holds focus.

It is also the tool “Sketch” *opens* with (`defaultModeFor` in `store.ts`; the other
drawings open with “Select”). The active tool is stored nowhere — not in the document and
not in `PresentationState`, so a task arriving by link never brings its author's tool with
it — which means every page load and every opened task starts from that default. The hand is
the right one to start from here: the first thing a teacher does with a schematic is look
around and move the sheet, and a hand creates nothing, so a stray click costs nothing, while
a page that opened on “Place point” would answer the same click with a point. The default
applies where the tool is *initialised* — a new workspace, an opened task (`apply-document`,
never `apply-saved`: acknowledging a save must not take a chosen tool away mid-lesson), and
a view switch (`modeForView`). On a switch the rule is "the default travels with the page":
a tool that is merely the *previous* drawing's own default was never chosen, so the new
drawing opens with its own — otherwise the default would hold only until the first tab
switch, and “Sketch” → “Figure” → “Sketch” came back on “Select” (the hand cannot live
on the figure and was replaced there, while “Select” is valid on the sketch and therefore
stayed for good). Anything chosen by hand that exists on the target page survives the
switch untouched; anything that does not exist there is replaced by the page default, so no
switch can leave the rail with no button pressed and clicks landing nowhere. Because the hand is a *tool* and switching tools cancels an
unfinished construction, one exception keeps the replacement honest: an unfinished polyline
(or angle mark) survives the trip into “Pan” and is continued on the way back to the tool
that owns it (`keepsPendingConstruction` in `store.ts`) — the Space bar never cancelled
anything, and going to look at another corner of the sheet must not cost a teacher their
drawing. Leaving “Pan” for any *other* tool cancels it, exactly like every other tool
change. The status strip says the construction is waiting for as long as the hand is
active, so nobody has to guess. An armed task field survives the same trip for the same
reason.

Postponed rather than built: a finer angle ladder than 45° (rejected — the request named
"horizontal, vertical, and 45°," and a schematic's own oblique-projection convention already
uses exactly those directions; a finer ladder invites more false locks for a page that
should feel calm under the pointer, not possessed by it); and extending the grid/anchor
policy to the freehand blob tool's own drag (rejected — a plane cloud is deliberately
wobbly and approximate, `sketchCloud.ts` above, and snapping its corners would fight the
tool's own point).

Placing a “Text” label selects the placed object and enters its own inspector route
immediately, in one tap: an empty label is meaningless until text is typed into it, unlike a
point or a cloud, which have a letter name and a visible shape of their own. The new label's
id is predicted in `SketchPanel.handleTap` by the same pure function
(`nextSketchLabelId` in `model/sketch.ts`) that `add-sketch-label` itself uses a moment
later when parsing that same `sketch` — there is no race, because both calls read the same
state inside the same synchronous event handler. `SketchInspector` itself moves keyboard
focus into the “Text” field (`useEffect`, keyed on the selected label's id rather than on
whether it just mounted: `TextInput`'s `autoFocus` would only fire once per session, because
re-selecting a label of the same kind reuses the same DOM node instead of recreating it) —
the teacher types without a single extra click. Focus alone is not enough for this: in a
collapsed column the field is `display: none`, focus on it does nothing, and what was typed
went to the canvas, where keys switch tools instead. So placing a label asks the column to
open (`SketchPanel.onRevealInspector` → `revealSketchInspector` in `App.tsx`) — the same
request `selectObject` already makes when a scene object is selected, down to yielding the
screen to one panel where two side by side do not fit. A freshly drawn plane cloud asks for
the same thing for the same reason: its own “Label” field also gets focus immediately. A
label that is still empty and not yet typed into is drawn not as a ghost point but as a
captioned outline (“text…”, in italics, in `SketchArtwork.tsx`): an invisible object that
can still be clicked is exactly what AGENTS.md forbids in its own line.

A cloud nested inside another must remain selectable — a large cloud drawn later must not
permanently swallow a smaller one. `blobAt` in `SketchPanel.tsx` delegates to `pickBlob`
(`src/ui/sketchPick.ts`, a pure function outside `.tsx`, so it is directly unit-testable):
among the clouds whose outline contains the click point, the one with the SMALLER area wins,
not the one drawn last. Area is computed exactly, by the shoelace formula (`polygonArea`)
over the outline itself, not approximated by a bounding rectangle — an elongated narrow
cloud has a large rectangle and a small true area, and the reverse for a near-circular one.
When areas are equal (coincident outlines), the most recently drawn one wins — the same rule
that already applied to a click with no nesting.

The one thing that beats this geometry is a plane letter **carried outside its own cloud**
(“X offset”/“Y offset”): it then lies on open paper as ink in its own right, and a click
on it must select its owner rather than the cloud underneath. "Carried out" is a property of
the label — its anchor sits outside its owner's outline — never of where the click landed.
Asking the latter handed the small cloud every click in the part of the letter's box that
pokes past the outline, including clicks plainly aimed at the big cloud around it. The answer
is computed once (`blobLabelTargets` in `SketchPanel.tsx`) and handed to both ways of selecting
a cloud — the click (`pickBlobWithLabelTargets`) and the marquee (`objectsInRect`); each used
to derive it separately, and the two drifted apart.

**Selection and object properties.** `SketchSelection` (`src/app/sketchSelection.ts`) is a
type deliberately kept separate from `SceneObjectSelection`, with its own
`liveSketchSelection` and `liveSketchSelections`, rather than a fourth variant in the
existing union. `SceneObjectSelection` is an entry point into `objectActions.ts`, into task
statement fields, and into `StatementReference`; a shared type with one accidentally
forgotten `case` would become the one thing keeping the sketch outside the solver. A single
object is selected by a tap; Shift/Ctrl/⌘ adds a tap to the selection. An ordinary drag over
empty canvas builds a marquee, while Shift+drag or the visible “Multiple” toggle let it
start even over a large object — otherwise a plane cloud could occupy the whole available
background and make a marquee unreachable. The selected object, or the whole group, moves
directly in “Select” mode, with no mandatory switch to a separate move tool; a group can be
duplicated or deleted in one action. Shared defining points of lines are moved exactly once
during a group move.
The SVG itself is keyboard-focusable: arrow keys nudge the live selection and Shift uses a
five-times larger step, with one undo entry per coalesced edit. “Objects of sketch” provides
an explicit, screen-reader-accessible list for selecting one object or building a group
without spatial hit testing.

The plane-relation workflow has the same split: canvas clicks remain the fast spatial
route, while a named checkbox list (occlusion) or radio list (perpendicular) exposes every
plane to the keyboard and accessibility tree. The choices and canvas highlights share one
transient selection. Its changing count alone owns `role="status"`; the surrounding group
and its “Done”/“Cancel” controls do not sit inside a live region, avoiding
re-announcing interactive controls on every choice.

The properties of a single selected sketch object are shown by `src/ui/SketchInspector.tsx`
— in the same “Construction” column slot as `FigurePanel` for the exact model (the left
column switches between them by `centerView`), but as a separate component with its own
action list rather than a branch inside `objectActions.ts`. For a group, the inspector shows
shared operations and a move hint, rather than inventing an ambiguous combined value for
differing properties.

The column and the rail divide the page between them: the column owns what applies to the
drawing as a whole (“Ready-made diagrams”, “Objects of sketch”, “Clear the sketch”) and the door
into one object's properties, while the rail owns the tools. `SketchOverview` used to own
both — two paragraphs, 632 of the overview's 755 characters on an empty document against
two buttons, enumerating the very tools standing one hand's width to the right, partly
under names those buttons did not carry. The pointer at the rail survives where a teacher
is already looking: `App.tsx`'s status line under the canvas says “Choose a tool in the toolbar to
the left of the drawing” for exactly the state in which no tool is chosen. What the
overview keeps is the sentence separating a sketch from computed geometry — mistaking a
schematic for a calculated drawing is this product's central confusion, and the overview of
the page that invites it is where that has to be said. `SketchInspector.overview.test.tsx`
holds both halves: the three whole-sketch actions present, full-size and confirmed where
destructive, and the prose neither losing that sentence nor growing back into a retelling
of the rail.

A compact panel right at the canvas's bottom edge duplicates a single object's frequent
properties: for a line that is type, visibility and marks, for a circle the outline style,
for an angle the arc or the square; duplication and deletion are available there too. This
is the route for a whiteboard, where going to the inspector after every selection costs more
than one direct tap. An ellipse gets separate radius and rotation handles, a cloud a size
and rotation handle. Numeric width, height and
rotation fields provide the precise keyboard route. A cloud's width and height are measured
in its intrinsic rotated frame, not in the axis-aligned bounds of its already-rotated path.
Numeric edits and direct handles use that same derived frame, so rotating a cloud never
swaps or inflates the dimensions shown in the inspector, and a later edit of one dimension
preserves the other. Handle hit targets are converted from 12–14 screen pixels through
`gridUnitsPerPixel`, so zoom never makes them microscopic or dominant. Their `begin`/`move`/`end`
actions use the same drag transaction as moving a point: however many frames the gesture
takes, Undo returns the whole transformation in one step.

**Isolation from the task.** Sketch actions (`SKETCH_ACTIONS` in `store.ts`) do not count as
editing the task: they do not reset an already-computed solution, do not mark it stale, and
do not change "the same question" for undo purposes. `questionScene`, for this check, does
not clone the scene with a blacklist of exceptions but builds an explicit projection from
only the fields the solver reads. So the sketch, `hidden`, edge styles, arrows, visual
extensions, and future presentation-only fields can never accidentally invalidate an exact
answer. Illustrating the statement is not the same thing as solving the task differently.

**Ready-made presets.** `src/model/sketchPresets.ts` holds a fixed library of six
configurations modelled on the reference page the whole feature started from (two
perpendiculars to a plane, a triangle cut by a parallel line, a line crossing a plane with
a parallel pair, a square and a trapezoid outside one plane, three parallel segments
through a plane, a quadrilateral with the midpoints of its sides). Each entry is an id, a
Russian title, a short Russian note and a `build(): Sketch` — no parameters, no solver,
unlike `model/templates.ts`. A preset is built with the ordinary point/line operations from
`model/sketch.ts` rather than written as an object literal, so its ids and point names come
out exactly as if a teacher had placed them by hand.

A plane cloud is a label for "here is a plane," not automatically an opaque sheet — the
reference textbook page draws a segment lying *in* the plane (`A₁B₁` in the
two-perpendiculars problem, `A₁M₁B₁` in the three-parallels problem) solid, exactly like
the points that sit in the same plane and are drawn as ordinary dots. An earlier version of
this library dashed any segment whose both ends sat inside the cloud; that both disagreed
with the reference and was internally inconsistent. Mere overlap therefore never creates
depth. When the author explicitly marks a line as passing **behind** a named plane,
`SketchArtwork` uses complementary SVG masks: the part outside the cloud stays solid and
only the part inside becomes dashed. Whole-line dashing remains available for a line that
is hidden everywhere (`square-trapezoid`'s `BC`, `quad-midpoints`' far side).

The cloud's own outline is never partially dashed: the model stores line-to-plane hiding,
not a general ordering between arbitrary planes and bodies. Adding that ordering solely to
decorate the far edge of a cloud would imply a depth model the flat schematic otherwise
does not claim to compute. Equal
and parallel marks are added only where a preset's own statement names the relation (a
square's four equal sides, a stated parallelism, a midpoint's two equal halves): a preset
with everything solid and unmarked would not show what a schematic is *for*. An early
version of two presets placed a trace point almost exactly at the plane cloud's centroid —
the point where `SketchArtwork` (below) always draws the blob's Greek label — and the label
sat directly on top of the point's own name; this was found only by rendering every preset
and looking, not by a passing assertion (`src/model/sketchPresets.test.ts` checks marks and
graph well-formedness, not label geometry). A later version of the same idea recurred as a
line rather than a point: `plane-perpendiculars`' own trace `A₁B₁` passes close enough to
the cloud's centroid that the label sat on the line itself, prominent once that segment
stopped being dashed (`docs`, “Do not present an approximate visualization…” is not the rule at
stake here — this is legibility, not exactness). The fix is general rather than a
per-preset nudge: `blobLabelAnchor` (`src/ui/sketchPick.ts`) steps the label away from
whichever drawn line sits closest to the plain centroid, along the direction that line's
own geometry already suggests, so any preset — or any plane a teacher draws and traces by
hand — clears its own lines without a hand-placed offset. `sketchPick.test.ts` checks this
by enumerating every preset's own blob against its own lines, not just the one preset that
first showed the collision.

`square-trapezoid` draws its square `MKLN` and trapezoid `ABCD` as one spatial
configuration rather than two shapes stacked with a gap: they overlap exactly where `M`/`N`
(the square's near side) meet `B`/`C` (the trapezoid's far side), and `MKLN` is a true
parallelogram — one pair of sides foreshortened and drawn at an angle, the ordinary oblique-
projection convention for a plane that leans away from the viewer — rather than an
axis-aligned square, which would visually contradict the statement that the square does not
lie in the trapezoid's own plane. An earlier version drew the two shapes as separate,
unrelated pictures with a true square parallel to the page; a teacher would have had to
rearrange the whole thing by hand, defeating the point of a ready-made schematic.

**Shared rendering.** `src/ui/SketchArtwork.tsx` is the pure drawing of a `Sketch` — plane
clouds, circles, strokes, lines with their marks and captions, angles, points and labels —
pulled out of `SketchPanel.tsx` so a second, static consumer draws with exactly the same
rules instead of a drifting copy. Its per-line complementary masks implement explicit
partial hiding behind one or several plane clouds; the hidden fragment and its explanatory
marks are dashed/masked together, while a vector or ray keeps the same open arrow on either
fragment. Captions remain outside geometry masks, and mask extents come from conservative
visible-ink bounds that include text, angle glyphs and arrowheads, so distant or long
annotations cannot be clipped. Hatched areas use an explicit inline SVG pattern fill,
which wins over the base CSS fill. `useId` gives every live canvas and preset preview
independent mask/marker ids.

Object-owned text uses the shared `sketchPlacedTextAnchor` / `sketchPlacedTextBounds`
helpers. `SketchArtwork` renders the adjusted anchor, `sketchDisplayBounds` fits the same
glyph rectangle, and `SketchPanel` uses it for pointer and marquee selection. A hidden
or trim-empty label is omitted by all three paths. The conservative Unicode rectangle
allows at least one em per code point, so wide Cyrillic, Latin and emoji glyphs keep their
far edge selectable without depending on device font metrics. Plane text first gets the actual line-avoiding
`sketchBlobLabelAnchor` (including visible ray/line extensions), then the authored offset;
the automatic collision rule and the teacher's correction therefore compose rather than
replace one another.

Equal, parallel and perpendicular marks likewise come from one model-space polyline
contract. Artwork mirrors those paths into SVG, while direct picking, narrow marquee and
fit bounds consume the same points. Partial occlusion renders a solid outside copy and a
dashed inside copy; a wholly dashed line renders every copy dashed. A visible tick tip or
right-angle corner is therefore never ink without an interaction target.

Freehand strokes and plane clouds share one deterministic Catmull–Rom tessellation for
their SVG path, hit testing, marquee selection and bounds. Rendering the same sampled
polyline that interaction consumes is intentional: an attractive Bezier curve with a raw
stored-point hit polygon would make visible lobes impossible to select.

Plane clouds and pencil strokes use one deterministic Catmull–Rom tessellation from
`sketchCurve.ts`. The SVG path, direct picking, marquee intersection and fit bounds consume
the same straight pieces; a smooth curve therefore cannot be visible where only its stored
control polygon is interactive. Line captions remain outside occlusion masks because a
plane hides a fragment of geometry, not the text that names the complete authored line.

`SketchPanel` wraps the artwork with pointer handling, multi-selection, transform handles,
hover, pan/zoom and the in-progress construction previews; selected relationship candidates
are rendered by the same artwork as highlighted plane clouds. The navigation hint adapts to
the last pointer family (wheel and middle-drag for mouse, two-finger pan/zoom for touch)
rather than advertising an unavailable gesture, and names “Pan” beside them. The preset picker
(below) wraps
it with nothing at all. A point's
displayed name runs through `displayName` (`math/format.ts`, `A1` → `A₁`) here, matching how
the exact scene labels its own vertices — a preset is the first place a sketch point is
routinely named with a subscript, and the raw string had looked wrong next to the scene's
subscripted labels until this was added.

**Choosing a preset.** “Ready-made diagrams” lives inside `SketchInspector.tsx`'s own overview
(`SketchOverview`), not in the document-wide template list (`FigurePanel`'s `TEMPLATES`
picker): a preset belongs to the sketch page the way `model/sketchPresets.ts`'s import
boundary keeps a sketch off every exact-model surface, so a sketch-only choice does not
leak onto the figure's own chooser. Picking one opens `SketchPresetPicker`, a local route
inside the same component (`presetsOpen` state, reset if the canvas selection changes
under it) showing every preset as a card with its title, its note, and a small
non-interactive `<SketchArtwork>` preview — a name alone does not distinguish “two skew lines”
from “three parallel lines”, and a picture is the honest way to show
what a preset actually is before a teacher commits to it.

Inserting a preset **replaces** the whole sketch — `insert-sketch-preset` in `store.ts`
overwrites `scene.sketch` outright, one dispatch, one undo step (`SKETCH_ACTIONS` again, so
it neither invalidates a computed solution nor forces “Solve” again). Replacing, rather
than merging a preset's points into the existing coordinate space, keeps every preset's
hand-placed geometry intact and avoids inventing a merge policy nobody asked for. Because
this can silently discard a teacher's own drawing, it follows the same precedent
`taskReplacementConfirmation` (`app/taskChange.ts`) set for replacing a task: silence while
there is nothing to lose (`isSketchEmpty` in `model/sketch.ts`), a confirm/cancel modal
otherwise (`sketchPresetReplacementConfirmation` in the new `app/sketchPresetChange.ts`,
`ConfirmModal` from `ui/Modals.tsx`). The picker itself stays open after a decline, so a
teacher can try another preset without reopening the chooser.

## Temporary notes over the live scene

“Annotations” in the drawing's header opens a temporary notes session in ordinary preparation and in
the solution walkthrough. It never changes the walkthrough and never replaces the live scene with a
captured image. Pencil, translucent marker, text, eraser, Undo, Redo and reversible Clear
are available in the existing fixed-width tool rail. “Back to figure” ends editing while leaving
completed notes visible; “Hide annotations” removes the passive overlay and “Show annotations”
restores it. The editing hint states that notes are fixed to the screen and do not
follow the figure; the secondary hint says that they disappear on a new task or reload.

The overlay owns one uniform two-dimensional reference frame established when notes open.
`fitInkWorkspace` fits that frame and completed notes into the viewport on resize, preserving
their screen-space relationship without independently stretching either axis. Camera orbit,
zoom, construction and representation changes do not alter note coordinates. While editing,
only the note stage and its controls accept note input. Returning to the figure makes the
overlay passive and pointer/focus transparent, so ordinary scene picking, camera gestures,
keyboard shortcuts and dialogs retain their existing ownership. An outside control first
finishes valid text editing; an invalid unfinished editor keeps ownership. Escape cancels an
unfinished stroke or text edit, then ends note editing without erasing completed notes.

The session is workspace state above the conditionally mounted `ScenePanel`: it survives
leaving the figure tab, hiding the paired figure, representation changes, entering and leaving the walkthrough,
ordinary geometry edits and Save/Save as. Actual document replacement, including reopening
the same saved document, starts a fresh session; reload naturally starts empty. Notes never
enter `Scene`, `PresentationState`, document history, draft persistence, exports or shares.
The persistent Sketch page remains the route for schematic work that belongs to a lesson.
`sceneInk.ts` keeps the disposable item/history types, frame fitting and continuous eraser
intersection arithmetic independent of the document and exact model. Stroke rendering and
picking use the same smoothed curve; coalesced samples are filtered in screen pixels and
unfinished gestures are cancelled on pointer cancellation, lost capture or resize.

## Dimensions and the magnitude of length

Geometry is always computed in dimensionless coefficients, and a magnitude is restored at
the boundary of presenting the result. The magnitude (`MeasureScale`) comes in three kinds
and differs in exactly two things — a label and whether a normalizing step is present:

- `plain` — numbers as they are, no label;
- `symbol` — coefficients of an unknown `a > 0`; the solution begins with the step
  `X=x/a`, because the pupil must see where the dimensionless numbers came from;
- `unit` — an ordinary unit of length (mm, cm, dm, m); the coordinates are already real
  numbers, there is nothing to divide by, so there is no normalizing step and only a
  label is added to the answer.

The power is the same in every case: length is first, area is second, volume is third,
angles and ratios are dimensionless. A plane's equation is not a length: `symbol` rewrites
it in normalized coordinates, `unit` labels it with nothing at all. Coordinate-equation
emitters choose their variable symbols structurally through `coordinateSymbols`: X/Y/Z
in symbolic scale, x/y/z otherwise. This applies equally to plane answers and intermediate
planes in distance and section proofs. Finished TeX and point names are never rewritten
with a token-matching regex.

The unit is stored as a code (`cm`), and the label is chosen at output time
(`src/i18n/locale.ts`). The interface, generated explanations, built-in problems and help
are localized together through `src/i18n/messages.ts` and the reviewed English catalog.
The symbol `a` remains a mathematical variable (italic in LaTeX), whereas the unit is set
in upright type via `\text`.

### Interface language

Language belongs to the browser, never to a lesson or account. An explicit choice in the
language selector (showing “Русский” and “English”) under “More” → “Settings of this device” in
the top bar overrides automatic selection and is
remembered in
local and session storage; a `lang=ru|en` URL parameter supports account email links and
browsers that block storage. Without a choice, all fifteen former Soviet republics
(RU, BY, UA, MD, EE, LV, LT, GE, AM, AZ, KZ, KG, UZ, TJ, TM) default to Russian. Russian
among `navigator.languages` also selects Russian anywhere else. All remaining visitors
open directly in English, without a language dialog.

The cloud build can request `/api/locale` without credentials. Fastify uses its existing
local country database, returns only the country code, and does not record the lookup.
Browser preferences decide when the lookup is unavailable or exceeds the startup timeout;
the offline build makes no country request. A successful lookup is kept on the device under
its own key, separate from the explicit choice, and the next open uses it without waiting;
the lookup is repeated after the page has loaded, for the open after that, and never
changes the language of a session that has already started. A failed lookup is not kept. IP-based country reflects the connection and
can be affected by a VPN. Browser language reflects configured preferences, not nationality.

`localeReady` resolves before translated static metadata is evaluated. Both dynamic entry
imports and the translation module’s top-level await enforce this in the single-module
offline build. A manual switch reloads the page only after the local draft has a confirmed
durable save, or while the board still has no authored work. Document and local undo
history survive; transient annotations, camera pose and answer/step progress have the
same lifetime as an ordinary reload. Existing temporary annotations require confirmation
before a manual switch. The selector’s hint
explains the reload, and the control waits for a durable save when storage is unavailable.

### The page before the application starts

A crawler that barely runs scripts, and the preview a messenger builds for a shared link,
see only the served document, so it is not an empty `#root`. `src/i18n/sitePage.ts` holds
the texts of that document in both languages and renders its two pieces: the head (title,
description, canonical and `hreflang` links, Open Graph and structured data, icons) and an
introduction inside `#root` — heading, lead, features — which React replaces when the
application mounts. The same texts set the tab title and description after start-up
(`initializeLocale`). The module imports nothing from `messages.ts`, because the Vite
configuration, which also loads it, cannot evaluate that module's top-level `await`.

The introduction is a crawler's text and a fallback, never a loading screen. It sits in the
document as ordinary text, but it is transparent for three seconds (`opacity: 0`, then a
zero-length animation that reveals it): a visitor whose application starts never sees it,
and one with no JavaScript or a bundle that did not arrive sees it after those three
seconds. What a visitor sees while the application starts is the application's own
background, painted by the stylesheet inlined in the head. Before that stylesheet's first
paint a small inline script in the head applies the stored theme, by the same rule as
`readStoredTheme()` (`app/themeStorage.ts` holds the storage key and the script text, and
`theme.test.ts` runs both against the same cases), so a stored dark theme does not open as a
white page. The inline script sits outside the fenced head block, so the self-contained
`app.html` keeps it. Both waits inside the application — for the first answer about the
account and for the stored work to be read — show one surface (`ui/OpeningGate.tsx`): the
full-size background, with its `role="status"` sentence made visible only after half a
second, so a normal start shows no text at all.

Each language has its own address, because Googlebot renders from an English-speaking
connection and would read the bare address as English: `/stereometry/` is the Russian
page and the automatically detecting `x-default`; `?lang=ru` and `?lang=en` are served from
`index.ru.html` and `index.en.html`, each canonical for itself, all three listing the same
alternates. The build (`vite.config.ts`) writes the two extra documents from the finished
`index.html` by swapping the fenced head block, the fenced introduction and the `<html>`
tag, and fails unless each swap hits exactly once; `infra/Caddyfile` selects the file by
the `lang` query. The preview and development servers have no such rule and serve the
Russian document at every address. `public/` carries `robots.txt`, `sitemap.xml`,
the favicons and `og-image.png`; the host also answers the first, the second and the two
favicons that crawlers ask for at the domain root. The self-contained `app.html`
(`scripts/pack.mjs`) drops the search block and the introduction: its canonical and icon
links point at the website, not at a flash drive.

A `?lang=` address is the one query that does not suppress the first-visit welcome
(`app/welcomeEntry.ts`): its visitor is a newcomer from a search result. The service
worker stores a response as the offline copy only when its final path is the application
page, so the privacy policy and the terms, which share its origin-wide scope, never replace it.

Translation applies only to product-owned source messages. Interpolation preserves object
names and expressions; complete built-in statement templates are translated before typed
reference compilation. Authored statements, scene names, publication text and comments
remain verbatim. Mathematical codes, exact definitions, formulas and reference ids do not
change with language. Context keys distinguish product labels whose Russian wording has
multiple meanings. API requests carry `Accept-Language` for error responses and account
emails; the server selects each request’s language independently. Permanent cloud refusals
retain their error code and original language locally, so their recovery advice can be
displayed in the selected language after a switch.

A given is stated in the same magnitude as the answer it leads to: the generated
statement and the figure card label a template's own size the way the solution labels its
result, so “edge length = 4 cm” stands beside “V = 48 cm³” instead of a bare 4 beside a
labelled answer. `ParamDef.kind` decides which parameters this reaches — `'expr'` is a
length (`a`, `b`, `c`, `h`, `r`) and takes the label through `dimensionalPlain`; `'choice'`
is not a magnitude at all, an n-gon's side count or the coordinate origin, and stays bare
under every scale including `symbol`. A choice may itself be a stated given (`given`: an
angle, “vertex A₁ projects onto the midpoint of AB”); it is then rendered by its option label,
never by the stored code and never with a unit. `statedParams(template, values)` is the
active list the generated statement enumerates. Switching the set of givens regenerates
untouched product wording. A known library recipe also becomes generated scene wording
when its construction premises or completed task object selections change mathematically;
renaming, appearance, equivalent selections and incomplete field entry retain the recipe.
Teacher-authored text remains verbatim, with a now-inactive
parameter reference marked unavailable and an explicit repair hint. Legacy prose without
a generator identity remains verbatim even when its old edited flag is false. Generated
givens use whole `parameter` references flagged `clause`, so both the mathematical label
and its value remain live. A `'phrase'` choice may carry its own wording (`statedClause`),
so projection into base vertex A reads “lateral edge AA₁ is perpendicular to the plane of
the base”. `templatePresentation.ts` resolves explicit native-point label metadata against
the current vertex names. The editor, statement references and variant labels share that
presentation; a rename changes “AB” to “XB” without analysing translated prose or storing
labels in the document. `resolveStatementReference`'s
`'parameter'` case
(`src/tasks/statement.ts`) and `parameterSummary` (`src/ui/FigurePanel.tsx`) both branch on
that `kind` rather than on a list of parameter keys, so a template adding another length
parameter is labelled without teaching either place its name.

Round templates accept radius or diameter, a cone's height, slant height or supported
inclination angle, and a cylinder's height or axial-section diagonal. `roundTemplateGivens`
verifies radius and axis provenance separately against the exact template before those
inputs may justify a dimension. Generated descriptions state the selected givens; derived
radii and heights enter the proof through explicit prerequisites. Changing a body's radius
or axis withdraws any template premise that depends on it. A derived height requiring the
radius also includes the radius derivation, even when the final task does not ask for it.

Generated scene statements identify the mathematical figure kind and include definitions
of auxiliary points required by the task, in dependency order. Figure and point references
may carry `definition: true`; the description is resolved from the current scene rather
than stored as translated prose. This keeps a regenerated library task's construction
premises after its selected givens change. A definition without a complete supported
mathematical description is marked unavailable for explicit repair; resolved coordinates
are never substituted as newly authored givens. Coordinates that a teacher explicitly
entered remain coordinate givens. Authored statements and untouched library recipes keep
their original wording.

A round body states its sizes inside its own description rather than in a list beside it,
so the rule reaches them there: `statementBodyText` (`src/tasks/bodyStatement.ts`) takes
the magnitude and writes “cylinder OO₁ with radius 2 cm, height 5 cm” above “V = 20π cm³”.
Only a number is labelled. A radius named by two points or by an inscribed circle of the
figure is a name, and the coordinates the description falls back to when a redefined axis
withdraws the declared height (D-012) are a reading of the frame rather than a length —
«O₁(0; 0; 7)» keeps its bare triple whatever scale the document carries. A task-book card
previews the entry itself, which is written in plain numbers, so the library passes the
plain scale explicitly; the magnitude belongs to the document the teacher opens it into.

A full algebra of expressions with independent `a`, `b`, `h` is deliberately absent. The
dimensions code lives in `src/math/dimension.ts` and `src/solve/dimensions.ts`.

## Visibility

Visibility rules are shared between the 3D scene and the orthographic projection.

- What occludes in the scene is the polyhedron and the round solids together
  (`Occluders`).
- The visibility of a convex body's edge is determined by the orientation of its
  incident faces; when round solids are present, the edge is also cut by the shared
  rule, because a sphere can occlude an edge too.
- An arbitrary segment is split at the exact points where occlusion may change, after
  which each interval is classified separately.
- Checking an arbitrary point uses the intersection of a ray with the convex body's
  half-spaces.
- The scene asks the shared rule with a point eye in perspective and a parallel eye in
  parallel projection (`eyeOf`) — the same kind of eye the orthographic drawing uses.
- Dashing is on by default, but can be turned off as a presentation choice.

- A round solid's net is computed by its own module (`geometry/solidNet.ts`): it has no
  faces that can be walked by an adjacency tree, but the lateral surface of a cylinder
  and a cone can be unfolded. A sphere refuses: its curvature is nonzero, and by Gauss's
  theorem no piece of it coincides with a piece of a plane.
- A round solid's orthographic drawing is built from the body itself: the base is a view
  across the axis (a cylinder stands as a rectangle, a cone as a triangle) or along it,
  because the body has neither faces nor vertices.
- A round solid answers the same questions with quadratic equations
  (`src/geometry/quadric.ts`): a ray against a sphere, a cylinder and a cone, the shadow
  boundary, and the silhouette.
- The body's silhouette: the visible generators of the outline are always visible, the
  base circles are split into pieces, and the sample is taken on the circle itself — the
  midpoint of the chord lies inside the body.

The geometric rule lives in `src/geometry/visible.ts`; Three.js applies it in
`src/scene/viewport.ts`, the projection in `src/geometry/project.ts`.

### Hidden constructions

Occlusion answers the question "is this visible from here," while hiding answers the
question "do we draw this at all." The latter is decided by `src/app/visibility.ts`, and it
is decided once for all three drawings: `hiddenObjects(state)` returns one set of
identifiers per kind, and `App` subtracts them when assembling `RenderFigure`. From there, the scene,
the net, and the orthographic drawing are all assembled from this one record, so they cannot
answer "is the object gone" differently, and ray picking is arranged the same way: whatever
is missing from `RenderFigure` is also missing from `pick` — a hidden object stops being an
active area. The crossing candidates a click snaps to obey the same rule and ask the same
question: `collectCrossings` is given `hiddenObjects(...).segments` and leaves those lines
out, so a click on a visible line cannot be pulled to its crossing with an invisible one and
the ghost label cannot name a line the class does not see. The task override comes with it —
a line the statement or a task field names is drawn whatever its flag says, and keeps its
crossings.

Hidden-ness is a field of the object itself (`hidden?: true` on a point, segment, circle,
polyhedron on points, section, and body), so it survives saving, a share link, and a file, and is undone by the ordinary
Ctrl+Z. The `set-object-hidden` and `show-all-objects` actions change the document and bump
the revision, but belong to `VISIBILITY_ACTIONS` and therefore do not reset a completed
solution: removing a construction from the drawing is not the same as solving the task
differently.

Two rules live in this same module and nowhere else. **Hiding does not propagate:** exactly
the named object is removed, while a segment with a hidden endpoint and a body with a hidden
center stay on the drawing — otherwise something nobody asked to hide would disappear.
**The statement outweighs hiding:** an object named by the statement, or standing in a task
field, is drawn regardless of the flag, otherwise the solution hint would point at nothing;
the “Hide” action is unavailable for such an object and states the reason.

Only constructions can be hidden. A polyhedron's vertex, edge, and face receive no such
action at all (`hideableRef` returns `null`), and a document with `hidden` on a vertex is
rejected with a path to the field: the figure is defined by its vertices (D-030), and a
"hidden vertex" would mean a different figure.

### What is selected under the pointer

What gets selected is what is drawn (D-073), and targets fall into two kinds. Thin ones —
a point, a segment, a circle, a section's outline, and a round solid's silhouette — keep view
priority at any depth: each has its own place on screen, and hitting it is unambiguous even when the line
passes behind a face or inside a body. Area targets — a face, a round solid's surface, and a section's fill —
compete by depth, and the nearest one covers the rest. This has consequences: a point can be
placed on a segment drawn inside a sphere; a sphere standing in front of a polyhedron wins
over the face behind it; and a sphere inscribed in a polyhedron is selected by its own
silhouette — the fill of the face in front of it is nearer and so claims the click for
itself. A convex body's face turned away has no screen area of its own at all, and is not
selected through the drawing; its vertices and edges — thin targets — are still reachable
through it, and the face itself is present in the object list.

A round solid's silhouette is searched for not by a ray but on screen, with the same radius
as a point (10 px mouse, 20 px touch), over whichever pieces are drawn right now: it depends
on the camera and is rebuilt together with the hatching.

The “Fill surfaces” toggle removes the fill from faces and from round
solids — in the scene and in the orthographic drawing (D-005). An unfilled surface stops
being a click area: the lines, points, and silhouettes remain, and they are what gets
selected straight through. A body shown as a wireframe is selected by its own silhouette,
and highlighting — for hover and for selection — follows that same silhouette: filling a
surface that is not on the drawing would bring back the fill that was removed. The halo
depends on the camera the same way the silhouette itself does, and is rebuilt together with
it.

Round solids have a separate closed picker because their visible material deliberately
omits caps. A surface click is stored as a relation to the surface, and which relation
depends on the snapping switch.

With snapping on the click lands on a ladder of 15° angles, so the point can be called by
the quantity a statement names. On a sphere the latitude and the longitude are rounded
separately (`sphere-angle`): that alone gives the equator for any |φ| < 7.5° and the
coordinate planes for the four longitudes, and the pole is its own rung because there is
no longitude there. On a lateral surface it is the angle around the axis plus a share of
the height taken from the same useful fractions as a point on an edge (`side-angle`), so
“divides the generatrix 1 : 2” is one click. A click closer to the edge of a base disk than half
a grid step lands on the drawn circle itself (`rim-angle`) instead of sliding inside the
disk. `cosDeg` is exact on multiples of 15°, so every such point is exact; 72° and 36° —
the inscribed pentagon and decagon — are outside the ladder and are refused with a reason
rather than approximated. The cost is a longer coordinate label: the ladder brings
ℚ(√2, √3) and doubles the number of terms, which shows on a body whose radius is itself
radical.

The label remains exact rather than dropping terms or pretending the value is unavailable:
the invariant keeps the former 48-character bound for ordinary radii and an explicit
64-character bound for a radius containing two radicals.

With snapping off the click keeps the chart record (`on-body`): rational coordinates on a
base disk or a rational stereographic chart on a lateral surface or sphere, written as
decimals. That is what serves free dragging across a surface, and it is what documents
written before the ladder hold — the chart definition stays legal and is not migrated.

The resolver reconstructs every one of them from the body's exact axis and radius, so a
resize moves the point with the surface. A frame that cannot be normalized in the
supported exact number field is refused rather than replaced by a floating approximation.
Pointer preview runs that same click conversion and resolves the resulting definition
before rendering anything. It highlights the exact base, top, side, or sphere under the
cursor; point and segment modes also show the snapped marker and its exact coordinates.
The preview therefore cannot promise a different point from the one the click will create.
A click also takes an existing drawn point of that body instead of creating a second one
when that point is closer to the pointer than the snapped place would be — otherwise a
click on a point written by the older chart record would drop a twin a degree and a half
away. “Drawn” includes the task override of a hidden flag, and excludes a truly hidden
point so it cannot become an invisible active area. Pointer preview makes this same
visibility and proximity choice, including its exact position and coordinate label.

## Lines and vectors

The hull's faces are the sole source of topological edges. `Scene.segments` stores the
teacher's own constructions, while an edge's presentation is kept separately, keyed
canonically by its endpoints. So deleting a construction can never change the wireframe,
and the scene, the net, and the projection all get the same set of edges.

Color, thickness, extension, and an arrow are a line's presentation, and a topology edge
has all four of them in `EdgeStyleOverride` (`extend`, `arrowTo`) exactly as a drawn
segment has them in `Segment` (`extend`, `arrow`). An arrow at end `b` turns a drawn line
into a directed vector `a → b`; reversing it swaps the stored ends. An edge has no ends of
its own — its key is sorted by id — so it names the end the arrowhead stands on, and
reversing moves the arrow to the other end. `arrowTo` must be one of the two ids in the
key. A vector and an extended line are mutually exclusive on both: a line has no endpoint
arrow, and the store and the parser each enforce it.

None of this makes an edge a construction (D-030). The line still comes from the hull's
faces, nothing is added to `Scene.segments` — `withSegment` still refuses a second segment
over an edge, which is what keeps one line from having two colours and two answers to «is
it visible» — and an edge still cannot be hidden or deleted (D-055). What is stored is how
the hull's own line is drawn, beside the colour and the thickness that were already there.
“Extend edge AB” is the first move of the school trace method, and that is what it
buys.

A continued edge is therefore called what a continued segment is called: `segmentNames.ts`
holds the one rule, and a plain edge is “edge AB”, an extended one “line AB”, one with
an arrow “vector A → B” in the arrow's own order. The inspector heading, the context menu,
the object catalogue, and the strip under the drawing all read it there. The callout that
explains why an edge cannot be deleted names the line it is drawn along (“The line runs along a
polyhedron edge”) so that it never calls the object by a second noun.

The continuation is an `ObjectAction` (“Extend the line” / “Remove extension”), offered
identically for an edge and for a segment, and so reachable from the inspector and from the
context menu without a second command model (D-072). The arrow stays a choice in the
inspector, because a single press cannot say which of the two directions is meant, while
“Reverse vector” turns an existing one round.

The dashed continuation is drawn by the 3D scene and by the orthographic drawing, each of
which also stretches its picker over it, so a point placed beyond a vertex is an ordinary
`on-line` point with a share outside [0, 1] — or, where the continuation actually meets
something, the crossing itself. Both drawings continue a line by the same rule: far enough
to leave the figure, never less than half the line's own length, never endlessly, because a
drawing shows where the line goes and an endless one would only push the figure into a
corner — and, whatever those come to, far enough to reach whatever stands on the line
(`standingReach` in `geometry/continuation.ts`). That last demand is not a nicety: the trace
of a cutting plane is built past the end of a line, and dashes stopping short of it say the
point is not on the line at all, which no sentence in the panel can undo. The answer is a
share of the line's own length, so the spatial scene and the flat drawing reach the same
place — a parallel projection is affine, and a share is the same on the plane as in space. In the scene that span is `Viewport.lineSpan`, which the dashes, the click
picker, the selection halo and the hover halo all take, so that what is drawn, what takes
a press and what lights up under it are one object; on the flat drawing it is
`ProjectedContinuation` (`geometry/project.ts`), one record per line carrying both ends in
the drawing *and* in space — the projection is affine, so the share past the end is the
same in both — and the panel renders and hit-tests from that one record. A continued line
also keeps its own thickness in its dashes: “Make the line bold” makes a line bold, not
the middle of one.

The net does not draw continuations, and will not: it develops a surface, and a line
continued past its ends leaves that surface after the first fold. The net also draws a
figure's edges as the fold and cut lines of its sheets and has never carried an edge's
presentation at all; the orthographic drawing carries an edge's colour, thickness and
arrow, because it draws every edge from the same `RenderFigure.segments` record.

A thickness on either flat drawing is a class and never an attribute (`flatBoldClass` in
`ui/flat.tsx`, `.flat-bold` in the stylesheet). All the widths of both drawings live in
CSS, in screen pixels stepped by `--flat-line`, and an SVG presentation attribute loses to
any CSS rule — so `stroke-width="4.5"` on a line already classed `.proj-drawn` did exactly
nothing, and “Make the line bold” reached the scene and neither flat drawing. The test
that was supposed to catch it read the attribute back, which is why it never did: what a
width test may assert is the width the browser computes.

Where two lines land on one place of the flat drawing, the place keeps the visibility of
the best line there — a solid edge does not turn dashed because something hidden lies under
it — while the line that survives is the teacher's own drawn one, because its colour,
thickness and arrow are a statement nothing else makes. Looking at a cube along its base,
the diagonal AB₁ lands exactly on the edge AB, and dropping the drawn line there let one
drawing answer «this object is gone» while the catalogue and the scene still had it.

The crossings a click is drawn to are collected over **both** kinds of line.
`collectCrossings` (`src/model/crossings.ts`) takes the hull's edges beside
`Scene.segments`, and its result is keyed by `canonicalEdgeKey` of the two ends rather than
by a segment id, which an edge does not have: the click path, the pointer preview and the
context menu all ask for the line they are over by that key. Drawn×drawn, drawn×edge,
edge×edge and every line against every face plane are collected, over the same span a drag
allows — three lengths back and four forward — so the candidate beyond a vertex exists
before the line is continued, and continuing it only stretches the picker over a candidate
that was already there. Two edges of a convex polyhedron never cross strictly inside both of
their lengths — they share a vertex, which is a vertex and not a find, or they are skew — so
edge×edge earns its place precisely on the continuations.

That is thousands of pairs on a forty-vertex figure, and each exact solve divides twice in
the radical field. So a numeric shortlist stands in front of it: the same 2×2 system in
doubles, rejecting only pairs whose nearest points are far apart or whose shares are far
outside the span, with tolerances six orders of magnitude wider than the rounding involved,
and passing a nearly parallel pair straight through because the exact solve throws one out
before it divides anything. Pairs sharing an end id, and a line with an end in the face's own
corner, are dropped exactly rather than numerically. The exact computation keeps the final
word on everything that survives, and the shortlist may never turn a real intersection into a
missed one: `src/model/crossings.test.ts` proves that by comparing the whole result against
an exhaustive pass with no shortlist at all, over a set of figures and their webs of ratio
points, rather than over a chosen example. It caught one such loss while this was being
written: the span cutoff divides by the line's squared length, a hexagonal prism's edge
meets a face plane at a share of exactly four, and taking that length from the rounded
coordinates instead of from the exact dot product moved the share past the boundary and
dropped the candidate.

A candidate captures a click within a fifth of the line's length, and that tolerance now
reaches every edge of every drawing, so a click meant for a place *on* an edge must not be
pulled to a crossing standing just past its vertex. On a convex polyhedron it cannot be: a
face plane never cuts an edge between its ends, and two edges meet only at a shared vertex,
which is discarded. That leaves a distance, and the same test measures it over the whole
template library instead of arguing about it — the nearest candidate beyond an edge stands
more than half an edge away.

An arrow on an **edge** does not shorten the edge. A drawn vector stops short of its end
to make room for the head, but an edge ends at a vertex where other edges meet, and the
same concession would leave a hole in the wireframe. In the scene and in the orthographic
drawing an edge is therefore drawn full length with its arrowhead at the vertex.

A **line through a point parallel to another line** is drawn as the chord it cuts from the body
(`planParallelLine` in `app/parallelConstructions.ts`, geometry in `model/parallelLine.ts`).
`lineThroughBody` meets the line with the plane of every face it is not parallel to and keeps a
crossing when it lies in the *closed* face polygon, by exact signs; a convex body gives none,
one (a touch, refused) or two — the ends. An end is a vertex (reused), a point strictly inside
an edge, or a point strictly inside a face, and the last two are the intersections the model
already has: `cross-lines` and `cross-plane` whose first line is «through K, parallel to SC»
(`along`). The end that is K itself is K, and a K outside the body draws the line from itself to
the far end of the chord. The line is an ordinary drawn segment between the ends, so it is
continued and crossed like any other (`collectCrossings` finds its crossings with the edges
and the face planes). It has no dashed style of its own: a dash means «hidden from here»
(D-070), so only the part of a chord that runs behind a face is dashed, by the ordinary
visibility rule, and a line standing in front of the body is solid. An edge, a line already
drawn and a K on the line itself are each refused before the press.

The pure part of this planner and of the projection lives in `model/parallelPlans.ts`: `planChord`
(the chord, its ends as points already standing or to be added, whether it is an edge) and `planImage`
(the image of one point on a plane a record writes, or that it is its own image). It has no words of the
press: the press (`planParallelLine`, `planProjection`) adds “has already been drawn”, “This
straight line is the edge of”, the
button's label and the selection, and the construction tasks (`solve/constructionTasks.ts`) add the
answer. The geometry's refusals are the core's sentences, so the press and the task cannot disagree.

**Projection along a direction** is the same intersection turned round: the image of a point X on a
plane π along SC is `cross-plane {a: X, along: [S, C], …π}`, where π is a face, or a section's plane
with the section's `shift` when the plane of a polyhedron's section has been moved. A moved
section of a round solid is refused, because the point's resolver moves a plane over the
polyhedron and would put the image on another plane. A direction parallel to π has no
projection, and a point already in π is its own image. An image that coincides with a point
already on the drawing is that point, and nothing is built. A **figure** is projected by its
points: a segment by its two ends, joined (a segment along the direction collapses to a point
and is refused), a section by its corners — lettered first, in the same step, when they are not
(`planSectionParts`) — with the images joined in the section's own order; a section parallel to
the direction would project into a segment and is refused too. A plane that is a moved section
is read from the section itself, not copied, so the images follow its move.

The **segment between two lines parallel to a third** (`planSegmentAlong`) is the same pair of
intersections twice: P is the first line's crossing with the plane through the second line
parallel to the third (`cross-plane` in its `parallel-line` form, so that plane's own refusals
apply), and Q is the crossing of the line through P parallel to the third with the second line
(`cross-lines` with `along`). It is refused when the first line is parallel to that plane, when
the two lines meet (P = Q, the segment is a point) and when the third line is parallel to the
second or in one plane with it. The three actions are offered on each of the objects they start
from, in the inspector's group — and from a line also in the context menu, beside the
intersection of two lines — and none stores anything but points and segments.

A face's colour (`Scene.faceStyles`) is the same kind of record as an edge's presentation
and is there for the same reason: the face itself is never stored — it comes out of the hull
(D-030) — and the entry only dresses the surface the hull already draws. “Color a face ABCD” is
how a teacher points at one without a laser pointer, and it asserts that nothing
was constructed. The key is the face's vertex ids sorted (`canonicalFaceKey`), because face
identity is cyclic and orientation-free: ABCD, BCDA and ADCB are one face and must be one
key. What the face is *called* stays a separate question, answered at display time by
`faceRefsForDisplay`.

Nothing is refused and nothing cascades. A key whose face the hull no longer has simply
colours nothing, exactly as a stale `edgeStyles` entry draws nothing; that tolerance is what
lets a teacher edit the figure on the fly without the file turning invalid. “Normal” is not
a colour but the absence of the record, and the parser refuses `color: 'default'` so that
“not colored” has one spelling.

The colour reaches every drawing that draws a face: the scene, the orthographic drawing and
the net's sheet — a coloured face on the net answers “where this face is on the net”, which is
worth having. **The “Fill surfaces” switch does remove it**, and that is deliberately
the opposite of the rule a section's fill follows. The switch says the body is not opaque, so
an unfilled face has no surface left to colour; a section is the teacher's own mark, not a
claim about opacity, and keeps its fill. The scene expresses that difference as two groups —
the painted face lives in `facesGroup`, which the switch hides, while a section's fill has a
group of its own. The switch does not reach the net at all (D-005), so a coloured face stays
on the sheet there either way.

A face circle (`Scene.circles`) is a construction of the same rank as a segment: the scene
holds its meaning — which of the two circles, and on which face — while `resolveCircles`
produces the geometry (center, plane, and the radius **squared**). Squared, because r²
remains in exact numbers even where r itself is not expressible; the root is taken at the
presentation boundary, and that is also where "≈" appears. A circle gets its visibility
from its face as a whole: it lies in that face's plane, and a convex body's face facing the
viewer is entirely visible. On the net, the circle remains a circle (unfolding a face is a
rigid motion); on the orthographic drawing it becomes an ellipse — the parallel projection
of a circle is exactly an ellipse, and `geometry/circle.ts` provides its axes.

Face-circle points use `PointDef.on-circle`: a circle identity plus a rational
stereographic half-chart (`chart`, `u`). `model/onCircle.ts` seeds the circle frame from a
face vertex for a circumcircle, or a perpendicular foot on the first side for an incircle.
The equal-length radial basis does not require extracting the circle radius; normalizing
the plane normal still requires an exact supported length and otherwise refuses. Numeric
pointer positions choose chart parameters, while all resolved points satisfy the circle
plane and radius exactly. Snapping uses a quarter-step rational chart grid; it makes no
claim about a named angle. Moving the point uses the same conversion in the circle plane.

`app/circlePlacement.ts` is shared by previews, tool clicks, and context placement. A
visible existing point may be reused at a click; hidden points are not unexpected targets.
The contour participates in point and segment tools in 3D, the net, and the projection,
including the part of a circumcircle outside its face. Edge-on views refuse an ambiguous
placement instead of inventing depth. Circle-supported points and coplanar segments carry
host-face metadata into unfolding so outside-face constructions follow the same rigid face.

`app/circleConstructions.ts` plans semantic inspector actions atomically: all incircle
contact points, radii to contacts or circumcircle vertices, a radius to a chosen point,
and the diametrically opposite point. Contacts reuse `foot-line`, centres the corresponding
face-centre definition, and antipodes `reflect-point`. A semantically different point at
the same location blocks a named construction with an explanation: reusing a coincident
midpoint could lose tangency after resizing, while creating a twin would hide the conflict.
Existing matching definitions are reused and explicitly requested hidden constructions are
restored. The incircle's contact with a side and its unique intersection with that side's
line are also provably the same construction, so either authoring order reuses the point.
One action produces one undo step, including its supporting points.

When a face's incircle and circumcircle have the same centre, their shared point uses
`face-common-circle-center`. Creating the second circle can strengthen the existing
centre definition to this explicit common-centre assertion, preserving its id and name.
The resolver checks both exact centres every time: a later deformation that separates
them makes the common centre and its dependants unavailable, rather than moving radii
from an unrelated centre. A coincident generic face centre can be strengthened only when
this same exact common-centre assertion holds. The inspector shows and removes the one
shared point through either circle; deletion names the dependent contacts and radii.

`PointDef.cross-circle` records a circle and two line points plus an ordered intersection
branch. `model/circleIntersection.ts` handles coplanar secants and tangents as well as a
noncoplanar line meeting the circle plane. It refuses a required unsupported exact square
root and treats no intersection separately from an unsupported computation. The first and
second branches follow the parameter along the named directed pair; a vanished second
intersection remains visibly unavailable rather than silently jumping to the tangent point.
The line is named on the drawing rather than through a form: “Construct intersection points with a
line…” among a circle's actions and “Construct intersection points with a circle…” among
a line's are one and the same entry of `multiObjectActions`, started from either end
(D-093). That entry and the reducer share `app/circleIntersections.ts`: all new
intersections are one undo step, and a line endpoint already constrained to this circle is
reused without inventing a duplicate intersection definition. The inspector form this
replaced — two drop-down lists of points — could also name a line through two points with
no segment drawn between them; that case is now reached by drawing the segment first,
which a lesson wants visible anyway.

Circle identities participate in the same dependency graph as bodies and points. Removing
a circle removes definitions that refer to it and their dependants, with the same named
confirmation through face and circle actions. Its independently defined centre and
perpendicular feet survive; hiding the contour preserves all dependent work. Unfinished
circle endpoints obey the common segment transaction, cancellation, and persistence rules.

A round solid (`Scene.bodies`) is a second kind of body beside the polyhedron, not a
construction on top of it (D-001). The scene holds its definition: reference points for the
axis or center, and a radius definition — an expression, the distance between two points,
or the radius of a face circle. `resolveBodies` produces the geometry (axis, center, radius
**squared**), and it refuses in words: a body with no height, a non-positive radius, a face
with no suitable circle.

Surface points and bodies are one dependency graph. Stable `body-N` identities are
independent of a body's editable definition. Template rebuild and deletion propagate
through both point and body dependencies, so no surface point can silently survive the
body it names: a definition that stands on a solid names it by `bodyId`, and
`definitionBodyId` is the single answer to “which solid supports this point.” Every one of
them maps to the cylinder or cone net through the same chart — an angle is converted, not
stored twice — and only straight segments that genuinely lie on one developable piece are
copied to that sheet.

Default round-solid rendering uses `PALETTE.solid`, distinct from the default colour of
teacher-drawn segments. A sphere silhouette is a conceptual outline: containing
polyhedron faces do not dash it, while the equator, ordinary construction lines, and
occlusion by another solid still use the normal visibility pipeline. The equator is the
horizontal great circle through the centre (D-083); `sphereEquator` omits it entirely
when the view runs almost along its axis (`EQUATOR_EDGE_ON`), because there its
projection differs from the silhouette by under two percent of the radius and the far
half would lay dashes over a solid outline. Coordinate axes are solid reference
decoration and sit below constructions rather than entering that hidden-line pipeline.

`axialSectionPlan` describes one exact, undoable construction for a cylinder or cone.
Its vertices are semantic `on-body` points at `u = ±1` plus the cone apex where needed;
its sides are ordinary drawn segments. There is deliberately no plan for a sphere: it has a
distinguished vertical direction but no distinguished plane through it (D-083), so no unique
axial section can be derived.

A round-solid template has no polyhedron vertices. So its editor replaces the ordinary
add-vertex action with an explicit “Start a separate polyhedron” action: new vertices build a
second figure beside the body and do not pretend
to be a change to the cylinder, cone, or sphere.

Face identity is cyclic and orientation-free, but display traversal is canonical.
`faceRefsForDisplay` compares every rotation in both directions by current point name and
id. New face definitions use that traversal; an older `on-face` definition is converted
to its canonical two-edge basis with exact dot products before its fractions are shown.

`polyhedron-center` is a semantic `PointDef`, not a cached coordinate. Resolution
re-recognizes either three-dimensional central symmetry or a regular tetrahedron from all
referenced vertices. A flat or unrecognized set fails explicitly instead of returning its
vertex centroid under a stronger mathematical name.

An auxiliary point stores its origin if it was created specifically during the construction
of a segment. When lines are deleted, such points are removed only if they become orphaned:
pre-existing points, other lines' endpoints, dependencies, and statement points are
preserved. Bulk cleanup of constructions runs as one history action.

A segment selected in the inspector is stored as transient UI state. It does not enter the
saved task and must not create a history step.

## Plane sections

A section (`Scene.sections`) is a construction of the same rank as a face circle, and it is
stored by the same principle: the scene holds the **cutting plane** — the construction the
teacher gave it by, and the share it is moved by when the teacher has moved it (`shift`, see
«Moving the plane parallel to itself») — and **what is cut**, while `resolveSections`
(`src/model/sections.ts`) produces the geometry. The shape is never stored (D-092). The
`target` field names a round solid; absent means the polyhedron, exactly as an empty task
field does.

**A plane is a `PlaneRef`: point ids, laid out flat, and a form code** (D-097). No form means
through the points — a section holds exactly three, in the order the teacher named them. The
three forms given by parallelism are `parallel-line` (`[P, Q, A, B]`: through P and Q,
parallel to AB), `parallel-lines` (`[M, A, B, C, D]`: through M, parallel to AB and CD) and
`parallel-plane` (`[M, R1, R2, R3, …]`: through M, parallel to a face or a three-point
plane). The same pair — `refs` and `form` — is how a point definition writes its plane
(`cross-plane`, `foot-plane`, `reflect-plane`). Flat ids keep every generic mechanism that
treats them as dependencies correct unchanged: the deletion cascade, renaming, the parser's
reference checks, the forced visibility of task-field points. Only the readers that interpret
a plane go through `src/model/planeRef.ts`: `readPlaneRef` checks the structure,
`resolvePlaneDef` computes the exact plane — through the first through point, with the normal
(Q − P) × (B − A), (B − A) × (D − C) or the given plane's own — and refuses in words a
construction that fixes no plane (the line lies in the plane, the lines are parallel, the point
lies on the given plane, D-069), `planeRefKey` gives the identity, and `formatPlane` the
words. A three-point record keeps the shape it always had.

**The geometry is a tagged union, because a section is not always a polygon.** Cutting the
polyhedron gives a polygon. Cutting a round solid gives a circle — perpendicular to the axis
of a cylinder or a cone, and through any plane of a sphere — or a polygon through an axial
plane: a rectangle for a cylinder, a triangle for a cone. Calling a circle a many-sided
polyline would be the approximation this platform refuses (D-069), so `SectionGeometry` is
`{kind: 'polygon', …} | {kind: 'circle', center, normal, radiusSq}` and every reader answers
both branches. The radius is squared, as everywhere: r² stays exact where r does not, and the
root is taken at the border where a label is written.

The identity comes from the definition, like `segmentId` and `circleId` before it, and from
the *whole* definition: `sectionId` takes what is cut, the form, and `planeRefKey` of the
plane, so the same plane asked for twice is the same section and not a second one (D-039),
while one plane through a prism and through a cylinder inscribed in it stays two objects — the
same reason a body's radius enters `bodyDefinitionKey`. The key forgets exactly the order a
construction does not mean: three points are sorted, «K, L ∥ SC» is «L, K ∥ CS», two parallel
lines come in either order, the refs of a parallel plane are sorted; the roles stay — the
through point is not a point of the line. With no form the id is `x:A|B|C` as it always was,
and the polyhedron is still spelled by an absent `target`, so no document written before
round cuts or parallel planes existed changes an id. The stored order of three points is what
lets the object be called “section MNK” — that is the only thing the order is for, and
`describeSection` is the one place it becomes a name. A plane given by parallelism is named
by its construction: “section through K and L ∥ SC”, “section through M ∥ SC and AB”, “section
through M ∥ (ABC)”, a plane by its face traversal and a line — like the points of “section MNK” —
in the order the teacher gave its ends, not by the figure's rule for a line
(`lineNameForDisplay`): the same order in the definition sentences and in the refusals that
name the line (`planeNames`, the one seam); identity ignores it, so «∥ CS» and «∥ SC» are one
section under whichever name it was first written. Wherever the plane follows “by plane”
it takes the bracketed field style, “by plane (K, L ∥ SC)” (`describePlane`). The name carries the
solid when there is one —
“section of cylinder MNK” — because two cuts on one plane must be told apart in a list; the
polyhedron is unnamed there, being the only one.

There is **one section walk per kind of body**, and `resolveSections` calls them rather than
owning a copy: `crossSection` (`src/geometry/section.ts`) for the polyhedron and
`solidSection` (`src/model/solidSection.ts`) for a round solid — the very functions a solution
step calls, so the object list and a presented proof can never disagree about what the class
is looking at. The refusals are those functions' own. For the polyhedron they are “The plane does
not intersect the figure”, “The section cannot be calculated exactly for these coordinates”, “The
three points defining the plane lie on one line”, “The plane touches the polyhedron at vertex A”
and “…along edge AB”; a contact has zero planar area and so is not a section (D-069). It is still
an
answer about the plane rather than a fault of the object — both ends of “Translation”
are contacts — so the object resolves with `contact`, not `error`: the touched point or the two
ends of the touched edge, exact, and that sentence. No polygon is drawn; the touched vertex or
edge is marked in the answer's colour, the way a solution draws a contact (`contactCues` in
`App`, on the scene and the projection), the inspector states the sentence once in the voice
of the section's other properties, the catalogue row carries it as its detail, and
“Construct vertices and sides” is not offered, there being nothing to build. The sphere's
tangent point and the cone's apex are contacts in the same sense. A form that would build a
new section on such a plane still refuses it in those words. A plane that coincides with a
face *is* a valid polygon — that face — and the inspector says so. A scene made only of round solids has no
polyhedron to cut, and says that rather than “the figure's faces are undefined”, which there reads
as a defect of the cylinder. For a round solid the refusals are `solidSection`'s, and the one
that matters most is the oblique cut: through a cylinder or a cone it is an ellipse, a
parabola or a hyperbola, and the platform says so instead of drawing a plausible curve.

Each corner of the polygon carries where it came from: a vertex of the figure, the edge it
lies strictly inside, or — on a round solid — the surface definition that names it. For the
polyhedron the information is free: `faceCrossings` already distinguishes the two cases, and a
parallel map keyed by the same point key carries the answer out of the walk. On a cylinder or
a cone a corner of the axial cut sits on the rim of a cap, and its name is **proposed and then
verified**: an angle from the 15° ladder first, because “point on a base circle at an angle of
45°” is a statement a class can read (D-013), then rational chart coordinates. Verification is
not a formality. Chart coordinates are computed by projecting onto the body's frame, and that
projection drops the offset along the axis, so a point on the top rim yields coordinates that
are exact and valid — for the point directly below it. Only resolving the proposed definition
and comparing it with the corner tells the two apart; a corner that no definition names
carries `null`, and the press that would build it refuses rather than inventing a name.

A section's area is measured by `sectionMeasures` (`src/model/measures.ts`): a polygon by the
same `polygonArea` a face's area is written from, a circle by πr² through the same `piValue`
a solid's volume and surface use. Area comes first in both — it is what the task asks — and a
circle adds its circumference and radius rather than a perimeter.

In the 3D scene a polygon's outline goes through the ordinary visibility pipeline: solid and
dashed copies, `applyDashed` choosing between them by `splitByVisibility`, exactly as for a
drawn segment — a section lies inside the body, and its far half is dashed for the same reason
a diagonal's is. A **circle is different, and deliberately so**: its every point lies exactly
on the round solid's surface, where «inside the body» is false, and the general rule would
leave the whole circle solid. It therefore asks `hiddenOnOwnSurface` — the question the outline
of a base already asks — with `arcMidpoint` for the middle of each span, and only then the
other solids and the faces. The section carries its own copy of that solid, so the cut is
still halved correctly when the body itself has been taken off the drawing (hiding never
spreads, D-055). The polyline is built by each drawing rather than by the scene assembly,
exactly as a face circle's is. Over the outline lies a translucent fill, and a circle's fill is
the same fan of triangles a polygon's is — the disc needs no second mechanism. **The “Fill
surfaces” switch does not
remove that fill**: the switch asserts that a *body* is opaque, while a section is the
teacher's own mark, and a wireframe figure with a shaded section is precisely how a textbook
draws it. The fill therefore has a group of its own rather than living in `facesGroup`, and
what stays drawn stays clickable (D-073).

The orthographic drawing carries the section as well. A polygon is projected like everything
else, each side split by the shared visibility rule (D-005); a circle is projected as split
arcs by the very loop `projectBodies` uses for a base, for the reason above. The net carries a
polygon of the polyhedron without a new mechanism: every side is a straight chord inside one
face, and unfolding a face is a rigid motion, so the same `surfaceSegments` that lays a
coplanar drawn segment onto its sheet lays these chords onto theirs. The sheet shows no closed
contour, and cannot: the faces have moved apart, and the cut reads as a chord across each of
them — which is how it is drawn when a box is unfolded. A circular cut of a round solid
unrolls instead: it has one height all the way round, so `solidNetLevel` turns it into a
straight line across a cylinder's rectangle and an arc of matching radius on a cone's sector —
how a textbook draws an unfolded tin. A sphere has no developable sheet at all (D-036), so its
cut has none either.

A section has two drawn parts and therefore two ways to be hit. Its outline is a thin target
with a line's priority. Its fill is an area target, and among area targets **the cut comes
before the figure's own surfaces**: a section lies inside the body, so competing by depth it
could never win — a near face is always in front of it — while on the screen it is drawn
*over* that face, in a colour the whole class is looking at. Depth-ordering meant that not
one press inside a drawn section ever reached it; the face took every one. The order is
therefore by kind, the nearest section fill first, and the face stays reachable outside the
cut, where it is the thing on view. The flat drawings follow the same sentence: the fill
itself takes no press (`pointer-events: none`), the region is decided geometrically by
`pointInPolygon`, and `chooseFlatObject` puts that answer after every thin target and before
the face — otherwise one drawing would name the cut where another names the surface under
it. Hover and selection highlight follow the same two parts, and
`e2e/section-picking.spec.ts` sweeps the property over a grid inside the polygon and along
its sides, with the fill on and off, before and after the sides are built, with a mouse and
with a finger.

Hiding works as it does for every other construction (D-055): `hidden?: true` on the object,
a `sections` set in `hiddenObjects`, and one `hideableRef`. The task override does **not**
reach a section, and that is a decision rather than a gap: the polygon of a section is
normally the answer the class is working towards, which is why its area already sits behind a
deliberate reveal (D-059), and drawing the shape discloses more than printing the number. So
hiding one stays lesson preparation — “construct it yourselves” — and nothing forces it back. The
danger the override exists against does not arise here: a revealed step draws the cut from its
own cue, computed by the solver from the plane and never filtered by that set, and the letters
the sentence actually says are the plane's points, which the ordinary rule already keeps on the
drawing. A section leans on every point of its plane's construction, and removing any of them
removes the section through the ordinary cascade and the ordinary named confirmation
(`withoutPoint`, `describeRemoval`, D-047), which names it — “section MNK”, “section through K and
L ∥ SC” — rather than counting it. A cut of a round solid leans on that solid as well:
`withoutBody` takes its sections with it, because a cut of a deleted solid is a cut of
nothing, and the plane's points often outlive the body — the ends of the axis are ordinary
points. The loss is named before the press like any other.
Deleting the section itself takes only the object: its vertices and sides stand on the plane's
points, not on it, so nothing cascades — and the status line says they stayed, because silence
there reads as “not everything was removed”.

**What a removal says.** The question before a deletion or a replacement of the figure, the
line under the drawing afterwards and the reducer itself all read one record, `Removal`
(`src/app/removal.ts`): the objects of the scene before that the scene after no longer holds —
points, segments, circles, polyhedra, sections, solids (`sceneRemoval`, `src/model/removal.ts`) — apart
from the target the action named and from the figure's own vertices and solids when the figure
is replaced, plus the task fields it emptied and the statement's reference to the figure. It
is a difference of two states, not a list kept beside the reducer, so a new kind of dependant
is covered the moment the reducer removes it. `objectActions` attaches the question to every
removing entry in one place by running the entry's actions through the reducer and comparing
(`withRemovalConfirmations`); `rebuildLoss` and `rebuild` share one plan (`planRebuild`);
`describeRemovalOf` words it for both. A removal that asks promises “Undo” under the drawing, so
every such action leaves an undoable notice: deletions, a replaced figure, a task set over
prepared work and a sketch replaced by a scheme carry it themselves, and the two statement
dialogs dispatch it after they confirm. `src/app/removal.test.ts` sweeps the library and
every deletable object for the agreement of dialog, reducer and line.

The catalogue lists sections beside circles and round solids, showing the reason when there is
no polygon, and the construction overview counts them. The inspector shows what is cut and by
which plane, the “Translation” row right under that definition — above everything that
comes and goes while the plane moves, so the slider does not travel under the finger holding
it — the task field that names it when there is one, the sentence its own mathematics
gives it, the reason if any, its measurements behind the deliberate reveal — a section's area
is usually the answer of the task (D-059) — the colour palette, and the thickness, hide and
delete actions.

### The letters a section is given

The object draws the cut; “Construct vertices and sides” turns it into named points and
ordinary segments, because a lesson needs something to say out loud. The whole of it lives in
`src/app/sectionConstructions.ts`, which the panel and the reducer both ask, so the wording,
the availability and the refusals cannot drift apart (D-072).

A corner already knows where it sits, so its definition is read straight off that record: a
corner inside an edge becomes `cross-plane` — the line AB against this section's own plane,
written with the section's `refs` and `form`, so a corner of “through K and L ∥ SC” is written
against that construction and never against three points (D-097) — a corner on a round
solid's rim carries the surface definition that names it, and a corner standing on a vertex
*is* that vertex and never a second point on top of it (D-039). `ownedCorner` recognises the
section's own corners by the plane's identity (`samePlaneRef`), so a rebuild after a move or a
change of the figure finds them whichever way the construction was spelt. Sides are
ordinary drawn segments. An existing point with that definition, or simply standing in that
place, is reused; a new one is named by `suggestAuxName`, so `labelPolygon` will let a
presented solution call the corners what the drawing calls them rather than P₁, P₂; and the
whole press is one history step, points included.

A side that runs along an edge of the figure is **not** doubled by a segment — the hull owns
that line (D-030), and `withSegment` refuses the twin anyway. The plan names those sides
instead of quietly building less, and the button's hint says which they are.

Once the sides exist, the section stops drawing its own line over them. A side whose two
corners are joined by a drawn segment, or by an edge of the figure, is left to that line: two
coincident strokes read as one thicker, unexplained line. The rule lives where the drawing is
assembled — `RenderSection.sides` in `App.tsx` — so all three drawings obey it from one
record, and the fill is unaffected. A line taken off the drawing does not count: then there is
nothing there, and the section draws its own side again.

**Those lines answer to the object, because otherwise one object reads as two.** A side is
born in the section's colour and thickness (`withSegment` takes the look a new line starts
with), and a later change to the section reaches them: `set-section-color` and
`toggle-section-bold` pass through `withSectionStyle`, which repaints exactly the sides
`sectionOwnConstructions` calls the section's own. Without it the swatch said “blue”, the
fill obeyed, and the outline the class was looking at kept the colour it was born with. A
side the teacher recoloured by hand is overwritten too, deliberately: it is part of the cut,
and the alternative is a section nobody can paint. From the other end, `sectionOfSide`
answers “what is this a side of”, and the side's inspector carries “Go to section MNK” — a
`select` effect, which builds nothing and moves the column — so the part leads back to the
whole for a teacher who pressed on the outline rather than inside it.

“Remove vertices and sides” offers to take away **the section's own construction, and
counts only that**. A corner that fell on a vertex of the figure is named by that vertex and
belongs to nobody, so the plain count of built corners reads 3 for a cut like ABC₁D₁ of a
cube from the moment it is created — and a red button stood ready to remove nothing at all.
`SectionPartsState.own` is the size of `sectionOwnConstructions`, the same notion the status
line already reported, and the entry is disabled with its reason until there is something to
remove. The removal itself compares what went: the scene is rebuilt from a spread either way,
so a reference check never fired, and a press that removed nothing still announced “removed —”
with an empty list and pushed a step onto the undo history.

New corner points carry `origin: 'segment'`, so “Remove vertices and sides” and the ordinary
bulk cleanup take them away once nothing else needs them. That question — “does anything else
still hold this point?” — is `orphanedPoints`, written once and asked by both, so a corner named
in the statement or held by a task field survives either press. An axial cut's rim points
carry the same origin for the same reason.

After a change to the figure, or a move of the plane, the recomputed polygon may no longer
match what was built from it. A `cross-plane` point written against this plane — on an edge
the polygon no longer crosses, or with another share than the plane now stands at — is this
section's own leftover, recognised by its definition, so nothing anyone else built is at
risk; “Rebuild vertices and sides” appears beside the removal, takes those leftovers away
and builds the current corners, in one step. Its hint names the cause that happened: “The figure
has changed” or “The plane has moved” (`SectionPartsState.moved`). A point that stands beyond the
ends of a line the drawing does not continue is reported the way a point that has left its
face already is: a remark in the catalogue and a warning in its inspector, never a
prohibition — the line reaches further than the segment drawn along it, and a teacher may want
that point.

That rule is `unreachedLines` (`src/app/lineReach.ts`), and it asks one question of every
definition that names a line — `on-line`, `cross-plane`, both lines of a `cross-lines` — so
the answer does not depend on which of them built the point: does the line *as drawn* reach
it? A continued line does, and then there is nothing to say. A line that is not continued
does not, and the point hangs on the drawing with nothing leading to it — a state the
platform makes by itself, because “Remove extension” takes the dashes away and so does
putting an arrow on the line, a vector ending at its arrowhead. The notice names the line in
the line's own noun (“outside the segment”, “outside the edge”, “outside the vector”) and says
what would fix the
picture, and the arrow's own switch says beforehand that it removes the continuation.

### A round solid's own two cuts

A cylinder and a cone each have two sections a course asks for by name, and both are entries
of the solid's own inspector because that is where a teacher looks for them.

**“Construct axial section”** builds the object whose plane is the axis and one point of the
base circle — `rim-angle` at 0°, the same point “point on the base circle” puts there, so
the two reuse one point rather than stacking two (D-039). Its geometry is the rectangle or the
triangle, and its own “Construct vertices and sides” gives exactly the four points and four
sides — or three and three — that the retired `add-axial-section` command used to materialise
directly. That command stored a snapshot of an answer, which is what D-092 rejects, and it
meant the platform had two ways to say “section”; `src/model/axialSection.ts` is gone with it.
A sphere is refused: it has a distinguished vertical direction and no distinguished meridian
(D-083), so the entry is not offered rather than offered with an arbitrary plane.

**“Construct transverse section”** builds the object on the three exact lateral points
`transverseSectionPoints` has always produced, half-way up. It no longer replaces the
teacher's task — that is what made it ask for confirmation — and therefore no longer sits
outside the object menu: it changes the drawing, so it belongs there with the rest. The task
is stated from the object afterwards, by the same “Find the area of this section” a polygon
offers, and that press carries the target across so “Solid to cut” names the body.

Once built, each entry turns into “Remove axial section” or “Remove transverse section”, and
both are the ordinary deletion of that object rather than a second command over it. A circular
cut has no corners, so instead
of “Construct vertices and sides” it offers **“Construct center”**, which needs no new kind of
definition: the centre of a sphere's cut is `foot-plane` from the sphere's centre, and the
centre of a transverse cut is `cross-plane` — the body's own axis against the cutting plane.

### How a section is built

A section is built by naming its plane. The routes below differ in where it is named — on the
drawing, in the form, in the task — and in what fixes it: three points, a line and a point, or
parallelism to a line or to another plane.

**Three points named on the drawing.** “Construct a section through three points…” stands in the
actions of every point (D-093): pressed, it asks for the second and then the third point,
and builds the section when the third arrives. It is the commonest construction of the
whole course, and until now it was reachable only through a form with three drop-down
lists.

**The “Section” form** of “+ Add an object” takes the same three points as choosers, and
remains the by-name route for a point that is hard to hit. It is also the only route that
offers **“Solid to cut”** — the polyhedron or a named solid, in the words the task's own target
field uses — because a plane named on the drawing cuts the polyhedron and a round solid's own
cuts are named from the solid. Nothing guesses a target from where the three points landed.
Both ask `planSectionByPoints`,
so the refusal shown before the press is one sentence written in one place: three distinct
points with computed coordinates, and a plane that really cuts the figure, checked by the
very `sectionOutcome` the resolved object uses — and the same plane is not built twice
(D-039).

**A line and a point**, or two lines that are not skew, fix a plane as well, and the
action starts from either of them: “Construct a section through this line and a point…” on the
line, “Construct a section through this point and a line…” on the point. “Through edge AB and
point M” is the commonest school phrasing there is, and two parallel lines are a standard one
too. Which three points are stored — they decide the identity and the spoken name — is
fixed by `planSectionPlane`: the first line's two ends in their display traversal, then
the outside point; for two lines, the first end of the second line that does not lie on
the first. So “edge AB and point M” is stored, and read, ABM. Skew lines, a point on the
line, and two spellings of one line are each refused in words, before the press.

**Parallelism** names the plane by what it is parallel to (D-097), and three actions collect the
operands on the drawing: “Construct a section through this point parallel to a line…” (two points and
a line, or a point and two lines), “…through this line parallel to another line…” (skew lines
only — lines that meet fix a plane of their own and are sent to the button above) and
“…parallel to this face through a point…”, which also starts from a point or from another
section. `planSectionThrough` reads the operand set into a `PlaneRef` and hands it to
`planSectionByDefinition`, so these plans refuse in the same sentences as the form and the task
field. A section operand is turned into the plane parallel to it by `planeParallelThrough`,
which rewrites the definition instead of nesting one plane inside another: no plane's
identity or resolution depends on a second section, so deleting a section never breaks the one
built beside it. A moved section is refused as an operand, because it no longer stands on its
points. A fourth action, “Construct a pair of parallel sections through this line and a skew
line…”, builds both planes through a pair of skew lines — through the first parallel to
the second and back — in one history step (`planParallelSectionPair`). The pair is refused as a
whole when the lines are not skew or when either plane does not cut the figure, and an
existing member is not built twice. The four stand in the inspector's group and in the context
menu of the object they start from — a point or a line — beside “Construct a section through …”;
started from a face or a section, “…parallel to this face through a point…” is in the group only.

The **task** and the object reach each other both ways. While the task is a section task —
“Plane section”, “Shape of the section” or “Construct section” — and its plane field is full, the
data block offers “Construct a section in the drawing” on the plane
the field holds; and the section's own inspector offers “Find the area of this section”,
filling the task's fields and asking first, with the same confirmation every fast route into a
task asks (`taskReplacementConfirmation`). A section clicked while a plane field waits fills
that field too (`pick-section`). Either way the field takes the plane as the section holds it —
three points, or the construction of a plane given by parallelism (D-097) — and that is the
only road such a construction has into a task: clicks on points and faces make a plane through
points, and replace a construction rather than edit it. Only the section task's plane field
accepts one (`SlotSpec.planeDefinitions`); every other plane field refuses it in one sentence
(`threePointPlaneOnly`), as does a moved section, which no longer passes through its points.
The task's empty `target` field means the polyhedron, exactly as an absent `target` does on the
object itself.

The press obeys that target. `planSectionFromTask` is the one module the panel and the reducer
both ask, so the availability and the wording are the same on both sides (D-072), and a task
whose target is a cylinder, a cone or a sphere puts the cut of *that solid* on the drawing —
never a cross-section of the polyhedron under the task's own name, which would be an exact
polygon of the wrong body. A plane that does not cut the chosen body is refused here by the same
`planSectionByDefinition` the “Section” form asks, so one plane is answered in one sentence
wherever it is named.

Which section a task field speaks about is `sectionOfTaskField`, and it is the only place the
question is asked. The field holds the plane — three points or a construction — and the object
is recognised from it by the plane's identity (`sectionOnPlane`), never recorded twice (D-061,
D-039), so the task panel, the highlight a statement reference draws and the section's
inspector all read one answer. It is keyed by the task's target as well as by the plane, so a
task about a cylinder does not recognise a section of the polyhedron on it, and it answers only
for a section standing on the plane as given: a moved plane is another plane, so its object is
no task's section until “Reset” puts it back. Hovering a plane reference therefore lights the
cut itself when the drawing holds it, rather than the filled triangle on the three named points
— a shape the figure does not have. The reverse direction is `taskFieldOfSection`, which is what
the inspector prints.

### Moving the plane parallel to itself

“Translation” in the section's inspector moves the cutting plane across the whole
body — the lesson “which polygons can be sections of a cube”, where the class watches the
cut BDA₁ of a cube turn from a triangle into a hexagon and back. The section keeps its id,
which comes from its plane's definition (D-039); what changes is `SceneSection.shift`, a
property of the object like its colour.

**The shift is a rational share of the body's extent, not a distance.** With n the normal of
the definition — (P₂ − P₁) × (P₃ − P₁) for three points, the one `resolvePlaneDef` gives for a
plane given by parallelism — P₁ its first through point, and lo, hi the least and greatest n·x
over the body, the plane stands at n·x = n·P₁ + s·(hi − lo). Nothing is normalised and no root
is taken, so the moved plane stays in the exact field (D-003): `shiftPlane`
(`src/geometry/section.ts`) returns the same normal through the point P₁ + n·s(hi − lo)/(n·n),
and every reader that took the unmoved plane takes this one. Because the share is relative, a
later change of the figure's dimensions moves the plane with it proportionally — a plane
half-way across a cube stays half-way across it at any edge length. The object is its definition, not the position it
happened to reach (D-039). `sectionShiftRange` states the range: the shares at which the plane
last meets the body, which differ by exactly one.

The body the extent is measured over is what is cut. For the polyhedron it is the resolved
vertices (`polyhedronVertices`) — over a convex body the extremes of n·x are vertices. A
round solid is moved only where every parallel plane is still a cut the platform draws: any
plane of a sphere (n·C ± √(n·n·R²), refused when that root is not exact), and a plane across
the axis of a cylinder or a cone. A plane parallel to an axial one cuts a cylinder in a
rectangle off the axis and a cone in a hyperbola, neither of which `solidSection` builds, so
`targetSweep` refuses the move in one sentence and the inspector shows that sentence instead
of a slider (D-069).

The moved plane is applied in `resolveSections` before either section walk runs, so exactly
what was recomputed from the plane before follows it: the polygon on the figure, the chords
on the net, the outline on the projection, the area behind the reveal, and the contact at
either end of the range, which the platform reports as it reports any contact. Picking is
untouched — the polygon drawn is the polygon picked (D-073). The section is then named
“section ∥ MNK” (`describeSection`): “section MNK” would assert a plane through those points
(D-013). A plane given by parallelism is named the same way, by its bracketed field form —
“section ∥ (K, L ∥ SC)” — so the two signs cannot be read as one.

**The slider writes only exact stops.** Its position is a screen number; what it dispatches is
one of `shiftStops` (`src/app/sectionShift.ts`): the multiples of 1/48 inside the range, 0
among them, and the two ends of the range when they are rational, so the plane can reach the
contact. An end that is irrational is not a share the document can hold, and the last stop
then lies inside it. «−» and «+» go to the next stop past the current share, and “Reset”
writes 0 — which the document stores as no field at all (`shareText`), so one plane has one
spelling. The reducer (`set-section-shift`) accepts any rational share, refuses a non-zero
one where `sectionShiftRange` refuses the move, and always accepts 0: whatever became of the
figure, the plane can be put back.

**One gesture is one undo step.** A pointer held on the slider, or a run of arrow keys in one
visit to it, carries one `gesture` key, numbered over the page's life so a remounted slider
never continues an old gesture. The history coalesces edits with that key for the whole
gesture rather than for the typing window (`wholeGesture` in `store.ts`), and closes the step
again when the gesture comes back to where it started. «−», «+» and “Reset” are a step each.
Moving the plane does not invalidate a prepared solution: sections are not part of the
question (`questionScene`).

What a moved section keeps and loses follows from it no longer being the plane of its
definition. The task link applies only at 0 (`sectionOfTaskField`): pointing at the task
field lights the three points rather than the cut, the inspector names no field, and
“Find the area of this section” is disabled with its reason, which the reducer repeats. Its
letters are built on the moved cut: a corner inside an edge is `cross-plane` with the same
`shift`, resolved by `resolveScene` against the same vertex sweep, so the point lies on the
drawn polygon and a later move marks it as a leftover (see «The letters a section is given»).
“Construct center” of a moved circular cut waits for the plane to come back: its share is a
share of the round solid, and no point definition carries that.

The solution walkthrough (D-099) uses the ordinary inspector, so the row is the same there and
in preparation, and moving a plane is an ordinary undoable document change. The field is on the v18 list of
`MIGRATIONS` in `persist.ts`; a malformed share is an error, like `target` beside it, because
nobody types it and a section drawn on another plane would change the mathematics silently
(D-075).

## State and persistence

`DocumentState v22` has two layers. Lesson content contains the UUID, monotonic content
revision, mathematical scene, structured task fields, statement mode, length scale,
provenance, the marker for a manually edited figure and, when the teacher printed or edited
one, the set of problem variants (see «Problem variants»; it lives in the lesson layer but is not
part of the task, so a publication leaves it out). A task field holds point ids (a body
id in a target field); a plane field that accepts it (`SlotSpec.planeDefinitions`) may hold
`{ refs, form }` instead — a plane given by parallelism (D-097) — while a plane through three
points is always the list. The lesson's preparation
(`PresentationState`, the persisted name of the prepared showing) contains the selected drawing, the side-by-side figure choice,
projection base, scene switches, the selected-object measurement label in the scene,
length labels on the flat drawings, the size the drawings are read at (`labelScale`,
see «The size of the drawing»), how the 3D scene is drawn (`projection`, see «The camera
frame»), and the way solution steps open (`stepReveal`: `full`, or
`question` for “Reveal steps in two taps”, see «Solution steps»). A size is not a member of
`ViewportFlags`: that type is
the booleans handed to `Viewport.setFlags`, and a step on a scale has its own field and
its own setter. The top-level `solutionMethod` code records the
prepared explanation (`coordinate`, `synthetic`, or `volume`). It belongs to lesson
preparation: changing it increments the document revision, while geometric Undo continues
to restore the mathematical question. Opening a document restores the method but never
its computed proof, answer visibility, or step progress. Version 16 and earlier documents
migrate to `coordinate`; unknown method codes are rejected with a `solutionMethod` issue.
Pressing “Solution walkthrough” prepares the current available explanation when it has not
yet been computed in this session: `App` computes it with the key and function the render
uses, a refusal is dispatched as an ordinary `solve` and shown in the problem column, and an
accepted solution enters the walkthrough. This uses the ordinary `solve` transition, which
keeps the answer and steps hidden; no proof or solved flag is persisted. While the
walkthrough is open and nothing is solved — the question changed, another method was chosen —
the explanation is prepared again by an effect on `AppState.walkthrough`. `walkthrough` and
`lessonCheckpoint` are workspace state like `revealed`: never in the document, the history,
autosave, a share or an export (D-016), and every replaced document ends both.

The boundary is drawn by the intent "continue the lesson," not by reducer convenience.
Preparation is saved, but is not treated as an edit: it bumps the revision —
otherwise autosave would not notice it — but it does not lay down a history snapshot,
does not invalidate the mathematical question (`PREPARATION_ACTIONS`), and does not turn a
fresh board into work (`AppState.pristineRevision`, see «Scene link»). Method selection
recomputes a prepared solution synchronously and deliberately clears the answer, revealed
steps and active cue. Re-selecting the current method is a no-op. The camera — a flight to
a step's viewpoint included — step-reveal progress (including the stage of the last revealed
step), answer visibility, “Update answer as you edit” and a step's plane on the orthographic drawing
are deliberately not saved: frame fitting depends on the container's aspect ratio, which
differs between a laptop and a board, and step reveal belongs to the lesson in progress, not
to its preparation. How steps open is preparation and is saved; how far they have been opened
is not. Likewise the projection kind is a drawing convention and is saved while the pose is not. Hover, selection, open modals, the current tool, and the active gesture are, even
more so, not saved.

`expected` exists only in a problem-book fixture as the oracle for a solver-matching test.
It is never copied into `AppState`, `DocumentState`, IndexedDB, an export, or a share-link
snapshot; the computational contract remains the task's kind and fields, exact scene
definitions, and selected method (D-012, D-091).

`questionScene.ts` defines the shared semantic scene key for reducer freshness and runtime
proof caching. Its whitelist includes point names/roles/definitions, template provenance,
and exact segment/circle/polyhedron/body definitions; it excludes titles, styling, visibility, and
sketch ink. Beside it, `questionShape` is the same key with every value left out — free
coordinates, ratios, positions on a face, circle or line, places on a round surface (by
surface, since a drag rewrites an angle record as a chart record and back), expression radii
and template parameters. It exists for “Update answer as you edit” (D-024): an edit that changes the
question key but keeps its shape, the task kind and the task data is a change of values.
`taskComputation.ts` retains only the current task's availability and the current
selected explanation. Task kind and structured slots join the scene key; method, scale,
and displayed body labels also key the selected proof. Pointer gestures freeze availability
until commit or cancellation and hide intermediate proofs/cues — except the selected proof
while the answer is followed, which follows each committed drag position (one per snapped
step, at most one per animation frame; a library solution recomputes in milliseconds, so
nothing else is coalesced). Changes to visual scene
records therefore do not rebuild school arguments, while exact edits cannot reuse stale
availability. Formula-only body contexts show a static method label; a document with an
unsupported saved method still offers explicit recovery to the formula method.

Scene-view types (`ViewportFlags` and neighbors) live in `src/scene/view.ts`, not in
`viewport.ts`: the document reads them, and three.js is not needed in persistence tests.

The format is language-independent: the document holds codes (`template.id`,
`scale.unit === 'cm'`), not labels, and an automatic scene name is not stored at all —
`scene.title` is empty until a person enters it. `documentDisplayTitle` derives an untouched
built-in problem’s title from its stable provenance id; otherwise `sceneDisplayTitle`
assembles the label. Import, account transfer and cloud recovery preserve an unnamed
document’s empty title instead of saving a translated fallback. These automatic copies
use document identity for local uniqueness; ordinary Save still requires an authored name.
A generated statement is stored as `{ mode: "generated", generator }`,
where the generator is the current scene or a built-in task id. Opening it compiles the
statement in the selected language. Runtime statement nodes are saved verbatim only after
a person edits them. The local undo companion uses the same boundary, so restoring history
does not restore the previous interface language. Version 19 statements migrate without
inference: their text remains verbatim even when `edited` is false, since old documents do
not record whether that prose came from the platform or a person. Expressions are brought
to one shared form at the document boundary
(`canonicalExpression`): «2,5» and «sqrt(3)» in the field remain exactly what the teacher
typed, while «2.5» and «sqrt(3)» go into the file.

Point identifiers are readable and derived from the name: vertex A gets id `A`, B₁ gets
`B1`. This makes the document writable and readable by hand, and `slots: { l1: ["A","C1"]
}` needs no lookup table. The id does not change on renaming — it is the birth name, not
the current name. A segment's id is derived from its endpoints (`s:A|C1`) and is optional
in JSON. The former running session counter served neither readability nor correctness:
after opening a document with a larger number of points, it would hand out an id already
in use.

A consequence of readable ids: matching names no longer means matching objects between
different figures. So `rebuildFromTemplate` explicitly reports `keptIdentity`, and work
that relies on points (task fields, the statement) survives a rebuild only when identity is
preserved; a different template or a different number of base sides starts from a clean
slate.

`templateNativeSlots.ts` identifies template-owned points and bodies by their stable birth
ids. Presentation, provenance checks and rebuilding share this mapping; array positions
cannot turn an auxiliary construction into a missing native vertex. Arbitrary ids in a
legacy file are recognized only when every native coordinate point has a unique exact
position and role match; round figures also require their native bodies to retain those
point references. Solvers and generated premises consume the mapped native points in
template order, independently of storage order. A rebuild restores canonical storage order
without changing identity. Native ids remain reserved after deletion
while the scene retains its template. A newly constructed object cannot inherit a deleted
anchor's ownership merely by reusing its name.

Rebuilding a polyhedral template restores its native vertex set and coordinates. Added
vertices and constructions that depend on them are removed; independent auxiliary
constructions keep their identities. The rebuild's removal record supplies both the
confirmation before restoring the template and the undoable notice afterwards. Round and
empty templates own no polyhedral vertices, so rebuilding them preserves a separately
constructed polyhedron.

`SceneRepository` is the asynchronous storage boundary. Each instance is bound to a
`device` or `account:<uid>` namespace. Within each, a draft, an unbounded number of named
scenes, five recovery slots, drafts put aside as unreadable, an outbox, and confirmed
revisions each live separately.
Replacing the document in one transaction moves the previous draft into recovery. The five
slots hold five different works: a document occupies one slot with its latest shelved state,
so shelving it again replaces that slot instead of spending another, and a snapshot older
than the one already shelved for that document is ignored. The same rule covers a remote
branch preserved by cloud exchange. Without it, every replacement stamped a fresh
`updatedAt` and keyed a new slot, so moving between two scenes filled the shelf with copies
of the same two documents in an identical state and evicted work that had nowhere else to
live. Envelope (`documentId`, revision, timestamps, source, payload) also serves the cloud;
an optimistic conflict creates a copy. Autosaving the draft never changes a named scene and
is explicitly shown as a local draft.

Autosave is debounced, and what it watches is the work on screen — the document's identity
together with its revision (`workKey`) — not the revision alone. Two documents stand at
revision 1 the moment each appears: the board a session opens with, and a task taken from
the library that replaces it. A watcher of revisions therefore saw no change across such a
replacement, kept the debounced write of the previous document, and let it land after the
opened task had already been stored — putting the old work back into the draft, with
nothing left to rearm. The board then said “saving on this device…” for as long as it
was left alone, and the next reload brought back the board the teacher had just left.
Watching the work instead cancels that pending write and schedules one for the document
now open.

The draft is written from one place — autosave in `App`. A named save is acknowledged by
`apply-saved`, which first checks the request's `sourceDocumentId` against the current
workspace and ignores a different source without changing state. If the source and base
revision still match, it adopts only the saved identity, revision, provenance, library-task
association, and title. Live geometry, typed expressions, prepared solution and reveal state,
tools, selections, camera fitting, and pending gestures remain intact. A changed title is
also carried into the private origin of an active drag or provisional construction so that
cancelling it retains the saved name; ordinary undo snapshots remain unchanged. If the source
matches but its revision differs from the captured base, current work stays intact and its revision becomes
one greater than both the current and saved revisions (D-032). Autosave then writes that
live work as the draft; durability status follows the completed write.

`App` also checks the live workspace identity after asynchronous save completion before
updating named-save metadata, draft scheduling, or feedback. It closes only the save dialog
that owns the completed request. Saving a copy from the library may open that copy only
while the original workspace identity, revision, and originating save dialog still match;
otherwise the copy remains in the library. This prevents a late completion from replacing
newer work or dismissing a newer dialog. Actually opening a document still uses
`apply-document` and resets the solution and transient workspace state.

User scene names are unique after whitespace normalization and case-insensitive comparison.
Case folding does not depend on the locale: the key is stored, and a rule that differs
between a Russian and a Turkish interface would make the same scene sometimes unique,
sometimes a duplicate. The check and the confirmed overwrite run as a single transaction; a
stale confirmation is not applied. IndexedDB stores the derived `titleKey`,
`syncedRevision`, and a given outbox operation's error, but these do not enter the
document/envelope JSON. `documentDurability(kind, documentId, revision)` returns the state
of one recorded revision (`device / queued / synced / failed`) and is the sole source for
the top-level status and the task badge; the global `CloudStatus` shows only overall
activity within the account.

Document JSON, archives, and shares pass strict validation in `src/app/persist.ts`,
which **reports the exact problem**: `parseDocument` returns every finding with its path.
The task is checked as a whole — a duplicate id, a dangling reference in a definition, a
foreign or overflowing task field, a degenerate face, an unfamiliar task kind, or an
unparseable expression all reject the document. Previously this was silently discarded, and
the file opened looking as if it were correct. Two exceptions are deliberate: the saved
preparation (`presentation`) is repaired field by field (a corrupted "grid" toggle is no reason to lose the
task), and a statement reference to a vanished point remains a remark — that is a state the
platform creates on its own, and such a document must still open (D-012).

Some fields are optional on input: `documentId`, `revision`, `provenance`, the ids of
points, segments, and statement nodes, and, given a template, the vertices themselves
(`scene.extraPoints` adds its own points to them). A statement can be written as a string
with placeholders — `{figure}`, `{param:a}`, `{field:l1}` — the same syntax as in a problem
book; there is one compiler for both (`src/app/statementSource.ts`). The application always
fills everything in when it writes; the short form exists for someone who writes the
document by hand or generates it programmatically.

Older supported documents advance through an explicit migration chain in `parseDocument`.
Each step rewrites raw JSON before parsing: v22 is an identity step protecting alternative
template givens and the trapezoid-prism template. Older clients must refuse these documents
instead of dropping a mode code and interpreting its dimensions through legacy defaults
(D-076). Existing v21 scenes retain their original definition through missing-selector
defaults. v21 is an identity step that adds the optional
`classVariants` (v20 having shipped, a v20 client would otherwise open a v21 lesson and erase the
field on its next save, D-076); v20 introduces generated-statement recipes while
preserving all existing text; v19 adds planes given by parallelism — a
section's `form` and the `form` of a `cross-plane`, `foot-plane` or `reflect-plane`
definition (D-097), and `along` on `cross-plane` and `cross-lines` — and, v18 having shipped, is its own identity step, so a v18 client
refuses a v19 lesson instead of erasing those fields on its next save (D-076). That version
also includes `scene.polyhedra`, a polyhedron on chosen points stored as its point ids
(absent in an older document means none), body task fields and statement references naming
a polyhedron, and the `polyhedron-kind` task kind. v18 adds the drawing size, a topology edge's own continuation and arrow (`extend`,
`arrowTo`), `scene.sections`, face colours, a section's parallel `shift` and the way
solution steps open (`presentation.stepReveal`);
v17 saves the chosen explanation;
v16 adds dependent face-circle points and line intersections; v7 introduced scene circles, v8 round solids,
v9 authoritative persisted body ids, v10 the semantic polyhedron-centre definition,
v11 the hidden flag of a construction, and v12 the named angle definitions for round-solid
surface points. Versions that predate a feature simply contain none of its objects, an absent
`hidden` means the object is drawn, and the older `on-body` chart definition remains legal.
So a check also stands at the storage read boundary (`checkFormat` in
`src/app/repository.ts`): storage outlives the format, and a record from an older version
can be neither silently applied nor deleted. It always returns the parsed document, not the
stored bytes — otherwise a migrated record would reach the interface in its old shape. A
record for which there is no migration step is marked `incompatible`, stays visible in the
scene list, and remains available for export as a file.

A draft needs more than a mark to stay that way. Named scenes each own a row, so marking one
is enough; the draft is a single row, and the autosave of the clean document that opens in
its place lands on that row a fraction of a second after the page loads — no teacher action
involved. So `getDraft` is the rescue point: it reads and, in the same `readwrite`
transaction, copies a record the parser refused to its own key (`unreadable:<documentId>`) in
the draft store. The autosave path is untouched, because saving the old work must not cost
the teacher the new. The rescue belongs to the read rather than to a separate call so that
cloud hydration is covered too: `pullDraft` starts with `getDraft`, and `acceptRemoteDraft`
would otherwise overwrite the row before anything had looked at it. A storage too full to
take the copy fails the read, and a failed read stops autosave — so the row survives a full
disk instead of being traded for the first frame of new work.

What is put aside follows the rule of saved problems rather than the recovery shelf: it appears
through an event the teacher did not cause and leaves through their own delete. Five is the
ceiling, keyed by document, so re-reading the same record neither refreshes nor duplicates
it. `listUnreadableDrafts` and `discardUnreadableDraft` are the rest of the contract. The
teacher meets the record twice: a notice above the board on the load that found it, carrying
the export button itself, and a card under “Saved problems” → “Recovery”, which
shares that shelf's shop window but not its storage and so cannot be evicted by replaced
work. The card offers export and delete only — this version could not read the record and
does not guess at it. D-076 makes the case permanent rather than a passing defect: a document
written by a newer build is what a teacher meets after a rollback, or on the school machine
after working at home.

## Hosted page updates

Vite embeds a unique build ID in the page and emits the same ID in `version.json`.
`app/siteVersion.ts` checks this small manifest without HTTP caching on startup, every
five minutes while visible, and on focus, return to the tab, or network reconnection.
Focus/visibility checks are throttled to 30 seconds; requests time out after ten seconds.
Malformed responses, missing manifests, and outages are ignored. The navigation-only
service worker never caches these requests. Development and `file://` pages do not poll.

`SiteUpdateNotice` offers an explicit reload or postponement; a dismissed build stays
hidden for the mounted page session, while a different build can be announced again.
No automatic reload occurs. `App` enables reload only while the draft holds exactly the
work on screen (`workStored`): the draft just read by hydration, or both draft and
draft-history writes completed for the current work key and draft token. Storage failure
keeps reload disabled and asks for export. Lesson preparation survives the ordinary
reload; transient notes, camera, selection and solution reveal state follow the existing
reset rules. The temporary practice workspace does not mount the notice.

## When a render fails

A render that throws makes React unmount the whole tree. One error boundary,
`CrashBoundary` in `src/ui/CrashScreen.tsx`, wraps the page router in `main.tsx`, so the
board and the analytics page both fall onto the crash screen instead of a blank page. It
catches render and commit failures only: an error in an event handler or a promise leaves
the page mounted and does not reach it. Nothing reloads by itself. The screen imports no
store and no shared controls, and every action catches its own failure and answers in
place.

The screen says one thing about the work, and only what it can prove. The ordinary
workspace reports the last shown work to `app/lastGoodWork.ts` after every commit once
hydration is done: a lazy builder of the export file (the ordinary export's document and
file name) and the `workStored` flag above. The practice workspace never reports, and an
unmounting workspace withdraws only its own report. The boundary reads the report in
`getDerivedStateFromError`, before the failed tree is torn down, and keeps the first
failure it saw — a cleanup that throws on the way down arrives as a second one. Stored work
is described as kept on this device; work the draft has not caught up with makes “Download work as
a file” the first action; with no report (the failure came before any document was
shown, or on the analytics page) the screen offers no file and says that the work stored
earlier was not changed.

A state whose render throws never becomes the draft. Autosave writes a committed state
300 ms after it appears; a failed render does not commit, and the unmount cancels the
pending write of the previous state through the autosave's own cleanup. A child's layout
or passive effect that throws does commit its state, but the boundary's synchronous
re-render unmounts the session long before the debounce elapses, so that state reaches the
export file and never the draft. Document replacement is the exception: `replaceDraft`
stores an incoming document before its first render, so a document that cannot be drawn
is already the draft when the board fails — and the displaced work is already in
“Recovery”.

`app/crashRecovery.ts` keeps two notes in `sessionStorage`. The crash time is recorded by
`componentDidCatch`; the first page loaded after it marks itself as the reload, and a
failure within two minutes of that reload is reported as repeated, making “Start with a clean
board” the first action, since reloading the same draft is likely to fail the same way.
Any later page load clears the record. The clean start is a one-shot flag that the
ordinary workspace takes at mount (never the practice workspace), with the address hash
dropped so that an incoming link cannot put the same document back. Hydration keeps its
order — cloud pull, then `getDraft` — and then, instead of applying a meaningful draft,
moves it into “Recovery” with `replaceDraft` and the clean board already on screen,
and says where the work went. A draft that is not work is simply written over. A storage
failure during the move leaves the draft in place and stops autosave like any failed read.

## Local and cloud storage

For a signed-in user, the account owns the library, and IndexedDB is its durable offline
cache. Without sign-in, the `device` namespace remains the owner. The technical rule stays
the same: write to disk first. Saving a draft, and saving or deleting a named scene, put an
operation in the queue (`outbox`) within the same transaction as the scene itself; `CloudSync`
(`src/app/cloud.ts`) handles sending it, and it may retry as many times as needed. A sync is
triggered by an occasion — sign-in, network coming back, a save, a button — not by a timer.
An occasion arriving during an active successful sync collapses into one more pass, and
after a network error a retry waits for a new external occasion. A pending deletion serves
as a local tombstone: an old remote snapshot does not resurrect a scene before the `delete`
is sent.

The account draft is stored as a separate cloud document, not a named scene. The sync
order is: pull first, then push. In the reverse order, a local edit could overwrite someone
else's before it was even known about. The server determines a divergence: a write presents
`If-Match: <row's seq>`, and a mismatch returns `409` with the current state. Revision
numbers alone are not enough for this — from a shared ancestor, both sides give the same
number — while `seq` only advances on write. The client-side branch (moved both there and
here → accept both versions) remains, but it is an optimization: it saves an upload the
server would reject anyway, and authority belongs to `409`. The outcome of the rule is
unchanged: on both sides, both versions are preserved, and the cloud one arrives as a
separate scene with a free name. Intermediate draft autosaves in the outbox collapse
atomically down to the latest snapshot of the current namespace; operations on named
scenes, and other uids' queues, are unaffected. An initial pull before the document opens
is allowed to replace a clean cache with a newer cloud version. A background pull in an
already-open session never changes the document behind the UI's back: a changed remote
branch is placed into recovery. With a local queue pending, this also preserves both
competing versions before the local one is sent.
The pull is incremental: `GET /api/scenes?since=<seq>` returns only what changed, and a
deletion arrives as an explicit record (a tombstone) rather than being inferred from a
scene's absence in the response. The cursor is only saved once the whole response has been
applied: on a disconnect, part of the changes will arrive again, and the pull tolerates
that. If the server is unreachable, the sync ends in an error, and the outbox stays on the
device. There is no cache between client and server at all: `fetch` goes to `/api` on the
same origin, and there is no way for a second hidden queue to form on top of the outbox
itself. When `navigator.onLine === false`, the client does not start `CloudSync` at all: a
new occasion for a sync will come from the `online` event.

Name uniqueness remains a local invariant and is restored on pull, not enforced by a lock
in the cloud: two devices can create the same name offline, and no server-side lock can
prevent that.

Auth hydration completes before the namespace is chosen and the document is loaded.
Switching users synchronously recreates the document session in the new namespace; the
previous user's cache, recovery, and unconfirmed outbox are preserved, but are neither
visible nor sent under someone else's account. The departing ordinary session's last
committed document and local undo history finish writing before the new session reads its
draft or library. `app/sessionHandoff.ts` serializes this write with autosave and explicit
document replacement; it does not trigger a cloud exchange. Provider navigation awaits the
same writer before leaving the page and stays on the account form if the write fails.
An in-page account change still isolates the new namespace immediately when storage fails:
the previous namespace retains its work in memory and, when available, session storage.
Returning to that namespace retries the write; if storage remains unavailable, the work
opens for file export with autosave disabled. A retained backup cannot replace a newer
durable revision; ambiguous competing work keeps the backup on Recovery. Provider
navigation also requires retained work from a previous namespace to be durable locally or
carried in session storage.
These are explicit authentication boundaries, not an unload or crash save: ordinary
unmounts only cancel pending autosave. Device draft and scenes are not carried over
automatically on sign-in. In an account session they are read from a separate “On this device”
section; an explicit “Add to account”
creates a named copy in the account namespace with a new `documentId` and a free name,
without changing the device original.

`CloudBackend` is a narrow interface for scenes, the account draft, and publications. The
HTTP implementation in `src/cloud/httpBackend.ts` translates it into requests to `/api` on
the same origin; the client knows nothing about PostgreSQL or the session cookie.
`listScenes` returns valid documents, every id seen before parsing, and a completeness
flag. Absence counts as a deletion only for a complete response: corrupt, partial, and
error responses do not delete a sound local copy. All sync logic stays in `CloudSync` and
is tested without a network.

The server re-checks the allowlist and envelope limits, then parses the payload with the
same `parseDocument` the client uses. PostgreSQL enforces only storage invariants — sizes,
ranges, foreign keys, and publication immutability — rather than introducing a second
document model. Limits are imported from `src/app/cloudLimits.ts`; a heavy fixture checks
that the whole supported product scene fits with room to spare. A document beyond the cloud
limit remains available locally and for export.

Sign-in is served by its own API: the session lives in an `HttpOnly` cookie, and a password,
Google, and Yandex ID converge on a confirmed email address. The server's design,
environment, and file map are described in [backend.md](backend.md), exact requests and
responses in [backend-api.md](backend-api.md).

The top-level status is built only from the durable state of the open `documentId+revision`:
a device draft, an account draft, or a named account scene in the queued/synced/failed
state. So another task's queue cannot pass itself off as the current one saved to the
cloud. The primary label always distinguishes a new draft, edits beyond the named revision, and
an explicitly saved current library revision. Device/cloud location is secondary and remains
visible at every width. A durability result must match document id, revision and expected
record kind; pending/stale reads cannot claim a saved named revision. Retry is offered only
for an operation still in the outbox; a rejected operation links to account recovery, and an
unconfirmed revision outside the queue asks for a new save. Visible labels require no hover. The global
queue and the most recent sync are shown separately in the account panel. The label is
decided by the pure function `describeSaveState` (`src/app/saveState.ts`).

The primary action is always labeled Save. The first invocation asks for a scene title in
the Save problem dialog and adds work to the Saved problems collection; subsequent saves update
that scene, while autosave remains a separate draft. `TasksModal` (`src/ui/TasksModal.tsx`)
is titled Library and leads with the Task book, followed by Saved problems and Publications.
Every section is one column: the rails above — destinations, then source and search, then
filters — are single rows of fixed height, and the collection below them takes the whole
remaining height and scrolls on its own. Cards are laid out as a grid, so a wide column
carries a row of exercises rather than one; on a notebook screen the dialog's chrome and
the cards are tightened so that four cards are in view. The favorite mark on a card is a star
in its top-right corner beside the chevron — a whole target with a small star in it, named
after the problem and carrying `aria-pressed` — not a labelled button on every card; the
preview pane keeps the labelled “Favorites” button. Saved problems explicitly separates saved problems,
recovery, and device originals. Meaningful current work selects Saved problems on entry; a
clean first use selects the task book. File actions stay in the window footer, reachable
from every section. Search and filters persist through subordinate dialogs as transient
`TasksViewState`, outside the document and undo history.

Collections answer scrolling rather than a button. A sentinel at the end of the rendered
rows reveals the next page as it approaches the visible area, and it is re-armed whenever
more rows appear, so a page too short to fill the column is followed immediately by the
next one. Locally held collections — ready-made exercises and saved problems — page through
what is already in memory; the shared task book and own publications ask the server for the
next cursor and arm the sentinel again only once that request has finished, so scrolling
cannot issue the same page twice. Exactly one collection is on screen at a time, so one
sentinel serves them all.

`SceneRepository.listAllScenes` returns a complete scoped snapshot in one read. IndexedDB
reads only the current namespace's compound-key range, rather than re-reading every
account's payloads once per page. App guards refresh completion with an epoch and retains
usable results on failure. The UI searches the full snapshot and limits rendered rows.
Recovery opens a new independent document with `source: recovery`; it never marks a
recovered snapshot as a named saved problem. Incompatible records remain exportable.

The built-in and community task-book sources are visibly distinct: they are the two states
of one control beside the search field, and the collection under it is always the whole of
the chosen source. A preview and discussion leave the board untouched; only the explicit
open action passes through replacement and recovery. Built-in task types filter locally;
public query/pagination executes on the server. Expected fixture answers never enter
previews. On a narrow screen the window shows either the collection or the task chosen from
it: with the list hidden, the search and filters that steer it are hidden too, and the
statement, its discussion and the open action keep the full height.

A built-in entry (`src/tasks/library.ts`) defines its extra points with any point
definition of the model, written by names: every reference is a vertex or an extra listed
earlier, and `mapDefinitionRefs` (`src/model/scene.ts`) turns the names into point ids. The
circle-based definitions are excepted, because the task book authors no circles. A
face-based centre must name exactly the vertices of one face of the figure's hull; the loader
stores them in the order the editor stores (`faceRefsForDisplay`) and recognises the centre
as the editor does, so the point is the same one a teacher would build and a stated
definition that disagrees is refused. Instead of a template's figure an entry may give the
polyhedron by vertex coordinates (`vertices`, only beside the empty template). It opens with
no template, so the editor shows a hand-made polyhedron and no premises by definition apply
(D-030).

## Built-in help and practical introduction

A fresh ordinary visit shows `HelpWelcome` after draft hydration. Starting and skipping
both record the existing browser dismissal preference; unavailable preference storage falls
back to page memory. Meaningful restored work, incoming links and account-return visits
never receive an automatic invitation. Help remains a permanent manual entry.

`WorkspaceSessions` in `App.tsx` owns an ordinary `ScopedApp` and at most one temporary
practice `ScopedApp`. They use the same reducer, controls, solver and renderer. Each has
its own React portal host; only the active host is attached to the document. Inactive UI
state and camera therefore survive without duplicate document ids, focus targets or
canvas hit areas. A shared activity boundary guards App and Viewport global keyboard
handlers. `Viewport.setActive` suspends animation frames and long-press handling, and
resize ignores detached hosts; the camera is retained rather than fitted to a zero-size
container. Detached dialogs also ignore document-level keyboard/focus work.

The ordinary session remains mounted and owns its original repository, draft debounce,
in-flight writes, save acknowledgement guards, document, history, panel routes and selections.
Starting practice does not cancel or redirect any ordinary persistence. Practice has a
memory repository, unavailable authentication, no autosave and no URL imports. Its top
bar exposes return, help and the Library, which waits for the chapter that needs it;
guided work does not expose unrestricted Undo/Redo. The Library button is the ordinary
one: the same icon, the same first place in the bar, and the same button metrics, which
the two bars share in one rule rather than keep in two — the control the lesson teaches
has to be the control the teacher reaches for afterwards, and a test compares the two
rectangles. An ordinary storage error remains visible in practice
and directs the teacher back to export the actual work. Account-scope changes dispose the
scoped sessions; a hash navigation returns to the ordinary session and is handled there once.

Return detaches practice without discarding it, and Help resumes it during the same page.
Restart confirms loss of the practice only. Reload restores the ordinary draft; practice
is intentionally temporary, explained before entry and in its visible identity. On a clean
original, the primary completion action explicitly adopts the practice document through
`apply-document` and points to ordinary Save. A freshly opened exercise starts at the
first revision — the number the receiving workspace already shows — so adoption also
bumps the draft token: the draft is rewritten because the document changed, not because
its revision grew. Adoption does not transfer solution reveal or temporary guidance into
the document. With meaningful ordinary work the primary completion action returns to
that work, and a second, secondary action takes the chosen exercise into it — never
silently: it goes through the same `requestDocument` route as any other replacement, so
the platform asks and the displaced lesson lands in “Recovery”. The practice is
not discarded until that question is answered; a teacher who steps back from the dialog
still has the exercise they picked.

`practiceStep` observes a bounded sequence of real states: box template, teacher-created
AB₁ diagonal, leaving the drawing tool, the midpoint M of the edge BB₁, the cut AM, the
figure laid out flat and folded back, the point where AM meets the line of the edge A₁B₁,
the trace line D₁N, the section AMD₁, net, projection, vertex-A projection basis, the projection basis of the face AA₁B₁B, figure,
wireframe flags, “Default” flags, the open taskbook window, a ready exercise on
the board, and the three presses of its solution walkthrough. Two milestones the document cannot report on its own
— an open window and an unfolded figure — are passed in by `ScopedApp` as `PracticeStage`;
every other milestone is read from the document. Folding back counts only after the figure
has been unfolded, because the walk starts at the milestone already seen and «not folded»
is true from the beginning.

The midpoint and the cut are followed by the unfolding, before any construction that
needs the folded box: with the diagonal and the cut drawn, the figure lays itself out flat
and folds back, the net shown as a movement in which both segments travel with their faces.
The remaining milestones are one school construction rather than a tour of buttons, and the
chapter is named after its result, “Section”. A teacher continues the cut and the top edge
until they meet — the trace
of the cutting plane on the plane of the top face, which on a convex body always falls
outside the figure — **draws the trace line D₁N**, and then builds the section through the
cut and the vertex D₁. The section's top side lands on that drawn line, from D₁ to the edge
B₁C₁ the line crosses. The trace line is a milestone rather than a sentence for one reason:
the platform builds a section from three points in a single press, so a lesson that only
*said* “the upper side lies on D₁N” would be naming a line the drawing does not have and
a fact the teacher cannot check. Drawn, it is the move a teacher makes at the board, and
the section visibly lands on it.

Once the section stands, the net is opened as a drawing, and the sides of the section are
visible on the unfolded faces. The drawing is looked at from two bases in turn: from the vertex A, where A and C₁ fall
together, and perpendicular to the face AA₁B₁B, where the box flattens into that face, the
far vertices meet the near ones and the section shows as a plain quadrilateral — the flat
drawing of a school exercise book. The face is asked for in the spelling the whole platform
names it by (`faceRefsForDisplay`), because that is the row the list offers. Two of the
steps are constructions over several objects (D-093), each offered on the object it starts
from, so the chapter also teaches the one route a teacher is least likely to find alone:
choose an object, press the action that names the whole result, then point at the second
object. `practiceAllows` accepts `intersect-lines` and `add-section-from-pair` only over
the lesson's own operands, so the same construction over other objects is refused like any
other off-step command, and the scene grows enough at the trace for the ordinary refit rule
to bring the new point into frame. The lesson does not prescribe which exercise: `practiceAllows` only says when
`load-library-task` is the step, and the teacher chooses the problem. A window closed
without a choice returns the chapter to its opening action rather than stranding it.
Practice starts with a clean display: axes, coordinates and the grid are hidden. The
final preset shows filled faces, axes and the grid; coordinate labels remain hidden. Net and projection dimension/height
labels are also off in the temporary lesson, so incidental lengths do not compete with
the taught construction. Practice also omits the 3D projection-plane and ray decoration;
the actual projection and chosen direction remain unchanged. Ordinary document display defaults remain independent. The
observed milestone index is page-local; the initial clean flags cannot count as having
tried wireframe. The next actual control is the continuation. One principal explanation belongs to the actual current subaction;
Net, vertex-A projection and Wireframe prioritize the visible result while the next actual
action remains available. No timer, acknowledgement button or camera-motion threshold
advances the lesson.

`practiceAllows` guards only the temporary session's user commands. `PracticeGuide` makes
nonparticipating controls inert, highlights the exact live target, and exposes compact
panels only when needed.

Inside a step, what to press next depends on the tool, on what is chosen and on whether a
request over several objects is collecting; the last two are the workspace's own state, so
`ScopedApp` asks `practiceWait` with them and everyone reads that one answer
(`PracticeSurface`). It names a tool, a point or a line on the drawing, or a button in the
chosen object's properties, and carries the role the press plays — an endpoint of the
segment being drawn, the object an action starts from, or the operand a started request is
waiting for — because the three read differently to a teacher. The card words it
(`practiceTargetKey` keys the copy), the panel lights the control it names, the drawing
rings it, `practicePickAllowed` accepts presses on it and nothing else, and `guidanceMiss`
answers a press that lands elsewhere in the same card. Action buttons carry their action's
id as their practice target, so the lesson names a construction rather than a selector that
would have to be kept in step with the markup. A step answered inside the object's
properties opens the left column and lets the panel follow the construction; the next step
releases it, because on a screen up to 1400 px that column is a drawer over the tool rail.
The handover that hands a finished construction to the column (`AppState.created`) leaves
the drawer alone in the lesson for the same reason: opening it there as well made it slide
out and back in between two presses.
The two points the chapter builds are named by the platform, and the copy speaks about them
before they exist, so `practiceNames` reads a name that is already on the drawing and asks
`nextAuxName` — the very choice the reducer will make — for one that is not yet there. The
same function hands the copy the cut's own phrase in the accusative, because the interface
renames it under the teacher's hands: continuing it to the trace turns “segment AM” into
“line AM”, and the step that asks them to press it again says what the drawing says.

The lesson closes in the task's own column and in the solution walkthrough. The exercise
taken from the taskbook arrives with its data filled, so the chapter is three presses —
“Solution walkthrough”, “Show first step”, “Show answer”. The middle one exists for every
exercise the collection offers, and that is not an assumption of the lesson's own:
`src/tasks/library.test.ts` solves each of them and requires at least two steps. The chapter
keeps the promise the taskbook one made out loud: the answer stays hidden until the teacher
opens it. From the first step on, reading the solution is free: `practiceAllows` accepts every
walkthrough navigation (next, previous, all steps, collapse, active step, card or strip, and
the answer toggle), and `PracticeGuide` leaves exactly those controls live, while leaving the
card, the method and the figure stay withheld. The lesson ends when the answer is shown, but
the walkthrough does not: it stays open with the answer visible, the task column stays
mounted, and leaving the card, entering it again and every other way of reading the solution
stay free; editing the figure stays gated, and the completion actions are the way into real
work. The column has to be there for it: ordinarily the guide card stands where “Problem and
solution” would, so from the first step of the chapter `App` mounts the column and the card
moves into the row above the workspace — the same layout a screen under 1400 px uses, asked
for by name (`workspace--practice-row`) rather than by width. In that row the chapter map is a
single line of numbered circles: eight names have nowhere to go there, and the line above
already says which chapter the lesson is on. `revealTask` opens that column for the chapter,
because on a narrow screen it is a drawer and the step is pressed inside it. A marked control
is scrolled to the middle of its column when the page says a press at its centre would land
on something else: the solution's own controls stick to the bottom of that column and stood
exactly over “Show answer”.

While a request over several objects collects in the lesson, its floating strip stays away
from the drawing altogether and only “Stop selecting” comes down beside “Cancel segment” under the
figure. The strip hangs where the top edge of the box is drawn on a
laptop, and the step's whole business is pressing that edge; the card carries the request in
words already, so what the strip adds there is an obstruction. The mark the lesson draws on
the drawing sits above the floating strips for the same reason — it lives beside the label
layer rather than inside it, since that layer is deliberately under everything a hand
reaches for. The “View” list opens below the header and is bounded to the remaining workspace, and where one column
of its settings would scroll it flows into up to three, so every setting is in view at 1366×768.
Camera controls, flat-view fit/zoom, Help, return, restart and pending-segment cancellation
remain reachable. A step whose answer is a choice marks what there is to choose from
rather than one control: every exercise card carries the mark until a task is chosen, and
then it steps aside for the solid ring on “Open problem”, so only one cue speaks at a
time. The mark is not a frame around the list — a scrolling list would cut its own frame
in half.

A step whose answer is a value in a list — the figure template, the two drawing bases — has
one source for that value, `practiceListChoice`, which the mark and the field
both read, so neither can drift from what `practiceAllows` accepts. Where the browser
draws the list, the taught option is coloured and the rest are disabled. Where the pointer
is coarse the list is drawn by the system instead, and nothing the page says about an
option arrives there: not its colour, not legibly its refusal. So on a coarse pointer the
field itself draws the list (`Select`'s `taught` prop, `TaughtSelect`): the same values in
the same groups, the taught one carrying the same colour, the rows the step does not
accept dimmed and inert by the ordinary gating above, and the list opened on the taught
row, which can sit far down a long one. Both lists keep every value the field has; the
lesson withholds a value by refusing it visibly, never by hiding it. A mouse keeps the
native list everywhere, in the lesson as in ordinary work.
The collection window also drops the discussion section for the temporary session, which
cannot sign in to use it and has no room to show it. The collection window lends
the closing chapter its own browsing — the
exercises, their search and filters, the statement and “Open problem” — and withholds
what leads out of the lesson: the other destinations, teacher publications, file actions
and the discussion behind a sign-in. The destination already open stays lit, because it
says where the teacher is and pressing it changes nothing. Practice loads the exercise
through the reducer rather than through `replaceDocument`: the temporary example has no
recovery slot to promise, and a dialog offering one would say something untrue. Both lists retain the
field's actual options and its taught and current choices.
Practice omits the inactive task tab, the coordinate editor, and the overview's scene-objects
card and length-unit row. Selecting the requested box returns its editor to the figure
overview. Completing the final display comparison closes the “View” list so the
result is visible.

Scene taps and hover promises share `practiceEndpointAllowed`; a forbidden face, edge or
vertex cannot promise or create extra geometry. The filter runs after normal tap/drag
classification, so camera orbit/pan works when a drag starts on a vertex or face, even with
a pending first endpoint. An explicitly visual endpoint ring follows the real viewport
projection without creating a document object. The teacher chooses the tool, both ends,
each tab, the projection basis and display presets. Guide transitions do none of these
learning actions. The gate ends when the result becomes ordinary work.

`practiceGuidance` supplies one title, action sentence and short teaching observation
for each real subaction, with an optional practical tip. `ContextualGuidance` renders
that explanation once in normal document flow. On a desktop, `PracticeGuide` occupies
an instruction card in place of the otherwise inactive task column; the card sizes to
its content. At widths up to 1400 px, and in the closing chapter at any width, the card
stands above the workspace in a bounded instruction row instead; after the lesson the same
row holds the completion strip.
Both layouts show the complete current instruction without reserving a separate slot
for a floating explanation. The card's height is fixed by the row it stands in and its text
is not, so every walk through the lesson measures each step's card as it passes
(`expectCardFits` in `e2e/practiceRoute.ts`), and one test walks the whole lesson at the
narrowest width the guidance is drawn for. The layout spec's own sweep — one step across
every width — is the other half of the same rule; on its own it let two clipped cards
through a whole feature. An eight-chapter progress map supplies orientation — numbered circles alone in the row,
where the names have no width; the
highlighted live control or vertex supplies the action. While the collection window is
open the step belongs to `PracticeWindowNote` inside it, and the card drops its callout
rather than print the same sentence a second time three pixels away — on a wide screen
the window does not cover the card. Both render from the same copy source, and
`TasksModal` shows the note as an ordinary slot, knowing nothing about the lesson. On a
screen too short for both the instruction and the statement it promises, the note keeps
only its action sentence. The completion is a strip in that same row rather than a card: what was done, the primary
action (return to the teacher's own work, or continue with this exercise), the secondary
“Take this exercise into work” when the teacher had work of their own, the saving note as
visible text, the three reference routes grouped behind “What next?”, and “Start over”. The
exercise's statement is not repeated, since the walkthrough and the task column show it. No explanation is positioned over geometry or duplicated in a separate locator
strip. The current control describes
its explanation accessibly. Instruction updates leave valid focus in place. If a guide
transition disables the focused “View” command, the open Popover moves focus to its
next available command; closing the completed “View” choice returns focus to its
opener when necessary. Focus that a step has stranded — left on a gated control or dropped
to the page after its holder disappeared — is handed on to the highlighted control, so the
“View” opener ending with its chapter does not end the keyboard route.

Endpoint rings, the existing orange segment and brief reduced-motion-aware emphasis of
the actual net segment/projection label connect explanations to the rendered result. The
ring marks a line as well as a point: the line itself is lit along its length, because a
teacher aims at the line rather than at a spot on it, and the ring says where the press is
easiest. That place is not fixed to the middle: `practiceSpot` asks the picker where a
press would actually reach that line and takes the first free place outwards from the
middle. At the lesson's own camera the middle of AM falls on the vertex D, and a point
takes a press whatever else was asked for — so a ring left there could not be pressed at
all, least of all by a finger, whose zone is wider than a pointer's.
The first endpoint instruction distinguishes a short tap from a drag to rotate the
figure. These cues never rotate the scene or add a mathematical object. Completion
links open three reference topics — a task of the teacher's own, the constructions the
lesson did not use, and saving and presenting — and none of them performs the action or
bypasses practice isolation. The first of the three is worded for what the lesson leaves
undone: it has just solved a ready exercise, so what a teacher still needs is to pose one
over their own figure.

`HelpWelcome` and the Help overview use the same code-native `IntroDrawing` illustration,
which shows what the lesson ends with rather than the first line of it: the section AMD₁,
the trace N outside the figure and the dashes that reach it. Every place in it is the
parallel projection of the place the lesson really builds, so the card promises a picture
the teacher will actually see. The card is an invitation and nothing else: it says that the
introduction walks through the interface, names the concrete teaching result without
showing incidental dimensions, and offers one start action and one refusal. The route of steps, the isolation of the practice document and its
lifetime stay inside the introduction and the overview — the card appears only on an empty
board, where there is no work to reassure anyone about. It takes focus on the dialog
itself rather than on the first control, so a card that opens by itself never greets a
teacher with “Skip” highlighted. The overview has one
start/resume action, a concise explanation of practice isolation and lifetime, and
three direct reference routes for construction, solving and the lesson lifecycle.

`HelpModal`, `HelpReference` and `HelpPrimitives` provide that overview/practice entry and
six independently readable lookup topics. The first topic is “First drawing”. Reference
detours from the overview include a return to it; closing Help during practice returns
to the same practice state. The overview avoids duplicating its primary resume action
in the navigation. `useHelpSession` retains per-topic scrolling, disclosures and a return from an overview reference detour within the page. Handbook
navigation neither changes the URL nor edits scene/history/storage. Real screenshot assets
are embedded in the single-file build. Manual switches compare actual views and lesson
lifecycle stages. `ExpressionPractice` uses the production exact parser/formatter; roots,
absolute value, fractions/decimals, arithmetic/parentheses, integer powers and all four
trigonometric functions have visible recipes and their actual syntax limits. Restricted
field rules and shared units/scales remain separate from general numeric expression syntax.

## Scene link

Both link forms give the recipient an independent copy: the author's edits do not travel
into it, and the recipient breaks nothing of the author's. `#i=<shareId>` is a snapshot
published to the cloud; the identifier is random and not equal to `documentId`, because the
snapshot is read by everyone who has the link, while the working document's own address must
never be exposed. Creating and opening this form needs the site and the network;
publication is available to a signed-in user. `#s=<base64>` is the whole scene in the
address and needs no cloud snapshot, but the address itself carries no application and does
not guarantee it opens standalone.

The type is chosen before creation, with a prominent “Online / Data in the address” toggle.
Online is selected by default only when publication and the network are both available;
otherwise embedded is selected, and the online option is disabled with an explanation. The
embedded URL is measured before the result is shown: an address longer than
`LONG_LINK_LIMIT` does not go into the field and is not copied — an available online
snapshot or exporting the current `DocumentState` as a file are offered instead. A
publication failure leaves an explicit embedded fallback. The solution and its reveal state
are not included in either link form.

Every online share is an immutable, irrevocable snapshot. Publishing always creates a new
random `shareId`; updates and deletions are forbidden by the schema, and deleting the
account clears the owner without taking away a link already handed out.
`CloudBackend.listPublishedShares` returns only `shareId/title/createdAt` metadata to the
owner, after which the UI sorts it locally. The listing title is a publication-time label;
opening the lesson derives automatic names from its document codes in the recipient's
language and preserves authored names verbatim. Publicly, only reading a known id is allowed;
an anonymous or someone-else's listing is forbidden. In the account panel, a publication can
be found and copied again, but it cannot be turned off (D-026).

Opening `#s` and `#i` goes through one state machine. An embedded document immediately
gives a valid snapshot; an online link distinguishes `loading`, the absence of a cloud
client in this build, an offline/temporary network error, a missing record, an invalid
record, and `ready`. Before `ready`, the current document does not change; a temporary
error offers a retry. If an already-ready snapshot could not be written locally, a separate
`apply-error` holds the document itself and retries applying it without a new fetch; this is
not disguised as a network error.

Cleanliness is decided by the `isMeaningfulDocument` function from `DocumentState` itself
and the revision up to which it has only been looked at, not by whether an autosave envelope
exists. A document of any provenance other than `source: new` is work. A fresh one is clean
at revision 1 and stays clean while only its preparation changes — the drawing on show,
its switches, the method — even though each such change is saved and bumps the revision;
any content revision (the figure, the task and its data, the statement, the scale), an
undo or redo, or a drag makes it work, and it stays work even if the edit is undone. That
marker is `AppState.pristineRevision`: set at a document's first revision, carried forward
by a preparation-only bump, cleared by any other. It is workspace memory and never enters
a document, a file or a link; across a reload only the local draft companion
(`DraftHistoryRecord.pristine`) vouches for it, and only for the exact revision it was
written with, so a draft without that word counts as work. The same answer decides every
replacement question, the Save accent, whether the Library opens on the task book, the
automatic welcome and the practice completion route; `TasksModal` receives it from `App`
rather than asking a `DocumentState` alone. On a clean start, an incoming independent
copy with a new UUID is written straight away as the draft, with no recovery entry for the
empty template. Meaningful work stays on screen until a contextual choice is made, and is
moved to recovery once a link is accepted.

The question about that choice is one dialog with three occasions (`ReplaceDocumentModal`,
`kind`): opening a saved problem, accepting a shared link, and “New problem”. The mechanics
are shared — the same `replaceDocument` puts the current work into the draft and into
“Recent replacements” before the new document arrives — and so is the sentence that says so,
which is what makes the replacement undoable. The words around it are not: a teacher who
pressed “New problem” opens nothing, so that occasion asks about starting a task and its
button says the same. Only the shared link is undismissable: the platform holds it until it
is answered, while the two the teacher started themselves close like any other dialog.

After acceptance, or an explicit “Keep current work”, the share hash is
consumed via `history.replaceState`, preserving the pathname and search. An error leaves the
hash in place for a retry; for a state that is finally no longer needed, there is an
explicit action to remove the link from the address.

The statement has two modes. `plain` stores only independent author text. `scene` stores a
sequence of text nodes and typed references to the figure, a round solid, a point id, a pair
of line endpoints, a validated face, a parameter, or a task field. A new task immediately
gets an editable scene template of the chosen kind; there is no separate automatic original.
A reference's label is rebuilt from the current model every time, so renaming or changing a
parameter never requires rewriting the statement. A deleted reference remains a visible
error for replacement or deletion, but does not block computation. Hover and focus highlight
the same semantic object across every visible drawing. `app/statementFocus.ts` classifies
the reference once for spatial/projection cues and net focus: a body target uses the
figure's or constructed polyhedron's hull faces, a round body uses its surface, and a
tetrahedron field uses the hull of its four points. Naming order never defines a body
surface. Plane fields use an existing visible section when available, otherwise their
defining objects; a hidden section is not revealed by focus. Converting to plain text replaces
tokens with their current labels and is undone in one history step.

A line is named by the object, never by the click that reached it. The hit test answers the
same edge as A,B through one face and as B,A through the other, so `lineEndsForDisplay`
(`src/model/scene.ts`) runs a pair of ends through `faceRefsForDisplay` — the traversal
that already names faces and names a selected edge in the strip under the drawing — and
`pick-segment` puts them into a task field in that order. Everything reading the field then
agrees: the chips of “Problem data”, the token in the sentence, the label the solver draws
on the direction vector, and the question over the solution. Points chosen one at a time are
a list and keep the order they were chosen in; a field is never reordered at display time,
so the text cannot disagree with the data it shows.

That rule is not the statement's own: `lineNameForDisplay` (`src/model/scene.ts`) is
where a surface asks what an undirected line is called, and no surface spells out the order
it happens to hold the ends in. Each of them held a different one. `Scene.segments` keeps
them as the pencil went — the click that started the line is `a` — so a segment drawn from C
to A read “segment CA” in the strip, in the heading of its own menu and inspector, in the row
of “All objects” and in the sentences about hiding and deleting it, all beside a statement
calling the same line AC. The rows of “Edges” took theirs from the winding of the face they
were walked out of, and showed DA and B₁B under a heading that said “Edge AD”. Now every
surface that writes a line down asks one vocabulary instead of spelling a name of its own:
`src/app/segmentNames.ts` answers with the noun and the letters together, and the strip and
the menu (`selectionDescription`, `src/app/objectActions.ts`), the inspector with its
“Vector” switch, both groups of the catalogue (`src/ui/FigurePanel.tsx`) and the messages
about hiding and deleting (`src/app/store.ts`) write down what they are given.

That vocabulary is two rules, and the second one carries the mathematics. The noun follows
the object: a plain construction is “segment”, one continued past both ends is “line”, one
carrying an arrow is “vector”. The drawing already said all three — the dashes past the ends,
the arrowhead at `b` — while the words said “segment” to every one of them, so the inspector
could offer “Reverse vector” over a heading calling the same object a segment. Russian
agreement is data and not logic here: every form of each noun is spelled out in `LineNoun`,
because the noun “line” drags the agreeing forms of “bold” and “hidden” along with it and no surface should
have to derive one and get it wrong.

The letters then follow the noun. “segment” and “line” are undirected words and take the
undirected name: the line through A and C is AC however the pencil went. “vector” is a
directed word and may not — a vector drawn from C to A *is* CA, the very pair the inspector's
“Vector C → A” switch and the “Reverse vector” action already spell out — so its letters come
from `edgeName` and the arrow decides the order of the ends exactly as it decides the picture.
A consequence worth stating: “Reverse vector” renames the object, in the strip, in the menu,
in the heading and in the catalogue, because the reversed arrow is a different vector, while
the name of a segment depends on nothing at all.

Two things stand outside that rule on purpose. The task statement's fields stand for an
undirected “line” (`twoPointLine`, `src/solve/types.ts`) and no field of any task means a
vector, so the token, the plain-text export and the object list of the statement editor keep
the canonical name and never say “vector”: a vector put into a field is the line it lies on.
And the document keeps the ends the teacher drew, so dressing a line up moves no letter of
what the class is asked about and nothing is rewritten under a saved lesson.

The sentence a point's definition is written as asks there too. It is the row of the same
catalogue the drawn segments are listed in, so “midpoint of CA” stood one line away from the
segment now called AC; `describeDefinition` (`src/model/scene.ts`) names the line of a
`midpoint`, a `ratio`, an `on-line`, a `cross-lines`, a `cross-plane` and a `foot-line` the
one way the figure names it. That is why the rule lives in the model rather than in
`src/tasks`: the model may not reach up a layer to borrow it, and a second copy of it beside
`describeDefinition` is exactly the thing that produced two names in the first place.

Three of those definitions do carry a direction, and the sentence keeps it in words instead
of in the order of the letters. A ratio names the end it counts from — “on segment AC, ratio 1 : 2
from C” — and the ghost label under the cursor names it too, because the name no longer
says which end it is. A point on a line stays a vector equation, so only the line before it
is canonical and the vector after the coefficient is not: “on line AC, CQ = 1/3·CA” is the
point 1/3 of the way from C towards A, while `·AC` there would be the point on the other
side of C.

The letter on the left of that equals sign is the point the row is about, and it is the one
thing a definition does not carry: `describeDefinition` takes the id of the point it is
describing and asks `onLineEquationParts` (`src/model/scene.ts`) for the three letters of the
equation. Until it did, a fixed `P` stood there, and the catalogue read “Q — on line AC, CP =
5/4·CA” about the point it had just named Q. A ghost under the cursor has no point to
name yet, and none is invented for it: the sentence then states the same step the way a ratio
row does — “on line AC, 5/4·CA from C”. The editable row of the point inspector writes that
equation around a text field for the coefficient and reads its letters from the same place, so
the row and the field one click away cannot call the three things by different names.
`src/model/definitionNames.test.ts` reads every kind of definition back letter by letter and
requires each run of Latin letters to spell out points of the scene, with the coordinate frame
of a longitude (D-083) as the single deliberate exception. A foot of a perpendicular has no
direction to keep at all; it is named “onto line AC”, not “onto the edge”, because the foot is the
one on the whole line and can land outside the
edge that fixes it. `src/app/segmentNames.test.ts` compares those sentences with every other
surface — the strip, the heading, the statement and the messages in one comparison, which is
the only way «one row away from each other» can be checked at all — and
`src/model/definitionNames.test.ts` reads the directed ones back as arithmetic and checks
that they still land on the point the definition builds.

The stored order is not rewritten: this is a display rule, and a reopened document keeps the
ends exactly as they were drawn — the arrow of a vector still points where it pointed.
`edgeName` (`src/model/scene.ts`) stays the raw spelling of a given pair, for the places that
do mean a specific order: the ends of a vector, “Vector C → A” in the inspector and “Reverse
vector: A → C” among the object's actions, and the vector equation of a point on a line
(«CQ = 1/3·CA»), where the two letters are a direction rather than a name.

Once a step of the solution is on screen, the token of a task field carries the accent its
own object carries in the drawing — the first object blue, the second violet, the answer
crimson. `taskFieldAccent` (`src/tasks/statement.ts`) declares one colour per field of each
task, because the colour belongs to the object and not to the field's place in the list:
“distance from a point to a plane” draws the plane blue and the point violet. The
declaration is pinned to the solvers themselves (`src/tasks/statementAccent.test.ts`): every
kind of task is solved, the cues showing each field's object are found by their geometry, and
a field drawn in more than one colour — the triangle of “area of the triangle” is blue while
its sides are multiplied and crimson once it is the answer — is given no accent at all.
`aux` and `focus` are not accents: one is the muted background of a step, the other belongs
to the pointer. The accent lives exactly as long as the drawing it promises — `state.solved`
with at least one revealed step — and its colours are the `--cue-*` variables of
`styles.css`, checked against `PALETTE.cue`.

A reference to a task field is the field itself, not a copy of it in the text. Clicking it
arms waiting for an object (`set-active-slot`) and opens a list narrowed to what the field
accepts; the chosen value is placed into the field by the same actions that a click on the
drawing fills it with (`src/app/slotFill.ts`), and `replace-statement-reference` never
applies to such references at all — otherwise the text would start naming one object while
a different one was being solved for. The remove button is decided by
`statementNodeRemoval` (`src/app/statementTokens.ts`) based on the field's value, not on its
label: for a field with a value it clears the field, for an empty one it removes the mention
from the text. The field remains a task field; `taskFieldsMissingFromStatement` shows such a
mismatch in “Problem data”, and `mention-task-field` restores the mention in one step. The
statement also counts a field as named when the text names the chosen object itself — “Given
cylinder OO₁ … construct the section by plane MNK” disagrees with nothing.

In linked-statement mode, the “Problem data” block collapses once the text already names
every field: repeated rows would add no actions. Any unnamed field leaves the block open and
does not let a mismatch be hidden. In plain text the block never collapses, because there is
nowhere for fields to sit inside the line. The heading and wrapping actions occupy their
own row; the explanatory text uses the entire panel width below it, including when fields
are expanded.

For a scene consisting of round bodies, generated volume, surface-area, and section
statements name the selected body through its task-field token exactly once. Changing the
target therefore changes the subject without leaving a second stale body description.
`tasks/bodyStatement.ts` shares body wording between linked references, library previews
and the compact overview of a single round body. The overview uses the current body
definition rather than the initial template parameter summary; multiple round bodies
show an object count and remain accessible through the object browser.
It may include the template's authored height only after matching the native axis references
and their exact coordinate definitions to that template; it displays the original parameter,
not a measured axis length. A moved/redefined or independently constructed axis cannot
inherit that given. `model/roundBodyGivens.ts` shares that premise provenance with formula
explanations. Explicitly entered axis or radius-point coordinates are copied from their
point definitions into the body wording, never from resolved coordinates. When a dependent
axis or base-radius definition needs further givens, untouched generated statements show
an actionable incomplete-condition notice in the problem column. Its edit action
opens and focuses the existing linked editor, and preserves its tokens.
The notice remains until the teacher actually authors the condition; authored linked or
plain wording is not interpreted heuristically. Solver input remains the structured scene,
so the notice distinguishes complete numerical input from incomplete teaching premises
without changing D-012's warn-rather-than-parse contract. No new persisted reference kind
or completeness confirmation flag is needed. Formula solutions separately explain supported
dimensions from the same explicit coordinate definitions. A missing built-in derivation
for a dependent construction remains a solution warning even after the teacher edits the
statement: ordinary prose cannot certify a solver premise. Exact substitution into body
formulas remains available and is identified as such. `solve/roundDimensions.ts` supplies
the same evidence to volume, surface-area, circular-section and axial-section consumers.
Each consumer requests only the dimensions it uses: a transverse cylinder circle and a
cone base circle need no numerical height, while axial sections and a cone circle above
the base use height as well as radius. Unused dimensions produce neither derivation steps
nor dependent-dimension warnings. Section radius evidence precedes its numeric
substitution, and both circle and polygon branches retain the relevant warnings.
`model/roundSectionPremises.ts` certifies three distinct cylinder-generator points at a
common fraction against their semantic definitions and current geometry. Both the generated
condition and `solve/roundSectionProof.ts` consume that certificate: a level section needs
no numerical axis height, while missing radius givens remain visible. This shared model
rule does not depend on UI or solver output. Its scene-based condition adapter retains only the last body/point selection per immutable scene in a WeakMap, so hover and disclosure do not repeat exact scene resolution; new scenes or changed selections invalidate that entry. `solve/roundSectionDerivation.ts` explains
other existing round sections: coordinate planes use the common coordinate directly,
general planes show their normal and equation, cone circles use axial-triangle similarity,
and sphere circles use the perpendicular distance and Pythagoras. Axial polygons show the two axis endpoints for plane-membership verification, then identify
the diameter and perpendicular height before the rectangle or triangle area formula. They
do not introduce an unused list of section-vertex names.
Computed section centres use the full scene namespace and appear only with their proof
steps. No new round shape, approximate intersection or independent symbolic parameter is
introduced.

Solvers in both modes read only `taskKind` and the task fields. They never parse Russian
text and never get values from statement tokens. Hover, focus, highlighting, and the
temporary "insert by picking on the drawing" mode are UI state and are not part of
`DocumentState`. Reference selection is handled by every visible representation — the 3D
scene, the net, and the projection — with the same hit-test priority: point, then line, then
round solid, then face. It does not switch the standing construction tool: an unfinished
exact or sketch line is safely paused, the statement token is recorded under its own private
history origin, after which the same line continues from its first end. The line's own
temporary auto-created end is never offered as a statement reference and is rejected at the
reducer boundary: such a token would outlive its owner's undo. Cancelling the line preserves
a durable reference already inserted; completing it gives the reference and the line two
independent Undo steps.
The document history includes the scene, the task kind, the fields, the statement, and the
scale; character-by-character typing is grouped, and a mode conversion or a kind change is
undone in one step.

The bounded `DraftHistory` companion stores at most 30 past and 30 future snapshots in a
separate scoped IndexedDB store. It is keyed to the current draft's document id and
revision and every snapshot is validated through the document parser on hydration. It is
not part of `DocumentState`, envelopes, recovery, archives, shares, named scenes, or cloud
operations. Replacing the current document writes an empty companion for the replacement.

## Public task book and discussion

Catalog publication (`#p=<publicationId>`) is separate from immutable sharing (`#i`, `#s`).
`src/app/catalog.ts` defines a dedicated `CatalogBackend` for profiles, catalog metadata,
publication detail, listing lifecycle, accepted-opening statistics, votes, and comments.
`HttpCatalogBackend` implements it without the document synchronization outbox. The
browser test build uses `MemoryCatalogBackend`; an offline build makes no catalog calls.
Profile changes do not replace `AuthUser` or recreate the document session.

Catalog content is a validated immutable snapshot, deduplicated in `share_payloads`.
Only explicitly listed catalog rows enter anonymous discovery. Withdrawing a publication
changes its listing state; its known address remains readable, with a withdrawn notice.
The author can relist it. Catalog and comment author labels join the current public profile;
email and private owner ids are excluded from response metadata.

App handles incoming `#p` with an epoch-guarded preview fetch. It creates an independent
copy only on explicit opening, preserves meaningful work through the existing replacement
boundary, and keeps the loaded snapshot available after a local apply error. A successful
apply shows an attribution notice for that current document session and sends a best-effort
view event. A new working document does not inherit that notice as a claim of authorship.
The event uses a random publication/day-scoped browser token, with in-memory fallback if
storage is unavailable. The server hashes it, deduplicates transactionally by UTC day,
excludes the authenticated owner, and retains only recent dedup buckets. Counts measure
openings, not unique people; metrics never affect scene durability or block opening.

### Anonymous service metrics

The cloud build reports four best-effort event codes through `src/app/telemetry.ts`:
`application-opened`, `scene-edited`, `solution-prepared`, and `share-created`. The reporter
sends each event once per page and UTC day. `App` reports `application-opened` when the page
is visible and again on each return to the tab, pointer press, or key press, so a board left
open for days is counted on every day it is shown, not only on days it is edited. It uses
`credentials: 'omit'`, attaches one random UUID read or created in browser local storage,
and sends no request in the offline build. It stays silent in a browser that reports
`navigator.webdriver` and in one where the dashboard has loaded a report: that browser
belongs to the operator, whose own checks would otherwise be a large share of a small
audience. A failed report is
ignored, so neither local work nor sharing waits for analytics. The teacher is told what is
collected in built-in help, as the “What data the platform collects” entry of “Save and show”,
beside the one about files, links and the account; a change to what is
collected changes that entry and `public/legal/privacy.html` with it.

`POST /api/telemetry` checks the platform origin and increments one `(UTC day, event)` row
in `telemetry_daily`; a request whose user agent is missing or names a crawler, link
preview, or headless browser is answered the same way and recorded nowhere. When the UUID is present it hashes it and inserts one
`(UTC day, browser hash, country, region)` row in `telemetry_visitors`; the place comes from
the request address through the in-memory locator of `server/geo.ts`, and the address itself
is not written anywhere. The API does not read a session. Visitor hashes expire after 90
days, and therefore measure distinct browsers, never people. `AnalyticsPage` at `#analytics`
calls the separate, private `GET /api/admin/telemetry` route only after the normal session
matches the server-only `ADMIN_EMAIL` setting. A visitor who is not that account is returned
to the ordinary application before any dashboard content is rendered. The response is
`private, no-store` and contains only daily workflow totals, distinct-visitor counts,
visitor counts by place, and a comparison of the last whole UTC days of the period with the
same number of days before them. Today is outside both halves because it has not ended; a
previous half the record did not fully cover — it starts before the day after the migration
that began the record — has no value rather than a partial one; `src/admin/geography.ts` names countries and Russian regions at
display time. See D-095 and D-096.

The same discussion target identifies either a checked built-in task id or a catalog
publication id. Anonymous readers can inspect ratings and paginated comments. A signed-in
user with a public name can keep one vote (-1/+1), replace it, or remove it (0). Comments
have client-generated retry-stable ids, bounded plain text, live attribution, and an explicit
own-comment removal action. Profile, vote, and comment writes are online-only and use the
server's session, origin, validation, and rate-limit rules. They do not edit the lesson.

### Private marks in the taskbook

A favourite is one teacher's private mark on a taskbook address — the same `TaskbookTarget`
that carries votes and comments, so a built-in exercise and a published task are marked
alike and the taskbook needs no second identity for a row. It is not document state: it
never enters `DocumentState`, the undo history, a snapshot or a share, and unlike a vote it
joins no public count and reorders nobody else's list.

`src/app/favorites.ts` holds the model — the marked set, the changes still owed to the
account, the ordering and the grouping — and `useFavorites` binds it to one persistence
scope: the device list without an account, the account list with one. The taskbook window
is what turns the account exchange on, so a lesson that never opens the library asks the
account for nothing. Marks made before signing in are never adopted silently (D-077): the
account list opens with an explicit offer to transfer what the device holds, and that
question is answered once per browser and account.

The list decides its order when it is built, not while it is on screen. Marking a card
changes its star at once and its place only at the next opening, so the row a teacher was
about to read does not move under their hand; within the marked group the newest mark
leads. Marks obey the search and the filters instead of overriding them — “Favorites only” stands
beside figure, method and level, and one reset clears them together
(the collection choice below is a destination, not one of these filters, so it survives
a reset, the way the built-in/community source already did).

Every built-in task also carries a `collection` code — `core` for the base taskbook,
`supplement-1` and further ones for a themed addition — read at display time from
`LIBRARY_COLLECTIONS` (`src/tasks/catalogMetadata.ts`), the same table shape as levels and
figures (D-021: the document holds a code, and a label is chosen where it is shown). The
taskbook window's left rail lists “All problems”, the core collection, and every further
collection that actually holds a task, each with a live count over the current search and
filters; a collection nothing has been added to yet stays off the rail. Below about 1100 px
of the dialog's own width the rail becomes a row of tabs above the filters instead of a
standing column.

Built-in exercises are grouped in the browser, where the whole collection already lives.
Published tasks are paged by the server: `GET /api/catalog/favorites` returns the marked
publications ordered by the mark, drawn as the group above the shared list, and the ordinary
pages drop what that group already shows — otherwise a task marked on the seventh page
would never reach the top of the first. A withdrawn publication stays in the list and says
so. A mark whose exercise this build does not know is skipped when the list is drawn and is
never quietly deleted.

What has not reached the account is kept per address as the last action on it, not as a
history of taps, so a teacher who marks and unmarks the same task offline owes the account
one write. The answer that arrives never overwrites a change made while it was in flight. A
refusal the account will repeat — an unknown address, the list limit — drops that one change
instead of holding every later mark behind it; a mark made without an account queues
nothing at all.

## Solvers and visualization

Solvers in `src/solve/` do not depend on Three.js. They return steps, formulas, and
semantic cues: a vector, a normal, an angle arc, a perpendicular, or a polygon.
`src/scene/viewport.ts` is responsible only for drawing them.

The active step's drawing replaces the previous one entirely: clicking a step shows exactly
what that step is talking about, otherwise by the end of the solution the figure would carry
every vector, normal, and arc at once. Hence the rule: **every step has a non-empty set of
cues**. An empty set would mean not "nothing to show" but "erase everything," and an
arithmetic step would extinguish the very construction whose numbers it is discussing. A
step names its subject explicitly — "dot product" shows the same two vectors as the step
before it, and the step where `d` is obtained shows the perpendicular itself. A set shared
by several steps is declared once in the solver (`directionCues`, `planeCues`,
`resultCues`), so two steps about the same thing never disagree in their picture. The rule
is checked by the corpus in `src/solve/solvers.test.ts`, which must reach both branches of
diverging solvers. The dimension layer (`src/solve/dimensions.ts`) knows nothing about its
own points: the normalizing step takes the drawing of the solution's first step — the
coordinates it is actually talking about — and the scale-restoring step takes the final one.

A step can also name where it is best read from (`SolutionStep.view`, D-060 again: the side
the class looks at a step's picture from is part of the picture). The rule is one per
geometric situation of the task, in `src/solve/stepViews.ts`, and `solve` applies it to every
method's solution alike, so the geometric and the coordinate explanation of one angle stand
the class at one place:

- a dihedral angle and an angle between planes are read along their edge — the line the two
  planes share — where the linear angle stands in true size and each face is a ray;
- an angle between two lines is read across both lines: carried to a common point they span
  a plane facing the camera, and the angle is its true size;
- an angle between a line and a plane is read across the line and the normal — the plane
  edge-on, the line and its projection in true size;
- a distance from a point to a plane is read along the plane, horizontally where the plane
  allows it (the figure stays upright, as a side view at the board), otherwise across the
  longest side of the triangle naming the plane — the plane is a line and the perpendicular
  its own length; a distance to a line is read along the line, and one between two lines
  along the first of them;
- a triangle and a section are read face on, and each step of the trace method face on to
  the face it stands on (`faceView`, declared where `traces.ts` builds the step);
- a plane equation, a volume and a surface area have no view: the whole figure is their
  subject.

A step receives its situation's view when its own cues show it, decided in exact arithmetic
— an angle whose both arms lie across the direction, a polygon in the plane, a stroke from
the point along the normal — never from a title or an id. The view is `trueShape` when the
step's figure lies in a plane across the direction (its angles and polygons are then drawn
undistorted, and `plane.through` is a point of that plane), and `aim` is a point of the line
the look runs along, where there is one (see «The camera frame»). A direction and its
opposite show mirror images, so every view is turned to the side of the opening isometric
view (`fromCameraSide`): two steps that computed their directions in opposite senses still
agree, and the flight from the opening view is less than a quarter turn. The corpus in
`stepViews.test.ts` checks every step of every library task and method against an oracle
computed from the task's own data and against the step's cues, and that reordering the task's
points changes no view.

A step's title says what its lines actually hold. The coordinate argument for skew lines
writes three vectors — a direction vector of each line, and the vector joining a point
taken on one to a point taken on the other — so it is titled by both roles instead of by
the direction vectors alone, and its own cues draw that joining vector beside the two
lines. A title naming only the direction vectors sends the class looking for a third line,
while the vector is needed exactly where it is not a direction vector at all — in the
mixed product.

`src/solve/methods.ts` is the shared registry for method labels, explanations and exact
availability. App memoizes one `SolveInput` containing the structured fields, resolved
points, faces, bodies and original `Scene`; the same input serves availability and the
chosen solver. Legacy round-solid solvers keep the `coordinate` document code but display
“Solid formulas” through the same context-aware registry; their formulas do not become a
new vector argument. Labels and availability are never inferred from a library title or prose.
A task-book entry states the argument it opens with and the ones it advertises (`method`,
`methods` in `src/tasks/library.ts`); the older per-id allow-list beside them is only the
default for an entry that says nothing, and never overwrites an entry that does.
The original scene supplies proof premises: a template's current verified geometry and
semantic dependent-point definitions. The renderer does not decide which theorem applies.

Which arguments a task kind can be answered by at all is listed once, in `KIND_METHODS`
(`src/solve/methodSupport.ts`); the geometric, volume and trace gates read it and end the
refusals of the newer kinds with the other arguments that kind has (`otherMethodsSentence`).
Whether a particular configuration is answerable stays with `solve`. Segment length and the
ratio of two lengths have a coordinate and a geometric solution — the ratio of parallel
segments is the factor between their vectors, otherwise a quotient of two lengths. Where the two
parts of a segment are cut by a point a construction built (the meeting of two lines) the geometric
solution argues in one plane of the figure — a face, a diagonal section, or a tetrahedron's plane
through an edge and the midpoint of the opposite edge — with the lemmas of `planarRatio.ts`
(`meetingRatioSchool.ts` reads the task's points into them and refuses what it cannot). Two
parallel segments on lines a construction built — PQ ∥ CM, Q found on a line BL by the parallel
through P (§8, example 5) — are projected along Q's line onto a face that holds the other segment
(`projectionRatioSchool.ts`, a `projection` route per such face): Q goes to the end of its line
on the face, a vertex off the face by Thales in a face through the direction, a point of an edge
with its share, and PQ to an equal parallel segment. The ratio on the face is planar; when its
last relation is a sum along one line with the second segment as a part, the closing writes that
sum as the textbook's equation in x = the image and y = the second segment. The
mutual position of two lines has both: the coordinate solution reads the verdict from
`lineMeeting.ts`, and the geometric one (`linesPositionSchool.ts`) decides the same verdict
exactly and then proves it with the engine of the parallelism proofs (`parallelProof.ts`) —
the parallel chain plus “do not coincide”, the skew criterion, two points of one line on the
other for coincident lines, and for intersecting lines a face or a diagonal section that holds
both and a common point (a point of the task, or the middle of the two diagonals of a
parallelogram). A pair those criteria do not reach is refused and names the coordinate method.
Some answers are words — “Lines AB and CC₁ are skew” — and KaTeX has no Cyrillic,
so `Solution.answerText` carries the sentence and `answerTex` the facts that decide it: the
parallelism, the mixed product, the common point and its place on the segment. The words
follow the answer's disclosure (D-024, D-059) and are never stored; `answerKey` compares
words and formula together where two answers are compared. The lines' decision chain lives in
`src/solve/lineMeeting.ts` — directions collinear or not, then coincident or parallel, else the
mixed product for skew or intersecting — and every conclusion stands in a revealed step, not
in a warning. A common point that is a scene point keeps its name; otherwise the solution
names it with the first free of K, L, M, N, P, Q, T, X (`freshPointName`), and a solution that
finds a point says so in the step's `defines`. A point that cannot be written exactly is
refused (D-069).

“Shape of the section” asks for the name of the polygon a plane cuts out of a polyhedron. It is the
same section as the area task's — the shared prefix in `figureSectionHead` (given points, the
plane step, the exact crossing, “Section vertices”), whose printed output is pinned by a
snapshot — followed by two steps written in `src/solve/sectionKind.ts`: the side vectors with
their squared lengths, and the facts that decide the name. The name comes from the exact
classifier `classifyPolygon` (`src/geometry/polygonKind.ts`): the most specific name wins
(“isosceles right triangle” before “isosceles triangle”, “square”
before “rhombus”), “scalene triangle” is a triangle with no equal sides and no right
angle, a kite is only “quadrilateral” (not in the school programme), and a regular polygon
of five or more sides is named by its count. `answerText` is the sentence, `answerTex` the
certificate — `KL\parallel MN,\ LM=NK` for an isosceles trapezoid, the polygon's own name
where nothing but the name is true. A plane that only touches the polyhedron has no
polygon: one gate before the method dispatch refuses it for every argument and names the
vertex or edge. The trace method builds the same section by its construction and reads the
kind from the exact vertex coordinates, the same metric part its area has; its method
description discloses that coordinate transition for both area and classification. The
geometric method first proves the section construction, then `syntheticSectionKind.ts`
proves a square, rectangle, equilateral triangle or regular hexagon through homothety,
translation, midlines, independently derived lengths and the converse Pythagorean theorem. The exact
classifier selects and certifies the candidate; it does not supply the displayed proof.
Other shapes or unsupported premises return a refusal. Classification does not require
computing an area. The section on the drawing can be built from this task exactly as from
the area task (`isSectionTask`).

**A construction task's answer is the constructed object** (group “Constructions”). “Construct
section” asks for the section itself: both methods print the same sentence and certificate —
“Section ABKL is a quadrilateral”, `ABKL` — from the polygon's exact vertices (`constructedSection`),
the coordinate method as the section of the area task without a measurement, the trace method as
its construction ending in “Section vertices”; it shares the gate of “Shape of the section” and is a
section task. “Construct parallel sections through two lines” takes two lines (`l1`, `l2`),
reads the plane through each parallel to the other with `givenPlane` (the same reading a plane
field of the same construction gets, D-097) and answers “Sections ACD₁ and A₁BC₁ lie in parallel
planes”: the coordinate argument is two plane steps with their normals `n_1`, `n_2`, two
polygons and the step “The planes are parallel” (proportional normals, a point of the second plane
outside the first); the trace argument builds each section by `traceConstruction`, whose premises
hold the parallel from the start, the second one's step ids prefixed `beta-` and its letters
chosen after the first's. Lines that are not skew, no polyhedron, and a plane that misses or only
touches the figure are refused once, before any method, in the sentences of the drawing press
(`parallelSectionsGate`, `NOT_SKEW_PAIR`; D-072). The geometric method refuses: it derives
lengths and angles, and the school side of a construction is the trace method. Nothing is built
when the answer is revealed — the sections are cues and appear on the drawing only through the
press “Construct sections in the drawing” in “Problem data” (`planTaskConstruction`, the action
`add-construction-from-task`): one history step, refused for a pair already there, with the drawing
action's own reasons under the disabled button.

“Construct a line through a point parallel to a line” and “Construct the projection of a point in
a line's direction” answer the
same way, from the cores of `model/parallelPlans.ts` (`solve/constructionTasks.ts`; a projection task
projects one point): “The required line is KM, with M on edge BC”, “The projection of point O is
point M in face …”,
or “itself” for a point already in the plane, the places decided from the exact geometry of the figure.
The coordinate argument lists the given points, finds each end or the image in a `derive-` step of the
point (a copy of the point carrying its definition, D-091) and closes with the proportional vectors. The
trace argument (`constructionTraces.ts`) is the textbook's construction in an auxiliary plane through the
point and the line: a face when the definitions of the point put it, and the line, in one face; one of the
figure's diagonal sections (`standardSections.ts`: the plane through two parallel edges that share no face,
or through a pyramid's apex and a base diagonal, named as the textbook names them — BDD₁B₁, ABC₁D₁, SBD)
when the definitions put the point in it — a vertex, a point on a line through two of its corners, the
centre of a parallelepiped or of a regular prism with an even base that the section holds a diagonal of — and the line's ends are its corners;
otherwise the section by that plane built by `traceConstruction`. The parallel through the point meets that
polygon's boundary in the ends; for a projection the side of the polygon lying in the plane of
projection is the trace, and the parallel meets it in the image. It refuses, naming the coordinate
method, where the plane of projection is not a face of the figure, the point is on the direction line,
the auxiliary section cannot be built by traces, or the auxiliary plane has no trace on the face.

“Type of polyhedron” names a convex polyhedron — the figure or a polyhedron on chosen points — from
the exact coordinates of its vertices; the geometric method also names a polyhedron on points
(below). The name comes
from the exact classifier `classifyPolyhedron` (`src/geometry/polyhedronKind.ts`): equal lengths
are `radEq` of squared lengths, parallelism and translation exact vector equality and right angles
a zero scalar product, so no tolerance ever decides a name. The most specific name wins: a
tetrahedron is regular, or a regular triangular pyramid (an equilateral base and equal lateral
edges that are not the base's), or just a tetrahedron; a pyramid has a face of n ≥ 4 corners
and one vertex off it; a prism has two faces that are one translation of each other and
parallelograms between them, right when the translation is perpendicular to the base and regular
when it is right over a regular polygon, with the parallelepipeds ranked cube, regular prism (a
square base), rectangular, right, general; an octahedron has six vertices, eight triangular faces
and four edges at every vertex, regular when all twelve edges are equal; anything else is
“polyhedron with N vertices and F faces”. The solution (`src/solve/polyhedronKind.ts`) is the
coordinates, “Faces of the polyhedron” (the faces of the hull) and “Classification criteria”, the
facts the
classifier used: equal squared edges, the translation chain
`\overrightarrow{AA_1}=\overrightarrow{BB_1}=…`, the zero scalar products of a right prism. The
sentence is `answerText` (“Polyhedron MNKPQR is a regular octahedron”), the certificate is
`answerTex`, and the vertices' name stands where nothing but the name is true. Both methods take
the vertex order, the name and the answer from one helper (`namedPolyhedronKind`), so their
answers agree word for word.

The geometric method argues a polyhedron on points built on a template figure
(`src/solve/pointBodySchool.ts`). The hull's faces are stated as a construction fact, as the
drawing shows them; every metric or parallel fact is proved. An edge is a segment of the figure,
a given part of one, a midline of a triangle with its corners at vertices of the figure (the
ends divide two of its sides in one ratio), or the segment joining the midpoints of opposite
sides of a parallelogram of the figure; a face centre is the midpoint of either diagonal. The
midline and the parallelogram are the planar ratio engine's lemmas (`planarRatio.ts`), shown
once per kind of edge, with one step relating every edge to its segment. It then proves the
facts the classifier's ranking used: equal or unequal edges for a tetrahedron or an octahedron;
the base of a pyramid or prism by the figure's definition (a face rectangle, a regular base, or
the polygon of midpoints of a regular base's sides); and for a prism, lateral edges equal and
parallel to one edge of the figure that is perpendicular to the face holding the base. A school
reading that disagrees with the classifier is a refusal. The figure's own kind is its
definition, and the geometric method refuses it.

The geometric method supports three bounded similarity patterns on the general bodies
(D-091). `src/solve/similarityBodySchool.ts` derives the required base area and, where
needed, height from the selected givens: the
triangle on the centres of a prism's lateral faces (every side a midline, so a quarter of the base), the
tetrahedron on the centroids of a tetrahedron's faces (each edge a third of its opposite, so a
twenty-seventh of the volume) and the tetrahedron of four pairwise non-adjacent vertices of a
parallelepiped (the volume less four corner tetrahedra of a sixth each). Three-side
triangle bases use Heron's formula; a parallelogram's named diagonal supplies the angle
through the cosine rule. A lateral-edge definition establishes the selected projection
before deriving the height by Pythagoras. For a tetrahedron given by six edges, the
school method does not yet derive its height; that branch refuses the similarity proof
and offers coordinates.
The midlines come from the point-body helper above (`midlineSegment`); the proof is built
with `SchoolProof`'s `general` option, which admits the general templates and seeds no
lengths, so the pattern derives the few it needs. Other metric questions on these bodies
keep their refusal.

`src/solve/trapezoidPrismSchool.ts` owns volume and total-surface proofs for the whole
right isosceles-trapezoid prism. It verifies native vertex identities, geometry and the
six-face hull before using the selected givens. A leg or base angle first determines the
trapezoid height; volume uses its area and the independent prism height. Surface area
additionally derives the leg and perimeter, then sums two bases and four lateral
rectangles. A measurement root that cannot be unnested retains its exact root expression
through the shared `rootValue`/`rootSumValue` representation. Hull measurements certify
the independently derived quantities. This bounded helper does not admit the template
to `SchoolProof`'s regular-polygon premises or offer other metric questions on it.

“Ratio in which a plane divides a segment” and “Length from an endpoint to the intersection with a
plane” are two task kinds over one derivation (`segmentPlane.ts`, `solveSegmentPlane`),
not one kind with a form field: the solver reads only the kind and the structured fields
(D-012), and everything that differs between the questions — the dimension of the answer, which
configurations are refused, the statement clause, whether the problem variants apply — is per
kind. The plane field is the section's (`planeDefinitions`, three points or a construction by
parallelism); the segment is two single-point fields, `from` and `to`, so that the clause can
say “measured from point {from}” live. The line of the segment meets the plane at the parameter
`t = n·(P₀ − A) / n·(B − A)`, exact; the coordinate solution states the plane (the section's
plane step, named by the plane), the line in parametric form, the linear equation for `t`, and
ends in `AK : KB = t : (1 − t)` or in `AK = |t|·AB`. What the question presupposes is decided
once, before any method runs (`segmentPlaneGate` in `solve`), so every method sees only an
answerable configuration: coinciding ends, a line parallel to the plane, and a segment lying in
it are refused by both kinds; a plane through an end or meeting the line outside the segment is
refused by the ratio — a plane “divides” only at an inner point, and the refusal points at the
length question — and answered by the length, whose note says where the point lies; an
intersection that cannot be written exactly is refused (D-069). The meeting point is named as
the scene names it, or by the next free letter. Steps that draw the segment are looked at with
the plane edge-on and the segment at true length (`segmentPlaneSituation`), aimed at the meeting
point, which is not drawn before the step that finds it. The geometric argument
(`segmentPlaneSchool.ts`) has three kinds of route, and the cheapest is the default
(`routes.ts`, where a projection counts as an auxiliary object, so a tie goes to the figure's own
planes):
- `plane`: the segment lies in a face or a diagonal section; the trace of the plane there comes
  from `tracesOnPlane` (the trace method's own steps, printed as they are), one route per way the
  trace method reaches it (`via` names the other sections it draws through, as §7, example 5 does
  through ABC₁D₁ to a point beyond B), and the ratio from `planarRatio.ts`. Two routes whose
  similarity steps coincide are one argument, and only the cheaper is listed.
- `projection` (§8, M2): onto a face along a line of α or a line α is parallel to, whether or not
  the segment lies in a plane of the figure. Each end's image is built in a face or section
  through it that holds a known parallel, or, across two parallel faces, by triangles with
  parallel sides (§9, example 4's “tiling”); an image at a vertex of the figure moved by one edge is
  drawn with a dashed copy of the figure, a cue and never a document object. The trace on the
  face is the trace method's or passes through the images of α's own points; the planar ratio of
  the images is carried back, since projection keeps ratios on a line. Per face the cheapest
  direction is kept, and only the projections of least cost are offered.
- `parallel-plane` (§10, exercise 1): for α through a line parallel to a skew line, the plane through
  that line parallel to α, its traces, and α's trace parallel to it.

The length is the ratio's share of the segment. Without a route the method refuses in words that
say what is missing, and the exact meeting certifies every printed ratio (D-069, D-091).

Proof tasks — “Prove that the lines are parallel”, “…the line is parallel to the plane”, “…the
planes are parallel”, “…the lines are skew”, “…three segments intersect at a single point” — are
five
kinds of their own group “Proofs”, one per claim, because the slots differ per claim
(a line and a plane; two planes; three segments) and a kind's slots are static (D-012). The
claim is decided once, exactly, before any method runs (`claims.ts`, `claimRefusal` behind the
gate in `solve`, beside `segmentPlaneGate`): lines by `relateLines`, a line against a plane by
`segmentMeetsPlane`, planes by `planeOfSlot` (every plane form, D-097), three segments by the
common point of the first two and its parameter on each. A false or degenerate claim is refused
at authoring time, as every method's reason, in the sentence that says what is true instead
(“line MN intersects plane α at point K”); «parallel» never includes «lies in», and
segments meet only at a point strictly inside each. Every method therefore sees a true claim and
nothing is «disproved» as an answer. The coordinate proof (`proofSolvers.ts`) exhibits the
certificate: the factor `k` with `CD = k·AB` and a point off the line, `n·a = 0` and a point off
the plane, `n₂ = k·n₁` and a point of the second plane off the first, a non-zero mixed product, or
the meeting point with the division ratio of each segment. `answerText` is the claim as proved and
`answerTex` the certificate of the argument that printed it, so the printed facts are the exact
ones; the words are the same for every method, the formula is each argument's own (a task-book
entry pins the formula of its own method).

The school proofs of the first four claims (`parallelProof.ts`) apply the textbook's criteria:
two lines are parallel by a chain of parallels; a line is parallel to a plane by the criterion of
§7 — it is parallel to a line PQ of the plane and a point of it is off the plane, the secant plane
through both lines meeting the plane along PQ (step `criterion-7`); two planes are parallel by the
criterion of §9 — two lines of one through a common point, parallel to two lines of the other, and
a point of one off the other (`criterion-9`); two lines are skew by the criterion of skew lines —
one lies in a plane the other meets at a point off the first, or they lie in two opposite faces, parallel
planes, and are not parallel because a chord of the second face parallel to the first line meets the
second (`skew-criterion`). Every fact has a
reason from a closed list: a parallel the figure states by definition (`figureParallels.ts`);
equal, parallel, equally directed segments by definition (the edges of a box, the lateral edges of
a prism, the opposite sides of a square or a regular hexagon); a parallelogram from one pair of
such sides, and the pieces two such sides are cut into in one ratio; the midline and the converse
of the theorem on proportional segments (`SchoolProof.similarityOf`), with the share of the third
side a condition point marks; the theorem on three parallel lines through one intermediate line;
membership by `SchoolProof.planeMembership`, a face's own points, or a line through a point of the
plane parallel to a line of it; and short lemmas for «off a plane» and «off a line» — a vertex off a
face, a line that leaves the plane meets it once, two distinct planes meet along one line, three
vertices of a face are not collinear, parallel lines share no point. The bases of a prism are
parallel by the definition of a prism and may be a premise; a cube's opposite faces are not, since
their parallelism is itself a textbook exercise (§9) proved by the criterion, and no claimed
parallelism of planes is ever its own premise. Coordinates choose the candidates and confirm every
fact exactly before it is asserted; each proof returns the facts it asserts beside its steps, and a
sweep checks every one of them. The searches are bounded — the points the proof knows, a fixed depth
of chains and lemmas — and where nothing is found the method refuses and names the coordinate one
(D-091). A plane given by parallelism is refused by the school method for now.

The school proof of three concurrent segments (`concurrencySchool.ts`) is the textbook's argument
for the medians of a tetrahedron: two segments meet in K, and the ratio in which K divides the
first of them — the hub — is derived; the third segment meets the hub in K₁ dividing it in the
same ratio from the same end, so K₁ = K. Every segment is tried as the hub and the shortest
argument is printed. Two segments meet by one of two arguments. Either both lie in a face, a
diagonal section or a tetrahedron's plane through an edge and the midpoint of the opposite edge
(the planes of `meetingRatioSchool.ts`), and one derivation of `planarRatio.ts` gives both
divisions (its `also` target, so a shared lemma is one step). Or both join the midpoints of
opposite edges of a tetrahedron: the four midpoints are a parallelogram whose sides are midlines
of the faces, and its diagonals bisect each other. The answer is the coordinate method's, words
and formula. A task point at the meeting is that point only by its definition as the crossing of
two of the segments; defined otherwise (a face centre where three medians of the face meet) it is
refused, as is every configuration the two arguments do not reach.

Coordinate explanations introduce a rectangular frame from the verified template geometry
(`templateCoordinates.ts`), then derive the coordinates actually needed by the task.
Template premises are used only while rebuilding the template reproduces its current
vertices. A manually changed figure therefore cannot inherit an obsolete dimension.
`constructedPoints.ts` orders dependent coordinates after their premises: intersections,
midpoints, ratios, affine face positions, supported centres, perpendicular feet and
reflections carry their coordinate derivations. Points on round bodies use
`roundPointCoordinates.ts` to derive positions from radius, angular or surface parameters,
and the body's exact frame. These derivations retain translations and axis orientation;
the printed coordinates are checked against the resolved point. Authored coordinates remain givens.
Unsupported definitions are not relabelled as one of these derivations.

`sectionCoordinates.ts` shares the coordinate intersection argument between ordinary
section solutions and the measurement/classification stage following a trace construction.
It distinguishes vertices in the plane, entire edges in the plane and crossings inside an
edge. Each crossing is obtained by substituting the edge parameter into the plane equation;
the resulting parameter establishes that the point lies on the segment. Polygon area
steps separate the triangle products, their sum and the final norm, with the drawing cues
of the piece each step measures.

School-method generators build a justified chain from those premises. Coordinate arithmetic
may certify constructions and compare exact answers internally, but a displayed geometric
proof must derive its lengths and perpendiculars through school theorems. The volume method
must obtain its volume independently of the distance it subsequently computes. An input
outside a method's certified support returns an explanation, never a relabelled coordinate
proof or a silent fallback (D-091).

Taking another base of the tetrahedron is what usually makes the volume independent of the
distance, and a symmetric enough figure defeats that choice: every face of a regular
tetrahedron is the same distance from the opposite vertex, so «another base» measures the
very thing being asked for. The proof then derived `AO = 2√6`, turned it into a volume and
divided the volume back into `d = 2√6` — the answer on screen three steps before the method
claims to find it, under a sentence saying it was found independently. `volume()` therefore
reports the height its measurement rested on (`supportingHeightSq`), and the distance
through a volume refuses by name when that height equals the answer, pointing at the
geometric argument (D-069). A zero distance is
excluded: the point lies in the plane, both heights are zero because the figure is flat
there, and showing that is the whole of what the method has to say. The rule reads the
derivation rather than the number: a volume resting on a vertical the figure states — a
lateral edge, the height of a regular pyramid — reports no supporting height and keeps the
method even where that vertical equals the answer, because a given is not a re-derivation.
The distance from `A₁` to `(ABC)` of a cube is its edge, and the volume of `CA₁AB` is built
on another edge the figure hands over; what the rule excludes is the same measurement made
twice by the machinery that would answer the question. `school-tetrahedron-height`
therefore advertises two arguments rather than three; a base that really is a different
measurement — a pyramid's apex over its base, a box's corner against a diagonal plane —
keeps the method, and `src/solve/schoolCertificates.test.ts` sweeps both sides of that line.

A pair of lines that is not skew is answered by one policy in all three arguments: the
degeneracy is decided before anything the answer does not use, an argument refuses only
where its own machinery degenerates, and a refusal names the argument that answers
instead. Parallel lines are a distance the geometric argument finds from any point of one
to the other, and it proves the parallelism the way the figure gives it rather than through
a cosine rule over three derived lengths; the volume identity `6V = AB·CD·d·sinφ` and the
coordinate mixed product both vanish there, so each refuses in its own words and points at
the geometric one. Crossing lines are answered by all three: the four points are coplanar,
which the geometric argument proves once — not three times over, as it did while it reached
the same conclusion through a zero height, a zero volume and a zero distance in turn — and
the angle between the lines is never derived, because the conclusion does not read it. A
degenerate tetrahedron says that its fourth vertex lies in the plane of the other three;
`V = ⅓·S_{CBD}·AA = ⅓·8·0 = 0` measured a height whose two ends are one point.

Both distance arguments first explain why changing the base recovers the requested height,
before introducing measurements or auxiliary points. Over skew lines the volume method states `6V = AB·CD·d·sinφ` as a chain of steps rather than
as one sentence about a construction nobody drew. The second line is carried to a vertex of
the first, so `AK ∥ CD` and `AK = CD` make `AKDC` a parallelogram and `KD ∥ AC`: the apexes
`K` and `D` stand at one height over the base `ABC`, and the tetrahedron `ABCK` carries the
volume already obtained from a base of the figure. The plane `ABK` then runs through the
first line parallel to the second, so every point of `CD` is the sought distance away from
it; the perpendicular dropped from `C` is named (`P`) like every other auxiliary point, and
its length is what `d` measures. The base area is `½·AB·CD·sinφ` off the angle the argument
has already derived, and `d = 3V/S` closes the identity instead of opening with it. That
angle is asked of the pair the task names, not of the carried segment, although the two are
equal by construction: only the original question reaches a perpendicularity the figure
gives — `AB ⊥ (CHD)` answers `φ = 90°` in one step, where a segment ending on a constructed
point leaves nothing but two median formulas, Stewart and the cosine rule to arrive at the
same zero. The carrying step stands before the angle that rests on it, and where the angle
was realised on that very parallel its own sentence is dropped: the carrying step states
the same parallelism together with the equality the identity substitutes. Each of the four
claims is a step with cues of its own — the parallelogram and the common base, the plane
and the perpendicular, the triangle and its angle, the base exchanged — because a
method whose whole value is the school derivation may not ask the class to take a
construction on trust; a plane-membership step draws the plane it names for the same reason.
`src/solve/skewVolume.test.ts` checks both properties over the task book and over a grid of
figures, scales and pairs of lines: no explanation outgrows the column it is read in, and
every object a step names — a point, a side, a whole polygon — is drawn by that step's cues.

Coordinate line and plane angles choose a non-obtuse pair of directions in the solver,
using the opposite second vector/normal when the exact dot product is negative. The
explanation and vector label identify that reversal before drawing the angle; the renderer
does not fold oriented angles. A perpendicular line has a point projection, so its right
angle is drawn with a nonzero in-plane direction at the foot rather than a zero ray.

Every step of every advertised solution carries a non-empty `note`, and it explains the
mathematics of that step rather than the branch the solver took. In the walkthrough the
step counter is the class's only navigation, so a step is a screen of formulas and one
sentence under them; without that sentence the teacher supplies the reason from memory
while the class watches coordinates appear. The rule binds hardest on the plane normal,
the one substantive moment of the coordinate argument: why the cross product of two
vectors of the plane is perpendicular to the whole plane is said whether or not the
product happened to need reducing by a common factor. Where the solver really does choose
between routes — a plane whose normal has no integral coordinates gets no written
equation — the choice stays a closing subordinate clause after the geometry, never the
whole of what the step says.

The coordinate section argument takes its plane equation from the plane field's definition
(`cuttingPlaneStep`): the cross product of two vectors of the plane through three points, of
the two parallel directions a plane given by parallelism names, or the normal of the plane it
is parallel to, drawn through the field's first point. Its plane cue carries the section
polygon as the sheet when there is one, since such a plane has no three corners of its own.
For classification with a plane given by parallelism, the geometric method requires a proved
trace construction and school derivations of every new corner’s edge ratio (D-091). If those
premises cannot be established it refuses the operation. The geometric area method still
requires a plane through three points; the trace method handles other plane definitions
with coordinate measurement. The coordinate result alone never supplies a school premise.

The note is also bounded, by `NOTE_BUDGET` beside `SolutionStep.note`. The explanation
column is about 309 px wide on a phone, so a sentence is what fits under a screen of
formulas and a five-sentence paragraph is a screen of prose above one line of algebra.
What comes out under that bound is the step's own formulas said again in words — “compute it as a
third-order determinant” over the determinant, “the cross product is denoted w, we choose the
normal n by multiplying it by a coefficient” over `w⃗ = …` and
`n⃗ = ¼·w⃗` — never the mathematics, and never the reason a reduction or a substitution is
allowed. `src/solve/skewVolume.test.ts` holds the volume method's decomposition to the
same number.

A note describes the solution the class is looking at, not the construction in general.
The linear angle of a dihedral angle is the case that costs most: the two perpendiculars
to the common edge usually already meet it at one point, and a sentence about carrying one
across by a parallel translation then names a step no one drew — the note says it only
when `translationStep` produced one. The closing sentence divides the same way. An angle
between planes is the non-obtuse one of two supplementary linear angles, and the solver
really does take the supplement; a dihedral angle at an edge keeps the angle of the
half-planes it was given, obtuse included, so there the note says that instead of
instructing the class to do the opposite of the answer printed underneath.
`src/solve/explainedSteps.test.ts` checks all of these over the task book, and the
linear-angle pair over a grid of figures and plane pairs, because the task book happens to
hold only solutions whose perpendiculars already share a foot.

The angle between two lines is realised where the figure already puts them together. The
second line used to be carried to the first point of the first line whatever the figure
offered — over `AM` and `BB₁` of a cube, with `M` the midpoint of `CC₁`, that invented a
point `K` beside `A` and then measured the triangle it made with the median-length formula
twice, while `BB₁ ∥ CC₁` is the figure's own definition and `M` lies on `CC₁`. `lineAngle`
therefore looks first for a segment of the figure parallel to the second line and passing
through a point of the first: the direction is checked before anything else, because that
is cheap, and only a parallel that survives it is asked to prove itself through
`nativeParallel` and a line membership. Every such realisation is built and the shortest
wins, the way `volume` chooses its base — which vertex the parallel passes through decides
whether the triangle carries a right angle the figure gives or needs a length of its own.
`src/solve/school.test.ts` sweeps every lateral edge of a cube and of a hexagonal prism
against every other one and requires both that no line is carried and that the answer still
equals the coordinate argument's.

A polygon's area is derived in the step that prints it, not asserted. «S = ½|Σ …| = 12√3»
is a correct sentence and a closed box: the class sees the definition and the result with
nothing between them to follow. `polygonAreaVector` (`src/geometry/section.ts`) is
therefore the one place the fan of cross products is summed — `polygonArea` takes its
length, and `polygonAreaLines` (`src/solve/helpers.ts`) writes that same sum out for the
class: each triangle's cross product as a named vector, their sum, its length, and the
half. `areaFromVectorLines` is that closing half, shared by both: the vector, its length
through `lengthDerivation`, then the substitution and the result on lines of their own,
because a polygon's name can be twelve subscripted letters and its area a nested radical.
A face of a measured polyhedron is exactly that closing half without the summands, and
faces whose areas coincide are measured once and named by their ends — a twelve-gonal
prism has fourteen faces and two areas, and the multiplicity is carried by the total.
Sections of round bodies substitute the radius into πR² for the same reason.

`SchoolProof` first restricts premises to native vertices and the transitive definition
closure of the selected task points. A second, broader candidate search is permitted only
when that isolated proof is unsupported. Thus an unrelated construction cannot invalidate
an already justified argument. A separate full-scene namespace reserves all existing point
names and identifiers before any auxiliary allocation, including names outside the metric
dependency closure. Coincident-point reuse chooses a proved semantic alias,
not the first point at the same coordinates; dependency resolution is independent of point
storage order. Reused perpendicular feet carry both their length derivation and the
independent position identity needed to identify the same foot in another triangle.

A length the figure's own definition gives enters the proof as a step of its own, titled by
what it measures — “Base side length”, “Lateral edge length”, “Face diagonal”, “Height of the
pyramid” — beside a language-independent group code. A base diagonal is named by the
vertices it skips, because an eight- or twelve-sided base has several classes of them. These
steps are seeded lazily, each arriving where the reasoning first needs it. A step's
`dependsOn` records the prerequisite steps independently of its prose and formulas.
`compactSchoolSteps` (`src/solve/school.ts`) combines one kind of computation at a time,
remaps dependencies and retains separate groups when merging would create a cycle.
Different dimension values do not become one long block of unrelated calculations.
The completed argument is ordered after deduplication so prerequisites and point
definitions precede their uses. Equal segments share a representative computation and a
chain of equal lengths, while each step retains the cues of the segments it explains.
A perpendicular given by the figure states its length with the right angle; a derived
length keeps its derivation.

The same rule governs every step, not only the dimensions. A step that measures one polygon
names it — “Area of rectangle ABB₁A₁”, “Area of triangle BDA₁ by Heron's formula” —
and writes its area as `S_{ABB₁A₁}`, the name the total then adds up; the cosine theorem
names its triangle and a parallelism given by the figure states the pair it is about. One
area machinery serves a section, a face and a base, so the caller says which of the three it
is measuring and the explanation uses that word instead of calling the base of a pyramid a
section. What is left after that is caught generically in `solveSchool`: a step whose title,
formulas and explanation repeat an earlier one is dropped — two branches of one argument can
each derive the same base area — as is a step that answers the same quantity a second time
by another route, where the two chains differ line by line and end on one result: a height
to the hypotenuse was derived once through the Pythagorean theorem and once through its
converse, and both ended on `MH = √6`. A title that still stands twice takes the name of the
object its own result cue highlights. The property is checked over the whole task book in
`src/solve/printedProof.test.ts`.

That generic disambiguator cannot help when the two steps highlight the same object —
“Collinear rays — φ” twice, “Point in the plane of the face — A” twice, where the appended name
is the same name — so a title names its own objects instead of leaving it to be appended:
the rays a collinearity is about, the base a centre is the centre of, the plane a point is
proved to lie in, the line a right angle stands on, the segment a parallel translation
carries. `src/solve/school.test.ts` sweeps every figure of the grid against every kind of
task it supports and requires that no solution repeat a title, because a collision needs one
solution to want the same construction twice and the task book holds few of those.

A step that builds a point says which point it built and what kind of point it is.
`divisionTitle` (`src/solve/schoolProof.ts`) writes that title once, out of the segment and
the directed share the division already holds — “Midpoint of segment AC₁”, “Point on segment SB”,
“Point on the extension of HM beyond M” — and a point the statement gives keeps that provenance
with “ as given in the problem”. A construction with a name of its own passes it instead: the
centre of a
regular base, the intersection of medians, the point symmetric about a centre, the foot of a
perpendicular the figure itself defines. Nothing is titled by the machinery that produced
it: “Auxiliary construction” stood over every one of them, and in the walkthrough,
where the step counter is the class's only navigation, three steps of one construction then
read alike. A theorem is named by what the class has been taught — the length of a segment
from a vertex to a point of a line is “Length A₁K by the law of cosines”, with Stewart's
name left inside the explanation, because the theorem is not in the grade 10-11 programme.

A point is defined before the class first reads its name. Premises enter lazily, so the step
that says where a point lies is written when the point is built and pulled into the solution
by the first length or membership that happens to need it — which is not where the name is
first read. `defineBeforeUse` (`src/solve/school.ts`) orders the finished list instead of
patching any one construction: a step declares the point it builds in `SolutionStep.defines`
and draws the points it is about, so emitting a step means emitting those definitions first.
Where a step states the same position while doing something else — the altitude of an
isosceles triangle states that its foot is the midpoint of the base, the step that derives
the directed share states where the foot is, the centre of symmetry states that it halves
the diagonal — that step becomes the definition and the bare construction step is dropped
rather than repeated under a second title.

A geometric section searches the available elementary witnesses before falling back to a
metric proof of parallelism. Figure-defined parallels, line membership, midlines and the
shared parallelism engine provide complete school arguments for the new corners. Candidate
cost counts the new proof steps, rather than accepting the first numerically suitable pair.
Coordinates certify the candidate; membership in the cutting plane must still follow from
the premises. The area may use a proved rectangular part and the remaining triangles when
that decomposition avoids unnecessary diagonal lengths. Metric fallback remains bounded
and refuses a construction it cannot justify.


“Trace method” (`src/solve/traces.ts`, code `traces`) is that shorter construction, kept
apart from the geometric argument because it proves nothing metric: it is the school
method of building a section, and its steps are the drawing. It reads the plane field
through `planeOfSlot`, so a plane given by parallelism (D-097) is argued from its own
construction. Two of the given points in
one face plane fix the trace of the cutting plane on that plane — the line through them
lies in both — and inside the face the trace is a side of the section, its ends the
section's vertices on the face's edges. Where the trace meets the line of an edge, the
point lies on a line that the neighbouring face's plane holds too, so that plane gains a
point of the cutting plane; with a second one its trace is known, and the walk crosses
into it. One point is enough where a direction is known, as at the board. A plane given
by parallelism states its directions itself: the line of «∥ SC», and for «∥ (β)» every
line through two consecutive points of β, are its premises. A premise lying in a face's
plane fixes the trace there — α is parallel to SC and SC lies in the plane of BCS, so α
meets that plane in a line parallel to SC — and so does a premise the figure makes
parallel to an edge of the face, or one lying in a face the figure makes parallel to it;
a premise needs no trace before it, so one given point and a premise start the
construction. If the cutting plane holds a segment between vertices — an edge, or a diagonal of
a face whose trace it is — that the figure's definition makes parallel to an edge of a
crossed face, the trace there is drawn through the point parallel to that edge (a plane
through a line parallel to another plane cuts it in a parallel line); if the figure makes
two faces parallel and the trace on one is known, the trace on the other is drawn
parallel to it (two parallel planes are cut by a third in parallel lines). The parallels a
figure states are read from its template in `src/solve/figureParallels.ts` — the parallel
faces `parallelByFaces` uses and the edges and base chords `nativeParallel` accepts — and
only while the polyhedron is still exactly its template: an edited or free-form
first closes this knowledge over all face planes (a plane's trace is known once two
justified points lie in it, one point and a premise, or — on a crossed face — one point
and a parallel from a plane known earlier; a
vertex of the figure on a known trace counts for every face at that vertex), then walks
the section's sides in their cyclic order, both ways round, and shows the shorter walk —
between equal ones, the walk that draws fewer faces out of turn. A face is drawn from two
points already on the board when it has them (“Trace on face …”), otherwise from one
point and a parallel (“The trace on face … is parallel to …”), and only otherwise from a point
that an edge has to be continued to outside the figure (“Extend edge …”); so a
parallel replaces exactly the auxiliary points it saves, and a corner that a given point
and a premise draw on a neighbouring face is taken before an edge is continued, which is
how both parallels of “through K and L ∥ SC” come before the side between their ends. A
premise also draws a trace on the plane of a face the section does not cross — through
A₁ parallel to AD₁ the plane meets the plane of AA₁D₁D beyond the face — titled “Trace on the
plane of face …” and named by its meeting with the line of the edge the neighbour
needs. A continuation is marked in the step that drew the trace it reaches — one more
formula, “Extend AB to meet the trace at point X.”, the dashed continuation and
the point — the way the board marks every meeting of a line it has drawn, as long as that
step keeps its sentence within the reading budget and holds at most two such points;
otherwise it remains a step of its own. Walks are compared by their length after
marking, and between equal ones the walk that was shorter before stays, so marking saves
steps but never trades a parallel for a point outside the figure. Each step carries its own trace
line, the parallel line it follows, its new point and the sides found so far (D-060), and
a side two faces share is drawn once. Every meeting point is computed twice —
`crossPlane` for the closure, `crossLines` for the step — and the polygon the walk closes
is compared with `crossSection`: a disagreement is a refusal, never a step (D-069). The two plane-and-segment questions are answered by the same construction when the segment lies on an edge: the plane meets the edge at a corner of the section, the corner is named as the coordinate method names the meeting point, and its parameter along the segment is read from the corner's coordinates. A segment that is not on an edge has no such corner, and the method refuses it.

The walk may also draw in the figure's diagonal sections (`standardSections.ts`, the only
auxiliary planes a school argument uses). A section is a carrier like a face: its sides are
figure edges or face diagonals, a given point stands in it as a corner or on a side's line,
and its trace comes from two known points or from one point and a premise lying in it or
parallel by definition to one of its sides — never from a parallel carried across the
figure, since it is no side of the section. Points travel along the shared lines both ways:
a face trace that meets a face diagonal gives the section a point (“The trace … intersects …”),
and the section's trace, cut on its sides inside the section and on the line a face needs
beyond it, gives the faces points on their edges and diagonals. The section's step
(“The trace on diagonal section BDD₁B₁ is parallel to BD₁”) opens with the catalogue's reason,
split into a step “Diagonal section …” of its own when one sentence would be too long.
Each way through is a route (`routes.ts`): faces only, each single section, and two
sections only where neither faces nor one section reach. A route counts only if its walk
used every section it names, and it prices its steps by §4.2 kind — a trace 1, a section 2
more, a point off the figure 1, a vertex read off a trace 0 — so the default is the
cheapest, ties go to fewer auxiliary objects, fewer steps, then faces before sections;
every route is listed on the solution when there are two or more, and a requested route
that no longer fits falls back to the default. `traceOnPlane` draws only the trace on one
face or section with the steps it depends on and hands each point on with its provenance
in `planarRatio`'s terms, for an argument that continues inside that plane.

The method proves no parallel by similarity — the midline `MN ∥ AB` of a
plane through the midpoints of a pyramid's lateral edges is such a proof — and draws no
auxiliary plane outside the catalogue, so where only those would reach a face plane it
refuses by naming that face, the one point it had there
and the constructions that would continue it, and the reason is what `getMethodOptions`
shows for the greyed-out method (D-091). It also refuses when no pair of the given points
shares a face plane and neither a premise nor a diagonal section reaches a face through
one of them, and refuses contacts in the words the geometric method uses.
A plane through three points that is a face plane is that face; a plane given by
parallelism is argued to be one only for «∥ (β)» with β in the plane of a face the figure
makes parallel to the face through the point (through a point there is one plane parallel
to a given one), and refused otherwise. The geometric method takes three points only, so
every refusal of a plane given by parallelism points to the coordinate method. Section
corners take their letters from `labelPolygon` in the order of the exact polygon; auxiliary
points are `X, X₁, X₂, …` from a family whose bare letter the scene does not use, and a
meeting point that falls on an existing point of the scene is called by that point's name.
The construction ends with the vertices' coordinates and the same area step the
coordinate argument prints, so every method answers with one exact value; the sweep in
`src/solve/traces.test.ts` checks over a grid of figures and point triples that the
construction either equals the exact section or refuses with the true one of its reasons,
a second sweep does the same over the planes through an edge and over the planes
through a face and the face parallel to it, and a third over planes given by parallelism
in every form, and a fourth over planes through two points of edges parallel to a
diagonal of the figure, where every route is checked and the refusals must be fewer than
the faces alone left; in all of them, every trace titled parallel to a line is drawn
exactly parallel to it, and every point's provenance holds exactly.

The vertices of a section are named by one rule for both arguments, `labelPolygon`
(`src/solve/helpers.ts`). A corner that is already a point of the scene keeps the teacher's
name for it, and the rest are numbered `P₁, P₂, …` along the traversal of the polygon — the
order a textbook writes the section in. Numbering runs over the unnamed corners rather than
over places in the traversal, so a corner coinciding with `M` does not take an index with
it, and an index the scene already uses is skipped. The rule is shared because the teacher
switches the method to compare two explanations of one task on one drawing: two independent
numberings gave one corner two names and gave `P₁` to two different corners at once.
`src/solve/explainedSteps.test.ts` checks the three properties over the task book — a
definition never later than the first mention, one set of letters per section across
methods, no title made of service words — and sweeps the directed share to require that the
four kinds of position get four different titles.

A right angle the figure's own definition gives is a premise, not something to rediscover.
`SchoolProof.templateRightNote` decides whether two segments out of one vertex are
perpendicular because of what the figure is, and returns the one sentence that says why:
edges of a cube or a rectangular box out of one vertex and any line of the face plane an
edge does not lie in, a right prism's lateral edge against every line of the base plane, and
the square base of a regular quadrilateral prism or pyramid. Test and reason are decided
together, so the two cannot disagree, and the answer reads the same wherever it is asked
from — as a step of its own, “BA ⊥ BB₁ by the definition of the figure”, where the right angle is a
premise, and as the opening sentence of a step that measures with it. Every caller asks
before it would need a metric route to the same fact: `footLine` asks before deriving the
second distance, so the face or space diagonal that the converse Pythagorean theorem would
need is never built; the parallelogram branch of `quadrilateralArea` asks instead of calling
`lineAngle`, so a face carries neither a base diagonal nor a cosine rule that ends at
`cos φ = 0`. A right angle that is genuinely derived — an octahedron is not one of the
covered templates — keeps its metric derivation.

That premise speaks about native vertices, and the right angle a regular pyramid gives
stands between two constructed points: the centre of the base and the foot of an apothem.
`SchoolProof.figureRight` is the wider question every caller asks — `templateRight` first,
and failing that the figure's own vertical. `verticalFoot` is that vertical without its
length, because a premise about the angle needs the foot and the base plane and nothing
else; `planeMembership` puts the other end in that plane; and a line of a plane is
perpendicular to every line perpendicular to the plane, which is the sentence the step
carries. Asking it costs nothing and saves the third side: `footLine` no longer reaches the
right angle at the end of a line through the converse Pythagorean theorem, and the angle at
a vertex of a triangle whose other vertex carries a right angle is written as the ratio of
two of its sides — «cos φ = OH/SH» over the linear angle of a dihedral angle at the base of
a regular pyramid, where the cosine rule used to restate `SO ⊥ (ABC)` through a height
derived for that one purpose. The shape of the printed line follows “Angle between a line and its
projection”: the substitution stands unless one of the two lengths is a fraction of its own,
which would stack one bar over another, or unless it already coincides with the answer.
`src/solve/school.test.ts` sweeps the corpus for both halves — no metric right-angle step on
a pair the premise accepts, and no cosine rule on a triangle whose other vertex the figure
already makes right.

The three-perpendiculars theorem speaks about a line of the base plane, so both arguments
that invoke it establish that membership before they conclude anything: the distance to a
line asks it of the line it measures to, and the angle between two lines through one vertex
asks it of the second line. The premise that a lateral edge is perpendicular to a base line
is a fact about the projection and says nothing about the oblique line that projects onto
it — over `AA₁` and `AB₁` of a cube the angle is 45°, not the right angle the theorem would
hand back. Which pair of lines is asked about is what carries a defect of that shape, so
`src/solve/school.test.ts` sweeps every pair of vertices over a grid of figures and holds
the geometric answer to the coordinate one, instead of the pairs the task book happens to
contain.

A whole face the definition gives is handed over the same way, by
`SchoolProof.templateRectangleNote`: a face of a cube or a rectangular box, the square base
of a regular quadrilateral prism or pyramid, and a lateral face of a right prism are
rectangles because of what the figure is, and `quadrilateralArea` asks that before anything
else. One premise step — “ABB₁A₁ is a rectangle by the definition of the figure” — then stands in
place of the chain that used to assemble the same face out of proved parallelism, a matching
second pair of sides and a proved corner. Exactly those four cases: a diagonal section, a
base of three, six, eight or twelve sides and every constructed quadrilateral fall through
to the parallelogram and trapezoid branches, where `nativeParallel` and the equal opposite
sides are the actual argument rather than a detour around a premise.

A quadrilateral of four equal sides with that right angle is named a square and its area is
written `S = AB²`; “Area of a rectangle” stays with the rectangle that is not one. A
triangle with two equal sides goes through the median to the base, which is its altitude:
`h² = a² − b²/4` and `S = bh/2`, two lines naming the side taken as the base. Heron's
formula is what is left for a triangle with no two equal sides, and a lateral face of a
regular pyramid — isosceles always — therefore never reaches it. A seeded dimension states
what it rests on before it substitutes it, so a lateral edge of a pyramid opens with `R²`
rather than closing with it; and a square base says `R² = a²/2` off its own diagonal instead
of the central-angle form `a² = 2R²(1 − cos 90°)`, which every other base keeps because
there it is the school argument. `src/solve/school.test.ts` checks the properties over the
task book and over a grid of bare templates at once: no metric right-angle step may stand on
a pair `isTemplateRight` accepts, no step may relate two sides of a face the definition
already gives unless it is measuring one of them, a step named after a rectangle may not
measure a polygon whose four sides are equal, and a Heron step may not measure a triangle
with two equal sides — each read from the step's own drawing cues rather than from a chosen
example.

A school formula is stated in letters, substituted, and only then answered. Fifteen
generators used to print the rule and the result with nothing between them —
«cos φ = (AB₁² + AD₁² − B₁D₁²)/(2·AB₁·AD₁)» and then «cos φ = ½», «S = ½·CA·h» and then
«S = √3», «t = BA²/AC₁²» and then «t = ⅓» — while the neighbouring steps of the same
solution substituted their numbers. The quantities a formula names were derived several
steps earlier and stand nowhere near it, so without that line the class is shown a rule and
an answer and cannot check the step between them; in `cube-planes-angle` it saw both
conventions one after the other. The substitution is one more line of the same step and
never a step of its own: in the walkthrough the counter is the class's only navigation,
and a step of four lines is already a screenful.

`substitutionLines`, `alignedSumTex`, `quotientSubstitutionTex`, `productSubstitutionTex`,
`signedSumTex` and `substitutedTerm` (`src/solve/helpers.ts`) write those lines, under the
same bound every generated sum obeys — two summands to a line, the result on its own line as
soon as there are more, and the sign of a term carried out of the term and into the chain so
that no number stands next to another with nothing between them. Factors are joined by an
explicit `·` for the same reason: `360` and `4` side by side once printed as `3604`. The
symbolic line and the substituted one under it come out of one generator wherever both are
sums, so they break in the same place, and a formula too wide to carry its substitution
inline states the rule on one line and substitutes on the next.

Heron's four factors are multiplied out in pairs, because `p(p−a)` and `(p−b)(p−c)` are
`(2bc ± (b²+c²−a²))/4` and follow from the three squared sides and one product of two of
them; writing the factors themselves would spread three half-sums of radicals across the
column and give the class nothing to check. A triangle whose sides have no exact pairwise
product prints no such pair, and its semiperimeter is written as the number it is whenever
the three sides have one — `p = 6`, not `(3+4+5)/2`. A quotient of two quantities needs no
line of its own: substituting into `sin φ = B₁H₁/BB₁` yields a number outright, and it is
written in the same chain where the letters stood — unless a length of its own is a
fraction, which would stack one bar over another.

`src/solve/substitutedSteps.test.ts` checks the property over the task book and over a grid
of figures, dimensions, constructed points and pairs of lines, and it selects steps by what
they print rather than by a list of titles, so a generator written next is judged the same
way. A clause is one side of one equality; it is a formula when it does not evaluate, names
quantities and carries an operation, a value when it is a number in the form `radToTex`
prints one, and a calculation when it evaluates and is not already such a number — which is
what tells `32 − ¼·32`, `16/48` and `36 − 12` from `2√6` and `½`, since the first three
could not have come out of `radToTex` at all. A step derives when one of its formulas is
answered by a value, in its own chain or in another chain of the step starting from the same
left-hand side; a step that derives must calculate, and the number its calculation comes out
at must be one the step prints.

Directed position and metric length are separate proof quantities: a projection certificate
uses a signed parameter `t`, then states the ordinary length ratio as `|t|` and identifies
which extension contains the foot. Coordinate coincidence alone cannot collapse a
midpoint, ratio or reflection into a proved alias. Endpoint equalities and the definitions
of constructed endpoints are emitted before dependent equalities, including nested
wrappers. Proved aliases also propagate through the defining
points of selected lines and planes, with their equality premises retained. Incidence from
a stored construction can establish plane membership without first computing unnecessary
lengths. Native bases, given perpendicular heights, parallel-plane distances and the
converse Pythagorean theorem take precedence over general projection/Heron constructions.

Plane angles choose actual rays for the non-obtuse angle; oriented dihedral angles retain
the selected half-planes. If an opposite ray is needed, its construction and the supplementary
angle relation are explicit. Angle steps and final cues use those same rays and label their
constructed vertices. Formula rendering and cue labels are verified alongside exact
answers; disclosure state controls the complete cue set, including auxiliary labels.

The authoring “Solve” row sticks to the bottom of the task section within its scroll
container. Long statements and the method list cannot push the primary action out
of view; the row retains its own layout space so every field remains reachable by scrolling.

The step controls of a prepared solution stick to the bottom of the solution section the
same way, and stand below the steps rather than above them: steps open downwards, so the
control that opens them keeps one place on screen for the whole solution, and the step a
press opened is scrolled into view just far enough to clear that row — measured from the
row itself, which a narrow column wraps onto a second line. Only growth scrolls the
column: a recomputed solution carries the same progress over and must not move the page
under a teacher who is reading. Places in the row belong to roles, not to whichever button
exists at the moment: the reveal action on the left, the jump to the whole solution on the
right (“Show all steps” while something is still closed, “Collapse steps” once
everything is open). With everything open the left place holds a caption instead of a
button, so the press a teacher repeats cannot land on collapsing the lesson.

The method choice (`src/ui/MethodChooser.tsx`, used in the problem column) is always one line —
“Solution method: <name> [· <route>] [Change ▾]” — because the method is chosen at preparation and
changed rarely, and the line is what the class reads. “Change ▾” (a full-size button) opens the
choice in place as a native radio group, one radio per method with its name and a line of what it
does; a method that cannot answer the task (once its data are complete) is disabled and says why
in its own row, so no separate comparison exists. Choosing a method folds the list and returns the
focus to the button. The folded body is not in the tree. Under the radios, when the solved task has
two or more routes (`Solution.routes`), stands a native list “Solution route” (40 px, best route
first, the default marked “ - by default”, one hint line that the answer is the same), and a
note that the answer and the steps are hidden again after a change. The list is not capped — a task has up to seven routes, and a cap would hide a valid
one — and a single route shows nothing. The route label is built at display time from the
current point names; the line then reads “Solution method: <name> · <route>”. The chosen route is
`solutionRoute`, a `RouteCode` over point ids in the document (v19, parsed with the same code
by the server): absent means the default, and picking the default clears it so that it follows
the cheapest route after an edit. A route belongs to its method, so a method change clears it;
editing the task keeps it, and a code that no longer fits falls back to the default with the
quiet note beside the list. Like a method change, a route change is saved but is not an undo
step (`PREPARATION_ACTIONS`) and restarts the reveal; it is available in the walkthrough too. A
`LibraryTask` may pin a route by point names (`route`); opening the task applies it.
Each text is said once: the reason the chosen method is unavailable in one callout under the line
(its own row says “the reason is above”). A task whose field names a round body is formula-only and shows a
static method name and description instead — the same kind of task over the polyhedron is
not; an unsupported saved method exposes an explicit recovery action. The radios are full-size
targets for a touch-only choice without a keyboard or native-select
automation. An unavailable selection remains visible with its reason and an explicit action
to choose an available method; “Solve” stays disabled. The teacher can compare arguments by
changing the method while retaining the same statement, construction and camera. Every change
restarts the deliberate reveal flow. A fallback to the default route (`Solution.routeFallback`)
is a flag of the preparation, never a line of `warnings`, which are shown over the answer in
front of the class.

Problem variants (`src/tasks/classVariants.ts`) give one task other numbers, as many variants as the
teacher asks for. They work on the task open on the board — a library task or a teacher's own — and need nothing of the
catalogue: a variant is the same document with other values of the figure's lengths, that is,
`rebuildFromTemplate(…, { keepWork })`, after which the points built on the figure follow, the task
fields keep their points, and the statement, whose numbers are live references to the template's
parameters, says the new ones. The search is deterministic — no randomness, no dependence on the
interface language — and a variant is only its lengths: the statement, the figure and the answer are
made again from the document each time they are shown. A search alone writes nothing to the document
(see the dialog below for what is stored and when).

A task has variants only if its numbers belong to the figure. `classVariantsEligibility` refuses it,
with a stable code whose words are chosen at display time, when the figure is not a template's or has
no active length; when the statement is plain text or contains unavailable object or dimension
references; when the scene holds points or solids set by numbers that
do not follow the template (a vertex the teacher retyped, a point by coordinates, a body with a
numeric radius; the template's own vertices are compared as numbers, so the typographic and the
plain minus sign are one figure); when the statement states none of the lengths (a length is varied only if changing
it changes the statement, so a round body's radius counts although it is not a parameter node); and
when the answer cannot depend on the lengths: the kinds that are affine-invariant by definition
(parallelism, incidence, the ratio in which a point divides a segment) are refused without a solve,
and the search begins by solving the original again with each stated length multiplied by two
and by three, one length at a time and all together: an answer that never moves does not depend on the
lengths, or, when the figure has a single scale and the kind is dimensionless (`answerFollowsScale`),
is an angle or a ratio that similarity cannot change. Digits typed by hand into a statement are reported (`manualNumbers`), not refused:
no variant changes them.

Candidates are values of the stated lengths, tried in the order of their closeness to the original
numbers. The profile of the lengths is the original's: lengths that were different keep their order
(two that were written with the same number are a coincidence, not a property of the figure, and may
part), every ratio of two lengths is within a factor of two of the original one, no two lengths are
further apart than 6 : 1 unless that pair was in the original (a box 3 × 4 × 12 does not become
2 × 4 × 16), and a whole number stays whole. In the first sweep the values lie between half and two and a
half times the original, whole numbers up to 20. A figure with exactly one stated length has no ratio to
keep, so it takes any whole number from 2 to 30; that range is not tied to the original, and for an
original of 6 it includes 2, a third of it. A `'choice'` parameter — an n-gon's side count, an angle, the
coordinate origin — is not a dimension and stays as written (D-004: no second parameter is introduced). A
candidate is kept only when it clears the gates in the order of their cost: the figure builds and the
scene resolves; the cheapest method (coordinates, when the board offers it) solves it; the answer has
the original's shape and numbers no more than one digit longer (`src/solve/answerShape.ts` reads the
class — a rational number (whole or fractional), a rational multiple of one root, a sum, a multiple of
π, arccos/arcsin/arctg of …, degrees, ratio, plane equation, an answer in words — back from the TeX our
own formatters write, and
returns `unknown` outside that grammar, which is a refusal). That is the loose class: a whole number and
a fraction are one «rational», `k√m` and `p√m/q` one «multiple of a root», and the shape keeps the finer
class beside it (`fine`). A candidate whose answer is also of the original's own fine class — a whole
answer stays whole, a fraction a fraction — is strict (`ClassVariant.balance`, `'strict'` or `'loose'`),
and the search goes on until it has as many strict
variants as were asked for or the candidates run out. When the strict variants reach the bar — four,
or the number asked for when that is smaller (`STRICT_ONLY_FROM`) — the set is the strict ones alone,
even if there are fewer than were asked for; with fewer, every accepted variant is taken, strict and
loose, so that a task with few strict variants stays usable. Balance beats the count, and the
reported progress and the result of stopping early follow the same rule, so the displayed count can
drop once, when the strict variants reach the bar and the loose ones leave the set. A loose variant
says in the teacher's words what differs («the answer is a fraction, in the original problem a whole number»,
`looseAnswerText`), from the fine classes of the two answers (`ClassVariant.answerFine`). The method of the document solves it with
as many steps as the original, which a degenerate special case does not; its answer differs from the
original's and from every variant already kept; its solution is no harder than the original's
(`src/tasks/classVariantSteps.ts`); and every other method the board offers for the original solves it
too (D-069: a variant is never offered for a method that would refuse it). The checks run on bare
coefficients, so the language and the quantity do not enter them; the answer a card prints is written
once more in the document's quantity.

The answer is not the whole of the difficulty: a box 3 × 4 × 12 has the diagonal 13 and a box 3 × 4 × 10
has 5√5, and both answers can be «a multiple of a root». The solution of the method of the document is
therefore compared with the original's step by step. Steps match by their stable id and the formula
lines of a step by position; a line is cut at `\qquad` and at every `=`, and each piece that the value
grammar of `answerShape` reads (`readValue`) is compared with the piece at the same place of the
original. A value that is rational in the original may not be irrational (a root, π) in the candidate, and
its numbers may be at most one digit longer. A whole number that becomes a fraction and `k√m` that becomes
`p√m/q` are effects of an odd number and are not difficulty. A line that cannot be aligned or read is not
judged; the search counts those (`stats`), so that a test can show how much of the solutions the gate
looks at.

When the first sweep ends before the asked-for number of strict variants is found, a figure of several lengths
gets a second sweep after it: whole numbers up to 30, values up to three times the original, the same
ratio and aspect bounds and the same order. It is what finds variants of an original whose sides are a
Pythagorean set, which the step comparison leaves few of in the first sweep. Its cost is bounded by
counts and not by a clock (at most 400 candidates and 30 solves by the method of the document), so that
the set does not depend on the speed of the machine. The two sweeps are one sequence, and the set for a
smaller number is the front of the set for a larger one.

That sequence is what an edited set continues. `nextClassVariants` walks it leaving out the lengths the
caller excludes (the variants a set holds and those the teacher removed), which are still part of the
sequence — they count towards the rule above, which is judged by the size of the whole set (`setSize`),
not by how many more are asked for — and whose answers are not given to another variant.
`checkTeacherVariant` judges numbers the teacher typed: a figure that does not build, a method of the
board that refuses the task (D-069), a length that is not a positive number and lengths already in the
set are refusals; a profile outside the generator's, an answer of another kind or with longer numbers, a
heavier solution and the original's own answer are warnings, since the teacher may mean them. A warning
is a value that carries what is needed to name the numbers it is about: both answers (the variant's and
the original's, in the document's quantity), the first step value that is heavier than the original's at
the same place (`StepComparison.first`) with the original's value, and for a profile the length that
leaves the range or the pair of lengths that changed order, ratio or aspect (`ProfileProblem`).
`teacherVariantWarningParts` turns it into words and values, so that the answers and step values can be
set as formulas.
`classVariantFromParams` re-validates a stored variant by the same two checks and no balance rule.
`classVariantsBasis` is a language-free fingerprint of what defines the question except the varied
lengths — the template and its parameters that are not varied, the kind, the task fields by the names of
their points, the points and solids built on the figure, the structure of the statement without the
values of its parameters, the method and the route — and a stored set is stale when it differs.
A teacher's variant whose answer another variant of the set already has is a warning too
(`same-answer-as-other`).

The search is asynchronous: it yields to the event loop between candidates, can be aborted with an
`AbortSignal`, and reports its progress. It stops at the number asked for or when the candidates run out;
the result is the variants found and the number requested, or the refusal `too-few` below two
(`MIN_VARIANTS`), which carries the variants that were found so that the teacher can add numbers of
their own.
`src/tasks/classVariants.test.ts` sweeps the library: each task is either refused with the expected
code and the reason in the test, or gives four variants (a few give two or three) that an independent
solution confirms by every method it advertises.

The dialog (`ClassVariantsModal`) is the engine's one consumer. «Problem variants» is a text
button in the sticky action row at the bottom of the task column, beside «Solution walkthrough», in the editing and the solved state
alike. It remains visible and is disabled while task fields are incomplete or `classVariantsEligibility`
refuses the task, with the reason in its tooltip (eligibility is memoised on what it reads: it rebuilds
the figure a few times); it is offered in the problem column only. `App` draws the dialog above the columns, so a print or the folding of the task column neither closes it nor brings it back. The finer refusals
(`too-few`, a method that does not solve the original, an answer the shape check does not read) are
explained in the dialog itself, with the engine's own sentences. The dialog follows the board live,
the task as well as the stored set: when the task changes while it is open (an undo, any edit) the
question's basis is computed again, a stored set becomes stale at once and a search that has not been
stored starts over, while a change of the document object that means nothing (a title saved) restarts
nothing. What was under way for the former task is dropped.

Two sources feed the one list of variants the dialog shows. With no stored set it searches at once and
again, a moment after typing stops, when the number of variants (2 to 40, 4 by default) changes; closing
aborts the search. While it runs a progress bar reports the variants found, and from two of them «Stop and
take what is found» aborts it and keeps what was accepted (the aborted result carries `variants`):
acceptance order is fixed, so they are the first of the very sequence a full search gives. A search
alone does not touch the document. With fewer than two found (`too-few`) the dialog shows what there
is and asks the teacher to add their own. The second source is the stored set,
`DocumentState.classVariants` (`ClassVariantsSet`, `src/tasks/classVariantsSet.ts`): `count`, the print
choices (including `repeat`), `basis`, the variants as `{ params, source }` (`generated` or `teacher`) and the
numbers the teacher replaced or removed (`excluded`) — numbers and codes, no answers and no words;
the statement, figure and answer are made again when the set is shown. It is written by the first
print or the first edit (replace, remove, add, a changed number, search again), together with the choices of
the moment, and from then on a change of the choices is stored too (`set-class-variants`; a run of
choices is one undo step). It is an ordinary document edit — undo, save status, draft and cloud — and
the file and the share link carry it, while a publication to the shared task book leaves it out
(`publicationPayload`, applied by the client and again by the server). A stored set opens at once,
with no search, once it is checked: its `basis` must equal `classVariantsBasis` of the task now and
every variant must still pass `classVariantFromParams` (checked in turns, and remembered for the life
of the dialog, so an edit does not solve the whole set again). Otherwise the set is stale — the task
changed since — and the dialog says so, does not print it and offers one action, «Find variants for the
changed problem», which replaces the set (an undoable edit); no other state has a button to search again.

Every variant of the list is printed: there are no spare variants, and the number in the field
(`count`, the number of cards) follows the list. The rules live in `classVariantsSet.ts`: an own variant
takes a free place when the variants fall short of the count and otherwise raises the count by one;
removing a variant lowers the count by one when none was missing and leaves it when a place was missing
(the freed place is filled by a repeat if repeating is on, otherwise the shortfall grows); replacing
changes nothing; a number typed into the field below the number of variants takes the last variants out
(`withCount`, one undoable step), and above it continues the engine's sequence with `nextClassVariants`
(`setSize` is the typed number) and appends what it finds, setting the number either way. The parser raises
a stored count that is below the number of variants, so the list and the printout always agree.

When fewer equally hard variants exist than were asked for, the outcome line says how many there are
(«Equally hard variants found: K of N») with the short reason, and one row of two actions stands under
it: «Repeat the found variants (N−K more)» (the stored `repeat`) and «Add your own variant». With repeating
on the free cards are the variants again from the first (`cardPlan`: card `i` holds variant `i mod K`), and a
repeated card carries its variant's own number, so the answer key, one row for each variant, stays the same.

Each distinct variant is one block of the list: its card, its answer, a «own» chip for the teacher's and,
for a loose one, a chip that names what differs in the answer; «Replace» takes the
next variant of the engine's sequence that is neither in the set nor excluded, «Remove» takes the
variant out, and both leave its numbers in `excluded`. «Add your own variant» asks for each stated
length (`classVariantsLengths`, prefilled with the original) and judges the numbers by
`checkTeacherVariant`: a refusal blocks with its sentence, warnings are shown and the variant is added
all the same. The warnings of an own variant stand on its card (a callout under the answer) with the
numbers they are about; the dialog scrolls to the card, moves the focus to it, and keeps at the top only the
line «Variant N added — there are remarks», which leads back to the card. They are derived from the
variant's numbers and the other answers of the set, never stored: opening a stored set works them out
again (`VariantCache.warnings`). Printing needs two variants, the teacher's own included. These controls
are on the screen only; nothing of them prints. The dialog's own «Undo the last change to the set» steps
back only what was done in the dialog, never the board's earlier work, which the board's undo reaches as well.

The cards are laid out by one component, `ClassVariantSheets`, used in `.print-root`, a portal on
`document.body` that exists only while there is a printable set; the dialog's list draws the same
`ClassCard`. «Print» chooses what goes on paper — the cards and the key, the cards alone, or the key
alone; the cards are one for each variant (`cardPlan`), and more copies are the browser print dialog's
«Copies». A card is the variant's number, a line for a name, the statement — the resolved
parts of the variant's own document, so names with indices, units and the scale are the board's —
and, by a switch, the figure: the task book's orthographic drawing (`FigureDrawing`, taking a `Scene`
and an explicit size) at a fixed 70 × 55 mm, no numbers, hidden edges dashed. Two or four cards stand
on an A4 page, separated by dashed cut lines; the last pages are the teacher's answer key, one row per
variant: the given lengths and the answer, set in KaTeX. On the screen `.print-root` is not displayed;
under `@media print` it is the only thing displayed (`@page` is A4 with 10 mm margins), and «Print» is
`window.print()`, whose browser dialog also saves a PDF. The sheets are black on white in either
theme: they read the `--print-ink` and `--print-paper` tokens instead of the interface's, which is
also why the cards in the list stay white on the dark theme.

The text of a solution step stands on the type scale: `--fs-step-title` and `--fs-step-note`
(the body and secondary steps, so never below the 13 px floor and raised with a coarse
pointer), the reason in the primary text colour; the walkthrough card writes the step in focus larger, from the size the teacher chose for the drawings.

The statement objects in read mode (the statement on the walkthrough card) are highlights rather
than the primary action: with a fine pointer they are inline and text-height, with a coarse
pointer and in the editor they keep the 40 px target.

A new task kind typically requires a specification in `src/solve/types.ts`, a solver in
`src/solve/solvers.ts`, and exact-result tests. The renderer must never re-solve the
mathematical task.

Round-solid measurements are shared exact model data, not formulas reimplemented by each
consumer. `src/model/solidMeasures.ts` represents the factor before pi as a sum of
positive rational multiples of square roots of exact `Rad` values. This covers cylinder,
cone and sphere volume and total surface area even when a slant cannot be unnested into
`Rad`; formatting may keep a nested square root, but it never substitutes an approximate
measurement. When the field of the two measurement task kinds names a body, the same solver covers a
free, inscribed or circumscribed body according to its stored relative definition.

Polyhedron measurements are shared the same way. `src/model/polyhedronMeasures.ts` takes
the hull's faces and returns the exact volume, the exact area of each face, and their sum;
`src/model/measures.ts` writes those numbers into the “Figure” overview card behind the
same “Show dimensions” disclosure every other object uses, and the solver builds its
displayed argument from the same result. The volume is a signed triple-product sum over a
triangle fan of every face, taken about one vertex of the figure. `convexHullFaces` walks
every contour counter-clockwise as seen from outside, so with the apex on the surface each
tetrahedron carries the same orientation: the displayed decomposition is a sum of genuine
volumes rather than a cancellation of larger signed ones, and it is also the school
picture of the solid cut into pyramids over the faces the apex misses. The pyramid over a
whole face, not its fan triangle, is the unit the core returns and the step lists — a
regular hexagonal prism is five pieces, not twelve. Faces through the apex contribute
exactly zero and are left out of the listing. A total surface is a sum of `polygonArea`
values combined by `rootSumValue`, so radicals that do not collapse into one `Rad` still
add up honestly; equal faces enter that sum as one term with a multiple, which is both how
a teacher writes 2S_base + S_lat and what keeps the written total finite when the faces'
areas are nested roots that cannot be added into a single `Rad`.

An arrow that shows a direction is drawn at a share of the figure, not at the length its
coordinates happen to have. A normal and a cross product are defined up to a positive
factor, so their magnitude is not a claim the drawing makes; and because the camera reaches
far enough to frame every cue, a normal that `simplifyDirection` could not reduce to
integers arrived as an arrow seven times the width of the prism and left the figure on
screen as a blob with its six vertex labels stacked on one another. `arrowTip`
(`src/solve/solvers.ts`) halves or doubles the vector until it lies between a quarter and a
half of the figure's widest extent — exact arithmetic, the factor a power of two, the
direction untouched — so the same picture comes out whether or not the reduction succeeded.
`src/solve/printedNormal.test.ts` therefore checks that the arrow points along the vector
the step selected, the reversal included, rather than that it equals it. A perpendicular the
figure actually contains keeps its own length: only a free direction is scaled.

A step that measures several polygons tells them apart on the drawing. Painting every face
of the figure one colour is the same as painting none of them: a step naming `S_{ABCDEF}`
and `S_{AA₁B₁B}` used to highlight all fourteen faces of a prism alike, with nothing on the
screen saying which symbol meant which face. Faces of one area share a colour, because they
are one line of the step, neighbouring groups alternate so a base is never the colour of the
side beside it, and the face a line is written for carries the name it is written under —
`Cue`'s polygon label, which no solver used to set. The total keeps the whole surface in the
answer's colour: there the figure is the answer. A polygon whose area a step answers is
filled in both arguments, so switching the method does not change the section from a filled
region to an outline on the same drawing.

A face is named by one rule for both arguments, the canonical traversal `faceRefsForDisplay`
chooses, which is also the name the object inspector shows. `SchoolProof.displayCycle` is
where the geometric argument asks for it: `S_{ABB₁A₁}` against `S_{AA₁B₁B}` is one face
under two names, and a teacher who switches the method to compare two explanations is
looking at one drawing. Which corner of a given rectangle the area is measured from is a
separate question, and `templateRectangleArea` tries all four: two adjacent corners share a
side, so only the opposite pair can differ in both lengths, and the cheapest pair keeps a
lateral face on the base side and the edge the figure has already stated instead of dragging
in the equality of the two bases. The faces themselves are listed in the figure's own
order — ranked by their vertices as the scene numbers them, a face's own lowest vertex
demoted to its second-lowest whenever the next rank up is not also its own — so the chain
`S_{AA₁B₁B} = … = S_{AA₁F₁F}` closes on the last side of the prism rather than on
whichever facet the hull happened to report last, or on the second one because the last
side and the first happen to share their lowest vertex. A cube is the one exception: its
synthetic argument (`readSolid`, `school.ts`) lists all six faces from a hand-written
table that puts both bases ahead of every lateral face, so its own chain does not close
where the coordinate argument's does.

The volume of a polyhedron derives the number it divides by six. One line per pyramid used
to read `V_{ABCS} = 144/6 = 24`, where 144 is the modulus of a mixed product written
nowhere, named nowhere and occurring nowhere else in the solution; and twelve determinants —
a hexagonal prism's fan — are wider than the explanation column and would not be read. The
face's own area vector answers both: `u⃗` is the sum of the fan's cross products, so
`u⃗ · AP⃗` over any corner `P` of the face telescopes into exactly that mixed-product sum,
`|u⃗|` is twice the area and `|u⃗ · AP⃗|/|u⃗|` the height, and the identity is `⅓S·h` written
in coordinates. It is the same `u⃗` the total surface derives face by face, one narrow line
apiece, and every number in it can be checked against the coordinates of the first step.
Equal pyramids are grouped the same way equal faces are, and in the same figure's own
order: a twelve-gonal prism's eleven pieces are six distinct volumes, so the decomposition
derives each once and names the rest of its group equal to it, rather than repeating a
derivation the volume below already collects into a multiple.

A body's formula is stated in letters, substituted, and only then answered, like every other
formula in the platform. `V = πr²h = 20π` printed the rule and the result with nothing
between them while the dimension step directly above it substituted honestly and the round
section below it did too. The radius enters as `r²`, the value the model holds and the step
above introduces (D-003); squaring a radical back out of `r` would be a calculation the
class has to trust. The dimension step draws what it states: the radius along the meridian
the axial section and “point on the base circle” already use, the height, and — for a
cone — the slant, so the right triangle the sentence calls it the hypotenuse of is on the
screen. A sphere has no meridian to choose (D-083) and its radius goes up its distinguished
axis. The body stays the crimson answer “Solid volume” promises (`taskFieldAccent`), but only
in the step that measures it; while the lengths are being read it is the ground they are
read on. The solution's heading names the body — “Total surface area of the cone with apex S” —
instead of splicing the whole description, sizes included, above every step of
a solution whose statement stands three lines higher.

Four rules govern how a printed number and a printed substitution read.

A positive number is not written starting with a minus. Exact terms are held in canonical
order, by radicand, so the rational part of `6√170 − 72` leads and it printed as
`−72 + 6√170` — under a square root, in Heron's formula, a class reads that as a wrong
number before it reads the value. `positiveTermFirst` (`src/math/format.ts`) puts the
positive summands first when the leading term is negative and the value is not; a number
that really is negative keeps the minus it opens with.

A substitution carries the name it is the value of. The length lines of a step have always
written `|n₁|² = 0²+0²+1²`, while the scalar product beside them printed a chain of products
with nothing on its left and then asserted the result on a line of its own.
`dotSubstitutionLines` writes both under one name, in `substitutionLines`' layout.

A quotient does not stack one bar over another. The lengths a school argument divides really
do come out as fractions, and `(6√2·12√17/17)/(15√34/17)` is three storeys of fraction in a
309 px column. `ratioSubstitutionTex` and `quotientSubstitutionTex` write such a division
with a colon instead — the sign a Russian textbook divides with — and bracket the divisor
whatever shape it has, because `a·b : 4√2` otherwise divides by four and multiplies by the
root, to a reader and to the arithmetic oracle alike; the numerator is bracketed too whenever
it is a sum of more than one term, for the same reason. The coordinate argument's own
quotients — a cosine, a sine, a distance, a volume — make the same choice through `dividedTex`
in `solvers.ts`, which asks `quotientSubstitutionTex` the same question for a single
already-signed numerator. A regular base's
circumradius by its central angle is left stacked on purpose: the table cosine of 60°, 120°,
45°… prints as one small fraction inside a parenthesised difference, `R^2=\dfrac{4}{2(1-1/2)}`,
and a colon there would only add a second notation to a line that was never too wide.

A directed share is substituted where it stands rather than computed on the way in. With
`t = 2` the weights of `(1−t)AH² + tAM² − t(1−t)HM²` are `−1` and `2`, and the substituted
line read `−73 + 2·25 + 2·25`: a minus where the formula wrote a factor and a plus where it
wrote a minus, both in one unwritten step, in the hardest line of the solution. The share
goes in first and the arithmetic follows, so the class checks one move at a time.

A triangle is not a sum of triangles. The fan of `polygonByTriangles` leaves one piece when
the polygon has three corners, and the closing step then printed `S_{DBA₁} = 6√26 = 6√26`
under a sentence about diagonals cutting the figure up — a decomposition that did not
happen, a sum of one summand, an equality between a number and itself. The triangle's own
step has measured it under its own name and nothing is left to add. A section whose corners
are all vertices the plane was given through says so too: “join the two points found”
opened a solution in which nothing had been found, and a sentence naming steps that do not
exist is worse than none, because the class looks back for them.

The step whose whole content is a construction draws that construction.
`SchoolProof.translationStep` argues that two diagonals cut each other in half, so the
quadrilateral is a parallelogram and its opposite sides are equal and parallel — and it used
to draw two segments lying apart in space, with neither diagonal, neither remaining side and
not the common midpoint on the screen. The class was asked to take the figure on trust in
the one step whose value is that it does not have to. The same lettering is used in the step
that argues from the parallelogram afterwards.

A premise states the one reason that applies to it. `templateRightNote` printed both of its
sentences together, so a step about two edges out of a vertex carried a sentence about a
face plane it never used, and a step about a face diagonal opened with a claim about edges
the diagonal is not one of. A title names its objects for the same reason: “Length of a part of
the segment” and “Volume using the known height” stood over steps a solution can hold two of.

The auxiliary points are numbered by the ones the class actually sees. A name is reserved
when a point is built and a construction the proof abandons keeps its reservation, so a
solution introducing one auxiliary point called it `H₃` and one showing `M`, `M₂` and `M₃`
never showed an `M₁`; in the walkthrough a hole in the numbering reads as a step somebody
skipped. `closeNameGaps` (`src/solve/school.ts`) renumbers the finished steps rather than
asking the allocator to guess which branch will survive: only an indexed name is searched
for, so a bare letter of the figure and a TeX command containing one are never touched, a
bare survivor keeps its name, and an index the scene itself uses is skipped. Only an index
the allocator chose is its own to renumber — a caller asking for `P₁` is naming the corners
of a section by the rule both arguments share, and closing a gap there would give one corner
two names across the two methods. `src/solve/explainedSteps.test.ts` sweeps the task book
for a gap in any other family.

Generated formulas are bounded by construction rather than trimmed afterwards, because the
walkthrough card is narrow on a phone or a half-width board and a formula the class can only read
by scrolling it sideways is not readable. Equal summands are collected into multiples, at
most two summands stand on one line and the result moves to a line of its own, and a
polygon of more than six vertices is named with an ellipsis — «A₁B₁…N₁», the notation a
textbook uses, with the face itself highlighted on the drawing beside the step. A chain of
one relation between many objects is shortened the same way: «AA₁ ∥ BB₁ ∥ … ∥ NN₁». These
generators live in `src/solve/helpers.ts` (`abbreviatedName`, `relationChain`, `sumLines`,
`sumOfPieces`) so that the coordinate and the school argument write one sum one way.
`e2e/walkthrough-formula-width.spec.ts` is the gate: it renders every distinct line of every
library task by every method in the real card, at the smallest size the card's fit allows. It is
a property test over the contents of
the task book, so it is affected by any change to a library entry or to how a step's lines
are generated, whatever files those live in.

Neither width nor rendering sees one class of defect: a TeX command that lost its
backslash. A command needs `\\dfrac` inside a TypeScript string; the single-backslash
`\dfrac` is the escape sequence for `d`, so the line carries the bare word `dfrac`, which
KaTeX renders as upright letters without an error. `src/solve/printedProof.test.ts` closes
that gap over the same corpus and its advertised answers: a word used as a command anywhere
must not appear bare anywhere, and the vocabulary is collected from the corpus itself
rather than listed by hand.

The two measurement task kinds take a `solid` field: the figure, a round body, or a polyhedron
on chosen points (`SlotSpec.target`; `targetTakes` in `src/solve/types.ts` is the one rule of
what a body field holds, and every reader of the field goes through it). The section's “solid to
cut” is `figure-or-body` and never takes such an object, and “Type of polyhedron” takes the
figure or a polyhedron on points. The stored kind codes of the older kinds are unchanged, and a
field value is `figure`, a round body's id or a polyhedron's id (`isPolyhedronId`); a
statement names the last as a `polyhedron` reference. Their generated statement names the
measured object through that field rather than in fixed words, so switching the field on a
scene that holds both a polyhedron and a round body rewrites the sentence instead of
leaving it asserting the wrong object. The figure is therefore not named a second time
before the question: the template's sizes take a sentence of their own — “A figure is given with
parameters edge length = 4. Find the volume of the solid: ABCDA₁B₁C₁D₁.” — and a figure without
template sizes leaves the question standing alone. A scene with nothing to name at all
falls back to “Find the volume of the solid.” `taskTarget` and `usesBodyFormulas`
(`src/solve/types.ts`) resolve that field once for every reader: the solver branch, the
method label and the formula-only method display (D-091), the library's method filter, the
statement's accent, and the check for missing round-body givens. An empty field means the
polyhedron.

Over the polyhedron both arguments exist. The geometric one (`solidVolumeSolution` and
`solidSurfaceSolution` in `src/solve/school.ts`) is what a teacher teaches: V = S·h for a
prism, V = ⅓S·h for a pyramid, S = 2S_base + S_lat and S = S_base + ΣS_lat. Reading the
figure is part of that argument rather than a precondition behind it — `readSolid` states
«two equal parallel bases joined by equal parallel lateral edges» or «a face and one
vertex off its plane» as a step, and says which face it took as the base and why, because
a box has three candidate pairs and the choice must not come from the camera. The height
is proved by the same `projection` machinery every distance task uses, so a prism's height
is the perpendicular between the base planes and not its lateral edge; the base area comes
from `polygonByTriangles`, which now also knows a regular polygon of more than four sides
as its centre's isosceles triangles on the apothem `footLine` proves. Equal faces are
grouped by the figure's own premises and measured once, so a twelve-gonal prism is two
areas rather than fourteen. Every face area and the total are checked against
`polygonArea` and `measuresOfPolyhedron` before they are shown: the geometric method never
returns a number the coordinate method would not agree with.

A polyhedron on chosen points is measured by the figure's own argument over its own faces:
`SolveInput.polyhedra` (`polyhedronSolveInputs`, one helper for the workspace, the corpus and
the variants) carries each object's faces or the sentence that says why it has none, and
`solveSolidMeasure` hands those faces to `solvePolyhedronMeasure`, so the figure and an object
are measured by one exact computation. The geometric method measures an object on a template
figure where it splits into known pieces (`pointBodySchool.ts`): the octahedron of the face
centres of a cube or a box is two pyramids on the middle section, whose diagonals are equal and
parallel to two perpendicular edges of the base (`S = ½d₁d₂`, height half the lateral edge, so
`V = abc/6`); a right prism on a triangle is `S·h`, the base a quarter of a regular triangle
when its sides are that triangle's midlines; a pyramid over a face of the figure (or a right or an
equilateral triangle of it, or the regular hexagonal base) whose apex stands on an edge the figure makes
perpendicular to that face is `⅓·S·h`, the height that edge; a surface is summed when every face is an
equilateral triangle with proved edges. The results are checked against `measuresOfPolyhedron`.
Anything else refuses, naming the coordinate method, and so does the volume method.

A regular octahedron is measured geometrically as two equal square pyramids
(`regularOctahedronSchool.ts`). The proof identifies the common square, establishes both
perpendicular heights using its diagonals, derives their length by Pythagoras and adds
the pyramid volumes. The final two-pyramid calculation is shared with the corresponding
polyhedron-on-points decomposition (`bipyramidVolume.ts`). Its surface uses
`readSolidFaces` and `readOctahedron`: the eight equilateral faces are equal by three sides.
Both measurements are checked against `measuresOfPolyhedron`. A figure whose vertices were
moved away from the template still loses those template premises. The separate volume
method remains an argument for recovering distances from a known volume.

A round body wearing one of the three task kinds that accept one is refused before the
proof is built, in `schoolSolution`, for the volume, the total surface and the section
alike. `SchoolProof` admits six polyhedron templates and nothing else, so a cylinder that
reached its constructor was refused for lacking a cube, box, prism, pyramid, tetrahedron
or octahedron — a figure the statement never mentioned — while the accurate sentence
written for a round section was never reached. One gate answers all three kinds, and the
section's own wording sends the teacher to the body's formulas.

The net uses the same measurements for labels. Its geometry remains numeric layout, while
labels pair the conventional symbol with the exact model value (`2πr = 4π`, `l = √29`).

One `FoldPlan` describes every component that moves under the global unfold command. It
contains the existing rigid-face polyhedron unfolding and every visible cone, while a
cylinder or sphere remains spatial context. The endpoint coordinates of a cone are the
already laid-out `SolidNet`; the animation does not maintain a second flat layout. A
section is drawn on the faces themselves rather than beside them, so unlike a round body
it does not stay as spatial context: its outline and fill hide with the rest of the
static drawing for as long as the plan is open, instead of hanging at their old spatial
position over a sheet that has since moved.

A cone side uses slant distance `s` and model-chart angle `θ`. If `β` is its original
half-angle, `sin β = r/l`. At progress `t`, `β_t = β + t(π/2 - β)` and the moving azimuth
is `φ_t = φ_0 + (sin β / sin β_t)θ`. The canonical embedding
`(s sin β_t cos φ_t, s sin β_t sin φ_t, -s cos β_t)` therefore retains the metric
`ds² + (s sin β)²dθ²` at every frame and becomes exactly the net sector at `t = 1`.
The base is a rigid disk. One material rim point stays on the moving sector rim, while
the disk frame turns from the body's stable surface chart to the existing net-circle
chart. A global rigid frame moves each canonical cone from its arbitrary source axis to
the common sheet plane; when a polyhedron is present that plane is its root-face plane.

The plan has a geometry-derived identity containing face topology and coordinates plus
cone ids, axes, dimensions, and flat piece positions. Names, selection, and styling are
excluded. A changed identity cancels the active animation frame, makes stale progress
inactive before effects run, removes transient geometry, closes the scrubber, clears the
scene report, and restores the recorded camera. The viewport otherwise records camera
position, target, and clipping planes when folding starts, fits the complete planar bounds
at `t = 1`, hides 3D guides while open, and restores the exact record at `t = 0`. Final
framing preserves the saved viewing direction when it is readable. If it is nearly
edge-on to the sheet, only its normal component is raised to a fixed minimum while its
tangential orientation and nearest normal side are retained; otherwise a valid net could
collapse to one screen line after a standard front or side view.

The `section` solver owns both parts of one mathematical workflow: intersection geometry
and exact area. It always emits the construction step before the area step. Round-solid
solutions retain `radiusSq` internally but introduce both `r²` and `r` in their dimension
step before substituting the squared value into an area or volume formula.

## UI

The first and primary scenario is a teacher working at a PC: preparing material and
presenting it in a lesson. So the interface must first of all be clear and efficient with a
mouse, without overloading the basic scenario, while letting advanced features be discovered
gradually.

The second scenario is a teacher working at an interactive whiteboard. Significant actions
must remain available without a keyboard or hover, and touch targets must be large enough.
An object's complex properties are edited in a full-size master–detail inspector; the scene
highlights the selected object. The “Problem” column poses the problem: what is sought, the
statement, the solver's canonical data and the method, ending in “Solution walkthrough”. It is
always the authoring form, solved or not; the solution is explained on the walkthrough's card
(see «The solution walkthrough»), where the answer and steps stay hidden until the teacher
explicitly opens them.

The interface uses domain terms. Internal model distinctions must not be turned into a
user-facing action unless a correct geometric operation stands behind it.

Emphasis is a hierarchy, not a decoration. A button is one of three levels (`Button`'s
`variant`): `primary`, a filled accent, for the one thing a region exists for; `default`, the
outlined button, for ordinary actions; and `ghost`, borderless text in the primary text colour
with a fill on hover and focus, for frequent but minor actions, navigation, “show more”,
cancel and the entry to editing. A region — the top bar, a column, a modal, a popover or a
menu — shows at most one primary at a time: “Save” in the top bar only while there is
something to save, “Solve” before a task is solved and “Show answer” after it, the form's own
submit in the add-object route, the leading action of an inspected object. A disabled primary
keeps the primary's tint, so it still reads as “the main action, not yet available” rather
than as a disabled ordinary button. Inspector categories have filled, semibold disclosure
headers. Actions have individual outlines and spacing, with an inset and a vertical guide
inside disclosed categories, so their targets and grouping remain clear without hover.
Primary, active and destructive actions retain their own emphasis.

Inside a column a border belongs to inputs, outlined buttons and the column itself; sections
are told apart by a heading, space and a one-pixel divider, so no bordered box nests inside
another. The panel text has three styles: a section heading (`--fs-heading`, semibold),
the body, and the secondary text. Capitalised micro captions remain only for column heads and
for a label that is the only heading its group has.

Explanations are read on request. Text that says what a control, an option or a mode does,
or that explains a concept, sits behind a small “?” in the heading of its section
(`ExplainToggle` and `Explanation`, or `Section`'s `explanation`): one per section, opened by
a press, never by hover, and its state is local to the mounted section — not persisted, not
in the document. What stays on screen: why something is disabled, refused or invalid; the
guidance of an empty state; a status, a count, a value or a result; the only instruction of an
active mode or capture; a warning about losing data or an irreversible effect; and the format
of a number or an expression typed into a field. An object's action hints follow the same
rule — the reason an action is unavailable is shown, what an action does opens with the
“?” of the section the action stands in.

The object inspector starts with Back, the object's name and definition, and “Show
dimensions”. Immediate constructions stay visible. Further constructions are disclosed by
mathematical result: Points and projections, Lines and segments, Sections, and Polyhedra.
“Set a problem” keeps questions separate from constructions; view commands follow it.
Each group's explanation belongs to that group. “Appearance and visibility” folds display
actions together with the palette, and removals stand last behind a divider. An active
request or a guided lesson opens the group containing its action. Disclosure is local reading
state; it never enters the document. The inspector of a chosen set stays a flat list.

`ObjectAction.group` assigns mathematical categories in the shared action catalogue.
Grouping changes presentation only: the context menu keeps the original action order,
and geometry, availability, confirmation and undo remain shared.

“Add construction” opens a choice of point, segment, circle, section or body.
Surface points and segment endpoints hand off to the existing drawing tools; other choices
use their exact construction forms. The add route keeps one active form and its primary submit in a sticky footer. The form
owns validation and dispatch; a local portal places its submit (and a section's refusal)
in the footer without copying form state. The header’s “Back to overview” leaves the form;
it does not submit or undo already created objects.

The left column (“Construction”) uses progressive disclosure through one named route state:
`overview | editor | add`, exposed as `data-figure-route` and never as a set of
independent flags. The route is workspace state in `App`, next to the selection, because
Escape and entering the walkthrough must be able to send the column home — state hidden inside the
panel is unreachable from outside it. Exactly one route is on screen, each back control is labelled with its
destination, and a selection overlays the current route without replacing it — leaving the
inspector returns to the place the object was chosen from. “Figure” names a central drawing,
so the column carrying figure, scene objects, and document scale is not called that too.

Ownership is split once: the editor route owns the figure itself (template, sizes, vertex
coordinates), and the overview's object list and the inspector own scene objects. No object is editable from
two places by two different means; the document-wide length unit belongs to neither and sits
in the overview, as one row under its cards.

The figure editor groups its definition selectors above the active dimensions and keeps
coordinate-origin placement separate. Vertex coordinates are initially folded for templates;
manual figures, edited vertices and geometry diagnostics open them. The disclosure remains
a reading choice while that editor is open. `planTemplateParamChange` is the shared preflight for
the editor's loss confirmation and the reducer. On first activation, family-owned
`deriveInput` functions initialize a new length from the current exact figure where
possible; `deriveChoice` matches a newly required angle or projection against supported
options using exact predicates. A remembered draft always wins, including an invalid one
the teacher returned to repair. When an exact conversion cannot be made, the new field stays empty and the
last valid figure stays visible with an explanation. Invalid syntax or a nonpositive
length is associated with its field; relationships between individually valid lengths are
reported for the figure. The overview describes committed givens, never a refused draft.
Only the committed active subset is saved; changing the definition is one undoable edit.

The overview prioritizes the committed figure and its givens, then the teacher’s
constructions, then the folded catalogue of figure elements, and finally the length unit.
Only existing kinds of constructions are listed, with counts and locally foldable groups
that initially stay open. The empty state points to “Add construction” and ordinary object
selection, which opens contextual actions in the same panel. The tool rail remains the
direct drawing shortcut.

A transient ordered `SceneObjectSelections` holds at most `MAX_SELECTED_OBJECTS` = three
points, drawn segments, topology edges, faces, circles, or round solids — three because a
cutting plane is named by three points and nothing the platform does takes four. It is UI
state and therefore never enters the document, undo history, or autosave — and it is the
only selection state there is (D-082). An ordinary click replaces the whole set;
Ctrl/Cmd-click toggles a member, appends one while there is room, and once the set is full
replaces the member added **last**: the first member is the object an action was started
from, and a further click must not be able to take that one away. `liveSelections` in
`src/app/selection.ts` applies the same `liveSelection` rule to every member and compacts
the set after deletion, rebuild, or undo. Every member carries the same selection highlight
in WebGL, the net, and the orthographic drawing; the drawings need no second colour, because
the inspector of the set lists the chosen objects in the order they were named and so says
which is which. `selectionKey` is the one rule for the string that stands for a chosen
object: the selection value is rebuilt on every render and its identity therefore says
nothing, so the inspector's remount key and the effect that pushes the whole selection into
WebGL compare that text instead. Topology edges use their canonical endpoint key and edit
`scene.edgeStyles`, never a fabricated persisted segment.

**An action that needs more than one object is offered on the object it starts from**
(D-093). `src/app/multiObjectActions.ts` is the one table of those actions, and it is asked
with whatever is chosen: given a single object it returns every action that can start from
it, each carrying the request it will open (`effect.kind === 'collect'`); given the whole
set it returns the very same entries, now planned and either ready to press or disabled with
a reason. It plans nothing itself — `planLineIntersection`, `planSectionPlane`,
`planSectionByPoints`, `constructCircleIntersections` and `pairTask` each own their own
construction (D-072) — so the wording, the availability and the refusals exist once, from
whichever end the teacher arrived. An action whose next object does not exist in the scene
at all is not listed (`hasOperand`): pressed, it would open a request for a second circle on
a drawing that has none, and the only way out would be the cancel button.

What the table currently holds, in its order: a section through three points and a section
through a line and a point; the intersection of two lines and the intersections of a line
and a face circle; the projection of a point onto a face or onto a line; the point
symmetric in a point and the point symmetric in the plane of a face; and last the two
questions — “Find the angle with another line…” and “Find the distance from this point to a face…”
while they are still collecting, “Find the angle between the lines” and “Find the distance to the
plane” once the objects are all named. Constructions stand before the questions
because they mark the drawing, while the last two replace the task in the right column —
the step a teacher least expects to happen by accident. A construction whose operand is a
**typed value** rather than an object stays a form, deliberately: a point dividing a
segment in ratio m : n, a point on a line with coefficient t, and points on the surface of
a round solid by angle have nothing on the drawing to point at. The “+ Add an object”
forms remain beside the pointing route as the by-name entry for objects that are hard to
hit.

`objectActions` appends `multiObjectActions(context, [selection])` after the object's
individual actions and before removal actions. This shared list feeds the inspector and
context menu. The inspector groups multi-object actions by mathematical result;
the context menu offers sections and intersections, with the remaining actions available
in the inspector. An inspector for an already selected set uses the same list without
group disclosures.

Pressing a `collect` entry starts an ordinary capture (D-042). `App` keeps only
`collectingActionId` — the id of the action that is waiting — and everything the request
bar shows, its title, its prompt, its “2 of 3” and whether the set is now complete, is
recomputed from that id together with the objects currently chosen (`collectingAction`); a
deletion or an undo underneath a half-finished request therefore cannot leave a stale
sentence on screen. A click on any drawing names the next object, and while the request
waits **the drawings stop offering what cannot answer it**: `wantedOperands` carries the
accepted kinds to all three, the spatial scene turns them into a pick order
(`operandPickOrder` in `ScenePanel`, beside the orders the other captures already use),
and the net and the orthographic drawing ask the one shared rule `chooseFlatObject`
(`src/ui/flatPicking.ts`), which until then had been written out twice. Otherwise a circle
whose contour runs close to the side it touches wins a press aimed at that side, and the
teacher is refused for pointing exactly where they were asked to. A point is the single
exception and takes the press whatever was asked for: it is visibly hit, “a line is required”
beside it is honest, and letting the press fall through would hand it to one of the edges
meeting at that vertex — chosen by nothing anyone can see. `acceptsOperand` then decides
whether what was named fits, and a click on something this step cannot take is answered in
words and changes nothing — at a board a slip of the finger is the ordinary case, and
starting the construction again costs the class's attention. A miss says what is still wanted instead of
clearing the selection, and while a request waits a press on an object the drawing no
longer offers is a miss too (`strayIsMiss` on `setPickOrder`): outside a request the scene
stays silent there, because a poke at a face during “Move point” must not drop the
selection, but a miss costs a waiting request nothing, and silence after a press that
visibly landed on the drawing reads as a fault. While a request runs, a right press names an object too and opens no
context menu: an interactive board has no second button, and the capture must behave the
same for both. The capture is mutually exclusive with the task-slot and statement-reference
captures, and Escape, entering the walkthrough, “Stop selecting” in the request and an
emptied selection all cancel it. When the last object arrives the construction runs as one
history step; when the completed action turns out to be refused after all, the objects stay
chosen and the refusal is said out loud, so the inspector shows the very same sentence
beside the very same disabled button (D-069).

A successful construction records its result in transient `AppState.created`; `App`
selects it so its own actions become available. The marker is excluded from documents and
undo snapshots. The handover does not replace an open add form or figure editor, where
teachers may enter several objects in sequence. Single-object actions opt into this
handover with `reveal: true`; toggles keep the original selection. A section is the
exception among toggles: a round solid's “Construct axial section” and “Construct transverse
section” hand the new section over too, because its own column — the parallel
shift, its vertices, its task — is what the teacher needs next.

`pairTask` is the one semantic rule for direct questions. Two line-like objects become
`angle-lines` with canonical `l1` and `l2`; a point and a face in either order become
`distance-point-plane` with canonical `point` and `plane`. The store action
`set-task-from-selection` applies the result, rebuilds the linked statement through
`createSceneStatement`, and records one undo step. It uses the same task-replacement
confirmation as the ordinary task selector whenever meaningful work would be replaced, and
says “This problem is already set”, disabled, when this very question is already the one on screen.

Two lines are also something to build with, and that is a construction rather than a
question: `src/app/lineIntersections.ts` plans “Construct intersection point” for them, and
the table and the `intersect-lines` reducer both ask it, so the availability, the wording
and the refusals exist once. Naming two lines says everything the construction needs, which
is what makes it work at a board — the alternative is aiming a finger at a place that may be
outside the figure altogether. It covers edge×edge, edge×segment and segment×segment alike,
because `LineSelection` is the same pair of ends in all three cases.

When the lines meet only beyond what is drawn, the entry reads “Extend the lines and construct the
intersection point” and one press switches on the continuation of each line that
needs it and builds the point — the trace-method gesture, and one history step. The
continuation it writes is the rule “Extend the line” writes (`extendedSegment` /
`extendedEdgeStyle` in `src/model/scene.ts`), so a vector still loses its arrowhead when its
line is continued, and there is no second answer to what continuing a line means (D-072). A
line that already reaches the point is left alone, and the wording follows: “Extend the line and
construct…” in the singular, “Extend the lines to the intersection point” when only the
continuation is left to do.

Two lines that cannot meet keep the entry, disabled, and say why in the words
`crossFailureText` already has: “the lines are skew and do not intersect”, “straight lines are
parallel or coincide”, and — as a statement about the platform rather than about the drawing —
“The intersection point could not be expressed exactly” (D-069). Identity is the definition and never
the position (D-039): the same `cross-lines` construction asked for twice reports “This point has
already been constructed: M” in `add-derived-point`'s own words and restores it if it was hidden.

A point standing in that place by some other definition builds nothing either, but that is
not a refused place and is not written as one: the lines do meet, and where they meet is a
point the drawing already has, which is the answer the teacher was after. So the sentence
states it — “The lines intersect at vertex B” for a vertex of the figure, “The lines intersect at
point M” for a construction — with the noun chosen by the same vertex/point
distinction `selectionDescription` uses everywhere else. The two edges of a figure that
share a vertex are the ordinary case of it.

A line in a definition that intersects it with something may also be «through a point,
parallel to a line»: `cross-plane` and `cross-lines` take either the second end `b` or a
direction `along: [S, C]` (exactly one, and the two ends must differ in position), and the
line is then `a + t·(C − S)`. It is a projection along a direction (`cross-plane` against a
face or a section's plane) or the crossing of a parallel with a line (`cross-lines`), and it
is how constructions of a parallel line and of projections along one are written without a
new definition kind (D-039). Such a line is not a drawn one: `lineReach` names no ends for it,
and a `cross-plane` with `along` is never a corner of a section (`ownedCorner`). Two spellings
of the same direction (`SC` and `CS`) are one definition.

The fixed strip below the drawing is contextual in neutral selection mode. A single object
is named by `selectionDescription`, including its grammatical gender, and the next enabled
construction comes from explicit `ObjectAction.nextStep` metadata. The strip never parses a
Russian button label and never reimplements whether a centre, circle, midpoint, axis, or
section exists. Once the first construction becomes active, the next eligible action in the
same ordinary list becomes the hint. For a chosen set the strip names the objects and then
**quotes** the first available button verbatim — “Selected: edge AB and edge BC — in the left
column, “Construct intersection point”” — instead of retelling it in its own words. The
quotation is deliberate: `multiObjectActions` words every such action once, and a second,
lower-case retelling here would be a place for the two to drift apart, leaving a teacher
hunting for a button that says something else. When every entry is refused, the strip says
the first refusal rather than “no shared action available”: the two states look identical
from the strip and mean opposite things, and the commonest refusal is that the construction
is already standing on the drawing. Only a set that fits no action at all gets that
sentence, and it is one line — the combinations that do have an action are named in the
inspector of the set, which has the room for them (`NO_SEVERAL_ACTION_HINT`). Errors, figure
warnings, active tools, unfinished segments, and task/statement/operand capture remain
higher-priority status states. Thus a neutral hint cannot obscure work already
in progress, and entering the walkthrough clears the selection, so a neutral hint never outlives it.

One list of actions per object, computed in `src/app/objectActions.ts` from the scene
alone, feeds both surfaces that offer them. (The sketch page keeps its own small,
parallel version of this pattern in `SketchInspector.tsx` rather than a fourth case here
— see “Sketch” above for why sharing the type would have been the wrong kind of reuse.) The
inspector draws the whole list; the
context menu draws the entries marked for the menu, in the same order and with the same
wording, and adds “Properties...” as the door back into the inspector. A menu item is
therefore derived rather than picked: it is the inspector's own action performed on the
object under the pointer. Each action carries its removal question with it, so “what will
disappear with this” is asked in one voice wherever the deletion was started. An
action that would only switch to the tool already in use is dropped from the menu — the
rule is left with “Move point”, the one entry a menu cannot carry out, because
dragging is a gesture of the pointer. Destructive actions sit last, behind a separator
that keyboard traversal over `[role="menuitem"]` steps past. Measurements, name and
coordinate fields, definition cards, navigation to a related object and the colour palette
are not actions and stay with the surface that shows them: a row of swatches is a choice
among many, a setting over one object rather than a step. Thickness is the other way
round — one press, one visible result, the lesson gesture “this edge” — so it is an
action of every object that has one (edge, segment, circle, round solid), offered by the
menu and by the inspector, while colour is offered only by the inspector. A topology edge
is therefore not actionless even though it cannot be deleted: it has a midpoint
(`PointDef {kind:'midpoint'}`, recognized by definition like every other construction
toggle) and a thickness. The same module names the object for the menu heading through the
existing helpers (`pointName`, `faceName`, `describeCircle`, `bodyWord`), and answers for
the empty background too — undo, fit, isometry, unfold on the scene; the drawing's own fit
on a net or a projection.

“Hide …” / “Show …” is one entry of that list, and `visibilityAction` is exported so
the eye of the object catalogue runs the very same action rather than a similar button
beside the list: one wording, one disabled reason, one dispatch. The empty-background menu
carries its counterpart, “Show all hidden objects”, and only when something is actually
hidden; it stands on every drawing, because hiding can be started from any of them and a
hidden object can no longer be caught with the right button.

One action of the list points away from the object: “View this face” at a face and
“View from this vertex” at a vertex open the “Projection” tab with that face or vertex as
the base of the orthographic drawing. Both halves are ordinary store actions
(`set-center-view`, `set-projection-base`), so this is a dispatch entry and not a workspace
command — the drawing has always been able to stand on a face or a vertex, and only the
list in the projection panel could say which one. The entry stands after everything done
to the object and before the removals. It disappears when it would change nothing: the tab
is already open and the drawing already stands on this very object, which the context
learns from `projectionBase` — the base the workspace resolved, since a stored `null` still
draws some face. A round solid is offered nothing (its bases, “along the axis” and “across the
axis”, are not objects one can click) and neither is an auxiliary point. The base carries
the face in the one traversal the face is named by everywhere (`faceRefsForDisplay`), so
the document never holds a second spelling of the same face; the list of bases marks its
row by `sameProjectionBase` rather than by a matching key, because the traversal of a face
does not change the face.

A face has one more entry after it, “Make this the front face”, which flies the camera to
the way a textbook draws a solid with that face in front: the face's two own axes drawn at
0.94 of their length, the receding ones at half, the face upright and its top and side
neighbours in view (GOST 2.317 rectangular dimetry, `frontViewOffset` in
`src/scene/frontView.ts`; a base, top or bottom, is seen from above and from the side the teacher
already looks from — never from under the floor, so a bottom base is seen through the body). It
is the `turn` effect: it changes no document and leaves no undo step, like a standard view,
and it names the face, so it is neither a dispatch nor a workspace command — only `App` and
`FigurePanel` run it, through `SceneController.turnToFace`. It exists only where the 3D
scene is on screen (`ObjectActionContext.sceneShown`), and the scene ignores it while the
figure is unfolded.

The context menu also has one transient accelerator above that shared list. Every
constructive add/preparation side that is safe to repeat carries explicit `repeatable`
metadata: a semantic kind and a mathematical display label. After such an action is
invoked, `AppState.lastConstruction` remembers only that kind. A menu for another object
recomputes its ordinary `objectActions`, finds the same enabled add side, and places
“Repeat: …” first; the accelerator copies the current action's effect and confirmation.
It therefore never stores target ids, object names, effects, or closures, and geometry and
undo remain single-sourced. Toggle removal sides carry no metadata, so an existing
construction cannot be repeated into a duplicate. Click-location placement, styling,
visibility, view changes, task-field filling, workflow starts, and removal are not
repeatable constructions.

This memory is workspace state: document serialization and `DraftSnapshot` omit it. It
clears on new/import/open/apply document boundaries, while save acknowledgements and
the walkthrough preserve it because the teacher is continuing the same lesson.

A right click selects the object exactly as a left click does, without revealing the
column: under the menu a widened column would cover what was clicked, while an already
open column shows the same object by itself.

Three gestures open that one menu, and one function answers for all of them: `menuTargetAt`
in `src/scene/viewport.ts` runs the pick and returns the object together with the place on
it, so the three ways in cannot drift apart. The right click arrives as `contextmenu`. A
touch that stays put for `LONG_PRESS_MS` (`src/input/gesture.ts`) is the same thing on an
interactive whiteboard, where there is no second button: the press is armed on
`pointerdown` for every pointer but the mouse — a held left button must not start meaning
something else — and it is dropped as soon as the finger travels past the drag threshold of
its own pointer kind, which is exactly where the press turns into a rotation of the scene.
The gesture owns the press it answered: firing it clears `pointerDown`, so the same finger
does not also become a tap, the way `secondaryPointer` keeps a right click from becoming
one, and it raises `suppressNextContextMenu` because the browser answers its own long press
with a `contextmenu` event of its own. A press that landed on a draggable point in
“Move point” never arms at all — `startDrag` has already taken it — and a second finger
on the glass disarms it outright, because two fingers are a pinch. The third way in is
the keyboard: `ContextMenu` and Shift+F10 open the menu of the selected object at the
object, projecting its anchor with `toScreen`, the same projection the vertex picking uses;
with nothing selected, or with the selection off camera, the menu opens at the centre of
the canvas and speaks about the drawing. The keyboard has no click point and passes none,
so its menu has no “here” entries — exactly like the inspector. Escape is one ladder in
`App`, and the open menu is its first rung: it closes and hands the keys back to the canvas
(`SceneController.focusCanvas`, a `tabIndex = -1` canvas that is focusable but not a tab
stop) without also resetting the tool.

However it was opened, the menu stands beside its anchor — the press, or the projected
object for the keyboard — and not over it, because its heading names what lies there
(`placeMenu`, `src/ui/menuPlacement.ts`). It opens right of and below the anchor; upwards,
its bottom edge at the anchor, when it does not fit below; to the left, its right edge at
the anchor, when it does not fit to the right. Each axis is decided on its own, 8 px from
every window edge, and the menu slides along an axis only when neither side of it has room.
`App` measures the menu with its real entries in a layout effect, before it is painted: an
entry that wraps onto a second line changes the height that decides the side.

The menu also acts where the pointer landed. `menuTargetAt` in `src/scene/viewport.ts`
runs a full `pick`, so it hands out the place along with the object as one value —
`ScenePickHit`, a face with the corners the ray met, a round solid, or a line. That place
travels into `ObjectActionContext`, and where it exists the object gains “Place a point here”: a
face, the surface of a round solid, an edge or a segment. The inspector has no
click point and passes none, so it never shows that entry, and its own “Add point on face” — the
parametric face point — stays what it is. The entry dispatches the single
store action `place-point-at`, which builds the point through `pointAtHit`, the one
function every way of clicking goes through: same snapping to `state.faceSnap`, same
naming, same “Point N is already here”. It is deliberately not `pick-face` or
`pick-body-surface`: those belong to the tools and in “Select” give the click to the task
statement instead of building. Being one action, it is also one undo step, and the tool in
hand does not change.

The menu also fills the statement. Above the constructions it lists “Into the statement: First
line (0/2)” — one entry per unfilled field of the current task that this object goes
into, the waiting field first and labelled as waiting. What a field takes and when it is
full are single rules, `slotTakes` and `slotFilled` in `src/solve/types.ts`, beside
`SlotSpec` itself: the reducer reads them for `pick-point`, `pick-segment` and `pick-face`,
and the menu reads the same two to decide which entries exist at all. A solid goes only
where a solid is asked for, a face only where a plane is; a vertex goes into any field of
points, a plane among them, because three points are how a plane field is filled by hand.
An entry then performs the very click it stands for — `set-active-slot` followed by the
object's own picking action, built by `fillSlotActions` in `src/app/slotFill.ts` — so
filling from the menu, from the drawing and from the field's own placeholder in the
statement cannot drift apart, and the jump to the next unfilled field comes with them,
because it lives inside those picking actions. A line hands over both of its ends at once, the way
a click on a segment does. These entries exist in the menu only: the inspector opens beside
the right column, where the same fields already stand with their counters and their chips,
and two lists of one thing on screen at once would leave the teacher guessing which is the
statement.
The place of the click is not part of this: a face fixes a plane by its vertices, so
`pick-face` carries its `FacePickHit` only for the tools that build a point with it.

Construction controls in the inspector are toggles over one identity: a face centre, its
inscribed and circumscribed circles, a point on the face, a circle's centre, the axis of a
cylinder or cone, the poles of a sphere. Identity is the **definition**
(`findPointByDefinition`), never the position (`findPointAt`): a point that happens to stand
in a face's centre is not that centre — different definition, different behaviour under a
resize, different name in the solution — so the button says the spot is taken instead of
deleting someone else's point. The face-point button deliberately lands on a quarter, not
the middle, so it cannot coincide with the centre on a parallelogram and put two different
constructions under one click.

That identity is structural, and `sameDefinition` (`src/model/scene.ts`) sees through the one
thing a definition writes down that its object does not have: an order. A line has no
direction, so the ends of a `midpoint`, a `foot-line` and the line of a `cross-plane` are
compared as a pair; a crossing is of two lines and of neither of them first, so `cross-lines`
is compared as an unordered pair of unordered pairs; a face reaches a definition wound
whichever way the traversal that found it ran, so the plane of a `foot-plane`, a
`reflect-plane` or a `cross-plane` and the face of a centre are compared as the same cycle,
and the vertex list of a `polyhedron-center` as a set. Where the order means something it is
kept: a ratio turns over as a whole («AC, 1 : 3» is «CA, 3 : 1» and not «CA, 1 : 3»), a point
on a line stays a vector equation along the ends it stores, `on-face` keeps the two edges u
and v are measured along, and a reflection is of one point about another and not the reverse.
Numbers stay text and are compared as text, as they are everywhere in the document. Until the
projection was compared as a pair, the platform did not recognize the point it had built
itself: the foot asked for on «CA» was a stranger to the foot standing on «AC», so nothing
offered to remove it and the second attempt reported someone else's point in the way. Nothing
is rewritten in a stored document by this: identity answers a question, and a file that spells
one projection two ways opens with both of its points.
`src/model/definitionIdentity.test.ts` puts the question to every kind of definition, both
ways round, and sweeps the two undirected pairs over every pair of points of the figure.

A transverse section is task preparation rather than a fake persisted polygon. The
`prepare-transverse-section` store action creates three exact `on-body` points at `t=1/2`,
selects the body, fills the section plane, and rebuilds the linked statement as one undo
step. No triangle is drawn as if it were the circular section. A sphere has no distinguished
plane through its vertical direction (D-083) and therefore has no such command.

The inspector answers with exact measurements, not only with styling: `src/model/measures.ts`
returns them for a selected segment, face, circle, or solid from the same exact core the
solvers use (`Rad`, `rootValue`, `rootSumValue`, `measuresOfSolid`, `polygonArea`), keeps π
symbolic, and applies the document scale so a length reads `2√2 cm ≈ 2.8284 cm`. Measurement
belongs to the model layer: a volume formula cannot live in markup.

Those numbers are closed until asked for. The area of a face, the radius and the volume of a
solid are usually the answer of the task on the board, and a click on the figure happens in
front of the class, so `MeasureReveal` in `src/ui/FigurePanel.tsx` puts them behind “Show
dimensions” and the inspector opens with the object's name and its actions instead. The reveal is
neither document nor workspace state: `ObjectInspector` is keyed by the selection, so the next
selected object arrives closed again. A point's coordinates are the exception and stay open —
they are not an answer, and the point editor below prints and edits the same three numbers.

The drawing writes one of those measurements beside the object itself when “Lengths and areas”
is on: the length of the selected segment or edge, the area of the selected face. The switch
is off by default, for the same reason the inspector keeps its numbers closed; turning it on
is the teacher's deliberate act and travels with the document as prepared state (`PresentationState`).
`selectionMeasure` in `src/app/selection.ts` takes the leading measurement of the very call
the inspector makes, and the scene is handed the finished string. There is therefore no
second way to compute or to write a length down, and the label at the line cannot differ
from the row in the column by a character — unit of length and the scale `a` included.

The net and the orthographic drawing label lengths through the same `segmentLength`, and
differ from the scene only in `MeasureForm`. `full` prints the exact value and, when it is
irrational, the approximation behind «≈»: that is the form for the one object the teacher
asked about — the inspector row and the label on the scene. `exact` stops at the exact
value: these two sheets label every edge at once, and «≈ 5,6569» repeated a dozen times
would drown the drawing. The approximation stands alone only where there is no exact
notation at all — a root that does not come out, which over an edge would print as
`√(4+2√2)`. The choice belongs to the drawing and is made at the call site; the value and
its notation are computed once, so one edge cannot be written two ways on two sheets.
The net applies that exact form to drawn surface segments as well. `surfaceSegments` keeps
the stable scene-object id beside every unfolded face copy, and the label layer chooses one
visible copy per id. Thus a seam may show both necessary pieces of one line without printing
its measurement twice; a segment absent from the sheet, including a hidden construction,
cannot acquire a label there. A hidden endpoint remains available only as mapping data so
that hiding a point marker does not propagate to the visible segment (D-055).

The overview's Objects list (`catalogGroups` and `CatalogGroupView` in `FigurePanel.tsx`) groups the
teacher's own objects by kind under foldable headings with counts, initially open: lines, circles,
polyhedra, sections, round solids and auxiliary points, each row with its eye. The figure's own
topology (vertices, edges, faces) folds into a collapsed disclosure “Figure elements” below the
constructions, each group collapsed too — a cube contributes 26 topology rows against a handful of
built ones. “Remove constructed” and “Add construction” belong to the Objects section. Object errors are stated in the row that owns them, and the overview names any
object that failed to build, so editing figure sizes cannot silently break an inscribed
solid out of sight. A figure warning names each problematic vertex and offers to open it;
reporting that D lies inside the hull without a route to D would leave half the diagnosis
to the teacher.

Selection is shared by the WebGL scene, net, and orthographic drawing. Each renderer maps
its local hit result to the same semantic selection and renders the same selected object.
Right-click is a desktop accelerator only: every destructive or constructive action from
the context menu also exists as a visible inspector control for touch and interactive
boards. Its object-specific commands include starting a segment, entering point movement,
face construction, edge emphasis, and safe deletion. Destructive
commands call the same dependency analysis and confirmation modal as the inspector.
Opening the menu does not replace the inspected object. Properties remain the ordinary
left-click action and are not duplicated in the accelerator.
An empty-canvas command carries its drawing source. The 3D scene owns fit and isometric
camera reset, while the net and orthographic drawing each own only their local fit action.
Face-circle controls are semantic toggles keyed by the canonical
circle id, so an existing construction is offered as removal rather than duplicate
creation. Task and statement capture take precedence over ordinary selection and use one
request in the status strip under the drawings: it replaces the strip's hint, so it never
covers a vertex the teacher has to pick and never moves the canvas under the aiming hand. Each capture mode supplies its own pick order, so
an unrelated circle or round solid cannot intercept a requested point, line, or plane.

Hovering a catalogue row and focusing a statement reference highlight the same semantic
object in the `focus` colour on every visible drawing. The 3D scene and orthographic
drawing receive semantic cues, including round-solid body cues; the net receives explicit
point, line, face, figure, and body focus data beside its selected and hovered states.
Hover never opens or changes anything, and the list drops the highlight when it leaves the
screen, because a `pointerleave` on a removed row never arrives.

Escape is one ladder, one step per press: it first cancels what the user started — statement
reference capture, an unfinished segment, a point drag (cancelled inside the scene, where the
gesture lives), a task-data slot waiting for a pick — and only when there is nothing to cancel
does it return the workspace to rest: `select` mode, no selection, the column at its overview.
Inside a text field Escape belongs to the field.

A click that lands on nothing takes the selection off. The viewport answers it with
`onPickNothing`, raised only when a second pick over every kind — point, segment, circle,
body, face — also misses: the current tool narrows the pick order (in “Move point” it
holds points alone), and a poke at a face must not read as empty space. The miss cancels
nothing that was started: a waiting task field, an unfinished segment and statement
reference capture each have their own Escape rung and their own visible stop button.

Delete and Backspace remove the selected object. The key decides nothing about what
disappears: it takes the object's `danger` action out of `objectActions` — the very entry
the inspector's red button and the menu's last item run — so the question about
dependencies is asked in the same words from all three. An object without such an action —
a face, an edge of the polyhedron — is simply not deleted by any of them. Which presses
belong to the drawing at all is one question, `keyBelongsElsewhere` in `App`: a text field
or the contenteditable statement editor, an open modal (`[aria-modal="true"]`), an open
object menu, a point drag in progress. Every drawing key asks it, so none of them grows a
list of exceptions of its own.

What has just gone is said under the drawing, where it went. `state.message` carries an
`AppMessage { text, undo? }`, and the removing reducers set `undo` — there is one message
channel, not two, and the flag is what tells a change one undo step takes back from an
ordinary notice. A notice goes to the toast in the top bar; a message with `undo` takes
over `.center-status` and stands beside an “Undo” button, because an interactive board
has no Ctrl+Z and the top-bar undo is far from the object that vanished. The wording is the
reducer's, so the notice is the same whether the deletion started in the menu, in the
inspector or from the key, and it names the object (“M point removed”, “Cone removed”)
together with whatever went with it. The message is workspace state: `DraftSnapshot` holds
mathematics only, so the line never enters the document, the undo history, or autosave, and
it expires on the timer every message already had.

Keys `1`–`4` are the rail's tools on the figure page (`1`–`9` on “Sketch”, where “Pan”
takes `1` and everything after it moved down one) and `F` fits the figure. The order comes
from the rail itself (`toolOrderFor` in `src/ui/ToolRail.tsx`), so rearranging the buttons
rearranges the keys and the two cannot drift; a button's tooltip names its key by that same
order, not by its place in a filtered rail, so a filtered rail could never renumber it. Keys are read
by physical position (`event.code`), which leaves the Russian layout alone, and each tooltip
names its key so it is learnt in passing. The keys work in the solution walkthrough exactly
as outside it, “fit” included. Space is deliberately bound to
nothing at all: it belongs to whichever button holds focus, and taking it away would break
keyboard navigation.

Waiting for task data is started by the user, never by the app: opening a document, reloading
the page, “New problem” and rebuilding the figure all leave `activeSlot` null. Otherwise the
platform greets a teacher with a mode nobody asked for, in which a click on the drawing lands
in the statement instead of selecting an object.

Camera navigation is explicit on the canvas (`+`, `−`, and fit). Unfolding stays in the
tool rail behind a divider: it changes the figure rather than the camera.

Entering the solution walkthrough (D-099) returns the workspace to a neutral state: the tool
becomes “Select”, a pending construction is settled, the statement pick, a request over several
objects, the armed task-data slot, an open object menu and the selection are cancelled — none of
them can be answered by a click that is about to mean something else — and the construction column
folds to its stub. Nothing is refused afterwards: the whole rail, the inspector and the context
menus work as outside the walkthrough, and the move of a point while the answer is followed
(D-024, «Solution steps») is an ordinary edit that keeps the answer. Selecting another
explanation is an explicit lesson-navigation action: it saves the selected method code and hides
the answer and steps without changing the question or camera.

The net's zoom, fit and length switch share one wrapping control group, so opposing
floating rows cannot overlap when an open compact Actions panel reduces drawing height.
Task guidance uses the actual open/collapsed panel state. A closed wide column is reached
through its visible Task stub; a drawer is reached through the Problem ribbon
button. Only an exposed wide column is called the right column. The same destination
contract serves “Solution walkthrough”, method availability and solution disclosure. The
status strip spans the drawing and tool-rail columns, retaining the same fixed height
during dragging. This gives narrow-screen guidance room without taking
more drawing height. Longer notices can be scrolled by touch or keyboard instead of being
silently clamped. The “View” list portals within the app, above drawers and below
modal confirmations. It is positioned below its trigger in the centre header (`Popover`'s
`placement: 'below'`; the default `'above'` is for a trigger in a strip under the drawing) inside the
current workspace bounds, and longer content scrolls there. Pointer dismissal recognizes both the trigger
and the portaled panel; Escape closes it and restores trigger focus. The portal remains
inside the app so guided target discovery and theme inheritance continue to work.

A contextual Start segment here action records transient single-action ownership. Finishing
or cancelling it returns to Select, whereas a deliberately selected persistent Draw tool
continues to own subsequent clicks: a segment begun with the rail's tool and then cancelled
leaves that tool active, by design, while one begun from a point's menu hands the tool back to
Select. This ownership never enters documents, and replacing
the document or abandoning the construction clears it with the pending endpoint.

The status strip under the drawing says what is wanted next, and its prompts follow the
visible entry: a task that is ready points at “Solution walkthrough” in the “Problem” column
(or the panel of that name on a compact shell), a solved one says that the steps and the answer
are in the walkthrough, and while the card is on screen the strip says which step the class
is at. With the card folded the strip carries the step remote, and the answer is written in the
strip when it is shown. There is no branch for a stale answer, because a shown answer is never
stale: the edit that makes one stale takes it down in the same step (`solved` and
`solutionStale` below). A walkthrough that was left with something built shows its offer there
(see «The solution walkthrough»).
The header is document-centered (`src/ui/Topbar.tsx`): Library is navigation;
the editable title, Save and work state form the current-document group; global Undo/Redo follow in the same visual and keyboard
order; Share, Help and “More ▾” sit on the right.
At wide desktop widths this is one row. At notebook widths navigation and the document
occupy the first row, with history left and the right-hand commands on the second.
Targets are at least 40 px on desktop and 48 px with a coarse pointer. Save keeps its label
and position: meaningful work awaiting an explicit save gets the accent, and a confirmed
current named save is neutral. No other global command inherits that accent.

“More ▾” is one disclosure at every width (a disclosure with `aria-expanded` and a panel, not an
ARIA menu, because it holds a select and a segmented control next to the buttons). It lists
“New problem”, “Open file…”, “Save to file…” (the export window), “Account and cloud” (hidden when the build has
no cloud; its second line says whether anyone is signed in), “Full screen” (the Fullscreen API on
the page element, `src/ui/fullscreen.ts`; absent where `document.fullscreenEnabled` is false) and
the “Settings of this device” group: the interface language and the theme. Both are device
preferences, so they sit together and take effect at once; the language change keeps its
confirmation when temporary annotations would be lost.

At widths up to 600 px, or up to 1000 px with a coarse pointer, the title and work state stay visible, followed by Library
and “More ▾”, whose panel then also carries Save, Share, Undo/Redo and Help as ordinary buttons,
reachable with Tab and touch. Escape closes it and restores focus; outside
interaction/focus departure closes it. Modal commands first focus the persistent disclosure
trigger so modal focus restoration has a live destination. Crossing the breakpoint resets
the disclosure and restores header focus if a replaced control held it. The same compact layout preserves drawing space on a narrow interactive board while wider
boards and desktop windows keep direct actions. It does not change the editor's interaction model. Storage/cloud errors use a separate wrapping row with complete explanation
and recovery actions; no actionable text is clamped or hidden. The header reports its measured height through a
CSS variable so transient document notices appear below it instead of covering the work state. The visible product name
remains in the construction overview and the header retains an accessible `h1`.

## Checks: properties over examples

Geometry and clicks are checked by sweeping a parameter, not by a well-chosen example.
`src/geometry/invariants.test.ts` holds two drawing properties and two click properties:
over a grid of viewing directions, a sphere's drawn equator is always shown at least half
visible, the silhouette exists and remains solid, and the body always keeps a visible
boundary; over a grid of surface points, a click yields a point on the surface itself, its
exact coordinates read back correctly, and a repeat click on an already-placed point does
not move it. The defects this catches live in a continuous parameter (the viewing angle) and
in a range of values (any point on the surface) — a single example does not show them, and
all three described here were found by hand, not by a test.

The answers a solver prints are swept the same way, and the sweep stands outside the task
book (`src/solve/printedAnswers.test.ts`). Nine figures carry auxiliary points of the kinds
the machinery treats specially — a midpoint, a point dividing a segment 1 : 2 — and each
kind of task is asked of the product of its slots over all their points. One pass yields
two properties: the methods answer one configuration identically wherever more than one of
them answers it at all, and what each of them prints matches the number the coordinates
give under plain float vector algebra written in the test itself. Neither replaces the
other — two methods can agree and both be wrong, and a method that refuses where another
answers is invisible to the arithmetic of the one that did. The number is read back out of
`answerTex`, because a correct value formatted into a wrong line is exactly as wrong to the
class, and an answer the reader cannot parse fails the sweep instead of slipping out of it.
The configuration space of the larger figures is bigger than a minute of test time, so a
cap applies; it is spread over the whole space by a fixed seed rather than taken as the
first N of a lexicographic list, which would keep every tuple that starts at `A` and never
ask about the far vertices at all. Both defects the sweep was built from were of exactly
that kind — the three-perpendiculars branch answering `φ = 90°` for a cube's `AA₁` and
`AB₁`, and a distance between two parallel side faces of a hexagonal prism measured along
its long diagonal.

The same holds for states. `e2e/board.spec.ts` checks the whole workspace at the moment it
is seen for the first time and after a reload: the `select` tool, no waiting for task data,
the column in overview, the answer not shown. A test of an individual function never sees
this: it "starts with the words \"first select a task type\"" — that is, it already begins
from a state it built for itself.

## Text and readability

Text color is assigned by its role, not by a shade of gray. `--text` is primary,
`--text-secondary` is a meaningful secondary role (hints, counters, statuses, values),
`--text-decorative` is a label that explains nothing (capitalized section headers,
chevrons), `--text-disabled` is a disabled element.

The requirement for the first three is measurable: WCAG contrast no lower than 4.5:1 — for
the decorative role on the panels where it is actually used, for the others on every
background the platform has. This is checked by the `src/ui/contrast.test.ts` test against
`styles.css` itself, including a ban on bringing back the former weak token.

Font size is set by the `--fs-body / --fs-secondary / --fs-caption / --fs-micro` scale.
Instructional text is never smaller than `--fs-secondary`: it is read from a classroom
distance. `--fs-caption` remains for dense tables and numeric cells whose meaning is carried
by the column, `--fs-micro` only for capitalized section headers. With a coarse pointer, the
whole scale grows. Construction notices use `--fs-body + 2px` with a bounded width and
wrapping; capture prompts, drawing status and field errors use `--fs-body`. Field labels,
task summaries and task-field hints use at least `--fs-secondary`, including on touch boards.

A disabled state is a style, not transparency: on a projector, a semi-transparent button
turns into a smudge, and telling a working control from a non-working one is still
necessary.

### Theme

“More” → “Settings of this device” → “Theme” in the top bar offers a light and a dark interface, the whole application at
once — the panels, the 3D scene, the net and orthographic drawings, the sketch, the notes
over the scene, the guided lesson and help. It is a device preference like the camera, not
lesson preparation (D-016): it is read from and written to `localStorage` in
`src/app/theme.ts`, never enters the document, `DraftSnapshot`, or undo history, and stays a
fixed pair of themes rather than an open choice of arbitrary colors, to keep the same
bounded testing surface as the rest of the platform's colors.

Without a stored choice the theme is light, whatever the operating system prefers. The
platform is shown to a class first of all, and a projector cannot draw black: room light
lifts a dark canvas to grey and takes the contrast with it. Following the system scheme
would carry a teacher's dark desktop onto the classroom projector without the teacher ever
choosing it.

A theme switch does two things at once, from the same `Theme` value: `document.documentElement.dataset.theme`
selects the CSS token set, and `setPaletteTheme` in `src/scene/palette.ts` repaints the
*same* `PALETTE` object in place — the scene and the flat drawings read `PALETTE.xxx` fresh
at every rebuild rather than caching it at import, and `App`'s one `figure` memo (the single
place a colour name becomes a number, feeding all three drawings) lists the theme among its
dependencies, so a switch reaches every drawing through the same recomputation any other
recolouring goes through. The solution cues ride on the same rebuild: the viewport redraws
them when it sees a new cue palette, and the projection's cue overlay lists the theme too.

Every colour a component shows is a token. The numbers live only in `:root` and
`:root[data-theme='dark']` blocks — the shared set at the top of `styles.css`, and the
local sets a self-contained part keeps beside its rules (the sketch's pencil palette, the
teacher's chalk in `sceneInk.css`, the guided lesson's marks in `practice.css`, the
introduction's drawing in `introDrawing.css`). A component rule names colours only through
`var(--…)`; `src/ui/themeTokens.test.ts` fails on a colour literal anywhere else, on a dark
token the light set lacks, and on a variable no stylesheet or component defines. That rule
exists because the dark theme first shipped with a dozen components still painting light
literals that no token check could see.

What changes with the theme and what does not:

- The structure — page, panels, borders, text, the canvas, the figure's faces, edges and
  vertices, the grid — is inverted in lightness.
- The step cue colours (`PALETTE.cue`, `--cue-*`) have a dark set of their own. The light
  blue and violet sit at 3.1–3.4:1 against the dark canvas, and a deuteranope cannot tell
  that pair apart by hue at all; the dark set separates them by lightness (a deeper blue for
  the first object, a light lavender for the second). The axis triad is muted on the dark
  canvas, so a light red X axis does not stand on top of the answer's colour. Segment
  colours a teacher chooses follow the cue colours; the neutral one (“grey”, stored as
  `dark`) is near-black on the light canvas and light grey on the dark one.
- The bright signal colours — `drawn`, selection, hover, the practice halo, the draggable
  halo — are the same numbers on both themes: they clear 4.5:1 on the dark canvas as they are.
- On a solid accent fill the dark theme writes dark text (`--on-accent`), since its accent
  is light, and a hovered accent brightens rather than darkens.

`src/ui/contrast.test.ts` runs one WCAG sweep over both token sets — text on every surface
and state fill, labels on their translucent veil over the canvas, controls floating over a
drawing, the sketch's ink on its paper — and `e2e/theme.spec.ts` measures every visible
piece of text against what is really behind it on the main screens of both themes, which
catches a token laid on the wrong surface as well. `src/scene/palette.test.ts` holds the
line colours to 3:1 on the light canvas and 4.5:1 on the dark one and keeps each theme's `background` equal to its
`--scene-surface`; `statementAccent.test.ts` keeps each theme's `--cue-*` equal to its
`PALETTE.cue`.

### The size of the drawing

The drawing has a size of its own, prepared with the lesson and saved with it:
“normal”, “larger”, “large” under “View ▾” → “Labels” → “Size”. It answers
one complaint — on a classroom projector a vertex name is about a centimetre tall, which
the third row reads and the last one does not — so it is one control rather than three,
and it multiplies everything that is read at a distance: label text, the screen-space
offsets that keep a label clear of its own marker, point markers, line widths and
arrowheads. Enlarging only the letters would leave them standing over hairlines.

The factors live in `LABEL_SCALE_STEPS` (`src/scene/view.ts`) and nowhere else: 1.12, 1.6
and 2 relative to the renderers' base sizes. Even the normal step enlarges that base. The scene
multiplies every `linewidth` by the step in one place, inside `fatLine`/`fatSegments`, so
a bold line stays exactly as much bolder than a plain one as it was designed to be; a
point marker and the sphere that takes a click at it grow together, so an enlarged dot
still answers where it is drawn. The net and the orthographic drawing each derive
everything readable from a single size and scale that one. The stylesheet receives the
step as `--scene-label-scale` on the label host and `--flat-line` on each flat `<svg>`,
so one declaration carries it instead of a rule per label variant, and the ratios between
a vertex name, an axis letter and a step cue stay where they were. The enlarged steps
also make the chip behind a label less transparent: a larger translucent block reads
worse, not better.

The step is never applied on its own. Entering the walkthrough enlarges nothing — the
teacher prepared one drawing, and the class must not be shown another. The control lives
in the “View” list, which the walkthrough keeps reachable, so the size is fixed in the
classroom where the problem appears without leaving the lesson. The walkthrough card reads
the same step: its custom property `--walkthrough-scale` is the chosen factor over the
default one, so the text of the step in focus grows with the drawings.

### The name of a point

A point carries one name and is written in three notations, and the rule for all three
lives in `src/math/format.ts` — next to each other so they cannot drift apart.

The stored name is ASCII: `A1`, `P10`. It is an identifier and stays ASCII everywhere it
behaves like one — in the document, in point ids, in a share link, in the name field of
the figure editor, and in every parse, comparison, ordering and search. The name field is
typed into, so its own value and its own label are ASCII too; a label announcing `A₁` over
a box holding `A1` would name a different vertex. The traversal a face is named by is
chosen over stored names for the same reason (`storedPointName`): a collator sorts `₁` by
rules of its own, and “Face AA₁B₁B” must not be findable in the catalogue under another
name.

Everything a person reads shows the index as a subscript — `displayName`, `A1` → `A₁` —
because that is how a teacher writes it on the board. One funnel carries most of it:
`pointName` returns the display form, so every Russian phrase the model builds about a
point (`edgeName`, `faceName`, `describeBody`, `describeDefinition`) is already written
that way, and so are the inspector, the context menu, the status strip, the catalogue and
the object actions built on top. The drawings share a second funnel: the names in
`RenderFigure` are translated once in `App`, and the 3D labels, the net marks and the
orthographic marks are all built from that list.

Inside a KaTeX formula a Unicode subscript is not an index but a letter of its own, set at
full height, so a formula takes `escapeName` (`A1` → `A_{1}`) instead. Where one name is
read in both places at once — the vertices of a section, named in a step line and labelled
on the drawing — both forms are produced from one name by `labelPolygon`
(`src/solve/helpers.ts`), which the coordinate and the geometric argument both call, so
neither the two forms nor the two arguments can part ways.

Search reads a name back with `plainName`: the catalogue matches over whole sentences, and
a teacher types the query as «A1» whatever the row shows.

### The sign of an exact number

A negative value is written with the minus in front of the fraction bar — «−⅓», the way a
school answer writes it. `\dfrac{-1}{3}` is the division of −1 by 3, an unfinished
calculation rather than the number the step arrived at, and the answer to the obtuse
dihedral angle of an octahedron is read aloud as «arccos of minus one third». `radToTex`
(`src/math/format.ts`) therefore takes the sign out of the numerator, and `rootSumValue`
does the same for a multiple it cannot flatten into a single `Rad`. The sign may only
leave the numerator when every summand carries it: −1 + √3 is not −(1 + √3), so a
numerator of mixed signs keeps them where they are. Without a bar there is nothing to move
the minus in front of, and `-3-\sqrt{3}` already reads as the number it is.

A minus in front binds looser than a product or a power, so the same value needs brackets
wherever it stands as a factor, a subtrahend or a power base: `a\cdot-\dfrac13` is no
longer a formula. That is what `valueInContextTex` is for, and it already groups by the
sign of the exact value rather than by the shape of the printed string, so the two rules
cannot disagree. `src/math/precedence.test.ts` sweeps a grid of numerators, denominators
and radicands rather than confirming a chosen example, and evaluates every printed record
back through KaTeX (`printedArithmetic`) to check that the notation still denotes the
number it was built from.

## Layout

Layout is split into two independent axes; mixing them in one media query is not allowed —
that is exactly why the former single threshold used to change the number of columns, page
scrolling, and the center split all at once.

**The center split** is resolved by a container query on the canvas width inside the center
column, not the window and not the whole column: a collapsed side column changes the
available width at the same window size, and the tool rail permanently takes 96 px away from
the column, which has nothing to do with the question "do two drawings fit side by side."
The rail's width is set by the tool label's longest word: there is nowhere to wrap a label
mid-word — hyphenation gives “Un-fold” — so the word must fit on one line whole. The two
drawings stand side by side as long as each has enough for the measured minimum (390 px),
otherwise they stack; at phone width, the 3D figure yields its place to whichever flat
drawing is selected, while the saved “figure alongside” setting is unchanged
and the figure returns on its own on a wide screen.
If the selected companion drawing cannot exist, it is removed from the flex split while
the exact refusal is overlaid on the full-size 3D scene. Unsupported content must explain
itself, but it must not consume half of the workspace with an empty panel.

**What sits above the drawing** obeys one layer scale, recorded in `--z-*` variables on
`:root`. Vertex labels are a layer, not a number: their relative order is set by the scene
renderer itself, which writes a `z-index` on every label by its distance to the camera, and
without a stacking context of its own for the layer, these numbers leak out — on a figure
with a dozen vertices, labels would cover floating buttons and popup lists. The label layer
sits above the canvas and below everything a hand can reach for.

**The drawing's strip beside a drawer.** An overlay drawer comes over the canvas on a
narrow screen. The area it eats into is recorded in the
`--drawer-left-inset` and `--drawer-right-inset` variables on the workspace: both the corner
button groups and the capture strip use them, centered not on the whole column but on
whatever remains visible. Otherwise a button like “Stop selecting”
exists but has nothing to press it with. The drawing's header strip takes the right inset as
padding and lays itself out in what is left: when the tabs and the “Annotations” and “View”
buttons do not fit side by side, the buttons wrap to a second line instead of being shifted
over the tabs. The two insets are registered as lengths
(`@property`), so script reads them computed, in pixels, and the fit of a flat drawing and
the aim of a camera flight take them from the same place (`src/ui/drawerCover.ts`) — each only
the part of an inset that reaches its own canvas, since a flat drawing beside the figure
starts halfway across the centre. The capture strip itself takes no presses, as the
other canvas overlays do not: it hangs over the drawing while asking for an object *on* the
drawing, and the top edge of a box lands exactly under it — a swallowed press at a board
means the object cannot be reached at all. Standing the strip in the layout instead is not
the answer either: appearing, it would shift the drawing under the hand that is aiming at
it. Only “Stop selecting” inside the strip answers a press.

**The width of “Problem”.** A strip on the panel's inner edge (`PanelResizeHandle`, an
ARIA `separator`) changes the panel's width, in the column beside the drawing and in the
drawer alike. The width is a device preference like the theme
(`src/app/panelWidth.ts`): it lives in `localStorage` under one key per shape, never in the
document, the history or a link. The two shapes remember separately because they trade
different things: the column takes room from the drawing, the drawer covers it, and a width
chosen on a wide monitor would otherwise carry into a narrow window on the same machine. Both
sit between 360 px and 720 px; the column also leaves the drawing at least 480 px beside the
left column, a drawer leaves it 40 % of the window, and the default width is always inside the
range. The limits are applied where the width is read, so a window that shrinks and grows back
returns the panel to the stored choice. The workspace's `--task-width` (inline, only for a
stored choice) feeds `--col-right` and `--task-drawer-width`, and the right drawer inset is
computed from the latter, so the corner controls, the flat drawings and the camera cover all
see the new width from the same two numbers. A drag moves only that variable and commits once at
the end; the handle is under 760 px not offered (the drawer is 92 % of the window), and is not
mounted while the panel is closed, while the walkthrough's card stands in its place or in the guided lesson. Its press area is
`--target` wide, 160 px tall strip centred on the edge, reaching 10 px into the panel: a
full-height strip would take the presses of the drawing's corner buttons. After a commit the
scene follows the rule for drawers: a drawer's width is part of the `drawers` key (an
untouched automatic frame is fitted again by `refitToDrawers`), a column's width is a
`panelWidth` change that makes one `refitToLayout`; a camera the teacher has moved is not
touched.

**Fitting a flat drawing** (“fit” on the net and the orthographic drawing) is computed
in screen points, not as a fraction of the drawing's size: floating button groups of fixed
screen size take up room, and the labels of the outermost vertices extend past the geometry
itself. `useFlatView` fits everything drawn, together with its labels, into the canvas,
leaving room for the buttons only when the drawing actually runs into them. Beside an open
overlay drawer «the canvas» is the strip the drawer leaves: the fit takes the covered width
from `drawerCover` and centres the drawing in the rest, so opening a step's plane in
an overlay drawer does not put half its triangle under the task column. The canvas box does not
change when a drawer opens or closes, so that alone refits no flat drawing; the scene's camera
follows the drawers by the rule below; the next fit — “fit”, a new drawing, a resize — takes the
drawers as they are, and so
does the scene's own fit (“fit” and the opening frame of a task).

Two things about this fitting are about position, not size, and both are mandatory.

The middle of the canvas is the middle of the drawing, and the frame's center is taken from
the geometry, not from the area measured together with the labels. Labels around the
geometry are asymmetric («A(A₁)» stretches to the right of its vertex), and a frame centered
on them would shift the drawing by the width of a label: a click at the center of the canvas
would stop landing in the narrow "face center" snap and would fall into a quarter snap
instead. Labels and buttons remain a size constraint — the frame grows until it fits them
whole, and room for the buttons is set aside on both sides at once, so the safe area does
not drift away from the middle of the canvas.

Measuring the drawing is done once per drawing, at a frame known in advance. `<text>`'s
`getBBox` is not scale-invariant — glyph outlines come from the device's own raster, and the
same text at a different zoom measures slightly differently, whereas geometry measures
identically bit for bit. Measuring again on every fit would mean “fit” on an unchanged
drawing gives a slightly different frame each time.

**The shell** is resolved by the window. Column widths are set by variables rather than a
separate layout for every combination of collapsed columns. Below 1400 px, the center stays
in place and is seen first, and the side columns become mutually exclusive slide-out
panels: they slide past the edge but remain in the tree — their scroll position and
mounted WebGL-context scene stay alive. A closed column is `inert`, so what nobody can see
cannot be tabbed to, pressed or read out either; on a wide screen the same attribute stands
on a column that is already `display: none` behind its stub. Focus that stood inside a
column as it closed moves in the same commit to the control that brings it back — its
button in the tab strip, or the stub on a wide screen — instead of dropping to the page, and
a stub pressed from the keyboard hands focus to the “Hide” of the column that replaced it. A
path that opens a column and focuses something inside it in one update keeps working,
because React removes the attribute before any effect of that commit runs; a focus
scheduled for later has to wait for the commit that opens the column, as the sketch
relation picker does when it reopens the drawer and returns focus to its trigger. A tab
strip opens the drawers, and a drawer sits under it without covering its own button. The
tab names the task drawer and closes it, so the drawer has no title row of its own: its
“Hide” stays in the tree as the first keyboard stop inside it and shows in the corner only
while it has focus (a wide screen, which has no tab strip, keeps the row). Its
lower edge ends above the fixed status strip, using the same `--center-status-height` as
that strip. While the task drawer is open, a flat drawing paired with the figure takes the
whole centre (the figure is hidden until the drawer closes) and fits
itself to the strip the drawer leaves. From 760 px, both drawers start below the full-width
drawing header. Its measured bottom relative to the workspace includes the current tab
strip, borders and any practice guide; opening or widening a drawer never reflows that
header. Below 760 px, the phone's full overlay policy remains. A scroller says that it scrolls: the drawers, the
help article and the task book fade their text at the edge that has more
(scroll-driven, in CSS only). The compact shell
therefore preserves complete guidance and unique warnings below either drawer. Only the
overlay changes height: the canvas bounds and camera do not change.

**The vertical drawing layout** reserves height for exactly two fixed strips. Everything
else belongs in the side rail or overlays the canvas. Appearing content must not resize
the canvas during an interaction because a camera refit would move the point under the
pointer.

The vertical rail is the same in every state of the workspace, the solution walkthrough included:
every tool of the page stays, in the same place, and the sketch page keeps its own set. Every
icon is accompanied by a label: an interactive whiteboard has no hover tooltip that could
name a non-obvious pictogram.

The centre header combines the “Figure | Net | Projection | Sketch” tabs with, on the right,
“Annotations” and “View ▾” (`src/ui/ViewMenu.tsx`); both appear whenever the 3D scene is visible
(“Annotations” not in the guided lesson), and “figure alongside” appears
for a companion drawing only when the document has a figure to place beside it. “Annotations”
starts note editing over the drawing and turns into “To the figure” while it lasts; “Hide/Show
annotations” stays on the drawing itself. From a
centre-container width of 840 px the selected tab visually continues into the drawing
surface; in a narrower column it remains an ordinary tab because the strip may wrap.
“View” lists the camera views (five viewpoints and “fit”, commands without a selected state), the four
quick looks, the label switches with the size of the drawing, and behind “More settings” the rarely
changed switches (parallel projection, hidden lines, fill, axes, grid, two-tap steps).
The bottom strip carries only the current mode, exactly the next action, the capture bar,
undo notices and, with the walkthrough collapsed, the step remote. The “View” portal preserves a logical keyboard route:
keyboard activation focuses the first enabled, visible control, skipping hidden, disabled
and inert targets. Changes to those controls revalidate focus while it belongs to the
open panel, including a browser blur caused by hiding or disabling its current command.
The container is a fallback when none are available. Shift-Tab from
the first control closes the panel and returns to its trigger; Tab after the final control
closes it and resumes the document's native order after that trigger. Escape returns to
the trigger. Pointer opening leaves focus alone, and the next forward Tab from the trigger
enters the settings. An outside pointer or focus move dismisses the panel without stealing
focus. This is a non-modal disclosure, not a focus trap.  Snapping, the drag direction, the second endpoint's
coordinates, and expansion sit as overlays above the canvas and therefore do not change its
size.

The strip also carries the way back from a loss — “Undo” beside a removal notice,
“Reset” beside a broken or warned figure — in every state of the workspace: they dispatch an
undo over the document, and an interactive whiteboard has no Ctrl+Z, so the button
stands where the loss is reported. Beside a broken figure the button takes back the whole
editing session of the vertices (`undo-figure-edits`): the run of steps up to the present that
moved vertex coordinates and nothing else, not the last number typed; a redo puts them back
in one press. The return to the start of the walkthrough reports itself the
same way, with “Undo” beside the notice, which stays until the next change of the document or
until the walkthrough is left rather than for a few seconds.

### The solution walkthrough

“Solution walkthrough” (D-099) turns the workspace into the walkthrough layout: a card beside
the drawing carries the statement and the steps, and nothing is read-only. The state is
`AppState.walkthrough` (`'card' | 'collapsed' | null`) and `AppState.lessonCheckpoint`; both are
transient like `revealed`, and every replaced document ends them.

**Entering and leaving.** The press in the problem column is disabled with its reason while the
data are incomplete, a blocked surface refuses the task or the chosen method does not fit
(`TaskPanel`, `src/app/taskReadiness.ts`). `App.openWalkthrough` computes the solution through the
cache the render reads (`explanation(explanationKey, solveFn, true, false)`); a refusal is dispatched
as `solve` and shown in the problem column, an accepted solution is entered by `enter-walkthrough`
(which composes `set-mode` “Select”, a cleared task field and, when nothing is solved,
`solve`) and records the checkpoint. The workspace cancels what is half done, folds the
construction column to its stub (remembering whether it was open) and puts the problem column
away. Leaving (“Back to the problem”, a replaced document, a crash recovery) restores both
columns — the construction column as it was before on a wide shell — and keeps the tool, the
solution and its progress. Escape does not leave it. The solution is visible only inside the
walkthrough: outside it no drawing (scene, net, projection) carries a step or answer cue and no
statement token wears an accent (`App` derives every cue from the solution only while `walkthrough`
is set); entering again draws the step reached. The step in focus is read once, by `stepProgress`,
for the card, the strip, the step remote and the caption. While `walkthrough` is set and nothing is
solved, an effect prepares the explanation again when the selected method is available.

**Layout.** `workspace--walkthrough` is a grid: above 1400 px the construction column (or its
stub), the drawing (`3fr`) and the card (`2fr`); up to 1400 px the “Panels” row on top (only
“Construction” while walking) and the drawing and the card side by side, with the construction
drawer still coming over the drawing; up to 760 px the card is under the drawing and has three fifths of the height, and the
construction drawer ends above the drawing's strip of guidance instead of covering it. The problem column
stays mounted and inert behind the card (`display: none`, so it leaves no active area), and
the width handle is not mounted. Collapsed, the card is not mounted and the drawing takes the
whole width; the strip carries `StepRemote` — “‹ Step back”, “step N of M”, the next step,
“Show/Hide answer”, “Unfold the walkthrough” and “Back to the problem” — and a caption over the
drawing names the step in focus (`StepCaption`, a layer with `pointer-events: none`, above the
bottom overlay row and clear of the top corners). The shown answer is written in the strip then.
The remote presses the actions of the card's row and keeps no state of its own; `stepProgress`
(`src/ui/stepProgress.ts`) says what the next press is called for both. “Show all steps” and
“Collapse steps” are on the card only, since one press of either rewrites the whole solution in
front of the class. The canvas changes width on entering, folding and leaving, and a drawer's
cover does not change (there is none), so the workspace passes `layout={state.walkthrough ?? 'full'}`
to the scene, and a change makes one `refitToLayout`: an untouched automatic frame
(`AutoFrame.isAutomatic`) is fitted once to the new canvas, measured at that moment; a camera the
teacher has moved, a folded figure and a point in a drag are left alone. Revealing and stepping
move no camera; a step's own cues and views (“View …”, “Show in a plane”, D-060) still drive the
scene and are offered on the card. During a drag the card and the remote keep the solution they
had (`readSolution`): the explanation hides for the drag, the words around the drawing do not.

**The card** (`WalkthroughCard`, `src/ui/Walkthrough.tsx`): a head (“Full screen” where the
browser has the API, “Fold”, “Back to the problem”), a scrolling area, the lesson-changes row and
a navigation that does not scroll away. The scrolling area holds the statement (with the hover
links to the drawing), the question and the solver's warnings, the method line (`MethodChooser`),
the revealed steps as rows (`button.step`, `aria-pressed` for the active one, `aria-current` for
the step in focus), the step in focus written out below its row — its formulas and note, the
closed stage “Calculation is still hidden” of “Reveal steps in two taps”, and “View …” and
“Show in a plane” — “Steps to go”, the final drawing and its legend, and “Update answer as you
edit”; the answer stands in a band of its own under the scrolling area, so it is never below the fold. The step in focus is `activeStepId` when it names an open step and the
last open one otherwise. The navigation is “‹ Step back” (the exact inverse of one
`reveal-next`), the indicator, the next step (primary), “Show/Hide answer” and “Show all steps” /
“Collapse steps”. Where there is no solution to read the card says why in its place — a
refusal, the reason a method is unavailable under the method line, or that the data are incomplete
with a way back. The size follows “View → Size” through `--walkthrough-scale`: a 24 px title,
formulas of about 28 px and a 22 px note at the default size, scrolling inside the card and never the
page. A narrow card draws its formulas smaller (the size follows the card's own width, in container
units), so that a line of a proof is whole instead of scrolling sideways. A recalculation that changes the list — a new
unit of length puts a step of its own in front — scrolls the list by the distance the step under
discussion moved, so that step stays where the class is reading it.

**What was drawn.** `lessonCheckpoint` holds the document as it stood on entry
(`DraftSnapshot`), the reveal and the method and route it belongs to. While walking, the
checkpoint's reveal follows the shown one whenever the question — read through `questionView`
(D-024) — is the checkpoint's own and the method and route are unchanged, so “Return the drawing
to the start” restores the solution *and the step reached* even after an edit of the question
restarted the steps. `src/app/lessonChanges.ts` describes the difference in words, by object,
in scene order: added and removed points, segments, circles, polyhedra, sections and bodies, moved
points and planes (the same definition with other values), changed definitions, the figure and
its dimensions (named once, not by every vertex), restyled objects, the sketch, and the problem
(task data, statement, unit); the title and the set of class variants are not part of it. The card
shows the row “Changed during the walkthrough” while the description is not empty.
`return-to-walkthrough-start` is handled before `baseReducer` like undo: it settles a half-drawn
construction or a drag, restores the scene (keeping the current title), the task, its data, the
statement, the unit and the hand-edited flag — not the set of class variants and not the
preparation, the method included — as one ordinary undo step with an undoable notice, and brings
back the checkpoint's reveal when the method and route still match (otherwise the solution starts
from its first step, hidden).

**Leaving with something built.** `exit-walkthrough` keeps the solution and its progress. If the
drawing differs from the checkpoint the checkpoint survives and the strip offers “What was built
during the walkthrough is still on the drawing — Remove · Keep”; otherwise it is dropped. The
offer lasts until Remove (a return, then the checkpoint is dropped), Keep, the next change of the
document's content, a new entry or a replaced document; preparation (a view switch, the method) does
not end it. If the additions change the question as read outside the walkthrough, the solution is
invalidated on leaving and computed again, hidden, on the next entry. Nothing here is in the
document, the history, autosave, a share or an export.

The strip describes the answer's freshness with one flag, not two. `solved` and
`solutionStale` form exactly three states: no solution, a solution that exists and belongs
to the current figure, or a previous solution that is stale — in which case it is no longer
on screen. There is no "shown and stale" pair: an edit that raises `solutionStale` clears
`solved` in the same action, and an opened document arrives with both cleared, because
`DocumentState` does not store them. A stale solution is announced by the “Problem” column with the
line under “Solution walkthrough” — “The problem has changed — the walkthrough will start again”, or
“The drawing has changed — the walkthrough will start from the first step” when the difference to the
lesson as the solution last agreed with it names only objects added or restyled
(`AppState.solutionStaleCause`, set once by `withStaleCause` from the same `describeLessonChanges`
the card uses); at that moment the strip calls for pressing it.
The invariant is pinned by exhaustive sweep in `src/app/solutionFreshness.test.ts`.

The header uses explicit layout tiers rather than allowing unrelated command groups to
wrap opportunistically: a single row above 1700 px; two rows through 1001–1700 px;
a stacked adaptation through 601–1000 px with a fine pointer; and the narrow disclosure at
600 px or below, extended through 1000 px for coarse pointers.
The primary work state and secondary location remain readable throughout. A solid accent
belongs to the active tool and meaningful work awaiting explicit Save; tabs and global
commands use shape without competing for that color.

The camera commands live in the “View” list, not in the strip, so the strip stays on one row
across system-font and coarse-pointer differences; each command is a full-size target and none
needs hover or a keyboard.

DOM labels in the 3D scene are laid out after projection in screen coordinates. Vertices
have priority over auxiliary points, the size of the selected object comes next, solution-cue
labels move around all of them, and axis letters yield to everything. When room is tight, a coordinate row disappears before a point name.
An off-camera geometric anchor does not take a cue label with it: the label is clamped to
the visible canvas before axis letters are placed. The origin label `O` is not drawn
separately when a named point already occupies the origin. Crowded mathematical labels
search complete rings around their projected anchors. A still-valid offset is retained
through small camera movements; larger displacements receive a thin leader back to the
anchor. This also separates height cues from nearly coincident round-body centres.

The size of the selected object hangs in the same group as the vertex names, so it obeys
the “Vertex names” switch and the same layout. Its own place is decided across the
line rather than around the anchor: a length sits at the middle of the segment and steps
aside along the screen normal of the projected line, by half the extent of the label in
that direction, so the measured line stays visible at any camera angle; an area sits at
the centre of the face, lifted off the surface away from the centre of the figure. A CSS2D
label always faces the viewer, so rotation never turns a number over.

Visible control wording is also its accessible name. An `aria-label` may clarify a symbol,
but it must contain the label a teacher sees; this keeps screen-reader output and speech
input aligned with the written instructions.

Compact-shell drawers overlay the drawing without resizing its camera. While a drawer is
open, one workspace-level inset moves canvas overlays into the still-visible strip: the
scene readout and the net/projection zoom, fit, and length switches follow the same drawer
edge. From 760 px the drawing tabs, annotations and view menu remain above the drawers in
the full-width header. The inset changes overlay position only;
the stage and canvas boxes remain unchanged. The 3D camera follows a drawer only while it is still
the automatic framing (`AutoFrame`): when a drawer opens or closes, or the walkthrough starts with
one open, a camera the teacher has not orbited, zoomed, panned, flown or set to a chosen view
since the last automatic framing is framed again for what the drawers leave (`refitToDrawers`);
once the teacher has moved it, opening a drawer never moves it.
The net's and the projection's control rows take the right drawer's inset as padding, so
their groups wrap onto a second row — the projection's base list shrinking first — rather
than one group lying over another, which a transform of a single group cannot prevent, since
it does not reflow the row. Where the drawer leaves a flat drawing less room than its
controls need, the padding stops there and the whole row moves left over the figure beside
it.

## Density and touch targets

Size is set by tokens: `--target` is the minimum touch target, `--control-h` is an
element's visible height, `--icon-visual` is the icon size. With a coarse pointer, all
three grow. One number instead of `min-height: 40px` scattered across the file.

A touch target need not match how large the element is drawn. The `.hit-target` class
provides a transparent expansion via `::after`: desktop workspace density is preserved,
but a finger cannot miss. The adjacency check is mandatory — overlapping targets steal
presses from each other, and this is checked by a test.

Input fields and lists cannot be expanded this way: the browser does not draw `::after` on
them, so their touch target is the element itself, and their `min-height` is real.

`e2e/targets.spec.ts` sweeps every interactive element on the page across several states
and checks both size and the absence of overlaps. Checking one section at a time means
guaranteeing exactly that section — that is exactly how the previous check missed the top
bar's buttons, the toggles, and point deletion.

## Pointer gestures

`src/input/gesture.ts` is the one place that decides whether something is a click or a
drag. Thresholds are set by pointer kind (`mouse` versus `coarse`; a stylus counts as
coarse), and the same values apply in the 3D scene, on the net, and on the orthographic
drawing: one gesture at the board cannot mean something different on neighboring drawings.

Two rules the module guarantees instead of leaving it to each panel separately:

- the offset is returned with the threshold radius already subtracted, so at the moment
  the gesture fires the drawing does not jump by the threshold amount, and afterward it
  tracks the finger one to one;
- pointer capture is taken on the stable element (the `<svg>`, the canvas), not on
  whichever child element happened to be under the finger.

Panels must handle `pointercancel` and `lostpointercapture`: a drag broken off by the system
would otherwise stay "alive," and the next touch would go into panning instead of placing a
point.

`LONG_PRESS_MS` also lives here — the long-press duration that opens an object's menu on a
board. This gesture has no drag threshold of its own: the same pointer's own drag threshold
serves that role, because past it the press has already become a scene rotation, and two
different numbers would leave a gap in which the gesture means neither one nor the other.

## Solution steps

`Solution.warnings` contains only always-visible computation limits and omitted context.
Task-specific conclusions (section type, contact with a face/edge, zero distance, collinearity
or coplanarity) belong to the corresponding revealed proof step. Collapsing steps hides
those conclusions again; answer disclosure stays separate. Missing derivations of dependent
round-body dimensions remain visible warnings, and unsupported operations still return errors.

A question whose answer is a word shows it in the answer card above the formula, together
with it: hidden with the answer, shown by the same press.

Each method owns its own proof and cues. Every step has a stable `id` (`src/solve/types.ts`), and reveal state is tracked by step
names, not by their numbers. Recomputing the solution carries what was shown over to the new
list via `reconcileProgress` (`src/solve/steps.ts`): a revealed step is not closed back up,
and a scale-normalizing step inserted at the front simply shifts the counter.

Hence the boundary: editing the figure, the task kind, or the data invalidates the previous
solution, while switching the length unit `a` does not. It changes how the answer is
recorded, not the task, so the solution recomputes synchronously and never goes stale. For
the same reason, an undo that did not touch the figure, the task, or the data does not
invalidate a shown solution.

“Update answer as you edit” moves that boundary for one deliberate exploration (D-024). The switch
stands under a shown answer and sets the transient `AppState.exploring`. While it is on, an
edit, a drag's end, or an undo or redo whose question keeps its `questionShape`, task kind
and task data keeps `solved`, the answer, the open steps, their stage and the active cue,
and the workspace recomputes the explanation from the new values — during a drag too, on
every snapped step. Any other change of the question invalidates as above. The reducer ends
the exploration whenever the task stops being solved or its answer is hidden, so a method
switch, a new solve, “Hide answer” and an opened document end it without each having to
remember it. A position the solver refuses leaves the exploration on: the answer card shows
the refusal in the answer's place and the steps disappear, while the reveal progress waits
in the store and comes back — carried over from the last list that had steps — when the
point returns to a position the solver accepts. The whole rail stays in the walkthrough, so “Move
point” is there whether or not the answer is followed; without the exploration a drag is an edit of
the question like any other.

Inside the solution walkthrough the boundary has one more rule (D-024, D-099): what the
teacher draws after the walkthrough began is drawing, not question, until the task names it.
`AppState.lessonCheckpoint` holds the document as it stood on entry; an object whose id is
absent from it is a lesson addition, and `excludedLessonAdditions` (`src/app/lessonAdditions.ts`)
keeps those that nothing reaches — a `vertex` point is never one, and what a checkpoint
object, the task data or a token of the linked statement is built from or names is reached.
`questionView(state)` is the scene without them, and it is the scene every comparison reads:
the reducer's invalidation, a drag's end, `travel`, the exploration's `questionShape`, the
workspace's `taskKey` and the solver input of `buildSolveInput` (`src/app/solveInput.ts`). A
solver reads everything it is given — reserved names, the letters a coincident point lends a
constructed one, the school proof's second pass over every point — so the input is pruned
together with the key, or a stale solution would stay on screen. With nothing excluded
`questionView` is the scene object itself, and outside the walkthrough the key, the input and
every invalidation are exactly what they are without this rule. Leaving the walkthrough turns
the additions into ordinary objects: if the question read outside differs, the solution is
invalidated, to be computed again, hidden, at the next walkthrough.

A point the teacher creates never takes a label the shown solution writes.
`solutionPointLabels` collects the letters of the points its cues and steps build, the
workspace reports them as the transient `AppState.reservedLabels` (`sync-solution-labels`),
and the reducer reserves them, while the task is solved, around every action
(`withReservedPointNames`), so each naming path — a free point, a point on a face, a midpoint,
an intersection, a circle's centre, a section's corner — is covered by the one seam.

A step opens in one press or in two. The saved preparation option `stepReveal`
(“View” → “More settings” → “Solution” → “Two-tap steps”) decides; the transient `revealedStage` says
how far the last revealed step is open. At its `question` stage a step shows its number,
title and cues on the drawing — it becomes the active step, so its cues are the ones drawn
(D-060) — while its formulas and note stay behind a visibly closed area of the same card.
“Next step” completes a waiting step to `full` (“Show calculation” names that press)
before it opens the next one's question; “Show all steps” opens everything in full and
“Collapse steps” closes everything. Only the last revealed step can wait, so one stage beside
the counter is enough: `reveal-next`, `reveal-all`, `collapse-steps`, `sync-step-progress`
and `reconcileProgress` carry it, and the reducer resets it to `full` whenever nothing is
revealed or the option is off — which is why the option changes nothing while it is off.
The walkthrough gains no button for it.

### Where a step is read from

A revealed step whose solver named a viewpoint (see «Solvers and visualization») carries two
presses under its row on the walkthrough's card while it is the step in focus — the active step,
or the last open one while the final drawing is shown. Under the row, because a press inside it
only re-selects the step; under the step in focus only, because a trace-method solution has a
dozen steps and a pair under each would double the card. A step becomes active when it is opened or
pressed, so the presses are there from the step's question on. Both keep their step the active
one, so what is drawn is what the step talks about.

“View …” (the words complete it: “along edge AB”, “onto plane ABC”) flies the scene's
camera to the view (`Viewport.flyAlong`, see «The camera frame»), aimed into the part of the
canvas an open overlay drawer leaves. With no figure on screen
the figure is first put beside the flat drawing — `set-with-figure`, the saved preparation
choice, as if “figure alongside” had been pressed — and `App` starts the flight once the scene
has mounted. The flight is the teacher's camera and never document state.

“Show in a plane …” is offered where the view is `trueShape`: the orthographic drawing
stands on the plane of the step's figure, beside the figure, so the class sees where the flat
triangle comes from. The press is completed by the plane's short name (`StepPlane.short`),
one rule for every situation: the named points that span the plane where there are such —
«ABC», «BDC₁», a face, the section's «MNK» — and otherwise the angle it carries in school
notation — “∠ at AB”, “∠(AB, CD)”, “∠(AB, ABC)”, “∠(ABC, ABD)”. A name longer than twelve
characters is a phrase rather than a name read at a glance; the press then says “Show in a plane”
and carries the name in its accessible name and title. The tab and the figure
beside it go through their ordinary preparation actions (`set-center-view`, `set-with-figure`: saved, no undo entry, no invalidation); the
step's plane itself is transient `AppState.stepPlaneId`, set with the active step by
`show-step-plane`. Only the step's id is kept: the plane is that step's `view` read from the
solution as it is now, so a followed answer carries the drawing along with the moving point,
and a drag that hides the solution for its duration keeps the plane it started from. The
drawing leaves the step's plane when a base is chosen in its own list — the saved one
included, since choosing is the way back to the lesson — or another step's plane is asked
for, and the reducer's reveal pass drops it with the revealed steps (a changed question, a
new solve or method, a replaced document, a reload), when the saved base returns.

While it stands on a step's plane, the drawing is built on a `DirectionBase`
(`src/geometry/project.ts`): an exact direction and a point of the plane, next to the four
saved kinds of `ProjectionBase`. Only `ProjectionBase` enters `PresentationState`, so the
document format does not know the fifth kind exists; `project`, `projectionPlaneOf` and
`projectionLabels` take the wider `DrawingBase`. The layout normalises the direction by the
rule every base uses (`drawingAxes`: the world vertical up, and where the look is vertical
the step's `up` or the x-axis rule), and the exact side decides the labels on the step's own
values, so lengths in the plane are written exactly as on a face base and a point of the
plane has no height. The list shows the plane as its current entry, “step N · …” with the same
short name in a “Solution” group — short so that it is read whole in the list rather than cut
at its end — and “View this face” is offered as usual, since the drawing is not
standing on a face.

The orthographic drawing draws the active step's cues whenever it has them, not only on the
step's plane — the rule the scene follows (D-060) — through `projectCues`
(`src/ui/projectionCues.ts`): points with their letters, segments with their names, polygons
with a light fill and their sides cut by the visibility rule, vectors with arrowheads, and
angles. Every mark is the parallel projection of the scene's own mark, never a mark redrawn
on the paper: an angle arc is a circular arc where the angle faces the look and the
elliptical arc it really is elsewhere, so a foreshortened angle is not dressed up as its true
size (D-069); a right angle, decided exactly, is marked by its corner. A letter keeps clear of
the lines the cues draw out of its point and is not written where the figure already names
that point. Every cue label is placed by one rule (`cueLabelCentre`), the scene's rule for a
measured length: its centre steps off its anchor by half its own extent in the chosen
direction and a quarter of its height more, so a side's name stands beside the side at any
slope, and an angle's letter, anchored at the middle of its arc and stepped along the
bisector, stands just outside the arc. Captions carry their halo as a number in drawing
units, as the drawing's other labels do, and the cue lines are drawn under the drawing's own
captions: a vector along a diagonal passes under its exact «4√2» rather than striking out the
radical. Line and plane cues have no finite mark to project and are left to the scene
beside the drawing. The net draws no step cues: a chord across its faces is not what a step
talks about.

## The frame loop

The scene draws a frame when something has changed, not sixty times a second. A board
stands still for most of the time it is open — a figure on screen while the teacher talks
about it — and an unchanged picture costs exactly what a new one costs: with WebGL computed
on the processor, which is what a browser check without a graphics card uses, an untouched
board kept about five cores busy; on a card, a quarter of a core and a steady load on the
same card that draws the teacher's desktop. Drawing on request costs about a twentieth of a
core in either case.

`requestAnimationFrame` keeps running all the same, and what a frame with nothing to show
skips is the work inside it. That is deliberate. The browser suite measures the scene's
answers in frames (`nextFrames`); the orbit's inertia is carried by `OrbitControls.update`
and needs a call per frame to come to rest; and a loop that stops has to be woken by
whoever changed something, so one forgotten wake-up would leave the drawing frozen. A frame
that asks two questions and returns is cheap enough not to be worth that risk.

**What asks for a frame.** Everything that changes the picture calls `Viewport.invalidate`,
and three families cover every way it can change:

- the public API, uniformly, on entry — including `setDragAxis`, which moves no pixel of
  its own. «Every public method» is a rule that can be kept without thinking; «the ones
  that change something» is a judgement, and a judgement made wrongly once is a frozen
  drawing. `viewportFrames.test.ts` reads the source and names any public method that does
  not keep the rule, and `ScenePanel` repeats the request after every commit of its own, so
  a call that somehow slipped past the rule is still drawn;
- the pointer and keyboard handlers, and the hover helpers below;
- camera movement, which needs no call of its own: `OrbitControls.update` answers whether
  it moved the camera, and that answer also covers the inertia after the hand has let go.

**Hover is resolved once per frame.** A pointer sends movements faster than the drawing can
answer them, and each one costs a ray cast through the figure and a rebuilt ghost point.
`handlePointerMove` therefore keeps the newest movement and the frame answers it. The
movement itself asks for nothing: the halo, the highlight and the ghost each have their own
«has anything changed» guard and ask for a frame only where they really differ, so a pointer
crossing an empty part of the drawing costs no redraw at all. The hover step runs before the
frame decides whether to draw, so a test that moves the pointer and waits a single frame
sees the answer in that frame — which is what `findPointSpot` in the helpers relies on.

**A drawing nobody can see is not drawn.** The loop runs while the scene is both active —
the practice board is mounted beside the ordinary one, and only one of them is shown — and
on screen, which an `IntersectionObserver` on the container answers. A centre too narrow for
two drawings hides the figure with `display: none` and keeps it mounted; that now costs
nothing. A resumed loop measures its container again before drawing, because the container
may well have changed shape while nobody was watching it.

**Labels are laid out inside the frame**, and only after the camera or the geometry moved.
The search for a free place tries a series of offsets for every chip, and it compares them
arithmetically: the chip is measured once, and each candidate is that measurement shifted.
Writing an offset to the element and measuring it back would make the browser recompute the
chip's style once per candidate — about twenty-three recomputations per frame with a camera
turning, against ten now. That is not where a moving frame's time goes, but the work is
plainly unnecessary.

## The camera frame

The scene is drawn in one of two projections, `Projection`: perspective, or the parallel
projection textbooks use. The choice is a drawing convention saved with the lesson
(`presentation.projection`, see «State and persistence»); the default is perspective.

One perspective camera, the **rig**, is what `OrbitControls`, fitting, flights and the fold
drive in both projections. It holds one angle of its own — the vertical one — and derives the
horizontal angle from the shape of its container, so the tighter side of the frame is the
vertical one on a wide panel and the horizontal one on a narrow panel. In parallel
projection a second, orthographic camera is derived from the rig every time the scene is
drawn or picked (`src/scene/parallelCamera.ts`): the same orientation and view offset, and
the frame the rig has at the orbit centre — its half-height is the distance to the centre
times the tangent of the half-angle. It stands behind the centre, far enough that a rig
dollied into the figure never clips the drawing. Dolly, pan, fit, reframing on resize, the
strip aim and flights therefore keep running on the rig unchanged; what differs is `extent`,
what one unit of distance buys: the sine of the limiting half-angle around a point in
perspective, its tangent in parallel projection. Switching keeps the frame's reach
(`projectionSwitchScale`), so a fitted figure stays fitted in both directions.

Every number that decides where the camera stands comes from that single observation and
lives in `src/scene/frame.ts`, apart from the scene itself: it is arithmetic over an angle
and a proportion, and a test sweeps it over a grid of container shapes without WebGL
(`frame.test.ts`).

**Fitting** places the camera at the distance where a sphere around the figure, taken with
a margin for labels and axis arrows, sits inside the tighter side. That one distance serves
the standard views, the reset after the figure changes size (`resetView`) and the fit of an
unfolded net, so “fit” and “isometric” cannot disagree about how much room a figure needs.

**A container that changes shape keeps the reach of the frame, not the default view.** The
camera's vertical angle does not depend on the panel, so a panel that grows narrower used to
keep the figure's height on screen and lose it sideways: opening a flat drawing beside the
figure — which every companion tab does by default — pushed the names of a cube's vertices
outside the panel, and the teacher had to press “fit” to see the figure whole. On every
resize the distance is now scaled by exactly the ratio the frame narrowed by
(`reframeScale`), which preserves the reach: the radius the frame covers around the point
the camera looks at. Only the distance moves. A scene turned by hand keeps its direction, a
scene zoomed in by hand keeps the same share of the figure in view, and a panel that returns
to its width returns to the same picture; a container that only grows wider does not move
the camera at all, because the vertical angle was already the tighter side. Moving a camera
changes no DOM box, so the reframing cannot feed its own `ResizeObserver`.

**A step's viewpoint** is reached by a flight rather than a jump, so the class sees which way
the figure turned (`src/scene/flight.ts`). The camera turns about its orbit centre the way
the orbit itself turns — azimuth and elevation together about `Oz` — so it never passes over
the pole on the way, where an orbit with a fixed up would spin the picture about the line of
sight; a look straight down or up ends a ten-thousandth off the vertical, turned by the rule
the flat drawing of the same step is drawn with (`drawingAxes`). A line is
seen end-on only along it, and in perspective only from a point of it, so where the step
looks along a line (`aim`) the orbit centre slides onto it, the shortest way — the slide
serves both projections — and the camera draws back just enough for the sphere the figure
stood in to stay as far inside the frame as it was. The flight takes
`FLIGHT_MS` with a slow start and end, or none under `prefers-reduced-motion`; it is advanced
by the frame loop, which asks for frames only while it runs (D-094), and a resize during it
keeps the reach it was given. It is the teacher's choice of camera like a standard view
(`CueFramePreparation.chooseView`), so a step revealed afterwards does not refit the frame. A
gesture on the orbit, a standard view, the fit and the fold each end it where it stands.

Beside an open overlay drawer the flight aims at the middle of what the drawer leaves of the
canvas rather than of the whole canvas, so the figure does not stand against the drawer's
edge. `ScenePanel`
reads how much of the canvas the drawers cover (`drawerCover`, see «Layout»), and
`stripFrame` (`src/scene/frame.ts`) turns it into a screen offset and a distance: the orbit
centre is drawn that many pixels off the middle by moving the camera's principal point — a
view offset, `applyScreenShift` — rather than the camera, since only a camera on the line
sees it end-on, and the camera stands farther where the strip is narrower than the frame's
tighter side. The offset turns with the flight (`CameraPose.shift`) and stays until a
standard view or the fold frames the figure anew; those aim at the whole canvas. The opening
frame of a figure and “fit” aim into the strip too (`setStandardView` with `intoDrawers`:
the fit distance times the strip's scale, the same offset), so a drawer that is open when a
task opens or when the teacher fits does not cover the figure's side; a strip narrower than a
quarter of the canvas is aimed past as if nothing covered it. The same arithmetic
reserves a band at the bottom (`SideCover.bottom`, `sceneCover`): the step caption of a
folded walkthrough stands over the figure's lower edge, and the frame draws the orbit centre at the
middle of what is left above it (`shiftY`) and stands farther to keep the figure in that
window, so no vertex lies under the caption. The band is measured where the caption stands,
so it follows its height (a title that wraps), and an untouched automatic frame is made again
when the caption appears or names another step; a frame the teacher moved is never refit,
and a band that would leave under a quarter of the height is ignored. A
canvas that changes shape meanwhile is aimed again into what the drawers leave of it then —
the figure put beside a flat drawing, clear of the drawer, stands in the middle of its own
half. Opening or closing a drawer changes no canvas and does not move a camera the teacher or a
flight has set, so it leaves the offset where the flight put it.

A drawer a press on the drawing opened — a selection, a new object — leaves even an automatic
camera where it is (`ScenePanel`'s `followDrawers`, `Viewport.refitToDrawers`): the next press,
a Ctrl-click on a second edge aimed where the figure stood, must land where the teacher saw it,
and the frame takes the new cover as the one it was made for. A drawer the teacher asked for with
its tab or button refits an untouched automatic frame as described above. Once steps have
widened the frame (see `cueFrame.ts`), it is centred on the box round the figure and the cues
revealed together (`Viewport.framingSphere`), not on the figure, so a far construction costs
room on its own side only.

**The isometry** looks from one standard direction (`ISO_DIRECTION`, 27° up) unless a face would
be drawn as a sliver: `isoView.ts` scores a view by its worst face — a face in front by its own
cosine with the view, one behind by 0.2 more — and below 0.3 takes the least change of azimuth and
elevation that clears it, never onto an axis or diagonal plane of the placement, where the height,
the apothem and the axial section of a regular pyramid fall on one line. A tetrahedron is also
turned, even with its faces readable, when the standard view lays one line from a vertex — an
edge, a median, a line to an edge midpoint — within 5° of another on the screen (AM over AC,
M the midpoint of BD: the planes of symmetry of a regular tetrahedron); where no readable view
clears them the standard one stays. A sweep over the templates and the regular pyramids of every proportion pins it (`isoView.test.ts`).

**The standard views** are the isometry, the four views along an axis — “top”, “downward”,
“front”, “side” — and “fit”. Looking from below is a viewpoint of its own rather than a
mirror the teacher has to imagine: a round body shows nothing of its lower base from above.
An axis view does not aim exactly along its axis but a ten-thousandth off it, because the
camera's up vector points along `Oz` and a direction that coincides with it leaves the
orientation of the frame undefined — the deflection is invisible on screen, decides the
rotation, and makes the bottom view an exact mirror of the top one. The letter of an axis
that looks the camera in the eye is not drawn at all: it would stand in the middle of the
figure and read as a label of whatever lies under it.

**Hidden lines of a changing count.** A fat line (`LineSegments2`) whose number of pieces changes gets a new geometry for each count
(`Viewport.setLineSegments`): three.js records the instance count the first time a geometry is
drawn and never raises it, so a hidden circle of a round solid first drawn with half its pieces
came out as half a circle after the view turned.

## Point picking

A point is picked by screen distance (`src/scene/screenPick.ts`), not by the volume of an
invisible sphere around it: such a sphere grows with the figure, so at a distance the hit
area would shrink to a dozen-odd pixels and a finger would miss it. The radius is set by
whichever pointer kind was used last. A line is searched on screen the same way
(`src/scene/segmentPick.ts`), over every line that is drawn, solid or dashed: the one under the
pointer wins, then the nearest, and only where two are equally under it the one nearer the
viewer. A tube of a fixed world radius around an edge had let a solid edge take a press aimed at
a dashed segment 11 px away and let a hidden edge be missed from 13 px. Faces and bodies are
still resolved by raycasting — they have real extent.

A dragged point's drawn halo, under a coarse pointer, is drawn out to match the real hit
area: promising less than is actually taken means teaching the teacher to aim wrong.

A touch leaves no hover behind. Hover feedback in the stylesheets stands inside
`@media (hover: hover)` (`src/ui/hoverOnly.test.ts` holds every rule to it), the statement and the
task fields raise their highlight on a mouse's pointer events only, and the coordinate readout a
finger raised leaves the corner shortly after the finger does (`releaseFingerReadout`).

## Moving a point

A move is a session with a frozen frame of reference (`DragSession` in
`src/scene/viewport.ts`). On press, the drop surface, the point's position, the ray's hit
location, the world pixel scale, and the scene radius are all recorded; they do not change
until release. The surface cannot be recomputed from the point's current position: it would
chase the very point it is itself moving, accelerating it — that is how jumps of thousands
of units from a single pixel of jitter used to occur.

Hence three rules, moved out into `src/scene/dragGuard.ts` so they can be tested without
WebGL:

- the gesture does not start if the ray grazes along the drop surface: a silent capture
  with zero offset used to teleport the point to wherever the ray happened to land;
- a frame in which the world-space offset is disproportionate to the screen offset is
  rejected — the step is bounded, not the coordinate: a slow, deliberate drag can still
  carry the point arbitrarily far;
- the camera is not refit to a grown figure while the gesture is in progress
  (`refitDecision`); the deferred refit happens on release.

A stalled gesture must explain itself in the scene's status line: at a board, silence is
indistinguishable from a frozen program. A broken-off gesture (Escape, `pointercancel`)
returns the point to its place via the `drag-cancel` action and leaves no undo step.

## Checks

General requirements for determinism, sweeping properties, and corpus completeness are
described in the [automated-testing rules](testing/automation.md). This section lists the
boundaries between the suites.

- `src/**/*.test.ts` and `src/**/*.test.tsx` check exact arithmetic, the model, geometry,
  reducers, and plain React/SVG rendering; both patterns are explicitly included in
  `vitest.config.ts`, so a rendering test cannot silently fall out of the run.
- Cloud sync is checked without a network: `src/app/cloud.test.ts` substitutes a fake
  `CloudBackend` and reproduces a network failure, a conflict, a deletion, and a user
  switch. A live HTTP server is not needed here and would only make the run
  non-deterministic.
- The cloud UI is checked by a separate `playwright.cloud.config.ts`: a real Account/Share,
  scoped IndexedDB repository, and `CloudSync` run over faked external boundaries for
  Auth/`CloudBackend`. The test seam is enabled only by the combination of the Vite mode
  `cloud-e2e` and `VITE_CLOUD_E2E=true`; the build is written to a separate
  `dist-cloud-e2e` and does not replace the production `dist`, and an ordinary production
  build drops the seam entirely. Scenarios cover signed-out/signed-in/unverified,
  independent statuses for the open revision and the shared queue, an online share and its
  offline fallback, the absence of publication revocation, a uid switch that never shows
  another user's draft, and explicitly copying a device task into the account.
- `e2e/` checks raycasting, Three.js, touch handling, layout, persistence, and the packaged
  page — everything a unit test cannot see. The build used for this run gets an empty
  `VITE_CLOUD_ENABLED` regardless of `.env.local`, so it checks the default behavior — a
  self-sufficient offline platform.
- This deterministic browser run does not replace a live smoke test of the deployed API,
  sessions, PostgreSQL, and real network behavior before a release.
- A change to a shared geometric rule must have both unit tests and a browser scenario for
  user-facing behavior.

There are two browser projects. `chromium` is a teacher's PC workstation (1680×1000): the
center has enough width for the figure and a flat drawing side by side. `board` uses the
same window size but enables touch and a coarse pointer: a failure there means a difference
in input method, not a simultaneously changed layout geometry. The narrow sizes are set by
the layout scenarios themselves. The project runs only the specs relevant to the board,
rather than doubling the whole run.

These fixed browser-project viewports are deterministic regression probes, not a claim
about the displays teachers use. The manual teacher review uses the modern desktop and 4K
board profiles in the [teacher walkthrough](testing/teacher-walkthrough.md); legacy narrow
sizes remain targeted layout-boundary checks rather than the walkthrough baseline.

`hasTouch` produces touch events, but `(pointer: coarse)` still fails to match, and every
rule meant for the board would remain untested; `isMobile` does make it match, but changes
the layout viewport and distorts layout checks. So media is emulated through CDP
(`useCoarsePointer`), and this is done by the automatic `e2e/fixtures.ts` fixture — doing it
by hand, you would eventually forget in some spec. The same fixture collects the page's
console output and unhandled exceptions and attaches them to a failing test: why the page
stopped responding is visible only from inside it.

### What the browser suite waits for

A browser test never waits a number of milliseconds. The scene answers a gesture in
animation frames — drag frames are collected and dispatched once per frame, the drawing
is painted from `requestAnimationFrame` — so tests wait for those frames (`nextFrames`),
and everything else waits for the state it is about: a label that must appear, a draft
that must reach IndexedDB (`waitForSavedTitle`). A fixed sleep is calibrated to one
machine: on a slower one it is a race, on a faster one it is wasted time, and it never
says what it stands for. CI fails the build when `waitForTimeout` reappears in `e2e/`.

The same reasoning applies to the layout: text width is a property of the machine, not
of the product, and the same labels measure wider in another system font. So the check
of the 1280 layout repeats itself with extra letter spacing — the page must not scroll
horizontally with text noticeably wider than the designer's font gives.

In CI the suite runs in four shards, one worker each; the browser is Playwright's own
Chromium, not the one that happens to ship with the runner image, so an update of that
image cannot change what the checks mean. A test rescued by a retry fails the build
(`failOnFlakyTests`); the per-test budget there is wider than locally, because the runner
is several times slower and a budget is a measure of the machine, not a property of the
product.
