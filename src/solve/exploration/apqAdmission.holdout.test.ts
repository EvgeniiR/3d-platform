import { afterEach, describe, expect, it } from "vitest";
import { setAppLocale } from "../../i18n/locale";
import { type MeasureScale, scaleLabelTex } from "../../math/dimension";
import { parseExact } from "../../math/parse";
import { radEq, radMul, radMulRat } from "../../math/rad";
import { rat } from "../../math/rational";
import { templateScene } from "../../test/scenes";
import { assembleSolveInput } from "../../tasks/taskSolveInput";
import { auditPublishedSolution } from "../claim/presentationFinalize";
import type { ReplayedProof } from "../claim/types";
import {
  createSolutionExploration,
  probeSolutionExploration,
  type ApqMathAction,
  type ApqQuantity,
  type ExplorationCompletion,
  type ExplorationNextChoice,
  type ExplorationRequest,
  type ExplorationResult,
  type ExplorationView,
  type SolutionExploration,
} from "./index";

type Fraction = readonly [number, number];
interface Cell {
  edge: string;
  p: Fraction;
  q: Fraction;
  anchor: number;
  reverse?: boolean;
}
const CELLS: readonly Cell[] = [
  { edge: "5/2", p: [1, 4], q: [3, 5], anchor: 0 },
  { edge: "7", p: [2, 5], q: [3, 4], anchor: 1, reverse: true },
  { edge: "9/2", p: [1, 2], q: [2, 5], anchor: 2 },
  { edge: "11", p: [4, 5], q: [1, 3], anchor: 3, reverse: true },
];
function fixture(cell = CELLS[0], scale?: MeasureScale) {
  const scene = templateScene("tetrahedron", { a: cell.edge });
  const native = scene.points.filter((point) => point.role === "vertex");
  const anchor = native[cell.anchor].id;
  const b = native[(cell.anchor + 1) % native.length].id;
  const c = native[(cell.anchor + 2) % native.length].id;
  const p = "first-division",
    q = "second-division";
  const division = (id: string, end: string, [n, d]: Fraction) => ({
    id,
    name: id === p ? "X_5" : "Y_6",
    role: "aux" as const,
    def: {
      kind: "on-line" as const,
      a: cell.reverse ? end : anchor,
      b: cell.reverse ? anchor : end,
      t: `${cell.reverse ? d - n : n}/${d}`,
    },
  });
  native.forEach((point, index) => {
    point.name = ["K_1", "L_2", "M_3", "N_4"][index];
  });
  scene.points.push(division(p, b, cell.p), division(q, c, cell.q));
  const request: ExplorationRequest = {
    kind: "triangle-area",
    input: {
      ...assembleSolveInput({
        scene,
        taskKind: "triangle-area",
        slots: { tri: [q, anchor, p] },
      }),
      method: "synthetic",
      ...(scale ? { scale } : {}),
    },
    constraints: { method: "synthetic" },
  };
  return {
    request,
    anchor,
    b,
    c,
    p,
    q,
    host: [anchor, b, c],
    target: [anchor, p, q],
    cell,
  };
}
function value<T>(result: ExplorationResult<T>): T {
  if (!result.ok) throw Error(result.reason);
  return result.value;
}
function create(request: ExplorationRequest): SolutionExploration {
  const admitted = createSolutionExploration(request);
  if (admitted.status !== "ready") throw Error(admitted.reason);
  return admitted.session;
}
function ready(request: ExplorationRequest) {
  const session = create(request),
    view = value(session.advance(4));
  expect(view.status).toBe("ready");
  return { session, view };
}
function sameQuantity(
  quantity: ApqQuantity | undefined,
  ids: readonly string[],
) {
  return (
    quantity &&
    [
      ...(quantity.kind === "triangle-area"
        ? quantity.triangle
        : quantity.segment),
    ]
      .sort()
      .join("|") === [...ids].sort().join("|")
  );
}
function goal(view: ExplorationView, ids: readonly string[]) {
  const result = view.openGoals.find((goal) =>
    sameQuantity(goal.quantity, ids),
  );
  if (!result) throw Error(`Missing open goal ${ids.join(",")}`);
  return result;
}
function choose(
  session: SolutionExploration,
  view: ExplorationView,
  kind: ApqMathAction["kind"],
  choiceKind: ExplorationNextChoice["kind"],
) {
  const choice = view.choices.find(
    (choice) => choice.action.kind === kind && choice.kind === choiceKind,
  );
  if (!choice) throw Error(`Missing ${kind}/${choiceKind}`);
  return value(session.choose(view.state, choice.ref));
}
function rootClaim(completion: ExplorationCompletion) {
  const proof = completion.evidence.proof;
  const application = proof.applications.find(
    (application) => application.id === proof.root.app,
  );
  const claim = application?.outputs[proof.root.output];
  if (claim?.kind !== "triangle-area-sq")
    throw Error("Missing actual area root port");
  return claim;
}
function expectedSquared({ edge, p: [pn, pd], q: [qn, qd] }: Cell) {
  const side = parseExact(edge),
    side2 = radMul(side, side);
  return radMulRat(
    radMul(side2, side2),
    rat(3 * pn * pn * qn * qn, 16 * pd * pd * qd * qd),
  );
}
function areaPath(proof: ReplayedProof) {
  const applications = new Map(
    proof.applications.map((application) => [application.id, application]),
  );
  const result: { rule: string; triangle: readonly string[] }[] = [];
  let at = proof.root;
  for (let i = 0; i < proof.applications.length; i++) {
    const application = applications.get(at.app)!,
      claim = application.outputs[at.output];
    if (claim.kind !== "triangle-area-sq")
      throw Error("Non-area in consumed area chain");
    result.push({ rule: application.rule, triangle: claim.triangle });
    if (application.rule !== "area.edge-scale") return result;
    at = application.premises[1];
  }
  throw Error("Unterminated consumed area chain");
}
afterEach(() => setAppLocale("ru"));

