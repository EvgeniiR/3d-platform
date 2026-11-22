# Exact model: geometry, dimensions and lines

The exact mathematical model and what it holds: supported figures, templates, round bodies, polyhedra on chosen points, dimensions, number and name formatting, lines and vectors, and plane sections. Code: `src/math/`, `src/model/`, `src/geometry/`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## Supported geometry

The computational core works with closed convex polyhedra.

- Faces are always the convex hull of the vertices (`src/model/figure.ts`, hull in
  `src/geometry/hull.ts`), for a template and for hand-entered vertices alike. The face list is
  not stored in the scene (D-030); faces in an old document are only checked against the hull
  on import and mismatches go into the remarks.
- A vertex inside the body, inside a face or coincident with another does not invalidate the
  figure: the surface is built from the rest and the vertex gets a warning. Only a missing
  surface is an error: an unreadable coordinate, fewer than four vertices, all vertices on one
  plane or one line.
- The analysis result decides the capabilities: sections, the net, the projection and hidden
  lines do not run on a surface whose correctness cannot be guaranteed.
- The hull's protective limit is 40 vertices. Non-convex topology, concave faces, several
  section contours and holes are not modeled.

Templates (`src/model/templates.ts` is the registry; `templatesRegular`, `templatesGeneral`,
`templatesTrapezoid` and `templatesRound` own the geometry of their families,
`templateParams.ts` the conditional fields) are defined by mathematical givens, not by a second
coordinate editor. A mode is a stable choice code and every numeric key keeps one mathematical
meaning; only the active givens enter the scene, a missing mode code in an old document selects
the original definition, and imported inactive fields are discarded with a remark. Canonical
lengths for reasoning are derived on demand, never saved as extra givens; coordinate and school
explanations show the derivation before using a length obtained from alternative data. Vertex
order is the base ring followed by the upper ring or apex, shared with the solvers that index it. A regular
truncated pyramid is such a hull figure with no solver of its own: the coordinate method answers it, the
template-bound geometric methods refuse it.

Constructions that invert a given (an angle, a diagonal, a projection point) are exact only
where the result stays in the radical field. A regular square pyramid with a given base edge
can use the area of the section through the base centre perpendicular to a lateral edge,
which determines one positive height for areas strictly between zero and half the base area. Supported base and inclination angles are closed
lists with exact trigonometric values (D-003). An impossible or degenerate length and a root
outside the field are different refusals (D-069); no numeric construction stands in for either.
Choices are not extra symbolic parameters (D-004): problem variants vary only the active stated
lengths.

Round bodies are separate bodies (D-001, `src/model/bodies.ts`): a cylinder, a cone, a frustum of a cone (two
radii, the upper the smaller) and a sphere. The exact section workflow covers planes perpendicular to the axis of
a cylinder, cone or frustum, axial planes (a trapezoid for a frustum), planes parallel to a cylinder's
axis (a rectangle) and planes through a cone's apex (an isosceles triangle), and every plane of a
sphere. Any other plane of a cylinder or a cone is a conic: the section keeps the exact plane and body, the
true curve is sampled numerically only to draw it (D-003, `src/geometry/conicOutline.ts`), and no measure is
read off the samples (D-069). A frustum is cut only across the axis and axially. A section task
has one target body and one answer; where the same plane meets another body the drawing shows
that intersection as context.

Polyhedron-plane intersection has an explicit exact dimension: point contact, segment contact or
a polygon. Contacts have zero area and use point/segment cues; only polygons are triangulated;
no intersection is a separate refusal. School section proofs require a nondegenerate polygon and
say so for contacts. Context intersections use the same classification. A trace on one convex face retains its
owning hull and bounded edge–plane endpoints so a change in the hull or the intersected edges
invalidates the trace instead of displaying a stale segment.

