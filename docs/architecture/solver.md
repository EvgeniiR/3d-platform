# Solvers and the solution walkthrough

The step-by-step solvers, the contract of a step, how the arguments relate, method and route choice, the freshness of a solution, and the walkthrough that presents it. Code: `src/solve/`, `src/app/questionScene.ts`, `src/ui/Walkthrough.tsx`, `src/ui/MethodChooser.tsx`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## Solvers and visualization

Solvers in `src/solve/` do not depend on Three.js. They return steps, formulas and semantic cues (a
vector, a normal, an angle arc, a perpendicular, a polygon); `src/scene/` only draws them and
never re-solves a task. Every answer is exact, and an input outside a method's certified support returns
an explanation, never a relabelled coordinate proof or a silent fallback (D-069, D-091). The typed
proof pipeline, search objectives and guarantee scope, publication checks and saved complete-argument reconstruction are described in [solver-search.md](solver-search.md).

### Module map of `src/solve/`

| Group | Files | Responsibility |
|---|---|---|
| Contract | `types.ts`, `question.ts`, `steps.ts` | Task kinds and field specs (`SlotSpec`, the target a body field names), `Solution`/`SolutionStep`/`Cue`, `SolveInput`, the note budget and the one way a wording is fitted to it, reconciliation of revealed steps after a recompute |
| Entry and registry | `solvers.ts`, `methodScope.ts`, `solveMemo.ts`, `solveInputFaces.ts`, `methods.ts`, `methodSupport.ts`, `routes.ts` | One method-scope gate and task dispatch, immutable-input memoization, canonical hull-face order, method availability and refusal advice, stable method/route identities and costs |
| Coordinate-vector method | `coordinate*.ts`, `coordinates/`, `affine*.ts`, template/constructed-point frames and shared section/measure steps | Exact affine or metric coordinate derivations from verified source givens; dependency-checked vector/scalar presentation and bounded alternative section algebra; shared signed cross-product, contour and complementary-volume witnesses |
| Typed proof framework | `claim/`, `rules/`, `planning/`, family adapters (`angles/`, distances, `sections/`, `positions/`, `measures/`, `solids/`, selected parts), `argumentSelection/`, `bench/` | Original source and theorem checks; one source-owned relational closure, metric agenda and bounded constructor inventory; concrete evidence, independent replay and complete-proof ranking; checked bilingual semantic publication and durable complete-argument reconstruction; structural roles in `planning/structure/` and teaching partitions of checked proofs; boundaries in [solver-search.md](solver-search.md) |
| Trace method | `traces.ts`, `trace*.ts`, section ratio and similarity modules | A school section construction through the task context, justified face-plane closure and a checked walk; typed geometric events feed pure wording, while construction provenance supplies directed shares for a separately checked measurement continuation |
| Construction tasks | `constructionTasks.ts`, `parallelSections.ts`, `givenPlane.ts` | Tasks whose answer is a constructed object, over the pure cores of `model/parallelPlans.ts` |
| Classification | `sectionKind.ts`, `polyhedronKind.ts` (with `geometry/polygonKind.ts`, `polyhedronKind.ts`), `claims.ts`, `incidence.ts` | Exact naming of a section polygon or a polyhedron; decisions made once before any method runs |
| Presentation | `claim/semanticExplanation*`, `claim/arithmeticWork.ts`, `claim/semanticPublication.ts`, `publicPresentation.ts`, `stepViews.ts`, `cueLabels.ts`, `solutionLabels.ts`, `planeNames.ts`, `answerShape.ts`, `helpers.ts` | One checked mathematical explanation and arithmetic ledger, shared structural teaching hints, actual bilingual paragraph bounds and theorem-witness drawings; common question, name, plane-order, view and scale decoration |
| Dimensions | `dimensions.ts`, `roundDimensions.ts`, `templateDimensionSteps.ts` | Normalizing and scale-restoring steps; derived round-body dimensions |

