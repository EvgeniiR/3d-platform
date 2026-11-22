# Scene: viewport, camera, visibility and picking

The Three.js layer and the rules every drawing asks: visibility, hiding, what a click selects, the viewport facade and its layers, the frame loop, the camera, point picking and dragging. Code: `src/scene/`, `src/geometry/visible.ts` and `sceneVisibility.ts`, `src/app/visibility.ts`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## The viewport and its layers

`Viewport` (`src/scene/viewport.ts`) is the facade the app talks to: it owns the renderer, the figure last given
and the scene's measures, and every layer below is built from it with a small host interface, so a layer is tested
without WebGL. `SceneGroups` is the one list of three.js groups and of which of them the fold hides. The figure it
draws arrives as the three-free types of `renderFigure.ts`.

- `cameraRig.ts`: the camera, its controls, flights, reframing and the drawer shift («The camera frame»).
- `fold.ts`: the folding animation over its own group, hiding the static drawing meanwhile.
- `lineKit.ts`, `meshes.ts`: the thick-line and label builders and the meshes of round solids.
- `dashing.ts`: solid and dashed copies of every line and body outline, re-cut when the camera moves, by the one rule of
  `geometry/sceneVisibility.ts` («Visibility»).
- `cues.ts`: the marks of the active solution step; the angle mark's geometry is `cueShapes.ts`.
- `labelPlacement.ts`, `labelLayer.ts`: the pure screen-space solver for labels, and the DOM labels that feed it.
- `highlights.ts`: the halo of the selected objects and of the one under the pointer, built by one function per kind of
  object, so a new kind of object is one descriptor, and `previewGhost.ts` the ghost of what a click will create.
- `picker.ts`, `pointerController.ts`: what is under a screen point («Point picking»), and the taps, drag session, long
  press, menus, keys and hover that act on it («Moving a point»; «Gestures and keys» in [ui.md](ui.md)).

## The frame loop

The scene draws a frame when something changed (D-094): an untouched board would otherwise keep about five cores
busy under software WebGL. `requestAnimationFrame` keeps running, and a frame with nothing to show skips only
the work inside it, because the browser suite measures in frames (`nextFrames`), `OrbitControls` needs a call
per frame for inertia, and a loop that stops has to be woken by whoever changed something.

- **What asks for a frame**: every public `Viewport` method asks on entry (a rule, not a judgement;
  `viewportFrames.test.ts` reads `viewport.ts` and names any method that breaks it, and `ScenePanel` repeats the
  request after every commit), pointer/keyboard handlers and hover helpers, and camera movement
  (`OrbitControls.update` reports whether it moved, which also covers inertia).
- **Hover is resolved once per frame**: the pointer-move handler keeps the newest movement and the frame answers it;
  one hovered object at a time, with a guard on "has anything changed" in the halo and in the ghost, so a pointer over
  empty space costs no redraw. A circle is lit like a line or a section, and an object that is already selected is not
  lit twice.
  The hover step runs before the frame decides whether to draw.
- **A drawing nobody can see is not drawn**: the loop runs only while the scene is active (the practice board
  is mounted beside the ordinary one) and on screen (`IntersectionObserver`); a resumed loop re-measures its
  container first.
- A plane's letter is an anchored label at its window's corner and never vanishes; the labels are laid out inside the frame, only after the camera or geometry moved, comparing candidate offsets
  arithmetically from one measurement rather than writing and re-measuring the element.

## The camera frame

The scene is drawn in perspective or the parallel projection textbooks use (`Projection`, a drawing convention
saved with the lesson, default perspective). One perspective camera, the **rig** (`src/scene/cameraRig.ts`), is what `OrbitControls`,
fitting, flights and the fold drive in both projections; it holds the vertical angle and derives the horizontal
from the container. In parallel projection an orthographic camera is derived from the rig on every draw and pick
(`src/scene/parallelCamera.ts`), so dolly, pan, fit, resize reframing, strip aim and flights keep running on
the rig; switching keeps the frame's reach. Every number that decides where the camera
stands lives in `src/scene/frame.ts`, apart from the scene, and is swept over container shapes without WebGL.

- **Fitting** puts the camera where a sphere around the figure, with a margin for labels and axis arrows, fits the
  tighter side; one distance serves standard views, reset-view and the fit of an unfolded net, so "fit" and
  "isometric" cannot disagree. A scene without a figure (no polyhedron vertex, no round body) frames the box of its
  points together with a default room (`LESSON_EXTENT`, 5 forward and 3 backward on each axis), keeps its screen
  unit fixed and refits only on request: a construction on the coordinate frame never moves the view by itself, and
  the first-point card, the box and the radius vector request the fit only when a point they made is off the canvas
  (`app/store/framing.ts`, `scene/inView.ts`). A plane in space (D-103) is not a section across a figure: its window never
  reaches the sliver judgement (`reframeForSection`) or the isometric direction.