A **polyhedron on chosen points** (`Scene.polyhedra`, `src/model/polyhedra.ts`) is a second
polyhedral body beside the figure. It is stored as the ordered point ids that span it, its id is
derived from the sorted set (D-039), and its faces are recomputed by the same exact hull on every
pass (D-030). An object that spans no body stays in the document with the reason, like a section
that misses the figure (D-092, D-069). It offers body and owner-aware face selection with exact measurements, but no sections,
net or points on its surface (D-001), and the figure's own capabilities never read it. It is drawn as a body: its sides join the render model as derived segments with its own colour and are
dashed by its own faces (and by a body that contains it), and its faces are a translucent fill that
follows "Fill surfaces". It is named by its exact kind except where a task asks the kind. A cube or
a rectangular box is built on a rectangle of the scene from "Add construction" → "Solid": four
`normal-offset` points (one definition, the same planner behind button and reducer, D-072) plus the
polyhedron. Its kind, volume and surface area are answered from its own inspector
(see «Solvers and visualization» in [solver.md](solver.md)).
A transverse section can construct both side polyhedra from its exact corners and the original hull vertices as one undoable action. A polygonal base and an apex construct a point-defined pyramid whose selected base is verified against the current geometry; the altitude to a hull face uses the unique corner outside that face and its exact foot.

The model is `src/model/`, exact operations are in `src/geometry/`, and the scene representation
is built by `src/app/workspaceView/renderFigure.ts`.

## The exact model and numeric visualization

`src/math/` uses rationals on `BigInt` and finite sums of radicals Σ cᵢ√rᵢ. Coordinates,
vectors, products and semantic predicates stay exact wherever possible.

- The sign of a radical sum is certified (fixed-point root bounds); an unresolved sign is
  refused, never guessed.
- The set is a field: division is written out for up to four independent radicals. Radicals are
  not independent by default (√6 = √2·√3), so radicands are compared multiplicatively first.
  Beyond four generators the division says it did not compute instead of suggesting the number
  is outside the set.
- Number formatting (`src/math/format.ts`) preserves arithmetic precedence and groups the
  completed coefficient before the common scale is appended; it never introduces symbolic algebra.

Not all on-screen geometry belongs to this class:

- the camera and Three.js work with `number`;
- the net's layout and the projection's basis use normalized vectors and `number`;
- visibility uses small tolerances for stability near tangent positions;
- a click on a flat drawing is translated back into space and stored as a relative definition;
- a length not expressible in the supported radicals gets `≈` in its label.

"Exact" in code and documentation refers to the exact model or an exact predicate, never to a
pixel position.

## Dimensions and the magnitude of length

Geometry is always computed in dimensionless coefficients, and a magnitude is restored where the
result is presented. `MeasureScale` has three kinds that differ in a label and a normalizing step:

- `plain` — numbers as they are, no label;
- `symbol` — coefficients of an unknown `a > 0`; the solution begins with the step `X=x/a`, so the
  pupil sees where the dimensionless numbers came from;
- `unit` — an ordinary unit of length (mm, cm, dm, m); coordinates are already real numbers, so
  there is no normalizing step, only a label.

Length is first power, area second, volume third; angles and ratios are dimensionless. A plane
equation is not a length: `symbol` rewrites it in normalized coordinates, `unit` labels nothing.
Coordinate-equation emitters choose variable symbols structurally: X/Y/Z in
symbolic scale, x/y/z otherwise; finished TeX and point names are never rewritten with a
token-matching regex. The unit is stored as a code and labelled at output time; `a` is a
mathematical variable (italic), the unit upright. A full algebra with independent `a`, `b`, `h`
is deliberately absent. Code: `src/math/dimension.ts`, `src/solve/dimensions.ts`.

A given is stated in the same magnitude as the answer it leads to ("edge length = 4 cm" beside
"V = 48 cm³"). `ParamDef.kind` decides what gets a label: `'expr'` carries its declared power of length (first by default), while `'choice'` is not
a magnitude (side count, origin) and stays bare under every scale. Every place that labels a
template parameter branches on that kind, never on a list of parameter keys, so a new numeric
parameter needs no change elsewhere. A round body states its sizes inside its own description;
only a number is labelled, a name or a frame-reading coordinate triple stays bare. The task-book
previews entries in plain numbers; the magnitude belongs to the document they are opened into.

## Lines and vectors

**Edges are not constructions.** The hull's faces are the sole source of topological edges (D-030).
`Scene.segments` stores only the teacher's own constructions, while an edge's presentation
(colour, thickness, extension, arrow end) lives in `edgeStyles`, keyed canonically by the two
endpoints. Deleting a construction therefore never changes the wireframe, and the scene, the net and
the projection get the same edges. The scene refuses a second segment over an edge (one line must not
have two colours and two answers to "is it visible"), and an edge can be neither hidden nor deleted
(D-055). An arrow at end `b` makes a directed vector; a vector and an extended line are mutually
exclusive, enforced by the store and the parser. One naming rule (`src/app/segmentNames.ts`) covers
edge, extended line and vector everywhere, so no panel calls a line by a second noun.

