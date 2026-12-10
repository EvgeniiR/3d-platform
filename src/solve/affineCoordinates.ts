/** Source-bound affine coordinates: coefficients in an arbitrary independent vector basis. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, linearFormTex, radToTex, toSmallestIntegers, valueInContextTex, vecToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { type Rad, RAD_ONE, radDiv, radEq, radFromInt, radFromRat, radIsZero, radMul, radNeg, radSign, radSub } from '../math/rad';
import { rat, ratAdd, ratDiv } from '../math/rational';
import { type V3, v3int, vAdd, vCross, vEq, vIsZero, vScale, vSub, vTriple } from '../math/vec3';
import { definitionPlaneRef, parseRatioParts, planeShare } from '../model/definitions';
import { resolveScene } from '../model/resolveScene';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { getTemplate } from '../model/templates';
import { givenPlane } from './givenPlane';
import { approximateWidth, vectorTex } from './helpers';
import type { Cue, GivenPlane, Pt, SolutionStep, SolveInput } from './types';

const AXES = ['x', 'y', 'z'] as const;
const pointTex = (point: Pt): string => escapeName(point.name);

/** A small exact coefficient system, independently checked against every original row. */
export function affineCoefficients(columns: readonly V3[], target: V3): Rad[] | null {
  if (columns.length < 1 || columns.length > 3) return null;
  const matrix = AXES.map((axis) => [...columns.map((column) => column[axis]), target[axis]]);
  const pivots: number[] = [];
  let row = 0;
  for (let col = 0; col < columns.length; col += 1) {
    const pivot = matrix.findIndex((line, at) => at >= row && !radIsZero(line[col]));
    if (pivot < 0) return null;
    [matrix[row], matrix[pivot]] = [matrix[pivot], matrix[row]];
    const divisor = matrix[row][col];
    for (let j = col; j <= columns.length; j += 1) {
      const value = radDiv(matrix[row][j], divisor);
      if (value === null) return null;
      matrix[row][j] = value;
    }
    for (let i = 0; i < 3; i += 1) {
      if (i === row) continue;
      const factor = matrix[i][col];
      for (let j = col; j <= columns.length; j += 1) matrix[i][j] = radSub(matrix[i][j], radMul(factor, matrix[row][j]));
    }
    pivots.push(row++);
  }
  const result = pivots.map((at) => matrix[at][columns.length]);
  const replay = columns.reduce((sum, column, index) => vAdd(sum, vScale(column, result[index])), v3int(0, 0, 0));
  return vEq(replay, target) ? result : null;
}

function affineEquation(coefficients: readonly Rad[], constant: Rad, symbols: readonly string[]): string[] {
  const term = (value: Rad, symbol: string): string => `${valueInContextTex(radToTex(value), 'factor')}\\cdot ${symbol}`;
  const row = toSmallestIntegers([...coefficients, constant]);
  if (row) {
    const names: [string, string, string] = [symbols[0], symbols[1] ?? '', symbols[2] ?? ''];
    return [
      `${linearFormTex(row[0], coefficients.length > 1 ? row[1] : 0n, coefficients.length > 2 ? row[2] : 0n, 0n, names)}=${row.at(-1)}`,
    ];
  }
  const terms = coefficients.flatMap((value, index) => (radIsZero(value) ? [] : [term(value, symbols[index])]));
  if (terms.length === 0 && radIsZero(constant)) return [];
  const left = terms.slice(0, 2).join('+').replaceAll('+-', '-') || '0';
  const right = terms.length > 2 ? `${radToTex(constant)}-(${terms[2]})` : radToTex(constant);
  return [`${left}=${right}`];
}

/** Scalar equations express vector equality in an independent basis, without dot products. */
export function affineSystem(columns: readonly V3[], target: V3, symbols: readonly string[]): string[] {
  return AXES.flatMap((axis) =>
    affineEquation(
      columns.map((column) => column[axis]),
      target[axis],
      symbols,
    ),
  );
}

