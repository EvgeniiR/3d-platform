# Solver: measured state and direction

Read this after [solver.md](architecture/solver.md) and [solver-search.md](architecture/solver-search.md).
Those files describe how the solvers are built; this one records how the geometric method actually
behaves on the working line, why it refuses, and the direction committed for making it general. The
numbers below are measured at commit `fc98da57` (29 October 2026), with commit `2d1d26ad`
(25 October) as the comparison revision, and again after the search-control work of 30 October 2026
(commits `26e228c9` to `68dae27d`) and the coverage work that followed it. The grid figures are those of `2d1d26ad`. Reproduce
the numbers before changing anything: the tools are listed at the end.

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
| 30 October 2026, after model screening, per-source indexes, the interactive clock and the producer fix | 19 |
| after the coverage work: branch release, figure points as translated ends | 20 |
| after the search-efficiency work: change-driven proposer lanes, one fact payment per dispatch, order-free planes, branch release on drain | 21 |

The two revisions solve different problems. The newer one solves the cube with authored midpoints and
the zero-angle cases that the older one refuses, and refuses ten problems the older one solves,
including two task-book problems: `school-box-distance-intercepts` and `school-pyramid4-base-dihedral`.
All but two refusals at `fc98da57` carry the reason "budget"; one stops at structure recognition and
one at admission. Raising the budget tenfold recovers five problems in 0.6–2.4 s each and leaves
three others unsolved after 12–14 s, so the budget is not the only cause.

After the search-control work 19 of 31 were solved; the coverage work adds `p14-pyr4-M-to-base`, and the
search-efficiency work adds `ctl-box-A-to-BDA1`, so 21 are solved and thirteen of the fifteen problems of
`2d1d26ad` are solved again. Two of those fifteen are still refused: `ctl-pyr4-dihedral-base` and
`p19-prism6-AB1-vs-CD1`. Of the ten refusals, eight stop on the work allowance (1–3 s each), one on closure
exhaustion (`p10-pyr4-opposite-faces`, 13 ms) and one at admission (`p22-parallelepiped-default`, 5 ms).
`ctl-box-A-to-BDA1` is solved at about 45000 of the 49152 units, so it is still near the edge, and
`p5-box-M-to-BDA1` stops on the capacity of the fact store (512) with eight deferred independent branches
open, not on the allowance.

**The perturbed cases.** The probe also derives 38 copies of its cases mechanically: renamed authored points
(including the letters the solver gives its own auxiliaries), reordered points within a slot, one or two
irrelevant authored points, another ratio or a ratio endpoint, and an equivalent pyramid given (lateral edge or
apothem for the height). Each copy is compared with its original. At `b91d92be` the synthetic method solved 19 of
the 38 and 35 matched their originals; after the search-efficiency work it solves 22 and 35 match. A plane
given by three points is one plane whatever the order of its points (the angle family admits the record with its points
sorted and keeps the written order for display), so `user-var-M-ratio-1-2` with its plane written `[D1, M, D]` is solved with the
same argument as the original. The three mismatches are `p13-pyr4-dihedral-edge-mode` given by its apothem
(refused), `p14-pyr4-M-to-base` given by its lateral edge (refused at the allowance, solved with an earlier
release of independent branches, which costs `p8-cube-skew-AC-BD1`), and `p12-pyr4-K-to-SAB` with the point moved
onto the vertex S (answered, distance 0, although the original is refused). Every other pyramid copy of a refused original is refused too: the metric chain from a stated height
or apothem to the lateral lengths is the common cause (step 7).