A new task kind needs a spec in `types.ts`, a row in the coordinate table (an explicit refusal until supported), a place in `KIND_METHODS` and exact-result tests; bounded section, skew-distance, perpendicularity, measure, selected-part and whole-solid adapters are enabled for their certified source domains, and ordered volume ratios use coordinate volume decompositions or certified geometric comparisons. For a segment division ratio, the coordinate solution takes the
direction of a given perpendicular line as the plane's normal.

### The step contract

- **Every step has a non-empty set of cues**, because the active step's drawing replaces the previous one
  entirely; an empty set would mean "erase everything" and an arithmetic step would extinguish the
  construction whose numbers it discusses. A cue set shared by several steps is declared once in the solver.
  Normalization uses the first drawing unless the proof constructs points, when only source point and body cues
  remain; scale restoration keeps the final drawing. A frame cue shows the coordinate axes for its step,
  independently of the workspace's saved axis visibility. `solvers.test.ts` checks the rule over the corpus.
- **Every step has a non-empty `note`** that explains the mathematics of that step, not the branch the
  solver took, and is bounded by a note budget in `types.ts` (the walkthrough column is ~309 px wide: a sentence fits under
  a screen of formulas). A note describes the solution on screen, not the construction in general. A step's
  title says what its lines actually hold and names its own objects; titles in one solution are unique
  (`printedProof.regression.test.ts`).
- A step may name where it is read from (`SolutionStep.view`, D-060): one rule per geometric situation in
  `stepViews.ts`, applied to every method alike, decided in exact arithmetic from the step's cues, never from
  a title or an id (dihedral angle along its edge, line–line angle across both lines, line–plane angle across
  the line and the normal, distance to a plane along the plane, complete planar triangle witnesses before
  the task's section or distance view, otherwise triangle/section face on, none for a plane
  equation, volume, surface). `trueShape` means the step's figure lies in a plane across the view direction;
  the view is turned to the side of the opening isometry so two methods agree and a flight is under a quarter
  turn. `stepViews.regression.test.ts` checks every step of every library task against an oracle.
- A point the solution builds is announced where it is defined (`SolutionStep.defines`), and a point is
  defined before the class first reads its name even though premises enter lazily (the finished list is
  ordered, not patched per construction). Auxiliary points are numbered by the ones the class sees (indices
  used in the scene or checked worksheet remain reserved); performed aliases remain stable when a proof changes. A point the statement gives is not
  "built"; steps that rely on it say so. A section's corners are lettered by one rule for all methods
  (one rule in `helpers.ts`: the teacher's names first, then `P₁…` along the polygon), because switching method must
  not rename a corner.
- A refusal states a limit of the platform in mathematical words, names what is missing for this figure or
  task from its retained premise, point-construction or measurement boundary, and sends the teacher only to arguments that answer these data; it never exposes search internals or
  claims school mathematics cannot do something. A degenerate task (by its own statement) is answered once,
  before any method.
- Repeated or congruent calculations share a paragraph only when their checked operands and witnesses support the grouping; folding their printed rows does not reduce the proof's mathematical work.
- Some answers are words ("Lines AB and CC₁ are skew"); KaTeX has no Cyrillic, so `Solution.answerText`
  carries the sentence and `answerTex` the deciding facts, both following the answer's disclosure (D-024,
  D-059); exact scalar aliases carry their numeric definition closure in transient answer data, available
  through answer-local Notation independently of step reveal.
- An angle that is not a table angle is printed as a teacher writes it (of arcsin, arccos and arctg the one whose exact
  value is shortest: fewest radical summands, then fewest digits, a tie going to arctg), chosen by the exact value
  alone so every method prints one answer and it stays comparable with `expected`; `answerShape.ts` therefore ignores which of the
  three functions an answer uses. The solver writes the Russian names tg, ctg and arctg; the English interface draws
  them as tan, cot and arctan (`src/ui/atoms.tsx`), leaving a teacher's own lines as typed. Coordinate angles choose a non-obtuse pair of directions and say
  so before drawing; the renderer never folds oriented angles.

### How the arguments relate

