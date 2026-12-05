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

The interface, built-in help, problem bank, and solutions are available in Russian and
English. The web version opens in Russian in all fifteen former Soviet republics, or when
Russian is among the browser’s preferred languages; otherwise it opens in English. Use the
language switch (**Русский** / **English**) under **More ▾** → **Settings for this device** in the top bar to remember your preference.
Switching language reopens the saved lesson; temporary ink resets, while saved solution progress restores only after the current argument is validated. Your own names and problem statements stay as written. Offline, automatic
selection uses the browser’s language preferences. Repository documentation and source code
are in English.

![Rotating a cube, opening a library problem, and revealing the geometric solution and exact answer](docs/assets/readme-demo.gif)

## From a problem to a classroom explanation

1. **Start with a figure.** Choose a school-geometry template and the data given in the
   problem: edges, diagonals, base radii, generators, angles, or three sides of a
   triangular base. A general tetrahedron can be defined by its six edges. You can also
   enter a closed convex polyhedron manually.
2. **Make the required constructions.** Add dependent points, segments, vectors,
   circles, sections, projections, or round solids.
3. **Write the statement.** References in the text stay connected to the mathematical
   objects they name.
4. **Choose the target.** The solver reads structured problem fields rather than trying to
   infer mathematics from prose.
5. **Choose an explanation.** Select **Solution method**. Available methods provide a complete
   derivation for the current data; an unavailable method explains the missing support.
6. **Present the solution.** Reveal the exact answer and the annotated derivation one
   step at a time. Worked formulas include substitutions so the class can check each
   transition. Switch methods to discuss
   another argument for the same problem.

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
  labels, and solution cues coherent. **Draw in true shape** stands the orthographic
  drawing on a step's own plane beside the figure, with the step's triangle or angle
  lettered and marked.
