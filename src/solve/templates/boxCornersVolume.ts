/** The box less its four corner tetrahedra: the box volume, one corner's formula for each, and the subtraction. */
import { tr } from '../../i18n/messages';
import { rootValue, valueInContextTex } from '../../math/format';
import { radMul } from '../../math/rad';
import type { LineRef } from '../claim/types';
import type { AngleFragmentProfile, AngleTemplateFactory } from './angleTypes';
import { createMathNames } from './math';

export const boxCornersVolumeFormulaProfile: AngleFragmentProfile = (app) => (app.binding.kind === 'volume.box-corners' ? 7 : null);

export const createBoxCornersVolumeTemplate: AngleTemplateFactory = (snapshot, proof, math) => {
  if (proof.snapshot !== snapshot.id) throw new Error('Box volume fragment has a stale checked proof');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, { naming, title: initialTitle = '', onUse }) => {
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Box volume fragment application is outside its checked proof');
    if (app.binding.kind !== 'volume.box-corners') return null;
    const box = snapshot.figure;
    if (box?.kind !== 'box') throw new Error('Checked box volume requires a native box');
    const metrics = math.premises(app).slice(3);
    const output = math.neededOutputs(app).find((claim) => claim.kind === 'tetra-volume-sq');
    if (metrics.length !== 3 || metrics.some((claim) => claim.kind !== 'length-sq') || !output || output.kind !== 'tetra-volume-sq')
      throw new Error('Box volume fragment needs its three consumed edge metrics and volume');
    const names = createMathNames(naming, onUse),
      { line, plain } = names;
    const edgesChecked = metrics.flatMap((claim) => (claim.kind === 'length-sq' ? [claim] : []));
    const whole = radMul(radMul(edgesChecked[0].value, edgesChecked[1].value), edgesChecked[2].value);
    const factors = edgesChecked.map((claim) => rootValue(claim.value));
    const edges = edgesChecked.map((claim) => line(claim.segment));
    const tetra = app.binding.tetra;
    // A vertex outside the tetrahedron cuts a corner off the box: itself and its three neighbours.
    const vertices = [...box.bottom, ...box.top];
    const adjacent = (i: number, j: number) => (i < 4 === j < 4 ? ((i - j + 4) % 4) % 2 === 1 : i % 4 === j % 4);
    const corners = vertices
      .map((vertex, i) => ({ vertex, i }))
      .filter(({ vertex }) => !tetra.includes(vertex))
      .map(({ vertex, i }) => [vertex, ...vertices.filter((_, j) => j !== i && adjacent(i, j))]);
    const lines = [
      `V_0=${edges.join('\\cdot ')}=${factors.map((factor) => valueInContextTex(factor.tex, 'factor')).join('\\cdot ')}=${rootValue(whole).tex}`,
      ...corners.map(
        (corner) =>
          `V_{${corner.map((point) => names.tex(point)).join('')}}=\\dfrac13\\cdot\\dfrac12\\,${line([corner[0], corner[1]])}\\cdot ${line([corner[0], corner[2]])}\\cdot ${line([corner[0], corner[3]])}=\\dfrac16\\,V_0`,
      ),
      'V=V_0-4\\cdot\\dfrac{V_0}{6}=\\dfrac{V_0}{3}',
      `V=\\dfrac13\\cdot ${valueInContextTex(rootValue(whole).tex, 'factor')}=${rootValue(output.value).tex}`,
    ];
    const notes = [
      tr('Обозначим объём прямоугольного параллелепипеда V₀. Он равен произведению трёх рёбер, выходящих из одной вершины.'),
      tr(
        'Каждый угол отсекается плоскостью через три соседние вершины: основание — половина грани, высота — третье ребро. Эти четыре части не имеют общих внутренних точек; остаток — выбранный тетраэдр.',
      ),
    ];
    const segments = new Map<string, LineRef>();
    const retain = (edge: LineRef) => {
      edge.forEach(plain);
      segments.set([...edge].sort().join('\0'), edge);
    };
    for (let i = 0; i < 4; i++) {
      retain([box.bottom[i], box.bottom[(i + 1) % 4]]);
      retain([box.top[i], box.top[(i + 1) % 4]]);
      retain([box.bottom[i], box.top[i]]);
      for (let j = i + 1; j < 4; j++) retain([tetra[i], tetra[j]]);
    }
    return {
      title: initialTitle || tr('Четыре угловых тетраэдра'),
      lines,
      notes,
      segments: [...segments.values()],
      planes: [],
      uses: names.uses(),
    };
  };
};
