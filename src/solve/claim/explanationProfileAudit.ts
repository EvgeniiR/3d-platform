/**
 * Independent final-output reader for the opt-in episode. It replays the original request,
 * parses actual relation/equation rows, and checks actual cues and dependency edges. It never
 * asks the renderer what it covered. Localized prose uses a closed trusted-template contract;
 * this is not a verifier for arbitrary natural language or a totality theorem.
 */
import { displayName, escapeName } from '../../math/format';
import { radEq, radSign, radSquare } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { NOTE_BUDGET } from '../types';
import { admitExplanationProfile, type ExplanationProfileRequest } from './explanationProfile';
import { EXPLANATION_PROFILE, EXPLANATION_PROFILE_SPEC } from './explanationProfileObligations';
import type { ExplanationProfileArtifact } from './explanationProfileRender';
import { canonicalLine, factKey, stableKey } from './identity';
import { inspectPrintedProof, DISPLAYED_DERIVATION_CONTRACT, type PresentationRecord } from './presentationFinalize';
import { readTexQuantity } from './texArithmetic';
import { resolvePlane } from './truth';
import type { Application, Claim, LineRef, ProofSnapshot, ReplayedProof } from './types';

interface ProfileCoverage {
  readonly conclusions: { readonly required: number; readonly checked: number };
  readonly qualitative: { readonly required: number; readonly checked: number };
  readonly equations: { readonly chains: number; readonly checked: number; readonly unread: 0 };
  readonly witnesses: { readonly required: number; readonly checked: number };
}
export type ExplanationProfileAudit =
  | {
      readonly ok: true;
      readonly contract: typeof EXPLANATION_PROFILE;
      readonly publication: 'checked-artifact-only';
      readonly coverage: ProfileCoverage;
      readonly derivation: PresentationRecord;
    }
  | {
      readonly ok: false;
      readonly status: 'not-admitted' | 'inconclusive' | 'not-publishable';
      readonly stage: 'replay' | 'profile' | 'artifact';
      readonly reason: string;
    };

function requireArtifact(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(`Explanation artifact: ${message}`);
}
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every((value) => b.includes(value));
const metric = (claim: Claim): claim is Extract<Claim, { kind: 'length-sq' | 'distance-sq' }> =>
  claim.kind === 'length-sq' || claim.kind === 'distance-sq';
const sameLine = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));

