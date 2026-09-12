# Stereometry lesson workspace

An interactive workspace for preparing and presenting stereometry lessons in Russian
grades 10–11 and Unified State Exam classes. Every measurement is exact: rational values,
radicals, and symbolic `π` stay exact from construction through solution — no floating-point
approximation, no plausible-looking wrong answer. A decimal appears only where it is
explicitly marked as one.

It keeps the construction, problem statement, exact coordinate-vector solution, and
classroom presentation in one document. A teacher can prepare a figure, connect the
statement to its objects, and then reveal the answer and each explained step in front of
the class.

**[Open the live platform](https://mathplatform.app/stereometry/)**

The product interface is in Russian. Repository documentation and source code are in
English.

![Opening a library task and revealing its exact step-by-step solution](docs/assets/readme-demo.gif)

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
  view is a flat, non-rotating page for the loose points, hidden-behind-a-plane lines, and
  angle marks a textbook uses to illustrate a problem. It can stand beside the 3D figure —
  the same «фигура рядом» toggle the net and the projection already use — so a schematic
  can be drawn while looking at the solid it describes. It is deliberately outside the
  exact model: no convex hull, no solver, no coordinate export — see
  [Deliberate limits](#deliberate-limits).
- **Relationships survive edits.** A midpoint, projection, point on a surface, section,
  or inscribed body is stored by its definition instead of frozen screen coordinates.
- **Answers appear deliberately.** Computed measurements, solution steps, and the final
  answer remain hidden until the teacher reveals them.
- **Presentation mode keeps the stage focused.** Authoring controls move out of the way,
  while view navigation, drawings, solution steps, and answer reveal remain available.
- **The lesson remains usable offline.** Drafts and named lessons are stored on the
  device. An account, synchronization, sharing links, and the public task book are optional.
- **Desktop and interactive-board workflows are first-class.** Important actions have
  visible mouse and touch routes without depending on hover, keyboard shortcuts, or a
  context menu.
- **The first drawing comes with practical guidance.** Start from the welcome or open
  «Справка» → «Первый чертёж» whenever you need it. Choose a rectangular parallelepiped,
  draw a face diagonal, compare the same construction on its net and projection, and
  try «Каркас», then choose «По умолчанию» for the usual filled view with axes and a grid.
  The example omits incidental dimension labels. Each step gives one action and explains
  what the drawing can show a class. A compact progress map and a stable instruction
  panel keep the current step visible without covering the figure. The actual next control or vertex
  is highlighted; progress follows your work. Camera gestures, Help and return remain
  available throughout the introduction.
  Your ordinary document and undo history stay intact, including pending autosave.
  Return and resume during the same page session. The practice disappears on reload;
  ordinary work follows its usual storage status. On a clean start, «Продолжить работу
  с этим примером» keeps the result as ordinary work; use «Сохранить» to add it to the library.
- **Help connects the first drawing to lesson preparation.** Its overview offers direct
  routes to construction, setting and solving a problem, and saving and presenting a
  lesson. Six reference topics cover input, construction, solving, drawings,
  saving/presentation, and troubleshooting. Illustrations and switchable examples work
  offline, including in `dist/app.html`. The independent input practice uses the real
  exact parser. Visible recipes include roots (`2*sqrt(3)`, `корень(3)`), absolute value
  (`abs(-3)`), fractions, decimals, arithmetic, parentheses, integer powers and
  degree-based trigonometry, with each syntax restriction beside its recipe. Closing
  and reopening help retains its topic and reading position until reload.
- **The library separates personal work and ready-made tasks.** A clean start opens the
  task book; existing work opens the personal collection. Publication management stays
  alongside those collections in the library window.

![The spatial figure and its net in the authoring workspace](docs/assets/readme-net.png)

## Supported today

### Figures and constructions

- cubes, cuboids, regular prisms and pyramids, a regular tetrahedron, and a regular
  octahedron;
- manually entered closed convex polyhedra;
- cylinders, cones, and spheres, including bodies defined relative to a polyhedron;
- dependent points on segments, faces, circles, and round-solid surfaces;
- face-circle tangency points, radii, diametrically opposite points, and exact
  intersections with a line; click a circle to place a point or an endpoint of a segment,
  including outside the face on a circumcircle, and move a free point along its circle;
- segments, vectors, perpendiculars, projections, symmetries, face circles, and exact
  plane sections;
- animated unfolding for polyhedra and cones, plus orthographic drawings and exact
  length labels;
- a flat «Набросок» (Sketch) page for schematic, textbook-style illustrations: points,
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

Use Save to name a scene the first time and update it on subsequent saves. Save a copy
creates a separate scene. Autosave continues to protect the current draft.

The top bar centers the editable scene title, Save and the current work state. Library and
New task open or create work; Undo/Redo remain global, and Presentation sits on the right.
The status distinguishes a draft, changes to a saved scene, and the revision saved in the
library, with its device/cloud location underneath. Save is emphasized when meaningful
work needs an explicit save and becomes neutral after saving. New task retains the current
figure template and clears constructions and the statement, with confirmation for existing work.
Notebook windows use two composed rows. At phone widths, title and state stay visible beside
a compact row with Library, Presentation and an explicit Actions disclosure for the remaining
commands. Storage errors and their recovery actions always remain visible.

«Библиотека» brings the lesson lifecycle together:

- **Saved scenes:** continue the current draft, search all saved scenes, restore a recently
  replaced scene, or explicitly copy device work into the signed-in account. Recovery
  keeps the latest five replacements and opens a separate copy.
- **Task book:** filter ready-made and teacher-published tasks, read a preview, and then
  open an independent editable copy. Built-in tasks remain available offline.
- **My publications:** publish a reviewed snapshot under the public name from your
  profile, find its address, and inspect its opening count. Removing a publication from
  discovery keeps its address working; it can later be returned to the task book.

Sharing a scene and publishing to the task book are separate actions. Existing sharing
links never appear in the public catalog automatically. Profile name changes update all
public author labels; the account email remains private. Views count successful scene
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
quotas, and conflict protection.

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

New to the code? `src/math/rad.ts` and `src/math/rational.ts` are the exact arithmetic the
rest of the model builds on, and `src/geometry/visible.ts` is where that arithmetic decides
what a viewer actually sees. Start with the [architecture](docs/architecture.md) for the
current data flow and model boundaries, then use the [decision log](docs/decisions.md) for
the rationale behind stable product and technical constraints. The
[contribution rules](AGENTS.md) define repository language, UX constraints, and required
verification.

## License

Copyright © 2026 Evgenii Romashkan. Released under the [MIT License](LICENSE).
