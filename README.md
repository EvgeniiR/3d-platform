# Stereometry lesson workspace

An interactive workspace for preparing and presenting stereometry lessons in Russian
grades 10–11 and Unified State Exam classes. Every measurement is exact: rational values,
radicals, and symbolic `π` stay exact from construction through solution — no floating-point
approximation, no plausible-looking wrong answer. A decimal appears only where it is
explicitly marked as one.

It keeps the construction, problem statement, exact solutions using school geometry, volumes or coordinates and vectors, and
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
5. **Choose an explanation.** Select «Метод решения». Available methods provide a complete
   derivation for the current data; an unavailable method explains the missing support.
   The «Решить» button stays at the bottom of the task panel while its contents scroll.
6. **Present the solution.** Reveal the exact answer and the annotated derivation one
   step at a time. The control that opens the next step stands below the steps and stays
   at the bottom of the panel, and the step it opens comes into view above it, so the
   whole solution is presented from one place on the screen. A step that applies a school
   formula writes it in letters, substitutes the quantities already found, and prints the
   result only then, so the class can check the transition. Switch methods to discuss
   another argument for the same task.

The drawing is part of the explanation, not a decorative preview. Solution steps can
highlight the points, vectors, planes, angles, perpendiculars, and sections used in the
current argument. The hint below the drawing names the currently visible route to the
task: the collapsed «Задача» tab or the «Задача и решение» drawer button. Drawers leave
this fixed hint and warning row unobstructed, including during presentation. Appearance
settings open above the panels and scroll within the available workspace. Keyboard opening
focuses the first available setting; Tab moves through the settings and back into the
workspace, while Escape returns to the opening button.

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
  answer remain hidden until the teacher reveals them. Task-specific conclusions, such as
  the shape of a section or a zero distance, appear inside the revealed steps; method
  limitations remain visible before disclosure.
- **Presentation mode keeps the stage focused.** Authoring controls move out of the way,
  while view navigation, drawings, method selection, solution steps, and answer reveal remain available.
  Entering presentation prepares a reopened lesson from its saved data; its answer and
  steps remain hidden until requested. The construction drawer keeps a read-only object
  catalogue available; measurements open only when the teacher asks for them.
- **Explain directly over the scene.** «Пометки» opens temporary pencil strokes, a translucent
  marker and text over the live figure. Notes stay fixed to the screen while the teacher
  returns to «К фигуре», changes the camera or builds another object. «Скрыть пометки» and
  «Показать пометки» keep the same notes and history; «Очистить» is reversible. The notes
  rail occupies the existing tool slot and the scene never resizes. Notes are temporary:
  they are not saved, exported, shared or restored after a reload or another task. For a
  drawing that belongs to the lesson, use «Набросок».
- **The drawing can be sized for the back row.** «Оформление ▾» → «Подписи» → «Размер»
  offers «обычный», «крупнее» and «крупно», with readable labels from the default size.
  A step enlarges the whole readable drawing —
  vertex names, point markers, line widths and arrowheads — on the spatial scene, the net
  and the orthographic drawing alike. It is saved with the lesson and is never applied on
  its own, so the class sees the drawing the teacher prepared. Construction notices use larger,
  wrapping text; action prompts and input errors remain readable on a touch board.
- **The lesson remains usable offline.** Drafts and named lessons are stored on the
  device. An account, synchronization, sharing links, and the public task book are optional.
- **Desktop and interactive-board workflows are first-class.** Important actions have
  visible mouse and touch routes without depending on hover, keyboard shortcuts, or a
  context menu.
