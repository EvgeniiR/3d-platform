/** Coordinate frames follow the template's construction, checked against the current scene. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex, valueInContextTex } from '../math/format';
import { parseExact } from '../math/parse';
import { RAD_ZERO, radNeg, radAdd, radMul, type Rad } from '../math/rad';
import { type V3, v3, vCentroid, vEq } from '../math/vec3';
import { TEMPLATES, resolveTemplateDimensions } from '../model/templates';
import { regularTemplateDimensionSteps } from './templateDimensionSteps';
import { roundDimensionEvidence } from './roundDimensions';
import { roundTemplateGivens } from '../model/roundBodyGivens';
import { resolveBodyGeometry } from '../model/bodies';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { figureFollowsTemplate } from '../model/scene';
import { coordinateSymbols } from './dimensions';
import { equalityChainTex } from './helpers';
import type { SolveInput } from './solvers';
import type { Cue, Pt, SolutionStep } from './types';

export interface TemplateCoordinateEvidence { steps: SolutionStep[]; derivedIds: ReadonlySet<string> }

export function templateCoordinateSteps(input: SolveInput, points: readonly Pt[]): TemplateCoordinateEvidence {
  const empty = (): TemplateCoordinateEvidence => ({ steps: [], derivedIds: new Set() });
  const state = input.scene?.template;
  const template = TEMPLATES.find(candidate => candidate.id === state?.id);
  if (!state || !template || !input.scene) return empty();
  // A changed hull withdraws the polyhedron's template givens. Round bodies certify
  // their own radius and axis independently of unrelated objects in the scene.
  if (!['cylinder', 'cone', 'sphere'].includes(state.id) && !figureFollowsTemplate(input.scene)) return empty();
  const raw = (key: string) => state.params[key] ?? template.params.find(parameter => parameter.key === key)?.default ?? '';
  const native = templateNativeSlots(template, input.scene);
  if (!native?.complete) return empty();
  const built = native.built;
  let dimensions: Record<string, Rad>;
  try {
    dimensions = resolveTemplateDimensions(state.id, state.params);
  } catch { return empty(); }
  const nativeIds = native.points.map(point => point!.id);
  const supplied = nativeIds.map(id => input.allPoints?.find(candidate => candidate.id === id));
  if (supplied.some((point, index) => !point || !vEq(point.position, built.points[index].position))) return empty();
  const vertices = supplied as Pt[];
  if (!points.some(point => vertices.some(vertex => vertex.id === point.id))) return empty();
  const symbols = coordinateSymbols(input.scale);
  const triple = `(${symbols.join(';')})`;
  const name = (index: number) => escapeName(vertices[index].name);
  const value = (key: string) => radToTex(dimensions[key] ?? parseExact(raw(key)));
  const dimensionSteps = regularTemplateDimensionSteps(state, vertices, dimensions);
  const cues = vertices.filter(vertex => points.some(point => point.id === vertex.id)).map(point => ({ kind: 'point' as const, at: point.position, label: displayName(point.name), color: 'aux' as const }));
  const segment = (from: V3, to: V3, label?: string, color: Cue['color'] = 'a'): Cue => ({ kind: 'segment', from, to, ...(label ? { label } : {}), color });
  const triangle = (first: V3, second: V3, third: V3): Cue => ({ kind: 'polygon', points: [first, second, third], color: 'aux', filled: true });
  const rightAngle = (at: V3, toward1: V3, toward2: V3): Cue => ({ kind: 'angle', at, toward1, toward2, color: 'aux' });
  const frame: SolutionStep = {
    id: 'coordinate-frame', title: tr('Система координат'),
    lines: ['\\vec e_x\\perp\\vec e_y,\\quad\\vec e_z\\perp Oxy', '|\\vec e_x|=|\\vec e_y|=|\\vec e_z|=1'],
    note: tr('Выбираем прямоугольную систему координат: Ox направлена вдоль первой стороны основания, Oy лежит в основании, Oz перпендикулярна ему и направлена к верхней вершине.'),
    cues,
  };
  if (state.id === 'cylinder' || state.id === 'cone' || state.id === 'sphere') {
    const body = native.bodies[0];
    if (!body || body.kind !== state.id) return empty();
    const verified = roundTemplateGivens(input.scene, body);
    if (!verified || (body.kind !== 'sphere' && !verified.heightMatches)) return empty();
    const geometry = resolveBodyGeometry(body, id => input.allPoints?.find(point => point.id === id)?.position ?? 'missing point');
    if (typeof geometry === 'string') return empty();
    // A sphere's radius premise survives a redefined centre, but the old native
    // point no longer justifies choosing the origin at that sphere's centre.
    if (body.kind === 'sphere' && (geometry.kind !== 'sphere'
      || body.center !== vertices[0].id || !vEq(geometry.center, vertices[0].position))) return empty();
    const evidence = roundDimensionEvidence(input.scene, body, geometry);
    if (evidence.error || evidence.warnings.length > 0) return empty();
    const lines = [`${name(0)}=(0;0;0)`];
    if (body.kind !== 'sphere') lines.push(`Oz\\uparrow\\uparrow ${name(0)}${name(1)}`, `h=${value('h')}`, `${name(1)}=(0;0;h)=${vecToTex(vertices[1].position)}`);
    return { steps: [...evidence.steps, { id: 'coordinate-round-axis', title: tr('Система координат для круглого тела'), lines,
      note: body.kind === 'sphere' ? tr('Начало координат выбираем в центре шара. Оси образуют прямоугольную систему координат.')
        : tr('Начало координат выбираем в центре основания; ось Oz направляем вдоль оси тела. Высота определяет третью координату второго конца оси.'), cues }],
    derivedIds: new Set(nativeIds) };
  }
  if (state.id === 'cube' || state.id === 'box') {
    frame.lines.push(`${name(0)}=(0;0;0)`, `Ox\\uparrow\\uparrow ${name(0)}${name(1)},\\quad Oy\\uparrow\\uparrow ${name(0)}${name(3)},\\quad Oz\\uparrow\\uparrow ${name(0)}${name(4)}`,
    );
    const coordinates: SolutionStep = { id: 'coordinate-box', title: tr('Координаты вершин'),
      lines: [`\\ell=${value('a')},\\quad b=${value(state.id === 'cube' ? 'a' : 'b')},\\quad c=${value(state.id === 'cube' ? 'a' : 'c')}`,
        `${triple}\\in\\{0,\\ell\\}\\times\\{0,b\\}\\times\\{0,c\\}`],
      note: tr('Каждая координата вершины прямоугольного параллелепипеда равна нулю или длине соответствующего ребра.'), cues };
    return { steps: [frame, ...dimensionSteps.sides, coordinates], derivedIds: new Set() };
  }
  if (state.id === 'prism' || state.id === 'pyramid' || state.id === 'tetrahedron') {
    const n = state.id === 'tetrahedron' ? 3 : Number(raw('n'));
    const base = vertices.slice(0, n);
    const center = vCentroid(base.map(point => point.position));
    const shifted = state.id !== 'tetrahedron' && raw('origin') === 'center';
    const offset = shifted ? { x: radNeg(base[0].position.x), y: radNeg(base[0].position.y), z: RAD_ZERO } : center;
    frame.lines.push(`${shifted ? '' : name(0)+'='}(0;0;0),\\quad Ox\\uparrow\\uparrow ${name(0)}${name(1)},\\quad ${symbols[2]}_{\\mathrm{base}}=0`);
    const baseStep: SolutionStep = {
      id: 'coordinate-base', title: tr('Направления сторон основания'),
      lines: [`\\ell=${value('a')},\\quad n=${n},\\quad\\theta=\\dfrac{360^\\circ}{n}=${360 / n}^\\circ`,
        equalityChainTex(['\\vec c', `\\left(\\dfrac{\\ell}{2};\\dfrac{\\ell}{2\\tan(${180 / n}^\\circ)};0\\right)`, vecToTex(offset)])],
      note: tr('Направление каждой следующей стороны поворачивается на внешний угол θ. Координаты вершины получаем, складывая проекции пройденных сторон. Вектор c ведёт из первой вершины к центру; его компоненты — половина стороны и апофема. При начале в центре вычитаем c.'),
      cues: base.map(point => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })),
    };
    const derivedBase: SolutionStep[] = base.filter(point => points.some(candidate => candidate.id === point.id)).map(point => {
      const index = base.indexOf(point);
      const xExpression = index === 0 ? '0' : index === 1 ? '\\ell' : `\\ell\\sum_{j=0}^{${index - 1}}\\cos(j\\theta)`;
      const yExpression = index < 2 ? '0' : `\\ell\\sum_{j=0}^{${index - 1}}\\sin(j\\theta)`;
      const component = (axis: 'x' | 'y', symbol: string, expression: string): string[] => {
        // The coordinate tuple already states a constant zero. Keep the actual
        // derivation, including a nonzero centre offset, instead of printing 0=0.
        if (!shifted && expression === '0') return [];
        return [shifted
          ? equalityChainTex([`${symbol}_{${escapeName(point.name)}}`, `${expression}-c_${axis}`, `${radToTex(radAdd(point.position[axis], offset[axis]))}-${valueInContextTex(offset[axis], 'factor')}`, radToTex(point.position[axis])])
          : `${symbol}_{${escapeName(point.name)}}=${expression}=${radToTex(point.position[axis])}`];
      };
      return { id: `coordinate-base-${point.id}`, title: tr('Точка {{0}}', [displayName(point.name)]),
        lines: [...component('x', symbols[0], xExpression), ...component('y', symbols[1], yExpression),
          `${escapeName(point.name)}=${vecToTex(point.position)}`],
        note: index === 0
          ? shifted ? tr('Первая вершина {{0}} находится на вектор −c от центра основания.', [displayName(point.name)])
            : tr('Первая вершина {{0}} — выбранное начало координат.', [displayName(point.name)])
          : index === 1
            ? shifted ? tr('Первая сторона направлена вдоль Ox; от её конца {{0}} вычитаем смещение начала в центр основания.', [displayName(point.name)])
              : tr('Первая сторона направлена вдоль Ox, поэтому у её конца {{0}} абсцисса равна ℓ, а две другие координаты нулевые.', [displayName(point.name)])
            : tr('От {{0}} до {{1}} пройдено сторон: {{2}}. Подставляем их направления jθ в суммы проекций{{3}}.', [displayName(base[0].name), displayName(point.name), index, shifted ? tr(' и вычитаем смещение c') : '']),
        cues: [{ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }],
      };
    });
    const upper = vertices.slice(n);
    const h = upper[0].position.z;
    const heightStep: SolutionStep = {
      id: 'coordinate-height', title: tr('Координаты верхних вершин'),
      lines: state.id === 'prism'
        ? [`h=${radToTex(h)}`, `${triple}_{\\mathrm{top}}=${triple}_{\\mathrm{base}}+(0;0;h)`]
        : [...(state.id === 'tetrahedron' ? ['R=\\dfrac{\\ell}{\\sqrt3}', 'h^2=\\ell^2-R^2=\\dfrac{2\\ell^2}{3}', `h=${radToTex(h)}`] : [`h=${radToTex(h)}`]), `${escapeName(upper[0].name)}=${shifted ? '(0;0;h)' : '\\vec c+(0;0;h)'}=${vecToTex(upper[0].position)}`],
      note: state.id === 'prism' ? tr('Боковые рёбра правильной призмы перпендикулярны основанию: у верхней вершины те же x и y, а z увеличивается на высоту.') : tr('Вершина проектируется в центр правильного основания — среднее координат его вершин. Высота задаёт третью координату; у правильного тетраэдра её находим по теореме Пифагора.'),
      cues: upper.map(point => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })),
    };
    const hasUpper = points.some(point => upper.some(vertex => vertex.id === point.id));
    return { steps: [frame, ...dimensionSteps.sides, baseStep, ...derivedBase, ...(hasUpper ? [...dimensionSteps.height, heightStep] : [])], derivedIds: new Set([...base.map(point => point.id), ...(hasUpper && state.id !== 'prism' ? upper.map(point => point.id) : [])]) };
  }
  if (['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'].includes(state.id)) {
    const parallelogram = state.id === 'parallelepiped' || state.id === 'parallelogram-pyramid';
    const sixEdges = state.id === 'general-tetrahedron' && raw('baseMode') === 'six-edges';
    const sss = sixEdges || (!parallelogram && raw('baseMode') === 'sss');
    const diagonal = parallelogram && raw('baseMode') === 'diagonal';
    const diagonalName = name(0) + name(2);
    const n = parallelogram ? 4 : 3;
    const base = vertices.slice(0, n), top = vertices.slice(n), last = name(n - 1);
    const u = base[n - 1].position.x, v = base[n - 1].position.y;
    frame.lines.push(`${name(0)}=(0;0;0),\\quad Ox\\uparrow\\uparrow ${name(0)}${name(1)},\\quad ${symbols[2]}_{\\mathrm{base}}=0`);
    const baseLines = [`\\ell=${value('a')},\\quad b=${value('b')}${sss ? `,\\quad c=${value('c')}` : diagonal ? `,\\quad ${diagonalName}=${value('baseDiagonal')}` : `,\\quad\\varphi=${raw('angle')}^\\circ`}`];
    baseLines.push(`${name(1)}=(\\ell;0;0)=${vecToTex(base[1].position)}`);
    if (sss) baseLines.push(
      `u^2+v^2=b^2,\\quad (u-\\ell)^2+v^2=c^2`,
      `u=\\dfrac{\\ell^2+b^2-c^2}{2\\ell}=${radToTex(u)}`, `v=\\sqrt{b^2-u^2}=${radToTex(v)}>0`,
    );
    else if (diagonal) baseLines.push(
      `u^2+v^2=b^2,\\quad ${diagonalName}^2=(u+\\ell)^2+v^2`,
      `u=\\dfrac{${diagonalName}^2-\\ell^2-b^2}{2\\ell}=${radToTex(u)}`, `v=\\sqrt{b^2-u^2}=${radToTex(v)}>0`,
    );
    else baseLines.push(`u=b\\cos\\varphi=${radToTex(u)},\\quad v=b\\sin\\varphi=${radToTex(v)}`);
    baseLines.push(`${last}=(u;v;0)=${vecToTex(base[n - 1].position)}`);
    if (parallelogram) baseLines.push(`${name(2)}=${name(1)}+${last}=${vecToTex(base[2].position)}`);
    const basePicture: Cue[] = [...cues, triangle(base[0].position, base[1].position, base[n - 1].position),
      segment(base[0].position, base[1].position, 'ℓ'), segment(base[0].position, base[n - 1].position, 'b', 'b')];
    if (sss) basePicture.push(segment(base[1].position, base[n - 1].position, 'c', 'result'));
    else if (diagonal) basePicture.push(
      { kind: 'polygon', points: base.map(point => point.position), color: 'aux' },
      triangle(base[0].position, base[1].position, base[2].position),
      segment(base[1].position, base[2].position, 'b', 'b'), segment(base[0].position, base[2].position, displayName(base[0].name) + displayName(base[2].name), 'result'),
    );
    else basePicture.push({ kind: 'angle', at: base[0].position, toward1: base[1].position, toward2: base[n - 1].position, color: 'result', label: 'φ' });
    const baseStep: SolutionStep = { id: 'coordinate-base', title: tr('Координаты основания'), lines: baseLines,
      note: diagonal ? tr('Квадраты длин стороны {{0}} и диагонали {{1}} дают два уравнения для координат {{2}}. Вычитаем их и выбираем положительную ординату. Вершину {{3}} получаем сложением векторов {{4}} и {{0}}.', [displayName(base[0].name) + displayName(base[3].name), displayName(base[0].name) + displayName(base[2].name), displayName(base[3].name), displayName(base[2].name), displayName(base[0].name) + displayName(base[1].name)])
        : sss ? tr('Расстояния до концов первой стороны дают два уравнения для координат третьей вершины. Вычитаем уравнения и выбираем положительную ординату, чтобы основание лежало по выбранную сторону Ox.')
        : tr('Проекции второй заданной стороны на Ox и Oy равны b cos φ и b sin φ. В параллелограмме четвёртую вершину получаем сложением векторов сторон.'), cues: basePicture };
    if (sixEdges) {
      const apex = top[0].position, heightSq = radMul(apex.z, apex.z);
      return { steps: [frame, baseStep, { id: 'coordinate-height', title: tr('Координаты вершины по трём рёбрам'),
        lines: [`L_A=${name(0)}${name(3)}=${value('d')},\\quad L_B=${name(1)}${name(3)}=${value('e')},\\quad L_C=${name(2)}${name(3)}=${value('f')}`,
          `p=\\dfrac{\\ell^2+L_A^2-L_B^2}{2\\ell}=${radToTex(apex.x)}`,
          `q=\\dfrac{b^2+L_A^2-L_C^2-2up}{2v}=${radToTex(apex.y)}`,
          `h^2=L_A^2-p^2-q^2=${radToTex(heightSq)},\\quad h=${radToTex(apex.z)}>0`,
          `${escapeName(top[0].name)}=(p;q;h)=${vecToTex(apex)}`],
        note: tr('Записываем квадраты расстояний от вершины до трёх вершин основания. Их разности дают p и q; затем находим положительную высоту h. Отражённый тетраэдр имеет те же шесть рёбер.'),
        cues: [...cues, ...base.map((point, index) => segment(point.position, apex, `${displayName(point.name)}${displayName(top[0].name)}`, index === 0 ? 'a' : index === 1 ? 'b' : 'result'))],
      }], derivedIds: new Set(vertices.map(point => point.id)) };
    }
    const foot = raw('foot');
    const footExpressions: Record<string, string> = {
      A: name(0), B: name(1), C: name(2), ...(parallelogram ? { D: name(3) } : {}),
      'mid-AB': `\\dfrac{${name(0)}+${name(1)}}2`,
      'mid-AD': `\\dfrac{${name(0)}+${last}}2`, 'mid-AC': `\\dfrac{${name(0)}+${last}}2`,
      'mid-BC': `\\dfrac{${name(1)}+${name(2)}}2`,
      ...(parallelogram ? { 'mid-CD': `\\dfrac{${name(2)}+${name(3)}}2` } : {}),
      center: `\\dfrac{${name(0)}+${name(2)}}2`,
      centroid: `\\dfrac{${base.map(point => escapeName(point.name)).join('+')}}3`,
      circumcenter: '\\left(\\dfrac{\\ell}{2};\\dfrac{b^2-\\ell u}{2v};0\\right)',
      incenter: `\\dfrac{c${name(0)}+b${name(1)}+\\ell ${last}}{\\ell+b+c}`,
      orthocenter: '\\left(u;\\dfrac{u(\\ell-u)}{v};0\\right)',
    };
    const footExpr = footExpressions[foot];
    if (!footExpr) return empty();
    const heightLines = [...(foot === 'circumcenter' ? [`|\\vec f-${name(0)}|^2=|\\vec f-${name(1)}|^2=|\\vec f-${last}|^2,\\quad f_z=0`] : []), `\\vec f=${footExpr}`];
    const heightPicture: Cue[] = [...cues];
    if (foot === 'incenter' && !sss) heightLines.unshift(`c^2=\\ell^2+b^2-2\\ell u,\\quad c=${value('c')}`);
    if (foot === 'orthocenter') heightLines.unshift(`f_x=u,\\quad u(u-\\ell)+vf_y=0`);
    if (raw('verticalMode') === 'lateral-edge') {
      const apex = top[0].position;
      const rhoSq = radAdd(radMul(apex.x, apex.x), radMul(apex.y, apex.y));
      heightLines.push(`L=${radToTex(parseExact(raw('l')))},\\quad\\rho^2=f_x^2+f_y^2=${radToTex(rhoSq)}`,
        `h^2=L^2-\\rho^2=${radToTex(radMul(apex.z, apex.z))},\\quad h=${value('h')}`);
      const projection = v3(apex.x, apex.y, RAD_ZERO);
      if (vEq(projection, base[0].position)) heightPicture.push(segment(base[0].position, apex, 'h = L', 'result'));
      else heightPicture.push(triangle(base[0].position, projection, apex),
        segment(base[0].position, projection, 'ρ', 'b'), segment(projection, apex, 'h', 'result'),
        segment(base[0].position, apex, 'L'), { kind: 'point', at: projection, color: 'aux' }, rightAngle(projection, base[0].position, apex));
    } else heightLines.push(`h=${value('h')}`);
    heightLines.push(`${escapeName(top[0].name)}=\\vec f+(0;0;h)=${vecToTex(top[0].position)}`,
      ...(top.length > 1 ? top.slice(1).map((point, index) => `${escapeName(point.name)}=${escapeName(base[index + 1].name)}+\\overrightarrow{${name(0)}${escapeName(top[0].name)}}=${vecToTex(point.position)}`) : []));
    return { steps: [frame, baseStep, { id: 'coordinate-height', title: tr('Координаты верхних вершин'), lines: heightLines,
      note: raw('verticalMode') === 'lateral-edge'
        ? tr('Находим заданную проекцию верхней вершины. Боковое ребро, его проекция и высота образуют прямоугольный треугольник; теорема Пифагора даёт h. Верхние вершины призмы получаем одним переносом.')
        : tr('Сначала вычисляем координаты заданного основания высоты в плоскости основания. Прибавляем высоту по Oz; остальные верхние вершины призмы получаем тем же переносом.'), cues: heightPicture,
    }], derivedIds: new Set(vertices.map(point => point.id)) };
  }
  if (state.id === 'trapezoid-prism') {
    frame.lines.push(`${name(0)}=(0;0;0),\\quad Ox\\uparrow\\uparrow ${name(0)}${name(1)},\\quad ${symbols[2]}_{\\mathrm{base}}=0`);
    const baseLines = [`\\ell=${value('a')},\\quad b=${value('b')},\\quad t=\\dfrac{\\ell-b}{2}`];
    if (raw('baseGiven') === 'leg') baseLines.push(`L=${radToTex(parseExact(raw('l')))},\\quad k^2=L^2-t^2,\\quad k=${value('k')}`);
    else if (raw('baseGiven') === 'angle') baseLines.push(`\\alpha=${raw('baseAngle')}^\\circ,\\quad k=t\\tan\\alpha=${value('k')}`);
    else baseLines.push(`k=${value('k')}`);
    baseLines.push(`${name(1)}=(\\ell;0;0)=${vecToTex(vertices[1].position)}`,
      `${name(2)}=\\left(\\dfrac{\\ell+b}{2};k;0\\right)=${vecToTex(vertices[2].position)}`,
      `${name(3)}=(t;k;0)=${vecToTex(vertices[3].position)}`);
    const foot = v3(vertices[3].position.x, RAD_ZERO, RAD_ZERO);
    const basePicture: Cue[] = [...cues, triangle(vertices[0].position, foot, vertices[3].position),
      segment(vertices[0].position, foot, 't'), segment(foot, vertices[3].position, 'k', 'result'),
      segment(vertices[0].position, vertices[3].position, raw('baseGiven') === 'leg' ? 'L' : undefined, 'b'), rightAngle(foot, vertices[0].position, vertices[3].position)];
    if (raw('baseGiven') === 'angle') basePicture.push({ kind: 'angle', at: vertices[0].position, toward1: foot, toward2: vertices[3].position, color: 'a', label: 'α' });
    return { steps: [frame, { id: 'coordinate-base', title: tr('Координаты основания'), lines: baseLines,
      note: tr('В равнобедренной трапеции проекции боковых сторон на большее основание равны половине разности оснований. Высоту трапеции находим из заданных размеров прямоугольного треугольника.'), cues: basePicture },
    { id: 'coordinate-height', title: tr('Координаты верхних вершин'), lines: [`h=${value('h')}`, `${triple}_{\\mathrm{top}}=${triple}_{\\mathrm{base}}+(0;0;h)`],
      note: tr('Боковые рёбра прямой призмы перпендикулярны основанию. Верхние вершины получаем переносом на высоту h по Oz.'), cues }], derivedIds: new Set(vertices.map(point => point.id)) };
  }
  if (state.id === 'octahedron') {
    frame.lines.push('Ox\\uparrow\\uparrow(1;0;0),\\quad Oy\\uparrow\\uparrow(0;1;0)', 'Oz\\uparrow\\uparrow(0;0;1)', `\\ell=${value('a')},\\quad r=\\dfrac{\\ell\\sqrt2}{2}`, `\\begin{aligned}${triple}\\in\\{&(\\pm r;0;0),\\\\&(0;\\pm r;0),\\\\&(0;0;\\pm r)\\}\\end{aligned}`);
    frame.note = tr('Начало — центр квадратного сечения октаэдра; оси направлены к трём попарно не противоположным вершинам. Полудиагональ квадрата равна половине стороны, умноженной на √2. Высота каждой пирамиды равна этой полудиагонали по теореме Пифагора.');
    return { steps: [frame], derivedIds: new Set() };
  }
  return empty();
}