/** Two independent rows and the result of eliminating the first parameter. The caller verifies all three coordinates. */
export function affinePairElimination(
  first: V3,
  second: V3,
  target: V3,
  symbols: readonly [string, string] = ['t_1', 't_2'],
): string[] | null {
  const pivots = AXES.filter((axis) => !radIsZero(first[axis]));
  const shared = pivots.find((axis) => radIsZero(target[axis]) && radEq(first[axis], radNeg(second[axis])));
  // A shared parameter can be substituted directly into the second equation.
  for (const axis of shared ? [shared] : pivots) {
    for (const other of AXES) {
      if (axis === other) continue;
      const coefficient = radSub(radMul(first[axis], second[other]), radMul(first[other], second[axis]));
      if (radIsZero(coefficient)) continue;
      const constant = radSub(radMul(first[axis], target[other]), radMul(first[other], target[axis]));
      return [
        ...(axis === shared ? [`${symbols[0]}=${symbols[1]}`] : affineEquation([first[axis], second[axis]], target[axis], symbols)),
        ...affineEquation([first[other], second[other]], target[other], symbols),
        ...(radIsZero(first[other]) ? [] : affineEquation([coefficient], constant, [symbols[1]])),
      ];
    }
  }
  return null;
}

/** Two equal parameters and a second row expressing their value in the third parameter. */
function substitutionForSharedParameter(columns: V3[], target: V3): string[] {
  if (columns.length !== 3) return [];
  const rows = AXES.map((axis) => toSmallestIntegers([...columns.map((column) => column[axis]), target[axis]]));
  if (rows.some((row) => !row)) return [];
  for (const equal of rows) {
    if (!equal || equal[0] !== 1n || equal[1] !== -1n || equal[2] !== 0n || equal[3] !== 0n) continue;
    for (const relation of rows) {
      if (!relation || relation === equal) continue;
      const share = relation[0] + relation[1];
      if (share !== 1n || relation[2] === 0n) continue;
      const expression = linearFormTex(relation[3], -relation[2], 0n, 0n, ['', 'r', '']);
      const remaining = rows.find((row) => row !== equal && row !== relation)!;
      const coefficient = remaining[0] + remaining[1];
      if (coefficient === 0n) continue;
      const substituted = linearFormTex(coefficient, remaining[2], 0n, 0n, [`\\left(${expression}\\right)`, 'r', '']);
      return [`t=s=${expression}`, `${substituted}=${remaining[3]}`];
    }
  }
  return [];
}

export interface AffinePlane {
  origin: Pt;
  directions: [V3, V3];
  names: [string, string];
  pairs: [Pt, Pt][];
  points: Pt[];
  given: GivenPlane;
}

export interface AffineCoordinates {
  readonly basis: readonly Pt[];
  readonly source: 'tetrahedron' | 'prism' | 'box';
  /** Corresponding native base vertices of a checked extrusion, lower base first. */
  readonly extrusionEdges: readonly (readonly [Pt, Pt])[];
  /** Original scene points, retained separately from their affine coefficients for all cues. */
  at(id: string): Pt;
  position(point: Pt): V3;
  vector(from: Pt, to: Pt): V3;
  plane(given: GivenPlane): AffinePlane;
  ratioReading(first: readonly [Pt, Pt], second: readonly [Pt, Pt]): AffineRatioReading | undefined;
  steps(): SolutionStep[];
}

/** Only authored divisions of a line through two scene points have endpoints in the affine frame. */
export function affineDivisionEndpoints(input: SolveInput, id: string): { a: string; b: string } | undefined {
  const def = input.scene?.points.find((point) => point.id === id)?.def;
  if (def?.kind !== 'midpoint' && def?.kind !== 'ratio' && def?.kind !== 'on-line') return;
  if (def.kind === 'on-line' && def.axis !== undefined) return;
  if (def.a && def.b) return { a: def.a, b: def.b };
}

type AffineRatioReading =
  | { kind: 'parallel-intersection'; source: Pt; foot: Pt; direction: [Pt, Pt]; symbol: 'r' | 's' }
  | { kind: 'interior-division'; from: Pt; point: Pt; to: Pt; share: Rad; symbol: 't' | 's' };

