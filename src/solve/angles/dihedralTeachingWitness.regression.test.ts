import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { segmentLength } from '../../model/measures';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vDot, vEq, vSub } from '../../math/vec3';
import { radIsZero } from '../../math/rad';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { solve } from '../solvers';
import { schoolTheoremLabel } from '../claim/schoolProofNames';

afterEach(() => setAppLocale('ru'));
describe('a dihedral construction precedes arithmetic and owns its finite witnesses', () => {
  it.each(['ru', 'en'] as const)('identifies the transverse angle before measuring it in %s', (locale) => {
    setAppLocale(locale);
    const task = findLibraryTask('school-box-oblique-plane')!;
    const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    if (!result.ok) throw Error(result.error);
    const rows = result.solution.steps.flatMap((step) => step.lines);
    expect(rows.filter((line) => line.includes('\\operatorname{tg}'))).toEqual([
      '\\operatorname{tg}\\varphi=\\dfrac{CC_{1}}{BC}=\\dfrac{12}{4}=3',
    ]);
    const identification = rows.indexOf('\\varphi=\\angle(ABC,ABC_{1})=\\angle CBC_{1}');
    expect(identification).toBeGreaterThanOrEqual(0);
    expect(identification).toBeLessThan(rows.findIndex((row) => row.includes('\\operatorname{tg}')));
    const notes = result.solution.steps.map(({ note }) => note).join(' ');
    expect(notes).toContain(locale === 'ru' ? 'Плоскости пересекаются по AB' : 'The planes meet along AB');
    expect(notes).toContain(locale === 'ru' ? 'рёбрам BC и BB₁' : 'edges BC and BB₁');
    expect(result.solution.steps.some(({ cues }) => cues.some((cue) => cue.kind === 'segment' && cue.label === 'BB₁'))).toBe(true);
  });
  it.each(['ru', 'en'] as const)('uses the median to read the regular triangular pyramid angle in %s', (locale) => {
    setAppLocale(locale);
    const task = findLibraryTask('school-pyramid3-base-dihedral')!;
    const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.steps).toHaveLength(4);
    const rows = result.solution.steps.flatMap((step) => step.lines).join('\n');
    expect(rows).toContain('OH=\\dfrac{CH}{3}');
    expect(rows).toContain('SH\\perp AB');
    expect(rows).toContain('\\angle(C\\!-\\!AB\\!-\\!S)=\\angle SHC');
    const final = result.solution.steps.at(-1)!;
    expect(final.lines.filter((line) => line.includes('\\operatorname{tg}'))).toEqual([
      '\\operatorname{tg}\\varphi=\\dfrac{SO}{OH}=\\dfrac{6}{\\sqrt{3}}=2\\sqrt{3}',
    ]);
    expect(final.note).toContain(locale === 'ru' ? 'Лучи HC и HS' : 'Rays HC and HS');
    expect(rows).not.toContain('\\overline{OC}');
    expect(result.solution.answerTex).toContain('2\\sqrt{3}');
  });
  it.each(['ru', 'en'] as const)('computes the common altitude of congruent faces once in %s', (locale) => {
    setAppLocale(locale);
    const task = findLibraryTask('tetrahedron-dihedral')!;
    const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    if (!result.ok) throw Error(result.error);
    const [sides, cosine] = result.solution.steps;
    expect(result.solution.steps).toHaveLength(2);
    expect(sides.lines.filter((line) => line.includes('^2='))).toHaveLength(1);
    expect(sides.lines).toContain('CH\\perp AB');
    expect(sides.lines).toContain('DH\\perp AB');
    expect(sides.lines).toContain('DH=CH=2\\sqrt{3}');
    expect(sides.note).toContain(locale === 'ru' ? 'равны по трём сторонам' : 'congruent by SSS');
    expect(cosine.lines.filter((row) => row.startsWith('\\cos\\angle CHD='))).toEqual([
      '\\cos\\angle CHD=\\dfrac{CH^2+DH^2-CD^2}{2\\cdot CH\\cdot DH}',
      '\\cos\\angle CHD=\\dfrac{12+12-16}{2\\cdot 12}=\\dfrac{1}{3}',
    ]);
    expect(cosine.cues.some((cue) => cue.kind === 'segment' && cue.label === 'CD')).toBe(true);
    expect(result.diagnostics?.kind === 'semantic-proof' && result.diagnostics.derivation?.gaps).toEqual([]);
  });
  it.each([
    ['1/3', ['A', 'K']],
    ['2/3', ['K', 'A']],
  ] as const)('reads the same dihedral when the edge is named using a point at %s', (t, edge) => {
    const scene = templateScene('tetrahedron', { a: '4' });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } });
    const taskKind = 'dihedral-edge';
    const input = assembleSolveInput({ scene, taskKind, slots: { edge: [...edge], p1: ['C'], p2: ['D'] } });
    const result = solve(taskKind, { ...input, method: 'synthetic' });
    if (!result.ok) throw Error(result.error);
    const [heights, cosine] = result.solution.steps;
    expect(result.solution.steps).toHaveLength(2);
    expect(result.solution.steps.flatMap(({ defines }) => defines ?? [])).toEqual(['H']);
    expect(heights.lines.filter((line) => line.includes('^2='))).toHaveLength(1);
    expect(cosine.note).toContain('и AB совпадают');
    expect(result.solution.answerTex).toContain('\\operatorname{arccos}\\left(\\dfrac{1}{3}\\right)');
    expect(result.diagnostics?.kind === 'semantic-proof' && result.diagnostics.derivation?.gaps).toEqual([]);
  });
  it.each([
    ['ru', false, false],
    ['en', false, false],
    ['ru', true, false],
    ['en', true, false],
    ['ru', true, true],
    ['en', true, true],
  ] as const)('derives the signed cosine in %s with a varied figure %s and carrier %s', (locale, varied, replacedCarrier) => {
    setAppLocale(locale);
    const task = findLibraryTask('school-octahedron-obtuse-dihedral')!;
    const variant = () => {
      const scene = templateScene('octahedron', { a: '6' });
      const labels: Record<string, string> = { A: 'P', B: 'R', C: 'Q', S: 'X', S1: 'Y' };
      for (const point of scene.points) point.name = labels[point.id] ?? point.name;
      if (replacedCarrier) scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' } });
      return assembleSolveInput({
        scene,
        taskKind: task.kind,
        slots: { edge: ['A', replacedCarrier ? 'K' : 'B'], p1: ['S'], p2: ['S1'] },
      });
    };
    const input = varied ? variant() : libraryInput(task).input;
    const result = solve(task.kind, { ...input, method: 'synthetic' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.steps).toHaveLength(2);
    expect(result.solution.steps[0].title).toContain(
      `${locale === 'ru' ? 'Стороны треугольника' : 'Sides of triangle'} ${varied ? 'XHY' : 'SHS₁'}`,
    );
    const lines = result.solution.steps.flatMap((step) => step.lines).join('\n');
    const notes = result.solution.steps.map((step) => step.note).join(' ');
    expect(lines).toContain(varied ? '\\dfrac{27+27-72}{2\\cdot 27}=-\\dfrac{1}{3}' : '\\dfrac{12+12-32}{2\\cdot 12}=-\\dfrac{1}{3}');
    expect(lines).toContain(
      varied ? `\\angle(X\\!-\\!P${replacedCarrier ? 'K' : 'R'}\\!-\\!Y)=\\angle XHY` : '\\angle(S\\!-\\!AB\\!-\\!S_{1})=\\angle SHS_{1}',
    );
    expect(lines).not.toContain('\\cos^2');
    expect(lines).toContain(varied ? 'YH=XH=3\\sqrt{3}' : 'S_{1}H=SH=2\\sqrt{3}');
    expect(lines).not.toContain(varied ? '\\left(YH\\right)^2=' : '\\left(S_{1}H\\right)^2=');
    expect(notes).toContain(locale === 'ru' ? 'равны по трём сторонам' : 'congruent by SSS');
    const [heights, cosine] = result.solution.steps;
    const [axis, measuredDiagonal, baseDiagonal] = varied ? ['RD', 'XY', 'PQ'] : ['BD', 'SS₁', 'AC'];
    const square = varied ? 'XPYQ' : 'SAS₁C';
    expect(heights.note).toContain(square);
    expect(heights.note).toContain(locale === 'ru' ? `с центрами в концах ${axis}` : `centred at the ends of ${axis}`);
    expect(heights.note).toContain(locale === 'ru' ? 'Вписанный ромб — квадрат' : 'cyclic rhombus is a square');
    expect(heights.cues.some((cue) => cue.kind === 'polygon' && cue.label === square && cue.points.length === 4)).toBe(true);
    expect(heights.cues.some((cue) => cue.kind === 'segment' && cue.label === axis)).toBe(true);
    expect(heights.cues.some((cue) => cue.kind === 'segment' && cue.label === baseDiagonal)).toBe(true);
    expect(cosine.cues.some((cue) => cue.kind === 'segment' && cue.label === measuredDiagonal)).toBe(true);
    expect(lines).toContain(varied ? 'XY=PQ=PR\\sqrt{2}=6\\sqrt{2}' : 'SS_{1}=AC=AB\\sqrt{2}=4\\sqrt{2}');
    expect(result.diagnostics?.kind === 'semantic-proof' && result.diagnostics.derivation?.gaps).toEqual([]);
  });
  it.each([
    ['ru', 'school-pyramid4-base-dihedral'],
    ['en', 'school-pyramid4-base-dihedral'],
    ['ru', 'pyramid-dihedral-base'],
    ['en', 'pyramid-dihedral-base'],
  ] as const)(
    'shows the checked linear-angle triangle and its right angle in %s for %s',
    (locale, id) => {
      setAppLocale(locale);
      const task = findLibraryTask(id)!;
      const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
      expect(result.ok).toBe(true);
      if (!result.ok) throw Error(result.error);
      const steps = result.solution.steps;
      const final = steps.at(-1)!;
      const triangle = final.cues.find((cue) => cue.kind === 'polygon' && cue.points.length === 3);
      expect(triangle).toBeDefined();
      expect(
        final.cues
          .filter((cue) => cue.kind === 'angle')
          .some((cue) => cue.kind === 'angle' && radIsZero(vDot(vSub(cue.toward1, cue.at), vSub(cue.toward2, cue.at)))),
      ).toBe(true);
      const measured = final.cues.filter((cue) => cue.kind === 'segment' && cue.label?.includes(' = '));
      expect(measured.length).toBeGreaterThanOrEqual(2);
      if (triangle?.kind === 'polygon')
        for (const at of triangle.points) expect(final.cues.some((cue) => cue.kind === 'point' && vEq(cue.at, at))).toBe(true);
      for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
        const scaled = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic', scale });
        if (!scaled.ok) throw Error(scaled.error);
        const labels = scaled.solution.steps
          .flatMap((step) => step.cues)
          .filter((cue) => (cue.kind === 'segment' || cue.kind === 'vector') && cue.measurementName);
        expect(labels.length).toBeGreaterThan(0);
        for (const cue of labels)
          if (cue.kind === 'segment' || cue.kind === 'vector')
            expect(cue.label).toBe(`${cue.measurementName} = ${segmentLength(cue.from, cue.to, scale, 'exact')}`);
      }
      const text = steps.flatMap((step) => step.lines).join('\n');
      expect(text.indexOf('SH\\perp AB')).toBeGreaterThanOrEqual(0);
      // The reduction names both perpendicular rays before reading the tangent in the right triangle.
      expect(text.indexOf('SO\\perp HO')).toBeGreaterThanOrEqual(0);
      const tangent = text.indexOf('\\operatorname{tg}\\varphi=');
      expect(tangent).toBeGreaterThanOrEqual(0);
      expect(text.match(/\\operatorname\{tg\}/g)).toHaveLength(1);
      expect(text.indexOf('SH\\perp AB')).toBeLessThan(tangent);
      expect(text.indexOf('SO\\perp HO')).toBeLessThan(tangent);
      if (id === 'school-pyramid4-base-dihedral') {
        expect(text).toContain('OH=\\dfrac{AB}{2}=\\dfrac{6}{2}=3');
        const planes = final.cues.filter((cue) => cue.kind === 'plane');
        expect(planes.map(({ label }) => [...(label ?? '')].sort().join('')).sort()).toEqual(['ABC', 'ABS']);
      }
      if (id === 'pyramid-dihedral-base') {
        const notes = steps.map((step) => step.note).join(' ');
        expect(notes).toContain(locale === 'ru' ? 'H — середина отрезка AB' : 'H be the midpoint of the segment AB');
        expect(notes).toContain(locale === 'ru' ? 'Средняя линия OH треугольника ABD' : 'The midsegment OH in triangle ABD');
        expect(notes).toContain(locale === 'ru' ? 'O между B и D, причём B ∈ AB' : 'O lies between B and D, with B ∈ AB');
        expect(text).toContain('SO\\perp (ABD)');
        expect(final.cues.some((cue) => cue.kind === 'plane' && [...(cue.label ?? '')].sort().join('') === 'ABS')).toBe(true);
      }
      expect(final.note).toContain(locale === 'ru' ? 'линейный угол' : 'plane angle of the dihedral angle');
      expect(schoolTheoremLabel('angle.dihedral-half-plane')).not.toMatch(locale === 'ru' ? /построить/ : /construct/);
      if (locale === 'en') for (const step of steps) expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-яЁё]/);
    },
    30_000,
  );
});
