/** Independent readback of final section artifacts, including an explicit incomplete historical verdict. */
import { displayName, escapeName } from '../../math/format';
import { radEq, radMul, radSign, radSqrt, type Rad } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { factKey, stableKey } from '../claim/identity';
import { checkPrintedProof, type PresentationRecord } from '../claim/presentationFinalize';
import { readTexQuantity } from '../claim/texArithmetic';
import type { Claim, EvidenceRef, LineRef, ProofSnapshot, RenderedProof, ReplayedProof } from '../claim/types';
import type { Solution, SolutionStep } from '../types';
import { inspectNativeBoxSection, NATIVE_BOX_SECTION_PROFILE } from './nativeBoxSectionExplanation';
import { SECTION_EXTENSIONS } from './presentationContract';

export interface SectionArtifactInput {
  readonly snapshot: ProofSnapshot;
  readonly proof: ReplayedProof;
  readonly solution: Pick<Solution, 'steps' | 'answerTex'>;
  readonly rendered: Pick<RenderedProof, 'names' | 'diagnostics'>;
  readonly locale: 'ru' | 'en';
}
export type SectionArtifactAudit =
  | {
      readonly ok: true;
      readonly profile: typeof NATIVE_BOX_SECTION_PROFILE;
      readonly publication: 'checked-artifact-only';
      readonly totality: 'not-claimed';
      readonly strictComplete: boolean;
      readonly coverage: {
        readonly required: number;
        readonly direct: number;
        readonly contracted: number;
        readonly missing: readonly EvidenceRef[];
        readonly orderedPremiseRoles: number;
        readonly scalarChains: number;
        readonly contourDefinitions: number;
        readonly relationClauses: number;
        readonly certifiedConsequences: number;
      };
      readonly extraExplanationRefs: readonly EvidenceRef[];
      readonly sourceDimensionRefs: readonly string[];
      readonly unsupported: readonly string[];
      readonly derivation: PresentationRecord;
    }
  | { readonly ok: false; readonly stage: 'profile' | 'artifact'; readonly reason: string };
const requireArtifact: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error(`Section artifact: ${message}`);
};
const key = (reference: EvidenceRef) => stableKey(reference);
const polygonKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
const lineKey = (segment: LineRef) => stableKey([...segment].sort());

// Deliberately independent of the renderer and its translation lookup.
const STRICT_PROSE = {
  ru: [
    'Указанные размеры относятся к рёбрам исходного параллелепипеда. Равные сонаправленные рёбра имеют равные длины; смежные рёбра перпендикулярны, а боковое ребро перпендикулярно основанию.',
    'Определяющие точки лежат в секущей плоскости. Прямая через две её точки лежит в ней. Через точку плоскости проводим параллель к этой прямой; вся параллель, а значит и указанная вершина, лежит в плоскости.',
    'Две точки лежат в основании, а третья вне его, поэтому они неколлинеарны. Равные сонаправленные противоположные стороны невырожденного четырёхугольника задают параллелограмм.',
    'На каждой пересечённой грани указан полный отрезок пересечения. Неколлинеарные вершины и замкнутая цепь этих отрезков определяют всё сечение выпуклого многогранника.',
    'При доказанном прямом угле применяем теорему Пифагора.',
    'Прямая, перпендикулярная плоскости, перпендикулярна каждой прямой этой плоскости. Доказанный параллелограмм с прямым углом является прямоугольником.',
    'Площадь доказанного прямоугольника равна произведению длин двух смежных сторон. Его контур совпадает с полным сечением, поэтому полученная площадь является площадью сечения.',
  ],
  en: [
    'These dimensions belong to edges of the original cuboid. Equal codirected edges have equal lengths; adjacent edges are perpendicular, and a lateral edge is perpendicular to the base.',
    'The defining points lie in the cutting plane. The line through two of its points lies in the plane. A parallel through a point of the plane lies in it, so the indicated vertex also lies in the plane.',
    'Two points lie in the base and the third lies outside it, so they are noncollinear. Equal codirected opposite sides of a nondegenerate quadrilateral determine a parallelogram.',
    'Each intersected face contributes its complete intersection segment. Noncollinear vertices and a closed chain of these segments determine the whole section of the convex polyhedron.',
    'Apply Pythagoras with the established right angle.',
    'A line perpendicular to a plane is perpendicular to every line in that plane. A proved parallelogram with a right angle is a rectangle.',
    'The area of the proved rectangle is the product of two adjacent side lengths. Its contour is the complete section, so this is the area of the section.',
  ],
} as const;

