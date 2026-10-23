import { describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { escapeName } from '../../math/format';
import { vEq } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { applicationId, factKey, freezeSnapshot, semanticPlaneId } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import type { Application, EvidenceRef, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { nativeSectionTeachingModel } from './nativeSectionTeaching';
import {
  originalCongruenceWorksheet,
  originalSectionObservation,
  reidentifySectionProof,
  structuralSectionObservation,
} from './nativeBoxSectionExplanation.testSupport';
import { createSectionRenderPolicy } from './renderPolicy';
import { SECTION_RULES } from './registry';
import { renderSectionSolution } from './templates';

/** Direct-check worksheets only: no planner, search, compiler or publication is invoked. */
function changedSource(options: { names?: boolean; dimensions?: boolean; alternateAnchors?: boolean }) {
  const original = structuralSectionObservation();
  const labels = Object.fromEntries(
    Object.keys(original.snapshot.points).map((id, index) => [id, ['P', 'Q', 'R', 'S', 'P1', 'Q1', 'R1', 'S1'][index]]),
  );
  const scene = options.dimensions ? templateScene('box', { a: '6', b: '8', c: '7' }) : original.snapshot.admission!.scene;
  const authored = options.names ? { ...scene, points: scene.points.map((point) => ({ ...point, name: labels[point.id] })) } : scene;
  const transport = original.proof.applications.find((app) => app.binding.kind === 'section.parallel-membership')!;
  if (transport.binding.kind !== 'section.parallel-membership') throw Error('Missing source transport');
  const roles = transport.binding;
  let planes = original.snapshot.planes,
    question = original.snapshot.admission!.question!,
    section = original.snapshot.section!;
  const point = (id: string) => (id === roles.through ? roles.point : id);
  if (options.alternateAnchors) {
    const record = planes[roles.plane];
    if (!('triple' in record)) throw Error('Wrong source plane grammar');
    const triple = [point(record.triple[0]), point(record.triple[1]), point(record.triple[2])] as const;
    const replacement = { triple },
      plane = semanticPlaneId(replacement);
    planes = { ...Object.fromEntries(Object.entries(planes).filter(([id]) => id !== roles.plane)), [plane]: replacement };
    question = { ...question, plane: { ...question.plane, refs: question.plane.refs.map(point) } };
    section = { ...section, plane };
  }
  const figure = createFigureSnapshot(authored, question.plane.refs, planes, {});
  if (!figure) throw Error('Declared source worksheet rejected');
  const { id: _id, ...data } = figure;
  const snapshot = freezeSnapshot({
    ...data,
    admission: { ...figure.admission!, question },
    section,
  });
  const archive = new Map(original.proof.applications.map((app) => [app.id, app])),
    rebuilt = new Map<string, Application>();
  const reference = (ref: EvidenceRef): EvidenceRef => {
    const app = visit(ref.app);
    return { app: app.id, output: ref.output, fact: factKey(app.outputs[ref.output]) };
  };
  const visit = (id: string): Application => {
    const previous = rebuilt.get(id);
    if (previous) return previous;
    const app = archive.get(id)!,
      premises = app.premises.map(reference);
    const output = (ref: EvidenceRef) => [...rebuilt.values()].find((app) => app.id === ref.app)!.outputs[ref.output];
    let binding: RuleBinding = app.binding;
    if (options.alternateAnchors) {
      if ('plane' in binding && binding.plane === roles.plane) binding = { ...binding, plane: section.plane } as RuleBinding;
      if (binding.kind === 'incidence.definition' && binding.carrier.kind === 'plane' && binding.carrier.plane === roles.plane)
        binding = { ...binding, point: point(binding.point), carrier: { kind: 'plane', plane: section.plane } };
      if (app.id === transport.id && binding.kind === 'section.parallel-membership')
        binding = { ...binding, through: roles.point, point: roles.through };
      if (binding.kind === 'section.boundary') {
        const cycle = binding.cycle;
        const index = (ref: EvidenceRef) => {
          const claim = output(ref);
          return claim.kind === 'in-plane' ? cycle.indexOf(claim.point) : cycle.length;
        };
        premises.sort((first, second) => index(first) - index(second));
      }
    }
    const checked = SECTION_RULES.find((rule) => rule.id === app.rule)!.check(snapshot, binding, premises.map(output));
    if (!checked) throw Error('Original direct checker rejected the worksheet: ' + app.rule);
    const { id: _id, ...body } = { ...app, binding, snapshot: snapshot.id, premises, ...checked };
    const next = { ...body, id: applicationId(body) };
    rebuilt.set(id, next);
    return next;
  };
  const root = reference(original.proof.root);
  const applications = original.proof.applications.map((app) => rebuilt.get(app.id)!);
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context: original.proof.context,
    root,
    applications,
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    cost: applications.reduce(
      (sum, app) =>
        sum +
        applicationCost(
          SECTION_RULES.find((rule) => rule.id === app.rule)!,
          app,
          original.proof.context,
        ),
      0,
    ),
  };
  return { snapshot, proof };
}
function render(fixture: { snapshot: ProofSnapshot; proof: ReplayedProof }, locale: 'ru' | 'en') {
  const rootApp = fixture.proof.applications.find((app) => app.id === fixture.proof.root.app)!,
    root = rootApp.outputs[fixture.proof.root.output];
  if (root.kind !== 'section-area-sq') throw Error('Wrong worksheet root');
  const previous = appLocale();
  try {
    setAppLocale(locale);
    return renderSectionSolution(
      fixture.snapshot,
      fixture.proof,
      SECTION_RULES,
      { question: { kind: 'section', plane: root.plane }, cycle: root.cycle },
      createSectionRenderPolicy([fixture.snapshot]),
    );
  } finally {
    setAppLocale(previous);
  }
}

describe('ordinary native section narration', () => {
  it('shows the checked coplanarity chain before the three-stage contour in both locales without name or numeric fences', () => {
    const fixtures = [
      originalSectionObservation('graph', 'ru'),
      originalSectionObservation('native', 'ru'),
      structuralSectionObservation(),
      changedSource({ names: true }),
      changedSource({ alternateAnchors: true }),
      changedSource({ dimensions: true }),
    ];
    for (const fixture of fixtures)
      for (const locale of ['ru', 'en'] as const) {
        const model = nativeSectionTeachingModel(fixture.snapshot, fixture.proof);
        expect(model).not.toBeNull();
        expect(model!.stages).toHaveLength(3);
        const publication = render(fixture, locale),
          first = publication.solution.steps[0];
        expect(publication.solution.steps).toHaveLength(3);
        expect(first.lines).toHaveLength(9);
        expect(publication.gaps).toEqual([]);
        const membership = fixture.proof.applications.find((app) => app.binding.kind === 'section.parallel-membership')!;
        if (membership.binding.kind !== 'section.parallel-membership') throw Error('Missing worksheet transport');
        const d = membership.binding,
          record = fixture.snapshot.planes[d.plane];
        if (!('triple' in record)) throw Error('Wrong worksheet cutting plane');
        const tex = (id: string) => escapeName(publication.rendered.names[id]),
          line = (ids: readonly string[]) => ids.map(tex).join('');
        const plane = `(${line(record.displayOrder ?? record.triple)})`;
        expect(first.lines.slice(0, 4)).toEqual([
          `${tex(d.through)}\\in ${plane}`,
          `${line(d.direction)}\\subset ${plane}`,
          `${line([d.through, d.point])}\\parallel ${line(d.direction)}`,
          `${tex(d.point)}\\in ${plane}`,
        ]);
        expect(first.lines[8]).toMatch(/^\\Sigma=/);
        if (fixture === fixtures.at(-2)) {
          expect(d.through).toBe('C1');
          expect(d.point).toBe('C');
        }
        const shape = fixture.proof.applications.find((app) => app.binding.kind === 'section.shape')!;
        const angle = shape.premises
          .map((ref) => fixture.proof.applications.find((app) => app.id === ref.app)!.outputs[ref.output])
          .find((claim) => claim.kind === 'orthogonal-directions');
        if (!angle || angle.kind !== 'orthogonal-directions') throw Error('Missing checked right angle');
        expect(publication.solution.steps[2].lines).toContain(`${line(angle.first)}\\perp ${line(angle.second)}`);
        expect(first.note).toContain(locale === 'ru' ? 'также лежит в ней' : 'also lies in it');
        expect(publication.solution.steps[1].note).not.toMatch(/остальные стороны|other sides|congruen/);
        for (const id of [d.point, d.through, ...d.direction])
          expect(
            first.cues.some((cue) =>
              cue.kind === 'point'
                ? vEq(cue.at, fixture.proof.points[id])
                : cue.kind === 'segment'
                  ? vEq(cue.from, fixture.proof.points[id]) || vEq(cue.to, fixture.proof.points[id])
                  : cue.kind === 'polygon' && cue.points.some((at) => vEq(at, fixture.proof.points[id])),
            ),
          ).toBe(true);
        if (fixture === fixtures.at(-1)) expect(publication.solution.answerTex).toBe('S = 70');
      }
  });

  it('declines a compact contour when its consumed transport or contained-carrier premises are missing or foreign', () => {
    const fixture = structuralSectionObservation();
    const membership = fixture.proof.applications.find((app) => app.binding.kind === 'section.parallel-membership')!;
    const direction = fixture.proof.applications.find((app) => app.id === membership.premises[2].app)!;
    const containment = fixture.proof.applications.find((app) => app.id === direction.premises[0].app)!;
    const mutations: ReplayedProof[] = [
      { ...fixture.proof, applications: fixture.proof.applications.filter((app) => app.id !== direction.id) },
      reidentifySectionProof(fixture.snapshot, fixture.proof, (app) =>
        app.id === membership.id ? { ...app, premises: app.premises.slice(0, 2) } : app,
      ),
      reidentifySectionProof(fixture.snapshot, fixture.proof, (app) => (app.id === direction.id ? { ...app, premises: [] } : app)),
      reidentifySectionProof(fixture.snapshot, fixture.proof, (app) =>
        app.id === containment.id
          ? {
              ...app,
              outputs: [
                {
                  kind: 'line-in-plane',
                  plane: membership.binding.kind === 'section.parallel-membership' ? membership.binding.plane : '',
                  line: ['A', 'B'],
                },
              ],
            }
          : app,
      ),
    ];
    for (const proof of mutations) expect(nativeSectionTeachingModel(fixture.snapshot, proof)).toBeNull();
  });

  it('retains genuine checked congruence with only the corresponding-hypotenuse conclusion in both languages', () => {
    const fixture = originalCongruenceWorksheet();
    for (const locale of ['ru', 'en'] as const) {
      const result = render(fixture, locale),
        lengths = result.solution.steps[1];
      expect(lengths.lines.some((line) => line.includes('\\cong'))).toBe(true);
      expect(lengths.note).toContain(locale === 'ru' ? 'соответствующие гипотенузы равны' : 'corresponding hypotenuses are equal');
      expect(lengths.note).not.toMatch(/остальные стороны|other sides/);
      expect(result.gaps).toEqual([]);
    }
  });
});