- **One registry.** `solutionMethodSpecs.ts` holds labels and explanations without importing the solver;
  `methods.ts` computes availability, and the app assembles one
  `SolveInput` (structured fields, resolved points, faces, bodies, the original scene) that serves
  availability and the chosen solver. It is assembled in one place (`tasks/taskSolveInput.ts`) for the
  app, the task book and the tests alike; the app only prunes it to the question on view. A task-book
  entry states the argument it opens with and the ones it advertises (`method`, `methods` in
  `tasks/library.ts`). Round-body tasks are formula-only (shown as "Solid formulas", D-091). Labels are
  never inferred from a title or prose. Template premises hold only while rebuilding the template
  reproduces the current vertices; admitted inverse cube, box and regular-pyramid dimensions retain the stated diagonals, lateral edges or apothems and derive missing edges and heights through checked Pythagorean arguments, while general-source metric proofs retain the authored SAS/SSS base and height premises, or all six tetrahedron edges with regularity independently replayed before regular-face and height arguments; inverse volume givens retain the original volume and known dimensions separately from the recovered length, deriving a semantically identified canonical edge or height through a replayed school formula proof before the coordinate frame uses it.
- **The geometric method is a complete school argument** (D-091). The source-owned agenda closes checked relations and targets the metric quantities of an open reduction; exact positions only screen or propose roles, while original theorem applications and independent replay justify the answer. First-proof traceback and bounded alternatives preserve ordered evidence, complete output bundles and construction ancestry; shared mathematical work determines their ranking, and one semantic publisher checks the actual school explanation in both languages ([solver-search.md](solver-search.md)).
- **The volume method must derive the volume independently of the distance it then computes**: when the
  supporting height equals the answer it refuses by name (symmetric figures) and points to the geometric
  argument; a vertical the figure states is a given, not a re-derivation.
- **The trace construction** (`traces.ts`) proves incidence and directed shares; measurement has its own proof. It reads the plane
  field (a plane by parallelism is argued from its own construction), closes the knowledge of which face
  planes have a known trace through checked direction transfers between parallel native faces, allocates bounded branches by exterior auxiliary burden, walks the section both ways round and chooses its walk by mathematical event work and auxiliary burden, then semantic wiring. Carriers include
  native faces and catalogue sections, plus bounded triangular sections through named hull vertices whose
  sides lie in native faces and whose initial trace follows two source-defined point incidences or one
  with a contained premise line;
  route producers (`routes.ts`) price construction alternatives, and complete measurement routes are ranked by replayed work. The selected trace construction is named even when it is the only offered route. Every meeting is
  computed twice and the closed polygon is compared with the exact section; a disagreement is a refusal,
  never a step (D-069). A refusal names the missing justified construction or an incomplete carrier search
  when its recorded allocation stops enumeration. `traces*.test.ts` sweep grids of figures and point triples, plane forms and
  routes. The trace measurement certificate submits the retained walk to the shared resumable source agenda, finishes its bounded proof extraction,
  and checks fresh acyclic replay; checked semantic paragraphs retain the selected route's exact corners,
  carriers and reasons before its metric continuation. Construction provenance supplies exact corner ratios through planar similarity
  (`sectionVertexRatios.ts`, `traceSimilarity.ts`, `planarRatio.ts`); every claimed vertex incidence
  requires a displayed derivation, and unsupported claims refuse the route. A directed share or the
  entry and exit of a trace through a triangular face locates a supporting-line meeting on a finite side. Certified section and
  segment–plane measurements replay the retained construction definitions, incidences and directed shares
  from original source authority with the same point names, and segment–plane certificates also serve the geometric method, including native prism transversals cut by equal-share planes, bounded auxiliary-plane intercepts for spatial transversals and the reference plane's trace for a plane given by a parallel plane (`traceSchoolMeasurement.ts`,
  `traceSchoolContinuation.ts`, `traceReferencePlane.ts`); failed school attempts remain separate from a selected coordinate
  continuation. A default projection can use the exact corner ratios directly when the school projection needs a
  general-purpose metric tool. If the checked shares bound a base with clipped corners, it subtracts the corner
  triangles (`traceBaseProjection.ts`) and can present the retained meetings of one face trace together. Explicitly
  saved legacy routes and other retained boundaries continue
  with coordinate derivations identified separately from the stable trace-method name by the selected solution’s continuation (`traceMeasurement.ts`, `sectionCoordinates.ts`).
  The continuation reuses verified edge shares for side vectors and trapezoid heights, and can obtain an edge’s remaining share from the horizontal trace and a point at another height. A native pyramid’s homothetic section scales its reference area.