- **A separate page for schematic, textbook-style drawings.** The **Sketch**
  view is a flat, non-rotating page for the loose points, hidden-behind-a-plane lines, and
  angle marks a textbook uses to illustrate a problem. It can stand beside the 3D figure —
  the same **figure alongside** toggle the net and the projection already use — so a schematic
  can be drawn while looking at the solid it describes. It is deliberately outside the
  exact model: no convex hull, no solver, no coordinate export — see
  [Deliberate limits](#deliberate-limits).
- **Relationships survive edits.** A midpoint, projection, point on a surface, section,
  or inscribed solid is stored by its definition instead of frozen screen coordinates.
- **Answers appear deliberately.** Computed measurements, solution steps, and the final
  answer remain hidden until the teacher reveals them. Problem-specific conclusions, such as
  the shape of a section or a zero distance, appear inside the revealed steps; method
  limitations remain visible before disclosure. Once the answer is shown, **Update answer as
  you edit** keeps it on the board and recomputes it exactly while the teacher moves a point
  or types a dimension; any other change of the problem hides it again.
- **Your own solution.** **Problem → Teacher’s solution** takes your steps — a title, an explanation, formulas
  built with a keypad, the objects a step lights on the drawing and the constructions it brings in — and an
  answer, for a problem the platform cannot solve or no problem at all. It opens on the same card as the
  platform's walkthrough, step by step, with the answer shown only when you press it. The card says the
  solution is yours and was not checked.
- **Other numbers for the same problem.** **Problem variants**, beside **Solution walkthrough** in the **Problem**
  tab, finds as many equally hard versions of the problem on the board as you ask for (2 to 40): the same figure and
  question, an answer of the same kind, a solution of the same length. It prints one card per variant (two or four to
  an A4 page, optionally with the figure) and an answer key; each variant can be replaced or removed and you can add
  variants of your own dimensions. The set is saved with the problem, and marked out of date if the problem changes. A problem
  whose answer does not depend on the dimensions has no variants; the button stays visible and explains why.
- **The solution walkthrough explains the solution beside an editable drawing.** **Solution walkthrough** opens a
  large card with the statement and the steps next to the drawing; the answer and steps stay hidden until requested.
  Nothing is read-only: a construction drawn during the walkthrough that the problem does not name leaves the steps
  where they are, the card names what was drawn and returns the drawing to the start in one undoable step. Visiting
  **Construction** retains the current step and its remote under the drawing; **Open solution** returns to the same step.
  With **Reveal steps in two taps** a step opens its question first and its computation on the next press.
- **Explain directly over the scene.** **Draw over** opens temporary pencil strokes, a
  translucent marker and text over the live figure. Notes stay fixed to the screen while the
  teacher returns to **Back to figure**, changes the camera or builds another object. **Hide
  annotations** and **Show annotations** keep the same notes and history; **Clear** is
  reversible. Notes are temporary: they are not saved, exported, shared or restored after a
  reload or another problem. For a drawing that belongs to the lesson, use **Sketch**.
- **The drawing can be sized for the back row.** **View ▾** → **Labels** → **Size**
  offers **normal**, **larger** and **large**, with readable labels from the default size.
  A step enlarges the whole readable drawing —
  vertex names, point markers, line widths and arrowheads — on the spatial scene, the net
  and the orthographic drawing alike. It is saved with the lesson and is never applied on
  its own, so the class sees the drawing the teacher prepared.
- **A dark theme for work at the computer.** **More ▾** → **Settings for this device** → **Theme** switches the whole
  interface and every drawing at once. The platform opens light, the theme that holds its
  contrast on a projector; the choice is remembered on this browser and is not part of the
  saved lesson.
- **The lesson remains usable offline.** Drafts and named lessons are stored on the
  device. An account, synchronization, sharing links, and the public problem bank are optional.
- **Desktop and interactive-board workflows are first-class.** Important actions have
  visible mouse and touch routes without depending on hover, keyboard shortcuts, or a
  context menu.
- **The first drawing comes with practical guidance.** Start from the welcome or open
  **Help** → **First drawing** to practice constructions, build a section by the trace
  method, compare views, and solve a library problem. Guidance highlights the next action
  on the real workspace. Practice preserves your ordinary lesson and undo history;
  it can be resumed during the same page session but disappears on reload.
- **Help connects the first drawing to lesson preparation.** Its overview offers direct
  routes to construction, setting and solving a problem, and saving and walking through a
  lesson. Six reference topics cover input, construction, solving, drawings,
  saving/walkthrough, and troubleshooting. Illustrations and switchable examples work
  offline. Input practice lets you try exact expressions and see errors before using
  them in a construction.
- **The library separates personal work and ready-made problems.** A clean start opens the
  problem book; existing work opens the personal collection. Publication management stays
  alongside those collections in the library window.
- **Interactive presentations.** The library opens each lesson in its own tab. The teacher can
  move a cutting plane through a cube or a pyramid, measure an angle, shorten a segment between
  two lines, unfold a route, or place coordinate axes. Each lesson pauses for predictions.
  Lessons with selectable parts list prerequisites and outcomes in a guide and open each part
  at its first question. The teacher can exit at any step or open a prepared example in the
  workspace at the end of a teaching route.
  Presentations work offline once cached.

![The spatial figure and its net in the authoring workspace](docs/assets/readme-net.png)

## Supported today

### Figures and constructions

- cubes, rectangular boxes, regular prisms and pyramids, regular frustums of a pyramid, regular tetrahedron and octahedron;
  general parallelepipeds, triangular prisms, pyramids over a parallelogram or a triangle and tetrahedra (also from six edges), right
  prisms over an isosceles trapezoid; manually entered closed convex polyhedra;
- cylinders, cones, frustums of a cone and spheres, including solids defined relative to a polyhedron;
- a **polyhedron on chosen points** (“vertices at the centers of the faces of a cube”): stored as its points,
  drawn with its own faces and named by its kind (“regular octahedron”), colored, hidden and deleted like any
  construction, and measured; a cube or a rectangular box is added on a face from “Add construction” →
  “Solid”; it is not a second figure, so it is never cut, unfolded or given points on its surface;
- dependent points on segments, faces, circles and round-solid surfaces; face circles with tangency points, radii,
  antipodes and exact intersections with a line;
- segments, vectors, perpendiculars, projections (also along a direction), symmetries, parallels, and a face
  color for pointing at “this face”;
- the remarkable points of any triangle on three points of the scene (centroid, incenter, circumcenter, orthocenter),
  the foot of an angle bisector, the common perpendicular of two skew lines, and the sum and difference of vectors —
  all exact, and a construction the exact numbers cannot hold is refused in words;
- **a construction that needs a second object is offered on the first one.** Select a point, a line, a face or a
  circle and its properties list what can be built with another object (the intersection point with another
  line, a section through a line and a point, a projection onto a face). Press it and point at what is missing on
  the figure, the net or the orthographic drawing; the result is one undoable step and becomes the chosen
  object. Nothing needs a keyboard at the board: “Add to selection” beside “Choose another” gathers objects by taps, as Ctrl/Cmd + click does;
- **surface routes**: select a rectangular face and choose “Construct a surface route…” or open
  “Add construction” → “Surface route”. Choose two adjacent rectangular faces and a point on each, then open
  the crossing point to see the two-face net and compare the path length with the distance in space;
- **the coordinate lesson** (“Coordinate system” in the figure picker, a scene without a polyhedron, and the
  axes and coordinate planes in every other scene): a point typed by its coordinates, its projections onto the
  axes and the coordinate planes with dashed perpendiculars, the rectangular box of a point or of a diagonal
  completed in one step, the position vector decomposed along the box, and the unit vectors i, j, k on the axes;
- **planes, lines and points in space** (in any scene, beside a solid too): a plane through three points, a line and a
  point, or two lines, parallel to a plane or perpendicular to a line through a point, drawn as a translucent window
  with a Greek letter; the line two planes share, the point where a line meets a plane, the foot of a perpendicular,
  a line through a point parallel to a line; a coordinate plane (or all three at once, “Show the coordinate planes”) and the plane through a point parallel to it can be
  drawn the same way; a point is placed by a press on a plane. At a point on a sphere or on the lateral surface of a cylinder or a cone, the tangent plane can be drawn. Two chosen objects show, on
  request, how they stand (parallel, perpendicular, the angle, the distance) and a plane shows its equation. The
  orthographic drawing of such a scene stands on Oxy, Oyz, Ozx or on a plane in space;
- **marks on the drawing**: equal segments, parallel lines, an angle and a right angle, each checked by the exact model
  (a false claim is refused with the reason) and drawn in the scene, the orthographic drawing and the net;
- **a point on a line can be played along it** in 48 equal stops with an optional trace; everything built on it
  follows, and the document does not change;
- any line, including a polyhedron's own edge, can be continued past both ends as a dashed line carrying points
  (the first move of the trace method), and an edge can carry an arrow to be read as a vector;
- **plane sections as objects of the scene**: through three points, a line and a point, two parallel lines, or by
  parallelism to a line, a face or another section (also a pair of parallel sections through two skew lines).
  What is stored is the cutting plane, so the section is rebuilt when the figure changes; it appears on the figure,
  the orthographic drawing and, as chords, on the net; its area is shown only on request; a plane that misses the
  figure or only touches it says so. **Translation** moves the plane across the whole solid (a cube's cut BDA₁
  becomes a hexagon and a triangle again in front of the class); **Construct vertices and sides** gives it letters
  in one undoable step and **Rebuild vertices and sides** follows a change. Cylinders and cones offer **Construct
  axial section** and **Construct transverse section**; a cut of a round solid across the axis is a circle, one
  parallel to a cylinder's axis a rectangle, one through a cone's apex a triangle, and any other plane of a
  cylinder or a cone is drawn as its true ellipse, parabola or hyperbola, without an area (an ellipse whole inside a
  cylinder excepted). A section parallel to the base of a cone or a pyramid offers **Construct the cut-off solid**; it is
  similar to the whole, and its ratio k, k² and k³ with the volumes are shown on request. **Pour to a level** on a
  cylinder, a cone, a prism or a pyramid pours water to half the height and the Translation slider moves the level,
  with the filled share of the volume on request;
- the figure's card counts vertices, edges and faces (V − E + F = 2) on request; four chosen points that span a
  tetrahedron complete it to the parallelepiped of which its edges are face diagonals (**Complete to a parallelepiped**);
- a section can be built from the problem and the problem from the section (**Construct a section in the drawing**,
  **Find the area of this section**), and each lights the other;
- animated unfolding of polyhedra and cones, orthographic drawings and exact length labels;
- a flat **Sketch** page for schematic, textbook-style illustrations (points, lines and vectors, circles and
  ellipses, angle and equality marks, a freehand “cloud” for an unspecified plane, areas, text, one accent color,
  snapping, six ready-made textbook configurations), which can stand beside the 3D figure. It is outside the exact
  model; see [the architecture notes](docs/architecture/sketch.md).

### Exact solution types

- angles between lines, between a line and a plane, between two planes, and dihedral angles;
- distances from a point to a line or plane, and between skew lines; segment lengths and ratios; the mutual
  position of two lines; the ratio in which a plane divides a segment and the length to where it meets a line;
- proofs that lines are parallel or skew, that a line or planes are parallel, and that three segments meet in one
  point, with an exact proof (a false claim is refused in words, with what is true instead);
- plane equations, triangle areas and tetrahedron volumes;
- the kind of a convex polyhedron (“regular octahedron”, “right triangular prism”), argued from exact coordinates;
  the kind of a section polygon (“isosceles trapezoid”, “regular hexagon”), with coordinate or supported geometric proofs;
- plane sections and their areas, with point and edge contacts identified and given zero area;
- construction problems (a section, parallel sections, a line through a point parallel to a line, a projection),
  answered by the constructed object, which the teacher can then put on the drawing;
- volumes and total surface areas of polyhedra and of cylinders, cones, frustums of a cone and spheres.

The built-in problem bank provides original training problems covering school geometry and computational components
of advanced exam-style problems; search and filters choose a figure, topic, level and supported method.
Previewing a problem leaves the working lesson intact and keeps the answer hidden.

Three kinds of explanation exist. Geometric explanations use school theorems and cover the cube, rectangular boxes, regular
prisms and pyramids, the regular tetrahedron and octahedron, and right prisms over an isosceles trapezoid (other
general solids are solved by coordinates, and their sections also by the trace method). The trace method builds a
section face by face, continuing edges to the trace of the cutting plane. The coordinate method
supports broader exact inputs, including volumes and surfaces of arbitrary supported convex polyhedra. Round-solid
problems use school formulas; where a dependent construction needs more justification, the solution says so.

Available methods depend on the current figure and problem data. An unavailable method explains what is missing;
choosing it never silently substitutes another argument. The prepared method is saved with the lesson, and
switching methods hides the answer and steps while preserving the construction and camera.

The library does not reproduce official exam papers or claim to prove arbitrary multipart exam questions. Its
curricular scope and sources are in [the school-methods research notes](docs/school-methods-research.md).

## Deliberate limits

This is a focused school-geometry tool, not a general CAD system or computer algebra
system.

- Polyhedra are closed and convex, with a protective limit of 40 vertices.
- Non-convex surfaces, holes, and multi-contour sections are outside the model.
- A document can use ordinary lengths, a conventional unit, or one positive symbolic
  scale `a`. Several independent symbolic parameters are not supported.
- An oblique section of a cylinder or a cone is drawn as its true curve, but only an ellipse whole inside a
  cylinder has an area, and no solution or net is built for it.
- A problem that names a point built from the axes, a coordinate plane or a plane in space is refused in words
  until the solvers learn those constructions.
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
  loaded build, scripts and pictures included, is served from the browser's own store
  instead of a network error page.

When cloud support is enabled, signing in adds synchronization across devices and short
links to immutable lesson snapshots. A shared lesson is a copy: recipients cannot modify
the teacher's working document.

An open hosted page checks for new builds and offers **Reload the page** or **Later**.
Reload becomes available once the current draft is saved on the device. Lesson content
survives; temporary drawing notes reset and matching saved solution progress restores after validation. A postponed build
stays quiet for that page session.

Use **Save** to name a new lesson or update an open lesson under its saved title. To prepare
a version for another class, edit the title on the board and choose **Save copy**. You continue
in the copy and can reopen the original in the library. To correct the original title, choose
**Rename…** in the actions on its library card. Ctrl/Cmd+S follows the save button.
Ctrl/Cmd+Shift+S opens the name field for a copy. Autosave keeps your draft between explicit saves.

**Library** brings together ready-made problems, saved lessons, and your publications.

- **Problem bank:** choose between ready-made exercises and teacher-published problems, narrow
  them by problem type, figure, solution method and level, read a preview, and then open an
  independent editable copy. Built-in problems remain available offline. The star on a card, or **Favorites**
  in its preview, marks an exercise you teach from: marked problems are starred, lead the
  list the next time it opens, and have a filter of their own beside the other filters.
  Without an account the marks stay on the device; signing in offers to carry them into the
  account, where they follow you from the desk you prepare at to the board you teach at.
- **My problems:** continue the current draft, search all saved problems, restore a recently replaced problem
  (**My problems → Recent replacements** keeps the five most recent works and opens a separate copy), or explicitly copy device work into the
  signed-in account. A draft this version cannot read, such as one written by a newer build, is put aside rather than
  overwritten: a notice offers the file at once and the record waits under **My problems → Files needing recovery** for export or deletion.
- **My publications:** publish a reviewed snapshot under the public name from your
  profile, find its address, and inspect its opening count. Removing a publication from
  discovery keeps its address working; it can later be returned to the problem bank.

Sharing a problem and publishing to the problem bank are separate actions. Existing sharing
links never appear in the public catalog automatically. Profile name changes update all
public author labels; the account email remains private. Views count successful problem
openings, once per publication and browser per UTC day, excluding the signed-in author.
They are not a count of unique people.

Everyone can read problem discussions. Signed-in users with a public name can like or dislike
built-in and published problems, change or remove their vote, and post comments. Authors can
remove their own comments. Voting and discussion never change the lesson on the board.

## Run locally

You need Node.js 22 or newer, npm, and a modern browser with WebGL support.

```bash
npm ci
npm run dev
```

Vite prints the local address, normally <http://localhost:5173>.

Create the production build with:

```bash
npm run build
```

The command writes `dist/`: the three start documents (`index.html`, `index.ru.html`,
`index.en.html`) and hashed scripts, styles and pictures under `dist/assets/`. The site is
an ordinary asset build and must be served over HTTP; Googlebot reads only the first 2 MB of
each file, which is why every emitted file stays under about 1.9 MB.

## Optional cloud service

The client includes cloud features only when built explicitly with:

```bash
VITE_CLOUD_ENABLED=true npm run build
```

The same-origin Fastify and PostgreSQL service provides password, Google and Yandex ID authentication;
synchronized per-account libraries; immutable sharing snapshots; a public problem bank with profiles, opening counts,
votes and comments; and server-side validation, quotas and conflict protection. The hosted build also records
anonymous daily workflow totals and per-day unique-visitor counts by country and region, readable only by the
configured operator at `#analytics`; visitors are browsers, not people, the address is never stored, and a build
without the cloud sends nothing.

Read the [backend architecture](docs/backend.md),
[HTTP contract](docs/backend-api.md), and [deployment guide](infra/README.md) before
running it.

## Verify a change

The ordinary verification sequence is:

```bash
npm run typecheck
npm test
npm exec -- playwright test -c playwright.smoke.config.ts
```

`npm test` runs local contracts and backend integration; `npm run test:fast` selects only local unit checks.
The browser smoke builds the production application itself. Run the relevant specs for changed workflows;
`npm run test:deep` retains the complete mathematical grids and problem bank sweeps, and
`npm exec -- playwright test` selects the full functional browser suite. These broad runs are explicit,
not repeated after every local correction. Repeated runtime measurements use
`npm exec -- playwright test -c playwright.performance.config.ts` separately, without competing work.

Cloud UI scenarios use their own deterministic configuration:

```bash
npm exec -- playwright test -c playwright.cloud.config.ts
```

The [testing guide](docs/testing/automation.md) explains the browser-test and
property-based coverage rules. Visible UI or geometry changes should also go through the
[teacher walkthrough](docs/testing/teacher-walkthrough.md).

## Codebase guide

The module map, data flow and shared invariants are in [the architecture](docs/architecture.md), with one reference file
per area of the code under [docs/architecture/](docs/architecture/);
the stable product and technical choices with their reasons are in the [decision record](docs/adr.md); the
[contribution rules](AGENTS.md) define repository language, UX constraints and required verification.

## License

Copyright © 2026 Evgenii Romashkan. Released under the [MIT License](LICENSE).