describe("APQ provider admission and independent source holdouts", () => {
  it("preserves exact area and all three retained continuations across a small interior fraction and face sweep", () => {
    for (const cell of CELLS) {
      const test = fixture(cell),
        { session, view } = ready(test.request);
      expect(view.continuation.witnesses).toBe(3);
      expect(view.choices.map((choice) => choice.action.kind).sort()).toEqual([
        "common-height-area",
        "heron-area",
      ]);
      expect(view.proven).toEqual([]);
      expect(view.points.map(({ id, name }) => ({ id, name }))).toEqual(
        test.request.input.scene!.points.map(({ id, name }) => ({ id, name })),
      );
      const complete = value(session.complete(view.state));
      expect(radEq(rootClaim(complete).value, expectedSquared(cell))).toBe(
        true,
      );
      expect(
        sameQuantity(
          { kind: "triangle-area", triangle: rootClaim(complete).triangle },
          test.target,
        ),
      ).toBe(true);
      expect(
        auditPublishedSolution(complete.solution, complete.evidence).gaps,
      ).toEqual([]);
      expect(complete.binding.profile).toBe(
        "regular-tetrahedron-area-subdivision-v1",
      );
    }
  });

  it("keeps teacher names and exact coefficients under each ordinary length unit and the shared positive scale", () => {
    const scales: readonly MeasureScale[] = [
      { kind: "plain" },
      { kind: "symbol", symbol: "a" },
      ...(["mm", "cm", "dm", "m"] as const).map((unit) => ({
        kind: "unit" as const,
        unit,
      })),
    ];
    for (const [index, scale] of scales.entries()) {
      setAppLocale(index % 2 ? "en" : "ru");
      const test = fixture(CELLS[1], scale);
      const request = {
        ...test.request,
        options: { limits: { jobs: 2, witnesses: 1 } },
      };
      const { session, view } = ready(request);
      expect(view.continuation.witnesses).toBe(1);
      expect(view.continuation.stops).toContain("provider-budget");
      expect(view.continuation.status).toBe("verified");
      expect(view.points.find((point) => point.id === test.p)?.name).toBe(
        "X_5",
      );
      const complete = value(session.complete(view.state));
      expect(radEq(rootClaim(complete).value, expectedSquared(test.cell))).toBe(
        true,
      );
      if (scale.kind !== "plain")
        expect(complete.solution.answerTex).toContain(scaleLabelTex(scale, 2));
      expect(
        auditPublishedSolution(complete.solution, complete.evidence).gaps,
      ).toEqual([]);
    }
  });

  it("refuses endpoint and exterior divisions before issuing a session, without calling them impossible mathematics", () => {
    for (const p of [
      [0, 1],
      [1, 1],
      [-1, 3],
      [4, 3],
    ] as const) {
      const { request } = fixture({ ...CELLS[0], p });
      expect(probeSolutionExploration(request)).toEqual({
        supported: false,
        reason: "profile",
      });
      expect(createSolutionExploration(request)).toEqual({
        status: "unsupported",
        reason: "profile",
      });
    }
    const test = fixture();
    const source = test.request.input.scene!.points.find(
      (point) => point.id === test.q,
    )!;
    if (source.def.kind !== "on-line") throw Error("Missing authored division");
    source.def.b = test.b;
    expect(probeSolutionExploration(test.request)).toEqual({
      supported: false,
      reason: "profile",
    });
  });

  it("separates a shape hint from exact source admission and rejects altered resolved point frames", () => {
    const test = fixture();
    const altered = test.request.input.allPoints!.find(
      (point) => point.id === test.b,
    )!;
    altered.position = { ...altered.position, x: parseExact("999") };
    expect(probeSolutionExploration(test.request)).toEqual({ supported: true });
    const session = create(test.request),
      view = value(session.advance(4));
    expect(view.status).toBe("inconclusive");
    expect(view.continuation.stops).toContain("source-point-frame");
    expect(view.continuation.witnesses).toBe(0);
    expect(view.proven).toEqual([]);
    expect(view.choices).toEqual([]);
    expect(session.complete(view.state)).toEqual({
      ok: false,
      reason: "no-continuation",
    });
  });

  it("binds opaque lifetimes to the original source, target, quantity and locale even after data restoration", () => {
    const changes: ((test: ReturnType<typeof fixture>) => () => void)[] = [
      (test) => {
        const point = test.request.input.scene!.points.find(
          (point) => point.id === test.p,
        )!;
        if (point.def.kind !== "on-line") throw Error("Missing division");
        const definition = point.def,
          original = definition.t;
        definition.t = "2/7";
        return () => {
          definition.t = original;
        };
      },
      (test) => {
        const point = test.request.input.scene!.points.find(
          (point) => point.id === test.q,
        )!;
        const original = point.name;
        point.name = "Teacher rename";
        return () => {
          point.name = original;
        };
      },
      (test) => {
        const original = test.request.input.slots.tri;
        test.request.input.slots.tri = test.host.map((id) =>
          test.request.input.allPoints!.find((point) => point.id === id)!,
        );
        return () => {
          test.request.input.slots.tri = original;
        };
      },
      (test) => {
        const original = test.request.input.scale;
        test.request.input.scale = { kind: "unit", unit: "m" };
        return () => {
          test.request.input.scale = original;
        };
      },
      () => {
        setAppLocale("en");
        return () => setAppLocale("ru");
      },
    ];
    for (const change of changes) {
      setAppLocale("ru");
      const test = fixture(),
        session = create(test.request),
        state = value(session.view()).state;
      const restore = change(test);
      expect(session.view(state)).toEqual({
        ok: false,
        reason: "binding-changed",
      });
      restore();
      expect(session.advance()).toEqual({
        ok: false,
        reason: "binding-changed",
      });
    }
    const test = fixture(),
      session = create(test.request),
      initial = value(session.view());
    const equivalent = structuredClone(test.request),
      other = create(equivalent);
    expect(other.view(initial.state)).toEqual({
      ok: false,
      reason: "foreign-handle",
    });
    expect(session.view()).toMatchObject({
      ok: true,
      value: { state: initial.state, status: "pending" },
    });
    session.cancel();
    expect(session.view(initial.state)).toEqual({
      ok: false,
      reason: "cancelled",
    });
  });

  it("keeps root and host commitments separate and rolls back performed facts without exposing unused division cooutputs", () => {
    const test = fixture(CELLS[1]);
    let { session, view } = ready(test.request);
    const root = view.state;
    view = choose(session, view, "common-height-area", "choose-method");
    expect(
      view.openGoals.some((goal) => sameQuantity(goal.quantity, test.host)),
    ).toBe(false);
    expect(view.proven).toEqual([]);
    view = choose(session, view, "common-height-area", "choose-method");
    const host = goal(view, test.host);
    view = value(session.view(view.state, host.ref));
    const hostHeron = view.choices.find(
      (choice) => choice.action.kind === "heron-area",
    )!;
    expect(
      sameQuantity(
        hostHeron.action.kind === "heron-area"
          ? { kind: "triangle-area", triangle: hostHeron.action.triangle }
          : undefined,
        test.host,
      ),
    ).toBe(true);
    view = value(session.choose(view.state, hostHeron.ref));
    const complete = value(session.complete(view.state));
    expect(areaPath(complete.evidence.proof).map(({ rule }) => rule)).toEqual([
      "area.edge-scale",
      "area.edge-scale",
      "area.heron",
    ]);
    view = value(session.backtrack(complete.state, root));
    expect(view.proven).toEqual([]);
    expect(session.choose(view.state, hostHeron.ref)).toEqual({
      ok: false,
      reason: "stale-choice",
    });
    view = choose(session, view, "heron-area", "choose-method");
    expect(
      view.openGoals.some((goal) => sameQuantity(goal.quantity, test.host)),
    ).toBe(false);
    expect(session.view(view.state, host.ref)).toEqual({
      ok: false,
      reason: "foreign-handle",
    });
    view = value(
      session.view(view.state, goal(view, [test.anchor, test.p]).ref),
    );
    const division = view.choices.find(
      (choice) => choice.action.kind === "division-length",
    )!;
    expect(division.produces).toHaveLength(1);
    expect(sameQuantity(division.produces[0], [test.anchor, test.p])).toBe(
      true,
    );
    view = value(session.choose(view.state, division.ref));
    view = choose(session, view, "division-length", "perform");
    expect(view.proven).toHaveLength(1);
    expect(sameQuantity(view.proven[0].quantity, [test.anchor, test.p])).toBe(
      true,
    );
    expect(
      view.proven.some((known) =>
        sameQuantity(known.quantity, [test.p, test.b]),
      ),
    ).toBe(false);
    view = value(session.backtrack(view.state, root));
    expect(view.proven).toEqual([]);
    expect(view.history).toEqual([]);
    expect(view.continuation.witnesses).toBe(3);
  });
});
