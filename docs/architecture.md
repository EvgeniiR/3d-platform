# Platform architecture

This document records the current boundaries between the exact mathematical model, numeric
visualization, application state and the interface. It is meant to be enough to find your way: read
all of it, then the area file for the code you touch (the table below). The reasons behind stable
product boundaries are in [adr.md](adr.md); the server is in [backend.md](backend.md) and its
contract in [backend-api.md](backend-api.md).

## Data flow

```text
Scene with exact definitions
  → resolveScene
  → convex figure analysis and validation
  → exact solvers and geometric predicates
  → numeric representation for Three.js, the net, and the projection
  → the interactive action returns to Scene as a relative definition
```

`Scene` stores not coordinates but the meaning of every added object: a midpoint, a ratio along a
segment, a position on a face or a round surface, a section's cutting plane. Changing the figure's
dimensions carries dependent objects along instead of freezing them into approximate numbers, and
stored data holds codes, never language (D-021).

## Module map

| Path | Owns |
|---|---|
| `src/math/` | Exact rationals on `BigInt`, finite sums of radicals, parsing, number formatting, the dimension (scale) model |
| `src/model/` | `Scene` types and the exact object model: templates and their givens, the convex figure (`figure.ts`), the scene in layers with no barrel (`definitions.ts` what a definition refers to and when two are the same, `sceneObjects.ts` ids and the collections, `sceneNames.ts` plain names, `resolveScene.ts` definitions to coordinates, `sceneTemplate.ts` build and rebuild from a template, `sceneWording.ts` the localized sentences; each imports only the ones before it in this order), dependency and removal records, measurements, `sketch.ts` (isolated, see [sketch.md](architecture/sketch.md)) |
| `src/geometry/` | Pure exact and numeric geometry: hull, visibility, sections, projection, nets and fold plans, quadrics for round solids, polygon and polyhedron classifiers |
| `src/scene/` | Three.js rendering and everything about the camera and pointer in 3D: the `Viewport` facade and the layers behind it ([scene.md](architecture/scene.md)), frame loop, flights, palette |
| `src/solve/` | Task specifications and the exact step-by-step solvers (module groups in [solver.md](architecture/solver.md)) |
| `src/tasks/` | Built-in task book (`book/`: every collection written as `BookEntry` records through one builder with collection defaults; `library.ts`: the record type, the assembled list and the loader) and its metadata, the one assembly of a `SolveInput` from a scene, kind and slots (`taskSolveInput.ts`), statement compilation and references, problem variants |
| `src/app/` | Document state and the reducer (`store.ts` is the import path, `store/` the modules; see [state.md](architecture/state.md)), actions catalogue (`objectActions.ts`, `multiObjectActions.ts`), persistence (`persist.ts`, `repository.ts` and its adapters), sharing, cloud exchange, selection, history, `App.tsx` as the composition root (see [ui.md](architecture/ui.md)) |
| `src/ui/` | React surfaces: panels, inspectors, flat drawings (net, projection), the construction column (`figure/`), the sketch subsystem (`sketch/`), dialogs, walkthrough, help (`help/`) |
| `src/input/` | The one click-versus-drag decision (`gesture.ts`) |
| `src/i18n/` | Message catalog (Russian source, reviewed English), locale selection, plural and number rules, the pre-application page text (`sitePage.ts`) |
| `src/cloud/`, `src/auth/` | Client side of the account and cloud: HTTP backend, sign-in service, remembered auth outcome |
| `src/admin/`, `src/analytics/` | The shared operator dashboard and analytics contract |
| `src/present/` | Authored presentations, outside the exact model and the document: engine, shell, stage, effects, topics and their catalog ([presentations.md](architecture/presentations.md)) |
| `src/testing/` | Test doubles of the contract: in-memory cloud and catalog backends, the cloud-e2e seam |
| `server/` | Fastify API: `routes/`, `auth/`, `documents/`, `shares/`, `catalog/`, `db/` (SQL migrations), `maintenance/`, `mail/`, `testing/` (PGlite harness); see [backend.md](backend.md) |
| `e2e/`, `playwright*.ts` | Browser suites (PC and board projects, cloud UI) |
| `infra/`, `scripts/` | Deployment (compose, Caddy, backups) and build helpers |
| `public/` | Static assets, legal pages, service worker, crawler files |