- **Constructions answer with the object** (group "Constructions"): the section, parallel sections, a line
  through a point parallel to a line, a projection. The answer is the constructed object's sentence and
  certificate; nothing is built on reveal, the object appears on the drawing only through the explicit press
  in "Problem data" (one history step). Refusals shared with the drawing press come from the pure cores of
  `model/parallelPlans.ts`; geometric section construction uses the same checked boundary root as section measurement, without demanding an area, and the trace method keeps its own walk with checked corners where that search has no proof.
- **Classification** (`geometry/polygonKind.ts`, `geometry/polyhedronKind.ts`) is exact (squared lengths,
  exact parallelism, zero scalar products, never a tolerance), the most specific name wins, and it selects
  and certifies a candidate but does not supply the displayed proof. A plane through the apex and a full base chord of a pyramid gives a triangle. Coordinate classification checks
  translated prism bases and their regularity, or certifies an octahedron’s full boundary as two pyramids over a common square or by determinant signs and Euler’s formula. The geometric
  `classification/` independently proves the selected six cube face centres using a square, opposite polar arrangement, complete supporting triangular fans and midpoint edge lengths; it shares the source-bound midpoint frame with selected face-centre volumes, whose complete bipyramid partition justifies using the common base and total height; a selected right prism or pyramid is measured through its proved shape certificate (`rules/selectedBodies.ts`), which also lists the exterior faces once for its surface sum and names the body (a regular tetrahedron by six equal edges), while the exact hull only proposes the base. A plane that only touches the polyhedron
  is refused once, before any method.
- **Measurements** are shared exact model data: `model/solidMeasures.ts` (round solids; the factor before π
  as a sum of rational multiples of square roots), `model/polyhedronMeasures.ts` (volume by a signed
  triple-product fan, exact face areas), `model/measures.ts` (inspector). Solvers and the inspector use the
  same numbers; the geometric method never returns a number the coordinate method would not agree with.
  The coordinate argument for a right square frustum verifies parallel homothetic bases and a perpendicular
  axis in the hull before deriving the two pyramid heights or the lateral trapezoid height.
  Circular-base volume arguments check authored azimuths around the regular contour and across translated bases, and a tetrahedron on two cap diameters uses their signed determinant.
  The measurement task kinds take a `solid` field (the figure, a round body or a polyhedron on points)
  resolved once in `types.ts`, and a round body wearing a polyhedron-only school task is refused by one gate
  before the proof is built. A polyhedron on points is measured over its own faces (`SolveInput.polyhedra`). A tetrahedron with disjoint
  corner cuts parallel to the opposite faces uses the vertices of the retained affine half-spaces to justify subtracting the cubed edge shares.
- A polygon's area is derived in the step that prints it, once, through shared generators; faces of equal
  area are measured once and named by their ends; a step that measures several polygons tells them apart on
  the drawing (faces of one area share a colour, neighbouring groups alternate) and a face has one name in
  both methods.
- An arrow that shows a direction is drawn at a share of the figure (a power-of-two rescale, direction
  untouched), because a normal's magnitude is not a claim the drawing makes; a perpendicular the figure
  contains keeps its length.
- The net uses the same measurements for labels; its geometry is numeric layout. One `FoldPlan`
  (`geometry/foldPlan.ts`) describes everything that moves under the global unfold command (polyhedron
  faces and visible cones; cylinders and spheres remain spatial context; a section is drawn on the faces so
  it hides while the plan is open). A cone sector is animated as an isometry (D-084) ending exactly at the net
  sector. The plan has a geometry-derived identity (topology, coordinates, ids, dimensions); when it changes
  the animation is cancelled, stale progress becomes inactive before effects run and the recorded camera is
  restored. The final framing keeps the saved viewing direction unless it is nearly edge-on to the sheet.

### Writing conventions for generated steps

These are enforced piecemeal by corpus tests, not by one rule, so they are recorded here.