**The coordinate frame** (`src/model/coordinateFrame.ts`, D-102) is a reference of every scene: a line in a
definition may be an axis, the origin is a definition of its own, and the vectors i, j, k are a view switch
drawn with the axes, not scene objects.

**Constructions by lengths** keep a typed exact length or its two source points, the ordered ray
or base, and for a triangle the supporting plane and the chosen side of the base, oriented by
the face's cyclic boundary when the plane is a face (`src/model/lengthConstructions.ts`).

**Continuation.** "Extend the line" is one `ObjectAction` for an edge and a segment (D-072); the
arrow direction stays an inspector choice. The 3D scene and the orthographic drawing both draw the
dashed continuation by one rule — far enough to leave the figure, at least half the line's own
length, never endless, and far enough to reach whatever stands on the line
(`src/geometry/continuation.ts`; a trace past the line's end must not look off the line). The
span is a share of the line's own length, so space and the flat drawing agree (a parallel projection is
affine). Dashes, click picker and both halos take that one span (`Viewport.lineSpan`; on the flat drawing
one `ProjectedContinuation` record). A point beyond a vertex is an ordinary `on-line` point with a share
outside [0, 1]. The net draws no continuations: a line leaves the developed surface after the first fold.
An arrow on an edge does not shorten it (an edge ends at a vertex where others meet); a drawn vector
does.

**Flat drawings.** A line's thickness on the net or the projection is a CSS class, never an SVG
attribute, because widths live in CSS and a presentation attribute loses to any CSS rule; width tests
must assert the browser-computed width. Where two lines land on one place the place keeps the visibility
of the best line, and the surviving line is the teacher's drawn one (its colour and arrow are a
statement nothing else makes).

**Crossings a click snaps to** (`src/model/crossings.ts`) are collected over both drawn lines and hull
edges, and every line against every face plane, over the span a drag allows, keyed by the canonical edge
key, not a segment id. Hidden lines are left out, so a click cannot be pulled to a crossing with an
invisible one; a line the statement names keeps its crossings. A numeric shortlist stands in front of the
exact solves (thousands of pairs on a 40-vertex figure) with tolerances far wider than rounding, and the
exact computation has the last word; `crossings.test.ts` compares the result with an exhaustive pass over
figures and their webs of ratio points, because the shortlist may never lose a real intersection. A
candidate captures a click within a fifth of the line's length, and the template-library sweep checks
that the nearest candidate beyond an edge stands over half an edge away, so a click on an edge is never
pulled to a crossing past its vertex.

**Parallels and projections** share a pure core, `src/model/parallelPlans.ts` and `parallelLine.ts`
(the geometry's refusals are the core's own sentences, so the press and the construction task
cannot disagree; wording and selection are added by `src/app/parallelConstructions.ts`). A line through
a point parallel to another is drawn as the chord it cuts from the body; its ends are existing vertices
or `cross-lines` / `cross-plane` points with an `along` direction. The result is an ordinary drawn
segment; its dash means "hidden from here" (D-070) unless the teacher sets that drawn segment dashed over its
whole length (`Segment.dashed`, in the scene, the projection and the net alike). Projection along a
direction is the same intersection turned round (`cross-plane` with `along`); a moved polyhedron section
is read from the section so images follow it, a moved round-solid section is refused. A segment between
two lines parallel to a third is two such intersections. All store only points and segments.

**Face colour** (`Scene.faceStyles`) is presentation of a hull face keyed by the sorted vertex ids
(face identity is cyclic and orientation-free); nothing cascades and a key the hull lost colours
nothing. "Normal" is the absence of a record. It reaches the scene, the projection and the net, and
"Fill surfaces" removes it everywhere except the net (D-005), deliberately unlike a section's fill, which
is the teacher's own mark and keeps its group in the scene. Display traversal of a face is canonical; older `on-face` definitions convert to the canonical basis on read.

A **surface route** through two adjacent rectangular hull faces is stored as a dependent crossing point whose face and endpoint references determine the folded strokes and exact developed length.