- **A container that changes shape keeps the reach of the frame, not the default view**: on resize the distance
  scales by exactly the ratio the frame narrowed, preserving the radius covered around the look
  point. Only distance moves; a hand-turned or hand-zoomed scene keeps direction and share; a container that
  grows moves nothing. Moving a camera changes no DOM box, so reframing cannot feed its own `ResizeObserver`.
- **Drawers and bands.** Beside an open overlay drawer the opening frame, "fit" and flights aim at the middle of
  what the drawer leaves, by shifting the camera's principal point (a view offset), not the camera, because only
  a camera on the line sees a line end-on (`CameraPose.shift`). The same
  arithmetic reserves a bottom band for the folded walkthrough's step caption. An untouched automatic frame
  (`AutoFrame`) follows drawers, layout and the caption; a camera the teacher moved is never refit. A drawer
  opened by a press on the drawing leaves even an automatic camera alone (the next press must land where the
  teacher saw it). Steps that widened the frame centre it on the figure plus the cues revealed together
  (`CameraRig.framingSphere`).
- **A step's viewpoint** is reached by a flight (`src/scene/flight.ts`), turning about the orbit centre like the
  orbit itself (azimuth and elevation together about `Oz`, never over the pole), so the class sees which way the
  figure turned; a vertical look ends a ten-thousandth off the vertical, turned by the flat drawing's rule. Where the step looks along a line (`aim`) the orbit centre slides onto it (a line is seen
  end-on only along it) and the camera draws back to keep the figure's sphere as far inside the frame. Flights
  take a fixed duration with eased ends (none under `prefers-reduced-motion`), are advanced by the frame loop, and any
  orbit gesture, standard view, fit or fold ends them.
- **The isometry** looks from one standard direction unless a face would be a sliver: `isoView.ts` scores a view by
  its worst face and takes the least change of azimuth and elevation that clears it, never onto an axis or
  diagonal plane of the placement, and turns a tetrahedron when two lines from a vertex nearly coincide on
  screen; `isoView.regression.test.ts` sweeps templates and regular pyramids of every proportion.
- **Standard views** are the isometry, the four axis views (top, downward, front, side) and "fit". An axis view
  aims a ten-thousandth off the axis because the camera's up is `Oz` and a coincident direction leaves the frame
  undefined; looking from below is its own view, and an axis letter that looks the camera in the eye is not drawn.
- **The size of the figure.** The scene is scale free: a cube of 4, of 40000 and of a tenth look the same. The grid's
  cell, the marks on the axes and the step a free point snaps to are one rule of the figure's radius
  (`geometry/gridScale.ts`: a stop of the ladder 1, 2, 5 × 10ⁿ, about a dozen cells across the figure, never finer than
  one unit from a radius of 2), so their count is bounded whatever the size; the grid is a rectangle following the figure's
  footprint, the viewport and the panel read its cell from one function (`scene/gridCell.ts`), and `model/snapStep.ts`
  gives the reducer and the previews the same steps. The caption «клетка …» names the cell with the document's unit. Camera
  planes and distance limits are shares of the framed radius, set at every orbit update (`CameraRig.syncDepth`), so zooming
  never leaves the figure outside them. The unit vectors i, j, k are never longer than a unit and are not drawn while a
  unit is under about 24 px on the screen; a lesson room's marker size follows a point built far beyond the room.
- A fat line (`LineSegments2`) whose piece count changes gets a new geometry per count
  (`LineKit.setLineSegments`), because three.js fixes the instance count at first draw.

**Opening frame of a solution.** `src/scene/cueFrame.ts` collects the finite points of a prepared
explanation independently of the visible cues. The opening frame fits the figure, the solution's
own cues and the steps within a small multiple of the figure radius; a step that draws farther
(the end of a prolonged trace) widens the frame once when revealed
and never back, so one far construction does not shrink the figure for the whole solution. Only
an automatic camera is widened or turned to keep the active step’s plane and normal readable; any OrbitControls gesture, preset, requested flight or Fit records teacher
intent. Infinite line/plane backgrounds define no bounds. The camera position is transient viewport
state; documents keep lesson view settings, not an arbitrary orbit.

## Point picking