- A formula is stated in letters, **substituted, then answered**; the substitution is one more line of the
  same step, never a step of its own (the walkthrough counter is the class's only navigation). A substitution
  carries the name it is the value of. Shared generators in `helpers.ts` write the lines so the coordinate and
  school arguments write one sum one way.
- Generated formulas are bounded by construction, not trimmed afterwards: at most two summands per row (a longer
  sum wraps between its terms, and a long sum over a whole number is written as the multiplied side, so Heron reads
  `16·S² = …`, a sum over a product is a stacked fraction, and the position of a foot on its line is written as the ratio
  `C₁H/C₁M`; a formula still too long for a row is written in letters for its lengths and ratios, defined on the
  row above; an abbreviation letter is the last resort and is never a serial symbol), a chain wider than 72
  characters continues on the next row and a step prints at most nine rows. An acute angle can use the tangent
  directly when the proof establishes both legs. The formatter collects equal summands, abbreviates polygon names
  longer than six vertices with an ellipsis, shortens chains of a single relation and joins factors with an explicit `·`. The gate is
  `e2e/walkthrough-formula-width.spec.ts`, a property test over every line of every library task by every
  method.
- A positive number is not written starting with a minus. A quotient is not stacked
  bar-over-bar: a colon replaces nested fraction bars, with the divisor bracketed unless it is a whole number or one fraction. A directed share
  is substituted where it stands. Heron's factors are multiplied out in pairs.
- A triangle is not a sum of triangles; a sentence never names steps that do not exist; a step whose whole
  content is a construction draws that construction; a premise states the one reason that applies to it.
- A side fact (a given length, an incidence, a definition, a construction) is stated in the step that first uses it,
  never as a step or a line of its own before it: the semantic renderer prints no row for it (`isBookkeepingAssertion`),
  names an auxiliary point in a sentence of the note, and titles a step by its last substantive result or by a construction
  it introduces for a later step. A note attaches each reason to its fact (one sentence per theorem) instead of listing theorem names; an
  answer is the quantity, not its square.
- A TeX command needs a double backslash in a TypeScript string; `printedProof.regression.test.ts` finds bare command
  words (`dfrac`) over the corpus.

### Method and route choice

`src/ui/MethodChooser.tsx` names the stored method in one line that opens compact choices with visible refusal reasons and mathematical explanations on request; formula-only text applies only to the selected formula method, and routes appear only when there are two or more. `solutionRoute` (a
`RouteCode` over point ids) is saved preparation: absent means the default, a method change clears it, a code
that no longer fits falls back quietly (`Solution.routeFallback` is a preparation flag, never a `warnings` line,
because warnings are shown in front of the class). A method or route change is saved but is not an undo step
and restarts the reveal.

A task nobody has chosen a method for (a fresh board, a book task, a task kind change) opens with the geometric
method where its kind has one (`defaultMethodFor`). While that default stays the choice (`methodDefaulted`,
workspace-only), `useSolution` replaces a method that cannot answer by the coordinate method, else the first that can,
and says so in a message; a method the teacher chose or a saved document stores is never replaced and states its refusal.

## Solution steps

`Solution.warnings` holds only always-visible computation limits and omitted context; a task-specific
conclusion (section type, contact, zero distance, collinearity) belongs to a revealed proof step, and
collapsing steps hides it again. A word answer sits in the answer card, hidden and shown with the answer.
Every step has a stable `id`; reveal state is tracked by id, and `src/solve/steps.ts` carries it across a recompute (a revealed step is not closed, a scale step inserted in front just shifts the
counter).

**The freshness boundary.** Editing the figure, the task kind or the data invalidates the previous solution;
switching the length unit preserves reveal progress while the answer is recomputed; an
undo that touched none of them does not either.
`src/app/solverService.ts` owns one locale-bound cancellable worker; request generations and exact task
keys reject late replies, and replacing the active request or changing locale terminates busy work.
The selected result precedes method availability, which refines refusal advice without replacing a
published successful proof; pending computation hides old answers and cues while retaining progress
for reconciliation. Every search limit is counted in work, so the page publishes what an unhurried solve
publishes and a reload finds the proof it saved, on any machine. The command clock only decides when
the page first hears: a selected solve it stops unwinds with no result, the page stays pending with the
availability known so far, and one resume finishes the solve on the retained source. A method of the list
that the clock stops stays undecided, never remembered as a refusal, and the same resume decides it, so
the list does not depend on time either; explicit saved-proof replay keeps a separate cumulative work bound.
A bounded worker-local inventory reuses exact inputs across cloned requests, and worker faults offer retry.

- **"Update answer as you edit"** (D-024) keeps the answer attached to deliberate changes through transient
  `AppState.followAnswer`, set under a shown answer. An edit, a drag end or an undo/redo whose question keeps its
  `questionShape`, task kind and data keeps the reveal intent and recomputes from the latest values
  (following the answer retains only the latest pending edit while an initial solve finishes; ordinary
  dragging waits for its end). Any other change invalidates. The
  reducer ends it whenever the task stops being solved or the answer is hidden. A refused position shows the
  refusal in the answer's place and the reveal progress waits, returning when the point does.
- **Inside the walkthrough** (D-024, D-099) what the teacher draws after entry is drawing, not question, until
  the task names it. An object absent from `lessonCheckpoint` is a lesson addition; `src/app/lessonAdditions.ts` keeps those nothing reaches (a `vertex` point never; what a checkpoint
  object, task data or a statement token is built from or names is reached). `questionView(state)` is the scene
  without them, and every comparison reads it (reducer invalidation, drag end, answer following, `taskKey`, the solver input); the solver input is pruned with the key, or a stale solution would stay on screen. With
  nothing excluded it is the scene object itself, so outside the walkthrough nothing differs.
- **A point the teacher creates never takes a reserved solution label**: transient `reservedLabels`
  survive pending recomputation, while a returned proof that conflicts with an existing lesson addition
  waits for the teacher to rename or remove that point; authored names are never changed by the solver.

**Two-press steps.** The saved `stepReveal` option and current `revealedStage` let a step open in two
presses: at `question` it shows number, title and cues (it becomes the active step, D-060) while formulas and
note stay behind a visibly closed area; "Next step" completes the waiting step before opening the next one's
question. Only the last revealed step can wait, so one stage beside the counter suffices; the reducer resets it
to `full` when nothing is revealed or the option is off.

### Where a step is read from

A revealed step whose solver named a view carries two presses under its row, only on the step in focus (a trace
solution has a dozen steps), and both keep that step active.

- "View …" flies the scene camera to the view (`Viewport.flyAlong`, aimed into what an overlay drawer leaves);
  with no figure on screen the figure is first put beside the flat drawing through `set-with-figure`. The flight
  is the teacher's camera and never document state.
- "Draw in true shape …" (where the view is `trueShape`) stands the orthographic drawing on the step's plane beside
  the figure. The tab and pairing go through ordinary preparation actions; the live plane is
  `AppState.stepPlaneId` (only the id is kept: the plane is that step's `view` read from the solution as it is
  now, so a followed answer carries the drawing along). It is dropped when a base is chosen in the drawing's own
  list or another step's plane is asked for, and with the revealed steps when they are reset. The drawing is
  built on a `DirectionBase` (`src/geometry/project.ts`): an exact direction plus a point of the plane, beside
  the saved `ProjectionBase` kinds (the four of the figure, which the layout reads as they are, and a coordinate plane or a plane in
  space, which the workspace resolves into a `DirectionBase` first); only `ProjectionBase` is in `PresentationState`; saved disclosure instead identifies a step whose plane is reconstructed from the validated current proof. Plane names follow one rule (`StepPlane.short`: the spanning points, else the angle in
  school notation; longer than twelve characters becomes a phrase carried in the accessible name).
- The step plane offers its exact cue figure or the whole projection; the focused figure uses only the owning step’s planar witnesses and their matching scene identities for both drawing and picking, while the whole projection draws the active step's cues (`src/ui/projectionCues.ts`), and every mark
  is the parallel projection of the scene's own mark (the angle mark's geometry is `src/scene/cueShapes.ts`, which
  both consume), never one redrawn on paper: a foreshortened angle is not
  dressed up as its true size (D-069) while a right angle, decided exactly, is marked by its corner. Cue labels
  use one placement rule and their halo is a number in drawing units. Line and plane cues are
  left to the scene, and the net draws no step cues.

