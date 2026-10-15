import { describe, expect, it } from 'vitest';
import { radToPlain } from '../math/format';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { faceRefsForDisplay } from '../model/sceneNames';
import { libraryStatementText, loadLibraryTask, type LibraryExtraPoint, type LibraryPointDef, type LibraryTask } from './library';

function task(template: LibraryTask['template'], extras: LibraryExtraPoint[]): LibraryTask {
  return {
    id: 'extras-fixture',
    title: 'Fixture',
    statement: '{figure}',
    template,
    extras,
    kind: 'distance-point-plane',
    slots: {},
  };
}

const CUBE = { id: 'cube', params: { a: '4' } };
const PYRAMID = { id: 'pyramid', params: { n: '4', a: '2', h: '4' } };

/** Loads the fixture and returns the resolved position of every point as «x; y; z». */
function load(fixture: LibraryTask) {
  const outcome = loadLibraryTask(fixture);
  if (!outcome.ok) throw new Error(outcome.error);
  const { scene } = outcome.loaded;
  const resolved = resolveScene(scene);
  expect(resolved.errors).toEqual([]);
  const at = (name: string): string => {
    const point = scene.points.find((candidate) => candidate.name === name)!;
    const position = resolved.byId.get(point.id)!.position!;
    return [position.x, position.y, position.z].map(radToPlain).join('; ');
  };
  return { scene, at, def: (name: string) => scene.points.find((candidate) => candidate.name === name)!.def };
}

function refusal(fixture: LibraryTask): string {
  const outcome = loadLibraryTask(fixture);
  if (outcome.ok) throw new Error('the entry must be refused');
  return outcome.error;
}