**Circles** (`Scene.circles`) are defined by a face, three points, or a center and radius in a named plane.
`src/model/circles.ts` resolves the center, normal and squared radius, and reads a circular section’s live
contour from its cutting plane and body. A face circle stays a circle on the net (rigid motion) and an ellipse in the
orthographic drawing. Points on it use `PointDef.on-circle` (rational stereographic half-chart),
`cross-circle` records an ordered intersection branch and never jumps to a tangent when the second
vanishes. Placement is shared by previews, clicks and context placement (`app/circlePlacement.ts`); an
edge-on view refuses an ambiguous placement. Semantic circle actions (`app/circleConstructions.ts`) are
planned atomically as one undo step, reuse equal definitions, and a semantically different point at the
same place blocks the named construction with an explanation (reusing a coincident midpoint could lose
tangency after a resize, a twin would hide the conflict). An incircle and circumcircle with one centre
share a `face-common-circle-center` assertion that the resolver rechecks on every resolve. Circle
identities share the dependency graph: removing a circle removes dependants with a named confirmation,
independently defined centres and feet survive.

**Round solids** (`Scene.bodies`) are a second kind of body (D-001): the scene holds reference points and
a radius definition (expression, distance between two points, distance to a face plane, a face circle's radius,
or another body's radius times an exact factor, so bodies form one graph and a cycle is refused);
`src/model/bodies.ts` resolves axis, centre and radius squared and refuses in words. The sphere centres of a
polyhedron (linear for the circumscribed one, face areas in the field for the inscribed one) and of a cone are
point definitions (`src/model/sphereCenters.ts`); "inscribed in / circumscribed about" is recognized exactly from
the current geometry (`src/model/bodyRelations.ts`) and drops from the name when an edit breaks it (D-013).
Surface points and bodies are one dependency graph with stable `body-N` ids. Rebuild and deletion propagate
through both, and a placement chart maps each surface point to the cylinder, cone or frustum net (a frustum's
circle radius is linear in the height share). Line–sphere intersections keep their branch along the defining
line and share the circle's exact quadratic. The sphere's silhouette is a conceptual
outline that polyhedron faces do not dash; the equator (D-083) is omitted when the view runs nearly along
its axis. The axial section of a cylinder or cone is one exact undoable plan (`on-body` points at u = ±1
plus the apex); there is none for a sphere (no distinguished plane, D-083). A round template has no
vertices, so "add vertex" is replaced by "Start a separate polyhedron".

`polyhedron-center` is a semantic `PointDef` that re-recognizes central symmetry or a regular tetrahedron
on every resolve and fails explicitly otherwise, never returning the centroid under a stronger name. An
auxiliary point made during a segment's construction stores its origin and is removed with the lines only
if orphaned; bulk cleanup is one history action. A segment selected in the inspector is transient UI state.

`triangle-point` (centroid, incentre, circumcentre, orthocentre of any three points), `bisector-foot` and
`common-perpendicular` are semantic `PointDef`s on any points of the scene (`src/model/triangleCentres.ts`, sharing the
arithmetic of the face circles); a degenerate triangle, parallel or meeting lines and a side length outside the exact numbers
are refused in words. The sum and difference of vectors reuse `translate`. No solver reads these points, so
`src/model/frameView.ts` leaves them out and a task that names one is refused in words.
Polygon images follow their source and operands through translation, central symmetry or a fixed signed homothety factor.

An auxiliary triangle or polygon keeps its cyclic list of point references, and exact resolution
checks planarity and strict convexity after each edit (`src/model/polygons.ts`, D-039).

## Plane sections

A section (`Scene.sections`) is a construction of the same rank as a face circle. The scene holds the
**cutting plane** (the construction the teacher gave it by, plus a `shift` if the plane was moved) and
**what is cut** (`target`: a round solid; absent means the polyhedron). The shape is never stored
(D-092); `src/model/sections.ts` produces the geometry.

**A plane is a `PlaneRef`** (D-097, `src/model/planeRef.ts`): flat point ids plus a form code. No form
means through three points, in the order the teacher named them; `parallel-line`, `parallel-lines` and
`parallel-plane` name a plane by what it is parallel to, `perpendicular-line` by the line it is perpendicular to. A point definition writes its plane the same
way (`cross-plane`, `foot-plane`, `reflect-plane`). Flat ids keep every generic dependency mechanism
(deletion cascade, renaming, parser reference checks, forced visibility of task-field points) correct
unchanged; only the readers that interpret a plane go through `planeRef.ts`, which also refuses in words
a construction that fixes no plane (D-069). A plane in space (and the points built on it) may also hold normalized equation coefficients or name a
coordinate plane (no points, `coordinate-xy|yz|zx`) or the plane through one point perpendicular to an axis
(`axis-perpendicular-x|y|z`); a section of a body, a task field and `reflect-plane`/`normal-offset` cannot hold these
forms, and the solvers refuse them in words (D-102). The tangent plane of a cylinder or a cone at a lateral point is the same kind of form (`tangent-generator`, normal (u × v) × u: exact, no radius); a sphere's is the plane perpendicular to the radius. The tangent plane starts from the body: a press on its surface places the point and builds the plane in one step (`add-tangent-plane-at`).

**A plane in space** (D-103) is a section whose `target` is `'space'`, offered in every scene (beside a body its actions follow the section ones and a face or a section is also a plane operand),
with a Greek `name` (a coordinate plane has none and is called Oxy, Oyz or Ozx on every surface). Its geometry is a `window`: the exact plane plus corners derived from the points of the
scene, one size for every plane, reaching past every point and the radius of every round solid, and a chosen plane hints past it (`src/geometry/planeWindow.ts`), so it has no measures and never moves the view. `on-plane` (a point by two of its
coordinates) and `translate` (a point moved by a vector) are the point definitions that build on it;
`src/model/relations.ts` answers how two points, lines and planes stand to each other, and `src/app/planeConstructions.ts`
builds the lines and feet and plans «Show the coordinate planes», the one action (`add-coordinate-planes`, one history step, each plane its own palette colour) that every button for it asks. The solver learns none of it: `solverFrameView` strips these objects.

**The geometry is a tagged union**: a polygon, or a circle with `radiusSq` (a cut of a round solid
perpendicular to the axis, or any plane of a sphere; an axial plane gives a rectangle or triangle, as does
a plane parallel to a cylinder's axis or through a cone's apex).
Calling a circle a polyline would be the approximation the platform refuses (D-069), so every reader
answers every branch. An oblique cut of a cylinder or cone is a third branch, `conic` (ellipse, parabola or
hyperbola, classified exactly by the angle of the plane against the axis and the cone's half-angle): no
vertices and sides, no area task, no net, no translation, and an area only for an ellipse that lies whole in a
cylinder, exact when its root is, else marked `≈`. A contact (a touched vertex or
edge, a sphere's tangent point, a cone's apex, a generator of a cylinder or cone) has zero area and is a section's `contact` outcome, not
an error: it is drawn as a marked point or segment, offers no vertices-and-sides, and a form that would
build a new section on it refuses in the same words. A scene made only of round solids says there is no
polyhedron to cut.

Bodies are related by what the geometry says now, never by a stored fact (D-013, `src/model/bodyRelations.ts`).
Two cones with one apex and axis, or two polyhedra that are images of each other under the homothety about a common
corner, are similar with the exact ratio of heights k; the claim is dropped when an edit breaks it. The part cut off
by a section parallel to the base is an ordinary new cone (its centre and radius written against the section's plane,
so it follows the plane when the slider moves it) or the side polyhedron holding the apex. **Pour to a level** makes the
horizontal section and the part below it in the fixed water colour: a cylinder, a frustum or the similar cone follow
the slider, and so does a polyhedron: its corners are points on the edges that slide with the plane while it crosses the
same edges, and the pour is repeated, the earlier corners and sides removed, only where the plane passes a vertex. The
slider of a horizontal plane runs upward to the right whichever way its three points are named, and sits on the water
as well as on the section. The filled share (`src/model/liquidFill.ts`) and k, k², k³ are read from the geometry and sit behind the
closed reveal with the other measures (D-059). The vertices, edges and faces of the hull and V − E + F come from
`src/model/eulerCounts.ts`; `tetrahedron-box` is the point (x + y + z − w) / 2 of the parallelepiped a tetrahedron
completes to. The solver does not read the objects of this paragraph.

**Identity** comes from the whole definition (D-039): target, form and the plane's key, which forgets the
orders a construction does not mean (three points sorted, two parallel lines in either order, refs of a
parallel plane sorted) but keeps the roles. The same plane asked for twice is one section; the same plane
through a prism and an inscribed cylinder is two. The stored order of three points exists only to name
the object ("section MNK"); a moved plane is "section ∥ MNK" because "MNK" would assert
a plane through those points (D-013); a plane by parallelism is named by its construction, and the name
carries the solid when there is one.

**One walk per body kind**: `src/geometry/section.ts` for the polyhedron and `src/model/solidSection.ts`
for a round solid, the same functions a solution step calls, so the object list and a presented proof
cannot disagree. Each corner records where it came from (a figure vertex, an edge it lies inside, or a
surface definition on a round solid). A round-solid corner's name is proposed (15° ladder first, D-013,
then chart coordinates) and then verified by resolving it, because the chart projection drops the offset
along the axis and a point on the top rim would otherwise get the coordinates of the point below it; a
corner no definition names is `null` and the press refuses. Area comes from the shared measures
(`src/model/measures.ts`; a circle adds circumference and radius).

**Drawing.** A polygon outline goes through the ordinary visibility pipeline. A circle lies on the round
solid's surface where "inside the body" is false, so it asks the surface-own question first (as a base
outline does) and carries its own copy of the solid, so it still halves correctly when the body is hidden
(hiding never spreads, D-055). The fill is translucent in its own group and **"Fill surfaces" does not
remove it** (a section is the teacher's mark, not a claim about opacity; contrast face colour). The
projection splits sides/arcs by the shared rule; the net lays a polyhedron section's chords on each face
with the ordinary coplanar-segment mapping (no closed contour, the faces moved apart), and unrolls a
circular cut as a line across a cylinder's rectangle or an arc on a cone's sector; a sphere has none.

**Picking.** Outline is a thin target; the fill is an area target, and among area targets **the cut comes
before the figure's own surfaces** (a section lies inside the body so depth order would give every press
to the face in front of it). The flat drawings follow: the fill takes no pointer events and the region is
decided geometrically, placed after thin targets and before the face. `e2e/section-picking.spec.ts` sweeps
a grid inside the polygon and along its sides.