**The task book.** The committed bench baseline (`59fb8774`, 25 October) records the synthetic method as solving 185 of the 216 task-book entries; at `5b08e7f4` the method solves 109, with `school-box-distance-intercepts` regained and `school-pyramid4-edge-height-ratio` lost by the branch-release change. Of the 76 entries that the baseline records as solved and the method refused at `5e8d3503`, 22 were already declared `engine-retired` in `bench-refusals.json`: the baseline keeps them as solved, but `59fb8774` itself refuses them. A bisection of the other 54 over the 147 first-parent commits puts 53 of them at one commit, `20b37e0f`, which moves the angle, distance, measure and section families onto the shared ordinary family. The section family (39 entries; the traces method loses two of them for the same reason) is refused for three kinds of reason. The boundary producer ended with an error in 15 searches (a fragment listing one application twice, a second corner proposed on an edge the session already gave one to), which no longer happens and recovers no entry by itself; two searches end on an arena rejection (a plane added to the object domain that a checked inference depends on) (four once the producer survives); and the rest stop with the boundary found and the area or the kind not derived. That last group is not a budget effect: several times the work (`school-pyramid4-parallel-midsection`) and eight times the fact store (`cube-section-hexagon`) leave it refused. The per-entry table is kept outside the repository in `~/proj/3d-platform-docs`.