/** These fixed bilingual expectations deliberately do not read the printer's translation lookup. */
function prose(app: Application, locale: 'ru' | 'en', snapshot: ProofSnapshot, proof: ReplayedProof) {
  const english = locale === 'en';
  const point = (id: string) => displayName(snapshot.points[id].name!);
  const line = (ids: readonly string[]) => ids.map(point).join('');
  const plane = (id: string) => {
    const p = snapshot.planes[id];
    requireArtifact('triple' in p, 'unsupported prose plane');
    return line(p.displayOrder ?? p.triple);
  };
  const b = app.binding;
  switch (b.kind) {
    case 'source.admit': {
      const used = new Set(
        [proof.root, ...proof.applications.flatMap((owner) => owner.premises)].filter((ref) => ref.app === app.id).map((ref) => ref.output),
      );
      return {
        title: `${english ? 'Given' : 'Данные'} · ${app.outputs
          .filter((_, i) => used.has(i))
          .map((claim) => (claim.kind === 'length-sq' ? line(claim.segment) : ''))
          .filter(Boolean)
          .join(', ')}`,
        note: english ? 'Given' : 'По условию',
      };
    }
    case 'definition.box': {
      const figure = snapshot.figure,
        cube = figure?.kind === 'box' && figure.edges.every((edge) => radEq(edge, figure.edges[0]));
      return {
        title: english ? (cube ? 'Cube' : 'Cuboid') : cube ? 'Куб' : 'Прямоугольный параллелепипед',
        note: english
          ? cube
            ? 'In a cube, adjacent edges are perpendicular; opposite edges are equal and parallel.'
            : 'Adjacent edges of a rectangular prism are perpendicular; opposite edges are equal and parallel.'
          : cube
            ? 'В кубе смежные рёбра перпендикулярны; противоположные равны и параллельны.'
            : 'В прямоугольном параллелепипеде смежные рёбра перпендикулярны; противоположные равны и параллельны.',
      };
    }
    case 'incidence.definition':
      return {
        title:
          b.carrier.kind === 'plane'
            ? english
              ? `Point ${point(b.point)} lies in plane ${plane(b.carrier.plane)}`
              : `Точка ${point(b.point)} лежит в плоскости ${plane(b.carrier.plane)}`
            : english
              ? `Point ${point(b.point)} lies on line ${line(b.carrier.line)}`
              : `Точка ${point(b.point)} лежит на прямой ${line(b.carrier.line)}`,
        note: english
          ? 'The point and line memberships follow from the definitions of the planes and constructed points.'
          : 'Принадлежность точек и прямых следует из определений плоскостей и построенных точек.',
      };
    case 'incidence.line-in-plane':
      return {
        title: english
          ? `Line ${line(b.line)} lies in plane ${plane(b.plane)}`
          : `Прямая ${line(b.line)} лежит в плоскости ${plane(b.plane)}`,
        note: english
          ? 'The point and line memberships follow from the definitions of the planes and constructed points.'
          : 'Принадлежность точек и прямых следует из определений плоскостей и построенных точек.',
      };
    case 'perpendicular.two-directions':
      return {
        title: `${english ? 'Perpendicular to plane' : 'Перпендикуляр к плоскости'} · ${line(b.line)}`,
        note: english
          ? 'A line perpendicular to two intersecting lines of a plane is perpendicular to that plane.'
          : 'Прямая перпендикулярна двум пересекающимся прямым плоскости, поэтому перпендикулярна этой плоскости.',
      };
    case 'metric.pythagoras':
    case 'metric.pythagoras-converse':
      return {
        title: `${b.kind === 'metric.pythagoras-converse' ? (english ? 'Converse of the Pythagorean theorem' : 'Обратная теорема Пифагора') : english ? 'Pythagorean theorem' : 'Теорема Пифагора'} · ${line([b.a, b.at, b.b])}`,
        note:
          b.kind === 'metric.pythagoras'
            ? english
              ? 'The triangle is right-angled; by the Pythagorean theorem.'
              : 'Треугольник прямоугольный; по теореме Пифагора.'
            : english
              ? 'The sum of the squares of two side lengths equals the square of the third, so the converse of Pythagoras gives a right angle between the first two sides.'
              : 'Сумма квадратов двух сторон равна квадрату третьей, поэтому по обратной теореме Пифагора угол между ними прямой.',
      };
    case 'distance.perpendicular':
      return {
        title: `${english ? 'Distance to a plane' : 'Расстояние до плоскости'} · ${point(b.point)}`,
        note: english
          ? 'The distance to the plane is the length of the perpendicular with its foot in the plane.'
          : 'Расстояние до плоскости равно длине перпендикуляра с основанием в этой плоскости.',
      };
    default:
      throw Error(`Explanation artifact: unsupported prose rule ${b.kind}`);
  }
}