- **The first drawing comes with practical guidance.** Start from the welcome or open
  «Справка» → «Первый чертёж» whenever you need it. Choose a rectangular parallelepiped,
  draw a face diagonal, then build a section the way it is built at a board: mark the
  midpoint of an edge, draw the cut through it, continue that cut and the top edge until
  they meet — the trace of the cutting plane, which falls outside the figure — draw the
  trace line, and take the section through the cut and a vertex; its top side lands on that
  line. Two of those steps are constructions over several objects, and the chapter shows
  the route they live on: choose an object, press the action that names the whole result,
  then point at the second object. Compare the result on the net and on the orthographic
  drawing — from a vertex, where two of them fall together, and perpendicular to a face,
  where the figure flattens into the flat drawing of an exercise book — and try «Каркас»,
  then choose «По умолчанию» for the usual filled view with axes and a grid. Between the
  section and the net the figure lays itself out flat and folds back, so a class sees what
  a net is before it becomes a drawing.
  The example omits incidental dimension labels. The closing chapters open «Библиотека»
  on «Задачник», put a ready exercise of your own choosing on the board — figure,
  statement and task data together — and solve it in «Задача и решение»: «Решить», the
  first step, and the answer, which stays hidden until you open it. The welcome card shows
  the section the lesson ends with, and the finish offers three reference routes: posing a
  task of your own, the constructions the lesson did not use, and saving and presenting. Each step gives one action and explains what the
  drawing can show a class. A compact progress map and a stable instruction panel keep
  the current step visible without covering the figure; while the collection window is
  open the instruction moves into it. The actual next control or vertex is highlighted,
  the single option a list step accepts is coloured inside that list, and a step that
  offers a choice marks every card you may pick until you pick one. The taskbook opens
  from the same button, in the same place and with the same icon as in ordinary work.
  Progress follows your work. Camera gestures, Help and return remain
  available throughout the introduction. Keyboard focus follows the available appearance
  command when the guide advances from «Каркас» to «По умолчанию», and moves on to the
  taskbook when that chapter closes.
  Your ordinary document and undo history stay intact, including pending autosave.
  Return and resume during the same page session. The practice disappears on reload;
  ordinary work follows its usual storage status. On a clean start, «Продолжить работу
  с этой задачей» keeps the opened exercise as ordinary work, and «Сохранить» brings it
  back at the next lesson. If you already had a lesson of your own, the introduction
  returns you to it, and «Взять эту задачу в работу» offers the exercise through the usual
  question — the replaced lesson waits in «Восстановление».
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
  intersections with a line named by pointing at it; click a circle to place a point or an
  endpoint of a segment, including outside the face on a circumcircle, and move a free
  point along its circle;
- **a construction that needs a second object is offered on the first one.** Select a
  point, a line, a face or a circle and its properties list what can be built with another
  object — «Построить точку пересечения с другой прямой…», «Построить сечение через эту
  прямую и точку…», «Построить проекцию на плоскость грани…». Press it and the platform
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
  point, press «Построить сечение по трём точкам…» and name the other two on the drawing —
  or choose the same three points by name in «+ Добавить объект» → «Сечение» — and the
  polygon appears on the figure, on the orthographic drawing, and as chords across the
  unfolded net. What is stored is the cutting plane, so the section is rebuilt whenever
  the figure changes instead of freezing into a stale outline. A press anywhere inside the
  drawn polygon selects it — the cut is drawn over the face it crosses, so that is what the
  press names, while the face stays available outside the cut. It can be coloured,
  thickened, hidden and deleted like any other construction, and its area is shown only
  when you ask for it. A plane that misses the figure, or touches it at a single vertex or
  along one edge, says so instead of drawing something plausible. The shading survives
  «Заливка поверхностей» being switched off — a wireframe figure with a shaded section is
  how a textbook draws it;
- one press, «Построить вершины и стороны», gives that section its letters: every corner
  becomes a named point — a vertex of the figure where it is one, and never a second point
  on top of it — and every side an ordinary segment, in a single undoable step. A side that
  runs along an edge of the figure is named rather than drawn twice, and once the sides
  exist the section stops drawing its own line over them. Those sides still belong to the
  section: they are drawn in its colour and thickness and follow it when either changes, and
  a side you press on offers «Перейти к сечению MNK» to take you back to the whole. Change
  the figure and «Перестроить вершины и стороны» appears: it clears what the old shape left
  behind and builds the corners the new one has;
- a round solid is cut by the same object: its inspector offers «Построить осевое сечение»
  and «Построить поперечное сечение», and the «Сечение» form's «Что сечём» takes any solid
  for a plane named through three points. The cut of a cylinder or a cone across the axis is
  a circle, an axial one is a rectangle or a triangle, and every plane of a sphere is a
  circle; an oblique cut of a cylinder or a cone is an ellipse, a parabola or a hyperbola,
  and the platform says so instead of drawing a plausible curve. A circular cut is measured
  by πr², carries «Построить центр» in place of vertices, and unrolls onto the net as a
  straight line across a cylinder's sheet or an arc on a cone's;
- a section can also be built through a line and a point — «через ребро AB и точку M» — or
  through two parallel lines, started from either of them («Построить сечение через эту
  прямую и точку…», «Построить сечение через эту точку и прямую…»); and from the task:
  while «Сечение плоскостью» has its three points, «Построить сечение на чертеже» puts the
  cut on the drawing, and a section's own «Найти площадь этого сечения» fills the task the
  other way round. The two know each other afterwards: the section's properties name the
  field that asks about it, and pointing at that field in the statement lights the cut on
  the drawing. A task that cuts a cylinder, a cone or a sphere says so instead — a round
  solid's section is a circle, and it appears in the solution rather than as an object;