**Hiding and removal.** `hidden` as for every construction (D-055), but the task override does not reach
a section: its polygon is normally the answer (D-059) and a revealed step draws the cut from its own cue.
A section depends on every point of its plane's construction and on its target solid; removal goes through
the ordinary cascade and named confirmation (D-047), deleting the section takes only the object, and the
status line says its vertices stayed. Confirmations come from one record, `Removal`
(`src/app/removal.ts`, `src/model/removal.ts`): the difference between the scene before and after, so a
new kind of dependant is covered the moment the reducer removes it. `removal.regression.test.ts` sweeps the library
and every deletable object for agreement of dialog, reducer and notice.

### The letters a section is given

"Construct vertices and sides" (`src/app/sectionConstructions.ts`, asked by panel and reducer alike, D-072)
turns the cut into named points and ordinary segments. A corner's definition is read off its record: inside an
edge it is `cross-plane` written with the section's own `refs` and `form` (D-097), on a round rim the surface
definition, on a figure vertex that vertex itself (D-039). The section's own corners are recognized by plane identity, so a rebuild after a move or a figure change finds them however the construction was spelt.
Equal points are reused, new ones get suggested names so a solution can call corners what the drawing calls
them, and the press is one undo step. A side along a figure edge is not doubled (the hull owns it). Once sides
exist the section stops drawing its own line over them, decided where the drawing is assembled so all three
drawings agree. Sides follow the section's colour and thickness (a hand-recoloured side is overwritten
deliberately: it is part of the cut) and lead back to their section. "Remove vertices and sides" counts only the
section's own construction (a corner on a figure vertex belongs to nobody); corners carry `origin: 'segment'`,
so removal takes them away once nothing else, such as the statement or a task field, holds them. After a figure change or a move, "Rebuild vertices and sides" replaces this section's stale
`cross-plane` leftovers. A point beyond the ends of a line the drawing does not continue gets a remark and a
warning (`src/app/lineReach.ts`), never a prohibition.

