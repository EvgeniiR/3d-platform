# Stereometry: drawing and solution

An interactive lesson workspace for Russian secondary-school stereometry.

Teachers can prepare an exact 3D construction, connect a problem statement to the
objects in the scene, and reveal a coordinate-vector solution step by step in front of
a class. The product is aimed at grades 10–11 and the geometry problems commonly found
in the Russian Unified State Exam.

The interface is intentionally Russian. Repository documentation and source code are
English.

**Live platform:** [mathplatform.app](https://mathplatform.app/stereometry/)

![A solved task in the teacher workspace](docs/assets/readme-workspace.png)

## What problem does it solve?

Most geometry software can draw a solid, and computer-algebra systems can calculate an
answer. A lesson needs both, connected:

1. Build or choose the figure.
2. Add the points, lines, circles, and round solids used by the problem.
3. Write a statement whose references stay attached to those objects.
4. Select what must be found.
5. Reveal the exact solution, one explained and annotated step at a time.

The drawing is not a decorative preview of the calculation. It is a teaching surface:
every solution step names the vectors, planes, angles, perpendiculars, or sections it
is discussing.

## Highlights

- **Exact mathematics.** Rational numbers, radicals, and symbolic `π` remain exact in
  the model and solution. Decimal values appear only as explicitly marked
  approximations.
- **Three connected drawings.** The spatial scene, net, and orthographic projection
  share semantic selection, visibility, construction, and solution cues.
- **Classroom unfolding.** Polyhedron faces hinge open and cone surfaces roll out
  isometrically into the same net layout, with a scrubber for stopping mid-motion.
- **Geometry that survives editing.** A midpoint, projection, surface point, inscribed
  body, or section is stored as a definition rather than a snapshot of screen
  coordinates.
- **Classroom-first disclosure.** Answers, solution steps, and computed measurements
  stay hidden until the teacher reveals them.
- **Linked statements.** Names and parameters in the text update with the scene, while
  the solver reads explicit structured fields instead of guessing from Russian prose.
- **Prepared presentation mode.** Authoring controls leave the stage while navigation,
  drawings, steps, and answer reveal remain available.
- **Offline-first documents.** Drafts and named lessons are durable on the device.
  Cloud synchronization and online publication are optional layers.
- **Mouse and interactive-board input.** Important operations have visible,
  keyboard-free routes and large touch targets.

![The same lesson in presentation mode](docs/assets/readme-presentation.png)

## Supported mathematics

The solver currently covers:

- angles between lines, a line and a plane, and two planes;
- a dihedral angle at an edge;
- distances from a point to a line or plane and between skew lines;
- plane equations;
- triangle areas and tetrahedron volumes;
- plane sections and their exact areas;
- volumes and total surface areas of cylinders, cones, and spheres.

The scene supports:

- cubes, cuboids, regular prisms and pyramids, a regular tetrahedron, and a regular
  octahedron;
- manually entered closed convex polyhedra;
- cylinders, cones, and spheres, including bodies defined relative to a polyhedron;
- dependent points, segments, vectors, face circles, projections, symmetries, and
  exact section constructions;
- exact dependent surface points on round solids, with named 15° snapping for latitude,
  longitude, base-circle angles, and lateral angles;
- nets and orthographic drawings with exact length labels, including animated
  polyhedron and cone unfolding.

A built-in task library provides ready-to-open examples for school stereometry and
Unified State Exam practice.

## Product scope

This is a focused school-geometry tool, not a general CAD system or CAS.

- Polyhedra are closed and convex, with a protective limit of 40 vertices.
- Non-convex surfaces, holes, and multi-contour sections are not modeled.
- Documents use ordinary lengths, a conventional unit, or one positive symbolic scale
  `a`; several independent symbolic parameters are outside the current model.
- Unsupported exact operations stop with an explanation instead of returning a
  plausible approximation.
- Desktop is the primary workspace and an interactive board is the secondary one.
  Mobile authoring is not a target workflow.

The rationale behind these boundaries is recorded in
[the decision log](docs/decisions.md).

## Run locally

Requirements:

- Node.js 22 or newer;
- npm;
- a modern browser with WebGL support.

From a cloned checkout:

```bash
npm ci
npm run dev
```

Vite prints the local address, normally <http://localhost:5173>.

## Build and offline use

```bash
npm run build
```

The build is written to `dist/`:

- `index.html` is the regular static build;
- `app.html` is a packed single-file build that can be opened directly from disk.

Three.js, KaTeX, fonts, styles, and application code are included locally. The offline
build does not require an account, server, or internet connection.

## Optional cloud service

Cloud support is enabled only when the client is built with:

```bash
VITE_CLOUD_ENABLED=true npm run build
```

The same-origin Fastify/PostgreSQL backend adds:

- password, Google, and Yandex ID authentication;
- per-account offline caches and synchronization;
- immutable online share snapshots;
- server-side document validation, quotas, and conflict protection.

The application remains local-first: writes reach the device before the network, and a
server outage does not block lesson preparation.

See [backend architecture](docs/backend.md), the
[HTTP contract](docs/backend-api.md), and [deployment notes](infra/README.md) before
running the cloud service.

## Verification

Run the checks separately:

```bash
npm run typecheck
npm test
npm run build
npm exec playwright test
```

The test suite covers exact arithmetic, model invariants, geometry, solvers, persistence,
the server, rendering, pointer input, responsive layout, and complete browser workflows.
Cloud UI scenarios have a separate deterministic configuration:

```bash
npm run test:e2e:cloud
```

Testing policy is documented in
[docs/testing/automation.md](docs/testing/automation.md).

## Repository map

| Path | Responsibility |
|---|---|
| `src/math/` | Exact rational and radical arithmetic, parsing, and formatting |
| `src/model/` | Scene definitions, dependencies, bodies, measurements, and validation |
| `src/geometry/` | Hulls, visibility, sections, nets, projections, and intersections |
| `src/solve/` | Task specifications and exact step-by-step solvers |
| `src/scene/` | Three.js rendering, picking, camera behavior, and drag sessions |
| `src/app/` | Document state, actions, persistence, sharing, and cloud synchronization |
| `src/ui/` | React workspace, inspectors, panels, dialogs, and presentation surfaces |
| `server/` | Fastify API, authentication, PostgreSQL storage, and maintenance |
| `e2e/` | Playwright workflows for desktop and interactive-board input |

## Documentation

- [Architecture](docs/architecture.md) — current data flow, model boundaries,
  persistence, rendering, and UI structure.
- [Decisions](docs/decisions.md) — stable product and technical choices with rejected
  alternatives and trade-offs.
- [Backend](docs/backend.md) — cloud service structure, authentication, synchronization,
  storage, and file map.
- [Backend API](docs/backend-api.md) — request and response contract.
- [Testing rules](docs/testing/automation.md) — deterministic browser checks and
  property-based coverage.
- [Teacher walkthrough](docs/testing/teacher-walkthrough.md) — manual visual review of a
  complete lesson workflow.
- [Contribution rules](AGENTS.md) — repository language, product boundaries, UX
  constraints, and required verification.

## License

Copyright © 2026 Evgenii Romashkan. Released under the [MIT License](LICENSE).
