# Stereometry lesson workspace

An interactive workspace for preparing and presenting stereometry lessons in Russian
grades 10–11 and Unified State Exam classes.

It keeps the construction, problem statement, exact coordinate-vector solution, and
classroom presentation in one document. A teacher can prepare a figure, connect the
statement to its objects, and then reveal the answer and each explained step in front of
the class.

**[Open the live platform](https://mathplatform.app/stereometry/)**

The product interface is in Russian. Repository documentation and source code are in
English.

![A solved distance problem in the teacher workspace](docs/assets/readme-workspace.png)

## From a problem to a classroom explanation

1. **Start with a figure.** Choose a school-geometry template or enter a closed convex
   polyhedron manually.
2. **Make the required constructions.** Add dependent points, segments, vectors,
   circles, sections, projections, or round solids.
3. **Write the statement.** References in the text stay connected to the mathematical
   objects they name.
4. **Choose the target.** The solver reads structured task fields rather than trying to
   infer mathematics from prose.
5. **Present the solution.** Reveal the exact answer and the annotated derivation one
   step at a time.

The drawing is part of the explanation, not a decorative preview. Solution steps can
highlight the points, vectors, planes, angles, perpendiculars, and sections used in the
current argument.

## Designed for teaching

- **Exact where the mathematics is exact.** Rational values, radicals, and symbolic
  `π` remain exact in the model and solution. A decimal is shown only as an explicitly
  marked approximation.
- **One construction in three views.** The spatial scene, net, and orthographic
  projection share the same mathematical objects and keep selection, constructions,
  labels, and solution cues coherent.
- **A separate page for schematic, textbook-style drawings.** The «Набросок» (Sketch)
  view is a flat, non-rotating page for loose points, segments/rays/lines/vectors,
  explicitly hidden fragments behind freehand "cloud" planes, circles and foreshortened
  base ellipses, angle marks, perpendiculars, and equality/parallel marks a textbook uses
  to illustrate a problem, plus lightly filled or hatched closed faces and curved leaders.
  It can stand beside
  the 3D figure — the «фигура рядом» toggle the net and the projection already use — so a
  schematic can be drawn while looking at the solid it describes, and a switch above the
  left column hands that column and the tool rail to the figure's own catalogue and tools
  (dragging a vertex included) without leaving the sketch. It is deliberately outside the exact model: no convex hull, no solver, no
  coordinate export — see [Deliberate limits](#deliberate-limits).
- **Relationships survive edits.** A midpoint, projection, point on a surface, section,
  or inscribed body is stored by its definition instead of frozen screen coordinates.
- **Answers appear deliberately.** Computed measurements, solution steps, and the final
  answer remain hidden until the teacher reveals them.
- **Presentation mode keeps the stage focused.** Authoring controls move out of the way,
  while view navigation, drawings, solution steps, and answer reveal remain available.
- **The lesson remains usable offline.** Drafts and named lessons are stored on the
  device. An account, synchronization, and online publication are optional.
- **Desktop and interactive-board workflows are first-class.** Important actions have
  visible mouse and touch routes without depending on hover, keyboard shortcuts, or a
  context menu.
- **The built-in help is read one topic at a time.** «Справка» opens on a strip of seven
  topics; picking one replaces what is on screen instead of adding to a single long
  scroll, and each topic is laid out as headings, short paragraphs and steps. The task
  window follows the same idea: until this device holds the teacher's own work, it opens
  on the ready-made task library rather than on an empty shelf.

![The spatial figure and its net in the authoring workspace](docs/assets/readme-net.png)

## Supported today

### Figures and constructions

- cubes, cuboids, regular prisms and pyramids, a regular tetrahedron, and a regular
  octahedron;
- manually entered closed convex polyhedra;
- cylinders, cones, and spheres, including bodies defined relative to a polyhedron;
- dependent points on segments, faces, circles, and round-solid surfaces;
- segments, vectors, perpendiculars, projections, symmetries, face circles, and exact
  plane sections;
- animated unfolding for polyhedra and cones, plus orthographic drawings and exact
  length labels;
- a flat «Набросок» (Sketch) page for schematic, textbook-style illustrations: points
  and continuous polylines with no required figure; segment, ray, infinite-line and vector
  display; solid or dashed lines; equal-length, parallelism and perpendicular marks; an
  explicitly authored «behind this plane» relation that keeps the line solid outside the
  plane cloud and dashes only the hidden fragment; a caption that rides with a line's own
  middle; a one-click point at a line's midpoint; angle marks written
  in terms of three points (arcs, or the square of a right angle, with a caption of their
  own); persisted X/Y adjustment and show/hide controls for point names, line captions,
  angle labels and plane letters, while each adjusted label still follows its owner;
  circles and ellipses drawn out from their centre — whole, hidden, or with the far
  half dashed the way a textbook draws the base of a standing solid — a freehand pencil for
  the marks no object type will ever have a name for (optionally ending in an arrow as a
  curved leader), lightly filled or hatched areas made from selected points, a freehand
  "cloud" for an unspecified
  plane (the smallest of several nested clouds under a click always wins, so one drawn
  inside another stays selectable), free text (placed and selected in one tap, ready to type
  into immediately), and a single accent colour on any object to pick out what is being
  talked about. Select mode supports direct dragging, marquee (Shift-drag, or the persistent
  «Несколько» switch, can start it over an occupied plane) and additive multi-selection,
  group move/duplicate/delete, keyboard nudge (Shift for a larger step), an accessible
  all-object list that enters Select and returns focus to the chosen property or group
  canvas, validated numeric size/rotation fields, plus screen-size-stable resize/rotation
  handles for ellipses and plane clouds. Line kind is sticky before construction; a compact
  quickbar covers the frequent line properties, and rays/vectors can reverse direction.
  Plane relationships are picked and highlighted directly on the canvas rather than in
  lists that grow with the drawing.
  Pan and zoom remain available without abandoning the active construction tool (middle
  mouse, Space+drag, wheel, or a two-finger gesture). The page is available even in a
  document with no figure at all, reached through
  «Пустая сцена» in the polyhedron template list. The page's overview keeps two
  whole-sketch actions together: «Готовые схемы» to insert, and — behind a separator,
  since it discards work — «Очистить набросок» to wipe the drawing back to empty; it
  asks for confirmation only when it would discard work; deleting a line drawn by
  tapping empty canvas with «Линия / ломаная» removes the
  endpoint(s) it created for itself once no other line still names them, while a point
  placed on purpose with «Поставить точку» — or still shared with a surviving line —
  is never touched, and the undo message names how many points went with the line;
- construction aids while drawing on the Sketch page: a line being drawn previews live and
  catches a clean angle from its own start (horizontal, vertical, the two diagonals), the
  direction of an already-drawn line — genuinely parallel, or a straight continuation — or
  an existing point, so a right angle or a level base line no longer depends on a lucky
  tap; a point can also land *on* a line or circle/ellipse outline, at a circle/ellipse
  centre, or at exact line–line, line–ellipse and ellipse–ellipse intersections, including
  rotated and tangent ellipses; on by default
  («К опорным направлениям»), paired on the canvas with a
  «Привязка к сетке» toggle whose grid is drawn under the drawing in the drawing's own
  coordinates — it pans and zooms with it, its step halves or doubles with the zoom so the
  cells stay readable, and a placed point lands exactly on the crossings the teacher can
  see; it rounds a placed label's position too;
- a library of six ready-made sketch configurations («Готовые схемы», inside the Sketch
  page) covering the recurring textbook setups — perpendiculars to a plane, a triangle cut
  by a parallel line, a line crossing a plane with a parallel pair, a square and a
  trapezoid outside one plane, three parallel segments through a plane, and a
  quadrilateral's midpoints — each shown with a preview before it replaces the sketch.

### Exact solution types

- angles between lines, between a line and a plane, and between two planes;
- dihedral angles at an edge;
- distances from a point to a line or plane, and between skew lines;
- plane equations;
- triangle areas and tetrahedron volumes;
- plane sections and their areas;
- volumes and total surface areas of cylinders, cones, and spheres.

The built-in task library provides ready-to-open school and Unified State Exam examples.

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
- The «Набросок» page is illustration, not mathematics. Its points sit at plain screen
  coordinates, not the exact rationals and radicals the rest of the model uses, and its
  objects never pass through a convex hull or algebra of any kind; they never enter a
  solver, never appear in the statement's "pick on the drawing," and are never exported
  as coordinates. Its visual language (a freehand cloud, a warm ink palette) is
  deliberately unlike the exact scene, so a schematic is never mistaken for a computed
  figure.
- Desktop is the primary authoring workspace; an interactive board is the secondary
  classroom workspace. Mobile authoring is not a target workflow.

The reasoning behind these boundaries is recorded in the
[product and technical decisions](docs/decisions.md).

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
authentication; synchronized per-account libraries; immutable online publications; and
server-side validation, quotas, and conflict protection.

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
| `src/ui/` | React workspace, inspectors, panels, dialogs, and presentation surfaces |
| `server/` | Fastify API, authentication, PostgreSQL storage, and maintenance |
| `e2e/` | Playwright workflows for desktop and interactive-board input |

Start with the [architecture](docs/architecture.md) for the current data flow and model
boundaries, then use the [decision log](docs/decisions.md) for the rationale behind stable
product and technical constraints. The [contribution rules](AGENTS.md) define repository
language, UX constraints, and required verification.

## License

Copyright © 2026 Evgenii Romashkan. Released under the [MIT License](LICENSE).
