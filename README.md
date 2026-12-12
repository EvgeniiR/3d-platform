# Stereometry lesson workspace

A workspace for teachers preparing and presenting solid geometry lessons in grades 10–11.
Build an interactive 3D figure, write a problem around it, and reveal the solution step by
step on a classroom display or interactive whiteboard. The interface and built-in materials
are available in English and Russian.

**[Open the platform](https://mathplatform.app/stereometry/)**

![Opening a problem from the library and revealing its geometric solution and exact answer](docs/assets/readme-demo.gif)

## Prepare and teach a lesson

1. **Start with a problem or a figure.** Open an exercise from the **Library**, or choose a
   figure template and enter the given dimensions. The built-in problem bank includes original
   exercises for school lessons and preparation for Russia’s Unified State Exam (EGE).
2. **Make the construction.** Add points, lines, vectors, projections, or sections. A dependent
   construction such as a midpoint or a plane section follows changes to the figure. Use the
   3D view, net, or orthographic projection as appropriate for the figure and the lesson.
3. **Set the question.** Write the statement and link it to the objects in the drawing. In the
   **Problem** tab, choose what to find and specify the objects and data the solver should use.
4. **Explain it to the class.** Open **Solution walkthrough** to reveal the answer and each
   step separately. Hover over an underlined name or formula to highlight its geometry, or click
   or tap it to keep the highlight while rotating the drawing. The drawing stays editable.
   Use **Teacher’s solution** to present a solution you write yourself.

Start with **Help → First drawing** for a guided exercise. Choose your interface language under
**More → Settings for this device**.

![A cube and its net beside a worked solution for the distance from a point to a plane](docs/assets/readme-net.png)

## Geometry and teaching tools

- **Figures and constructions.** Work with templates for prisms, pyramids, tetrahedra, and other
  polyhedra, or enter your own closed convex polyhedron. The workspace also supports cylinders,
  cones, conical frustums, and spheres. Use **Coordinate system** for a lesson on points, lines,
  and planes in space without a solid.
- **Exact solutions.** Find angles, distances, ratios, section areas, surface areas, and volumes,
  among other supported questions. Available methods depend on the problem and can include
  school geometry, traces, the volume method, and coordinates and vectors. Answers retain exact
  forms such as fractions, radicals, and symbolic `π`. Decimal approximations are marked with `≈`.
- **Classroom materials.** Generate printable variants and an answer key for suitable problems.
  Use **Sketch** for a diagram that stays with the lesson, and **Draw over** for temporary
  annotations on the live figure. Open **Library → Presentations** for ready-made interactive
  demonstrations, including cube sections, angles, and distances between skew lines.

The model supports closed convex polyhedra with up to 40 vertices. Dimensions use numbers,
a standard unit of length, or one shared positive scale `a`. The solver explains when a
question or method falls outside its supported cases. Some constructions using coordinate axes
or planes in space can be drawn and measured in the workspace but are outside the solver’s scope.

## Save, share, and work offline

The workspace autosaves your draft in the browser. Use **Save** to keep a named lesson,
**Save copy** to make a version for another class, or export a lesson file to open it on
another device. The hosted workspace, built-in problems, and presentations can reopen offline
once their files are cached.

On the hosted platform, signing in adds synchronization, sharing links, and publication to the
community problem bank. A sharing link opens a fixed copy of the lesson. Publishing to the
community problem bank is a separate action.

## Run locally

Use Node.js 24, npm, and a browser with WebGL support.

```bash
npm ci
npm run dev
```

Open the address printed by Vite, usually <http://localhost:5173>.

Run `npm run build` to create a production build in `dist/`. Serve that directory over HTTP.
The default build stores lessons locally. To run the optional cloud features on your own server,
see the [deployment guide](infra/README.md).

## Contributing

```bash
npm run typecheck
npm test
npm exec -- playwright test -c playwright.smoke.config.ts
```

See the [contribution rules](AGENTS.md), [architecture overview](docs/architecture.md), and
[testing guide](docs/testing/automation.md).

## License

Copyright © 2026 Evgenii Romashkan. Released under the [MIT License](LICENSE).
