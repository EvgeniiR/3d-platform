# Solver: measured state and direction

Read this after [solver.md](architecture/solver.md) and [solver-search.md](architecture/solver-search.md).
Those files describe how the solvers are built; this one records how the geometric method actually
behaves on the working line, why it refuses, and the direction committed for making it general. The
numbers below are measured on 29 October 2026 at commit `fc98da57`, with commit `2d1d26ad`
(25 October) as the comparison revision. Reproduce them before changing anything: the tools are listed
at the end.

## 1 What the product needs from the solver

The scope is fixed by AGENTS.md: closed convex polyhedra from the figure templates, authored points
(midpoints, division points, feet, face centres, intersections), one positive scale, and the question
kinds in `src/solve/types.ts`. Within that scope the solver must find a complete school proof wherever
a strong teacher finds one from the same theorems and the same auxiliary constructions, in a few
seconds, and must be able to offer substantively different proofs of the same question. The coordinate
method already answers every question in scope exactly; the open problem is the geometric method.

"General" therefore means: complete relative to the declared rules, constructors and reductions, and
measured on generated questions, not only on the task book. It does not mean arbitrary relational
givens outside the templates, and it does not mean a guaranteed shortest proof on the first attempt.

## 2 Measured state

**The probe.** `npm run solve:probe` solves 31 problems: five around a cube with three authored
midpoints, four task-book controls and twenty-two one-step neighbours of task-book problems (another
ratio, another face, a plane through an authored point, a foot that is not a canonical point). The
synthetic method solves:

| Revision | Solved of 31 |
| --- | ---: |
| `2d1d26ad`, 25 October | 15 |
| `fc98da57`, 29 October | 10 |
| `fc98da57` with the per-attempt search budget raised tenfold | 15 |

The two revisions solve different problems. The newer one solves the cube with authored midpoints and
the zero-angle cases that the older one refuses, and refuses ten problems the older one solves,
including two task-book problems: `school-box-distance-intercepts` and `school-pyramid4-base-dihedral`.
All but two refusals at `fc98da57` carry the reason "budget"; one stops at structure recognition and
one at admission. Raising the budget tenfold recovers five problems in 0.6–2.4 s each and leaves
three others unsolved after 12–14 s, so the budget is not the only cause.

**The grid.** `src/solve/bench/grid-baseline.json` is the measurement grid at `2d1d26ad`: the
orbit-reduced simple questions of the supported figures, vertices only.

| Grid at `2d1d26ad` | Value |
| --- | ---: |
| Questions | 1978 |
| Solved by the synthetic method | 1384 |
| Median time | 50 ms |
| 95th percentile | 0.83 s |
| Proofs longer than the teacher estimate | 375 |

About 85% of the grid refusals at that revision stop at structure recognition: no technique finds roles
for the configuration. The angle between planes and the hexagonal prism are the weakest cells.

**Regression.** The dihedral strategies regression suite (`src/solve/angles/dihedralStrategies.regression.test.ts`)
passes at `2d1d26ad` and fails at `fc98da57`. The commits between those revisions retire the figure
recipes and replace them with open goal programs and family schemes; the open search then does not
cope within its budget. That change of direction is right and is kept; what it lacks is listed next.

## 3 Why the geometric method refuses

Each cause has a code anchor and was checked by experiment.

1. **A frozen search budget.** Every attempt gets a fixed number of proposals, set in
   `src/solve/claim/replay.ts` for the recipe era. All probe refusals at `fc98da57` hit it.
2. **No pruning by the exact model.** The incremental search in `src/solve/planning/incrementalSearch.ts`
   checks a goal against the exact coordinates only for perpendicular-direction premises; every other
   goal opens blind, and the budget is spent on obligations that are false in the model. A rigid
   source has only congruent models, so a claim false in the exact model is unprovable: pruning it
   loses nothing.
3. **Roles come only from index points.** `src/solve/planning/structure/virtualPoints.ts` proposes
   edge midpoints and face centres; `src/solve/planning/constructionRequests.ts` proposes feet only
   onto lines through two points already in the plane. A foot on an arbitrary plane, the meeting point
   of a line and a plane, or a parallel through a point is almost never a candidate role. The technique
   limits in `src/solve/planning/techniques/types.ts` are not the constraint: raising them tenfold
   changes no outcome and no timing.
4. **Admission gates.** The angle family in `src/solve/angles/prepare.ts` rejects general prisms,
   pyramids and parallelepipeds before any search and admits only midpoint, division, ratio and foot
   definitions in the closure of the question's points.
5. **Terminal cases.** At `2d1d26ad` a line parallel to the plane is refused at structure recognition
   instead of being answered as 0°. At `fc98da57` the direct case is answered, but a parallelism that
   itself needs a proof (the line through the midpoints of two face diagonals) is still refused even
   with a tenfold budget.

## 4 Direction

