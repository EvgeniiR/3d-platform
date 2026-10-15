import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { exactValue, lengthAnswer, radToPlain, vecToTex } from '../math/format';
import { cosDeg, parseExact } from '../math/parse';
import { RAD_ZERO, radAdd, radDiv, radFromInt, radMul, radSqrt } from '../math/rad';
import { rat } from '../math/rational';
import { v3, vCentroid, vDot, vEq, vLenSq, vMid, vSub } from '../math/vec3';
import { rootValue } from '../math/format';
import { SYMBOL_SCALE } from '../math/dimension';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { SchoolProof } from './schoolProof';
import { templateCoordinateSteps } from './templateCoordinates';
import { solve } from './solvers';
import { answerKey, NOTE_BUDGET, type Cue, type SolutionStep } from './types';
import { world } from './worlds.testSupport';

function evidence(id: string, params: Record<string, string>) {
  const w = world(id, params, []);
  const result = templateCoordinateSteps(w.input, w.points);
  expect(result.steps[0]?.id, w.label).toBe('coordinate-frame');
  for (const step of result.steps) {
    expect(step.cues.length, `${w.label}/${step.id}`).toBeGreaterThan(0);
    expect(step.note?.length ?? 0, `${w.label}/${step.id}`).toBeLessThanOrEqual(NOTE_BUDGET);
    for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true }), `${w.label}/${line}`).not.toThrow();
  }
  return { ...w, evidence: result, text: result.steps.flatMap((step) => step.lines).join('\n') };
}