## The solution walkthrough

"Solution walkthrough" (D-099) turns the workspace into a card beside the drawing carrying the statement and the
steps; nothing becomes read-only. State is `AppState.walkthrough` (`'card' | 'collapsed' | null`) and
`lessonCheckpoint`; these live handles end on document replacement, while saved intent and disclosure reconstruct a validated walkthrough with a new drawing baseline.

- **Entering and leaving.** The press in the problem column is disabled with its reason while data are
  incomplete, a blocked surface refuses the task or the method does not fit (`src/app/taskReadiness.ts`).
  Opening waits for the worker result bound to the current task and opening intent; a refusal is shown in the
  problem column, an accepted solution is entered by `enter-walkthrough`, which cancels what is half done,
  folds the construction column to its stub and puts the problem column away. Leaving restores both columns and
  keeps the tool, the solution and its progress; Escape does not leave it. **The solution is visible only inside
  the walkthrough**: outside it no drawing carries a step or answer cue and no statement token an accent.
- **Inspecting notation.** The card links visible names and formulas to exact scene points, disclosed cues and step-owned figures for symbols such as V₁ (`src/ui/solutionNotation.ts`, `src/app/solutionFocus.ts`), temporarily replacing the step overlay while its framing and saved progress stay fixed.
- **The teacher's own solution as a source** (D-104). `AppState.walkthroughSource` (`'solver'` by default, workspace state, `'solver'` whenever no walkthrough is open) says whose steps the card presents; with `'teacher'` nothing is solved, `src/app/teacherSolutionView.ts` turns `Scene.teacherSolution` into the ordinary `Solution` record with cues read from the live figure, and the reveal is not restored after a reload and is kept through every edit of the drawing (`withTeacherWalkthrough`). `hiddenObjects` holds back the objects of the steps not yet revealed, and the scene is stripped of the teacher's solution before the solver sees it (`solverFrameView`).
- **Layout.** `workspace--walkthrough` is a grid: above 1400 px stub, drawing (3fr) and card (2fr); up to 1400 px
  the drawing and card side by side under a "Panels" row; up to 760 px the card is under the drawing. The
  problem column stays mounted but inert behind the card. Collapsed, the strip carries `StepRemote` (which
  presses the card row's actions and keeps no state; one function says what the next press is) and a caption
  over the drawing names the step in focus. The canvas width changes on entering, folding and leaving, so the
  scene gets `layout` and makes one refit of an untouched automatic frame; revealing and stepping move
  no camera, and a step's own views still do.
- **The card** (`src/ui/Walkthrough.tsx`): head, scrolling area (statement, question, warnings, method line,
  steps as rows, the step in focus written out, final drawing), lesson-changes row and a navigation that does not
  scroll away; the answer stands in its own band so it is never below the fold. Step Back is the exact inverse
  of one `reveal-next`. Its type follows "View → Size" through `--walkthrough-scale`, and a narrow card draws
  formulas smaller by its own width so a proof line is whole.
- **What was drawn.** `lessonCheckpoint` holds the document as it stood on entry plus the reveal, method and
  route. `src/app/lessonChanges.ts` describes the difference in words by object. `return-to-walkthrough-start`
  restores scene, task, statement and unit (not class variants, not preparation) as one ordinary undo step. On
  `exit-walkthrough` the solution and progress stay; if the drawing differs from the checkpoint the strip offers
  Remove / Keep until the next content change or entry. The old checkpoint drawing stays transient; saved question membership and disclosure never serialize that checkpoint or its proof authority.
- **Freshness is one flag, not two**: `solved` and `solutionStale` form three states (none; one belonging to the
  current figure; a previous one that is stale and no longer on screen). An edit that raises `solutionStale`
  clears `solved` in the same action and an opened document has both cleared; pinned by an exhaustive sweep in
  `src/app/solutionFreshness.test.ts`.