### A round solid's own two cuts

A cylinder and a cone offer "Construct axial section" (plane through the axis and the rim point at 0°,
reusing the "point on the base circle" point) and "Construct transverse section" (three exact lateral
points half-way up) in the solid's inspector; both are ordinary section objects, removed by ordinary
deletion. There is no command that stores a snapshot of an answer (D-092). A sphere has neither (D-083).
A circular cut has no corners, so it offers "Construct center" (`foot-plane` for a sphere, `cross-plane`
of the axis against the plane for a transverse cut).

### How a section is built

A section is built by naming its plane, and every route refuses in the same sentence because all share one planner and the exact outcome the resolved object uses: three points on the drawing (an action of every point, D-093), the
"Section" form of "+ Add an object" (the only route that picks the solid to cut: nothing guesses a target from
where the points landed), a line and a point or two non-skew lines (one planner fixes which three points are stored), and the parallelism actions. A section operand is rewritten into the plane
parallel to it instead of nesting one plane in another, so deleting a section never breaks another; a moved
section is refused as an operand.

Task and object reach each other both ways: a section task's plane field offers "Construct a section in the
drawing", and the section's inspector offers "Find the area of this section". The press obeys the task's target
(a cylinder task puts the cut of that solid on the drawing, never a polyhedron polygon under its name). Only the
section task's plane field accepts a parallelism construction (`SlotSpec.planeDefinitions`).
One function is the only place that asks "which section does this field speak about": the
object is recognized by plane identity and target, never recorded twice (D-061, D-039), and a moved plane is
another plane.