export function auditExplanationProfile(request: ExplanationProfileRequest, printed: ExplanationProfileArtifact): ExplanationProfileAudit {
  const admission = admitExplanationProfile(request);
  if (!admission.ok) return admission;
  try {
    const checked = admission.presentation;
    const proof = checked.proof;
    const snapshot = request.snapshot;
    requireArtifact(
      sameSet(Object.keys(printed), ['profile', 'locale', 'steps', 'answerTex', 'names', 'diagnostics']),
      'unsupported final artifact field',
    );
    requireArtifact(
      printed.profile === EXPLANATION_PROFILE && (printed.locale === 'ru' || printed.locale === 'en'),
      'unknown profile or locale',
    );
    const expectedNames = Object.fromEntries(Object.entries(snapshot.points).map(([id, p]) => [id, p.name]));
    requireArtifact(stableKey(printed.names) === stableKey(expectedNames), 'authored names changed');
    const byName = new Map(Object.entries(printed.names).map(([id, name]) => [escapeName(name), id]));
    const names = [...byName.keys()].sort((a, b) => b.length - a.length);
    const points = (text: string): string[] => {
      const result: string[] = [];
      for (let at = 0; at < text.length;) {
        const found = names.find((name) => text.startsWith(name, at) && !(text[at + name.length] === '_' && !name.includes('_')));
        requireArtifact(found, `unknown displayed point ${text}`);
        result.push(byName.get(found)!);
        at += found.length;
      }
      return result;
    };
    const segment = (text: string): LineRef => {
      const found = points(text);
      requireArtifact(found.length === 2 && found[0] !== found[1], `not a displayed segment: ${text}`);
      return found as unknown as LineRef;
    };
    const plane = (text: string): string => {
      requireArtifact(text.startsWith('(') && text.endsWith(')'), `not a displayed plane: ${text}`);
      const found = points(text.slice(1, -1));
      const matches = Object.entries(snapshot.planes).filter(
        ([, p]) => 'triple' in p && stableKey(p.displayOrder ?? p.triple) === stableKey(found),
      );
      requireArtifact(matches.length === 1, 'foreign or ambiguous displayed carrier');
      return matches[0][0];
    };
    const relation = (text: string): Claim | null => {
      const match = /^(.*?)\\(in|subset|perp)\s*(.*)$/.exec(text);
      if (!match) return null;
      const [, left, operator, right] = match;
      if (operator === 'in') {
        const at = points(left);
        requireArtifact(at.length === 1, 'incidence must name one point');
        return right.startsWith('(')
          ? { kind: 'in-plane', point: at[0], plane: plane(right) }
          : { kind: 'on-line', point: at[0], line: segment(right) };
      }
      if (operator === 'subset') return { kind: 'line-in-plane', line: segment(left), plane: plane(right) };
      return right.startsWith('(')
        ? { kind: 'line-perp-plane', line: segment(left), plane: plane(right) }
        : { kind: 'orthogonal-directions', first: segment(left), second: segment(right) };
    };
    const archive = new Map(proof.applications.map((app) => [app.id, app]));
    const resolve = (ref: typeof proof.root) => archive.get(ref.app)!.outputs[ref.output];
    const allRequired = new Map([proof.root, ...proof.applications.flatMap((app) => app.premises)].map((ref) => [stableKey(ref), ref]));
    const owners = new Map<string, (typeof printed.steps)[number]>();
    requireArtifact(printed.steps.length === proof.applications.length, 'singleton stage coverage changed');
    const seen = new Set<string>();
    for (const step of printed.steps) {
      const apps = printed.diagnostics[step.id];
      requireArtifact(
        !seen.has(step.id) && apps?.length === 1 && archive.has(apps[0]) && !owners.has(apps[0]),
        'invalid unique theorem stage',
      );
      requireArtifact(!step.defines && !step.definedPoints?.length, 'unexpected point introduction');
      requireArtifact(
        Object.keys(step).every((key) => ['id', 'title', 'lines', 'note', 'cues', 'dependsOn'].includes(key)),
        'unsupported displayed stage field',
      );
      requireArtifact(
        (step.dependsOn ?? []).every((id) => seen.has(id)),
        'dependency follows its use',
      );
      seen.add(step.id);
      owners.set(apps[0], step);
    }
    requireArtifact(Object.keys(printed.diagnostics).length === printed.steps.length, 'foreign theorem map entry');
    let qualitativeRequired = 0,
      qualitativeChecked = 0,
      conclusionsChecked = 0,
      equations = 0,
      witnesses = 0;
    for (const app of proof.applications) {
      const step = owners.get(app.id)!;
      requireArtifact(step, 'missing application stage');
      const expectedDependencies = [...new Set(app.premises.map((ref) => owners.get(ref.app)!.id))];
      requireArtifact(sameSet(step.dependsOn ?? [], expectedDependencies), 'exact prerequisite stage set changed');
      const wording = prose(app, printed.locale, snapshot, proof);
      requireArtifact(step.title === wording.title && step.note === wording.note, 'localized clause or title changed');
      requireArtifact(
        step.note.length <= NOTE_BUDGET &&
          step.lines.length > 0 &&
          step.lines.length <= EXPLANATION_PROFILE_SPEC.maxRows &&
          step.lines.every((line) => line.length <= EXPLANATION_PROFILE_SPEC.maxRowCharacters),
        'physical readability envelope exceeded',
      );
      const conclusions = [...allRequired.values()].filter((ref) => ref.app === app.id);
      const claims = [...app.premises, ...conclusions].map(resolve);
      const expectedRelations = new Set(claims.filter((claim) => !metric(claim)).map(factKey));
      const readRelations = new Set<string>();
      const lengths = claims.filter((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
      const named = (text: string) => {
        const ends = segment(text);
        const matches = lengths.filter((claim) => sameLine(claim.segment, ends));
        return matches.length ? { squared: matches[0].value } : null;
      };
      const readTerm = (text: string) => {
        const distance = /^d\((.+),(\(.+\))\)$/.exec(text);
        if (distance) {
          const ids = points(distance[1]);
          const id = plane(distance[2]);
          const found = claims.find(
            (claim): claim is Extract<Claim, { kind: 'distance-sq' }> =>
              claim.kind === 'distance-sq' && ids.length === 1 && claim.point === ids[0] && claim.plane === id,
          );
          requireArtifact(found, 'distance label does not name its exact conclusion');
          return readTexQuantity('d', (name) => (name === 'd' ? { squared: found.value } : null));
        }
        return readTexQuantity(text, (text) => named(text));
      };
      const eqRows: { terms: string[]; values: NonNullable<ReturnType<typeof readTexQuantity>>[] }[] = [];
      for (const row of step.lines) {
        const related = relation(row);
        if (related) {
          const key = factKey(related);
          requireArtifact(expectedRelations.has(key), 'foreign predicate or carrier in the printed clause');
          readRelations.add(key);
        } else {
          const terms = row.split('=').map((term) => term.trim());
          requireArtifact(terms.length >= 2 && terms.every(Boolean), `unread equation ${row}`);
          const values = terms.map(readTerm);
          requireArtifact(
            values.every((value) => value !== null),
            `unread or foreign equation ${row}`,
          );
          requireArtifact(
            values.every((value) => radEq(value!.value, values[0]!.value)),
            `false printed equation ${row}`,
          );
          eqRows.push({ terms, values: values as NonNullable<(typeof values)[number]>[] });
          equations++;
        }
      }
      requireArtifact(sameSet([...readRelations], [...expectedRelations]), 'missing qualitative premise or conclusion');
      qualitativeRequired += expectedRelations.size;
      qualitativeChecked += readRelations.size;
      for (const ref of conclusions) {
        const claim = resolve(ref);
        if (!metric(claim)) {
          conclusionsChecked++;
          continue;
        }
        const stated = eqRows.some(
          ({ terms }) =>
            terms.some((term) => {
              if (claim.kind === 'distance-sq') {
                const match = /^d\((.+),(\(.+\))\)$/.exec(term);
                return !!match && stableKey(points(match[1])) === stableKey([claim.point]) && plane(match[2]) === claim.plane;
              }
              const text = term.replace(/\^\{2\}$/, '');
              try {
                return sameLine(segment(text), claim.segment);
              } catch {
                return false;
              }
            }) &&
            terms.some((term) => {
              const value = readTexQuantity(term);
              return value && (radEq(value.value, claim.value) || (radSign(value.value) > 0 && radEq(radSquare(value.value), claim.value)));
            }),
        );
        requireArtifact(stated, 'exact scalar conclusion omitted from its owning stage');
        conclusionsChecked++;
      }
      const b = app.binding;
      if (b.kind === 'metric.pythagoras') {
        const formula = eqRows.find(({ terms }) => terms.length === 2 && /\^\{2\}[+-]/.test(terms[1]));
        requireArtifact(formula, 'Pythagorean role formula missing');
        const rhs = /^(.*)\^\{2\}([+-])(.*)\^\{2\}$/.exec(formula.terms[1]);
        requireArtifact(rhs, 'Pythagorean formula shape changed');
        const output = [b.a, b.b] as const;
        const first = [b.at, b.a] as const;
        const second = [b.at, b.b] as const;
        requireArtifact(
          sameLine(segment(formula.terms[0].replace(/\^\{2\}$/, '')), output) &&
            sameLine(segment(rhs[1]), first) &&
            sameLine(segment(rhs[3]), second) &&
            rhs[2] === '+',
          'Pythagorean exact operand roles changed',
        );
      }
      if (b.kind === 'metric.pythagoras-converse') {
        requireArtifact(eqRows.length === 2, 'converse-Pythagoras equation coverage changed');
        for (const { terms } of eqRows) {
          const lhs = /^(.*)\^\{2\}\+(.*)\^\{2\}$/.exec(terms[0]);
          requireArtifact(
            lhs && sameLine(segment(lhs[1]), [b.at, b.a]) && sameLine(segment(lhs[2]), [b.at, b.b]),
            'converse-Pythagoras exact operand roles changed',
          );
        }
        requireArtifact(
          eqRows.some(({ terms }) => terms.length === 3 && sameLine(segment(terms[2].replace(/\^\{2\}$/, '')), [b.a, b.b])),
          'converse-Pythagoras hypotenuse output use changed',
        );
      }
      if (b.kind === 'distance.perpendicular') {
        const reading = eqRows.find(({ terms }) => terms[0].startsWith('d('));
        requireArtifact(
          reading?.terms.length === 3 && sameLine(segment(reading.terms[1]), [b.point, b.foot]),
          'distance foot or output use changed',
        );
      }
      const planeCueMatches = (cue: Extract<(typeof step.cues)[number], { kind: 'plane' }>, id: string) => {
        const record = snapshot.planes[id];
        if (!('triple' in record) || stableKey(cue.plane) !== stableKey(resolvePlane(snapshot, id))) return false;
        const order = record.displayOrder ?? record.triple;
        return (
          cue.label === order.map((point) => displayName(printed.names[point])).join('') &&
          cue.outline?.length === order.length &&
          order.every((point, index) => vEq(cue.outline![index], proof.points[point]))
        );
      };
      const obligation = checked.nodes.find((node) => node.owner === app.id)!.explanation!;
      const required = obligation.witnesses;
      requireArtifact(
        step.cues.length === required.points.length + required.segments.length + required.planes.length,
        'finite cue envelope changed',
      );
      for (const point of required.points) {
        requireArtifact(
          step.cues.some(
            (cue) => cue.kind === 'point' && cue.label === displayName(printed.names[point]) && vEq(cue.at, proof.points[point]),
          ),
          'missing or altered named point witness',
        );
        witnesses++;
      }
      for (const line of required.segments) {
        requireArtifact(
          step.cues.some(
            (cue) =>
              cue.kind === 'segment' &&
              ((vEq(cue.from, proof.points[line[0]]) && vEq(cue.to, proof.points[line[1]])) ||
                (vEq(cue.from, proof.points[line[1]]) && vEq(cue.to, proof.points[line[0]]))),
          ),
          'missing or altered finite segment witness',
        );
        witnesses++;
      }
      for (const id of required.planes) {
        requireArtifact(
          step.cues.some((cue) => cue.kind === 'plane' && planeCueMatches(cue, id)),
          'missing or altered exact plane witness',
        );
        witnesses++;
      }
      for (const cue of step.cues) {
        const fields =
          cue.kind === 'point'
            ? ['kind', 'at', 'label', 'color']
            : cue.kind === 'segment'
              ? ['kind', 'from', 'to', 'label', 'color']
              : cue.kind === 'plane'
                ? ['kind', 'plane', 'outline', 'label', 'color']
                : [];
        requireArtifact(
          fields.length && Object.keys(cue).every((key) => fields.includes(key)) && cue.color === (cue.kind === 'segment' ? 'a' : 'aux'),
          'unsupported displayed cue field or role',
        );
        if (cue.kind === 'point')
          requireArtifact(
            required.points.some((id) => cue.label === displayName(printed.names[id]) && vEq(cue.at, proof.points[id])),
            'foreign point cue',
          );
        else if (cue.kind === 'segment')
          requireArtifact(
            required.segments.some(
              (line) =>
                ((vEq(cue.from, proof.points[line[0]]) && vEq(cue.to, proof.points[line[1]])) ||
                  (vEq(cue.from, proof.points[line[1]]) && vEq(cue.to, proof.points[line[0]]))) &&
                (cue.label === displayName(printed.names[line[0]]) + displayName(printed.names[line[1]]) ||
                  cue.label === displayName(printed.names[line[1]]) + displayName(printed.names[line[0]])),
            ),
            'foreign segment cue or label',
          );
        else if (cue.kind === 'plane')
          requireArtifact(
            required.planes.some((id) => planeCueMatches(cue, id)),
            'foreign plane cue',
          );
        else throw Error('Explanation artifact: unsupported witness cue');
      }
    }
    const root = resolve(proof.root);
    requireArtifact(metric(root), 'unsupported root value');
    const answer = readTexQuantity(printed.answerTex);
    requireArtifact(answer && radSign(answer.value) > 0 && radEq(radSquare(answer.value), root.value), 'final answer changed');
    const observations = inspectPrintedProof(
      proof,
      { solution: { steps: [...printed.steps] }, rendered: { names: printed.names, diagnostics: printed.diagnostics } },
      snapshot,
    );
    requireArtifact(observations.gaps.length === 0, `existing derivation contract: ${observations.gaps.join('; ')}`);
    const derivation: PresentationRecord = {
      ...observations,
      contract: DISPLAYED_DERIVATION_CONTRACT,
      semantics: { contract: 'independently-checked-artifact-v1', profile: EXPLANATION_PROFILE },
    };
    return {
      ok: true,
      contract: EXPLANATION_PROFILE,
      publication: 'checked-artifact-only',
      derivation,
      coverage: {
        conclusions: { required: allRequired.size, checked: conclusionsChecked },
        qualitative: { required: qualitativeRequired, checked: qualitativeChecked },
        equations: { chains: equations, checked: equations, unread: 0 },
        witnesses: { required: witnesses, checked: witnesses },
      },
    };
  } catch (error) {
    return { ok: false, status: 'not-publishable', stage: 'artifact', reason: error instanceof Error ? error.message : String(error) };
  }
}