Layering rules that hold throughout: `math` and `geometry` know nothing of React or the document;
`model` may not reach up into `tasks`, `app` or `ui`; `solve` never touches Three.js; the renderer never
re-solves a task; `model/sketch.ts` imports nothing from the exact model; `present` reaches only `three`, React,
`i18n`, `math`, `geometry` and `vendor`, and only the dynamic import of its route in `src/main.tsx` reaches it.

## Shared invariants

- **Exactness.** Mathematics is exact; the screen may be numeric (D-003). An unsupported operation is
  refused with an explanation, never approximated (D-069). The word "exact" never refers to a pixel.
- **Definitions, not positions.** An object is identified by its definition (D-039); topology comes from the
  vertices and is not stored (D-030); a section is stored as its plane (D-092, D-097).
- **One rule, one place.** Visibility (D-005), picking (D-073), line and face naming, action wording,
  selection and gesture decisions each live in one module that every drawing and panel asks.
- **Document versus workspace.** The document holds lesson content, preparation and bounded solution intent
  and disclosure, restored only against the current source and argument; camera, selection, tools, themes,
  panel widths and live session handles remain workspace or device state (D-016).
- **Display rules do not rewrite data**: names, orders and notations are chosen at display time.
- **Forward-only migration**: every persisted field gets a document version so an older client refuses a newer
  lesson instead of erasing it (D-076).
- **Disk before network** (D-022) and the server decides divergence (D-027).

## Areas

Each area file holds the reference for the code of its area: current responsibilities, data flow and
the constraints that are not obvious from the code.

| File | Area | Code |
|---|---|---|
| [model.md](architecture/model.md) | The exact model: supported geometry and templates, round bodies, dimensions, number and name formatting, lines and vectors, plane sections | `src/math/`, `src/model/`, `src/geometry/` |
| [scene.md](architecture/scene.md) | The Three.js viewport and its layers, the frame loop, the camera, visibility, hiding, point picking and dragging | `src/scene/`, `src/geometry/visible.ts`, `src/app/visibility.ts` |
| [sketch.md](architecture/sketch.md) | The Sketch page and the temporary notes, both outside the exact model | `src/model/sketch.ts`, `src/ui/sketch/`, `src/ui/sceneInk.ts` |
| [state.md](architecture/state.md) | Document and workspace state, the reducer, validation and migration, local storage, the cloud exchange, page updates, crash recovery | `src/app/store/`, `src/app/persist.ts`, `repository*.ts`, `cloud.ts`, `src/cloud/` |
| [tasks.md](architecture/tasks.md) | Scene links, the task statement, the library window and the task book, favourites, metrics, problem variants | `src/tasks/`, `src/app/share.ts`, `catalog.ts`, `favorites.ts` |
| [solver.md](architecture/solver.md) | The solvers and the step contract, how the arguments relate, method choice, solution freshness, the walkthrough | `src/solve/`, `src/ui/Walkthrough.tsx` |
| [ui.md](architecture/ui.md) | The composition root, panels and actions, text and theme, layout, density, gestures, built-in help and the guided lesson | `src/app/App.tsx`, `src/ui/`, `src/input/` |
| [presentations.md](architecture/presentations.md) | The presentation route, the timeline and the player, the frame contract, what a topic supplies | `src/present/` |
| [i18n.md](architecture/i18n.md) | Interface language and the page served before the application starts | `src/i18n/` |

Server structure is in [backend.md](backend.md) and the contract in [backend-api.md](backend-api.md); the
layers of automated checks and their rules are in [testing/automation.md](testing/automation.md).
