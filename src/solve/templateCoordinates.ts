/** Coordinate frames follow the template's construction, checked against the current scene. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex, valueInContextTex } from '../math/format';
import { parseExact } from '../math/parse';
import { RAD_ZERO, radNeg, radAdd } from '../math/rad';
import { vCentroid, vEq } from '../math/vec3';
import { TEMPLATES } from '../model/templates';
import { allocateId } from '../model/scene';
import { coordinateSymbols } from './dimensions';
import { equalityChainTex } from './helpers';
import type { SolveInput } from './solvers';
import type { Pt, SolutionStep } from './types';

export interface TemplateCoordinateEvidence { steps: SolutionStep[]; derivedIds: ReadonlySet<string> }

export function templateCoordinateSteps(input: SolveInput, points: readonly Pt[]): TemplateCoordinateEvidence {
  const empty = (): TemplateCoordinateEvidence => ({ steps: [], derivedIds: new Set() });
  const state = input.scene?.template;
  const template = TEMPLATES.find(candidate => candidate.id === state?.id);
  if (!state || !template || !input.scene) return empty();
  const raw = (key: string) => state.params[key] ?? template.params.find(parameter => parameter.key === key)?.default ?? '';
  let built;
  try { built = template.build({ value: key => parseExact(raw(key)), choice: raw }); } catch { return empty(); }
  const allocated = new Set<string>();
  const generatedIds = built.points.map(point => { const id = allocateId(point.name, allocated); allocated.add(id); return id; });
  const supplied = generatedIds.map(id => input.allPoints?.find(candidate => candidate.id === id));
  if (supplied.some((point, index) => !point || !vEq(point.position, built.points[index].position))) return empty();
  const vertices = supplied as Pt[];
  if (!points.some(point => vertices.some(vertex => vertex.id === point.id))) return empty();
  const symbols = coordinateSymbols(input.scale);
  const triple = `(${symbols.join(';')})`;
  const name = (index: number) => escapeName(vertices[index].name);
  const value = (key: string) => radToTex(parseExact(raw(key)));
  const cues = vertices.filter(vertex => points.some(point => point.id === vertex.id)).map(point => ({ kind: 'point' as const, at: point.position, label: displayName(point.name), color: 'aux' as const }));
  const frame: SolutionStep = {
    id: 'coordinate-frame', title: tr('Система координат'),
    lines: ['\\vec e_x\\perp\\vec e_y,\\quad\\vec e_z\\perp Oxy', '|\\vec e_x|=|\\vec e_y|=|\\vec e_z|=1'],
    note: tr('Выбираем прямоугольную систему координат: Ox направлена вдоль первой стороны основания, Oy лежит в основании, Oz перпендикулярна ему и направлена к верхней вершине.'),
    cues,
  };
  if (state.id === 'cube' || state.id === 'box') {
    frame.lines.push(`${name(0)}=(0;0;0)`, `Ox\\uparrow\\uparrow ${name(0)}${name(1)},\\quad Oy\\uparrow\\uparrow ${name(0)}${name(3)},\\quad Oz\\uparrow\\uparrow ${name(0)}${name(4)}`,
      `\\ell=${value('a')},\\quad b=${value(state.id === 'cube' ? 'a' : 'b')},\\quad c=${value(state.id === 'cube' ? 'a' : 'c')}`,
      `${triple}\\in\\{0,\\ell\\}\\times\\{0,b\\}\\times\\{0,c\\}`);
    return { steps: [frame], derivedIds: new Set() };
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
    return { steps: [frame, baseStep, ...derivedBase, ...(hasUpper ? [heightStep] : [])], derivedIds: new Set([...base.map(point => point.id), ...(hasUpper && state.id !== 'prism' ? upper.map(point => point.id) : [])]) };
  }
  if (['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'].includes(state.id)) {
    const parallelogram = state.id === 'parallelepiped' || state.id === 'parallelogram-pyramid';
    const n = parallelogram ? 4 : 3;
    const base = vertices.slice(0, n);
    const top = vertices.slice(n);
    const last = name(n - 1);
    frame.lines.push(`${name(0)}=(0;0;0),\\quad Ox\\uparrow\\uparrow ${name(0)}${name(1)},\\quad ${symbols[2]}_{\\mathrm{base}}=0`);
    const baseLines = [`\\ell=${value('a')},\\quad b=${value('b')},\\quad\\varphi=${raw('angle')}^\\circ`, `${name(1)}=(\\ell;0;0)=${vecToTex(base[1].position)}`, `${last}=(b\\cos\\varphi;b\\sin\\varphi;0)=${vecToTex(base[n - 1].position)}`];
    if (parallelogram) baseLines.push(`${name(2)}=${name(1)}+${last}=${vecToTex(base[2].position)}`);
    const foot = raw('foot');
    const footExpr = foot === 'A' ? name(0) : foot === 'mid-AB' ? `\\dfrac{${name(0)}+${name(1)}}2` : foot === 'mid-AD' || foot === 'mid-AC' ? `\\dfrac{${name(0)}+${last}}2` : foot === 'center' ? `\\dfrac{${name(0)}+${name(2)}}2` : foot === 'centroid' ? `\\dfrac{${base.map(point => escapeName(point.name)).join('+')}}3` : `\\left(\\dfrac{\\ell}{2};\\dfrac{b-\\ell\\cos\\varphi}{2\\sin\\varphi};0\\right)`;
    return { steps: [frame, { id: 'coordinate-base', title: tr('Координаты основания'), lines: baseLines, note: tr('Проекции второй заданной стороны на Ox и Oy равны b cos φ и b sin φ. В параллелограмме четвёртую вершину получаем сложением векторов сторон.'), cues }, {
      id: 'coordinate-height', title: tr('Координаты верхних вершин'),
      lines: [...(foot === 'circumcenter' ? [`|\\vec f-${name(0)}|^2=|\\vec f-${name(1)}|^2=|\\vec f-${last}|^2,\\quad f_z=0`] : []), `\\vec f=${footExpr},\\quad h=${value('h')}`, `${escapeName(top[0].name)}=\\vec f+(0;0;h)=${vecToTex(top[0].position)}`, ...(top.length > 1 ? top.slice(1).map((point, index) => `${escapeName(point.name)}=${escapeName(base[index + 1].name)}+\\overrightarrow{${name(0)}${escapeName(top[0].name)}}=${vecToTex(point.position)}`) : [])],
      note: tr('Сначала вычисляем координаты заданного основания высоты в плоскости основания. Прибавляем высоту по Oz; остальные верхние вершины призмы получаем тем же переносом.'), cues,
    }], derivedIds: new Set(vertices.map(point => point.id)) };
  }
  if (state.id === 'octahedron') {
    frame.lines.push('Ox\\uparrow\\uparrow(1;0;0),\\quad Oy\\uparrow\\uparrow(0;1;0)', 'Oz\\uparrow\\uparrow(0;0;1)', `\\ell=${value('a')},\\quad r=\\dfrac{\\ell\\sqrt2}{2}`, `\\begin{aligned}${triple}\\in\\{&(\\pm r;0;0),\\\\&(0;\\pm r;0),\\\\&(0;0;\\pm r)\\}\\end{aligned}`);
    frame.note = tr('Начало — центр квадратного сечения октаэдра; оси направлены к трём попарно не противоположным вершинам. Полудиагональ квадрата равна половине стороны, умноженной на √2. Высота каждой пирамиды равна этой полудиагонали по теореме Пифагора.');
    return { steps: [frame], derivedIds: new Set() };
  }
  return empty();
}