### Moving the plane parallel to itself

"Translation" in the section inspector moves the plane across the whole body (which polygons can be a cube
section). The id stays (D-039); `SceneSection.shift` is a property of the object.

- **The shift is a rational share of the body's extent, not a distance**: the plane stands at
  n·x = n·P₁ + s·(hi − lo), where lo and hi are the extremes of n·x over the body. No normalization and no
  root, so the moved plane stays in the exact field (D-003), and a later change of dimensions moves it
  proportionally. For a polyhedron the extremes are at vertices; a round solid is moved only where every
  parallel plane is still a drawn cut (any plane of a sphere when the root is exact, a plane across the
  axis of a cylinder or cone), otherwise the move is refused in one sentence and the inspector shows it
  instead of a slider (D-069).
- It is applied before either section walk, so polygon, net chords, projection, area and the
  contacts at the ends of the range all follow. Picking is untouched (D-073).
- **The slider writes only exact stops** (`src/app/sectionShift.ts`): multiples of 1/48 in range, 0, and
  rational range ends. "Reset" writes no field at all (one plane, one spelling). The reducer accepts any
  rational share, refuses a non-zero one where the move is refused, and always accepts 0.
- **One gesture is one undo step** (a `gesture` key coalesces the whole drag or arrow-key run); moving the
  plane does not invalidate a prepared solution (sections are not part of the question).
- A moved section keeps no task link (the field's plane is no longer its plane), "Find the area" is
  disabled with its reason, its letters are built on the moved cut with the same `shift`, and "Construct
  center" of a moved circular cut waits. A malformed share in a document is an error (D-075), since a
  section silently drawn on another plane would change the mathematics.

## A teacher's marks

A mark (`src/model/marks.ts`, `markDefinition.ts`) is a claim the teacher draws on the figure: an angle, a right
angle, equal segments or parallel lines. It is checked by the exact model (dot, cross and squared-length sign tests
in `Rad`), refused in words when false at creation, and kept with its reason when an edit later makes it false, in
which case it is neither drawn nor pickable. Its id comes from its definition, not from its count of arcs, ticks or
arrows; segments of exactly one length take the same ticks, a longer one the next count. `Scene.marks` is absent when empty, and a mark goes with any point it names. Marks are made from the action lists and from the Mark route of Add construction.
The plane angle of a dihedral uses two dependent perpendiculars from a point on the common edge,
oriented by one point in each half-plane.

## The name of a point

A point carries one name written in three notations, kept together in `src/math/format.ts` so they cannot
drift. The stored name is ASCII (`A1`, `P10`): an identifier everywhere it behaves like one (document, ids,
share link, the name field and its label, every parse, comparison, ordering and search; face traversal is
chosen over stored names because a collator sorts `₁` by rules of its own). Everything a person reads shows a
subscript (`A1` → `A₁`), funnelled through one display function for model phrases and a single
translation of `RenderFigure` names (`workspaceView/renderFigure.ts`) for all drawings. Inside a KaTeX formula a Unicode subscript is a
letter of its own, so formulas use their own form (`A_{1}`); where one name is read in both places (a section's
vertices) both forms come from one name from one rule. Search reads a name back to its plain form.

## The sign of an exact number

A negative value is written with the minus in front of the fraction bar («−⅓»), because
`\dfrac{-1}{3}` reads as an unfinished division; the sign leaves the numerator only when every summand
carries it. A minus in front binds looser than a product or a power, so the value is bracketed as a factor,
subtrahend or power base (grouping follows the sign of the exact value, not the shape of the string). `src/math/precedence.test.ts` sweeps numerators, denominators and radicands and evaluates every
printed record back through KaTeX.