- any line can be continued past both ends as a dashed straight line, and points can be
  placed on that continuation — the first move of the school trace method. The dashes are
  drawn, and take a press, both on the figure and on the orthographic drawing; the net
  develops a surface, which a continued line leaves, and does not draw them. A polyhedron's
  own edge is continued the same way, and can carry an arrow to be read as a vector: select
  it and use «Продолжить прямую» or the «Вектор» switch in its properties. The edge stays
  the figure's edge — it is still not something that can be hidden or deleted — and its name
  follows what is drawn: «ребро AB», «прямая AB», «вектор A → B». A point left standing
  beyond the ends of a line that is no longer continued is said so in its properties,
  rather than quietly hanging on the drawing with nothing leading to it;
- the point where two lines meet, built without aiming at it: select one line — an edge or
  a drawn segment — press «Построить точку пересечения с другой прямой…» and point at the
  second one. When they meet only beyond what is drawn, one press continues both lines and
  builds the point, as a single undoable step («Продолжить прямые и построить точку
  пересечения»). Lines that cannot meet say why instead of producing a plausible point,
  and lines that meet where a point already stands — two edges at their shared vertex, say
  — name that point instead of dropping a second one on it. A click near a crossing snaps
  to it as before, and now does so on the figure's own edges and on their dashed
  continuations too; a line taken off the drawing takes its crossings off with it;