**Optimality.** `npm run solve:optimality` solves every in-scope task-book entry by the geometric method (and by volume where
advertised) and compares the proof with the agent-drafted, unreviewed textbook routes (`src/solve/bench/textbook-routes.json`): the
general-purpose tools that no route of the entry names, and the teaching ideas against the routes' board steps. The idea count does
not separate optimal from long proofs by itself (ideas run 2 to 5 times the board steps of optimal proofs), so the extra tool is
the signal. The gate reads 136 of 198 in-scope entries solved: 118 optimal, 10 too long and 8 with an extra tool
(affine-length 6, Heron 3, the converse of Pythagoras 4; an entry can name several), and 62 refused. It started from 122 solved, 97 optimal and 76 refused at `57be946e`. The gains come from
structural producers that read `planning/structure/` and the exact positions (D-101: the equilateral angle and area, the altitude
of an isosceles apex, the base height among given points, the perpendicular to the whole of a segment from its midpoint, the foot
of a regular polygon's vertex placed by its share of a side, the midline of two points that cut two sides in one share and of two
triangle centres, the altitude of a triangle of known area, a point of a dihedral's half-plane in place of another, the base angle
of an isosceles triangle, the foot of a division point on a plane as the same share of the feet of its ends), from the regular fan (the radius and the fan of a polygon of four or six and more sides are a goal's
first measures, and a body's congruent and rectangular faces are not proved twice), from the section certificate producers, and
from a search that opens no further derivation of a relation it already holds. The probe holds 22 of 31 originals, 26 of 38
perturbations and 37 consistent. A refusal runs as long as the budget lets it reach: a search that used to spend its budget on the
cubic scan of directed scales (`supplement1-tetrahedron-pq-parallel-cm`, 1 s to 4.6 s) now reaches the same refusal after real
work. The tool-free rival has half of the allowance (24576 units); proofs that need 8192 to 24576 units are reached, and a larger share finds no
further proof that the gate rates optimal. The first search is not the limit of the long proofs: continuing it to exhaustion adds proofs
that are at most two ideas shorter (`cube-distance-point-line`, `school-pyramid4-apothem-distance`), because a fact about a line
stated for one pair of its points (a half-diagonal, a half side) is not found for another pair of the same line, and the transfer
rules that bridge the pairs cost four to six ideas. What the
producers lack: the projection of a point onto a plane for a length that needs two projections (`supplement1-cube-km`), equal
segments by symmetry, the intersection of two lines with a parallel pair (`supplement1-tetrahedron-heights-meet`), the plane
division preparers for `segment-plane-ratio`, and the bodies built from midpoints and centres (the classification covers the
cube's face centres only). The longest first proofs spend most of their time in the semantic publication of a candidate support
that the renderer rejects.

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
passes at `2d1d26ad` and fails at `fc98da57`; nine of its 22 tests failed after the coverage work and one fails after the search-efficiency work. The seven that exercise the retired recipe-focused `claim/search` failed because its proposal allowance (12288) was spent by the independent proposer lanes, which re-ran each rule on every fact batch and rescanned the facts; a lane now wakes only for the fact kinds its rule declares (`deferredReads`) and idle lanes are served last, which brings those proofs back under the allowance without changing a cap. `cube-dihedral-abc1` is proved in two printed steps with no gaps, and the test pins that proof. The remaining failure is `cube-planes-angle`: the open search returns its first proof (quality 206) and the metric chain of the native recipe (quality 148: an isosceles median, then Pythagoras) is not reached within the extraction allowance, which is the metric cause of step 7. The commits between those revisions retire the figure
recipes and replace them with open goal programs and family schemes; the open search then does not
cope within its budget. That change of direction is right and is kept; what it lacks is listed next.

## 3 Why the geometric method refuses

These experiments describe the revisions measured in section 2; current ownership and scheduling contracts are in [solver-search.md](architecture/solver-search.md).

1. **The work allowance is spent without progress.** The deterministic allowance is 49152 units
   (`src/solve/claim/ordinaryFamily.ts`); an interactive command runs under a two-and-a-half-second clock
   instead. Some proofs sit at the edge of the allowance, so that any change of order flips them
   (`p8-cube-skew-AC-BD1` is solved only just below it, `ctl-box-A-to-BDA1` at about nine tenths of it). What
   spent the allowance without progress was not the choice of roles but the dispatch: proposer lanes re-ran on
   every fact batch (about 90% of the proposals of a dihedral search), forward rules rescanned the facts per rule,
   and the parallel rules enumerated all point pairs per direction. A row one premise short of firing
   now closes a missing area or volume first (lengths, angles and distances keep queue order), and the
   forward section rules are charged only for the facts and bindings they examine. What remains is ranking the
   deferred independent branches by relevance to the goal instead of by age or time. The pyramid
   problems whose given is a height or an apothem (`ctl-pyr4-dihedral-base`, `p9`, `p11`, `p12`) spend the
   allowance on the lateral lengths and stay refused at ten times the work: that is the metric cause of step 7,
   not a missing role.
2. **Pruning by the exact model is cheap and small.** `src/solve/planning/modelScreen.ts` removes a false
   ground goal, row or construction, and a search drops a few rows per question: the goals that fill the
   budget are true relational facts, not false ones. The cost that dominated was per-goal rescans of fact
   and source lists, now indexed per snapshot, and a producer that disagreed with its own checker: the
   incremental angle producer omitted the endpoint memberships that the line-plane theorems state for a
   line that is its own segment, so every such row failed the independent check at any budget. Closing
   the relational facts once per source, seeding or deferring goals, and forward rules for relational kinds
   were each tried and did not change the probe outcome at the same allowance.
3. **Roles were found late, not missing.** Feet and translations were already ordinary roles (a foot on a
   line, a foot on a plane through a carrier line, a parallel through a point, a translated origin); what failed
   was their order. A role enumeration is one generator per goal, and a request for an object that waits in the
   independent-branch backlog blocked every later role of the goal: the foot of `M` on a base waited for the
   centre of the base, so the division-scale row that proves the distance was never created. The backlog now
   releases a branch, a structural one before the oldest, only when the job queue drains or a research tranche asks (a work timer opens a branch that re-expands every goal and exhausts the fact store; a tuned interval solved `ctl-box-A-to-BDA1` and lost `p8-cube-skew-AC-BD1`), collinear carriers of a foot are one
   candidate, rows that need no new object come first, and the translated end of a linear dihedral angle is a
   figure point when its position is one, in either orientation of the two sides (the unsigned dihedral angle is
   symmetric). The technique enumeration limits at those measured revisions are not the constraint: raising
   them tenfold changes no outcome and no timing.
4. **Admission gates.** At the measured revisions above, the angle family rejected unsupported
   general figures before search. Current source admission includes supported general prisms and
   pyramids, with an independent parallelogram-base source when a line-angle question needs only the base.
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
   The closure is demand-scoped: a rule that pairs every perpendicular with every line of its plane proposes
   only the pairs an open goal reads, because eager saturation of a 16-vertex prism fills the 512-fact cap
   with irrelevant orthogonalities before the volume's own construction runs (the regression introduced by
   `c867f470`, when source closure became eager).
3. **A clock for the page, a constant for the proof.** The page hears after two to three seconds, then
   background continuation goes on from the same frontier; the search ends on its work limit, because a
   proof chosen under a clock differs between machines and a saved lesson returns only to the same proof.
   The constant is spent mostly on dispatch, not on search, until every rule runs only for the facts it
   reads (section 3, cause 1).
4. **Roles from constructions.** Feet on any plane or line, line–plane meets and parallels through a
   point as ordinary candidates, positioned by the exact model and proved through the closure.
5. **Terminal cases.** Zero and right angles, parallel and perpendicular relations answered directly.
6. **General figures.** The figure provider emits relational facts (parallel edges, planar faces, given
   lengths and angles) for oblique templates; everything downstream is unchanged, and the metric layer
   receives the law of cosines where the chapter allows it.
7. **Metric by the oracle.** The exact model already says which lengths are determined and which are
   simple. Chains of right triangles come first and the law of cosines last (a deferred tool). The search
   still opens a length goal for every premise of every metric row, most of them outside the final proof,
   so relevance to the goal is not yet decided by the oracle.
   Guards (distinct points, non-collinear triples, a line not parallel to a plane) are decided by one
   exact evaluation and stated as routine, never searched.

**Several proofs.** After the first proof, run the same search with the main reduction forbidden, then
with the key lemma forbidden. Each run that proves is a different approach. Techniques remain useful
as priority hints. The ordinary path retains one source job and bounded complete-proof alternatives;
its tool-free, main-reduction and key-lemma restrictions use the same agenda and compete only after
original-rule replay. Interactive search has one request clock that only hands the worker back, and one
resume finishes the stopped job; proof depth, constructor domain, support diversity, residency and
saved-proof replay keep separate limits. These mechanisms do not establish completeness or school quality:
structural section discovery, composed theorem coverage and the printed argument remain acceptance
conditions for the concrete affected problems.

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
- the task-book bench holds: the whole-task-book run (`npm run solve:bench`) loses no entry that the previous revision solves, and the optimality gate (`npm run solve:optimality`) preserves solved, optimal, tool-free and checked complete arguments per task and method where the baseline records them;
- the dihedral strategies regression suite passes;
- `npm run typecheck` and `npm test` pass.

Only then is the grid baseline rewritten from the committed tree.

## 6 Tools

```sh
npm run solve:probe
npm run solve:optimality -- --audit <audit tables>
npm run solve:grid -- --tier core --out /path/outside/the/repository --compare src/solve/bench/grid-baseline.json
npm run test:regression -- src/solve/angles/dihedralStrategies.regression.test.ts

# Reproduce the committed method reference in a separate file.
NODE_OPTIONS=--max-old-space-size=1536 npm run solve:optimality -- --reference 37d1ac2ac --no-baseline --write-baseline /tmp/optimality-method-baseline.json
```

The grid takes about ten minutes and must not run together with vitest. The probe and the regression
file take about a minute each. The optimality gate runs serially by default and checks the
per-method reference alongside the historical task-level reference.

To test a budget hypothesis without editing the code, load the solver through vite's `ssrLoadModule`
from a scratch script with a `transform` plugin that rewrites the frozen limit objects at load time;
the tenfold measurement in section 2 was made that way, and running the same script with `--root` set
to a detached worktree of another revision gives the comparison column. The per-case table of that
measurement is kept outside the repository in `~/proj/3d-platform-docs`.