class OutsideAffineDemand extends Error {}

/**
 * Four original tetrahedron vertices need no metric premise. Prism/parallelepiped relations
 * additionally require the active original template, checked against all native vertices.
 * No coordinates of an arbitrary extra vertex are reverse engineered into a source premise.
 */
export function prepareAffineCoordinates(
  input: SolveInput,
  demanded: readonly Pt[],
  tetrahedronOrigin?: string,
  allowObliqueParallelepiped = false,
): AffineCoordinates | null {
  const scene = input.scene;
  if (!scene || scene.points.length > 256) return null;
  try {
    const resolved = resolveScene(scene);
    const supplied = new Map<string, Pt>();
    for (const point of [...(input.allPoints ?? []), ...Object.values(input.slots).flat(), ...demanded]) {
      const previous = supplied.get(point.id);
      if (previous && (previous.name !== point.name || !vEq(previous.position, point.position))) return null;
      supplied.set(point.id, point);
    }
    const records = new Map(scene.points.map((p) => [p.id, p]));
    if (records.size !== scene.points.length) return null;
    const at = (id: string): Pt => {
      const record = records.get(id),
        actual = resolved.byId.get(id),
        point = supplied.get(id);
      if (!record || !actual?.position || !point || point.name !== record.name || !vEq(point.position, actual.position))
        throw new OutsideAffineDemand();
      return point;
    };
    const vertices = scene.points.filter((point) => point.role === 'vertex');
    if (vertices.some((point) => point.def.kind !== 'coords')) return null;
    const values = new Map<string, V3>();
    let basis: Pt[];
    let native: Pt[];
    let source: 'tetrahedron' | 'prism' | 'box';
    if (vertices.length === 4) {
      native = vertices.map((point) => at(point.id));
      const origin = native.find((point) => point.id === tetrahedronOrigin);
      basis = origin ? [origin, ...native.filter((point) => point !== origin)] : native;
      source = 'tetrahedron';
      basis.forEach((point, index) => values.set(point.id, [v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 1, 0), v3int(0, 0, 1)][index]));
    } else {
      const template = scene.template && getTemplate(scene.template.id);
      if (!template || !figureFollowsTemplate(scene)) return null;
      const slots = templateNativeSlots(template, scene);
      if (!slots?.complete || slots.points.some((point) => point?.role !== 'vertex')) return null;
      native = slots.points.map((point) => at(point!.id));
      if (native.some((point, index) => !vEq(point.position, slots.built.points[index].position))) return null;
      if (template.id === 'prism' && native.length === 6 && vertices.length === 6) {
        source = 'prism';
        basis = [native[0], native[1], native[2], native[3]];
        [v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 1, 0), v3int(0, 0, 1), v3int(1, 0, 1), v3int(0, 1, 1)].forEach((value, index) =>
          values.set(native[index].id, value),
        );
      } else if (
        (template.id === 'cube' || template.id === 'box' || (allowObliqueParallelepiped && template.id === 'parallelepiped')) &&
        native.length === 8 &&
        vertices.length === 8
      ) {
        source = 'box';
        basis = [native[0], native[1], native[3], native[4]];
        [
          v3int(0, 0, 0),
          v3int(1, 0, 0),
          v3int(1, 1, 0),
          v3int(0, 1, 0),
          v3int(0, 0, 1),
          v3int(1, 0, 1),
          v3int(1, 1, 1),
          v3int(0, 1, 1),
        ].forEach((value, index) => values.set(native[index].id, value));
      } else return null;
    }
    const faceSlots =
      source === 'tetrahedron'
        ? [
            [0, 1, 2],
            [0, 1, 3],
            [0, 2, 3],
            [1, 2, 3],
          ]
        : source === 'prism'
          ? [
              [0, 1, 2],
              [3, 4, 5],
              [0, 1, 4, 3],
              [1, 2, 5, 4],
              [2, 0, 3, 5],
            ]
          : [
              [0, 1, 2, 3],
              [4, 5, 6, 7],
              [0, 1, 5, 4],
              [1, 2, 6, 5],
              [2, 3, 7, 6],
              [3, 0, 4, 7],
            ];
    const nativeFaces = faceSlots.map((indices) => new Set(indices.map((index) => native[index].id)));
    const [origin, ...ends] = basis;
    const worldBasis = ends.map((point) => vSub(point.position, origin.position));
    if (radIsZero(vTriple(worldBasis[0], worldBasis[1], worldBasis[2]))) return null;
    const world = (value: V3): V3 => AXES.reduce((sum, axis, index) => vAdd(sum, vScale(worldBasis[index], value[axis])), origin.position);
    if (native.some((point) => !vEq(world(values.get(point.id)!), point.position))) return null;
    const derivations: SolutionStep[] = [];
    const sharedReadings = new Map<string, { kind: 'division' | 'center'; name: string }>();
    // Retain the coordinates of a plane intersection in the two directions of its own plane.
    const planeComponents = new Map<
      string,
      Array<{
        origin: Pt;
        end: Pt;
        along: [Pt, Pt];
        share: Rad;
        offset: Rad;
        offsetSymbol: 'r' | 's';
      }>
    >();
    const parallelComponents = new Map<string, { source: Pt; direction: [Pt, Pt]; symbol: 'r' | 's' }>();
    const intersectionDivisions = new Map<string, Extract<AffineRatioReading, { kind: 'interior-division' }>[]>();
    const demandedNative = new Set<string>();
    const visiting = new Set<string>();
    const position = (point: Pt): V3 => {
      at(point.id);
      const known = values.get(point.id);
      if (known) {
        demandedNative.add(point.id);
        return known;
      }
      if (visiting.has(point.id) || visiting.size > 64) throw new OutsideAffineDemand();
      visiting.add(point.id);
      const def = records.get(point.id)!.def;
      let value: V3;
      let lines: string[];
      let note: string;
      const cues: Cue[] = [{ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }];
      const name = pointTex(point);
      if (def.kind === 'midpoint' || def.kind === 'ratio' || def.kind === 'on-line') {
        // Frame references never reach the solver: solverFrameView (D-069).
        if (def.kind === 'on-line' && def.axis !== undefined) throw new OutsideAffineDemand();
        const a = at(def.a),
          b = at(def.b),
          start = position(a),
          end = position(b);
        if (vEq(start, end)) throw new OutsideAffineDemand();
        let share: Rad;
        if (def.kind === 'midpoint') share = radFromRat(rat(1n, 2n));
        else if (def.kind === 'on-line') share = parseExact(def.t);
        else {
          const parts = parseRatioParts(def.m, def.n);
          if (!parts.m.ok || !parts.n.ok || parts.bothZero) throw new OutsideAffineDemand();
          share = radFromRat(ratDiv(parts.m.value, ratAdd(parts.m.value, parts.n.value)));
        }
        value = vAdd(start, vScale(vSub(end, start), share));
        const definition = `${name}=${pointTex(a)}+${radToTex(share)}\\,${vectorTex(a, b)}`.replace('+-', '-');
        const chain = `${definition}=${vecToTex(value)}`;
        lines = approximateWidth(chain) <= 72 ? [chain] : [definition, `${name}=${vecToTex(value)}`];
        sharedReadings.set(`affine-derive-${point.id}`, { kind: 'division', name: displayName(point.name) });
        note = tr('Пользуемся заданным делением отрезка: те же линейные соотношения выполняются для коэффициентов в любом базисе.');
      } else if (
        def.kind === 'face-center' &&
        (def.definition === 'triangle-medians' ||
          def.definition === 'parallelogram-diagonals' ||
          (def.refs.length === 3 && def.definition === 'regular-polygon-symmetry'))
      ) {
        const refs = def.refs.map((id) => at(id));
        if (
          new Set(def.refs).size !== def.refs.length ||
          !nativeFaces.some((face) => face.size === def.refs.length && def.refs.every((id) => face.has(id)))
        )
          throw new OutsideAffineDemand();
        if (refs.length !== (def.definition === 'parallelogram-diagonals' ? 4 : 3)) throw new OutsideAffineDemand();
        refs.forEach(position);
        const averaged = refs.length === 4 ? [refs[0], refs[2]] : refs;
        value = vScale(
          averaged.reduce((sum, ref) => vAdd(sum, position(ref)), v3int(0, 0, 0)),
          radFromRat(rat(1n, BigInt(averaged.length))),
        );
        lines = [`${name}=\\dfrac{${averaged.map(pointTex).join('+')}}{${averaged.length}}`, `${name}=${vecToTex(value)}`];
        note =
          refs.length === 3
            ? tr('В любом базисе коэффициенты точки пересечения медиан треугольника — средние арифметические коэффициентов его вершин.')
            : tr('Центр параллелограмма — середина его диагонали; используем именно это определение точки.');
        sharedReadings.set(`affine-derive-${point.id}`, { kind: 'center', name: displayName(point.name) });
      } else if (def.kind === 'cross-lines' || def.kind === 'cross-plane') {
        const a = at(def.a),
          start = position(a);
        const pair = def.b === undefined ? def.along.map(at) : [a, at(def.b)];
        const u = vector(pair[0], pair[1]);
        if (vIsZero(u)) throw new OutsideAffineDemand();
        let target: V3, columns: V3[], symbols: string[], reference: Pt;
        let carrier: AffinePlane | undefined;
        let otherEnd: Pt | undefined;
        if (def.kind === 'cross-lines') {
          reference = at(def.c);
          const end = at(def.d),
            direction = vector(reference, end);
          otherEnd = end;
          columns = [u, vScale(direction, radFromInt(-1))];
          symbols = ['t', 's'];
          target = vSub(position(reference), start);
          lines = [
            `${vectorTex(a, point)}=t\\,${vectorTex(pair[0], pair[1])}`,
            `${vectorTex(reference, point)}=s\\,${vectorTex(reference, end)}`,
          ];
        } else {
          const shift = planeShare(def.shift);
          if (shift === null || shift.n !== 0n) throw new OutsideAffineDemand();
          const parsed = givenPlane(definitionPlaneRef(def), new Map([...supplied].map(([id]) => [id, at(id)])));
          if (typeof parsed === 'string') throw new OutsideAffineDemand();
          carrier = plane(parsed);
          reference = carrier.origin;
          columns = [u, ...carrier.directions.map((direction) => vScale(direction, radFromInt(-1)))];
          symbols = ['t', 's', 'r'];
          target = vSub(position(reference), start);
          lines = [
            `${vectorTex(a, point)}=t\\,${vectorTex(pair[0], pair[1])}`,
            `${vectorTex(reference, point)}=s\\,${carrier.names[0]}+r\\,${carrier.names[1]}`,
          ];
        }
        const known =
          def.kind === 'cross-lines' && def.b === undefined
            ? planeComponents
                .get(a.id)
                ?.find(
                  (item) =>
                    item.along.every((p) => def.along.includes(p.id)) &&
                    [item.origin, item.end].every((p) => p.id === def.c || p.id === def.d),
                )
            : undefined;
        if (known) {
          // P = O + s u + r v. Its parallel to v meets the line of u at Q = O + s u.
          const carrierName = [known.origin, known.end].map((p) => displayName(p.name)).join('');
          const directionName = known.along.map((p) => displayName(p.name)).join('');
          const previous = derivations.find((step) => step.id === `affine-derive-${a.id}`);
          if (previous && input.slots.s1?.some((end) => end.id === a.id) && input.slots.s1.some((end) => end.id === point.id)) {
            previous.note = tr(
              'По условию {{0}} лежит на {{1}}, а {{2}} параллелен {{3}}. Поэтому вектор {{4}} равен сумме двух векторов: вдоль {{1}} до {{0}} и вдоль {{3}} от {{0}} до {{5}}. Приравняем соответствующие координаты.',
              [
                displayName(point.name),
                carrierName,
                displayName(point.name) + displayName(a.name),
                directionName,
                displayName(known.origin.name) + displayName(a.name),
                displayName(a.name),
              ],
            );
          }
          value = vAdd(position(known.origin), vScale(vector(known.origin, known.end), known.share));
          parallelComponents.set(point.id, { source: a, direction: known.along, symbol: known.offsetSymbol });
          lines = [
            `${name}=${pointTex(known.origin)}+${radToTex(known.share)}\\,${vectorTex(known.origin, known.end)}`,
            `${vectorTex(point, a)}=${radToTex(known.offset)}\\,${vectorTex(...known.along)}`,
          ];
          note = tr(
            'В разложении точки {{0}} слагаемое вдоль {{1}} соединяет точку на {{2}} с {{0}}. Поэтому {{3}} получается, если оставить только слагаемое вдоль {{2}}.',
            [displayName(a.name), directionName, carrierName, displayName(point.name)],
          );
        } else {
          const solution = affineCoefficients(columns, target);
          if (!solution) throw new OutsideAffineDemand();
          value = vAdd(start, vScale(u, solution[0]));
          if (otherEnd) {
            const divisions: Extract<AffineRatioReading, { kind: 'interior-division' }>[] = [
              { kind: 'interior-division', point, from: reference, to: otherEnd, share: solution[1], symbol: 's' },
            ];
            if (def.b !== undefined)
              divisions.push({ kind: 'interior-division', point, from: a, to: pair[1], share: solution[0], symbol: 't' });
            intersectionDivisions.set(point.id, divisions);
          }
          const substitution = substitutionForSharedParameter(columns, target);
          lines.push(
            ...affineSystem(columns, target, symbols),
            ...substitution,
            symbols.map((symbol, index) => `${symbol}=${radToTex(solution[index])}`).join(',\\quad '),
            `${name}=${vecToTex(value)}`,
          );
          note = tr(
            'Приравниваем коэффициенты независимых базисных векторов. Система имеет единственное решение, которое проверяем во всех исходных уравнениях пересечения.',
          );
          if (carrier) {
            const base = carrier.origin,
              pairs = carrier.pairs;
            planeComponents.set(
              point.id,
              pairs.flatMap(([start, end], i) =>
                start.id === base.id
                  ? [
                      {
                        origin: base,
                        end,
                        along: pairs[1 - i],
                        share: solution[1 + i],
                        offset: solution[2 - i],
                        offsetSymbol: i === 0 ? 'r' : 's',
                      },
                    ]
                  : [],
              ),
            );
            note = tr(
              'Точка {{0}} лежит в плоскости, заданной независимыми направлениями {{1}} и {{2}}. Разложим вектор к ней по этим направлениям и приравняем координаты из двух выражений для {{0}}.',
              [displayName(point.name), ...pairs.map((pair) => pair.map((p) => displayName(p.name)).join(''))],
            );
          }
        }
      } else throw new OutsideAffineDemand();
      if (!vEq(world(value), point.position)) throw new OutsideAffineDemand();
      values.set(point.id, value);
      visiting.delete(point.id);
      derivations.push({ id: `affine-derive-${point.id}`, title: tr('Точка {{0}}', [displayName(point.name)]), lines, note, cues });
      return value;
    };
    const vector = (from: Pt, to: Pt): V3 => vSub(position(to), position(from));
    const plane = (given: GivenPlane): AffinePlane => {
      if (given.form === 'perpendicular-line') throw new OutsideAffineDemand();
      const [p, q, r] = given.through;
      let pairs: [Pt, Pt][];
      if (given.form === 'points')
        pairs = [
          [p, q],
          [p, r],
        ];
      else if (given.form === 'parallel-line') pairs = [[p, q], given.lines[0]];
      else if (given.form === 'parallel-lines') pairs = given.lines;
      else {
        const [a, b, c] = given.parallelTo!;
        pairs = [
          [a, b],
          [a, c],
        ];
      }
      position(p);
      const directions = pairs.map(([a, b]) => vector(a, b)) as [V3, V3];
      if (vIsZero(vCross(...directions))) throw new OutsideAffineDemand();
      return {
        origin: p,
        directions,
        names: pairs.map(([a, b]) => vectorTex(a, b)) as [string, string],
        pairs,
        points: [p, ...pairs.flat()],
        given,
      };
    };
    demanded.forEach(position);
    const frame: SolutionStep = {
      id: 'affine-basis',
      title: tr('Аффинный базис'),
      lines: [
        `${pointTex(origin)}=${vecToTex(values.get(origin.id)!)}`,
        ...ends.map((point, index) => `\\vec{e}_{${index + 1}}=${vectorTex(origin, point)}=${vecToTex(values.get(point.id)!)}`),
      ],
      note:
        tr(
          'Берём {{0}} за начало и три некомпланарных вектора за базис. Тройки чисел — коэффициенты этих векторов; длины и прямые углы не нужны.',
          [displayName(origin.name)],
        ) +
        (source === 'tetrahedron'
          ? ''
          : source === 'prism'
            ? tr(' В призме боковые рёбра задают один и тот же вектор переноса оснований.')
            : tr(' В параллелепипеде координаты вершин получаются сложением векторов трёх рёбер.')),
      cues: basis.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })),
    };
    return {
      basis,
      source,
      extrusionEdges:
        source === 'tetrahedron'
          ? []
          : native.slice(0, native.length / 2).map((point, index) => [point, native[index + native.length / 2]] as const),
      at,
      position,
      vector,
      plane,
      ratioReading: (first, second) => {
        const same = (a: readonly Pt[], b: readonly Pt[]) => a.every(({ id }) => b.some((point) => point.id === id));
        for (const foot of first) {
          const relation = parallelComponents.get(foot.id);
          if (relation && same([relation.source, foot], first) && same(relation.direction, second))
            return { kind: 'parallel-intersection', foot, ...relation };
        }
        const pivot = first.find((point) => second.some(({ id }) => id === point.id));
        if (!pivot) return;
        return intersectionDivisions
          .get(pivot.id)
          ?.find(
            ({ from, to, share }) =>
              ((same([from, pivot], first) && same([pivot, to], second)) || (same([pivot, to], first) && same([from, pivot], second))) &&
              radSign(share) > 0 &&
              radSign(radSub(RAD_ONE, share)) > 0,
          );
      },
      steps: () => {
        const extra = native.filter((point) => demandedNative.has(point.id) && !basis.some((basisPoint) => basisPoint.id === point.id));
        const steps = [frame];
        if (extra.length) {
          const lines = extra.map((point) => `${pointTex(point)}=${vecToTex(values.get(point.id)!)}`);
          const cues: Cue[] = extra.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));
          if (extra.length <= 3) {
            steps[0] = { ...frame, lines: [...frame.lines, ...lines], cues: [...frame.cues, ...cues] };
          } else {
            steps.push({
              id: 'affine-native-coordinates',
              title: tr('Координаты точек'),
              lines,
              note:
                source === 'prism'
                  ? tr(' В призме боковые рёбра задают один и тот же вектор переноса оснований.')
                  : tr(' В параллелепипеде координаты вершин получаются сложением векторов трёх рёбер.'),
              cues,
            });
          }
        }
        for (let i = 0; i < derivations.length; i++) {
          const first = derivations[i];
          const reading = sharedReadings.get(first.id);
          const group = [first];
          const names = reading ? [reading.name] : [];
          while (reading && group.length < 3) {
            const next = derivations[i + 1];
            const nextReading = next && sharedReadings.get(next.id);
            if (nextReading?.kind !== reading.kind || next.note !== first.note) break;
            group.push(next);
            names.push(nextReading.name);
            i++;
          }
          if (group.length === 1) steps.push(first);
          else
            steps.push({
              ...first,
              title: tr('Координаты точек {{0}}', [names.join(', ')]),
              lines: group.flatMap((step) => step.lines),
              cues: group.flatMap((step) => step.cues),
            });
        }
        return steps;
      },
    };
  } catch {
    return null;
  }
}