- a colour for a face of the figure: select it and pick from the same palette an edge or a
  segment uses. The colour shows on the figure, on the orthographic drawing and on the net,
  so «вот эта грань» can be pointed at without a laser pointer. It is presentation, not a
  construction — the face still comes from the hull — and it goes away with «Заливка
  поверхностей», because an unfilled face has no surface left to colour (a section's own
  shading stays, being the teacher's mark rather than a claim about opacity);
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
- plane sections and their areas, with point and edge contacts identified separately and assigned zero planar area;
- volumes and total surface areas: of a polyhedron — prism, pyramid, parallelepiped — and
  of cylinders, cones, and spheres.

The built-in task library provides original training tasks covering school geometry and
computational components of Unified State Exam problems. Search and filters help choose a
figure, topic, learning level and supported solution method. Previewing a task leaves the
working lesson intact and keeps the answer hidden. Worked substitutions group compound
values correctly when multiplying, squaring or restoring the common scale a. In this scale, every displayed coordinate equation uses X = x/a, Y = y/a and Z = z/a, including intermediate planes. On the first
solution, an untouched default camera reserves room for finite auxiliary constructions.
Revealing steps and switching methods preserve the camera; Fit includes the prepared
construction. An earlier orbit, zoom, pan or camera preset prevents automatic reframing.

Geometric explanations use certified school-theorem arguments; volume explanations compute
an independent volume before changing the base. The coordinate and vector method remains
available for broader exact inputs. Auxiliary construction names remain distinct from all
existing scene points, and a step that builds one says which point it built and what kind
of point it is — the midpoint of a named segment, a point on it, a point beyond one of its
ends — before any later step names it. The vertices of a section carry the same letters in
both explanations: a corner that is already a point of the scene keeps its name, and the
rest are numbered P₁, P₂, … along the traversal of the polygon, so switching the method
does not relabel the drawing. For line and plane angles, the coordinate explanation explicitly
chooses directions that show the requested angle between 0° and 90°; an oriented dihedral
keeps its acute, right or obtuse angle. Round-body template tasks state their declared radius and height once, with live body
references. After editing coordinate-defined axis or radius points, the condition supplies those
authored coordinates. Dependent constructions that need additional givens show a visible
request to complete the condition and a direct editing action. A constructed body never
receives an inferred measurement as a given. The compact round-body overview uses the
same live definition, so an edited body cannot keep displaying an old template radius. Volume, surface-area, and section formula steps derive the dimensions they use from
explicit coordinate givens. A transverse cylinder section needs its radius, not a numerical
height: three distinct generator points at one common fraction determine a plane parallel to the bases, or the corresponding base plane at an endpoint. Cone circle radii follow from axial-triangle similarity; sphere circle radii follow from the perpendicular distance and Pythagoras. Axial cylinder and cone sections use the explicit rectangle and triangle area formulas. When a dependent construction has no built-in dimension
derivation, the exact calculation states that limitation and asks the teacher to justify
the dimension from the construction.
«Объём тела» and «Площадь полной поверхности» measure whichever object their field
holds, and over a polyhedron they offer both arguments. The geometric one is the lesson:
the platform shows that the figure is a prism or a pyramid, says which face it takes as
the base, proves the height as a perpendicular, and writes V = S·h, V = ⅓S·h,
S = 2S_осн + S_бок or S = S_осн + ΣS_бок; a regular hexagonal prism reads
`S = 2·6√3 + 6·10`. Those volume formulas are what need the reading, so it refuses the
volume of a figure that is neither — a regular octahedron, or a figure whose vertices were
moved by hand — naming what is missing instead of answering. A total surface is a sum of
face areas and needs no such reading: the regular octahedron's eight faces are equal
equilateral triangles on its edge, and the geometric method adds them up.
The coordinate one always works: the total surface is the faces and their exact areas
added up, and the volume is the solid split into pyramids on one of its own vertices, one
per face that vertex misses. Each piece is measured through the same vector the surface
uses — the face's area vector, twice its area along its own normal — so a class can check
every number in the decomposition against the coordinates of the first step instead of
taking a mixed product nobody wrote. Equal faces and equal pyramids are collected into
multiples, and every face a step measures carries its name on the drawing. Both give the
same exact answer, and the same numbers are available before the task is posed, under
«Показать размеры» on the figure card. Over a round body the same two kinds use their
school formulas and display «По формулам тела»: the sizes are stated, substituted and only
then answered, and the step that states them draws the radius, the height and — for a
cone — the slant, so the right triangle its sentence names is on the screen. Coordinates explain a needed dimension or section position when those data are given. Availability is checked against the actual figure and
structured task data, including changes made after opening a library task. Choosing a method
never silently substitutes another argument. The prepared method is saved with the lesson;
switching methods hides the answer and steps while preserving the construction and camera.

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

An open hosted page checks for new builds and offers «Перезагрузить страницу» or «Позже».
Reload becomes available once the current draft is saved on the device. Lesson content
survives; temporary drawing notes and solution reveal progress reset. A postponed build
stays quiet for that page session. Standalone files do not check for updates.

Use Save to name a scene the first time and update it on subsequent saves. Save a copy
creates a separate scene. Autosave continues to protect the current draft.

The top bar centers the editable scene title, Save and the current work state. Library and
New task open or create work; Undo/Redo remain global, and Presentation sits on the right.
The status distinguishes a draft, changes to a saved scene, and the revision saved in the
library, with its device/cloud location underneath. Save is emphasized when meaningful
work needs an explicit save and becomes neutral after saving. New task retains the current
figure template and clears constructions and the statement, with confirmation for existing work.
A segment started from a point action returns to selection when completed or cancelled;
the explicitly selected drawing tool remains active for repeated construction.
Notebook windows use two composed rows. At phone widths and on narrow touch boards, title and state stay visible beside
a compact row with Library, Presentation and an explicit Actions disclosure for the remaining
commands. Storage errors and their recovery actions always remain visible.

«Библиотека» brings the lesson lifecycle together. The window leads with the task book,
because choosing an exercise is what it is opened for: one row of destinations, one row of
source and search, one row of filters, and then the collection itself, which fills the rest
of the window and reveals the next exercises as it is scrolled.

- **Task book:** choose between ready-made exercises and teacher-published tasks, narrow
  them by task type, figure, solution method and level, read a preview, and then open an
  independent editable copy. Built-in tasks remain available offline. «Избранное» on a card
  or in its preview marks an exercise you teach from: marked tasks are starred, lead the
  list the next time it opens, and have a filter of their own beside the other filters.
  Without an account the marks stay on the device; signing in offers to carry them into the
  account, where they follow you from the desk you prepare at to the board you teach at.
- **Saved scenes:** continue the current draft, search all saved scenes, restore a recently
  replaced scene, or explicitly copy device work into the signed-in account. Recovery keeps
  the five most recently replaced works, one slot per work holding its latest state, and
  opens a separate copy. A draft this version cannot read — one written by a newer build,
  which you meet after a rollback or on a second computer — is put aside instead of being
  overwritten: a notice above the board offers the file straight away, and the record then
  waits in Recovery, where it can be exported or deleted. It is never opened here, because
  this version cannot read it.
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
quotas, and conflict protection. The hosted build also records four anonymous daily
workflow totals; it stores no account, IP address, cookie, device identifier, task, scene,
or free-form value. The offline build does not send telemetry. The deployment owner can view
those aggregates at `#analytics` only after signing in with the server-configured account.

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
current data flow and model boundaries, then use the [decision record](docs/adr.md) for
the rationale behind stable product and technical constraints. The
[contribution rules](AGENTS.md) define repository language, UX constraints, and required
verification.

## License

Copyright © 2026 Evgenii Romashkan. Released under the [MIT License](LICENSE).