describe('a task-book entry defines extra points by names', () => {
  it('loads every plain-name kind on a cube with the exact position', () => {
    const extras: LibraryExtraPoint[] = [
      { name: 'P1', def: { kind: 'coords', x: '1', y: '2', z: '3' } },
      { name: 'P2', def: { kind: 'midpoint', a: 'A', b: 'C1' } },
      { name: 'P3', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '3' } },
      { name: 'P4', def: { kind: 'on-line', a: 'A', b: 'B', t: '-1/2' } },
      { name: 'P5', def: { kind: 'on-line', a: 'A', b: 'B', t: '3/2' } },
      { name: 'P6', def: { kind: 'cross-lines', a: 'A', b: 'C', c: 'B', d: 'D' } },
      { name: 'P7', def: { kind: 'foot-plane', point: 'C1', refs: ['A', 'B', 'C'] } },
      { name: 'P8', def: { kind: 'foot-line', point: 'C1', a: 'A', b: 'B' } },
      { name: 'P9', def: { kind: 'reflect-point', point: 'A', center: 'C' } },
      { name: 'P10', def: { kind: 'reflect-plane', point: 'A1', refs: ['A', 'B', 'C'] } },
      // An extra may be built on earlier extras: the plane z = 2 through three midpoints.
      { name: 'M', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
      { name: 'N', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
      { name: 'K', def: { kind: 'midpoint', a: 'C', b: 'C1' } },
      { name: 'P11', def: { kind: 'cross-plane', a: 'A', b: 'C1', refs: ['M', 'N', 'K'] } },
    ];
    const { at } = load(task(CUBE, extras));
    expect(at('P1')).toBe('1; 2; 3');
    expect(at('P2')).toBe('2; 2; 2');
    expect(at('P3')).toBe('1; 0; 0');
    expect(at('P4')).toBe('−2; 0; 0');
    expect(at('P5')).toBe('6; 0; 0');
    expect(at('P6')).toBe('2; 2; 0');
    expect(at('P7')).toBe('4; 4; 0');
    expect(at('P8')).toBe('4; 0; 0');
    expect(at('P9')).toBe('8; 8; 0');
    expect(at('P10')).toBe('0; 0; −4');
    expect(at('P11')).toBe('2; 2; 2');
  });

  it('recognises a polyhedron centre, with or without its definition', () => {
    const all = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
    const bare = load(task(CUBE, [{ name: 'O', def: { kind: 'polyhedron-center', refs: all } }]));
    expect(bare.at('O')).toBe('2; 2; 2');
    expect(bare.def('O')).toMatchObject({ definition: 'center-of-symmetry' });
    const given = load(task(CUBE, [{ name: 'O', def: { kind: 'polyhedron-center', refs: all, definition: 'center-of-symmetry' } }]));
    expect(given.at('O')).toBe('2; 2; 2');
    expect(
      refusal(task(CUBE, [{ name: 'O', def: { kind: 'polyhedron-center', refs: all, definition: 'regular-tetrahedron-center' } }])),
    ).toContain('center-of-symmetry');
  });

  it('recognises face centres on a square and a triangle face, storing the refs the editor stores', () => {
    const { at, def, scene } = load(
      task(PYRAMID, [
        { name: 'O', def: { kind: 'face-center', refs: ['D', 'C', 'B', 'A'] } },
        { name: 'G', def: { kind: 'face-center', refs: ['B', 'S', 'A'], definition: 'triangle-medians' } },
      ]),
    );
    expect(at('O')).toBe('0; 0; 0');
    expect(def('O')).toMatchObject({ definition: 'parallelogram-diagonals' });
    expect(at('G')).toBe('0; −2/3; 4/3');
    const ids = (names: string[]) => names.map((name) => scene.points.find((point) => point.name === name)!.id);
    expect(def('O')).toMatchObject({ refs: faceRefsForDisplay(scene, ids(['A', 'B', 'C', 'D'])) });
    expect(def('G')).toMatchObject({ refs: faceRefsForDisplay(scene, ids(['A', 'B', 'S'])) });
  });

  it('places the circle centres and a point of a face on a cube face', () => {
    const { at, def, scene } = load(
      task(CUBE, [
        { name: 'I', def: { kind: 'face-incenter', refs: ['C', 'B', 'A', 'D'] } },
        { name: 'R', def: { kind: 'face-circumcenter', refs: ['A', 'B', 'C', 'D'] } },
        { name: 'Q', def: { kind: 'face-common-circle-center', refs: ['A', 'B', 'C', 'D'] } },
        { name: 'F', def: { kind: 'on-face', refs: ['D', 'C', 'B', 'A'], u: '1/2', v: '1/4' } },
      ]),
    );
    for (const name of ['I', 'R', 'Q']) expect(at(name)).toBe('2; 2; 0');
    const ids = (names: string[]) => names.map((name) => scene.points.find((point) => point.name === name)!.id);
    expect(def('I')).toMatchObject({ refs: faceRefsForDisplay(scene, ids(['A', 'B', 'C', 'D'])) });
    // From D: D + 1/2 (C − D) + 1/4 (A − D) is the author's own order, kept as written.
    expect(at('F')).toBe('2; 3; 0');
    expect(def('F')).toMatchObject({ refs: ids(['D', 'C', 'B', 'A']) });
  });

  it('loads the surface kinds by body id on a cylinder and a sphere', () => {
    const cylinder = load(
      task({ id: 'cylinder', params: { r: '2', h: '5' } }, [
        { name: 'P', def: { kind: 'on-body', bodyId: 'body-1', surface: 'side', chart: 'positive', u: '0', v: '0', t: '1/2' } },
        { name: 'Q', def: { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '90' } },
        { name: 'R', def: { kind: 'side-angle', bodyId: 'body-1', angle: '0', t: '1/2' } },
      ]),
    );
    expect(cylinder.at('P').endsWith('; 5/2')).toBe(true);
    expect(cylinder.at('Q').endsWith('; 0')).toBe(true);
    expect(cylinder.at('R').endsWith('; 5/2')).toBe(true);
    const sphere = load(
      task({ id: 'sphere', params: { r: '3' } }, [
        { name: 'P', def: { kind: 'sphere-angle', bodyId: 'body-1', latitude: '90', longitude: '0' } },
      ]),
    );
    expect(sphere.at('P')).toBe('0; 0; 3');
  });

  it('refuses an entry with an unknown name, and says which', () => {
    expect(refusal(task(CUBE, [{ name: 'P', def: { kind: 'midpoint', a: 'A', b: 'Z' } }]))).toContain('«Z»');
    expect(refusal(task(CUBE, [{ name: 'P', def: { kind: 'foot-line', point: 'Z', a: 'A', b: 'B' } }]))).toContain('«Z»');
  });

  it('refuses a face kind whose points are not a face of the figure', () => {
    expect(refusal(task(CUBE, [{ name: 'P', def: { kind: 'face-incenter', refs: ['A', 'B', 'C'] } }]))).toContain('не грань');
    expect(refusal(task(CUBE, [{ name: 'P', def: { kind: 'face-center', refs: ['A', 'B', 'C1', 'D'] } }]))).toContain('не грань');
  });

  it('refuses an on-face order that does not go round the face', () => {
    expect(refusal(task(CUBE, [{ name: 'P', def: { kind: 'on-face', refs: ['A', 'C', 'B', 'D'], u: '1/2', v: '1/2' } }]))).toContain(
      'не грань',
    );
  });

  it('refuses a face centre whose stated definition is not the recognised one', () => {
    const message = refusal(
      task(CUBE, [{ name: 'P', def: { kind: 'face-center', refs: ['A', 'B', 'C', 'D'], definition: 'triangle-medians' } }]),
    );
    expect(message).toContain('parallelogram-diagonals');
  });

  it('refuses skew lines for a crossing at the point that cannot exist', () => {
    expect(refusal(task(CUBE, [{ name: 'P', def: { kind: 'cross-lines', a: 'A', b: 'B', c: 'C', d: 'C1' } }]))).toContain('P');
  });

  it('refuses a point named like a vertex', () => {
    expect(refusal(task(CUBE, [{ name: 'A', def: { kind: 'coords', x: '0', y: '0', z: '0' } }]))).toContain('уже есть');
  });

  it('keeps circle-based definitions out of the entry type', () => {
    // @ts-expect-error the task book authors no circles
    const circle: LibraryPointDef = { kind: 'on-circle', circleId: 'c', chart: 'positive', u: '0' };
    expect(circle.kind).toBe('on-circle');
  });
});

describe('a task-book entry given by vertex coordinates', () => {
  const PENTAGON = [
    { name: 'A', x: '0', y: '0', z: '0' },
    { name: 'B', x: '4', y: '0', z: '0' },
    { name: 'C', x: '6', y: '3', z: '0' },
    { name: 'D', x: '2', y: '6', z: '0' },
    { name: 'E', x: '-2', y: '3', z: '0' },
    { name: 'S', x: '2', y: '3', z: '6' },
  ];
  const pentagonal = (patch: Partial<LibraryTask> = {}): LibraryTask => ({
    ...task({ id: 'empty', params: {} }, []),
    statement: 'В пирамиде {figure}',
    vertices: PENTAGON,
    ...patch,
  });

  it('opens without a template and with a valid hull', () => {
    const { scene } = load(pentagonal());
    expect(scene.template).toBeNull();
    expect(scene.points.filter((point) => point.role === 'vertex')).toHaveLength(6);
    const figure = computeFigure(scene, resolveScene(scene));
    expect(figure.analysis.status).toBe('valid');
    expect(figure.faces).toHaveLength(6);
  });

  it('writes the figure in the order given, in the preview too', () => {
    expect(libraryStatementText(pentagonal())).toBe('В пирамиде ABCDES');
  });

  it('lets extras name the typed vertices', () => {
    const { at } = load(pentagonal({ extras: [{ name: 'K', def: { kind: 'midpoint', a: 'S', b: 'A' } }] }));
    expect(at('K')).toBe('1; 3/2; 3');
  });

  it('refuses vertices beside a real template', () => {
    expect(refusal(pentagonal({ template: CUBE }))).toContain('пустой заготовкой');
  });

  it('refuses a vertex named twice', () => {
    expect(refusal(pentagonal({ vertices: [...PENTAGON, { name: 'A', x: '1', y: '1', z: '1' }] }))).toContain('дважды');
  });

  it('refuses an extra that reuses a vertex name', () => {
    expect(refusal(pentagonal({ extras: [{ name: 'S', def: { kind: 'coords', x: '0', y: '0', z: '0' } }] }))).toContain('уже есть');
  });
});

describe('a task-book entry names polyhedra on chosen points', () => {
  /** The centre of every face of the cube, named O1…O6. */
  const CENTRES: LibraryExtraPoint[] = [
    ['A', 'B', 'C', 'D'],
    ['A1', 'B1', 'C1', 'D1'],
    ['A', 'B', 'B1', 'A1'],
    ['B', 'C', 'C1', 'B1'],
    ['C', 'D', 'D1', 'C1'],
    ['D', 'A', 'A1', 'D1'],
  ].map((refs, index) => ({ name: `O${index + 1}`, def: { kind: 'face-center', refs } }));
  const OCTAHEDRON = ['O1', 'O2', 'O3', 'O4', 'O5', 'O6'];

  function polyhedral(overrides: Partial<LibraryTask>): LibraryTask {
    return {
      ...task(CUBE, CENTRES),
      statement: 'В кубе {figure} с ребром {param:a} найдите {field:body}.',
      kind: 'solid-volume',
      slots: { body: ['polyhedron-1'] },
      polyhedra: [OCTAHEDRON],
      ...overrides,
    };
  }

  it('loads the object after the points, keeps the order, and maps the token to the derived id', () => {
    const outcome = loadLibraryTask(polyhedral({}));
    if (!outcome.ok) throw new Error(outcome.error);
    const { scene, slots } = outcome.loaded;
    expect(scene.polyhedra).toHaveLength(1);
    expect(scene.polyhedra[0].refs.map((id) => scene.points.find((point) => point.id === id)!.name)).toEqual(OCTAHEDRON);
    expect(slots.body).toEqual([scene.polyhedra[0].id]);
    // The card names it by its points; the loaded statement holds the field itself.
    expect(libraryStatementText(polyhedral({}))).toBe('В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите многогранник O₁O₂O₃O₄O₅O₆.');
    // A kind question takes the same token, and the figure still needs no object at all.
    expect(loadLibraryTask(polyhedral({ kind: 'polyhedron-kind' })).ok).toBe(true);
    const figure = polyhedral({ polyhedra: undefined, kind: 'polyhedron-kind', slots: {} });
    expect(loadLibraryTask(figure).ok).toBe(true);
  });

  it('refuses an unknown point, a set that spans no body, a repeated set and a token that names nothing', () => {
    expect(refusal(polyhedral({ polyhedra: [['O1', 'O2', 'O3', 'Z9']] }))).toContain('Не найдена точка');
    // The centres of the four side faces lie in one plane.
    expect(refusal(polyhedral({ polyhedra: [['O3', 'O4', 'O5', 'O6']] }))).toContain('в одной плоскости');
    expect(refusal(polyhedral({ polyhedra: [OCTAHEDRON, [...OCTAHEDRON].reverse()] }))).toContain('дважды');
    expect(refusal(polyhedral({ slots: { body: ['polyhedron-2'] } }))).toContain('не найден объект');
  });

  it('is not offered to the field of the section, which is never cut through such an object', () => {
    const cut = polyhedral({ kind: 'section', slots: { target: ['polyhedron-1'], plane: ['A', 'B', 'C1'] } });
    expect(refusal(cut)).toContain('не принимается');
  });
});
