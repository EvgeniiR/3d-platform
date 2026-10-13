# Stereometry lesson workspace

An interactive workspace for preparing and presenting upper-secondary solid geometry
lessons (grades 10–11), from foundational exercises to advanced exam preparation. Every measurement is exact: rational values,
radicals, and symbolic `π` stay exact from construction through solution — no floating-point
approximation, no plausible-looking wrong answer. A decimal appears only where it is
explicitly marked as one.

It keeps the construction, problem statement, exact solutions using school geometry, the trace method for sections, volumes or coordinates and vectors, and
classroom presentation in one document. A teacher can prepare a figure, connect the
statement to its objects, and then reveal the answer and each explained step in front of
the class.

**[Open the live platform](https://mathplatform.app/stereometry/)**

The interface, built-in help, problem library, and solutions are available in Russian and
English. The web version opens in Russian in all fifteen former Soviet republics, or when
Russian is among the browser’s preferred languages; otherwise it opens in English. Use the
language switch (**Русский** / **English**) under **More ▾** → **Settings of this device** in the top bar to remember your preference.
Switching language reopens the saved lesson; temporary annotations and revealed solution
steps reset. Your own names and problem statements stay as written. Offline, automatic
selection uses the browser’s language preferences. Repository documentation and source code
are in English.

![Opening a library task and revealing its exact step-by-step solution](docs/assets/readme-demo.gif)

## From a problem to a classroom explanation

1. **Start with a figure.** Choose a school-geometry template and the data given in the
   problem: edges, diagonals, base radii, slant heights, angles, or three sides of a
   triangular base. A general tetrahedron can be defined by its six edges. You can also
   enter a closed convex polyhedron manually.
2. **Make the required constructions.** Add dependent points, segments, vectors,
   circles, sections, projections, or round solids.
3. **Write the statement.** References in the text stay connected to the mathematical
   objects they name.
4. **Choose the target.** The solver reads structured task fields rather than trying to
   infer mathematics from prose.
5. **Choose an explanation.** Select **Solution method**. Available methods provide a complete
   derivation for the current data; an unavailable method explains the missing support.
6. **Present the solution.** Reveal the exact answer and the annotated derivation one
   step at a time. Worked formulas include substitutions so the class can check each
   transition. Switch methods to discuss
   another argument for the same task.

The drawing is part of the explanation, not a decorative preview. Solution steps can
highlight the points, vectors, planes, angles, perpendiculars, and sections used in the
current argument, and a step with a natural viewpoint turns the camera to it on request —
along the edge of a dihedral angle, face on to a triangle.

## Designed for teaching

- **Exact where the mathematics is exact.** Rational values, radicals, and symbolic
  `π` remain exact in the model and solution. A decimal is shown only as an explicitly
  marked approximation.
- **One construction in three views.** The spatial scene, drawn in perspective or in the
  parallel projection textbooks use, net, and orthographic
  projection share the same mathematical objects and keep selection, constructions,
  labels, and solution cues coherent. **Show in a plane** stands the orthographic
  drawing on a step's own plane beside the figure, with the step's triangle or angle in
  true shape, lettered and marked.
- **A separate page for schematic, textbook-style drawings.** The **Sketch**
  view is a flat, non-rotating page for the loose points, hidden-behind-a-plane lines, and
  angle marks a textbook uses to illustrate a problem. It can stand beside the 3D figure —
  the same **figure alongside** toggle the net and the projection already use — so a schematic
  can be drawn while looking at the solid it describes. It is deliberately outside the
  exact model: no convex hull, no solver, no coordinate export — see
  [Deliberate limits](#deliberate-limits).
- **Relationships survive edits.** A midpoint, projection, point on a surface, section,
  or inscribed body is stored by its definition instead of frozen screen coordinates.
- **Answers appear deliberately.** Computed measurements, solution steps, and the final
  answer remain hidden until the teacher reveals them. Task-specific conclusions, such as
  the shape of a section or a zero distance, appear inside the revealed steps; method
  limitations remain visible before disclosure. Once the answer is shown, **Update answer as
  you edit** keeps it on the board and recomputes it exactly while the teacher moves a point
  or types a dimension; any other change of the task hides it again.
- **Other numbers for the same problem.** **Problem variants**, beside **Solution walkthrough** at the bottom of the **Problem** column, takes the
  task on the board and finds as many equally hard versions with other dimensions as you ask for
  (2 to 40) — the same figure and question, an answer of the same kind, a solution of the same length
  and the same kind of numbers at every step. It prints one card for each variant, two or four to an A4
  page, with the figure if you like, and an answer key — both, the cards alone or the key alone; the
  browser's print dialog sets the number of copies and can also save a PDF. Each variant can be
  replaced or removed, and you can add variants of your own dimensions; the dialog names the numbers
  it warns about on the variant's card. When fewer equally hard variants exist than you asked for,
  the dialog says how many it found and the found ones can repeat on the free cards. The set is saved
  with the task when it is printed or first edited, so the answers can be printed again later; if the
  task changes, the set is marked out of date. A task whose answer does not depend on the dimensions
  has no variants. The button stays visible when unavailable; hover over it to read the reason.
- **The solution walkthrough explains the solution beside an editable drawing.** The
  **Solution walkthrough** button of the problem column prepares the solution from the saved
  data and opens a large card with the statement and the steps next to the drawing; the
  answer and the steps stay hidden until requested. Nothing is read-only: the tool rail,
  annotations and the **View** list stay, and a construction drawn during the walkthrough that
  the task does not name leaves the steps where they are. The card names what was drawn
  and returns the drawing to the start of the walkthrough in one undoable step; leaving offers
  to remove or keep it. Folded, the card leaves a step remote under the drawing. With **Reveal
  steps in two taps** a step opens its question first — title and cues — and its computation on
  the next press.
- **Explain directly over the scene.** **Annotations** opens temporary pencil strokes, a
  translucent marker and text over the live figure. Notes stay fixed to the screen while the
  teacher returns to **Back to figure**, changes the camera or builds another object. **Hide
  annotations** and **Show annotations** keep the same notes and history; **Clear** is
  reversible. Notes are temporary: they are not saved, exported, shared or restored after a
  reload or another task. For a drawing that belongs to the lesson, use **Sketch**.
- **The drawing can be sized for the back row.** **View ▾** → **Labels** → **Size**
  offers **normal**, **larger** and **large**, with readable labels from the default size.
  A step enlarges the whole readable drawing —
  vertex names, point markers, line widths and arrowheads — on the spatial scene, the net
  and the orthographic drawing alike. It is saved with the lesson and is never applied on
  its own, so the class sees the drawing the teacher prepared.
- **A dark theme for work at the computer.** **More ▾** → **Settings of this device** → **Theme** switches the whole
  interface and every drawing at once. The platform opens light, the theme that holds its
  contrast on a projector; the choice is remembered on this browser and is not part of the
  saved lesson.
- **The lesson remains usable offline.** Drafts and named lessons are stored on the
  device. An account, synchronization, sharing links, and the public task book are optional.
- **Desktop and interactive-board workflows are first-class.** Important actions have
  visible mouse and touch routes without depending on hover, keyboard shortcuts, or a
  context menu.
- **The first drawing comes with practical guidance.** Start from the welcome or open
  **Help** → **First drawing** to practise constructions, build a section by the trace
  method, compare views, and solve a library task. Guidance highlights the next action
  on the real workspace. Practice preserves your ordinary lesson and undo history;
  it can be resumed during the same page session but disappears on reload.
- **Help connects the first drawing to lesson preparation.** Its overview offers direct
  routes to construction, setting and solving a problem, and saving and walking through a
  lesson. Six reference topics cover input, construction, solving, drawings,
  saving/walkthrough, and troubleshooting. Illustrations and switchable examples work
  offline. Input practice lets you try exact expressions and see errors before using
  them in a construction.
- **The library separates personal work and ready-made tasks.** A clean start opens the
  task book; existing work opens the personal collection. Publication management stays
  alongside those collections in the library window.

![The spatial figure and its net in the authoring workspace](docs/assets/readme-net.png)

## Supported today

### Figures and constructions

- cubes, cuboids, regular prisms and pyramids, a regular tetrahedron, and a regular
  octahedron;
- general parallelepipeds (right or oblique), triangular prisms, pyramids over a
  parallelogram or a triangle, and tetrahedra, defined by base dimensions, a height
  or lateral edge, and a named projection point; a tetrahedron may also be defined by
  its six edges;
- right prisms whose bases are isosceles trapezoids;
- manually entered closed convex polyhedra;
- cylinders, cones, and spheres, including bodies defined relative to a polyhedron;
- a polyhedron on chosen points — “polyhedron with vertices at the centres of the faces of a
  cube”: select a point, press **Construct a polyhedron on selected points…**, point at the
  others and press **Done** (four at least; Ctrl/Cmd + click gathers them directly too). It
  is stored as its points and redrawn from their coordinates, listed with the other
  constructions, and can be coloured, thickened, hidden and deleted; points that span no
  body — one plane, a point inside — are refused with the reason. It is not a second figure:
  it is never cut, unfolded or given points on its surface, but its kind, volume and surface
  area can be found;
- dependent points on segments, faces, circles, and round-solid surfaces;
- face-circle tangency points, radii, diametrically opposite points, and exact
  intersections with a line named by pointing at it; click a circle to place a point or an
  endpoint of a segment, including outside the face on a circumcircle, and move a free
  point along its circle;
- **a construction that needs a second object is offered on the first one.** Select a
  point, a line, a face or a circle and its properties list what can be built with another
  object — **Construct the intersection point with another line…**, **Construct a section
  through this line and a point…**, **Construct a projection onto the face plane**. Press it
  and the platform
  asks for what is still missing: point at it on the figure, on the net or on the
  orthographic drawing, and the construction appears as one undoable step. What it built is
  then the chosen object — the new section, the new point — so its own actions are already
  on screen instead of the objects you named for it. Nothing has to be selected in the right
  combination first, and nothing needs a keyboard at the board — though Ctrl/Cmd + click
  still gathers the objects directly for a teacher working with a mouse, and the same
  buttons are then waiting;
- segments, vectors, perpendiculars, projections, symmetries, face circles, and exact
  plane sections;
- a plane section as an object of the scene, not only as a step of a solution: select a
  point, press **Construct a section through three points…** and name the other two on the
  drawing — or choose the same three points by name in **+ Add an object** → **Section** —
  and the polygon appears on the figure, on the orthographic drawing, and as chords across
  the unfolded net. What is stored is the cutting plane, so the section is rebuilt whenever
  the figure changes instead of freezing into a stale outline. A press anywhere inside the
  drawn polygon selects it — the cut is drawn over the face it crosses, so that is what the
  press names, while the face stays available outside the cut. It can be coloured,
  thickened, hidden and deleted like any other construction, and its area is shown only when
  you ask for it. A plane that misses the figure, or touches it at a single vertex or along
  one edge, says so instead of drawing something plausible. The shading survives **Fill
  surfaces** being switched off — a wireframe figure with a shaded section is how a textbook
  draws it. **Translation** in its properties moves the cutting plane across the whole
  figure, with a slider or step by step, in the walkthrough too — the cube's cut BDA₁ becomes a
  hexagon and a triangle again in front of the class — and **Reset** puts it back on its
  three points;
- one press, **Construct vertices and sides**, gives that section its letters: every corner
  becomes a named point — a vertex of the figure where it is one, and never a second point
  on top of it — and every side an ordinary segment, in a single undoable step. A side that
  runs along an edge of the figure is named rather than drawn twice, and once the sides
  exist the section stops drawing its own line over them. Those sides still belong to the
  section: they are drawn in its colour and thickness and follow it when either changes, and
  a side you press on offers **Go to section MNK** to take you back to the whole. Change
  the figure or move the plane and **Rebuild vertices and sides** appears: it clears what
  the old shape left behind and builds the corners the new one has;
- a round solid is cut by the same object: its inspector offers **Construct axial section**
  and **Construct transverse section**, and the **Section** form's **Solid to cut** takes any solid
  for a plane named through three points. The cut of a cylinder or a cone across the axis is
  a circle, an axial one is a rectangle or a triangle, and every plane of a sphere is a
  circle; an oblique cut of a cylinder or a cone is an ellipse, a parabola or a hyperbola,
  and the platform says so instead of drawing a plausible curve. A circular cut is measured
  by πr², carries **Construct center** in place of vertices, and unrolls onto the net as a
  straight line across a cylinder's sheet or an arc on a cone's;
- a section can also be built through a line and a point — “through edge AB and point M” —
  or through two parallel lines, started from either of them (**Construct a section through
  this line and a point…**, **Construct a section through this point and a line…**); and
  from the task: while **Plane section** has its three points, **Construct a section in the
  drawing** puts the cut on the drawing, and a section's own **Find the area of this
  section** fills the task the other way round. The two know each other afterwards: the
  section's properties name the field that asks about it, and pointing at that field in the
  statement lights the cut on the drawing. Building a section from a task uses that task's
  selected body;
- a section can also be given by parallelism: through a point parallel to a line or to two
  lines, through a line parallel to a skew line, or through a point parallel to a face or to
  another section — **Construct a section through this point parallel to a line…** and its
  neighbours on a point, a line, a face or a section. For two skew lines one press,
  **Construct a pair of parallel sections through this line and a skew line…**, builds both
  planes at once;
- any line can be continued past both ends as a dashed straight line, and points can be
  placed on that continuation — the first move of the school trace method. The dashes are
  drawn, and take a press, both on the figure and on the orthographic drawing; the net
  develops a surface, which a continued line leaves, and does not draw them. A polyhedron's
  own edge is continued the same way, and can carry an arrow to be read as a vector: select
  it and use **Extend the line** or the **Vector** switch in its properties. The edge stays
  the figure's edge — it is still not something that can be hidden or deleted — and its name
  follows what is drawn: “edge AB”, “line AB”, “vector A → B”. A point left standing
  beyond the ends of a line that is no longer continued is said so in its properties,
  rather than quietly hanging on the drawing with nothing leading to it;
- the point where two lines meet, built without aiming at it: select one line — an edge or a
  drawn segment — press **Construct the intersection point with another line…** and point at
  the second one. When they meet only beyond what is drawn, one press continues both lines
  and builds the point, as a single undoable step (**Extend lines and construct the
  intersection point**). Lines that cannot meet say why instead of producing a plausible
  point, and lines that meet where a point already stands — two edges at their shared
  vertex, say — name that point instead of dropping a second one on it. A click near a
  crossing snaps to it as before, and now does so on the figure's own edges and on their
  dashed continuations too; a line taken off the drawing takes its crossings off with it;
- a colour for a face of the figure: select it and pick from the same palette an edge or a
  segment uses. The colour shows on the figure, on the orthographic drawing and on the net,
  so “this face” can be pointed at without a laser pointer. It is presentation, not a
  construction — the face still comes from the hull — and it goes away with **Fill
  surfaces**, because an unfilled face has no surface left to colour (a section's own
  shading stays, being the teacher's mark rather than a claim about opacity);
- animated unfolding for polyhedra and cones, plus orthographic drawings and exact
  length labels;
- a flat **Sketch** page for schematic, textbook-style illustrations: points,
  segments/rays/lines/vectors, circles and foreshortened ellipses, angle and equality
  marks, a freehand "cloud" for an unspecified plane, filled or hatched areas, free text,
  and a single accent colour to pick out what is being talked about, with select/drag/
  marquee editing, snapping to grid and to existing points, lines and intersections, and a
  library of six ready-made textbook configurations to insert. It can stand beside the 3D
  figure so a schematic can be drawn while looking at the solid it describes. Full
  behavior is documented in
  [the architecture notes](docs/architecture.md#sketch-a-schematic-drawing-outside-the-exact-model).

### Exact solution types

- angles between lines, between a line and a plane, and between two planes;
- dihedral angles at an edge;
- distances from a point to a line or plane, and between skew lines;
- segment lengths and ratios of two lengths; the mutual position of two lines, with their
  common point when they meet; the ratio in which a plane — given by three points or by
  parallelism — divides a segment, and the length to the point where it meets a line;
- proofs that two lines are parallel or skew, that a line is parallel to a plane, that two
  planes are parallel, and that three segments meet in one point (with the ratios in which they
  are divided) — with a school proof by the criteria of parallel lines and planes and of skew
  lines where one exists; a false claim is refused in words, with what is true instead;
- plane equations;
- triangle areas and tetrahedron volumes;
- the kind of a convex polyhedron — the figure or one built on chosen points — the name
  a school gives it (“regular octahedron”, “right triangular prism”), argued from the exact
  coordinates of its vertices;
- the kind of a section polygon — “isosceles trapezoid”, “regular hexagon” — argued from
  exact coordinates, or a geometric proof for supported squares, rectangles, equilateral
  triangles and regular hexagons;
- plane sections and their areas, with point and edge contacts identified separately and assigned zero planar area;
- construction tasks: a section, a pair of parallel sections through two skew lines, a line through
  a point parallel to a line, the projection of a point along a line — answered by the construction itself, which the teacher can then put on the drawing;
- volumes and total surface areas: of a polyhedron — prism, pyramid, parallelepiped, or one
  built on chosen points — and of cylinders, cones, and spheres.

The built-in task library provides original training tasks covering school geometry and
computational components of advanced exam-style problems. Search and filters help choose a
figure, topic, learning level and supported solution method. Previewing a task leaves the
working lesson intact and keeps the answer hidden.

Geometric explanations use certified school-theorem arguments and cover the cube, boxes,
regular prisms and pyramids, and the regular tetrahedron and octahedron. Right prisms with
isosceles trapezoid bases have school volume and surface-area explanations (other general bodies are
solved by coordinates, and their sections also by the trace method; three similarity tasks on them
also have a geometric explanation); the trace method builds a
section face by face, continuing edges to the trace of the cutting plane, where the pure
construction reaches every face, then uses coordinates for area and polygon classification.
A regular octahedron’s geometric volume proof decomposes it into two equal square pyramids;
volume explanations for distances compute an independent volume before
changing the base. The coordinate and vector method supports
broader exact inputs, including the volume and surface area of arbitrary supported convex
polyhedra. Round-body tasks use school formulas and derive dimensions from the supplied
coordinate givens where supported. If a dependent construction needs an additional
justification, the solution states that limit explicitly.

Available methods depend on the current figure and task data. An unavailable method explains
what is missing; choosing it never silently substitutes another argument. The prepared
method is saved with the lesson. Switching methods hides the answer and steps while
preserving the construction and camera.

The library does not reproduce official exam papers or claim to generate proofs for arbitrary
multipart exam questions. Its curricular scope and source references are described in
[the school-methods research notes](docs/school-methods-research.md).

## Deliberate limits

This is a focused school-geometry tool, not a general CAD system or computer algebra
system.

- Polyhedra are closed and convex, with a protective limit of 40 vertices.
- Non-convex surfaces, holes, and multi-contour sections are outside the model.
- A document can use ordinary lengths, a conventional unit, or one positive symbolic
  scale `a`. Several independent symbolic parameters are not supported.
- Some oblique sections of round solids lie outside the current exact domain.
- Unsupported operations stop with an explanation instead of returning a plausible but
  mathematically false picture or answer.
- The **Sketch** page is illustration, not mathematics. Its points sit at plain screen
  coordinates, not the exact rationals and radicals the rest of the model uses, and its
  objects never pass through a convex hull or algebra of any kind; they never enter a
  solver, never appear in the statement's "pick on the drawing," and are never exported
  as coordinates. Its visual language (a freehand cloud, a warm ink palette) is
  deliberately unlike the exact scene, so a schematic is never mistaken for a computed
  figure.
- Desktop is the primary authoring workspace; an interactive board is the secondary
  classroom workspace. Mobile authoring is not a target workflow.

The reasoning behind these boundaries is recorded in the
[architecture decision record](docs/adr.md).

## Documents, sharing, and offline use

The default build is local-first:

- work is autosaved in the browser before any network operation;
- named lessons can be stored on the device;
- lessons can be imported and exported as files;
- the hosted page reopens without a connection once it has been opened with one: the last
  loaded build is served from the browser's own store instead of a network error page;
- a production build includes `dist/app.html`, a self-contained application that opens
  directly from disk without an account, server, or internet connection.

When cloud support is enabled, signing in adds synchronization across devices and short
links to immutable lesson snapshots. A shared lesson is a copy: recipients cannot modify
the teacher's working document.

An open hosted page checks for new builds and offers **Reload the page** or **Later**.
Reload becomes available once the current draft is saved on the device. Lesson content
survives; temporary drawing notes and solution reveal progress reset. A postponed build
stays quiet for that page session. Standalone files do not check for updates.

Use Save to name a problem the first time and update it on subsequent saves. Save a copy
creates a separate problem. Autosave continues to protect the current draft.

**Library** brings together ready-made tasks, saved lessons, and your publications.

- **Task book:** choose between ready-made exercises and teacher-published tasks, narrow
  them by task type, figure, solution method and level, read a preview, and then open an
  independent editable copy. Built-in tasks remain available offline. The star on a card, or **Favorites**
  in its preview, marks an exercise you teach from: marked tasks are starred, lead the
  list the next time it opens, and have a filter of their own beside the other filters.
  Without an account the marks stay on the device; signing in offers to carry them into the
  account, where they follow you from the desk you prepare at to the board you teach at.
- **Saved problems:** continue the current draft, search all saved problems, restore a recently
  replaced problem, or explicitly copy device work into the signed-in account. Recovery keeps
  the five most recently replaced works, one slot per work holding its latest state, and
  opens a separate copy. A draft this version cannot read — one written by a newer build,
  which you meet after a rollback or on a second computer — is put aside instead of being
  overwritten: a notice above the board offers the file straight away, and the record then
  waits in Recovery, where it can be exported or deleted. It is never opened here, because
  this version cannot read it.
- **My publications:** publish a reviewed snapshot under the public name from your
  profile, find its address, and inspect its opening count. Removing a publication from
  discovery keeps its address working; it can later be returned to the task book.

Sharing a problem and publishing to the task book are separate actions. Existing sharing
links never appear in the public catalog automatically. Profile name changes update all
public author labels; the account email remains private. Views count successful problem
openings, once per publication and browser per UTC day, excluding the signed-in author.
They are not a count of unique people.

Everyone can read task discussions. Signed-in users with a public name can like or dislike
built-in and published tasks, change or remove their vote, and post comments. Authors can
remove their own comments. Voting and discussion never change the lesson on the board.

## Run locally

You need Node.js 22 or newer, npm, and a modern browser with WebGL support.

```bash
npm ci
npm run dev
```

Vite prints the local address, normally <http://localhost:5173>.

Create the production and self-contained builds with:

```bash
npm run build
```

The command writes both the regular `dist/index.html` and the packed offline
`dist/app.html`.

## Optional cloud service

The client includes cloud features only when built explicitly with:

```bash
VITE_CLOUD_ENABLED=true npm run build
```

The same-origin Fastify and PostgreSQL service provides password, Google, and Yandex ID
authentication; synchronized per-account libraries; immutable sharing snapshots; a public
task book with profiles, opening counts, votes and comments; and server-side validation,
quotas, and conflict protection. The hosted build records four daily workflow totals and
counts unique visitors per day and over the last week, month, and three months, with their
country and region, and compares each period with the one before it. Visitors are
browsers, not people; crawlers and the operator's own browser are left out. A random browser token is retained locally and stored on the server only
as a daily hash for up to 90 days; it is never joined to an account. The place is looked up
from the request address in a local database, and the address itself is not stored.
The offline build does not send telemetry. The deployment owner can view those aggregates at
`#analytics` only after signing in with the server-configured account.

Read the [backend architecture](docs/backend.md),
[HTTP contract](docs/backend-api.md), and [deployment guide](infra/README.md) before
running it.

## Verify a change

The full local regression sequence is:

```bash
npm run typecheck
npm test
npm run build
npm exec playwright test
```

Cloud UI scenarios use their own deterministic configuration:

```bash
npm run test:e2e:cloud
```

The [testing guide](docs/testing/automation.md) explains the browser-test and
property-based coverage rules. Visible UI or geometry changes should also go through the
[teacher walkthrough](docs/testing/teacher-walkthrough.md).

## Codebase guide

| Path | Responsibility |
|---|---|
| `src/math/` | Exact rational and radical arithmetic, parsing, and formatting |
| `src/model/` | Scene definitions, dependencies, bodies, measurements, and validation |
| `src/geometry/` | Hulls, visibility, sections, nets, projections, and intersections |
| `src/solve/` | Task specifications and exact step-by-step solvers |
| `src/scene/` | Three.js rendering, picking, camera behavior, and dragging |
| `src/app/` | Document state, actions, persistence, sharing, and cloud synchronization |
| `src/ui/` | React workspace, inspectors, panels, dialogs, and walkthrough surfaces |
| `server/` | Fastify API, authentication, PostgreSQL storage, and maintenance |
| `e2e/` | Playwright workflows for desktop and interactive-board input |

New to the code? `src/math/rad.ts` and `src/math/rational.ts` are the exact arithmetic the
rest of the model builds on, and `src/geometry/visible.ts` is where that arithmetic decides
what a viewer actually sees. Start with the [architecture](docs/architecture.md) for the
current data flow and model boundaries, then use the [decision record](docs/adr.md) for
the rationale behind stable product and technical constraints. The
[contribution rules](AGENTS.md) define repository language, UX constraints, and required
verification.

## License

Copyright © 2026 Evgenii Romashkan. Released under the [MIT License](LICENSE).