export function auditNativeBoxSectionArtifact(input: SectionArtifactInput): SectionArtifactAudit {
  let roles: ReturnType<typeof inspectNativeBoxSection>;
  try {
    roles = inspectNativeBoxSection(input.snapshot, input.proof);
  } catch (error) {
    return { ok: false, stage: 'profile', reason: error instanceof Error ? error.message : String(error) };
  }
  try {
    const { snapshot, proof, solution, rendered, locale } = input;
    const r = roles;
    requireArtifact(locale === 'ru' || locale === 'en', 'unknown locale');
    const expectedNames = Object.fromEntries(Object.entries(snapshot.points).map(([id, point]) => [id, point.name]));
    requireArtifact(stableKey(rendered.names) === stableKey(expectedNames), 'authored names changed');
    const derivation = checkPrintedProof(proof, { solution, rendered }, snapshot, SECTION_EXTENSIONS);
    const unsupported: string[] = [];
    const direct = new Set<string>(),
      contracted = new Set<string>();
    const references = [...r.required, ...r.extra];
    const allClaims = proof.applications.flatMap((app) =>
      app.outputs.map((claim, output) => ({ claim, reference: { app: app.id, output, fact: factKey(claim) } })),
    );
    const escaped = new Map(Object.entries(rendered.names).map(([id, name]) => [escapeName(name), id]));
    const tokens = [...escaped.keys()].sort((a, b) => b.length - a.length);
    const points = (text: string): string[] => {
      const result: string[] = [];
      for (let at = 0; at < text.length;) {
        const token = tokens.find((name) => text.startsWith(name, at) && !(text[at + name.length] === '_' && !name.includes('_')));
        requireArtifact(token, `unknown point token ${text}`);
        result.push(escaped.get(token)!);
        at += token.length;
      }
      return result;
    };
    const segment = (text: string): LineRef => {
      const found = points(text);
      requireArtifact(found.length === 2 && found[0] !== found[1], 'invalid segment');
      return found as unknown as LineRef;
    };
    const plane = (text: string): string => {
      const ids = points(text);
      const found = Object.entries(snapshot.planes).filter(
        ([, record]) => 'triple' in record && stableKey(record.displayOrder ?? record.triple) === stableKey(ids),
      );
      requireArtifact(found.length === 1, 'unknown or ambiguous printed plane');
      return found[0][0];
    };
    const owner = new Map<string, string>();
    Object.entries(rendered.diagnostics).forEach(([stage, apps]) => apps.forEach((id) => owner.set(id, stage)));
    const stageIndex = new Map(solution.steps.map((step, index) => [step.id, index]));
    const cover = (claim: Claim, stage: string, consequence = false): boolean => {
      const candidates = allClaims.filter((entry) => factKey(entry.claim) === factKey(claim));
      requireArtifact(candidates.length > 0, 'relation is not certified by the retained proof');
      for (const entry of candidates) {
        requireArtifact(stageIndex.get(owner.get(entry.reference.app)!)! <= stageIndex.get(stage)!, 'relation appears before its producer');
        if (owner.get(entry.reference.app) === stage && !consequence) direct.add(key(entry.reference));
      }
      return true;
    };
    const strict = solution.steps.length === 7;
    const roots = [
      [r.box, ...r.dimensions.map((dimension) => dimension.app)],
      [r.membership],
      [r.noncollinear, r.parallelogram],
      [r.boundary],
      [r.metric],
      [r.shape],
      [r.goal],
    ];
    const assigned = new Set<string>();
    const expectedGroups = roots.map((group) => {
      const members = new Set<string>();
      const visit = (id: string) => {
        if (assigned.has(id) || members.has(id)) return;
        members.add(id);
        r.archive.get(id)!.premises.forEach((reference) => visit(reference.app));
      };
      group.forEach((app) => visit(app.id));
      members.forEach((id) => assigned.add(id));
      return members;
    });
    const shapeTitle = (property: 'parallelogram' | 'rectangle') =>
      `${r.shape.binding.cycle.map((id) => displayName(rendered.names[id])).join('')} — ${locale === 'en' ? property : property === 'rectangle' ? 'прямоугольник' : 'параллелограмм'}`;
    const titles =
      locale === 'ru'
        ? [
            'Размеры и свойства параллелепипеда',
            'Точки секущей плоскости',
            shapeTitle('parallelogram'),
            'Полный контур сечения',
            'Диагональ грани',
            shapeTitle('rectangle'),
            'Площадь сечения',
          ]
        : [
            'Cuboid dimensions and properties',
            'Points of the cutting plane',
            shapeTitle('parallelogram'),
            'Complete section boundary',
            'Face diagonal',
            shapeTitle('rectangle'),
            'Section area',
          ];
    if (strict)
      solution.steps.forEach((step, index) => {
        const actual = rendered.diagnostics[step.id];
        requireArtifact(
          actual.length === expectedGroups[index].size && actual.every((id) => expectedGroups[index].has(id)),
          'strict stage has foreign theorem ownership',
        );
        requireArtifact(
          step.title === titles[index] && step.note === STRICT_PROSE[locale][index],
          'unsupported localized title or mathematical prose',
        );
        requireArtifact(step.lines.length <= 9 && step.lines.every((line) => line.length <= 180), 'physical row envelope');
      });
    else unsupported.push('The three-stage argument does not supply the strict binding-complete episode.');
    for (const step of solution.steps)
      if (/congruent|congruence|равны по двум сторонам|равенство гипотенуз/.test(step.note ?? ''))
        unsupported.push('Congruence prose has no checked congruent-triangle application in this certificate.');
    const usedPoints = new Map<string, Set<string>>(solution.steps.map((step) => [step.id, new Set<string>()]));
    let scalarChains = 0,
      contourDefinitions = 0,
      relationClauses = 0,
      certifiedConsequences = 0;
    const written = new Map<string, Set<string>>(solution.steps.map((step) => [step.id, new Set<string>()]));
    const writtenAt = new Map<string, number>();
    let clauseIndex = 0;
    const record = (stage: string, claim: Claim) => {
      cover(claim, stage);
      written.get(stage)!.add(factKey(claim));
      writtenAt.set(`${stage}:${factKey(claim)}`, clauseIndex);
    };
    const clauses = (step: SolutionStep) => step.lines.flatMap((line) => line.split(/,?\\q?quad\s*/));
    const areaSymbol = (text: string): boolean => {
      if (text === 'S') return true;
      const match = /^S_\{(.+)\}$/.exec(text);
      return !!match && polygonKey(points(match[1])) === polygonKey(r.area.binding.cycle);
    };
    for (const step of solution.steps)
      for (const raw of clauses(step)) {
        const clause = raw.trim();
        clauseIndex++;
        const notePoints = (text: string) => {
          const ids = points(text);
          ids.forEach((id) => usedPoints.get(step.id)!.add(id));
          return ids;
        };
        const contour = /^\\Sigma=(.+)$/.exec(clause);
        if (contour) {
          const cycle = notePoints(contour[1]);
          requireArtifact(polygonKey(cycle) === polygonKey(r.root.cycle) && cycle.length === 4, 'foreign or incomplete section contour');
          const boundary = r.boundary.outputs.find((claim) => claim.kind === 'section-boundary')!;
          record(step.id, boundary);
          contourDefinitions++;
          continue;
        }
        const vector = /^\\overrightarrow\{(.+)\}=\\overrightarrow\{(.+)\}$/.exec(clause);
        if (vector) {
          notePoints(vector[1]);
          notePoints(vector[2]);
          record(step.id, { kind: 'equal-directed-segments', first: segment(vector[1]), second: segment(vector[2]) });
          relationClauses++;
          continue;
        }
        const relation = /^(.+?)\\(subset|parallel|perp|notin|in)\s*(.+)$/.exec(clause);
        if (relation) {
          const [, left, operation, right] = relation;
          notePoints(left);
          const parenthesized = /^\((.+)\)$/.exec(right);
          if (parenthesized) notePoints(parenthesized[1]);
          else notePoints(right);
          if (operation === 'subset' && parenthesized && points(parenthesized[1]).length === 4) {
            const line = segment(left),
              face = points(parenthesized[1]);
            const index = r.boundary.binding.cycle.findIndex(
              (point, at) => lineKey(line) === lineKey([point, r.boundary.binding.cycle[(at + 1) % 4]]),
            );
            requireArtifact(index >= 0 && polygonKey(face) === polygonKey(r.boundary.binding.faces[index]), 'foreign face chord');
            written.get(step.id)!.add(`chord:${index}`);
          } else if (operation === 'in' || operation === 'notin') {
            const found = points(left);
            requireArtifact(found.length === 1, 'membership needs one point');
            if (parenthesized)
              record(step.id, { kind: operation === 'in' ? 'in-plane' : 'not-in-plane', point: found[0], plane: plane(parenthesized[1]) });
            else {
              const line = segment(right);
              requireArtifact(
                operation === 'notin' && polygonKey([found[0], ...line]) === polygonKey(r.noncollinear.binding.triangle),
                'unjustified noncollinearity clause',
              );
              record(step.id, r.noncollinear.outputs[0]);
            }
          } else if (operation === 'subset' || parenthesized) {
            requireArtifact(parenthesized && (operation === 'subset' || operation === 'perp'), 'unsupported line-plane relation');
            record(step.id, {
              kind: operation === 'subset' ? 'line-in-plane' : 'line-perp-plane',
              line: segment(left),
              plane: plane(parenthesized[1]),
            });
          } else {
            requireArtifact(operation === 'parallel' || operation === 'perp', 'unsupported relation');
            const first = segment(left),
              second = segment(right);
            const claim: Claim = { kind: operation === 'parallel' ? 'parallel-directions' : 'orthogonal-directions', first, second };
            if (allClaims.some((entry) => factKey(entry.claim) === factKey(claim))) record(step.id, claim);
            else {
              // A closed rectangle consequence is distinct from an exact selected evidence match.
              const cycle = r.shape.binding.cycle;
              const sides = cycle.map((point, index) => [point, cycle[(index + 1) % 4]] as LineRef);
              const a = sides.findIndex((side) => lineKey(side) === lineKey(first)),
                b = sides.findIndex((side) => lineKey(side) === lineKey(second));
              requireArtifact(
                operation === 'perp' &&
                  a >= 0 &&
                  b >= 0 &&
                  (Math.abs(a - b) === 1 || Math.abs(a - b) === 3) &&
                  owner.get(r.shape.id) === step.id,
                'unchecked perpendicular transfer',
              );
              certifiedConsequences++;
            }
          }
          relationClauses++;
          continue;
        }
        const terms = clause.split('=').map((term) => term.trim());
        requireArtifact(terms.length >= 2, 'unread mathematical clause');
        const stageApps = new Set(rendered.diagnostics[step.id]);
        const allowedLengths = new Set<string>();
        for (const app of proof.applications.filter((app) => stageApps.has(app.id)))
          for (const claim of [...app.outputs, ...app.premises.map(r.output)])
            if (claim.kind === 'length-sq') allowedLengths.add(lineKey(claim.segment));
        if (stageApps.has(r.box.id)) r.dimensions.forEach((dimension) => allowedLengths.add(lineKey(dimension.axis)));
        const quantity = (text: string) => {
          if (areaSymbol(text)) {
            requireArtifact(stageApps.has(r.area.id) || stageApps.has(r.goal.id), 'area outside its producer stage');
            const named = /^S_\{(.+)\}$/.exec(text);
            if (named) notePoints(named[1]);
            return { squared: r.root.value };
          }
          const line = segment(text);
          notePoints(text);
          requireArtifact(allowedLengths.has(lineKey(line)), 'foreign equal-valued segment in an equation');
          const claims = [
            ...allClaims.map((entry) => entry.claim),
            ...r.dimensions.map((dimension) => snapshot.sources[dimension.source].claim),
          ].filter(
            (claim): claim is Extract<Claim, { kind: 'length-sq' }> =>
              claim.kind === 'length-sq' && lineKey(claim.segment) === lineKey(line),
          );
          requireArtifact(claims.length > 0 && claims.every((claim) => radEq(claim.value, claims[0].value)), 'ambiguous scalar object');
          return { squared: claims[0].value };
        };
        const values: Rad[] = [];
        for (const term of terms) {
          const value = areaSymbol(term) ? radSqrt(quantity(term).squared) : readTexQuantity(term, quantity)?.value;
          requireArtifact(value, `unread scalar term ${term}`);
          values.push(value);
        }
        requireArtifact(
          values.every((value) => radEq(value, values[0])),
          'false scalar chain',
        );
        if (areaSymbol(terms[0])) {
          const products = terms.filter((term) => term.includes('\\cdot'));
          requireArtifact(products.length === 1, 'area requires its two explicit adjacent factors');
          const factors = products[0].split('\\cdot').map((factor) => factor.trim());
          requireArtifact(factors.length === 2, 'area product arity');
          if (/[A-Za-z]/.test(factors[0])) {
            requireArtifact(
              lineKey(segment(factors[0])) === lineKey(r.first.segment) && lineKey(segment(factors[1])) === lineKey(r.second.segment),
              'wrong adjacent-side roles',
            );
          } else {
            const u = readTexQuantity(factors[0]),
              v = readTexQuantity(factors[1]);
            requireArtifact(
              u &&
                v &&
                radSign(u.value) > 0 &&
                radSign(v.value) > 0 &&
                radEq(radMul(u.value, u.value), r.first.value) &&
                radEq(radMul(v.value, v.value), r.second.value),
              'wrong substituted adjacent-side roles',
            );
          }
          for (const reference of [proof.root, { app: r.area.id, output: 0, fact: factKey(r.area.outputs[0]) }])
            if (owner.get(reference.app) === step.id) direct.add(key(reference));
        } else {
          const left = terms[0].replace(/\^\{?2\}?$/, '');
          const line = segment(left);
          const dimension = r.dimensions.find((entry) => lineKey(entry.length.segment) === lineKey(line) && stageApps.has(entry.app.id));
          if (strict && dimension?.equality) {
            requireArtifact(
              terms.length === 3 && lineKey(segment(terms[1])) === lineKey(dimension.axis),
              'admitted edge is not linked to the original stated dimension',
            );
            direct.add(key(dimension.equality));
          }
          const claim = allClaims.find(
            (entry) =>
              entry.claim.kind === 'length-sq' &&
              lineKey(entry.claim.segment) === lineKey(line) &&
              owner.get(entry.reference.app) === step.id,
          );
          requireArtifact(claim, 'length conclusion outside its producer');
          direct.add(key(claim.reference));
          if (stageApps.has(r.metric.id)) {
            requireArtifact(lineKey(line) === lineKey([r.metric.binding.a, r.metric.binding.b]), 'wrong Pythagorean hypotenuse');
            if (terms[0] !== left) {
              const sum = terms[1].split('+');
              requireArtifact(sum.length === 2, 'Pythagorean leg sum');
              const legs: LineRef[] = [
                [r.metric.binding.at, r.metric.binding.a],
                [r.metric.binding.at, r.metric.binding.b],
              ];
              requireArtifact(
                sum.every((term, index) => lineKey(segment(term.replace(/\^\{?2\}?$/, ''))) === lineKey(legs[index])),
                'wrong Pythagorean leg roles',
              );
            }
          }
        }
        scalarChains++;
      }
    if (strict) {
      const placement = solution.steps[1],
        noncollinear = solution.steps[2],
        boundary = solution.steps[3],
        rectangle = solution.steps[5];
      requireArtifact(
        [0, 1, 2, 3].every((index) => written.get(boundary.id)!.has(`chord:${index}`)) &&
          written.get(boundary.id)!.has(factKey(r.boundary.outputs[0])),
        'incomplete full-face contour explanation',
      );
      const noncollinearAt = writtenAt.get(`${noncollinear.id}:${factKey(r.noncollinear.outputs[0])}`);
      requireArtifact(
        noncollinearAt !== undefined &&
          r.noncollinear.premises.every((reference) => {
            const position = writtenAt.get(`${noncollinear.id}:${reference.fact}`);
            return position !== undefined && position < noncollinearAt;
          }),
        'noncollinearity precedes its displayed premises',
      );
      for (const point of r.shape.binding.cycle) {
        usedPoints.get(noncollinear.id)!.add(point);
        usedPoints.get(rectangle.id)!.add(point);
      }
      // The reader recognizes this exact connected contraction, not a printer's coverage declaration.
      requireArtifact(
        r.direction.premises.length === 1 &&
          r.direction.premises[0].app ===
            proof.applications.find((app) => app.binding.kind === 'incidence.line-in-plane' && app.binding.plane === r.root.plane)?.id,
        'contained-direction premise mismatch',
      );
      const directionRef = r.required.find((reference) => reference.app === r.direction.id)!;
      const directionInput = r.output(r.direction.premises[0]);
      const membershipOutput = r.membership.outputs[0];
      const containmentAt = writtenAt.get(`${placement.id}:${factKey(directionInput)}`);
      const membershipAt = writtenAt.get(`${placement.id}:${factKey(membershipOutput)}`);
      if (containmentAt !== undefined && membershipAt !== undefined && containmentAt < membershipAt) contracted.add(key(directionRef));
      const paraRef = r.required.filter((reference) => reference.app === r.parallelogram.id);
      if (
        noncollinear.title === shapeTitle('parallelogram') &&
        written.get(noncollinear.id)!.has(factKey(r.noncollinear.outputs[0])) &&
        written.get(noncollinear.id)!.has(factKey(r.output(r.oppositeRef)))
      )
        paraRef.forEach((reference) => contracted.add(key(reference)));
      const shapeRef = r.required.find((reference) => reference.app === r.shape.id)!;
      if (rectangle.title === shapeTitle('rectangle') && written.get(rectangle.id)!.has(factKey(r.perpendicular.outputs[0])))
        contracted.add(key(shapeRef));
      const convex = r.required.find((reference) => r.output(reference).kind === 'convex-polygon');
      if (convex?.app === r.boundary.id && written.get(boundary.id)!.size === 5) contracted.add(key(convex));
      for (const step of solution.steps)
        for (const point of usedPoints.get(step.id)!) {
          const at = proof.points[point];
          const drawn = step.cues.some((cue) =>
            cue.kind === 'point'
              ? vEq(cue.at, at)
              : cue.kind === 'segment' || cue.kind === 'vector'
                ? vEq(cue.from, at) || vEq(cue.to, at)
                : cue.kind === 'polygon'
                  ? cue.points.some((p) => vEq(p, at))
                  : cue.kind === 'plane'
                    ? cue.outline?.some((p) => vEq(p, at))
                    : cue.kind === 'angle'
                      ? [cue.at, cue.toward1, cue.toward2].some((p) => vEq(p, at))
                      : false,
          );
          requireArtifact(drawn, 'missing stage-local geometric witness');
        }
    }
    const missing = r.required.filter((reference) => !direct.has(key(reference)) && !contracted.has(key(reference)));
    const answer = /^S\s*=\s*(.+)$/.exec(solution.answerTex ?? '');
    const value = answer && readTexQuantity(answer[1]);
    requireArtifact(
      value && radSign(value.value) > 0 && radEq(radMul(value.value, value.value), r.root.value),
      'answer is detached from the section-area root',
    );
    const checkedDirect = r.required.filter((reference) => direct.has(key(reference))).length;
    const checkedContracted = r.required.filter((reference) => !direct.has(key(reference)) && contracted.has(key(reference))).length;
    // Keep this record separate from current P03's gaps and from any operation price.
    return {
      ok: true,
      profile: NATIVE_BOX_SECTION_PROFILE,
      publication: 'checked-artifact-only',
      totality: 'not-claimed',
      strictComplete: strict && missing.length === 0 && unsupported.length === 0 && derivation.gaps.length === 0,
      coverage: {
        required: r.required.length,
        direct: checkedDirect,
        contracted: checkedContracted,
        missing,
        orderedPremiseRoles: proof.applications.reduce((n, app) => n + app.premises.length, 0),
        scalarChains,
        contourDefinitions,
        relationClauses,
        certifiedConsequences,
      },
      extraExplanationRefs: references.filter((reference) => !r.required.some((required) => key(required) === key(reference))),
      sourceDimensionRefs: r.dimensions.map((dimension) => dimension.source),
      unsupported,
      derivation,
    };
  } catch (error) {
    return { ok: false, stage: 'artifact', reason: error instanceof Error ? error.message : String(error) };
  }
}