`src/scene/picker.ts` resolves what a screen point is on, in the order the current tool asks for. A point is picked by screen distance (`src/scene/screenPick.ts`), not by an invisible sphere, which shrinks with
distance until a finger misses. The radius follows the pointer kind used last. A line is searched on screen the
same way (`segmentPick.ts`) over every drawn line, solid or dashed: the one under the pointer wins, then the
nearest, and only for equals the nearer to the viewer. Faces and bodies are raycast (they have real extent). A
dragged point's halo under a coarse pointer is drawn out to match the real hit area. A touch leaves no hover:
hover feedback lives inside `@media (hover: hover)` (`hoverOnly.test.ts`), statement and task-field highlights
react to a mouse's pointer events only, and a finger's coordinate readout leaves with the finger.

## Moving a point

A move is a session with a frozen frame (`DragSession` in `pointerController.ts`): the drop surface, the point's
position, the ray hit, the world pixel scale and the scene radius are recorded on press and never recomputed
(recomputing the surface from the point's current position chases the point it is moving). Three rules live in
`src/scene/dragGuard.ts`, testable without WebGL: the gesture does not start if the ray grazes along the drop
surface; a frame whose world offset is disproportionate to the screen offset is rejected (the step is bounded,
not the coordinate); and the camera is not refit to a grown figure during the gesture. A
stalled gesture explains itself in the status line (at a board silence looks like a frozen program); a broken-off
gesture (Escape, `pointercancel`) returns the point through `drag-cancel` and leaves no undo step.

A point on a line, or dividing an edge or segment in a ratio (played over the segment, the stops rewriting the ratio exactly), can also be played along it: `usePointPlayback` holds the session in `App`'s own state, outside the
store, so the document, the history and the autosave never see it. The scene the drawings read is the document's with
that one definition's share replaced by the current stop (`playedScene`, exact multiples of 1/48 of the span), so every
section, plane, body and dependent point follows by its definition, while the solver and the task entry keep reading the
document's own scene. A stop at which something that resolved at the start fails is passed over with its reason and is
never drawn. The trace is a set of dotted cue segments between the visited stops in the 3D scene only, with no curve
between them (D-003). The clock asks for frames through the same `Viewport` rule (D-094) and pauses when the drawing
leaves the screen; a changed document scene, a started construction or a shown solution ends the session, and opening it lets go of the tool in hand. Its bar and the step caption stand in one bottom-anchored column over the drawing, so neither covers the other.
Opening the playback measurement table reserves a strip below the drawing, and section translation shows its table in the inspector.

## Visibility

One visibility rule serves the 3D scene and the orthographic projection (D-005):
`src/geometry/visible.ts` holds its primitives, `src/geometry/sceneVisibility.ts` composes them per kind of
object (edge, construction line, circle on a face, circle on a round solid, a solid's outline) into hidden
and visible spans in space, and `src/scene/` and `src/geometry/project.ts` only map those spans to Three.js
lines and to the flat drawing; `sceneVisibility.regression.test.ts` sweeps both over a grid of eyes.

- The figure, the round solids and the polyhedra on points occlude together, and one containment rule
  serves every pair (D-070). `src/geometry/containment.ts` decides which body lies in which (a surface
  resting on another counts as inside, a numeric drawing decision, D-003); it is worked out once where
  `RenderFigure` is assembled and carried on it, so the scene, the picker and the projection read one
  answer. A thing is hidden by its own body by that body's rule (facing for a polyhedron's edges,
  `hiddenOnOwnSurface` for a curve on a round surface) and by the other bodies in front of it, except the
  bodies that contain its body: a body is drawn through its container, so a cube inscribed in a sphere
  keeps its edges, a cylinder inside a cylinder keeps its generators and bases, a sphere inside a cube
  keeps its outline. A body that stands behind another is dashed where the other covers it.
- A convex body's edge is classified by the orientation of its incident faces and then cut by the
  round solids and polyhedra on points in front of it. An arbitrary segment is split at the exact points
  where occlusion may change and each interval is classified separately; a point is checked by a ray
  against the half-spaces of the convex body. A segment or point that belongs to no body (a drawn
  segment, a cue line, the side of a polygonal section) is hidden by the bodies that do not contain the
  smallest body holding it; one that no body holds is hidden by all of them.
- The scene asks with a point eye in perspective and a parallel eye in parallel projection, the same
  kind of eye the orthographic drawing uses. Dashing is a presentation choice, on by default.
- A polyhedron on points is a convex shell: its sides are decided by its own faces. It hides lines other
  than the sides of polyhedra on points only when the figure does not contain it: an inner one can only
  hide what the figure already hides.
- Round solids answer the same questions with quadratics (`src/geometry/quadric.ts`): ray, shadow
  boundary, silhouette. The silhouette generators and the base circles are split into visible and hidden
  pieces; a circle is sampled on the circle itself (a chord midpoint lies inside the body), and a conic section
  on a point of the curve inside each sampled span. Every curve on a round solid (generator, base, equator,
  silhouette circle, round or oblique section) follows the rule above.
  A circle on a polyhedron's face is split the same way: a face turned away hides it, and a body in front
  covers the pieces behind it.
- A round solid has no adjacency tree: `src/geometry/solidNet.ts` unfolds the lateral surface of a
  cylinder, a cone and a frustum (an annular sector), and a sphere refuses (nonzero curvature, no piece of it is planar). Its
  orthographic drawing is built from the body: a view across the axis (rectangle, triangle) or along it.

## Hidden constructions

Occlusion answers "is it visible from here"; hiding answers "do we draw this at all".
`src/app/visibility.ts` decides the latter once for all three drawings, and `App` subtracts the
result when assembling `RenderFigure`, so the scene, the net and the projection cannot disagree.
Ray picking and the crossing candidates a click snaps to are built from the same record: whatever is
missing from `RenderFigure` is missing from `pick`, so a hidden object is never an unexpected
active area.

Marks follow the same rule: only a true, not hidden mark reaches `RenderFigure.marks`, and `markShapes.ts`,
`projectMarks` and `markNet.ts` place its strokes in the scene, the projection and on every net face holding its
points. Strokes are solid and heavier than the edges even on a hidden line, grow with the drawing's size step,
and marks sharing a segment stand side by side along it.

Hidden is a field on the object (`hidden?: true` on a point, segment, circle, polyhedron on points,
section or body), so it survives saving, sharing and undo. Hide actions change the document but
belong to `VISIBILITY_ACTIONS`, which do not reset a completed solution. Two rules live only in
that module: **hiding does not propagate** (a segment with a hidden end and a body with a hidden
centre stay), and **the statement outweighs hiding** (an object a statement or task field names is
drawn whatever its flag says, and "Hide" is disabled for it with the reason). Only constructions can
be hidden: a polyhedron's vertex, edge and face get no such action and a document with `hidden` on a
vertex is rejected, since the figure is defined by its vertices (D-030).

## What is selected under the pointer

What is selected is what is drawn (D-073). Thin targets (point, segment, the coordinate axes while they are drawn, circle, a section's
outline, a round solid's silhouette) keep priority at any depth, a drawn segment before an axis; a plane in space's window takes the press of the tools that place a point (the `window` pick kind; a section of a body takes none), before the grid, and beside a figure after the areas of its bodies and faces (over a body the selecting tool reaches the window by its drawn side, elsewhere by its fill); the drawn grid is the last target of the tools that place a point, in a scene without a figure only (a press inside it gives a point of the plane Oxy); area targets follow the displayed layers (sections, additional polyhedra, then figure surfaces), with the nearest face inside each body retaining its owner and explicit coplanar-owner choices in the inspector. Among area hits a body that contains the body of another hit is out of the contest (the containment of the drawing, above): the inner body is drawn over it, so a sphere in a cube takes the press inside its outline and the cube face outside it, and a cube in a sphere the other way round. A face turned away has
no screen area; its vertices and edges stay reachable through it, and the face is in the object
list. A round solid's silhouette is searched on screen with the point radius (10 px mouse, 20 px
touch) over the pieces drawn now, solid and dashed, and the hover/selection halo follows that same silhouette.
"Fill surfaces" off removes the fill and with it the click area.

Round solids have their own closed picker because their visible material omits caps. A surface
click is stored as a relation to the surface (D-036); which relation depends on snapping:

- Snapping on: the click lands on a ladder of 15° angles so the point can be named by the quantity a
  statement uses. On a sphere latitude and longitude are rounded separately (the pole is its own
  rung); on a lateral surface it is the angle around the axis plus a share of the height from the
  same useful fractions as a point on an edge; near a base rim it lands on the drawn circle.
  Every such point is exact (ℚ(√2, √3)); 36° and 72° are outside the ladder and refused with a reason.
  The accepted cost is a longer coordinate label, bounded by a fixed character limit.
- Snapping off: the chart record (`on-body`), rational coordinates on a base disk or a rational
  stereographic chart elsewhere. It serves free dragging and documents written before the ladder, and
  is not migrated.

The resolver rebuilds each from the body's exact axis and radius, so a resize moves the point with the
surface; a frame that cannot be normalized in the exact field is refused, not approximated. Pointer
preview runs the same conversion and resolution as the click, so it cannot promise a different point,
and both prefer an existing drawn point of that body when it is closer than the snapped place
("drawn" includes the statement override and excludes a truly hidden point).