Keep the open goal search and the checked replay, presentation and ranking around it. Give the search
the control it lacks, in this order; each step is measured with the tools in section 6 before the next.
This is the architecture of the geometry provers that work (the deductive-database, area and volume
methods of Chou, Gao and Zhang; the symbolic engine of AlphaGeometry): forward saturation of relational
facts, an algebraic module for quantities, auxiliary constructions from a small set, and the proof read
back from the facts the goal consumed. No stronger guarantee than relative completeness exists for any
of them, and none is needed here.

1. **Prune by the model.** Before a goal opens or a construction is proposed, check it in the exact
   model; skip what is false. This is the cheapest and largest gain.
2. **Close the relational facts once per source.** Parallelism, perpendicularity, plane membership,
   equal lengths and division relations over the index points and canonical auxiliaries are computed
   as a closure and looked up; an obligation such as "this edge is perpendicular to that face" becomes
   a table lookup instead of a search subtree.
3. **Budget by time, not by a constant.** Two to three seconds for the first proof in the interactive
   path, then background continuation from the same frontier.
4. **Roles from constructions.** Feet on any plane or line, line–plane meets and parallels through a
   point as ordinary candidates, positioned by the exact model and proved through the closure.
5. **Terminal cases.** Zero and right angles, parallel and perpendicular relations answered directly.
6. **General figures.** The figure provider emits relational facts (parallel edges, planar faces, given
   lengths and angles) for oblique templates; everything downstream is unchanged, and the metric layer
   receives the law of cosines where the chapter allows it.
7. **Metric by the oracle.** The exact model already says which lengths are determined and which are
   simple. The metric search targets only the lengths of the final triangle, through chains of right
   triangles first and the law of cosines last, instead of demanding every length a rule could produce.
   Guards (distinct points, non-collinear triples, a line not parallel to a plane) are decided by one
   exact evaluation and stated as routine, never searched.

**Several proofs.** After the first proof, run the same search with the main reduction forbidden, then
with the key lemma forbidden. Each run that proves is a different approach. Techniques remain useful
as priority hints; the tiering switch in `src/solve/planning/techniques/tiers.ts` (recipes first,
open search second) is a safety net while the search improves, not the design.

**Not to repeat.** The following foundations were tried on the same toy problems and do not lead to a
practical solver; the measured outcomes are recorded so that they are not tried again as the way out.

- Exhaustive enumeration of proofs by description length: a relative-completeness baseline with no
  useful latency.
- Backward atomic-demand search with model guidance: nothing within a 2 s or 4000-event allowance.
- SAT optimization of a frozen proof graph: lower bound 28 and upper bound 55 applications on one
  pyramid, gap not closed within its allowance.
- SMT synthesis of a whole proof program: 50 of 60 s spent building the formula, no proof.
- Affine-metric elimination over a tetrahedron frame: exact answers in about a second and a 67-step
  certificate for a problem whose school proof has three lines. It is a certified vector method; the
  coordinate method already covers that role.

Forward closure of relational facts over a finite constructor domain did solve the toy problems,
including a held-out composition; it is the basis of step 2 above.

**Kept from the drafts.** Two things are worth carrying over. The outcome vocabulary: a numerical
question is determined, or its givens are inconsistent, or the target is undefined in some model, or
the value is underdetermined, which is established by two checked models with different answers, never
by a failed search. And the perturbation table for measuring generality: rename and reorder the
points, add irrelevant authored points, vary a ratio including its endpoints, replace a given by an
equivalent one (height by lateral edge or apothem), couple two goals through one auxiliary. The grid
and the probe should grow these perturbations so that generality is measured, not assumed.

## 5 Acceptance

A step counts as done when all of the following hold:

- the probe solves at least 15 of 31 and loses no problem that `2d1d26ad` solves;
- the grid gate against `src/solve/bench/grid-baseline.json` passes: no wrong answer, no lost success,
  no new refusal, time percentiles within the gate's limits;
- the dihedral strategies regression suite passes;
- `npm run typecheck` and `npm test` pass.

Only then is the grid baseline rewritten from the committed tree.

## 6 Tools

```sh
npm run solve:probe
npm run solve:grid -- --tier core --out /path/outside/the/repository --compare src/solve/bench/grid-baseline.json
npm run test:regression -- src/solve/angles/dihedralStrategies.regression.test.ts
```

The grid takes about ten minutes and must not run together with vitest. The probe takes about a
minute. The regression file takes under a minute.

To test a budget hypothesis without editing the code, load the solver through vite's `ssrLoadModule`
from a scratch script with a `transform` plugin that rewrites the frozen limit objects at load time;
the tenfold measurement in section 2 was made that way, and running the same script with `--root` set
to a detached worktree of another revision gives the comparison column. The per-case table of that
measurement is kept outside the repository in `~/proj/3d-platform-docs`.