describe('coordinate premises from selected mathematical givens', () => {
  const segmentWithLabel = (step: SolutionStep, label: string) => {
    const found = step.cues.find((cue): cue is Extract<Cue, { kind: 'segment' }> => cue.kind === 'segment' && cue.label === label);
    expect(found, `${step.id}: ${label}`).toBeDefined();
    return found!;
  };

  it('retains the native round-body prerequisites when extra bodies precede it', () => {
    for (const [id, params] of [
      ['cylinder', { r: '3', heightMode: 'axial-diagonal', axialDiagonal: '10' }],
      ['cone', { r: '3', heightMode: 'slant', slantHeight: '5' }],
      ['sphere', { radiusMode: 'diameter', diameter: '6' }],
    ] as [string, Record<string, string>][]) {
      const w = world(id, params, []),
        native = w.input.scene!.bodies[0];
      const original = templateCoordinateSteps(w.input, w.points);
      expect(original.steps.length).toBeGreaterThan(0);
      const scene = { ...w.input.scene!, bodies: [{ ...native, id: 'body-extra', radius: { kind: 'expr' as const, value: '9' } }, native] };
      const reordered = templateCoordinateSteps({ ...w.input, scene }, w.points);
      expect(reordered).toEqual(original);
    }
  });

  it('derives either parallelogram family from the named diagonal across all projection feet', () => {
    for (const id of ['parallelepiped', 'parallelogram-pyramid'])
      for (const diagonal of ['3', '5', '6']) {
        for (const factor of ['1', '1+√2'])
          for (const foot of ['A', 'B', 'C', 'D', 'mid-AB', 'mid-AD', 'mid-BC', 'mid-CD', 'center']) {
            const params = {
              baseMode: 'diagonal',
              a: `4*(${factor})`,
              b: `3*(${factor})`,
              baseDiagonal: `${diagonal}*(${factor})`,
              h: `5*(${factor})`,
              foot,
              angle: 'invalid inactive angle',
            };
            const w = evidence(id, params);
            expect(w.text).toContain('u=\\dfrac{AC^2-\\ell^2-b^2}{2\\ell}');
            expect(w.text).not.toContain('invalid');
            expect(w.text).not.toContain('cos');
            const step = w.evidence.steps.find((step) => step.id === 'coordinate-base')!;
            const chord = segmentWithLabel(step, 'AC');
            expect(vEq(chord.from, w.points[0].position) && vEq(chord.to, w.points[2].position)).toBe(true);
            expect(vLenSq(vSub(chord.to, chord.from))).toEqual(parseExact(`(${diagonal}*(${factor}))^2`));
            expect(
              step.cues.some(
                (cue) =>
                  cue.kind === 'polygon' &&
                  cue.points.length === 3 &&
                  [0, 1, 2].every((index) => cue.points.some((point) => vEq(point, w.points[index].position))),
              ),
            ).toBe(true);
            const unit = world(id, { ...params, a: '4', b: '3', baseDiagonal: diagonal, h: '5' }, []);
            const slant = radMul(rootValue(vLenSq(unit.points[4].position)).exact!, parseExact(factor));
            const inverse = evidence(id, { ...params, verticalMode: 'lateral-edge', l: radToPlain(slant!), h: '999' });
            expect(inverse.text).toContain('h^2=L^2-\\rho^2');
            expect(inverse.text).not.toContain('999');
          }
      }
  });

  it('uses the live diagonal name in coordinate, angle and median derivations', () => {
    const w = world(
      'parallelepiped',
      { baseMode: 'diagonal', a: '4', b: '3', baseDiagonal: '5', verticalMode: 'lateral-edge', l: '√173/2', foot: 'mid-BC' },
      [],
    );
    const names = ['P', 'Q', 'R', 'T', 'U', 'V', 'W', 'X'];
    const points = w.points.map((point, index) => ({ ...point, name: names[index] }));
    const scene = {
      ...w.input.scene!,
      points: w.input.scene!.points.map((point) => ({ ...point, name: points.find((candidate) => candidate.id === point.id)!.name })),
    };
    const input = { ...w.input, scene, allPoints: points, slots: { tetra: [points[0], points[2], points[5], points[7]] } };
    const coordinates = templateCoordinateSteps(input, points);
    const school = solve('tetrahedron-volume', { ...input, method: 'synthetic' });
    expect(school.ok, school.ok ? '' : school.error).toBe(true);
    if (!school.ok) return;
    const coordinateLines = coordinates.steps.flatMap((step) => step.lines).join(' ');
    const schoolLines = school.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(coordinateLines).toContain('u=\\dfrac{PR^2-\\ell^2-b^2}{2\\ell}');
    expect(schoolLines).toContain('\\cos\\varphi=\\dfrac{PR^2-\\ell^2-b^2}{2\\ell b}');
    expect(schoolLines).toContain('\\rho^2=\\dfrac{2\\ell^2+2PR^2-b^2}{4}');
    for (const steps of [coordinates.steps, school.solution.steps]) {
      expect(steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\bd(?:=|\^)/);
      expect(
        steps.some((step) =>
          step.cues.some(
            (cue) => cue.kind === 'segment' && cue.label === 'PR' && vEq(cue.from, points[0].position) && vEq(cue.to, points[2].position),
          ),
        ),
      ).toBe(true);
      for (const step of steps)
        for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
  });

  it('shows the exact face and body diagonals used to recover cube and box edges', () => {
    for (const definition of ['face-diagonal', 'space-diagonal']) {
      const w = evidence('cube', { definition, faceDiagonal: '3√2', spaceDiagonal: '3√3' });
      const step = w.evidence.steps.find((candidate) => candidate.id === 'template-given-side')!;
      const target = w.points[definition === 'face-diagonal' ? 2 : 6].position;
      expect(step.cues.some((cue) => cue.kind === 'segment' && vEq(cue.from, w.points[0].position) && vEq(cue.to, target))).toBe(true);
      expect(step.cues.some((cue) => cue.kind === 'polygon' && cue.points.some((point) => vEq(point, target)))).toBe(true);
      const edges = step.cues.filter((cue): cue is Extract<Cue, { kind: 'segment' }> => cue.kind === 'segment' && cue.label === 'ℓ');
      expect(edges.length).toBeGreaterThanOrEqual(2);
      for (const edge of edges) expect(vLenSq(vSub(edge.to, edge.from))).toEqual(parseExact('9'));
    }
    const w = evidence('box', { definition: 'face-diagonals', baseDiagonal: '5', faceDiagonalAB: '√41', faceDiagonalAD: '√34' });
    const step = w.evidence.steps.find((candidate) => candidate.id === 'template-given-side')!;
    for (const [label, square] of [
      ['p', '25'],
      ['q', '41'],
      ['r', '34'],
    ]) {
      const diagonal = segmentWithLabel(step, label);
      expect(vLenSq(vSub(diagonal.to, diagonal.from))).toEqual(parseExact(square));
      expect(
        step.cues.some(
          (cue) =>
            cue.kind === 'polygon' &&
            cue.points.some((point) => vEq(point, diagonal.from)) &&
            cue.points.some((point) => vEq(point, diagonal.to)),
        ),
      ).toBe(true);
    }
  });

  it('shows the exact radius and bisected-side triangle for each regular-base derivation', () => {
    for (const n of ['3', '4', '6', '8', '12'])
      for (const origin of ['vertex', 'center'])
        for (const mode of ['circumradius', 'inradius']) {
          if (n === '8' && mode === 'circumradius') continue;
          const w = evidence('prism', { n, origin, baseMeasure: mode, baseCircumradius: '2', baseInradius: '2', h: '4' });
          const step = w.evidence.steps.find((candidate) => candidate.id === 'template-given-base-side')!;
          const center = vCentroid(w.points.slice(0, Number(n)).map((point) => point.position));
          const midpoint = vMid(w.points[0].position, w.points[1].position);
          const radius = segmentWithLabel(step, mode === 'circumradius' ? 'R' : 'r');
          expect(vEq(radius.from, center)).toBe(true);
          expect(vLenSq(vSub(radius.to, radius.from))).toEqual(parseExact('4'));
          expect(step.cues.some((cue) => cue.kind === 'angle' && vEq(cue.at, center))).toBe(true);
          expect(vDot(vSub(center, midpoint), vSub(w.points[1].position, w.points[0].position))).toEqual(RAD_ZERO);
        }
  });

  it('shows the right triangle of height, projection and slant without naming auxiliary points', () => {
    for (const n of ['3', '4', '6', '8', '12'])
      for (const origin of ['vertex', 'center'])
        for (const edge of [false, true]) {
          // Inverse Pythagorean data L±h gives an exact family even when R itself
          // is outside the radical field, as for an octagonal base.
          const direct = world('pyramid', { n, origin, a: '1', h: '1' }, []);
          const base = direct.points.slice(0, Number(n)).map((point) => point.position),
            center = vCentroid(base);
          const projection = edge ? base[0] : vMid(base[0], base[1]);
          const projectionSq = vLenSq(vSub(projection, center));
          const slant = radDiv(radAdd(parseExact('8'), radDiv(projectionSq, parseExact('8'))!), radFromInt(2))!;
          const w = evidence('pyramid', {
            n,
            origin,
            a: '1',
            heightMode: edge ? 'lateral-edge' : 'apothem',
            [edge ? 'lateralEdge' : 'apothem']: radToPlain(slant),
          });
          const step = w.evidence.steps.find((candidate) => candidate.id === 'template-given-height')!;
          const height = segmentWithLabel(step, 'h'),
            foot = segmentWithLabel(step, edge ? 'R' : 'r'),
            hypotenuse = segmentWithLabel(step, edge ? 'L' : 'm');
          expect(vEq(height.from, center)).toBe(true);
          expect(vEq(height.to, w.points.at(-1)!.position)).toBe(true);
          expect(vEq(foot.from, center) && vEq(foot.to, projection)).toBe(true);
          expect(vEq(hypotenuse.from, projection) && vEq(hypotenuse.to, height.to)).toBe(true);
          expect(vDot(vSub(height.to, height.from), vSub(foot.to, foot.from))).toEqual(RAD_ZERO);
          expect(vLenSq(vSub(hypotenuse.to, hypotenuse.from))).toEqual(radAdd(vLenSq(vSub(height.to, height.from)), projectionSq));
          expect(
            step.cues.some(
              (cue) =>
                cue.kind === 'polygon' &&
                cue.points.length === 3 &&
                [center, projection, height.to].every((point) => cue.points.some((candidate) => vEq(candidate, point))),
            ),
          ).toBe(true);
          for (const cue of step.cues)
            if (cue.kind === 'point' && cue.label)
              expect(w.points.some((point) => point.name === cue.label && vEq(point.position, cue.at))).toBe(true);
          if (n === '8' && edge) expect(radSqrt(projectionSq)).toBeNull();
          const radiusStep = w.evidence.steps.find((candidate) => candidate.id === 'template-given-base-radii')!;
          expect(w.evidence.steps.indexOf(radiusStep)).toBeLessThan(w.evidence.steps.indexOf(step));
          const baseTriangle = [center, base[0], base[1]];
          expect(
            radiusStep.cues.some(
              (cue) => cue.kind === 'polygon' && baseTriangle.every((point) => cue.points.some((candidate) => vEq(candidate, point))),
            ),
          ).toBe(true);
          const central = radiusStep.cues.find(
            (cue): cue is Extract<Cue, { kind: 'angle' }> => cue.kind === 'angle' && cue.label === `${360 / Number(n)}°`,
          )!;
          expect(central).toBeDefined();
          expect(vDot(vSub(central.toward1, central.at), vSub(central.toward2, central.at))).toEqual(
            radMul(vLenSq(vSub(base[0], center)), cosDeg(rat(BigInt(360 / Number(n))))),
          );
          for (const cue of [...radiusStep.cues, ...step.cues])
            if (cue.kind === 'angle' && !cue.label) {
              expect(vDot(vSub(cue.toward1, cue.at), vSub(cue.toward2, cue.at))).toEqual(RAD_ZERO);
              expect(vEq(cue.at, cue.toward1) || vEq(cue.at, cue.toward2)).toBe(false);
            }
        }
  });

  it('shows exact general-body lateral-edge triangles, including coincident projection feet', () => {
    for (const id of ['general-prism', 'general-triangular-pyramid', 'general-tetrahedron'])
      for (const foot of ['A', 'B', 'C', 'mid-AB', 'mid-AC', 'mid-BC', 'centroid', 'circumcenter', 'incenter', 'orthocenter']) {
        const params = { baseMode: 'sss', a: '3', b: '4', c: '5', h: '5', foot };
        const direct = world(id, params, []),
          apex = direct.points[3].position;
        const length = rootValue(vLenSq(apex)).exact!;
        const w = evidence(id, { ...params, verticalMode: 'lateral-edge', l: radToPlain(length) });
        const step = w.evidence.steps.find((candidate) => candidate.id === 'coordinate-height')!;
        const projection = v3(apex.x, apex.y, RAD_ZERO);
        if (vEq(projection, w.points[0].position)) {
          const coincident = segmentWithLabel(step, 'h = L');
          expect(vEq(coincident.from, projection) && vEq(coincident.to, apex)).toBe(true);
          expect(step.cues.some((cue) => cue.kind === 'polygon')).toBe(false);
        } else {
          const height = segmentWithLabel(step, 'h'),
            slant = segmentWithLabel(step, 'L'),
            rho = segmentWithLabel(step, 'ρ');
          expect(vEq(height.from, projection) && vEq(height.to, apex)).toBe(true);
          expect(vEq(slant.from, w.points[0].position) && vEq(slant.to, apex)).toBe(true);
          expect(vEq(rho.from, w.points[0].position) && vEq(rho.to, projection)).toBe(true);
          expect(vLenSq(vSub(slant.to, slant.from))).toEqual(radAdd(vLenSq(vSub(height.to, height.from)), vLenSq(vSub(rho.to, rho.from))));
          expect(step.cues.some((cue) => cue.kind === 'angle' && !cue.label && vEq(cue.at, projection))).toBe(true);
        }
      }
  });

  it('draws the given edges of each six-edge tetrahedron at their actual endpoints', () => {
    for (const factor of ['1', '2', '1+√2']) {
      const w = evidence('general-tetrahedron', {
        baseMode: 'six-edges',
        a: `3*(${factor})`,
        b: `4*(${factor})`,
        c: `5*(${factor})`,
        d: `5*(${factor})`,
        e: `√34*(${factor})`,
        f: `√41*(${factor})`,
      });
      const base = w.evidence.steps.find((candidate) => candidate.id === 'coordinate-base')!;
      const upper = w.evidence.steps.find((candidate) => candidate.id === 'coordinate-height')!;
      for (const label of ['ℓ', 'b', 'c']) expect(segmentWithLabel(base, label)).toBeDefined();
      for (let index = 0; index < 3; index++)
        expect(
          upper.cues.some((cue) => cue.kind === 'segment' && vEq(cue.from, w.points[index].position) && vEq(cue.to, w.points[3].position)),
        ).toBe(true);
    }
  });

  it('shows the trapezoid base right triangle for every inverse-given mode and angle', () => {
    const definitions: Record<string, string>[] = [
      { baseGiven: 'leg', l: '√13' },
      ...['30', '45', '60'].map((baseAngle) => ({ baseGiven: 'angle', baseAngle })),
    ];
    for (const definition of definitions)
      for (const [a, b] of [
        ['6', '2'],
        ['3', '2'],
      ]) {
        const w = evidence('trapezoid-prism', { a, b, h: '4', ...definition });
        const step = w.evidence.steps.find((candidate) => candidate.id === 'coordinate-base')!;
        const height = segmentWithLabel(step, 'k'),
          offset = segmentWithLabel(step, 't');
        expect(vEq(height.from, offset.to)).toBe(true);
        expect(vEq(height.to, w.points[3].position) && vEq(offset.from, w.points[0].position)).toBe(true);
        expect(vDot(vSub(height.to, height.from), vSub(offset.to, offset.from))).toEqual(RAD_ZERO);
        expect(
          step.cues.some(
            (cue) =>
              cue.kind === 'polygon' &&
              [height.from, height.to, offset.from].every((point) => cue.points.some((candidate) => vEq(candidate, point))),
          ),
        ).toBe(true);
        if (definition.baseGiven === 'leg')
          expect(vLenSq(vSub(segmentWithLabel(step, 'L').to, w.points[0].position))).toEqual(parseExact('13'));
        else expect(step.cues.some((cue) => cue.kind === 'angle' && cue.label === 'α' && vEq(cue.at, w.points[0].position))).toBe(true);
      }
  });

  it('keeps teacher-authored O and M labels at their own positions in every new proof cue', () => {
    for (const [id, params] of [
      ['pyramid', { n: '4', a: '6', heightMode: 'apothem', apothem: '5' }],
      ['general-tetrahedron', { baseMode: 'sss', a: '3', b: '4', c: '5', verticalMode: 'lateral-edge', l: '√29', foot: 'B' }],
      ['trapezoid-prism', { a: '6', b: '2', baseGiven: 'leg', l: '√13', h: '4' }],
    ] as [string, Record<string, string>][]) {
      const w = world(id, params, [
        { name: 'O', a: 'A', b: 'B' },
        { name: 'M', a: 'B', b: 'C' },
      ]);
      const steps = templateCoordinateSteps(w.input, w.points).steps;
      for (const step of steps)
        for (const cue of step.cues)
          if (cue.kind === 'point' && (cue.label === 'O' || cue.label === 'M')) {
            const authored = w.points.find((point) => point.name === cue.label)!;
            expect(vEq(cue.at, authored.position), `${id}/${step.id}/${cue.label}`).toBe(true);
          }
    }
  });

  it('derives cube and box edges from every diagonal definition without reading stale edges', () => {
    const cases: [string, Record<string, string>, string][] = [
      ['cube', { definition: 'face-diagonal', faceDiagonal: '6√2', a: '999' }, '\\ell=\\dfrac{d_{\\mathrm{face}}}{\\sqrt{2}}=6'],
      ['cube', { definition: 'space-diagonal', spaceDiagonal: '6√3', a: '999' }, '\\ell=\\dfrac{d_{\\mathrm{space}}}{\\sqrt{3}}=6'],
      ['box', { definition: 'space-diagonal', a: '3', b: '2', c: '999', spaceDiagonal: '√29' }, 'c^2=d_{\\mathrm{space}}^2-\\ell^2-b^2=16'],
      [
        'box',
        { definition: 'face-diagonals', a: '999', b: '999', c: '999', baseDiagonal: '√13', faceDiagonalAB: '5', faceDiagonalAD: '2√5' },
        '\\ell^2=\\dfrac{p^2+q^2-r^2}{2}=9',
      ],
    ];
    for (const [id, params, expected] of cases) {
      const w = evidence(id, params);
      expect(w.text).toContain(expected);
      expect(w.text).not.toContain('999');
      expect(w.evidence.steps.findIndex((step) => step.id === 'template-given-side')).toBeLessThan(
        w.evidence.steps.findIndex((step) => step.id === 'coordinate-box'),
      );
      const proof = new SchoolProof(w.input.scene, w.points);
      for (let i = 0; i < w.points.length; i++)
        for (let j = i + 1; j < w.points.length; j++) {
          const fact = proof.length(w.points[i], w.points[j]);
          expect(fact.sq).toEqual(vLenSq(vSub(w.points[i].position, w.points[j].position)));
          expect(fact.steps.some((step) => step.id === 'template-given-side')).toBe(true);
          expect(fact.steps.map((step) => step.note).join(' ')).not.toContain('равны заданному ребру');
        }
    }
  });

  it('derives regular-base sides from each radius before the vertex coordinates', () => {
    for (const id of ['prism', 'pyramid'])
      for (const n of ['3', '4', '6', '12'])
        for (const baseMeasure of ['circumradius', 'inradius']) {
          const w = evidence(id, { n, baseMeasure, baseCircumradius: '2', baseInradius: '2', a: '999', h: '4' });
          expect(w.text).not.toContain('999');
          const side = w.evidence.steps.findIndex((step) => step.id === 'template-given-base-side');
          expect(side).toBeGreaterThan(0);
          expect(side).toBeLessThan(w.evidence.steps.findIndex((step) => step.id === 'coordinate-base'));
          const proof = new SchoolProof(w.input.scene, w.points);
          expect(proof.length(w.points[0], w.points[1]).steps.some((step) => step.id === 'template-given-base-side')).toBe(true);
        }
  });

  it('derives regular-pyramid height from lateral edges, apothems and each inclination', () => {
    const cases: Record<string, string>[] = [
      { heightMode: 'lateral-edge', lateralEdge: '√34' },
      { heightMode: 'apothem', apothem: '5' },
      ...['15', '30', '45', '60', '75'].flatMap((angle): Record<string, string>[] => [
        { heightMode: 'edge-inclination', edgeInclination: angle },
        { heightMode: 'face-inclination', faceInclination: angle },
      ]),
    ];
    for (const params of cases)
      for (const origin of ['vertex', 'center']) {
        const w = evidence('pyramid', { n: '4', a: '6', h: '999', origin, ...params });
        expect(w.text).not.toContain('999');
        const height = w.evidence.steps.findIndex((step) => step.id === 'template-given-height');
        expect(height).toBeGreaterThan(0);
        expect(height).toBeLessThan(w.evidence.steps.findIndex((step) => step.id === 'coordinate-height'));
        const proof = new SchoolProof(w.input.scene, w.points);
        expect(proof.length(w.points[0], w.points.at(-1)!).steps.some((step) => step.id === 'template-given-height')).toBe(true);
      }
  });

  it('derives SSS bases and lateral heights across every projection choice', () => {
    for (const id of ['general-prism', 'general-triangular-pyramid', 'general-tetrahedron'])
      for (const size of [1, 2, 5]) {
        for (const foot of ['A', 'B', 'C', 'mid-AB', 'mid-AC', 'mid-BC', 'centroid', 'circumcenter', 'incenter', 'orthocenter']) {
          const params = { baseMode: 'sss', a: String(3 * size), b: String(4 * size), c: String(5 * size), h: String(5 * size), foot };
          const direct = world(id, params, []),
            apex = direct.points[3].position;
          const length = rootValue(radAdd(radMul(apex.z, apex.z), radAdd(radMul(apex.x, apex.x), radMul(apex.y, apex.y)))).exact!;
          expect(length).toBeDefined();
          const w = evidence(id, {
            ...params,
            verticalMode: 'lateral-edge',
            l: radToPlain(length),
            h: '999',
            angle: 'invalid inactive choice',
          });
          expect(w.text).toContain('u=\\dfrac{\\ell^2+b^2-c^2}{2\\ell}');
          expect(w.text).toContain('h^2=L^2-\\rho^2');
          expect(w.text).not.toContain('999');
          expect(w.text).not.toContain('invalid');
          expect(w.evidence.steps.find((step) => step.id === 'coordinate-height')!.lines.at(-1)).toContain(
            vecToTex(w.points.at(-1)!.position),
          );
        }
      }
  });

  it('reconstructs six-edge tetrahedra across a common scale while ignoring inactive projection data', () => {
    for (const factor of ['1', '2', '1+√2']) {
      const w = evidence('general-tetrahedron', {
        baseMode: 'six-edges',
        a: `3*(${factor})`,
        b: `4*(${factor})`,
        c: `5*(${factor})`,
        d: `5*(${factor})`,
        e: `√34*(${factor})`,
        f: `√41*(${factor})`,
        h: '999',
        angle: 'invalid',
        foot: 'invalid',
      });
      expect(w.text).toContain('p=\\dfrac{\\ell^2+L_A^2-L_B^2}{2\\ell}');
      expect(w.text).toContain('q=\\dfrac{b^2+L_A^2-L_C^2-2up}{2v}');
      expect(w.text).not.toContain('999');
      expect(w.text).not.toContain('invalid');
      expect(w.evidence.derivedIds.size).toBe(4);
    }
  });

  it('keeps normalized side symbols distinct from the common positive scale', () => {
    const cases: [string, Record<string, string>][] = [
      ['box', { definition: 'space-diagonal', a: '3', b: '2', spaceDiagonal: '√29' }],
      ['box', { definition: 'face-diagonals', baseDiagonal: '√13', faceDiagonalAB: '5', faceDiagonalAD: '2√5' }],
      ['trapezoid-prism', { a: '6', b: '2', baseGiven: 'leg', l: '√13', h: '4' }],
      ['general-prism', { baseMode: 'sss', a: '3', b: '4', c: '5', h: '4' }],
    ];
    for (const [id, params] of cases) {
      const w = world(id, params, []);
      const steps = templateCoordinateSteps({ ...w.input, scale: SYMBOL_SCALE }, w.points).steps;
      // The normalized dimensions are numbers; a is reserved for the common
      // positive physical scale that the solution restores at its boundary.
      expect(steps.flatMap((step) => step.lines).join(' '), id).not.toMatch(/(?<![A-Za-z\\])a(?![A-Za-z])/);
    }
  });
});

describe('similarity proofs with alternate givens', () => {
  function alternate(id: string, params: Record<string, string>): LibraryTask {
    const original = LIBRARY.find((task) => task.id === id)!;
    return { ...original, template: { ...original.template, params: { ...original.template.params, ...params } } };
  }
  function compare(task: LibraryTask) {
    const { input } = libraryInput(task);
    const synthetic = solve(task.kind, { ...input, method: 'synthetic' });
    const coordinate = solve(task.kind, { ...input, method: 'coordinate' });
    expect(synthetic.ok, synthetic.ok ? '' : synthetic.error).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (!synthetic.ok || !coordinate.ok) throw Error('Expected two solutions');
    expect(answerKey(synthetic.solution)).toBe(answerKey(coordinate.solution));
    for (const step of synthetic.solution.steps) expect(step.note?.length ?? 0).toBeLessThanOrEqual(NOTE_BUDGET);
    return synthetic.solution;
  }
  it('uses Heron for an SSS prism base without treating a hidden angle as given', () => {
    for (const a of ['3', '6']) {
      const solution = compare(
        alternate('supplement1-prism-face-centres-triangle', {
          baseMode: 'sss',
          a,
          b: a === '3' ? '4' : '8',
          c: a === '3' ? '5' : '10',
          angle: 'invalid',
        }),
      );
      expect(solution.steps.flatMap((step) => step.lines).join(' ')).toContain('\\sqrt{s(s-\\ell)(s-b)(s-c)}');
      expect(solution.steps.map((step) => step.note).join(' ')).not.toContain('заданный угол');
    }
  });
  it('derives height from a lateral edge before the similarity volume formula', () => {
    for (const foot of ['A', 'B', 'C', 'mid-AB', 'mid-AC', 'mid-BC', 'centroid', 'circumcenter', 'incenter', 'orthocenter']) {
      const direct = world('general-tetrahedron', { baseMode: 'sss', a: '3', b: '4', c: '5', h: '5', foot }, []);
      const p = direct.points[3].position;
      const l = rootValue(vLenSq(p)).exact!;
      const solution = compare(
        alternate('supplement1-tetrahedron-face-centres-volume', {
          baseMode: 'sss',
          a: '3',
          b: '4',
          c: '5',
          verticalMode: 'lateral-edge',
          l: radToPlain(l),
          h: '999',
          angle: 'invalid',
          foot,
        }),
      );
      const lines = solution.steps.flatMap((step) => step.lines).join(' ');
      expect(lines).toContain('h^2=L^2-\\rho^2');
      expect(lines).not.toContain('999');
      expect(solution.steps.map((step) => step.note).join(' ')).not.toContain('высота из вершины D задана');
    }
  });
  it('keeps renamed vertices in every lateral-height projection explanation', () => {
    for (const foot of ['B', 'mid-BC', 'centroid', 'incenter', 'orthocenter'])
      for (const name of ['X', 'Alpha']) {
        const direct = world('general-tetrahedron', { baseMode: 'sss', a: '3', b: '4', c: '5', h: '5', foot }, []);
        const l = rootValue(vLenSq(direct.points[3].position)).exact!;
        const task = alternate('supplement1-tetrahedron-face-centres-volume', {
          baseMode: 'sss',
          a: '3',
          b: '4',
          c: '5',
          verticalMode: 'lateral-edge',
          l: radToPlain(l),
          foot,
        });
        const { input } = libraryInput(task);
        const rename = <T extends { id: string; name: string }>(point: T): T => (point.id === 'A' ? { ...point, name } : point);
        const result = solve(task.kind, {
          ...input,
          method: 'synthetic',
          scene: { ...input.scene!, points: input.scene!.points.map(rename) },
          allPoints: input.allPoints!.map(rename),
          slots: Object.fromEntries(Object.entries(input.slots).map(([key, points]) => [key, points.map(rename)])),
          planeNames: undefined,
        });
        expect(result.ok, result.ok ? '' : result.error).toBe(true);
        if (!result.ok) continue;
        const height = result.solution.steps.find((step) => step.title === 'Высота по боковому ребру')!;
        expect(height.note, foot).toContain(name);
        expect(height.note, foot).not.toMatch(/\bA\b/);
      }
  });
  it('derives every parallelogram projection before the similarity volume formula', () => {
    for (const foot of ['A', 'B', 'C', 'D', 'mid-AB', 'mid-AD', 'mid-BC', 'mid-CD', 'center']) {
      const direct = world('parallelepiped', { a: '3', b: '4', angle: '90', h: '5', foot }, []);
      const l = rootValue(vLenSq(direct.points[4].position)).exact!;
      const solution = compare(
        alternate('supplement1-parallelepiped-tetrahedron-volume', {
          a: '3',
          b: '4',
          angle: '90',
          verticalMode: 'lateral-edge',
          l: radToPlain(l),
          h: '999',
          foot,
        }),
      );
      expect(solution.steps.flatMap((step) => step.lines).join(' ')).toContain('h^2=L^2-\\rho^2');
      expect(solution.steps.map((step) => step.note).join(' ')).not.toContain('высота задана условием');
    }
  });
  it('proves the parallelepiped angle and every projection from its given diagonal', () => {
    const answers: Record<string, string> = { '3': '20*√5/3', '5': '20', '6': '5*√455/6' };
    const wideScale = '1+√2+√3+√5+√7+√11';
    for (const [diagonal, answer] of Object.entries(answers))
      for (const factor of ['1', '1+√2', wideScale]) {
        // One centre case checks cancellation beyond the general division limit;
        // the ordinary scales sweep every projection choice.
        const feet = factor === wideScale ? ['center'] : ['A', 'B', 'C', 'D', 'mid-AB', 'mid-AD', 'mid-BC', 'mid-CD', 'center'];
        for (const foot of feet) {
          const unit = world('parallelepiped', { baseMode: 'diagonal', a: '4', b: '3', baseDiagonal: diagonal, h: '5', foot }, []);
          const slant = radMul(rootValue(vLenSq(unit.points[4].position)).exact!, parseExact(factor));
          for (const verticalMode of ['height', 'lateral-edge']) {
            const task = alternate('supplement1-parallelepiped-tetrahedron-volume', {
              baseMode: 'diagonal',
              a: `4*(${factor})`,
              b: `3*(${factor})`,
              baseDiagonal: `${diagonal}*(${factor})`,
              verticalMode,
              h: verticalMode === 'height' ? `5*(${factor})` : '999',
              l: radToPlain(slant),
              foot,
              angle: 'invalid inactive angle',
            });
            const solution = compare(task);
            expect(solution.answerTex).toBe(`V = ${lengthAnswer(exactValue(parseExact(`(${answer})*(${factor})^3`)))}`);
            const lines = solution.steps.flatMap((step) => step.lines).join(' ');
            expect(lines).toContain('\\cos\\varphi=\\dfrac{AC^2-\\ell^2-b^2}{2\\ell b}');
            expect(lines).toContain('\\sin\\varphi=\\sqrt{1-\\cos^2\\varphi}');
            expect(lines).not.toMatch(/invalid|999|undefined/);
            const angle = solution.steps.findIndex((step) => step.lines.some((line) => line.includes('AC^2=\\ell^2+b^2+2\\ell b')));
            const area = solution.steps.findIndex((step) => step.lines.some((line) => line.startsWith('S_{')));
            expect(angle).toBeGreaterThanOrEqual(0);
            expect(angle).toBeLessThan(area);
            const base = solution.steps[area];
            expect(base.dependsOn).toContain(solution.steps[angle].id);
            for (const step of solution.steps)
              for (const dependency of step.dependsOn ?? []) {
                expect(solution.steps.findIndex((candidate) => candidate.id === dependency)).toBeLessThan(solution.steps.indexOf(step));
              }
          }
        }
      }
  });

  it('answers the six-edge centroid tetrahedron through a height found out of the edges and agrees with coordinates', () => {
    for (const edges of [
      { a: '3', b: '4', c: '5', d: '5', e: '√34', f: '√41' },
      { a: '7', b: '9', c: '8', d: '5', e: '6', f: '10' },
    ]) {
      const task = alternate('supplement1-tetrahedron-face-centres-volume', { baseMode: 'six-edges', ...edges });
      const solution = compare(task);
      expect(solution.steps.some((step) => step.title.startsWith('Подобие тетраэдров'))).toBe(true);
      expect(solution.steps.some((step) => step.title.startsWith('Объём тетраэдра'))).toBe(true);
    }
  });
});
